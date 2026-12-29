'use strict'
// Chin's Connect 4. Players sign in with their StackMarket session.
// The server holds each player's current game and chooses every Bot move.
const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')
const { replay, rankBoard } = require('./connect4-rules')
const engine = require('./connect4-engine')
const wheel = require('./connect4-wheel')

const ROSTER = {
  kermie: 'Kermie', mattio: 'Mattio', chin: 'Chin', ian: 'Ian', 'coach-sully': 'Coach Sully',
  ryan: 'Ryan', norm: 'Norm', kirsten: 'Kirsten', doof: 'Doof', izzi: 'Izzi',
}
const MAX_AGE = 7 * 24 * 60 * 60 * 1000
// A game left untouched this long after the player moved is settled as a loss.
const IDLE_MS = 24 * 60 * 60 * 1000
const MAX_USED = 5000
const DAILY_GAMES = 100
// Rewarded wheel spins a player can earn per America/New_York day.
const DAILY_SPINS = 3
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const DRIVE_BASE = 'https://api.vercel.com/v1/drives/'
const DRIVE_QUERY = '?projectId=prj_AkyUI80LU8w1eZZ655FIALS9TkiW&teamId=team_Vra1u7CvdZX7nEJtdhj7rIxy'
const DRIVE = 'the-stack-flappy'
const BANK_DRIVE = 'the-stack-data'
const BANK_FILE = '/stackmarket-bank.json'

class StorageUnavailable extends Error {
  constructor(message) { super(message); this.storage = true }
}
function environment() {
  return process.env.VERCEL_ENV === 'production' ? 'production' : 'preview'
}
function storageFile() {
  return environment() === 'production' ? '/connect4_leaderboard.json' : '/connect4_leaderboard_preview.json'
}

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
  for (let i = 0; ; i++) {
    try {
      res = await fetch(driveUrl(drive, 'read') + '&path=' + encodeURIComponent(path), { headers: await driveAuth(), cache: 'no-store' })
    } catch (err) {
      if (err && err.storage) throw err
      if (i < 2) { await driveSleep(120 * (i + 1)); continue }
      throw new StorageUnavailable('Drive read failed: ' + (err && err.message))
    }
    if (i < 3 && [429, 500, 502, 503, 504].includes(res.status)) {
      try { await res.text() } catch {}
      await driveSleep(150 * (i + 1))
      continue
    }
    break
  }
  if (res.status === 404) {
    let revision = res.headers.get('drive-revision')
    if (!revision) revision = await driveFlush(drive)
    return { status: 404, revision, text: '' }
  }
  if (!res.ok) throw new StorageUnavailable('Drive read failed: ' + res.status)
  return { status: 200, revision: res.headers.get('drive-revision'), text: await res.text() }
}

function revisionBefore(a, b) {
  if (!a || !b || a === b) return false
  return /^0[0-9A-Z]{25}$/.test(a) && /^0[0-9A-Z]{25}$/.test(b) ? a < b : false
}

async function driveReadFresh(drive, path, floor) {
  const waits = [0, 250, 500, 800, 1200, 1800, 2500, 3500, 5000]
  let head = null, r = null
  for (const w of waits) {
    if (w) await driveSleep(w)
    head = await driveFlush(drive)
    r = await driveRead(drive, path)
    if (revisionBefore(r.revision, floor)) {
      await driveSleep(200)
      r = await driveRead(drive, path)
    }
    if ((!head || r.revision === head || (head && !revisionBefore(r.revision, head) && /^0[0-9A-Z]{25}$/.test(String(r.revision)))) && !revisionBefore(r.revision, floor)) return r
  }
  console.error('connect4 drive read stale:', JSON.stringify({ drive, head, read: r && r.revision }))
  throw new StorageUnavailable('Drive read behind head')
}

// Returns { revision } on success (revision null when the batch didn't report its own), or null on conflict.
async function driveWrite(drive, path, text, revision) {
  if (!revision) throw new StorageUnavailable('Drive revision missing')
  for (let i = 0; ; i++) {
    const res = await fetch(driveUrl(drive, 'batch'), {
      method: 'POST',
      headers: { ...(await driveAuth()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ ops: [{ op: 'write', path, content: Buffer.from(text).toString('base64') }], ifRevision: revision, flush: true }),
    })
    if (res.status === 429 && i < 3) { try { await res.text() } catch {} await driveSleep(200 * (i + 1)); continue }
    if (res.status === 409) {
      let info = ''
      try { info = await res.text() } catch {}
      let parsed = null
      try { parsed = JSON.parse(info) } catch {}
      const e = (parsed && parsed.error) || parsed || {}
      if (e.code === 'drive_busy' && i < 3 && !Number(e.appliedOps)) { await driveSleep(120 * (i + 1)); continue }
      if (e.pending === true || e.code === 'drive_busy' || Number(e.appliedOps) > 0) { try { await driveFlush(drive) } catch {} }
      return null
    }
    if (!res.ok) {
      if (res.status === 503) {
        let info = null
        try { info = await res.json() } catch {}
        const e = (info && info.error) || info || {}
        try { await driveFlush(drive) } catch {}
        if (e.appliedOps === 0) return null
      }
      throw new StorageUnavailable('Drive write failed: ' + res.status)
    }
    const data = await res.json().catch(() => null)
    if (data && typeof data.revision === 'string' && data.revision) return { revision: data.revision }
    await driveFlush(drive)
    return { revision: null }
  }
}

