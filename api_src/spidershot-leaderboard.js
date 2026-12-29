// Spidershot (Kirsten's profile) — 60-second Classic aim trainer leaderboard.
// Standalone Vercel serverless function. Storage: "/spidershot_leaderboard.json" on "the-stack-flappy".
const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')

const MAX_ENTRIES = 50
const MAX_BODY_BYTES = 8 * 1024
const RUN_TOKEN_MAX_AGE_MS = 60 * 60 * 1000
const MAX_USED_RUNS = 5000
const MIN_ELAPSED_MS = 50 * 1000
const MAX_HITS = 400
const MAX_MISSES = 1000
const HARD_MAX_SCORE = 200000
const MAX_POINTS_PER_HIT = 750
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])
const KNOWN_NAMES = ['Kirsten', 'Kermie', 'Mattio', 'Chin', 'Coach Sully', 'Ryan', 'Norm', 'Ian', 'Doof', 'Izzi']

class StorageUnavailable extends Error {
  constructor(message) {
    super(message)
    this.storage = true
  }
}

function cleanName(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.normalize('NFKC').replace(/\s+/g, ' ').trim()
  return KNOWN_NAMES.find((n) => n.toLowerCase() === trimmed.toLowerCase()) || ''
}
function slug(player) {
  return player.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'player'
}
function keyOf(player) { return player.toLowerCase() }

function validStats(e) {
  return e && typeof e === 'object'
    && Number.isInteger(e.hits) && e.hits >= 1 && e.hits <= MAX_HITS
    && Number.isInteger(e.misses) && e.misses >= 0 && e.misses <= MAX_MISSES
    && Number.isInteger(e.score) && e.score >= 0 && e.score <= Math.min(HARD_MAX_SCORE, e.hits * MAX_POINTS_PER_HIT)
    && Number.isFinite(e.accuracy) && e.accuracy >= 0 && e.accuracy <= 100
    && Math.abs(e.accuracy - (e.hits / (e.hits + e.misses)) * 100) <= 0.11
    && Number.isFinite(e.avgMs) && e.avgMs >= 100 && e.avgMs <= 60000
    && e.avgMs * e.hits <= 60000 + e.hits
    && Number.isInteger(e.bestStreak) && e.bestStreak >= 1 && e.bestStreak <= e.hits
}

function validEntry(e) {
  return validStats(e) && typeof e.player === 'string' && cleanName(e.player) === e.player
}
function compare(a, b) {
  return b.score - a.score
    || b.accuracy - a.accuracy
    || a.avgMs - b.avgMs
    || String(a.updatedAt).localeCompare(String(b.updatedAt))
    || a.player.localeCompare(b.player)
}
function better(a, b) {
  if (a.score !== b.score) return a.score > b.score
  if (a.accuracy !== b.accuracy) return a.accuracy > b.accuracy
  return a.avgMs < b.avgMs
}
function normalize(entries) {
  const byKey = new Map()
  for (const raw of entries) {
    if (!validEntry(raw)) continue
    const entry = {
      id: 'spidershot-' + slug(raw.player),
      player: raw.player,
      score: raw.score,
      accuracy: Math.round(raw.accuracy * 10) / 10,
      avgMs: Math.round(raw.avgMs),
      hits: raw.hits,
      misses: raw.misses,
      bestStreak: raw.bestStreak,
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date(0).toISOString(),
    }
    const prev = byKey.get(keyOf(entry.player))
    if (!prev || better(entry, prev)) byKey.set(keyOf(entry.player), entry)
  }
  return [...byKey.values()].sort(compare).slice(0, MAX_ENTRIES)
}

