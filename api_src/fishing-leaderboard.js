// Stack Fishing (Doof's profile) — Biggest Catch leaderboard.
// Additive, standalone Vercel serverless function. It does NOT touch the StackMarket bank,
// Flappy leaderboard, or any existing API file.
// Storage: a NEW file "/stack-fishing.json" on the existing free Hobby drive "the-stack-flappy":
//   { entries: [ { id, player, fish, rarity, weight, points, clean, updatedAt } ], usedCasts: [ { id, at } ] }
// The Flappy board file "/flappy-leaderboard.json" is never read or written here.
// Posting requires an unlocked StackMarket bank session cookie (read-only check, same rules as Flappy).
// The server picks the fish + weight from a signed, single-use cast token seed, so the client can
// only report whether the catch landed and whether it was clean. Points are computed server-side.
// Free to play: no Stack Cash is involved anywhere.

const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')
const fishingGear = require('./fishing-gear')
const fishingCases = require('./fishing-cases')
const rodRanks = require('./rod-ranks')

const MAX_ENTRIES = 50
const MAX_BODY_BYTES = 8 * 1024
const CAST_TOKEN_MAX_AGE_MS = 20 * 60 * 1000
const CAST_MIN_ELAPSED_MS = 2500
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const MAX_USED_CASTS = 5000
const SESSION_COOKIE_NAME = 'stack_bank_session'
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])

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

// Species table — must match src/components/StackFishing.tsx exactly.
const SPECIES = [
  { id: 'iron-sardine', name: 'Iron Sardine', rarity: 'Common', tier: 0, wMin: 0.4, wMax: 1.8, base: 10 },
  { id: 'bronze-perch', name: 'Bronze Perch', rarity: 'Common', tier: 0, wMin: 0.8, wMax: 2.6, base: 12 },
  { id: 'pile-minnow', name: 'Pile Minnow', rarity: 'Common', tier: 0, wMin: 0.2, wMax: 0.9, base: 8 },
  { id: 'silver-bass', name: 'Silver Bass', rarity: 'Uncommon', tier: 1, wMin: 1.6, wMax: 5.2, base: 22 },
  { id: 'spike-catfish', name: 'Spike Catfish', rarity: 'Uncommon', tier: 1, wMin: 2.0, wMax: 7.5, base: 26 },
  { id: 'clump-bluegill', name: 'Clump Bluegill', rarity: 'Uncommon', tier: 1, wMin: 0.9, wMax: 3.1, base: 20 },
  { id: 'platinum-pike', name: 'Platinum Pike', rarity: 'Rare', tier: 2, wMin: 4.0, wMax: 12.0, base: 45 },
  { id: 'ascendant-trout', name: 'Ascendant Trout', rarity: 'Rare', tier: 2, wMin: 3.0, wMax: 9.5, base: 42 },
  { id: 'immortal-tuna', name: 'Immortal Tuna', rarity: 'Epic', tier: 3, wMin: 18.0, wMax: 60.0, base: 90 },
  { id: 'radiant-koi', name: 'Radiant Koi', rarity: 'Epic', tier: 3, wMin: 5.0, wMax: 16.0, base: 95 },
  { id: 'golden-doof-carp', name: 'Golden Doof Carp', rarity: 'Legendary', tier: 4, wMin: 12.0, wMax: 38.0, base: 180 },
  { id: 'kodak-swordfish', name: 'Kodak Swordfish', rarity: 'Legendary', tier: 4, wMin: 40.0, wMax: 120.0, base: 200 },
  { id: 'radiant-leviathan', name: 'Stack Leviathan', rarity: 'Mythic', tier: 5, wMin: 90.0, wMax: 260.0, base: 420 },
  { id: 'phoenix-eel', name: 'Phoenix Eel', rarity: 'Mythic', tier: 5, wMin: 25.0, wMax: 70.0, base: 400 },
]
const TIER_WEIGHTS = [46, 27, 16, 7.5, 2.8, 0.7]

class StorageUnavailable extends Error {
  constructor(message) {
    super(message)
    this.storage = true
  }
}