function useLocal() {
  return process.env.CONNECT4_LOCAL_STORAGE && !process.env.VERCEL && !process.env.VERCEL_ENV
}
function parseDoc(text) {
  let parsed
  try { parsed = JSON.parse(text) } catch { throw new StorageUnavailable('Connect 4 file unreadable') }
  if (!parsed || !Array.isArray(parsed.entries) || !Array.isArray(parsed.usedRuns)) throw new StorageUnavailable('Connect 4 file invalid')
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
  return {
    entries: parsed.entries, usedRuns: parsed.usedRuns,
    games: obj(parsed.games), limits: obj(parsed.limits), wheel: obj(parsed.wheel), version: Number(parsed.version) || 0,
    legacy: Object.prototype.hasOwnProperty.call(parsed, 'kermieEasy'),
  }
}
let cachedDoc = null
let writeFloor = null
async function loadDoc(fresh, cached, pre) {
  const file = storageFile()
  if (useLocal()) {
    const fs = require('node:fs')
    let text = '{"entries":[],"usedRuns":[]}'
    try { text = fs.readFileSync(process.env.CONNECT4_LOCAL_STORAGE, 'utf8') } catch (e) { if (e.code !== 'ENOENT') throw e }
    return { ...parseDoc(text), revision: null }
  }
  if (cached && cachedDoc && Date.now() - cachedDoc.at < 60000) return { ...parseDoc(cachedDoc.text), revision: cachedDoc.revision, fromCache: true }
  const r = pre ? await pre : fresh ? await driveReadFresh(DRIVE, file, writeFloor) : await driveRead(DRIVE, file)
  if (r.status === 404) return { entries: [], usedRuns: [], games: {}, limits: {}, wheel: {}, version: 0, revision: r.revision }
  const parsed = parseDoc(r.text)
  if (cachedDoc && parsed.version < cachedDoc.version) return { ...parseDoc(cachedDoc.text), revision: cachedDoc.revision, fromCache: true }
  if (!parsed.legacy) cachedDoc = { text: r.text, revision: r.revision, version: parsed.version, at: Date.now() }
  return { ...parsed, revision: r.revision }
}
async function updateDoc(mutate, freshFirst = false, allowCache = false, pre = null) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const loaded = await loadDoc((freshFirst && !(allowCache && cachedDoc && attempt === 0)) || attempt > 0, allowCache && attempt === 0, attempt === 0 ? pre : null)
    const settledIdle = settleIdle(loaded)
    const result = await mutate(loaded)
    if (settledIdle && !result.write && !result.retry) {
      result.write = true
      if (result.body) result.body.entries = rankBoard(loaded.entries)
    }
    if ((result.retry || (loaded.fromCache && !result.write && !result.settled)) && attempt === 0) continue
    if (!result.write) return result
    const doc = {
      entries: loaded.entries, usedRuns: loaded.usedRuns, games: loaded.games, limits: loaded.limits,
      version: loaded.version + 1,
    }
    if (loaded.wheel && Object.keys(loaded.wheel).length) doc.wheel = loaded.wheel
    const text = JSON.stringify(doc)
    if (useLocal()) {
      require('node:fs').writeFileSync(process.env.CONNECT4_LOCAL_STORAGE, text)
    } else {
      const w = await driveWrite(DRIVE, storageFile(), text, loaded.revision)
      if (!w) {
        cachedDoc = null
        await driveSleep(60 + Math.floor(Math.random() * 140))
        continue
      }
      cachedDoc = w.revision ? { text, revision: w.revision, version: doc.version, at: Date.now() } : null
      writeFloor = w.revision || writeFloor
    }
    boardCache = { at: Date.now(), entries: rankBoard(doc.entries), version: doc.version }
    return result
  }
  throw new StorageUnavailable('Drive busy, try again')
}

function sorted(entries) {
  return [...entries].sort((a, b) =>
    b.wins - a.wins || b.draws - a.draws || a.losses - b.losses || a.player.localeCompare(b.player))
}
let boardCache = null
let scrubbing = null
async function board() {
  if (boardCache && Date.now() - boardCache.at < 10000) return boardCache.entries
  const doc = await loadDoc(false)
  const needsScrub = (d) => d.legacy || Object.entries(d.games || {}).some(([pid, g]) => idleSettleable(pid, g, Date.now()))
  if (needsScrub(doc) && !scrubbing) {
    // Drop the retired easy-game credit and settle idle games, on the confirmed head and with a conditional write.
    scrubbing = updateDoc(async (d) => ({ write: d.legacy }), true).catch((err) => console.error('connect4 cleanup failed:', err && err.message)).finally(() => { scrubbing = null })
    await scrubbing
    if (boardCache && boardCache.version >= doc.version && Date.now() - boardCache.at < 10000) return boardCache.entries
  }
  if (boardCache && doc.version < boardCache.version) return boardCache.entries
  boardCache = { at: Date.now(), entries: rankBoard(doc.entries), version: doc.version }
  return boardCache.entries
}

