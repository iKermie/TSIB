// Flappy Phoenix leaderboard — Vercel serverless function backed by Vercel Drive (free Hobby drive).
// Storage: drive "the-stack-flappy", file "/flappy-leaderboard.json" => { entries: [ { id, player, score, rank, updatedAt } ], usedRuns }
// (its own drive, so Flappy writes can never contend with StackMarket bank writes; it migrates
// once from the legacy copy in drive "the-stack-data" the first time it is read).
// Anti-cheat: posting requires an unlocked StackMarket bank session (Authorization: Bearer <token>),
// server-signed single-use run tokens bound to that player, elapsed-time physics check,
// flap-log plausibility check, score cap, payload size cap, and admin-only entry edits.
// Drive is only written when a run beats the player's best (or by admin edits).
// Readable source: /workspace/stack_deploy/src/api_src/flappy-leaderboard.js (bundled with esbuild).

const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')
const arcade = require('./arcade-rewards')

const MAX_ENTRIES = 50
const MAX_SCORE = 250
const MAX_BODY_BYTES = 64 * 1024
const RUN_TOKEN_MAX_AGE_MS = 30 * 60 * 1000
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const MS_PER_PIPE = 1250
const MAX_USED_RUNS = 5000
const MAX_FLAPS = 6000
const SESSION_COOKIE_NAME = 'stack_bank_session'
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])

// Deterministic 60Hz Flappy Phoenix physics (must match FlappyPhoenix.tsx bit-for-bit)
const FLAPPY_W = 480
const FLAPPY_H = 720
const FLAPPY_GROUND = 86
const FLAPPY_BIRD_X = 128
const FLAPPY_HIT_R = 13
const FLAPPY_PIPE_W = 74
const FLAPPY_FIXED_DT = 1 / 60
const FLAPPY_GRAVITY = 1680
const FLAPPY_FLAP_VY = -455
const FLAPPY_MAX_TICKS = 36000

const ROSTER = ['Kermie', 'Mattio', 'Chin', 'Ian', 'Coach Sully', 'Ryan', 'Norm', 'Kirsten', 'Doof', 'Izzi']
const BANK_ROSTER = [
  { id: 'kermie', name: 'Kermie' },
  { id: 'mattio', name: 'Mattio' },
  { id: 'chin', name: 'Chin' },
  { id: 'ian', name: 'Ian' },
  { id: 'coach-sully', name: 'Coach Sully' },
  { id: 'ryan', name: 'Ryan' },
  { id: 'norm', name: 'Norm' },
  { id: 'kirsten', name: 'Kirsten' },
  { id: 'doof', name: 'Doof' },
  { id: 'izzi', name: 'Izzi' },
]
const RANKS = [
  { min: 100, name: 'Radiant' },
  { min: 70, name: 'Immortal' },
  { min: 50, name: 'Ascendant' },
  { min: 35, name: 'Diamond' },
  { min: 25, name: 'Platinum' },
  { min: 15, name: 'Gold' },
  { min: 10, name: 'Silver' },
  { min: 5, name: 'Bronze' },
  { min: 0, name: 'Iron' },
]

class StorageUnavailable extends Error {
  constructor(message) {
    super(message)
    this.storage = true
  }
}

function rankFor(score) {
  return RANKS.find((rank) => score >= rank.min)?.name ?? 'Iron'
}

function rosterName(value) {
  if (typeof value !== 'string') return ''
  if (/[<>]/.test(value) || /[\u0000-\u001f\u007f]/.test(value)) return ''
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (!trimmed || trimmed.length > 20) return ''
  return ROSTER.find((name) => name.toLowerCase() === trimmed.toLowerCase()) ?? ''
}

function cleanScore(value) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_SCORE) return null
  return value
}

function slug(player) {
  return player.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'player'
}

function keyOf(player) {
  return String(player).replace(/\s+/g, ' ').trim().toLowerCase()
}

