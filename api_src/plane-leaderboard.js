// Server-verified Plane Landing Simulator leaderboard.
// Replays (seed, input events) server-side via plane-sim.js and pays SC through arcade-rewards.js.
const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')
const arcade = require('./arcade-rewards')
const planeSim = require('./plane-sim')

const MAX_BODY_BYTES = 48 * 1024
const RUN_TOKEN_MAX_AGE_MS = 30 * 60 * 1000
const MAX_USED_RUNS = 5000
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])
const KNOWN_NAMES = ['Kirsten', 'Kermie', 'Mattio', 'Chin', 'Coach Sully', 'Ryan', 'Norm', 'Ian', 'Doof', 'Izzi']

const DRIVE_BASE = 'https://api.vercel.com/v1/drives/'
const DRIVE_QUERY = '?projectId=prj_AkyUI80LU8w1eZZ655FIALS9TkiW&teamId=team_Vra1u7CvdZX7nEJtdhj7rIxy'
const DRIVE_NAME = 'the-stack-flappy'
const FILE_PATH = '/plane_leaderboard.json'

class StorageUnavailable extends Error {
  constructor(message) { super(message); this.storage = true }
}

function cleanName(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.normalize('NFKC').replace(/\s+/g, ' ').trim()
  return KNOWN_NAMES.find((n) => n.toLowerCase() === trimmed.toLowerCase()) || ''
}

function compare(a, b) {
  return b.score - a.score || (b.landings || 0) - (a.landings || 0) || String(a.updatedAt).localeCompare(String(b.updatedAt)) || a.player.localeCompare(b.player)
}
function normalize(entries) { return [...entries].sort(compare) }