function createRng(seed) {
  let a = seed >>> 0
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Deterministic catch roll for a cast seed (same math on the client).
function rollCatch(seed) {
  const rand = createRng(seed)
  const total = TIER_WEIGHTS.reduce((a, b) => a + b, 0)
  let pick = rand() * total
  let tier = 0
  for (let i = 0; i < TIER_WEIGHTS.length; i++) {
    pick -= TIER_WEIGHTS[i]
    if (pick < 0) { tier = i; break }
    tier = i
  }
  const pool = SPECIES.filter((s) => s.tier === tier)
  const species = pool[Math.floor(rand() * pool.length) % pool.length]
  const weight = Math.round((species.wMin + rand() * (species.wMax - species.wMin)) * 10) / 10
  return { species, weight }
}

function pointsFor(species, weight, clean) {
  const base = species.base + Math.round(weight * 3)
  return clean ? base + Math.round(base * 0.25) : base
}

// Player names are typed by the visitor (no PIN). 1-20 chars: letters (any language), digits,
// spaces and . _ ' - only; no control chars or markup. Known Stacker names are canonicalized.
const KNOWN_NAMES = BANK_ROSTER.map((r) => r.name)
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
    && typeof e.fish === 'string' && SPECIES.some((s) => s.name === e.fish)
    && typeof e.weight === 'number' && Number.isFinite(e.weight) && e.weight > 0 && e.weight <= fishingGear.MAX_WEIGHT
    && Number.isInteger(e.points) && e.points >= 0 && e.points <= 5000
}

function normalize(entries) {
  const byKey = new Map()
  for (const raw of Array.isArray(entries) ? entries : []) {
    if (!validEntry(raw)) continue
    const species = SPECIES.find((s) => s.name === raw.fish)
    const entry = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : 'fishing-' + slug(raw.player),
      player: raw.player,
      fish: raw.fish,
      rarity: species.rarity,
      weight: Math.round(raw.weight * 10) / 10,
      points: raw.points,
      clean: raw.clean === true,
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date(0).toISOString(),
    }
    const prev = byKey.get(keyOf(entry.player))
    if (!prev || entry.weight > prev.weight || (entry.weight === prev.weight && entry.points > prev.points)) byKey.set(keyOf(entry.player), entry)
  }
  return [...byKey.values()].sort((a, b) => b.weight - a.weight || b.points - a.points || a.player.localeCompare(b.player)).slice(0, MAX_ENTRIES)
}

