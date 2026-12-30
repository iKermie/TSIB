// C'mon Ump! (Norm's profile) — High Score leaderboard.
// Additive, standalone Vercel serverless function. Does NOT touch StackMarket bank,
// Flappy leaderboard, Fishing leaderboard, Wanted leaderboard, or any existing API file.
// Storage: a NEW file "/ump_leaderboard.json" on the existing free Hobby drive "the-stack-flappy":
//   { entries: [ { id, player, score, accuracy, avgSpeedMs, pitches, correct, mode, badge, dateKey, updatedAt } ], usedRuns: [ { id, at } ],
//     dailyAttempts: [ { day, key, nonce, at } ] }
//
// Daily lock (hotfix 2026-12-29): the daily inning is the same seeded set of pitches for everyone all
// ET day, so only a player's FIRST daily start per America/New_York day counts. start_run with
// mode 'daily' records the attempt (CAS write) and binds the day + identity into the signed token.
// Later daily starts that day get a 'daily-practice' token: replays stay playable, but they pay no
// SC, earn no PB/#1 bonus and never post to the leaderboard.
//
// Anti-spoof: start_run hands out a stateless HMAC-signed run token (server start time + nonce).
// submit_score checks the token signature, single-use replay protection,
// Origin allowlist, rate limits, and strict score/accuracy/speed bounds.

const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')
const arcade = require('./arcade-rewards')

const MAX_ENTRIES = 50
const MAX_BODY_BYTES = 8 * 1024
const RUN_TOKEN_MAX_AGE_MS = 60 * 60 * 1000
const MAX_USED_RUNS = 5000
const HARD_MAX_PITCHES = 120
const MIN_PITCHES = 9
const HARD_MAX_SCORE = 16000
const HARD_MIN_SCORE = -1500
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])

const KNOWN_NAMES = ['Kermie', 'Mattio', 'Chin', 'Ian', 'Coach Sully', 'Ryan', 'Norm', 'Kirsten', 'Doof', 'Izzi']

class StorageUnavailable extends Error {
  constructor(message) {
    super(message)
    this.storage = true
  }
}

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

function cleanMode(value) {
  return value === 'daily' ? 'daily' : 'practice'
}
function cleanBadge(value, pitches, correct) {
  if (value === 'crown' && pitches >= 18 && correct === pitches) return 'crown'
  if (value === 'fire' && pitches >= 18) return 'fire'
  return ''
}
function cleanDateKey(value, mode) {
  if (mode === 'daily' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return mode === 'daily' ? new Date().toISOString().slice(0, 10) : 'practice'
}

// ---- daily lock ----
const DAILY_MODES = new Set(['daily', 'daily-practice', 'practice'])
const DAILY_PRACTICE_MSG = 'Daily already played, practice run, no SC'
const DAILY_KEEP_DAYS = 3
const ROSTER = { kermie: 'Kermie', mattio: 'Mattio', chin: 'Chin', ian: 'Ian', 'coach-sully': 'Coach Sully', ryan: 'Ryan', norm: 'Norm', kirsten: 'Kirsten', doof: 'Doof', izzi: 'Izzi' }

function etDay(ms) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms))
    const get = (t) => (parts.find((p) => p.type === t) || {}).value
    return get('year') + '-' + get('month') + '-' + get('day')
  } catch {
    return new Date(ms - 5 * 60 * 60 * 1000).toISOString().slice(0, 10)
  }
}

// Identity keys for the daily lock: the signed-in bank player (plus their roster name, so the same
// person can't also post signed-out under their own name) or, signed out, the leaderboard name.
// A signed-out name that belongs to a roster player also locks that player's bank id.
function dailyKeys(ownerId, name) {
  const keys = []
  if (ownerId) {
    keys.push('p:' + ownerId)
    if (ROSTER[ownerId]) keys.push('n:' + keyOf(ROSTER[ownerId]))
  }
  if (name) {
    const nk = 'n:' + keyOf(name)
    if (!keys.includes(nk)) keys.push(nk)
    const id = Object.keys(ROSTER).find((k) => keyOf(ROSTER[k]) === keyOf(name))
    if (id && !keys.includes('p:' + id)) keys.push('p:' + id)
  }
  return keys
}