function validEntry(entry) {
  return entry
    && typeof entry === 'object'
    && typeof entry.player === 'string'
    && Boolean(rosterName(entry.player))
    && Number.isInteger(entry.score)
    && entry.score >= 1
    && entry.score <= MAX_SCORE
}

function normalize(entries) {
  const byKey = new Map()
  for (const raw of entries) {
    if (!validEntry(raw)) continue
    const key = keyOf(raw.player)
    const entry = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : 'flappy-' + slug(raw.player),
      player: rosterName(raw.player),
      score: raw.score,
      rank: rankFor(raw.score),
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date(0).toISOString(),
    }
    const prev = byKey.get(key)
    if (!prev || entry.score > prev.score) byKey.set(key, entry)
  }
  return [...byKey.values()].sort((a, b) => b.score - a.score || a.player.localeCompare(b.player)).slice(0, MAX_ENTRIES)
}

// ---- key material ----
// Sign/encrypt with the dedicated STACK_SIGNING_SECRET / STACK_ENCRYPTION_SECRET only.
function keyList(primaryName) {
  const val = process.env[primaryName]
  if (!val) throw new Error(primaryName + ' is not set')
  return [val]
}

function signingKeys() {
  return keyList('STACK_SIGNING_SECRET')
}

function encryptionKeys() {
  return keyList('STACK_ENCRYPTION_SECRET')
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

// ---- signed run tokens ----
function runSigWith(key, payload) {
  return b64url(crypto.createHmac('sha256', 'flappy-run-v1:' + key).update(payload).digest())
}

function runSigOk(payload, givenSig) {
  if (typeof givenSig !== 'string' || !givenSig) return false
  let ok = false
  for (const key of signingKeys()) {
    if (safeEqual(runSigWith(key, payload), givenSig)) ok = true
  }
  return ok
}

function issueRunToken(player, playerId, seed) {
  const payload = b64url(JSON.stringify({ player, pid: playerId, seed: seed >>> 0, startedAt: Date.now(), nonce: crypto.randomBytes(12).toString('hex') }))
  return payload + '.' + runSigWith(signingKeys()[0], payload)
}

function readRunToken(runToken) {
  if (typeof runToken !== 'string' || runToken.length > 512) return null
  const parts = runToken.split('.')
  if (parts.length !== 2) return null
  if (!runSigOk(parts[0], parts[1])) return null
  try {
    const parsed = JSON.parse(fromB64url(parts[0]).toString('utf8'))
    if (!parsed || typeof parsed.player !== 'string' || !Number.isFinite(parsed.startedAt) || typeof parsed.nonce !== 'string' || !parsed.nonce) return null
    if (!Number.isInteger(parsed.seed) || parsed.seed < 0 || parsed.seed > 0xffffffff) return null
    return parsed
  } catch {
    return null
  }
}

function originAllowed(req) {
  const origin = headerValue(req, 'origin')
  return typeof origin === 'string' && ALLOWED_ORIGINS.has(origin.trim())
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

// ---- headers / admin auth ----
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
  const given = headerValue(req, 'x-stackmarket-secret')
  return secretMatches(given, process.env.STACKMARKET_ADMIN_SECRET)
}

// ---- Storage: Vercel Drive (free Hobby drives), authenticated with the deployment's OIDC token ----
// Writes are conditional on the revision read (ifRevision) and flushed before returning, so
// read-after-write is consistent and concurrent writers retry instead of clobbering.
// Fail closed: a missing file or read error is a 503, never an empty/seed board.
const DRIVE_BASE = 'https://api.vercel.com/v1/drives/'
const DRIVE_QUERY = '?projectId=prj_AkyUI80LU8w1eZZ655FIALS9TkiW&teamId=team_Vra1u7CvdZX7nEJtdhj7rIxy'
const FLAPPY_DRIVE = 'the-stack-flappy'
const LEGACY_DRIVE = 'the-stack-data'
const FLAPPY_FILE = '/flappy-leaderboard.json'
const BANK_DRIVE = 'the-stack-data'
const BANK_FILE = '/stackmarket-bank.json'

async function driveAuth() {
  let oidc = ''
  try {
    oidc = await getVercelOidcToken()
  } catch (err) {
    throw new StorageUnavailable('Drive auth unavailable: ' + (err && err.message))
  }
  if (!oidc) throw new StorageUnavailable('Drive auth unavailable (no OIDC token)')
  return { Authorization: 'Bearer ' + oidc }
}

function driveUrl(drive, op) {
  return DRIVE_BASE + drive + '/fs/' + op + DRIVE_QUERY
}

// Flush returns the drive's true head revision (a no-op when nothing is pending).
// Retries briefly while the drive is busy.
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

// Head reads can lag the drive by up to ~1 minute. For writes, poll until the read
// revision matches the flushed head (always verified against a real read).
async function driveReadFresh(drive, path) {
  const waits = [0, 300, 600, 1000, 1500, 2000, 3000, 4000, 5000, 6000]
  let head = null, r = null
  for (const w of waits) {
    if (w) await driveSleep(w)
    head = await driveFlush(drive)
    r = await driveRead(drive, path)
    if (!head || r.revision === head) return r
  }
  console.error('drive read stale:', JSON.stringify({ drive, head, read: r && r.revision }))
  throw new StorageUnavailable('Drive read behind head')
}


// Returns { status, revision, text }. status 404 when the file does not exist.
async function driveRead(drive, path) {
  let res
  try {
    res = await fetch(driveUrl(drive, 'read') + '&path=' + encodeURIComponent(path), {
      headers: await driveAuth(),
      cache: 'no-store',
    })
  } catch (err) {
    if (err && err.storage) throw err
    throw new StorageUnavailable('Drive read failed: ' + (err && err.message))
  }
  if (res.status === 404) {
    // A drive that was never flushed has no revision; flush (a no-op when clean) to get one.
    let revision = res.headers.get('drive-revision')
    if (!revision) revision = await driveFlush(drive)
    return { status: 404, revision, text: '' }
  }
  if (!res.ok) throw new StorageUnavailable('Drive read failed: ' + res.status)
  return { status: 200, revision: res.headers.get('drive-revision'), text: await res.text() }
}

// Conditional write + flush. Returns true on success, false on revision conflict.
async function driveWrite(drive, path, text, revision) {
  let url = driveUrl(drive, 'write') + '&path=' + encodeURIComponent(path)
  if (revision) url += '&ifRevision=' + encodeURIComponent(revision)
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...(await driveAuth()), 'Content-Type': 'application/octet-stream' },
    body: text,
  })
  if (res.status === 409) {
    // A 409 can mean the drive has writes that were never flushed (pending: true).
    // Flush them so the retry is not stuck conflicting forever.
    let info = ''
    try { info = await res.text() } catch {}
    console.error('drive write conflict:', info.slice(0, 300))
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

function driveSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseBoardDoc(text) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new StorageUnavailable('Leaderboard file unreadable')
  }
  const raw = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.entries) ? parsed.entries : null)
  if (!raw) throw new StorageUnavailable('Leaderboard file invalid')
  const usedRuns = parsed && !Array.isArray(parsed) && Array.isArray(parsed.usedRuns) ? parsed.usedRuns : []
  return { raw, usedRuns }
}