// ---- keys / signing ----
function signingKeys() {
  const val = process.env.STACK_SIGNING_SECRET
  if (!val) throw new Error('STACK_SIGNING_SECRET is not set')
  return [val]
}
function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromB64url(text) {
  return Buffer.from(String(text).replace(/-/g, '+').replace(/_/g, '/'), 'base64')
}
function safeEqual(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
function runSig(key, payload) {
  return b64url(crypto.createHmac('sha256', 'stack-spidershot-run-v1:' + key).update(payload).digest())
}
// The token is not bound to a player name, so the finish screen can post under any Stacker.
function issueRunToken() {
  const payload = b64url(JSON.stringify({ startedAt: Date.now(), nonce: crypto.randomBytes(12).toString('hex') }))
  return payload + '.' + runSig(signingKeys()[0], payload)
}
function readRunToken(token) {
  if (typeof token !== 'string' || token.length > 512) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  let ok = false
  for (const key of signingKeys()) if (safeEqual(runSig(key, parts[0]), parts[1])) ok = true
  if (!ok) return null
  try {
    const p = JSON.parse(fromB64url(parts[0]).toString('utf8'))
    if (!p || !Number.isFinite(p.startedAt) || typeof p.nonce !== 'string' || !p.nonce) return null
    return p
  } catch {
    return null
  }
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
  const pick = (name) => {
    let raw = headerValue(req, name)
    return typeof raw === 'string' ? raw.trim() : ''
  }
  const valid = (ip) => (ip && ip.length <= 64 && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : '')
  const lastHop = (value) => {
    const hops = value.split(',').map((p) => p.trim()).filter(Boolean)
    return hops.length ? hops[hops.length - 1] : ''
  }
  return valid(pick('x-real-ip')) || valid(lastHop(pick('x-vercel-forwarded-for'))) || valid(lastHop(pick('x-forwarded-for'))) || 'unknown'
}

// ---- Drive storage ----
const DRIVE_BASE = 'https://api.vercel.com/v1/drives/'
const DRIVE_QUERY = '?projectId=prj_AkyUI80LU8w1eZZ655FIALS9TkiW&teamId=team_Vra1u7CvdZX7nEJtdhj7rIxy'
const SPIDER_DRIVE = 'the-stack-flappy'
const SPIDER_FILE = '/spidershot_leaderboard.json'

function driveSleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

async function driveAuth() {
  let oidc = ''
  try { oidc = await getVercelOidcToken() } catch (err) {
    throw new StorageUnavailable('Drive auth unavailable: ' + (err && err.message))
  }
  if (!oidc) throw new StorageUnavailable('Drive auth unavailable (no OIDC token)')
  return { Authorization: 'Bearer ' + oidc }
}
function driveUrl(drive, op) { return DRIVE_BASE + drive + '/fs/' + op + DRIVE_QUERY }

async function driveFlush(drive) {
  for (let i = 0; i < 4; i++) {
    const res = await fetch(driveUrl(drive, 'flush'), { method: 'POST', headers: await driveAuth() })
    if (res.ok) {
      const data = await res.json()
      return data && data.revision ? data.revision : null
    }
    if (![409, 423, 429, 503].includes(res.status)) throw new StorageUnavailable('Drive flush failed: ' + res.status)
    await driveSleep(150 * (i + 1))
  }
  throw new StorageUnavailable('Drive busy')
}

async function driveRead(drive, path) {
  let res
  try {
    res = await fetch(driveUrl(drive, 'read') + '&path=' + encodeURIComponent(path), { headers: await driveAuth(), cache: 'no-store' })
  } catch (err) {
    if (err && err.storage) throw err
    throw new StorageUnavailable('Drive read failed: ' + (err && err.message))
  }
  if (res.status === 404) {
    let revision = res.headers.get('drive-revision')
    if (!revision) revision = await driveFlush(drive)
    return { status: 404, revision, text: '' }
  }
  if (!res.ok) throw new StorageUnavailable('Drive read failed: ' + res.status)
  return { status: 200, revision: res.headers.get('drive-revision'), text: await res.text() }
}

async function driveReadFresh(drive, path) {
  const waits = [0, 300, 600, 1000, 1500, 2000, 3000, 4000, 5000, 6000]
  let head = null, r = null
  for (const w of waits) {
    if (w) await driveSleep(w)
    head = await driveFlush(drive)
    r = await driveRead(drive, path)
    if (!head || r.revision === head) return r
  }
  console.error('spidershot drive read stale:', JSON.stringify({ drive, head, read: r && r.revision }))
  throw new StorageUnavailable('Drive read behind head')
}

async function driveWrite(drive, path, text, revision) {
  let url = driveUrl(drive, 'write') + '&path=' + encodeURIComponent(path)
  if (revision) url += '&ifRevision=' + encodeURIComponent(revision)
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...(await driveAuth()), 'Content-Type': 'application/octet-stream' },
    body: text,
  })
  if (res.status === 409) {
    let info = ''
    try { info = await res.text() } catch {}
    console.error('spidershot drive write conflict:', info.slice(0, 300))
    try {
      const parsed = JSON.parse(info)
      if (parsed && (parsed.pending === true || (parsed.error && parsed.error.pending === true))) await driveFlush(drive)
    } catch {}
    return false
  }
  if (!res.ok) throw new StorageUnavailable('Drive write failed: ' + res.status)
  await driveFlush(drive)
  return true
}