function secret() {
  const s = process.env.STACK_SIGNING_SECRET || (environment() === 'preview' ? process.env.STACK_ENCRYPTION_SECRET : '')
  if (!s) throw new Error('Game signing is not configured')
  return s
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}
function signature(payload) {
  return crypto.createHmac('sha256', 'chin-connect4-v2:' + secret()).update(payload).digest('base64url')
}
function tokenFor(pid, g) {
  const p = Buffer.from(JSON.stringify({ v: 2, env: environment(), id: g.id, pid, seq: g.seq, at: g.at })).toString('base64url')
  return p + '.' + signature(p)
}
function readToken(token) {
  if (typeof token !== 'string' || token.length > 1500) return null
  const parts = token.split('.')
  if (parts.length !== 2 || !safeEqual(parts[1], signature(parts[0]))) return null
  try {
    const t = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
    if (!t || t.v !== 2 || t.env !== environment() || typeof t.id !== 'string' || typeof t.pid !== 'string' ||
        !Number.isSafeInteger(t.seq) || !Number.isFinite(t.at)) return null
    return t
  } catch { return null }
}

// ---- StackMarket session ----
const bankSessions = require('./bank-sessions')
function cookieValue(req, name) {
  const raw = req.headers && req.headers.cookie
  if (typeof raw !== 'string') return ''
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1 || part.slice(0, idx).trim() !== name) continue
    const val = part.slice(idx + 1).trim()
    try { return decodeURIComponent(val) } catch { return val }
  }
  return ''
}
function sessionClaims(req) {
  const token = cookieValue(req, 'stack_bank_session')
  if (!token || token.length > 512) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const payload = Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
  const bits = payload.split('.')
  if (bits.length !== 3 || !Object.prototype.hasOwnProperty.call(ROSTER, bits[0])) return null
  const signing = process.env.STACK_SIGNING_SECRET
  if (!signing) return null
  const sig = crypto.createHmac('sha256', 'stackmarket-session-v1:' + signing).update(payload).digest('base64url')
  if (!safeEqual(sig, parts[1])) return null
  const issuedAt = Number(bits[2])
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > SESSION_TTL_MS) return null
  return { pid: bits[0], nonce: bits[1] }
}
function decryptSecrets(parsed) {
  if (!parsed || !parsed.secretsEnc) return (parsed && parsed.secrets) || {}
  const enc = parsed.secretsEnc
  const material = process.env.STACK_ENCRYPTION_SECRET
  if (!material) throw new StorageUnavailable('Encryption unavailable')
  const key = crypto.createHash('sha256').update('stackmarket-secrets-v1:' + material).digest()
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(enc.iv, 'base64'))
  d.setAuthTag(Buffer.from(enc.tag, 'base64'))
  return JSON.parse(Buffer.concat([d.update(Buffer.from(enc.data, 'base64')), d.final()]).toString('utf8'))
}
async function readBankSecrets(fresh) {
  let text
  if (useLocal() && process.env.CONNECT4_LOCAL_BANK) text = require('node:fs').readFileSync(process.env.CONNECT4_LOCAL_BANK, 'utf8')
  else {
    const r = fresh ? await driveReadFresh(BANK_DRIVE, BANK_FILE) : await driveRead(BANK_DRIVE, BANK_FILE)
    if (r.status !== 200) throw new StorageUnavailable('Bank unavailable')
    text = r.text
  }
  try {
    const parsed = JSON.parse(text)
    observeBankLedger(parsed && parsed.state)
    return { secrets: decryptSecrets(parsed), state: parsed && parsed.state }
  } catch { throw new StorageUnavailable('Bank unreadable') }
}
function gameIdle(g, now) {
  return now - (Number(g.lastAt) || g.at) > IDLE_MS || now - g.at > MAX_AGE
}
// Settle abandoned games for every player whenever the board is about to change.
function idleSettleable(pid, g, now) {
  if (!g || g.posted || !Object.prototype.hasOwnProperty.call(ROSTER, pid) || !Number.isFinite(g.at) || typeof g.moves !== 'string' || !gameIdle(g, now)) return null
  const st = replay(g.moves, g.color, g.resigned)
  if (!st || (!st.result && !playerMoved(g))) return null
  return st
}
function settleIdle(doc) {
  const now = Date.now()
  let n = 0
  for (const [pid, g] of Object.entries(doc.games || {})) {
    const st = idleSettleable(pid, g, now)
    if (!st) continue
    if (!st.result) g.resigned = true
    g.seq = (Number(g.seq) || 0) + 1
    record(doc, pid, g)
    n++
  }
  return n
}

