// Find Luigi / Wanted! (Mattio's profile) — Highest Level leaderboard.
// Additive, standalone Vercel serverless function. It does NOT touch the StackMarket bank,
// Flappy leaderboard, Fishing leaderboard, or any existing API file.
// Storage: a NEW file "/stack-wanted.json" on the existing free Hobby drive "the-stack-flappy":
//   { entries: [ { id, player, level, found, timeMs, updatedAt } ], usedRuns: [ { id, at } ] }
// "/flappy-leaderboard.json" and "/stack-fishing.json" are never read or written here.
//
// Anti-spoof: start_run hands out a stateless HMAC-signed run token (server start time + nonce).
// submit_score only counts a finished run, checks the token signature, binds it to the same name,
// enforces single use (replay protection), and checks the reported level against the server-measured
// elapsed time with a generous "fastest plausible human" model of the Wanted! timer rules
// (10s start, +5s per find capped at 50s, -10s per wrong click).
// No PIN needed: the visitor picks a display name in the game. Free to play.

const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')
const arcade = require('./arcade-rewards')

const MAX_ENTRIES = 50
const MAX_BODY_BYTES = 8 * 1024
const RUN_TOKEN_MAX_AGE_MS = 3 * 60 * 60 * 1000
const RUN_MIN_ELAPSED_MS = 1500
const MAX_USED_RUNS = 5000
const HARD_MAX_LEVEL = 400
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])

const KNOWN_NAMES = ['Kermie', 'Mattio', 'Chin', 'Ian', 'Coach Sully', 'Ryan', 'Norm', 'Kirsten', 'Doof', 'Izzi']

class StorageUnavailable extends Error {
  constructor(message) {
    super(message)
    this.storage = true
  }
}

// Player names are typed by the visitor (no PIN). 1-20 chars: letters (any language), digits,
// spaces and . _ ' - only; no control chars or markup. Known Stacker names are canonicalized.
function cleanName(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.normalize('NFKC').replace(/\s+/g, ' ').trim()
  if (!trimmed || trimmed.length > 20) return ''
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(trimmed)) return ''
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return ''
  const known = KNOWN_NAMES.find((n) => n.toLowerCase() === trimmed.toLowerCase())
  return known || trimmed
}

function slug(player) {
  return player.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'player'
}
function keyOf(player) {
  return String(player).replace(/\s+/g, ' ').trim().toLowerCase()
}

function validEntry(e) {
  return e && typeof e === 'object'
    && typeof e.player === 'string' && cleanName(e.player) === e.player
    && Number.isInteger(e.level) && e.level >= 1 && e.level <= HARD_MAX_LEVEL
    && Number.isInteger(e.found) && e.found >= 0 && e.found <= HARD_MAX_LEVEL
    && Number.isFinite(e.timeMs) && e.timeMs >= 0 && e.timeMs <= RUN_TOKEN_MAX_AGE_MS + 60000
}

function normalize(entries) {
  const byKey = new Map()
  for (const raw of Array.isArray(entries) ? entries : []) {
    if (!validEntry(raw)) continue
    const entry = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : 'wanted-' + slug(raw.player),
      player: raw.player,
      level: raw.level,
      found: raw.found,
      timeMs: Math.round(raw.timeMs),
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date(0).toISOString(),
    }
    const prev = byKey.get(keyOf(entry.player))
    if (!prev || better(entry, prev)) byKey.set(keyOf(entry.player), entry)
  }
  return [...byKey.values()].sort(compare).slice(0, MAX_ENTRIES)
}

// Higher level wins; same level -> faster run; still tied -> most recent.
function better(a, b) {
  if (a.level !== b.level) return a.level > b.level
  if (a.timeMs !== b.timeMs) return a.timeMs < b.timeMs
  return String(a.updatedAt) > String(b.updatedAt)
}
function compare(a, b) {
  return b.level - a.level || a.timeMs - b.timeMs || String(b.updatedAt).localeCompare(String(a.updatedAt)) || a.player.localeCompare(b.player)
}