function pruneDaily(list, today) {
  const cutoff = new Date(Date.parse(today + 'T12:00:00Z') - DAILY_KEEP_DAYS * 86400000).toISOString().slice(0, 10)
  return (Array.isArray(list) ? list : []).filter((r) => r && typeof r.day === 'string' && typeof r.key === 'string' && r.day >= cutoff).slice(-5000)
}
function dailyUsed(list, day, keys) {
  return (Array.isArray(list) ? list : []).some((r) => r && r.day === day && keys.includes(r.key))
}

function validEntry(e) {
  return e && typeof e === 'object'
    && typeof e.player === 'string' && cleanName(e.player) === e.player
    && Number.isInteger(e.score) && e.score >= HARD_MIN_SCORE && e.score <= HARD_MAX_SCORE
    && Number.isInteger(e.pitches) && e.pitches >= MIN_PITCHES && e.pitches <= HARD_MAX_PITCHES
    && Number.isInteger(e.correct) && e.correct >= 0 && e.correct <= e.pitches
    && Number.isFinite(e.accuracy) && e.accuracy >= 0 && e.accuracy <= 100
    && Number.isFinite(e.avgSpeedMs) && e.avgSpeedMs >= 50 && e.avgSpeedMs <= 5000
}

function better(a, b) {
  if (a.score !== b.score) return a.score > b.score
  if (a.accuracy !== b.accuracy) return a.accuracy > b.accuracy
  if (a.avgSpeedMs !== b.avgSpeedMs) return a.avgSpeedMs < b.avgSpeedMs
  return String(a.updatedAt) > String(b.updatedAt)
}

function compare(a, b) {
  return b.score - a.score
    || b.accuracy - a.accuracy
    || a.avgSpeedMs - b.avgSpeedMs
    || String(b.updatedAt).localeCompare(String(a.updatedAt))
    || a.player.localeCompare(b.player)
}

function normalize(entries) {
  const byKey = new Map()
  for (const raw of Array.isArray(entries) ? entries : []) {
    if (!validEntry(raw)) continue
    const mode = cleanMode(raw.mode)
    const entry = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : 'ump-' + slug(raw.player),
      player: raw.player,
      score: raw.score,
      accuracy: Math.round(raw.accuracy * 10) / 10,
      avgSpeedMs: Math.round(raw.avgSpeedMs),
      pitches: raw.pitches,
      correct: raw.correct,
      mode,
      badge: cleanBadge(raw.badge, raw.pitches, raw.correct),
      dateKey: cleanDateKey(raw.dateKey, mode),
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
  return b64url(crypto.createHmac('sha256', 'stack-ump-run-v1:' + key).update(payload).digest())
}
// The token is not bound to a player name: the inning can start under the default name ("Norm")
// and be posted under a different name pill on the finish screen. Old tokens that carry a
// player field stay valid (the field is ignored on submit).
function issueRunToken(owner, extra) {
  const payload = b64url(JSON.stringify({ startedAt: Date.now(), nonce: crypto.randomBytes(12).toString('hex'), ...(owner ? { owner } : {}), ...(extra || {}) }))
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
    if (!p || (p.player !== undefined && (typeof p.player !== 'string' || !cleanName(p.player))) || !Number.isFinite(p.startedAt) || typeof p.nonce !== 'string' || !p.nonce) return null
    if (p.dm !== undefined && (!DAILY_MODES.has(p.dm) || (p.dm !== 'practice' && (typeof p.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.day))))) return null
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
const UMP_DRIVE = 'the-stack-flappy'
const UMP_FILE = '/ump_leaderboard.json'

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
  console.error('ump drive read stale:', JSON.stringify({ drive, head, read: r && r.revision }))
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
    console.error('ump drive write conflict:', info.slice(0, 300))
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
  const r = fresh ? await driveReadFresh(UMP_DRIVE, UMP_FILE) : await driveRead(UMP_DRIVE, UMP_FILE)
  if (r.status === 404) return { entries: [], usedRuns: [], dailyAttempts: [], revision: r.revision }
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Ump file unreadable') }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) throw new StorageUnavailable('Ump file invalid')
  return { entries: parsed.entries, usedRuns: Array.isArray(parsed.usedRuns) ? parsed.usedRuns : [], dailyAttempts: Array.isArray(parsed.dailyAttempts) ? parsed.dailyAttempts : [], revision: r.revision }
}