async function sessionValid(claims) {
  let b = await readBankSecrets(false)
  if (bankSessions.valid(b.secrets[claims.pid], b.state, claims.pid, claims.nonce)) return true
  b = await readBankSecrets(true)
  return bankSessions.valid(b.secrets[claims.pid], b.state, claims.pid, claims.nonce)
}

function addBotMove(g) {
  let state = replay(g.moves, g.color, g.resigned)
  if (!state || state.result || state.turn === g.color) return
  const c = engine.choose(g.moves)
  const next = g.moves + String(c + 1)
  state = replay(next, g.color)
  if (!Number.isInteger(c) || c < 0 || c > 6 || !state) throw new Error('Bot could not move')
  g.moves = next
}
function gameView(pid, g) {
  const s = replay(g.moves, g.color, g.resigned)
  return { id: g.id, color: g.color, moves: g.moves, result: s.result, resigned: !!g.resigned, line: s.line, posted: !!g.posted, ...(g.spinCapped ? { spinCapped: true } : {}), token: tokenFor(pid, g) }
}
function view(pid, g, doc, extra = {}) {
  return { ok: true, player: ROSTER[pid], playerId: pid, game: g ? gameView(pid, g) : null, ...(doc ? { entries: rankBoard(doc.entries), wheel: wheelView(doc, pid) } : {}), ...extra }
}
const playerMoved = (g) => g.moves.length > (g.color === 0 ? 0 : 1)

function record(doc, pid, g, opts = {}) {
  if (g.posted) return
  const result = replay(g.moves, g.color, g.resigned).result
  if (!result) return
  const player = ROSTER[pid]
  const old = doc.entries.find(e => e.player === player)
  const entry = {
    player,
    wins: (old ? old.wins : 0) + (result === 'win' ? 1 : 0),
    losses: (old ? old.losses : 0) + (result === 'loss' ? 1 : 0),
    draws: (old ? old.draws : 0) + (result === 'draw' ? 1 : 0),
    updatedAt: new Date().toISOString(),
  }
  if (old && Number(old.wheel) > 0) entry.wheel = old.wheel
  if (result === 'win') {
    if (opts.bypassCap === true) grantSpin(doc, pid, g.id, g.at)
    else if (!grantDailySpin(doc, pid, g.id, g.at)) g.spinCapped = true
  }
  doc.entries = sorted([...doc.entries.filter(e => e.player !== player), entry])
  const now = Date.now()
  doc.usedRuns = [...doc.usedRuns.filter(row => row && typeof row.id === 'string' && Number.isFinite(row.at) && now - row.at < MAX_AGE * 2), { id: g.id, at: g.at }].slice(-MAX_USED)
  g.posted = true
}

// ---- Reward wheel. A verified win leaves one unspent spin token in the ledger, up to DAILY_SPINS a day. ----
function wheelOf(doc, pid) {
  if (!doc.wheel) doc.wheel = {}
  const w = doc.wheel[pid] && typeof doc.wheel[pid] === 'object' ? doc.wheel[pid] : { seq: 0, pending: [], total: 0, spins: 0 }
  if (!Array.isArray(w.pending)) w.pending = []
  return w
}
// Highest Connect 4 wheel seq seen in the bank for each player, and the spin that set it.
const bankLedger = new Map()
function rememberBankLedger(pid, seq, lastId) {
  seq = Number(seq) || 0
  if (seq <= 0) return
  const prev = bankLedger.get(pid)
  if (!prev || seq > prev.seq) bankLedger.set(pid, { seq, lastId: lastId || null })
}
function observeBankLedger(state) {
  const rows = state && state.connect4Wheel
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return
  for (const [pid, row] of Object.entries(rows)) if (row && typeof row === 'object') rememberBankLedger(pid, row.seq, row.last && row.last.id)
}
// Moves pending spins that collide with the bank's recorded seqs above them. A spin the bank
// already paid keeps its seq so the retry finishes it without paying again.
function rebaseSpins(w, pid) {
  const bank = bankLedger.get(pid)
  const first = w.pending[0]
  if (!bank || !first || first.seq > bank.seq || first.id === bank.lastId) return false
  let seq = bank.seq
  w.pending = w.pending.map((s) => ({ ...s, seq: ++seq }))
  w.seq = seq
  return true
}
function grantSpin(doc, pid, id, at) {
  const w = wheelOf(doc, pid)
  if (w.pending.some((s) => s && s.id === id) || (w.last && w.last.id === id)) return
  // Never reuse a seq the bank already recorded, even if this wheel ledger was lost or restored.
  const seen = bankLedger.get(pid)
  w.seq = Math.max(Number(w.seq) || 0, seen ? seen.seq : 0) + 1
  w.pending.push({ id, seq: w.seq, at })
  doc.wheel[pid] = w
}
const ET_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
function spinDay(now = Date.now()) {
  const parts = {}
  for (const p of ET_DAY.formatToParts(new Date(now))) parts[p.type] = p.value
  return parts.year + '-' + parts.month + '-' + parts.day
}
// Next midnight in New York, found by stepping forward across the day boundary (handles DST).
function nextSpinReset(now = Date.now()) {
  const today = spinDay(now)
  let lo = now, hi = now + 26 * 60 * 60 * 1000
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (spinDay(mid) === today) lo = mid; else hi = mid
  }
  return hi
}
function spinsToday(w, now = Date.now()) {
  const d = w && w.daily
  if (!d || typeof d !== 'object' || d.day !== spinDay(now)) return 0
  return Math.max(0, Math.floor(Number(d.n) || 0))
}
// Called from record inside updateDoc, so the count and the spin land in the same conditional write.
function grantDailySpin(doc, pid, id, at) {
  const now = Date.now()
  const w = wheelOf(doc, pid)
  doc.wheel[pid] = w
  const used = spinsToday(w, now)
  if (used >= DAILY_SPINS) return false
  const before = w.pending.length
  grantSpin(doc, pid, id, at)
  if (w.pending.length > before) {
    w.daily = { day: spinDay(now), n: used + 1 }
    doc.wheel[pid] = w
  }
  return true
}
function wheelView(doc, pid) {
  const now = Date.now()
  const w = doc.wheel && doc.wheel[pid]
  const pending = w && Array.isArray(w.pending) ? w.pending : []
  return {
    next: pending[0] ? pending[0].id : null,
    left: pending.length,
    total: w ? Number(w.total) || 0 : 0,
    spins: w ? Number(w.spins) || 0 : 0,
    today: Math.min(DAILY_SPINS, spinsToday(w, now)),
    dailyLimit: DAILY_SPINS,
    resetsAt: nextSpinReset(now),
  }
}