function signingKey() {
  const val = process.env.STACK_SIGNING_SECRET
  if (!val) throw new Error('STACK_SIGNING_SECRET is not set')
  return val
}
function b64url(buf) { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
function fromB64url(text) { return Buffer.from(String(text).replace(/-/g, '+').replace(/_/g, '/'), 'base64') }
function safeEqual(left, right) {
  const a = Buffer.from(String(left)), b = Buffer.from(String(right))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
function runSig(key, payload) {
  return b64url(crypto.createHmac('sha256', 'stack-plane-run-v1:' + key).update(payload).digest())
}
function issueRunToken(seed, owner, mapId) {
  const payload = b64url(JSON.stringify({ game: 'plane', seed, ...(mapId ? { mapId } : {}), startedAt: Date.now(), nonce: crypto.randomBytes(12).toString('hex'), ...(owner ? { owner } : {}) }))
  return payload + '.' + runSig(signingKey(), payload)
}
function readRunToken(token) {
  if (typeof token !== 'string' || token.length > 512) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  if (!safeEqual(runSig(signingKey(), parts[0]), parts[1])) return null
  try {
    const p = JSON.parse(fromB64url(parts[0]).toString('utf8'))
    if (!p || p.game !== 'plane' || !Number.isInteger(p.seed) || !Number.isFinite(p.startedAt) || typeof p.nonce !== 'string' || !p.nonce) return null
    return p
  } catch { return null }
}

function headerValue(req, name) {
  const headers = req.headers || {}
  let raw = headers[name]
  if (raw === undefined) {
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name)
    raw = key ? headers[key] : undefined
  }
  return Array.isArray(raw) ? raw[0] : raw
}
function originAllowed(req) {
  const origin = headerValue(req, 'origin')
  return typeof origin === 'string' && ALLOWED_ORIGINS.has(origin.trim())
}
function clientIp(req) {
  const pick = (name) => { const r = headerValue(req, name); return typeof r === 'string' ? r.trim() : '' }
  const valid = (ip) => (ip && ip.length <= 64 && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : '')
  const lastHop = (v) => { const h = v.split(',').map((p) => p.trim()).filter(Boolean); return h.length ? h[h.length - 1] : '' }
  return valid(pick('x-real-ip')) || valid(lastHop(pick('x-vercel-forwarded-for'))) || valid(lastHop(pick('x-forwarded-for'))) || 'unknown'
}

function driveSleep(ms) { return new Promise((r) => setTimeout(r, ms)) }
async function driveAuth() {
  let oidc = ''
  try { oidc = await getVercelOidcToken() } catch (err) { throw new StorageUnavailable('Drive auth unavailable: ' + (err && err.message)) }
  if (!oidc) throw new StorageUnavailable('Drive auth unavailable (no OIDC token)')
  return { Authorization: 'Bearer ' + oidc }
}
function driveUrl(op) { return DRIVE_BASE + DRIVE_NAME + '/fs/' + op + DRIVE_QUERY }

async function driveFlush() {
  for (let i = 0; i < 4; i++) {
    const res = await fetch(driveUrl('flush'), { method: 'POST', headers: await driveAuth() })
    if (res.ok) { const d = await res.json(); return d && d.revision ? d.revision : null }
    if (![409, 423, 429, 503].includes(res.status)) throw new StorageUnavailable('Drive flush failed: ' + res.status)
    await driveSleep(150 * (i + 1))
  }
  throw new StorageUnavailable('Drive busy')
}
async function driveRead() {
  const res = await fetch(driveUrl('read') + '&path=' + encodeURIComponent(FILE_PATH), { headers: await driveAuth(), cache: 'no-store' })
  if (res.status === 404) {
    let revision = res.headers.get('drive-revision')
    if (!revision) revision = await driveFlush()
    return { status: 404, revision, text: '' }
  }
  if (!res.ok) throw new StorageUnavailable('Drive read failed: ' + res.status)
  return { status: 200, revision: res.headers.get('drive-revision'), text: await res.text() }
}
async function driveReadFresh() {
  const waits = [0, 300, 600, 1000, 1500, 2000]
  let head = null, r = null
  for (const w of waits) {
    if (w) await driveSleep(w)
    head = await driveFlush()
    r = await driveRead()
    if (!head || r.revision === head) return r
  }
  throw new StorageUnavailable('Drive read behind head')
}
async function driveWrite(text, revision) {
  let url = driveUrl('write') + '&path=' + encodeURIComponent(FILE_PATH)
  if (revision) url += '&ifRevision=' + encodeURIComponent(revision)
  const res = await fetch(url, { method: 'POST', headers: { ...(await driveAuth()), 'Content-Type': 'application/octet-stream' }, body: text })
  if (res.status === 409) {
    let info = ''
    try { info = await res.text() } catch {}
    try { const p = JSON.parse(info); if (p && (p.pending === true || (p.error && p.error.pending === true))) await driveFlush() } catch {}
    return false
  }
  if (!res.ok) throw new StorageUnavailable('Drive write failed: ' + res.status)
  await driveFlush()
  return true
}

let getCache = null
async function loadDoc(fresh) {
  const r = fresh ? await driveReadFresh() : await driveRead()
  if (r.status === 404) return { entries: [], usedRuns: [], revision: r.revision }
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Plane leaderboard unreadable') }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) throw new StorageUnavailable('Plane leaderboard invalid')
  return { entries: parsed.entries, usedRuns: Array.isArray(parsed.usedRuns) ? parsed.usedRuns : [], revision: r.revision }
}
async function updateDoc(mutate) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const loaded = await loadDoc(true)
    const result = await mutate(loaded)
    if (result.write === undefined) return result
    const ok = await driveWrite(JSON.stringify(result.write), loaded.revision)
    if (ok) { getCache = null; return result }
    await driveSleep(80 + Math.floor(Math.random() * 160))
  }
  throw new StorageUnavailable('Drive busy, try again')
}

const getHits = new Map()
const postHits = new Map()
function rateLimit(map, req, limit) {
  const now = Date.now()
  if (map.size > 5000) for (const [k, row] of map) if (now - row.start >= 60000) map.delete(k)
  const ip = clientIp(req)
  let row = map.get(ip)
  if (!row || now - row.start >= 60000) { row = { start: now, count: 0 }; map.set(ip, row) }
  row.count += 1
  return row.count > limit
}