async function loadDoc(fresh) {
  const r = fresh ? await driveReadFresh(SPIDER_DRIVE, SPIDER_FILE) : await driveRead(SPIDER_DRIVE, SPIDER_FILE)
  if (r.status === 404) return { entries: [], usedRuns: [], revision: r.revision }
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Spidershot file unreadable') }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) throw new StorageUnavailable('Spidershot file invalid')
  if (!Array.isArray(parsed.usedRuns)) throw new StorageUnavailable('Spidershot file invalid')
  return { entries: parsed.entries, usedRuns: parsed.usedRuns, revision: r.revision }
}

async function updateDoc(mutate) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const loaded = await loadDoc(true)
    const result = await mutate(loaded)
    if (result.write === undefined) return result
    const ok = await driveWrite(SPIDER_DRIVE, SPIDER_FILE, JSON.stringify(result.write), loaded.revision)
    if (ok) { getCache = null; return result }
    await driveSleep(80 + Math.floor(Math.random() * 160))
  }
  throw new StorageUnavailable('Drive busy, try again')
}

// ---- GET cache + rate limit ----
const GET_CACHE_MS = 5000
const GET_LIMIT = 120
const GET_WINDOW_MS = 60 * 1000
let getCache = null
const getHits = new Map()
function getRateLimited(req) {
  const now = Date.now()
  if (getHits.size > 5000) for (const [k, row] of getHits) if (now - row.start >= GET_WINDOW_MS) getHits.delete(k)
  const ip = clientIp(req)
  let row = getHits.get(ip)
  if (!row || now - row.start >= GET_WINDOW_MS) { row = { start: now, count: 0 }; getHits.set(ip, row) }
  row.count += 1
  if (row.count > GET_LIMIT) return Math.max(1, Math.ceil((row.start + GET_WINDOW_MS - now) / 1000))
  return 0
}

const POST_LIMIT = 24
const POST_WINDOW_MS = 60 * 1000
const postHits = new Map()
function postRateLimited(req) {
  const now = Date.now()
  if (postHits.size > 5000) for (const [k, row] of postHits) if (now - row.start >= POST_WINDOW_MS) postHits.delete(k)
  const ip = clientIp(req)
  let row = postHits.get(ip)
  if (!row || now - row.start >= POST_WINDOW_MS) { row = { start: now, count: 0 }; postHits.set(ip, row) }
  row.count += 1
  return row.count > POST_LIMIT
}

const seenRuns = new Map()
function pruneUsed(list, now) {
  return list.filter((row) => row && typeof row.id === 'string' && Number.isFinite(row.at) && now - row.at < RUN_TOKEN_MAX_AGE_MS * 2)
}

function send(res, status, body, keepCache) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  if (!keepCache) res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.end(JSON.stringify(body))
}

async function readJson(req) {
  const declared = Number(req.headers && req.headers['content-length'])
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new Error('too large')
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body)) > MAX_BODY_BYTES) throw new Error('too large')
    return req.body
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    if (Buffer.byteLength(req.body) > MAX_BODY_BYTES) throw new Error('too large')
    return JSON.parse(req.body)
  }
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_BODY_BYTES) throw new Error('too large')
    return req.body.length ? JSON.parse(req.body.toString('utf8')) : {}
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new Error('too large')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