// ---- keys / signing ----
function signingKeys() {
  const val = process.env.STACK_SIGNING_SECRET
  if (!val) throw new Error('STACK_SIGNING_SECRET is not set')
  return [val]
}
function encryptionKeys() {
  const val = process.env.STACK_ENCRYPTION_SECRET
  if (!val) throw new Error('STACK_ENCRYPTION_SECRET is not set')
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
function castSig(key, payload) {
  return b64url(crypto.createHmac('sha256', 'stack-fishing-cast-v1:' + key).update(payload).digest())
}
function issueCastToken(player, seed) {
  const payload = b64url(JSON.stringify(fishingCases.stamp({ player, seed: seed >>> 0, startedAt: Date.now(), nonce: crypto.randomBytes(12).toString('hex') }, null)))
  return payload + '.' + castSig(signingKeys()[0], payload)
}
function readCastToken(token) {
  if (typeof token !== 'string' || token.length > 768) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  let ok = false
  for (const key of signingKeys()) if (safeEqual(castSig(key, parts[0]), parts[1])) ok = true
  if (!ok) return null
  try {
    const p = JSON.parse(fromB64url(parts[0]).toString('utf8'))
    if (!p || typeof p.player !== 'string' || !cleanName(p.player) || !Number.isFinite(p.startedAt) || typeof p.nonce !== 'string' || !p.nonce) return null
    if (!Number.isInteger(p.seed) || p.seed < 0 || p.seed > 0xffffffff) return null
    if (p.gear !== undefined && !fishingGear.decode(p.gear)) return null
    if (p.sunken !== undefined && !fishingCases.isCase(p.sunken)) return null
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
  if (typeof origin !== 'string') return false
  if (ALLOWED_ORIGINS.has(origin.trim())) return true
  // Preview deployments: allow the preview's own origin only.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
    try { return new URL(origin).host === headerValue(req, 'host') } catch { return false }
  }
  return false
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
const FISH_DRIVE = 'the-stack-flappy'
const FISH_FILE = '/stack-fishing.json'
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
  for (let attempt = 0; ; attempt++) {
    try { return await driveReadOnce(drive, path) } catch (err) {
      if (attempt >= 2 || !/Drive read failed: (429|500|502|503|504)/.test(String(err && err.message))) throw err
      await driveSleep(200 * (attempt + 1))
    }
  }
}

async function driveReadOnce(drive, path) {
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
  console.error('fishing drive read stale:', JSON.stringify({ drive, head, read: r && r.revision }))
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
    console.error('fishing drive write conflict:', info.slice(0, 300))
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

// A missing fishing file (first ever use) is an empty board. Any other read problem fails closed (503).
async function loadDoc(fresh) {
  const r = fresh ? await driveReadFresh(FISH_DRIVE, FISH_FILE) : await driveRead(FISH_DRIVE, FISH_FILE)
  if (r.status === 404) return { entries: [], usedCasts: [], doc: {}, revision: r.revision }
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Fishing file unreadable') }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) throw new StorageUnavailable('Fishing file invalid')
  return { entries: parsed.entries, usedCasts: Array.isArray(parsed.usedCasts) ? parsed.usedCasts : [], doc: parsed, revision: r.revision }
}

// Keep every other stored field (e.g. the one-time catch record) when the board is rewritten.
function withDoc(loaded, fields) {
  return { ...(loaded.doc || {}), ...fields }
}

// ---- one-time special catch ----
const CALHOUN_SELL_VALUE = 6900
function calhounOf(loaded) {
  const c = loaded && loaded.doc && loaded.doc.calhoun
  return c && typeof c === 'object' && typeof c.playerId === 'string' ? c : null
}
function isCalhounNonce(c, nonce) {
  return Boolean(c && typeof c.nonce === 'string' && c.nonce && c.nonce === nonce)
}
function calhounBody() {
  return { celebration: 'calhoun', special: { fish: 'Calhoun', rarity: 'Mythic', sellValue: CALHOUN_SELL_VALUE } }
}

async function updateDoc(mutate) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const loaded = await loadDoc(true)
    const result = await mutate(loaded)
    if (result.write === undefined) return result
    const ok = await driveWrite(FISH_DRIVE, FISH_FILE, JSON.stringify(result.write), loaded.revision)
    if (ok) { getCache = null; return result }
    await driveSleep(80 + Math.floor(Math.random() * 160))
  }
  throw new StorageUnavailable('Drive busy, try again')
}

// ---- bank session (read-only) ----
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
async function authenticatedPlayer(req) {
  const session = parseSession(cookieValue(req, SESSION_COOKIE_NAME))
  if (!session) return null
  const r = await driveReadFresh(BANK_DRIVE, BANK_FILE)
  if (r.status !== 200) throw new StorageUnavailable('Bank file missing')
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Bank file unreadable') }
  const secrets = decryptBankSecrets(parsed)
  const secret = secrets[session.playerId]
  if (!bankSessions.valid(secret, parsed && parsed.state, session.playerId, session.nonce)) return null
  return { playerId: session.playerId, player: session.player }
}


// ---- Rod ranks: count every landed fish once, in the bank (state.rodRanks), CAS-protected. ----
// Production only: a preview must never write the live bank.
async function bankBatchWrite(text, revision) {
  const res = await fetch(driveUrl(BANK_DRIVE, 'batch'), {
    method: 'POST',
    headers: { ...(await driveAuth()), 'Content-Type': 'application/json' },
    body: JSON.stringify({ ops: [{ op: 'write', path: BANK_FILE, content: Buffer.from(text).toString('base64') }], ifRevision: revision, flush: true }),
  })
  if (res.status === 409 || res.status === 429) { try { await res.text() } catch {} try { await driveFlush(BANK_DRIVE) } catch {} return false }
  if (!res.ok) { try { await res.text() } catch {} throw new StorageUnavailable('Bank write failed: ' + res.status) }
  return true
}

async function readBankDoc(fresh) {
  const r = fresh ? await driveReadFresh(BANK_DRIVE, BANK_FILE) : await driveRead(BANK_DRIVE, BANK_FILE)
  if (r.status !== 200) throw new StorageUnavailable('Bank file missing')
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Bank file unreadable') }
  if (!parsed || typeof parsed !== 'object' || !parsed.state || typeof parsed.state !== 'object') throw new StorageUnavailable('Bank file unreadable')
  return { parsed, revision: r.revision }
}