function send(res, status, payload) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_BODY_BYTES) throw new Error('Body too large')
    return JSON.parse(req.body.toString('utf8') || '{}')
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new Error('Body too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      if (rateLimit(getHits, req, 120)) return send(res, 429, { ok: false, error: 'Too many requests' })
      if (getCache && Date.now() - getCache.at < 5000) return send(res, 200, getCache.body)
      const doc = await loadDoc(false)
      const body = { ok: true, entries: normalize(doc.entries) }
      getCache = { at: Date.now(), body }
      return send(res, 200, body)
    }
    if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Method not allowed' })
    const ctx = arcade.contextOf(req)
    if (!ctx && !originAllowed(req)) return send(res, 403, { ok: false, error: 'Forbidden origin' })
    if (!ctx && rateLimit(postHits, req, 30)) return send(res, 429, { ok: false, error: 'Too many requests' })

    let body
    try { body = await readBody(req) } catch { return send(res, 400, { ok: false, error: 'Invalid request body' }) }
    const action = body && body.action

    if (action === 'start') {
      const seed = crypto.randomInt(1, 0x7fffffff)
      const owner = arcade.sessionOwner(req)
      const requestedMap = typeof body.mapId === 'string' && body.mapId !== 'random' ? planeSim.getMapById(body.mapId) : null
      const resolvedMap = requestedMap || planeSim.resolveMap(seed)
      const runToken = issueRunToken(seed, owner, resolvedMap.id)
      return send(res, 200, { ok: true, seed, mapId: resolvedMap.id, runToken, scenario: planeSim.scenarioFromSeed(seed, resolvedMap.id) })
    }

    if (action !== 'submit') return send(res, 400, { ok: false, error: 'Unknown action' })

    const player = ctx ? ctx.player : cleanName(body.player)
    if (!player) return send(res, 400, { ok: false, error: 'Choose a valid Stacker' })
    const run = readRunToken(body.runToken)
    if (!run) return send(res, 400, { ok: false, error: 'Invalid or expired flight token' })
    if (Date.now() - run.startedAt > RUN_TOKEN_MAX_AGE_MS) return send(res, 400, { ok: false, error: 'Flight token expired' })
    if (arcade.ownerMismatch(ctx, run)) return send(res, 403, { ok: false, error: 'Session mismatch' })

    const replay = planeSim.replayPlane(run.seed, body.events, run.mapId)
    if (!replay.ok) return send(res, 400, { ok: false, error: replay.error || 'Invalid flight replay' })

    const score = replay.score
    const now = Date.now()
    const runId = 'plane-' + run.nonce

    const out = await updateDoc((loaded) => {
      const prior = loaded.usedRuns.find((u) => u && u.id === runId)
      if (prior) {
        if (ctx && prior.sc) ctx.claim = { nonce: run.nonce, startedAt: run.startedAt, sc: prior.sc }
        return { duplicate: true, entries: normalize(loaded.entries), entry: loaded.entries.find((e) => e.player === player) || null }
      }
      const before = normalize(loaded.entries)
      let entries = loaded.entries.slice()
      const idx = entries.findIndex((e) => e.player.toLowerCase() === player.toLowerCase())
      const prev = idx >= 0 ? entries[idx] : null
      const improved = score > 0 && (!prev || score > prev.score)
      const nowIso = new Date(now).toISOString()
      const nextEntry = prev
        ? {
            ...prev,
            score: improved ? score : prev.score,
            grade: improved ? replay.grade : prev.grade,
            sinkRate: improved ? replay.sinkRate : prev.sinkRate,
            centerline: improved ? replay.centerline : prev.centerline,
            mapId: improved ? replay.mapId : (prev.mapId || null),
            mapName: improved ? replay.mapName : (prev.mapName || null),
            landings: (prev.landings || 0) + (replay.landed ? 1 : 0),
            updatedAt: improved ? nowIso : prev.updatedAt,
          }
        : (score > 0
            ? {
                id: 'plane-' + player.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                player,
                score,
                grade: replay.grade,
                sinkRate: replay.sinkRate,
                centerline: replay.centerline,
                mapId: replay.mapId,
                mapName: replay.mapName,
                landings: replay.landed ? 1 : 0,
                updatedAt: nowIso,
              }
            : null)

      if (nextEntry) {
        if (idx >= 0) entries[idx] = nextEntry
        else entries.push(nextEntry)
      }
      const after = normalize(entries)
      const sc = ctx ? arcade.receipt(ctx, 'plane', { score }, before, after, 'score') : null
      if (ctx) ctx.claim = { nonce: run.nonce, startedAt: run.startedAt, sc }
      const usedRuns = loaded.usedRuns
        .filter((u) => u && typeof u.id === 'string' && Number.isFinite(u.at) && now - u.at < RUN_TOKEN_MAX_AGE_MS * 2)
      usedRuns.push({ id: runId, at: now, ...(sc ? { sc } : {}) })
      const trimmedUsed = usedRuns.slice(-MAX_USED_RUNS)
      return {
        duplicate: false,
        improved,
        entry: nextEntry,
        entries: after,
        write: { entries: after, usedRuns: trimmedUsed },
      }
    })

    return send(res, 200, {
      ok: true,
      duplicate: Boolean(out.duplicate),
      improved: Boolean(out.improved),
      score,
      replay,
      entry: out.entry,
      entries: out.entries,
    })
  } catch (err) {
    console.error('plane-leaderboard error:', err && err.message)
    if (!res.headersSent) {
      send(res, err && err.storage ? 503 : 500, { ok: false, error: err && err.storage ? 'Storage temporarily unavailable' : 'Server error' })
    }
  }
}