// Loads the raw stored entries plus the Flappy drive revision they were read at.
// If the Flappy drive has no board yet, the legacy copy is used (and flagged for migration).
async function loadRawWithRevision(fresh) {
  const r = fresh ? await driveReadFresh(FLAPPY_DRIVE, FLAPPY_FILE) : await driveRead(FLAPPY_DRIVE, FLAPPY_FILE)
  if (r.status === 200) return { ...parseBoardDoc(r.text), revision: r.revision, migrate: false }
  const legacy = await driveRead(LEGACY_DRIVE, FLAPPY_FILE)
  if (legacy.status !== 200) throw new StorageUnavailable('Leaderboard file missing')
  return { ...parseBoardDoc(legacy.text), revision: r.revision, migrate: true }
}


// ---- GET protection (free, in-memory per warm instance) ----
// Query strings never reach Drive more than once per 5s per instance: GETs are served from a
// short in-memory cache keyed on nothing but the route (invalidated on this instance's writes),
// and each client IP (from Vercel-set headers) gets at most 120 GETs per minute.
const GET_CACHE_MS = 5000
const GET_LIMIT = 120
const GET_WINDOW_MS = 60 * 1000
let getCache = null
const getHits = new Map()

function clientIp(req) {
  const headers = req.headers || {}
  const pick = (name) => {
    let raw = headers[name]
    if (Array.isArray(raw)) raw = raw[raw.length - 1]
    return typeof raw === 'string' ? raw.trim() : ''
  }
  const valid = (ip) => (ip && ip.length <= 64 && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : '')
  const lastHop = (value) => {
    const hops = value.split(',').map((part) => part.trim()).filter(Boolean)
    return hops.length ? hops[hops.length - 1] : ''
  }
  return valid(pick('x-real-ip')) || valid(lastHop(pick('x-vercel-forwarded-for'))) || valid(lastHop(pick('x-forwarded-for'))) || 'unknown'
}