async function updateDoc(mutate) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const loaded = await loadDoc(true)
    const result = await mutate(loaded)
    if (result.write === undefined) return result
    const ok = await driveWrite(UMP_DRIVE, UMP_FILE, JSON.stringify(result.write), loaded.revision)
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
  return (Array.isArray(list) ? list : [])
    .filter((row) => row && typeof row.id === 'string' && Number.isFinite(row.at) && now - row.at < RUN_TOKEN_MAX_AGE_MS * 2)
    .slice(-MAX_USED_RUNS)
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
        return { write: { entries: next, usedRuns: loaded.usedRuns, dailyAttempts: loaded.dailyAttempts }, status: 200, body: { ok: true, removed: target, entries: next } }
      })
      send(res, outcome.status, outcome.body)
      return
    }

    if (action === 'daily_status') {
      const owner = arcade.sessionOwner(req)
      const who = cleanName(body.player)
      const day = etDay(Date.now())
      const keys = dailyKeys(owner, owner ? '' : who)
      const loaded = await loadDoc(false)
      const played = keys.length ? dailyUsed(loaded.dailyAttempts, day, keys) : false
      send(res, 200, { ok: true, day, played, ...(played ? { message: DAILY_PRACTICE_MSG } : {}) })
      return
    }

    if (action === 'start_run') {
      // player is optional here; the name is validated on submit_score.
      const startPlayer = cleanName(body.player)
      const owner = arcade.sessionOwner(req)
      if (body.mode !== 'daily') {
        // Practice (random seed) runs, and older clients that don't say which mode they start.
        const legacy = body.mode === undefined
        send(res, 200, { ok: true, ...(startPlayer ? { player: startPlayer } : {}), runToken: issueRunToken(owner, legacy ? {} : { dm: 'practice' }), dailyPractice: false })
        return
      }
      const day = etDay(Date.now())
      const keys = dailyKeys(owner, owner ? '' : startPlayer)
      if (!keys.length) {
        send(res, 200, { ok: true, runToken: issueRunToken(owner, { dm: 'daily-practice', day }), mode: 'daily', dailyPractice: true, day, message: DAILY_PRACTICE_MSG })
        return
      }
      const outcome = await updateDoc(async (loaded) => {
        const attempts = pruneDaily(loaded.dailyAttempts, day)
        if (dailyUsed(attempts, day, keys)) return { replay: true }
        const now = Date.now()
        const nonce = crypto.randomBytes(12).toString('hex')
        const next = [...attempts, ...keys.map((key) => ({ day, key, nonce, at: now }))]
        return { replay: false, write: { entries: loaded.entries, usedRuns: loaded.usedRuns, dailyAttempts: next } }
      })
      send(res, 200, {
        ok: true,
        ...(startPlayer ? { player: startPlayer } : {}),
        runToken: issueRunToken(owner, { dm: outcome.replay ? 'daily-practice' : 'daily', day, dk: keys }),
        mode: 'daily',
        dailyPractice: outcome.replay,
        day,
        ...(outcome.replay ? { message: DAILY_PRACTICE_MSG } : {}),
      })
      return
    }

    const player = cleanName(ctx ? ctx.player : body.player)
    if (!player) {
      send(res, 400, { ok: false, error: 'Enter a name (1-20 letters, numbers, spaces)' })
      return
    }
    if (action !== 'submit_score') {
      send(res, 400, { ok: false, error: 'Unknown action' })
      return
    }

    const run = readRunToken(body.runToken)
    if (!run || arcade.ownerMismatch(ctx, run)) {
      send(res, 400, { ok: false, error: 'Invalid run token' })
      return
    }
    const serverElapsed = Date.now() - run.startedAt
    if (serverElapsed > RUN_TOKEN_MAX_AGE_MS || serverElapsed < -60 * 1000) {
      send(res, 400, { ok: false, error: 'Run expired' })
      return
    }
    if (body.finished !== true) {
      send(res, 400, { ok: false, error: 'Only finished innings can be posted' })
      return
    }

    const pitches = body.pitches
    const correct = body.correct
    const score = body.score
    const avgSpeedMs = Number(body.avgSpeedMs)
    if (!Number.isInteger(pitches) || pitches < MIN_PITCHES || pitches > HARD_MAX_PITCHES) {
      send(res, 400, { ok: false, error: 'Invalid pitch count' })
      return
    }
    if (!Number.isInteger(correct) || correct < 0 || correct > pitches) {
      send(res, 400, { ok: false, error: 'Invalid correct count' })
      return
    }
    if (!Number.isInteger(score) || score < HARD_MIN_SCORE || score > Math.min(HARD_MAX_SCORE, correct * 200)) {
      send(res, 400, { ok: false, error: 'Score out of bounds' })
      return
    }
    if (!Number.isFinite(avgSpeedMs) || avgSpeedMs < 50 || avgSpeedMs > 5000) {
      send(res, 400, { ok: false, error: 'Invalid call speed' })
      return
    }
    if (serverElapsed < pitches * 350) {
      send(res, 400, { ok: false, error: 'Inning submitted too quickly' })
      return
    }

    let mode = cleanMode(body.mode)
    const badge = cleanBadge(body.badge, pitches, correct)
    let dateKey = cleanDateKey(body.dateKey, mode)
    // Daily lock. The token decides, never the client body.
    //  dm 'daily'          -> official daily run (attempt recorded at start)
    //  dm 'daily-practice' -> daily replay: no SC, no post
    //  dm 'practice'       -> random-seed practice: unchanged
    //  no dm (legacy token from an older cached client): a daily submit is locked at submit time.
    const lockOwner = ctx ? ctx.playerId : (typeof run.owner === 'string' ? run.owner : null)
    let dailyPractice = false
    let legacyDaily = false
    if (run.dm === 'daily') {
      mode = 'daily'
      dateKey = run.day
    } else if (run.dm === 'daily-practice') {
      mode = 'daily'
      dateKey = run.day
      dailyPractice = true
    } else if (run.dm === 'practice') {
      mode = 'practice'
      dateKey = 'practice'
    } else if (mode === 'daily') {
      legacyDaily = true
      dateKey = etDay(run.startedAt)
    }
    const lockKeys = dailyKeys(lockOwner, lockOwner ? '' : player)
    if (run.dm === 'daily' && Array.isArray(run.dk) && !run.dk.some((k) => lockKeys.includes(k))) {
      // Signed-out post under a different name than the daily was started with.
      dailyPractice = true
    }
    const accuracy = Math.round((correct / pitches) * 1000) / 10

    const nonce = run.nonce
    if (!ctx && seenRuns.has(nonce)) {
      send(res, 409, { ok: false, error: 'Inning already submitted' })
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
        return { status: 409, body: { ok: false, error: 'Inning already submitted', entries } }
      }
      const key = keyOf(player)
      const existing = entries.find((e) => keyOf(e.player) === key)
      const candidate = {
        id: existing ? existing.id : 'ump-' + slug(player),
        player,
        score,
        accuracy,
        avgSpeedMs: Math.round(avgSpeedMs),
        pitches,
        correct,
        mode,
        badge,
        dateKey,
        updatedAt: new Date().toISOString(),
      }
      const improved = !existing || better(candidate, existing)
      const next = improved ? normalize([...entries.filter((e) => keyOf(e.player) !== key), candidate]) : entries
      const sc = ctx ? arcade.receipt(ctx, ctx.game, candidate, entries, next) : null
      let attempts = loaded.dailyAttempts
      if (legacyDaily && !dailyPractice) {
        const pruned = pruneDaily(attempts, dateKey)
        if (dailyUsed(pruned, dateKey, lockKeys)) dailyPractice = true
        else attempts = [...pruned, ...lockKeys.map((key) => ({ day: dateKey, key, nonce, at: now }))]
      }
      if (dailyPractice) {
        const zero = ctx ? { p: ctx.playerId, b: 0, pb: false, top: false } : null
        const nextUsed = [...used, { id: nonce, at: run.startedAt, ...(zero ? { sc: zero } : {}) }]
        return { sc: zero, write: { entries: loaded.entries, usedRuns: nextUsed, dailyAttempts: attempts }, status: 200, body: { ok: true, improved: false, practice: true, dailyPractice: true, message: DAILY_PRACTICE_MSG, entry: existing || null, entries } }
      }
      const nextUsed = [...used, { id: nonce, at: run.startedAt, ...(sc ? { sc } : {}) }]
      return { sc, write: { entries: next, usedRuns: nextUsed, dailyAttempts: attempts }, status: 200, body: { ok: true, improved, entry: improved ? candidate : existing, entries: next } }
    })
    if (ctx && outcome.sc) arcade.settle(ctx, run, outcome.sc)
    send(res, outcome.status, outcome.body)
  } catch (err) {
    console.error('ump-leaderboard error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
    else send(res, 500, { ok: false, error: 'Leaderboard unavailable' })
  }
}
