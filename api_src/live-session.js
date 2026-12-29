// LIVE card state — Vercel serverless function (Hobby, free). Lets Kermie turn the Command
// LIVE card on/off and light up / dim any of the 7 core Stackers from the site.
// Storage: a NEW small file "/live_session_state.json" on the existing free Hobby drive
// "the-stack-flappy": { active, players, updatedAt }. No other Drive file is ever written here.
//
// Auth: edits require Kermie's existing StackMarket session cookie (stack_bank_session signed in
// as Kermie, verified exactly like stackmarket-bank.js: HMAC + stored nonce + 30-day TTL) or the
// x-stackmarket-secret admin header. The bank file /stackmarket-bank.json is only READ (to check
// Kermie's session nonce); it is never written by this function.
//
// GET  /api/live-session -> { ok, active, players, updatedAt, canEdit }  (always no-store)
// POST /api/live-session { active, players } -> same shape (canEdit: true)

const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')

const CORE_STACKERS = ['Kermie', 'Ryan', 'Ian', 'Norm', 'Coach Sully', 'Chin', 'Mattio']
const DEFAULT_STATE = { active: true, players: ['Kermie', 'Ryan', 'Ian', 'Norm', 'Coach Sully'], updatedAt: null }
const MAX_BODY_BYTES = 2 * 1024
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])

const SESSION_COOKIE_NAME = 'stack_bank_session'
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const KERMIE_ID = 'kermie'

class StorageUnavailable extends Error {
  constructor(message) {
    super(message)
    this.storage = true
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
function cookieValue(req, name) {
  const raw = headerValue(req, 'cookie')
  if (typeof raw !== 'string' || !raw) return ''
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    if (part.slice(0, idx).trim() === name) {
      const val = part.slice(idx + 1).trim()
      try { return decodeURIComponent(val) } catch { return val }
    }
  }
  return ''
}

// ---- Kermie session check (mirrors stackmarket-bank.js verification; read-only) ----
function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function safeEqual(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
function sessionSig(payload, material) {
  return b64url(crypto.createHmac('sha256', 'stackmarket-session-v1:' + material).update(payload).digest())
}
function secretsKey(material) {
  return crypto.createHash('sha256').update('stackmarket-secrets-v1:' + material).digest()
}
function decryptSecrets(parsed) {
  if (!parsed || typeof parsed !== 'object' || !parsed.secretsEnc) return (parsed && parsed.secrets) || {}
  const enc = parsed.secretsEnc
  const material = process.env.STACK_ENCRYPTION_SECRET
  if (!material) throw new Error('STACK_ENCRYPTION_SECRET is not set')
  const decipher = crypto.createDecipheriv('aes-256-gcm', secretsKey(material), Buffer.from(enc.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(enc.tag, 'base64'))
  const plain = Buffer.concat([decipher.update(Buffer.from(enc.data, 'base64')), decipher.final()]).toString('utf8')
  return JSON.parse(plain)
}

// Cheap pre-check: only look at the bank if the cookie is well-formed and claims Kermie.
function cookieClaimsKermie(token) {
  if (typeof token !== 'string' || !token || token.length > 512) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  let payload
  try {
    payload = Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
  } catch {
    return null
  }
  const bits = payload.split('.')
  if (bits.length !== 3 || bits[0] !== KERMIE_ID) return null
  return { payload, nonce: bits[1], issued: bits[2], sig: parts[1] }
}

const bankSessions = require('./bank-sessions')
function verifyKermieSession(claims, secrets, state) {
  const signing = process.env.STACK_SIGNING_SECRET
  if (!signing) return false
  let ok = false
  if (safeEqual(sessionSig(claims.payload, signing), claims.sig)) ok = true
  if (!ok) return false
  const secret = secrets && secrets[KERMIE_ID]
  if (!bankSessions.valid(secret, state, KERMIE_ID, claims.nonce)) return false
  const issuedAt = Number(claims.issued)
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > SESSION_TTL_MS) return false
  return true
}

let bankNonceCache = null // { secrets, at }
const BANK_CACHE_MS = 15 * 1000
async function kermieSignedIn(req) {
  const claims = cookieClaimsKermie(cookieValue(req, SESSION_COOKIE_NAME))
  if (!claims) return false
  try {
    let secrets, state
    if (bankNonceCache && Date.now() - bankNonceCache.at < BANK_CACHE_MS && (Date.now() - Number(claims.issued) > BANK_CACHE_MS + 60000 || verifyKermieSession(claims, bankNonceCache.secrets, bankNonceCache.state))) {
      secrets = bankNonceCache.secrets
      state = bankNonceCache.state
    } else {
      const r = await driveRead(BANK_DRIVE, BANK_FILE)
      if (r.status !== 200) return false
      const parsed = JSON.parse(r.text)
      secrets = decryptSecrets(parsed)
      state = parsed && parsed.state
      bankNonceCache = { secrets, state, at: Date.now() }
    }
    return verifyKermieSession(claims, secrets, state)
  } catch (err) {
    console.error('live-session auth check failed:', err && err.message)
    return false
  }
}
async function canEditFor(req) {
  if (adminSecretOk(req)) return true
  return kermieSignedIn(req)
}

// ---- Drive storage ----
const DRIVE_BASE = 'https://api.vercel.com/v1/drives/'
const DRIVE_QUERY = '?projectId=prj_AkyUI80LU8w1eZZ655FIALS9TkiW&teamId=team_Vra1u7CvdZX7nEJtdhj7rIxy'
const STATE_DRIVE = 'the-stack-flappy'
const STATE_FILE = '/live_session_state.json'
const BANK_DRIVE = 'the-stack-data'
const BANK_FILE = '/stackmarket-bank.json'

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
  console.error('live-session drive read stale:', JSON.stringify({ head, read: r && r.revision }))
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

function cleanPlayers(list) {
  if (!Array.isArray(list)) return null
  const set = new Set()
  for (const raw of list) {
    if (typeof raw !== 'string') return null
    const name = CORE_STACKERS.find((n) => n.toLowerCase() === raw.trim().toLowerCase())
    if (!name) return null
    set.add(name)
  }
  return CORE_STACKERS.filter((n) => set.has(n))
}

function parseState(text) {
  let parsed
  try { parsed = JSON.parse(text) } catch { throw new StorageUnavailable('Live state unreadable') }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.active !== 'boolean') throw new StorageUnavailable('Live state invalid')
  const players = cleanPlayers(parsed.players)
  if (!players) throw new StorageUnavailable('Live state invalid')
  return { active: parsed.active, players, updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null }
}

async function loadState(fresh) {
  const r = fresh ? await driveReadFresh(STATE_DRIVE, STATE_FILE) : await driveRead(STATE_DRIVE, STATE_FILE)
  if (r.status === 404) return { ...DEFAULT_STATE, revision: r.revision, missing: true }
  return { ...parseState(r.text), revision: r.revision, missing: false }
}

const STATE_CACHE_MS = 10 * 1000
let stateCache = null // { state, at }

async function cachedState() {
  if (stateCache && Date.now() - stateCache.at < STATE_CACHE_MS) return stateCache.state
  const loaded = await loadState(false)
  const state = { active: loaded.active, players: loaded.players, updatedAt: loaded.updatedAt }
  stateCache = { state, at: Date.now() }
  return state
}

async function saveState(next) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const loaded = await loadState(true)
    const ok = await driveWrite(STATE_DRIVE, STATE_FILE, JSON.stringify(next), loaded.revision)
    if (ok) {
      stateCache = { state: next, at: Date.now() }
      return next
    }
    await driveSleep(80 + Math.floor(Math.random() * 160))
  }
  throw new StorageUnavailable('Drive busy, try again')
}