// Returns seconds to wait when the IP is over its GET budget, else 0.
function getRateLimited(req) {
  const now = Date.now()
  if (getHits.size > 5000) {
    for (const [key, row] of getHits) if (now - row.start >= GET_WINDOW_MS) getHits.delete(key)
  }
  const ip = clientIp(req)
  let row = getHits.get(ip)
  if (!row || now - row.start >= GET_WINDOW_MS) {
    row = { start: now, count: 0 }
    getHits.set(ip, row)
  }
  row.count += 1
  return row.count > GET_LIMIT ? Math.max(1, Math.ceil((row.start + GET_WINDOW_MS - now) / 1000)) : 0
}

function cachedGet() {
  return getCache && Date.now() - getCache.at < GET_CACHE_MS ? getCache.body : null
}

function invalidateGetCache() {
  getCache = null
}

async function saveBoard(entries, revision, usedRuns) {
  const doc = { entries }
  if (Array.isArray(usedRuns) && usedRuns.length) doc.usedRuns = usedRuns
  const ok = await driveWrite(FLAPPY_DRIVE, FLAPPY_FILE, JSON.stringify(doc), revision)
  if (!ok) {
    const err = new Error('Drive revision conflict')
    err.conflict = true
    throw err
  }
  invalidateGetCache()
}

// Read-modify-write with optimistic concurrency: re-reads and retries on conflict.
async function updateBoard(mutate) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const loaded = await loadRawWithRevision(true)
    const result = await mutate(loaded.raw, loaded.usedRuns)
    if (result.write === undefined) return result
    try {
      await saveBoard(result.write, loaded.revision, result.usedRuns !== undefined ? result.usedRuns : loaded.usedRuns)
      return result
    } catch (err) {
      if (!err || !err.conflict) throw err
      await driveSleep(80 + Math.floor(Math.random() * 160))
    }
  }
  throw new StorageUnavailable('Drive busy, try again')
}

// One-time copy of the legacy board into the Flappy drive (conditional, so it is safe to race).
async function migrateIfNeeded(loaded) {
  if (!loaded.migrate) return
  try {
    await updateBoard(async (raw, usedRuns) => ({ write: raw, usedRuns }))
  } catch (err) {
    console.error('flappy migrate failed:', err && err.message)
  }
}

// ---- StackMarket bank session (read-only check against the bank file) ----
function secretsKey(material) {
  return crypto.createHash('sha256').update('stackmarket-secrets-v1:' + material).digest()
}