async function retryStorage(fn) {
  for (let i = 0; ; i++) {
    try { return await fn() } catch (err) {
      if (i >= 2 || !err || !(err.storage || err.conflict)) throw err
      await driveSleep(600 * (i + 1) + Math.floor(Math.random() * 400))
    }
  }
}

// Runs inside the StackMarket bank function, which supplies the conditional bank credit.
// 1) Confirm the player's oldest unspent token. 2) Lock in a server-chosen peg and pay it once,
// together in the bank's conditional write. 3) Retire the token. Retrying after a failure reuses the peg.
async function handleWheel(req, res, credit) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  try {
    if (environment() !== 'production' && BANK_FILE === '/stackmarket-bank.json') {
      send(res, 404, { ok: false, error: 'The reward wheel pays StackCash only on the live site.' }); return
    }
    if (limited(req)) { send(res, 429, { ok: false, error: 'Too many requests, slow down' }); return }
    const claims = sessionClaims(req)
    if (!claims) { send(res, 401, { ok: false, signIn: true, error: 'Sign in with your StackMarket PIN to spin.' }); return }
    const body = req.wheelBody
    if (body.pin !== undefined && body.pin !== '' && body.pin !== null) {
      send(res, 400, { ok: false, error: 'Invalid request' }); return
    }
    const pid = claims.pid
    if (over('p:' + pid, 60) || over('w:' + pid, 20)) { send(res, 429, { ok: false, error: 'Too many spins, slow down' }); return }
    if (!(await retryStorage(() => sessionValid(claims)))) { send(res, 401, { ok: false, signIn: true, error: 'Sign in with your StackMarket PIN to spin.' }); return }

    const spinId = body.spinId
    if (typeof spinId !== 'string' || !spinId || spinId.length > 64) {
      send(res, 400, { ok: false, error: 'Win a game to earn a spin.' }); return
    }
    const gone = (doc, w) => {
      const used = !!(w.last && w.last.id === spinId)
      return { status: used ? 409 : 403, body: {
        ok: false, replay: used, error: used ? 'That spin was already used.' : 'No spin available. Win a game to earn one.',
        ...(used ? { last: w.last } : {}), wheel: wheelView(doc, pid), entries: rankBoard(doc.entries),
      } }
    }
    const peg = wheel.roll()
    let paid
    for (let round = 0; ; round++) {
      const claim = await retryStorage(() => updateDoc(async (doc) => {
        const w = wheelOf(doc, pid)
        const s = w.pending[0]
        if (!s || s.id !== spinId) return { retry: true, ...gone(doc, w) }
        if (rebaseSpins(w, pid)) {
          doc.wheel[pid] = w
          return { write: true, token: { id: s.id, seq: w.pending[0].seq } }
        }
        return { settled: true, token: { id: s.id, seq: s.seq } }
      }, true, round === 0))
      if (!claim.token) { send(res, claim.status, claim.body); return }
      try {
        paid = await retryStorage(() => credit({ playerId: pid, session: cookieValue(req, 'stack_bank_session'), spinId: claim.token.id, seq: claim.token.seq, peg }))
        break
      } catch (err) {
        if (!err || !err.ledger || round >= 2) throw err
        rememberBankLedger(pid, err.ledger.seq, err.ledger.lastId)
      }
    }
    if (paid.signIn) { send(res, 401, { ok: false, signIn: true, error: 'Sign in with your StackMarket PIN to spin.' }); return }
    const o = wheel.outcome(paid.peg)

    const done = await retryStorage(() => updateDoc(async (doc) => {
      const w = wheelOf(doc, pid)
      const s = w.pending[0]
      if (!s || s.id !== spinId) return { settled: true, ...gone(doc, w) }
      w.pending.shift()
      w.total = (Number(w.total) || 0) + o.payout
      w.spins = (Number(w.spins) || 0) + 1
      w.last = { id: s.id, ...o }
      doc.wheel[pid] = w
      const player = ROSTER[pid]
      const entry = doc.entries.find((e) => e.player === player)
      if (entry && w.total > 0) entry.wheel = w.total
      return { write: true, status: 200, body: { ok: true, spin: w.last, balance: paid.balance, wheel: wheelView(doc, pid), entries: rankBoard(doc.entries) } }
    }, true, true))
    send(res, done.status, done.body)
  } catch (err) {
    console.error('connect4 wheel error:', err && err.message)
    if (err && (err.storage || err.conflict)) send(res, 503, { ok: false, error: 'The wheel is busy right now. Try again; your spin is saved.' })
    else send(res, 500, { ok: false, error: 'The wheel is unavailable right now. Your spin is saved.' })
  }
}