// Rod ranks for display. Before the production seed runs, show the provable history.
function ranksFromBank(state, fishingDoc) {
  if (rodRanks.ledgerOf(state) && state.rodRanks.seededAt) return rodRanks.allRanks(state)
  const { counts } = rodRanks.historyCounts(state, fishingDoc)
  const out = {}
  for (const row of BANK_ROSTER) out[row.id] = { player: row.name, ...rodRanks.rankView(counts[row.id] || 0) }
  return out
}

async function publicRodRanks(fishingDoc) {
  try {
    const { parsed } = await readBankDoc(false)
    return ranksFromBank(parsed.state, fishingDoc)
  } catch {
    return null
  }
}

// Credits one landed fish to the signed-in Stacker, only when the cast was made under their own name.
async function creditLandedFish(req, cast) {
  if (process.env.VERCEL_ENV !== 'production') return null
  if (cast.sunken !== undefined) return null
  const who = await authenticatedPlayer(req)
  if (!who) return null
  const castOwner = rodRanks.rosterIdByName(cleanName(cast.player) || '')
  if (castOwner !== who.playerId) return null
  for (let attempt = 0; attempt < 6; attempt++) {
    const { parsed, revision } = await readBankDoc(true)
    const state = parsed.state
    let changed = false
    if (!(rodRanks.ledgerOf(state) && state.rodRanks.seededAt)) {
      let doc = null
      try { doc = (await loadDoc(true)).doc } catch { doc = null }
      changed = rodRanks.seedLedger(state, doc, new Date().toISOString()) || changed
    }
    const beforeIdx = rodRanks.rankIndexFor(rodRanks.catchesOf(state, who.playerId))
    const res = rodRanks.recordCatch(state, who.playerId, cast.nonce)
    changed = changed || res.counted
    const view = rodRanks.rankView(rodRanks.catchesOf(state, who.playerId))
    if (changed) {
      const version = (Number(parsed.bankVersion) || 0) + 1
      const text = JSON.stringify({ ...parsed, state, bankVersion: version })
      const ok = await bankBatchWrite(text, revision)
      if (!ok) { await driveSleep(80 + Math.floor(Math.random() * 160)); continue }
    }
    return { playerId: who.playerId, counted: Boolean(res.counted), rank: view, rankedUp: Boolean(res.counted) && view.index > beforeIdx, previous: rodRanks.RANKS[beforeIdx].name }
  }
  throw new StorageUnavailable('Bank busy')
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

// POST budget per IP (cast starts + submits).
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

const seenCasts = new Map()
function pruneUsed(list, now) {
  const kept = (Array.isArray(list) ? list : []).filter((row) => row && typeof row.id === 'string' && Number.isFinite(row.at) && now - row.at <= CAST_TOKEN_MAX_AGE_MS && row.at - now <= 60 * 1000)
  return kept.length > MAX_USED_CASTS ? kept.slice(kept.length - MAX_USED_CASTS) : kept
}

function send(res, status, body, keepCache) {
  if (status >= 400 && body && body.error) console.warn('fishing rejected:', status, body.error)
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
        const ranks = await publicRodRanks(loaded.doc)
        if (ranks) body.rodRanks = ranks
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
    if (!isAdmin && !originAllowed(req)) {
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
        return { write: withDoc(loaded, { entries: next, usedCasts: loaded.usedCasts }), status: 200, body: { ok: true, removed: target, entries: next } }
      })
      send(res, outcome.status, outcome.body)
      return
    }

    // No PIN needed: the visitor picks a display name in the game.
    const player = cleanName(body.player)
    if (!player) {
      send(res, 400, { ok: false, error: 'Enter a name (1-20 letters, numbers, spaces)' })
      return
    }

    if (action === 'admin_arm_calhoun') {
      if (!isAdmin) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      const target = typeof body.playerId === 'string' ? body.playerId : ''
      if (!BANK_ROSTER.some((row) => row.id === target)) { send(res, 400, { ok: false, error: 'Unknown player' }); return }
      const outcome = await updateDoc(async (loaded) => {
        const next = { playerId: target, armed: true, nonce: null, armedAt: new Date().toISOString() }
        return { write: withDoc(loaded, { entries: loaded.entries, usedCasts: loaded.usedCasts, calhoun: next }), status: 200, body: { ok: true, armed: target } }
      })
      send(res, outcome.status, outcome.body)
      return
    }
    if (action === 'admin_disarm_calhoun') {
      if (!isAdmin) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      const outcome = await updateDoc(async (loaded) => {
        const c = calhounOf(loaded)
        if (!c) return { status: 200, body: { ok: true, disarmed: true } }
        // Keep any caught nonce so an already-landed special catch stays off the board.
        const next = { ...c, armed: false, disarmedAt: new Date().toISOString() }
        return { write: withDoc(loaded, { entries: loaded.entries, usedCasts: loaded.usedCasts, calhoun: next }), status: 200, body: { ok: true, disarmed: true } }
      })
      send(res, outcome.status, outcome.body)
      return
    }
    if (action === 'admin_calhoun_status') {
      if (!isAdmin) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      const loaded = await loadDoc(true)
      send(res, 200, { ok: true, calhoun: calhounOf(loaded) })
      return
    }

    // Called by the game right after a fish is landed. When the armed Stacker is the one selected
    // in the game's player picker (the name signed into the cast token), the next landed catch
    // becomes the special catch, exactly once. No StackMarket sign-in is needed to trigger it;
    // selling it still needs that Stacker's own bank session. Everyone else gets a plain { ok: true }.
    if (action === 'land_catch') {
      const cast = readCastToken(body.castToken)
      if (!cast) { send(res, 400, { ok: false, error: 'Invalid cast token' }); return }
      const age = Date.now() - cast.startedAt
      if (age > CAST_TOKEN_MAX_AGE_MS || age < -60 * 1000) { send(res, 400, { ok: false, error: 'Cast expired' }); return }
      const castPlayerKey = keyOf(cleanName(cast.player) || '')
      const outcome = await updateDoc(async (loaded) => {
        const c = calhounOf(loaded)
        const armedRow = c ? BANK_ROSTER.find((row) => row.id === c.playerId) : null
        if (!c || !armedRow || keyOf(armedRow.name) !== castPlayerKey) return { status: 200, body: { ok: true } }
        if (isCalhounNonce(c, cast.nonce)) return { status: 200, body: { ok: true, ...calhounBody() } }
        if (c.armed !== true) return { status: 200, body: { ok: true } }
        const next = { ...c, armed: false, nonce: cast.nonce, caughtAt: new Date().toISOString() }
        return { write: withDoc(loaded, { entries: loaded.entries, usedCasts: loaded.usedCasts, calhoun: next }), status: 200, body: { ok: true, ...calhounBody() } }
      })
      // Rod rank: every landed fish counts once (retries of the same cast are ignored).
      let rod = null
      try { rod = await creditLandedFish(req, cast) } catch (err) { console.error('rod rank credit failed:', err && err.message) }
      send(res, outcome.status, rod ? { ...outcome.body, rod } : outcome.body)
      return
    }

    // Letting a Sunken Case go. Works signed out; the bank refuses to open a released drop.
    if (action === 'release_case') {
      const cast = readCastToken(body.castToken)
      if (!cast || cast.sunken === undefined) { send(res, 400, { ok: false, error: 'Invalid cast token' }); return }
      const age = Date.now() - cast.startedAt
      if (age > CAST_TOKEN_MAX_AGE_MS || age < -60 * 1000) { send(res, 200, { ok: true, released: true }); return }
      const outcome = await updateDoc(async (loaded) => {
        const list = pruneUsed(loaded.doc && loaded.doc.releasedCases, Date.now())
        if (list.some((row) => row.id === cast.nonce)) return { status: 200, body: { ok: true, released: true } }
        return { write: withDoc(loaded, { entries: loaded.entries, usedCasts: loaded.usedCasts, releasedCases: [...list, { id: cast.nonce, at: cast.startedAt }] }), status: 200, body: { ok: true, released: true } }
      })
      send(res, outcome.status, outcome.body)
      return
    }

    if (action === 'start_cast') {
      const seed = crypto.randomBytes(4).readUInt32BE(0)
      send(res, 200, { ok: true, player, seed, castToken: issueCastToken(player, seed) })
      return
    }
    if (action !== 'submit_catch') {
      send(res, 400, { ok: false, error: 'Unknown action' })
      return
    }

    const cast = readCastToken(body.castToken)
    if (!cast || typeof cast.player !== 'string') {
      send(res, 400, { ok: false, error: 'Invalid cast token' })
      return
    }
    const age = Date.now() - cast.startedAt
    if (age > CAST_TOKEN_MAX_AGE_MS || age < -60 * 1000) {
      send(res, 400, { ok: false, error: 'Cast expired' })
      return
    }
    if (age < CAST_MIN_ELAPSED_MS) {
      send(res, 400, { ok: false, error: 'Catch submitted too quickly' })
      return
    }
    if (body.caught !== true) {
      send(res, 400, { ok: false, error: 'Only landed catches can be posted' })
      return
    }
    if (cast.sunken !== undefined) {
      send(res, 409, { ok: false, error: 'Sunken Cases stay off the leaderboard', final: true })
      return
    }
    const clean = body.clean === true
    const nonce = cast.nonce
    if (seenCasts.has(nonce)) {
      send(res, 503, { ok: false, error: 'This catch is still being posted — try again in a second' })
      return
    }
    // In-flight guard only. Stored usedCasts decide whether a cast was posted, so a failed
    // attempt can be retried with the same cast token.
    seenCasts.set(nonce, Date.now())
    try {
    // Strict either/or: reject leaderboard post if this cast was already sold for StackCash.
    try {
      const br = await driveRead(BANK_DRIVE, BANK_FILE)
      if (br.status === 200) {
        const bp = JSON.parse(br.text)
        const sold = bp && bp.state && Array.isArray(bp.state.soldFishCasts) ? bp.state.soldFishCasts : []
        if (sold.some((row) => row && row.id === nonce)) {
          send(res, 409, { ok: false, error: 'Catch already sold for StackCash — cannot post to leaderboard', final: true })
          return
        }
      }
    } catch { /* non-blocking if bank read hiccups */ }

    const gear = cast.gear === undefined ? null : fishingGear.decode(cast.gear)
    const { species, weight } = gear ? fishingGear.rollBoosted(cast.seed, SPECIES, TIER_WEIGHTS, gear) : rollCatch(cast.seed)
    const points = pointsFor(species, weight, clean)

    const outcome = await updateDoc(async (loaded) => {
      const now = Date.now()
      const used = pruneUsed(loaded.usedCasts, now)
      const entries = normalize(loaded.entries)
      if (isCalhounNonce(calhounOf(loaded), nonce)) return { status: 409, body: { ok: false, error: 'The Calhoun stays off the leaderboard — sell it for StackCash instead', final: true, entries } }
      const key = keyOf(player)
      const existing = entries.find((e) => keyOf(e.player) === key)
      const better = !existing || weight > existing.weight || (weight === existing.weight && points > existing.points)
      const catchInfo = { fish: species.name, rarity: species.rarity, weight, points, clean }
      const prior = used.find((row) => row.id === nonce)
      if (prior) {
        // A retry after a dropped response: the same catch by the same player already landed.
        if (prior.player && keyOf(prior.player) === key) return { status: 200, body: { ok: true, improved: prior.improved === true, replayed: true, catch: catchInfo, entry: existing, entries } }
        return { status: 409, body: { ok: false, error: 'Cast already submitted', final: true, entries } }
      }
      const mark = { id: nonce, at: cast.startedAt, player, improved: better }
      if (!better) {
        return { write: withDoc(loaded, { entries, usedCasts: [...used, mark] }), status: 200, body: { ok: true, improved: false, catch: catchInfo, entry: existing, entries } }
      }
      const entry = { id: existing ? existing.id : 'fishing-' + slug(player), player, ...catchInfo, updatedAt: new Date().toISOString() }
      const next = normalize([...entries.filter((e) => keyOf(e.player) !== key), entry])
      return { write: withDoc(loaded, { entries: next, usedCasts: [...used, mark] }), status: 200, body: { ok: true, improved: true, catch: catchInfo, entry, entries: next } }
    })
    if (outcome.status === 200 && !outcome.body.replayed) console.log('fishing posted:', JSON.stringify({ player, fish: species.name, weight, improved: outcome.body.improved }))
    send(res, outcome.status, outcome.body)
    } finally {
      seenCasts.delete(nonce)
    }
  } catch (err) {
    console.error('fishing-leaderboard error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
    else send(res, 500, { ok: false, error: 'Leaderboard unavailable' })
  }
}
module.exports.rollCatch = rollCatch
module.exports.TIER_WEIGHTS = TIER_WEIGHTS
module.exports.pointsFor = pointsFor
module.exports.SPECIES = SPECIES