function decryptBankSecrets(parsed) {
  if (parsed && parsed.secrets && typeof parsed.secrets === 'object') return parsed.secrets
  const enc = parsed && parsed.secretsEnc
  if (!enc) return {}
  for (const material of encryptionKeys()) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', secretsKey(material), Buffer.from(enc.iv, 'base64'))
      decipher.setAuthTag(Buffer.from(enc.tag, 'base64'))
      const plain = Buffer.concat([decipher.update(Buffer.from(enc.data, 'base64')), decipher.final()]).toString('utf8')
      return JSON.parse(plain)
    } catch {}
  }
  throw new StorageUnavailable('Bank secrets unreadable')
}

function bearerToken(req) {
  const raw = headerValue(req, 'authorization')
  if (typeof raw !== 'string') return ''
  const match = /^Bearer\s+([A-Za-z0-9_.-]{10,400})$/.exec(raw.trim())
  return match ? match[1] : ''
}

const bankSessions = require('./bank-sessions')
function parseSession(token) {
  if (typeof token !== 'string' || !token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const payload = fromB64url(parts[0]).toString('utf8')
  const bits = payload.split('.')
  if (bits.length !== 3) return null
  const [pid, nonce, issued] = bits
  const player = BANK_ROSTER.find((row) => row.id === pid)
  const issuedAt = Number(issued)
  if (!player || !nonce || !Number.isFinite(issuedAt) || Date.now() - issuedAt > SESSION_TTL_MS) return null
  let ok = false
  for (const material of signingKeys()) {
    const sig = b64url(crypto.createHmac('sha256', 'stackmarket-session-v1:' + material).update(payload).digest())
    if (safeEqual(sig, parts[1])) ok = true
  }
  return ok ? { playerId: pid, player: player.name, nonce } : null
}

// Returns { playerId, player } for a live, unlocked bank session, or null.
// Uses driveReadFresh so locked accounts are revoked immediately with zero cache window.
async function authenticatedPlayer(req) {
  const session = parseSession(cookieValue(req, SESSION_COOKIE_NAME))
  if (!session) return null
  const r = await driveReadFresh(BANK_DRIVE, BANK_FILE)
  if (r.status !== 200) throw new StorageUnavailable('Bank file missing')
  let parsed
  try {
    parsed = JSON.parse(r.text)
  } catch {
    throw new StorageUnavailable('Bank file unreadable')
  }
  const secrets = decryptBankSecrets(parsed)
  const secret = secrets[session.playerId]
  if (!bankSessions.valid(secret, parsed && parsed.state, session.playerId, session.nonce)) return null
  return { playerId: session.playerId, player: session.player }
}

// ---- single-use run tokens ----
// Every submitted nonce is remembered in memory (per warm instance); nonces of runs that change
// the board are also persisted in the drive file, pruned past the token max age and hard-capped.
const seenRuns = new Map()

function rememberRun(nonce) {
  const now = Date.now()
  if (seenRuns.size > MAX_USED_RUNS) {
    for (const [key, at] of seenRuns) if (now - at > RUN_TOKEN_MAX_AGE_MS) seenRuns.delete(key)
  }
  seenRuns.set(nonce, now)
}

function pruneUsedRuns(list, now) {
  const kept = (Array.isArray(list) ? list : []).filter((row) => row && typeof row.id === 'string' && Number.isFinite(row.at) && now - row.at <= RUN_TOKEN_MAX_AGE_MS && row.at - now <= 60 * 1000)
  return kept.length > MAX_USED_RUNS ? kept.slice(kept.length - MAX_USED_RUNS) : kept
}

// ---- deterministic seeded Flappy Phoenix replay ----
function createRng(seed) {
  let a = seed >>> 0
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function flappyGapFor(score) {
  return Math.max(146, 180 - score * 1.15)
}

function flappySpeedFor(score) {
  return Math.min(236, 158 + score * 2.1)
}

function flappyHits(y, pipes) {
  if (y - FLAPPY_HIT_R < 0 || y + FLAPPY_HIT_R > FLAPPY_H - FLAPPY_GROUND) return true
  for (let i = 0; i < pipes.length; i++) {
    const pipe = pipes[i]
    const top = pipe.gapY - pipe.gap / 2
    const bot = pipe.gapY + pipe.gap / 2
    const nearX = Math.max(pipe.x, Math.min(FLAPPY_BIRD_X, pipe.x + FLAPPY_PIPE_W))
    const hitTop = Math.hypot(FLAPPY_BIRD_X - nearX, y - Math.max(0, Math.min(y, top))) < FLAPPY_HIT_R && y - FLAPPY_HIT_R < top
    const hitBot = y + FLAPPY_HIT_R > bot && Math.hypot(FLAPPY_BIRD_X - nearX, y - Math.min(FLAPPY_H, Math.max(y, bot))) < FLAPPY_HIT_R
    const insideX = FLAPPY_BIRD_X + FLAPPY_HIT_R > pipe.x && FLAPPY_BIRD_X - FLAPPY_HIT_R < pipe.x + FLAPPY_PIPE_W
    if (insideX && (y - FLAPPY_HIT_R < top || y + FLAPPY_HIT_R > bot || hitTop || hitBot)) return true
  }
  return false
}

// Replays integer 60Hz flap tick indices against the run's seeded pipe sequence.
// Returns { ok, score, ticks, died }.
function replayFlappy(seed, flaps) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return { ok: false, score: 0, ticks: 0, died: false }
  if (!Array.isArray(flaps) || flaps.length < 1 || flaps.length > MAX_FLAPS) return { ok: false, score: 0, ticks: 0, died: false }
  let prev = -1
  for (let i = 0; i < flaps.length; i++) {
    const tk = flaps[i]
    if (typeof tk !== 'number' || !Number.isInteger(tk) || tk <= prev || tk >= FLAPPY_MAX_TICKS) {
      return { ok: false, score: 0, ticks: 0, died: false }
    }
    prev = tk
  }
  if (flaps[0] !== 0) return { ok: false, score: 0, ticks: 0, died: false }

  const rand = createRng(seed)
  let y = FLAPPY_H * 0.42
  let vy = 0
  let score = 0
  let spawn = 0
  let pipes = []
  let flapIdx = 0
  const maxTick = Math.min(FLAPPY_MAX_TICKS, flaps[flaps.length - 1] + 300)

  for (let tick = 0; tick <= maxTick; tick++) {
    if (flapIdx < flaps.length && flaps[flapIdx] === tick) {
      vy = FLAPPY_FLAP_VY
      flapIdx++
    }
    vy += FLAPPY_GRAVITY * FLAPPY_FIXED_DT
    y += vy * FLAPPY_FIXED_DT
    spawn -= FLAPPY_FIXED_DT
    if (spawn <= 0) {
      const gap = flappyGapFor(score)
      const margin = 70
      pipes.push({
        x: FLAPPY_W + 20,
        gapY: margin + gap / 2 + rand() * (FLAPPY_H - FLAPPY_GROUND - margin * 2 - gap),
        gap,
        scored: false,
      })
      spawn = 1.55 - Math.min(0.28, score * 0.008)
    }
    const speed = flappySpeedFor(score)
    for (let i = 0; i < pipes.length; i++) {
      const pipe = pipes[i]
      pipe.x -= speed * FLAPPY_FIXED_DT
      if (!pipe.scored && pipe.x + FLAPPY_PIPE_W < FLAPPY_BIRD_X) {
        pipe.scored = true
        score += 1
      }
    }
    if (pipes.length && pipes[0].x + FLAPPY_PIPE_W <= -20) {
      pipes = pipes.filter((pipe) => pipe.x + FLAPPY_PIPE_W > -20)
    }
    if (flappyHits(y, pipes)) {
      // Reject trailing phantom flaps that occurred after death.
      if (flapIdx < flaps.length) return { ok: false, score, ticks: tick, died: true }
      return { ok: true, score, ticks: tick, died: true }
    }
  }
  return { ok: false, score, ticks: maxTick, died: false }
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
      let body = cachedGet()
      res.setHeader('X-Stack-Store', body ? 'memory' : 'drive')
      if (!body) {
        const loaded = await loadRawWithRevision()
        await migrateIfNeeded(loaded)
        body = { ok: true, entries: normalize(loaded.raw) }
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
    if (!ctx && !adminSecretOk(req) && !originAllowed(req)) {
      send(res, 403, { ok: false, error: 'Forbidden origin' })
      return
    }

    let body
    try {
      body = await readJson(req)
    } catch (err) {
      if (err && err.message === 'too large') send(res, 413, { ok: false, error: 'Payload too large' })
      else send(res, 400, { ok: false, error: 'Invalid JSON' })
      return
    }
    if (!body || typeof body !== 'object') body = {}
    const action = typeof body.action === 'string' ? body.action : ''
    if (ctx && action !== '') { send(res, 400, { ok: false, error: 'Unknown action' }); return }

    if (action === 'admin_delete_entry' || action === 'admin_set_score') {
      if (!adminSecretOk(req)) {
        send(res, 401, { ok: false, error: 'Unauthorized' })
        return
      }
      const id = typeof body.id === 'string' ? body.id : ''
      const score = body.score
      if (action === 'admin_set_score' && (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > MAX_SCORE)) {
        send(res, 400, { ok: false, error: 'Score must be an integer 0-' + MAX_SCORE })
        return
      }
      const outcome = await updateBoard(async (raw) => {
        const target = raw.find((entry) => entry && entry.id === id)
        if (!target) return { status: 404, body: { ok: false, error: 'Entry not found', entries: normalize(raw) } }
        if (action === 'admin_delete_entry') {
          const next = raw.filter((entry) => !(entry && entry.id === id))
          return { write: next, status: 200, body: { ok: true, removed: id, entries: normalize(next) } }
        }
        const next = raw.map((entry) => (entry && entry.id === id ? { ...entry, score, rank: rankFor(score), updatedAt: new Date().toISOString() } : entry))
        return { write: next, status: 200, body: { ok: true, id, score, rank: rankFor(score), entries: normalize(next) } }
      })
      send(res, outcome.status, outcome.body)
      return
    }

    // Everything else (start_run, score submit) needs an unlocked StackMarket bank session.
    const auth = ctx ? { playerId: ctx.playerId, player: ctx.player } : await authenticatedPlayer(req)
    if (!auth) {
      send(res, 401, { ok: false, error: 'Unlock your StackMarket bank to post scores', needsBank: true })
      return
    }
    const player = auth.player
    if (body.player !== undefined && rosterName(body.player) !== player) {
      send(res, 403, { ok: false, error: 'You can only post scores as yourself' })
      return
    }

    if (action === 'start_run') {
      const seed = crypto.randomBytes(4).readUInt32BE(0)
      send(res, 200, { ok: true, player, seed, runToken: issueRunToken(player, auth.playerId, seed) })
      return
    }

    const score = cleanScore(body.score)
    if (score == null) {
      send(res, 400, { ok: false, error: 'Score must be an integer 0-' + MAX_SCORE })
      return
    }

    const run = readRunToken(body.runToken)
    if (!run || run.player !== player || (run.pid !== undefined && run.pid !== auth.playerId)) {
      send(res, 400, { ok: false, error: 'Invalid run' })
      return
    }
    const elapsed = Date.now() - run.startedAt
    if (elapsed < 0 || elapsed > RUN_TOKEN_MAX_AGE_MS) {
      send(res, 400, { ok: false, error: 'Invalid run' })
      return
    }
    const nonce = run.nonce
    if (!ctx && seenRuns.has(nonce)) {
      send(res, 409, { ok: false, error: 'Run already submitted' })
      return
    }
    // Burn the token on every submission attempt (even too-fast or non-improving ones).
    rememberRun(nonce)
    if (elapsed < score * MS_PER_PIPE) {
      send(res, 400, { ok: false, error: 'Invalid run timing' })
      return
    }
    const sim = replayFlappy(run.seed, body.flaps)
    if (!sim.ok || sim.score !== score) {
      send(res, 400, { ok: false, error: 'Invalid run replay' })
      return
    }

    if (ctx) {
      // Paid runs always record a receipt so the bank credit is recoverable and single-use.
      const paid = await updateBoard(async (raw, usedRuns) => {
        const used = pruneUsedRuns(usedRuns, Date.now())
        const entries = normalize(raw)
        const who = keyOf(player)
        const existing = entries.find((item) => keyOf(item.player) === who)
        const prior = used.find((row) => row.id === nonce)
        if (prior) {
          const old = arcade.priorReceipt(ctx, prior)
          if (old) return { sc: old, status: 200, body: { ok: true, improved: Boolean(old.pb), entry: existing || null, entries } }
          return { status: 409, body: { ok: false, error: 'Run already submitted', entries } }
        }
        const pipes = sim.score
        const improved = pipes >= 1 && (!existing || pipes > existing.score)
        const entry = improved ? {
          id: existing ? existing.id : 'flappy-' + slug(player),
          player,
          score: pipes,
          rank: rankFor(pipes),
          updatedAt: new Date().toISOString(),
        } : (existing || null)
        const next = improved ? normalize([...entries.filter((item) => keyOf(item.player) !== who), entry]) : entries
        const sc = arcade.receipt(ctx, 'flappy', { score: pipes }, entries, next)
        return { sc, write: improved ? next : raw, usedRuns: [...used, { id: nonce, at: run.startedAt, sc }], status: 200, body: { ok: true, improved, entry, entries: next } }
      })
      if (paid.sc) arcade.settle(ctx, run, paid.sc)
      send(res, paid.status, paid.body)
      return
    }

    // Read-only first: runs that do not beat the player's best never write to Drive.
    const loaded = await loadRawWithRevision()
    const now = Date.now()
    if (pruneUsedRuns(loaded.usedRuns, now).some((row) => row.id === nonce)) {
      send(res, 409, { ok: false, error: 'Run already submitted' })
      return
    }
    const key = keyOf(player)
    const current = normalize(loaded.raw)
    const best = current.find((item) => keyOf(item.player) === key)
    if (score < 1 || (best && score <= best.score)) {
      send(res, 200, { ok: true, improved: false, entry: best || null, entries: current })
      return
    }

    const outcome = await updateBoard(async (raw, usedRuns) => {
      const stamp = Date.now()
      const used = pruneUsedRuns(usedRuns, stamp)
      const entries = normalize(raw)
      if (used.some((row) => row.id === nonce)) {
        return { status: 409, body: { ok: false, error: 'Run already submitted', entries } }
      }
      const existing = entries.find((item) => keyOf(item.player) === key)
      if (existing && score <= existing.score) {
        return { status: 200, body: { ok: true, improved: false, entry: existing, entries } }
      }
      const entry = {
        id: existing ? existing.id : 'flappy-' + slug(player),
        player,
        score,
        rank: rankFor(score),
        updatedAt: new Date().toISOString(),
      }
      const next = normalize([...entries.filter((item) => keyOf(item.player) !== key), entry])
      return { write: next, usedRuns: [...used, { id: nonce, at: run.startedAt }], status: 200, body: { ok: true, improved: true, entry, entries: next } }
    })

    send(res, outcome.status, outcome.body)
  } catch (err) {
    console.error('flappy-leaderboard error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
    else send(res, 500, { ok: false, error: 'Leaderboard unavailable' })
  }
}
module.exports.replayFlappy = replayFlappy
module.exports.createRng = createRng
module.exports.issueRunToken = issueRunToken
module.exports.readRunToken = readRunToken