function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.end(JSON.stringify(body))
}
function allowed(req) {
  const origin = req.headers && req.headers.origin
  if (!origin) return false
  try {
    const u = new URL(origin)
    if (u.origin === 'https://thestackisback.com' || u.origin === 'https://www.thestackisback.com') return true
    const host = req.headers.host
    return typeof host === 'string' && u.host === host && (u.protocol === 'https:' ||
      (!process.env.VERCEL_ENV && u.protocol === 'http:'))
  } catch { return false }
}
async function readBody(req) {
  let raw
  if (req.body !== undefined && req.body !== null) {
    raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') :
      typeof req.body === 'string' ? req.body : JSON.stringify(req.body)
  } else {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 8192) throw new Error('too large')
      chunks.push(chunk)
    }
    raw = Buffer.concat(chunks).toString('utf8')
  }
  if (Buffer.byteLength(raw) > 8192) throw new Error('too large')
  return JSON.parse(raw || '{}')
}

function clientIp(req) {
  const headers = req.headers || {}
  const pick = (name) => {
    let raw = headers[name]
    if (Array.isArray(raw)) raw = raw[raw.length - 1]
    return typeof raw === 'string' ? raw.trim() : ''
  }
  const valid = (ip) => (ip && ip.length <= 64 && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : '')
  const hops = pick('x-vercel-forwarded-for').split(',').map((p) => p.trim()).filter(Boolean)
  return valid(pick('x-real-ip')) || valid(hops[hops.length - 1] || '') || 'unknown'
}
const hits = new Map()
function over(key, max) {
  const now = Date.now()
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.at >= 60000) hits.delete(k)
  let row = hits.get(key)
  if (!row || now - row.at >= 60000) { row = { at: now, n: 0 }; hits.set(key, row) }
  return ++row.n > max
}
const limited = (req) => over('ip:' + clientIp(req), 90)