module.exports = async function handler(req, res) {
  const arrivedAt = Date.now()
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }
  try {
    if (req.method === 'GET' || req.method === 'HEAD') {
      const wait = getRateLimited(req)
      if (wait) {
        res.setHeader('Retry-After', String(wait))
        send(res, 429, { ok: false, error: 'Too many requests, slow down' })
        return
      }
      let body = getCache && Date.now() - getCache.at < GET_CACHE_MS ? getCache.body : null
      res.setHeader('X-Stack-Store', body ? 'memory' : 'drive')
      if (!body) {
        const loaded = await loadDoc(false)
        body = { ok: true, entries: normalize(loaded.entries) }
        getCache = { at: Date.now(), body }
      }
      res.setHeader('Cache-Control', 'no-store, max-age=0')
      send(res, 200, body, true)
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, HEAD, POST, OPTIONS')
      send(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    if (!originAllowed(req)) {
      send(res, 403, { ok: false, error: 'Forbidden origin' })
      return
    }
    if (postRateLimited(req)) {
      send(res, 429, { ok: false, error: 'Too many requests, slow down' })
      return
    }
    let body
    try { body = await readJson(req) } catch (err) {
      if (err && err.message === 'too large') send(res, 413, { ok: false, error: 'Payload too large' })
      else send(res, 400, { ok: false, error: 'Invalid JSON' })
      return
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      send(res, 400, { ok: false, error: 'Invalid request' })
      return
    }
    if (body.action === 'start_run') {
      if (body.mode !== undefined && body.mode !== 'classic') {
        send(res, 400, { ok: false, error: 'Only 60s Classic runs are ranked' })
        return
      }
      send(res, 200, { ok: true, runToken: issueRunToken() })
      return
    }
    if (body.action !== 'submit') {
      send(res, 400, { ok: false, error: 'Unknown action' })
      return
    }
    const player = cleanName(body.player)
    if (!player) {
      send(res, 400, { ok: false, error: 'Pick a Stacker name' })
      return
    }
    const run = readRunToken(body.runToken)
    if (!run) {
      send(res, 400, { ok: false, error: 'Invalid run token' })
      return
    }
    const elapsed = arrivedAt - run.startedAt
    if (elapsed > RUN_TOKEN_MAX_AGE_MS || elapsed < -60000) {
      send(res, 400, { ok: false, error: 'Run expired' })
      return
    }
    if (elapsed < MIN_ELAPSED_MS) {
      send(res, 400, { ok: false, code: 'too_early', retryAfterMs: MIN_ELAPSED_MS - elapsed, error: 'Finish the full 60s Classic round before posting' })
      return
    }
    if (body.finished !== true || body.mode !== 'classic') {
      send(res, 400, { ok: false, error: 'Only finished 60s Classic rounds can be posted' })
      return
    }
    if (!validStats(body)) {
      send(res, 400, { ok: false, error: 'Invalid score or aim stats' })
      return
    }

    const nonce = run.nonce
    const now = Date.now()
    for (const [k, at] of seenRuns) if (now - at > RUN_TOKEN_MAX_AGE_MS * 2) seenRuns.delete(k)
    if (seenRuns.has(nonce)) {
      send(res, 409, { ok: false, error: 'Run already submitted' })
      return
    }
    seenRuns.set(nonce, now)
    let outcome
    try {
      outcome = await updateDoc(async (loaded) => {
        const used = pruneUsed(loaded.usedRuns, Date.now())
        const entries = normalize(loaded.entries)
        if (used.some((row) => row.id === nonce)) return { status: 409, body: { ok: false, error: 'Run already submitted', entries } }
        if (used.length >= MAX_USED_RUNS) throw new StorageUnavailable('Too many recent runs')
        const existing = entries.find((e) => keyOf(e.player) === keyOf(player))
        const candidate = {
          id: 'spidershot-' + slug(player),
          player,
          score: body.score,
          accuracy: Math.round((body.hits / (body.hits + body.misses)) * 1000) / 10,
          avgMs: Math.round(body.avgMs),
          hits: body.hits,
          misses: body.misses,
          bestStreak: body.bestStreak,
          updatedAt: new Date().toISOString(),
        }
        const nextUsed = [...used, { id: nonce, at: run.startedAt }]
        if (existing && !better(candidate, existing)) {
          return { write: { entries, usedRuns: nextUsed }, status: 200, body: { ok: true, improved: false, entry: existing, entries } }
        }
        const next = normalize([...entries.filter((e) => keyOf(e.player) !== keyOf(player)), candidate])
        return { write: { entries: next, usedRuns: nextUsed }, status: 200, body: { ok: true, improved: true, entry: candidate, entries: next } }
      })
    } catch (err) {
      // A failed write may still have landed; the persistent usedRuns check remains authoritative.
      seenRuns.delete(nonce)
      throw err
    }
    send(res, outcome.status, outcome.body)
  } catch (err) {
    console.error('spidershot-leaderboard error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
    else send(res, 500, { ok: false, error: 'Leaderboard unavailable' })
  }
}