// ---- plausibility ----
// Fastest plausible pace: every find is followed by the 1.5s "FOUND!" freeze before the next
// round starts, and spotting + clicking takes at least ~0.1s. So reaching level L needs at least
// (L-1) * 1.6s of server time. Wrong-click penalties only shorten a run.
function minRunMsFor(level) {
  const found = Math.max(0, level - 1)
  if (found === 0) return 0
  return found * 1600
}
// Longest a run that ends on "level" can last: 10s + 5s per find (generous: ignore the 50s cap and
// count every +5s fully), plus the FOUND! freezes, plus generous slack for tab throttling,
// background tabs (the game clock pauses when frames stop) and slow devices.
function maxRunMsFor(level) {
  const found = Math.max(0, level - 1)
  return 10000 + found * 6500 + 20 * 60 * 1000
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
  return b64url(crypto.createHmac('sha256', 'stack-wanted-run-v1:' + key).update(payload).digest())
}
function issueRunToken(player, owner) {
  const payload = b64url(JSON.stringify({ player, startedAt: Date.now(), nonce: crypto.randomBytes(12).toString('hex'), ...(owner ? { owner } : {}) }))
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
    if (!p || typeof p.player !== 'string' || !cleanName(p.player) || !Number.isFinite(p.startedAt) || typeof p.nonce !== 'string' || !p.nonce) return null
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
function secretMatches(given, expected) {
  if (!expected || typeof given !== 'string' || !given) return false
  const a = crypto.createHash('sha256').update(given).digest()
  const b = crypto.createHash('sha256').update(String(expected)).digest()
  return crypto.timingSafeEqual(a, b)
}
function adminSecretOk(req) {
  return secretMatches(headerValue(req, 'x-stackmarket-secret'), process.env.STACKMARKET_ADMIN_SECRET)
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
const WANTED_DRIVE = 'the-stack-flappy'
const WANTED_FILE = '/stack-wanted.json'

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
  console.error('wanted drive read stale:', JSON.stringify({ drive, head, read: r && r.revision }))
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
    console.error('wanted drive write conflict:', info.slice(0, 300))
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

// A missing wanted file (first ever use) is an empty board. Any other read problem fails closed (503).
async function loadDoc(fresh) {
  const r = fresh ? await driveReadFresh(WANTED_DRIVE, WANTED_FILE) : await driveRead(WANTED_DRIVE, WANTED_FILE)
  if (r.status === 404) return { entries: [], usedRuns: [], revision: r.revision }
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Wanted file unreadable') }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) throw new StorageUnavailable('Wanted file invalid')
  return { entries: parsed.entries, usedRuns: Array.isArray(parsed.usedRuns) ? parsed.usedRuns : [], revision: r.revision }
}

async function updateDoc(mutate) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const loaded = await loadDoc(true)
    const result = await mutate(loaded)
    if (result.write === undefined) return result
    const ok = await driveWrite(WANTED_DRIVE, WANTED_FILE, JSON.stringify(result.write), loaded.revision)
    if (ok) { getCache = null; return result }
    await driveSleep(80 + Math.floor(Math.random() * 160))
  }
  throw new StorageUnavailable('Drive busy, try again')
}

// ---- GET cache + rate limit (own in-memory state, per warm instance) ----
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
  return row.count > GET_LIMIT ? Math.max(1, Math.ceil((row.start + GET_WINDOW_MS - now) / 1000)) : 0
}

// POST budget per IP (run starts + submits).
const postHits = new Map()
function postRateLimited(req) {
  const now = Date.now()
  if (postHits.size > 5000) for (const [k, row] of postHits) if (now - row.start >= GET_WINDOW_MS) postHits.delete(k)
  const ip = clientIp(req)
  let row = postHits.get(ip)
  if (!row || now - row.start >= GET_WINDOW_MS) { row = { start: now, count: 0 }; postHits.set(ip, row) }
  row.count += 1
  return row.count > 60
}