// ---- Admin grants. Gated by the StackMarket admin secret. ----
function adminHeader(req) {
  const headers = req.headers || {}
  const key = Object.keys(headers).find((k) => k.toLowerCase() === 'x-stackmarket-secret')
  if (!key) return undefined
  return Array.isArray(headers[key]) ? headers[key][0] : headers[key]
}
function adminSecretOk(given) {
  const expected = process.env.STACKMARKET_ADMIN_SECRET
  if (!expected || typeof given !== 'string' || !given) return false
  const a = crypto.createHash('sha256').update(given).digest()
  const b = crypto.createHash('sha256').update(String(expected)).digest()
  return crypto.timingSafeEqual(a, b)
}
function adminPlayer(value) {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  if (Object.prototype.hasOwnProperty.call(ROSTER, v)) return v
  return Object.keys(ROSTER).find((id) => ROSTER[id].toLowerCase() === v) || null
}
function adminGrantsOf(w) {
  return Array.isArray(w.adminGrants) ? w.adminGrants : []
}
function adminSpinStatus(doc, pid, bankRow) {
  const w = wheelOf(doc, pid)
  const seq = Number(w.seq) || 0
  const bankSeq = Number(bankRow && bankRow.seq) || 0
  const bankLast = bankRow && bankRow.last ? bankRow.last.id : null
  const pending = w.pending.map((s) => ({ id: s.id, seq: s.seq, at: s.at }))
  const consistent = seq >= bankSeq && pending.every((s, i) =>
    Number.isSafeInteger(s.seq) && s.seq <= seq && (i === 0 || s.seq > pending[i - 1].seq) &&
    (s.seq > bankSeq || (i === 0 && s.seq === bankSeq && s.id === bankLast)))
  return {
    ok: true, env: environment(), playerId: pid, player: ROSTER[pid],
    entry: doc.entries.find((e) => e.player === ROSTER[pid]) || null,
    wheel: { seq, pendingCount: pending.length, pending, spins: Number(w.spins) || 0, total: Number(w.total) || 0, lastId: w.last ? w.last.id : null },
    bank: { seq: bankSeq, spins: Number(bankRow && bankRow.spins) || 0, lastId: bankLast },
    consistent,
    adminGrants: adminGrantsOf(w),
  }
}
async function handleAdmin(req, res, given) {
  if (over('admin:' + clientIp(req), 20)) { send(res, 429, { ok: false, error: 'Too many requests, slow down' }); return }
  if (!adminSecretOk(given)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
  let body
  try { body = await readBody(req) } catch { send(res, 400, { ok: false, error: 'Invalid request' }); return }
  if (!body || typeof body !== 'object' || Array.isArray(body)) { send(res, 400, { ok: false, error: 'Invalid request' }); return }
  if (body.action !== 'admin_grant_spin' && body.action !== 'admin_spin_status') { send(res, 400, { ok: false, error: 'Unknown action' }); return }
  const pid = adminPlayer(body.player)
  if (!pid) { send(res, 400, { ok: false, error: 'Unknown player' }); return }
  const bank = await readBankSecrets(true)
  const state = bank.state || {}
  const bankRow = (state.connect4Wheel && state.connect4Wheel[pid]) || null
  const account = state.accounts && state.accounts[pid]
  const hasAccount = !!(account && typeof account.cash === 'number' && Number.isFinite(account.cash))
  const hasPin = !!(bank.secrets && bank.secrets[pid] && bank.secrets[pid].pinHash)
  if (body.action === 'admin_spin_status') {
    const doc = await loadDoc(true)
    send(res, 200, { ...adminSpinStatus(doc, pid, bankRow), hasAccount, hasPin })
    return
  }
  const grantId = body.grantId
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : ''
  if (typeof grantId !== 'string' || !/^[a-zA-Z0-9_-]{4,48}$/.test(grantId) || !reason) {
    send(res, 400, { ok: false, error: 'grantId and reason are required' }); return
  }
  if (!hasAccount) { send(res, 409, { ok: false, error: 'Player has no bank account' }); return }
  const id = 'admin-' + grantId
  const at = Date.now()
  const outcome = await updateDoc(async (doc) => {
    const w = wheelOf(doc, pid)
    const grants = adminGrantsOf(w)
    const prior = grants.find((g) => g && g.id === id)
    if (prior) return { settled: true, status: 200, body: { ...adminSpinStatus(doc, pid, bankRow), alreadyGranted: true, grant: prior } }
    const bankSeq = Number(bankRow && bankRow.seq) || 0
    if ((Number(w.seq) || 0) < bankSeq) {
      if (w.pending.length) return { settled: true, status: 409, body: { ...adminSpinStatus(doc, pid, bankRow), ok: false, error: 'Wheel ledger is behind the bank' } }
      w.seq = bankSeq
      doc.wheel[pid] = w
    }
    // A synthetic finished win, recorded like any other. The player's current game is left alone.
    const game = { id, color: 0, moves: '1212121', at, seq: 0, posted: false }
    record(doc, pid, game, { bypassCap: true })
    const after = wheelOf(doc, pid)
    const spin = after.pending.find((s) => s && s.id === id)
    if (!game.posted || !spin) throw new Error('Admin grant was not recorded')
    const grant = { id, seq: spin.seq, at: new Date(at).toISOString(), reason, by: 'admin' }
    after.adminGrants = [...grants, grant].slice(-50)
    doc.wheel[pid] = after
    return { write: true, status: 200, body: { ...adminSpinStatus(doc, pid, bankRow), granted: true, grant } }
  }, true)
  if (outcome.body.granted) console.log('connect4 admin grant:', JSON.stringify({ pid, ...outcome.body.grant }))
  send(res, outcome.status, outcome.body)
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  try {
    if (req.method === 'GET') {
      if (limited(req)) { send(res, 429, { ok: false, error: 'Too many requests, slow down' }); return }
      send(res, 200, { ok: true, entries: await board() })
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST')
      send(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    if (!allowed(req)) { send(res, 403, { ok: false, error: 'Forbidden origin' }); return }
    if (limited(req)) { send(res, 429, { ok: false, error: 'Too many requests, slow down' }); return }
    const adminGiven = adminHeader(req)
    if (adminGiven !== undefined) { await handleAdmin(req, res, adminGiven); return }
    const claims = sessionClaims(req)
    if (!claims) { send(res, 401, { ok: false, signIn: true, error: 'Sign in with your StackMarket PIN to play.' }); return }
    let body
    try { body = await readBody(req) } catch {
      send(res, 400, { ok: false, error: 'Invalid request' }); return
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      send(res, 400, { ok: false, error: 'Invalid request' }); return
    }
    if (!['start', 'resume', 'move', 'resign', 'submit'].includes(body.action)) {
      send(res, 400, { ok: false, error: 'Unknown action' }); return
    }
    const pid = claims.pid
    if (over('p:' + pid, 60)) { send(res, 429, { ok: false, error: 'Too many moves, slow down' }); return }
    let tok = null
    if (body.action !== 'start' && body.action !== 'resume') {
      tok = readToken(body.token)
      if (!tok) { send(res, 400, { ok: false, error: 'Invalid game. Start a new game.' }); return }
      if (tok.pid !== pid) { send(res, 403, { ok: false, error: 'Invalid game. Start a new game.' }); return }
      if (Date.now() - tok.at > MAX_AGE || tok.at - Date.now() > 60000) {
        send(res, 400, { ok: false, error: 'This game expired. Start a new game.' }); return
      }
    }
    const useCache = body.action !== 'resume'
    let pre = null
    if (!useLocal() && !(useCache && cachedDoc && Date.now() - cachedDoc.at < 60000)) {
      pre = useCache ? driveRead(DRIVE, storageFile()) : driveReadFresh(DRIVE, storageFile(), writeFloor)
      pre.catch(() => {})
    }
    if (!(await sessionValid(claims))) { send(res, 401, { ok: false, signIn: true, error: 'Sign in with your StackMarket PIN to play.' }); return }

    // Compute outside the retry loop so a conflict doesn't repeat the Bot's search or reroll the side.
    const fresh = body.action === 'start' ? { id: crypto.randomBytes(12).toString('hex'), color: crypto.randomInt(2), moves: '', at: Date.now(), seq: 0, posted: false } : null
    if (fresh) addBotMove(fresh)
    let botCache = null

    const outcome = await updateDoc(async doc => {
      const current = doc.games[pid] || null
      if (body.action === 'resume') {
        const live = current && Date.now() - current.at <= MAX_AGE ? current : null
        return { status: 200, body: view(pid, live, doc) }
      }
      if (body.action === 'start') {
        const now = Date.now()
        let lim = doc.limits[pid]
        if (!lim || now - lim.at >= 24 * 60 * 60 * 1000) lim = { at: now, n: 0 }
        if (lim.n >= DAILY_GAMES) return { status: 429, body: { ok: false, error: 'You reached today\'s game limit. Try again tomorrow.' } }
        if (current && !current.posted) {
          const st = replay(current.moves, current.color, current.resigned)
          if (st && (st.result || playerMoved(current))) {
            if (!st.result) current.resigned = true
            record(doc, pid, current)
          }
        }
        lim.n++
        doc.limits[pid] = lim
        for (const [k, g] of Object.entries(doc.games)) if (k !== pid && g && g.posted && now - g.at > MAX_AGE) delete doc.games[k]
        doc.games[pid] = { ...fresh }
        return { write: true, status: 200, body: view(pid, doc.games[pid], doc) }
      }

      if (!current || current.id !== tok.id || current.seq < tok.seq) {
        return { retry: true, status: 409, body: { ...view(pid, current, doc), ok: false, stale: true, error: 'Invalid game. Your latest game is shown.' } }
      }
      if (current.seq !== tok.seq) {
        return { settled: true, status: 409, body: { ...view(pid, current, doc), ok: false, stale: true, error: 'This move is out of date. Your latest game is shown.' } }
      }
      const g = current
      const state = replay(g.moves, g.color, g.resigned)
      if (!state) return { status: 400, body: { ok: false, error: 'Invalid game' } }

      if (body.action === 'move') {
        if (state.result) return { status: 400, body: { ok: false, error: 'This game is already over' } }
        const c = body.column
        if (state.turn !== g.color || !Number.isInteger(c) || c < 0 || c > 6 || state.board[c].length >= 6) {
          return { status: 400, body: { ok: false, error: 'That column is not available' } }
        }
        g.moves += String(c + 1)
        const before = g.moves
        if (botCache && botCache.before === before) g.moves = botCache.after
        else { addBotMove(g); botCache = { before, after: g.moves } }
      } else if (body.action === 'resign') {
        if (state.result) return { status: 400, body: { ok: false, error: 'This game is already over' } }
        g.resigned = true
      } else {
        if (!state.result) return { status: 400, body: { ok: false, error: 'Finish the game before posting' } }
        if (body.moves !== undefined && body.moves !== g.moves) return { status: 400, body: { ok: false, error: 'Game moves do not match' } }
        if (body.result !== undefined && body.result !== state.result) return { status: 400, body: { ok: false, error: 'Game result does not match' } }
        if (g.posted) return { status: 200, body: view(pid, g, doc, { result: state.result, alreadyPosted: true }) }
        record(doc, pid, g)
        return { write: true, status: 200, body: view(pid, g, doc, { result: state.result }) }
      }
      g.seq += 1
      g.lastAt = Date.now()
      const after = replay(g.moves, g.color, g.resigned)
      if (after.result) record(doc, pid, g)
      return { write: true, status: 200, body: view(pid, g, after.result ? doc : null, after.result ? { result: after.result } : {}) }
    }, body.action === 'resume', useCache, pre)
    send(res, outcome.status, outcome.body)
  } catch (err) {
    console.error('connect4 error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Leaderboard temporarily unavailable. Try again.' })
    else send(res, 500, { ok: false, error: 'Stack 4 is unavailable right now. Try again.' })
  }
}
module.exports.handleWheel = handleWheel