// ---- rate limits (per warm instance) ----
const WINDOW_MS = 60 * 1000
function makeLimiter(max) {
  const hits = new Map()
  return (req) => {
    const now = Date.now()
    if (hits.size > 5000) for (const [k, row] of hits) if (now - row.start >= WINDOW_MS) hits.delete(k)
    const ip = clientIp(req)
    let row = hits.get(ip)
    if (!row || now - row.start >= WINDOW_MS) { row = { start: now, count: 0 }; hits.set(ip, row) }
    row.count += 1
    return row.count > max ? Math.max(1, Math.ceil((row.start + WINDOW_MS - now) / 1000)) : 0
  }
}
const getRateLimited = makeLimiter(120)
const postRateLimited = makeLimiter(40)

function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Vary', 'Cookie')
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
      const canEdit = await canEditFor(req)
      let state
      try {
        state = canEdit ? await (async () => { const l = await loadState(false); return { active: l.active, players: l.players, updatedAt: l.updatedAt } })() : await cachedState()
      } catch (err) {
        // Never break the Home screen: fall back to the last known state or the default.
        console.error('live-session read failed:', err && err.message)
        state = stateCache ? stateCache.state : { ...DEFAULT_STATE }
      }
      send(res, 200, { ok: true, active: state.active, players: state.players, updatedAt: state.updatedAt, canEdit })
      return
    }
    if (req.method !== 'POST') {
      send(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    const isAdmin = adminSecretOk(req)
    if (!isAdmin && !originAllowed(req)) {
      send(res, 403, { ok: false, error: 'Forbidden origin' })
      return
    }
    if (postRateLimited(req)) {
      send(res, 429, { ok: false, error: 'Too many requests, slow down' })
      return
    }
    if (!isAdmin && !(await kermieSignedIn(req))) {
      send(res, 401, { ok: false, error: 'Kermie login required' })
      return
    }
    let body
    try { body = await readJson(req) } catch (err) {
      if (err && err.message === 'too large') send(res, 413, { ok: false, error: 'Payload too large' })
      else send(res, 400, { ok: false, error: 'Invalid JSON' })
      return
    }
    if (!body || typeof body !== 'object' || typeof body.active !== 'boolean') {
      send(res, 400, { ok: false, error: 'active must be true or false' })
      return
    }
    const players = cleanPlayers(body.players)
    if (!players) {
      send(res, 400, { ok: false, error: 'players must be core Stacker names' })
      return
    }
    const saved = await saveState({ active: body.active, players, updatedAt: new Date().toISOString() })
    send(res, 200, { ok: true, active: saved.active, players: saved.players, updatedAt: saved.updatedAt, canEdit: true })
  } catch (err) {
    console.error('live-session error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
    else send(res, 500, { ok: false, error: 'Live session unavailable' })
  }
}