const seenRuns = new Map()
function pruneUsed(list, now) {
  const kept = (Array.isArray(list) ? list : []).filter((row) => row && typeof row.id === 'string' && Number.isFinite(row.at) && now - row.at <= RUN_TOKEN_MAX_AGE_MS && row.at - now <= 60 * 1000)
  return kept.length > MAX_USED_RUNS ? kept.slice(kept.length - MAX_USED_RUNS) : kept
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
  const ctx = arcade.contextOf(req)
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.setHeader('Cache-Control', 'no-store, max-age=0')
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
      send(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    const isAdmin = adminSecretOk(req)
    if (!ctx && !isAdmin && !originAllowed(req)) {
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
    if (!body || typeof body !== 'object') body = {}
    const action = typeof body.action === 'string' ? body.action : ''
    if (ctx && action !== 'submit_score') { send(res, 400, { ok: false, error: 'Unknown action' }); return }

    if (action === 'admin_delete_player') {
      if (!isAdmin) {
        send(res, 401, { ok: false, error: 'Unauthorized' })
        return
      }
      const target = cleanName(body.player)
      if (!target) { send(res, 400, { ok: false, error: 'Invalid player name' }); return }
      const outcome = await updateDoc(async (loaded) => {
        const entries = normalize(loaded.entries)
        const next = entries.filter((e) => keyOf(e.player) !== keyOf(target))
        if (next.length === entries.length) return { status: 404, body: { ok: false, error: 'Entry not found', entries } }
        return { write: { entries: next, usedRuns: loaded.usedRuns }, status: 200, body: { ok: true, removed: target, entries: next } }
      })
      send(res, outcome.status, outcome.body)
      return
    }

    // No PIN needed: the visitor picks a display name in the game.
    const player = cleanName(ctx ? ctx.player : body.player)
    if (!player) {
      send(res, 400, { ok: false, error: 'Enter a name (1-20 letters, numbers, spaces)' })
      return
    }

    if (action === 'start_run') {
      send(res, 200, { ok: true, player, runToken: issueRunToken(player, arcade.sessionOwner(req)) })
      return
    }
    if (action !== 'submit_score') {
      send(res, 400, { ok: false, error: 'Unknown action' })
      return
    }

    const run = readRunToken(body.runToken)
    if (!run || typeof run.player !== 'string' || arcade.ownerMismatch(ctx, run)) {
      send(res, 400, { ok: false, error: 'Invalid run token' })
      return
    }
    const serverElapsed = Date.now() - run.startedAt
    if (serverElapsed > RUN_TOKEN_MAX_AGE_MS || serverElapsed < -60 * 1000) {
      send(res, 400, { ok: false, error: 'Run expired' })
      return
    }
    if (body.finished !== true) {
      send(res, 400, { ok: false, error: 'Only finished runs can be posted' })
      return
    }
    const level = body.level
    if (!Number.isInteger(level) || level < 1 || level > HARD_MAX_LEVEL) {
      send(res, 400, { ok: false, error: 'Invalid level' })
      return
    }
    const found = level - 1
    const clientMs = Number(body.elapsedMs)
    if (!Number.isFinite(clientMs) || clientMs < 0) {
      send(res, 400, { ok: false, error: 'Invalid run time' })
      return
    }
    // The server clock is the authority; the client time can only be shorter (paused tab etc.).
    const timeMs = Math.round(Math.min(clientMs, serverElapsed))
    if (serverElapsed < RUN_MIN_ELAPSED_MS && found > 0) {
      send(res, 400, { ok: false, error: 'Run submitted too quickly' })
      return
    }
    if (serverElapsed + 1500 < minRunMsFor(level) || timeMs + 1500 < minRunMsFor(level)) {
      send(res, 400, { ok: false, error: 'Level not plausible for run time' })
      return
    }
    if (timeMs > maxRunMsFor(level)) {
      send(res, 400, { ok: false, error: 'Run time not plausible for level' })
      return
    }
    const nonce = run.nonce
    if (!ctx && seenRuns.has(nonce)) {
      send(res, 409, { ok: false, error: 'Run already submitted' })
      return
    }
    seenRuns.set(nonce, Date.now())
    if (seenRuns.size > MAX_USED_RUNS) for (const [k, at] of seenRuns) if (Date.now() - at > RUN_TOKEN_MAX_AGE_MS) seenRuns.delete(k)

    const outcome = await updateDoc(async (loaded) => {
      const now = Date.now()
      const used = pruneUsed(loaded.usedRuns, now)
      const entries = normalize(loaded.entries)
      const prior = used.find((row) => row.id === nonce)
      if (prior) {
        const old = ctx && arcade.priorReceipt(ctx, prior)
        if (old) return { sc: old, status: 200, body: { ok: true, improved: Boolean(old.pb), entry: entries.find((e) => keyOf(e.player) === keyOf(player)) || null, entries } }
        return { status: 409, body: { ok: false, error: 'Run already submitted', entries } }
      }
      const key = keyOf(player)
      const existing = entries.find((e) => keyOf(e.player) === key)
      const candidate = { id: existing ? existing.id : 'wanted-' + slug(player), player, level, found, timeMs, updatedAt: new Date().toISOString() }
      const improved = !existing || better(candidate, existing)
      const next = improved ? normalize([...entries.filter((e) => keyOf(e.player) !== key), candidate]) : entries
      const sc = ctx ? arcade.receipt(ctx, ctx.game, candidate, entries, next, 'level') : null
      const nextUsed = [...used, { id: nonce, at: run.startedAt, ...(sc ? { sc } : {}) }]
      return { sc, write: { entries: next, usedRuns: nextUsed }, status: 200, body: { ok: true, improved, entry: improved ? candidate : existing, entries: next } }
    })
    if (ctx && outcome.sc) arcade.settle(ctx, run, outcome.sc)
    send(res, outcome.status, outcome.body)
  } catch (err) {
    console.error('wanted-leaderboard error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
    else send(res, 500, { ok: false, error: 'Leaderboard unavailable' })
  }
}
module.exports.minRunMsFor = minRunMsFor
module.exports.maxRunMsFor = maxRunMsFor
