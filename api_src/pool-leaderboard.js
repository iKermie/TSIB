// Shared leaderboard for Kirsten's 8 Ball Pool and Izzi's Solitaire.
// Separate Drive files; existing game leaderboards are never read or written.
const crypto = require('node:crypto')
const { getVercelOidcToken } = require('@vercel/oidc')
const arcade = require('./arcade-rewards')

const MAX_BODY_BYTES = 8 * 1024
const RUN_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_USED_RUNS = 5000
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])
const KNOWN_NAMES = ['Kirsten', 'Kermie', 'Mattio', 'Chin', 'Coach Sully', 'Ryan', 'Norm', 'Ian', 'Doof', 'Izzi']

class StorageUnavailable extends Error {
  constructor(message) { super(message); this.storage = true }
}
function cleanName(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.normalize('NFKC').replace(/\s+/g, ' ').trim()
  return KNOWN_NAMES.find((n) => n.toLowerCase() === trimmed.toLowerCase()) || ''
}
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi

function poolScore(won, potted, difficulty) {
  return potted * 100 + (won ? (difficulty === 'normal' ? 1000 : 500) : 0)
}
function compare(a, b) {
  return b.score - a.score || (b.wins || 0) - (a.wins || 0) || String(a.updatedAt).localeCompare(String(b.updatedAt)) || a.player.localeCompare(b.player)
}
function normalize(entries) {
  return [...entries].sort(compare)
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
  return b64url(crypto.createHmac('sha256', 'stack-pool-run-v1:' + key).update(payload).digest())
}
// The token is not bound to a player name, so the finish screen can post under any Stacker.
function issueRunToken(game, owner) {
  const payload = b64url(JSON.stringify({ game, startedAt: Date.now(), nonce: crypto.randomBytes(12).toString('hex'), ...(owner ? { owner } : {}) }))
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
const FILES = { pool: '/pool_leaderboard.json', solitaire: '/solitaire_leaderboard.json', neon: '/neon_arcade_leaderboard.json', roulette: '/roulette_arcade_leaderboard.json', flappy: '/flappy_arcade_leaderboard.json' }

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
  console.error('pool drive read stale:', JSON.stringify({ drive, head, read: r && r.revision }))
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
    console.error('pool drive write conflict:', info.slice(0, 300))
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

async function loadDoc(fresh, game) {
  const file = FILES[game]
  const r = fresh ? await driveReadFresh(SPIDER_DRIVE, file) : await driveRead(SPIDER_DRIVE, file)
  if (r.status === 404) return { entries: [], usedRuns: [], revision: r.revision }
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Pool file unreadable') }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) throw new StorageUnavailable('Pool file invalid')
  if (!Array.isArray(parsed.usedRuns)) throw new StorageUnavailable('Pool file invalid')
  return { entries: parsed.entries, usedRuns: parsed.usedRuns, revision: r.revision }
}

async function updateDoc(game, mutate) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const loaded = await loadDoc(true, game)
    const result = await mutate(loaded)
    if (result.write === undefined) return result
    const ok = await driveWrite(SPIDER_DRIVE, FILES[game], JSON.stringify(result.write), loaded.revision)
    if (ok) { delete getCache[game]; return result }
    await driveSleep(80 + Math.floor(Math.random() * 160))
  }
  throw new StorageUnavailable('Drive busy, try again')
}

// ---- GET cache + rate limit ----
const GET_CACHE_MS = 5000
const GET_LIMIT = 120
const GET_WINDOW_MS = 60 * 1000
const getCache = Object.create(null)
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
  const ctx = arcade.contextOf(req)
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return }
  try {
    if (req.method === 'GET' || req.method === 'HEAD') {
      const wait = getRateLimited(req)
      if (wait) {
        res.setHeader('Retry-After', String(wait))
        send(res, 429, { ok: false, error: 'Too many requests, slow down' })
        return
      }
      const url = new URL(req.url || '/', 'https://thestackisback.com')
      const game = url.searchParams.get('game') || 'pool'
      if (!Object.prototype.hasOwnProperty.call(FILES, game)) {
        send(res, 400, { ok: false, error: 'Unknown game' }); return
      }
      let body = getCache[game] && Date.now() - getCache[game].at < GET_CACHE_MS ? getCache[game].body : null
      res.setHeader('X-Stack-Store', body ? 'memory' : 'drive')
      if (!body) {
        const loaded = await loadDoc(false, game)
        body = { ok: true, entries: normalize(loaded.entries) }
        getCache[game] = { at: Date.now(), body }
      }
      send(res, 200, body)
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, HEAD, POST, OPTIONS')
      send(res, 405, { ok: false, error: 'Method not allowed' }); return
    }
    if (!ctx && !originAllowed(req)) { send(res, 403, { ok: false, error: 'Forbidden origin' }); return }
    if (postRateLimited(req)) {
      send(res, 429, { ok: false, error: 'Too many requests, slow down' }); return
    }
    let body
    try { body = await readJson(req) } catch (err) {
      if (err && err.message === 'too large') send(res, 413, { ok: false, error: 'Payload too large' })
      else send(res, 400, { ok: false, error: 'Invalid JSON' })
      return
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      send(res, 400, { ok: false, error: 'Invalid request' }); return
    }
    const game = body.game === undefined ? 'pool' : body.game
    if (typeof game !== 'string' || !Object.prototype.hasOwnProperty.call(FILES, game)) {
      send(res, 400, { ok: false, error: 'Unknown game' }); return
    }
    if (ctx && (body.action !== 'submit' || (game !== 'pool' && game !== 'solitaire'))) { send(res, 400, { ok: false, error: 'Unknown action' }); return }
    if (body.action === 'start_run') {
      const owner = game === 'pool' || game === 'solitaire' ? arcade.sessionOwner(req) : null
      send(res, 200, { ok: true, runToken: issueRunToken(game, owner) }); return
    }
    if (body.action !== 'submit') { send(res, 400, { ok: false, error: 'Unknown action' }); return }
    const player = cleanName(ctx ? ctx.player : body.player)
    if (!player) { send(res, 400, { ok: false, error: 'Pick a Stacker name' }); return }
    const run = readRunToken(body.runToken)
    if (!run || run.game !== game || arcade.ownerMismatch(ctx, run)) { send(res, 400, { ok: false, error: 'Invalid run token' }); return }
    const elapsed = arrivedAt - run.startedAt
    if (elapsed > RUN_TOKEN_MAX_AGE_MS || elapsed < -60000) {
      send(res, 400, { ok: false, error: 'Run expired' }); return
    }
    if (body.finished !== true) { send(res, 400, { ok: false, error: 'Finish the game before posting' }); return }

    let result
    if (game === 'pool') {
      if (typeof body.won !== 'boolean' || !int(body.potted, 0, 14) || !int(body.shots, 1, 10000) ||
          (body.difficulty !== 'easy' && body.difficulty !== 'normal')) {
        send(res, 400, { ok: false, error: 'Invalid pool result' }); return
      }
      result = { won: body.won, potted: body.potted, shots: body.shots, difficulty: body.difficulty,
        score: poolScore(body.won, body.potted, body.difficulty) }
    } else if (game === 'flappy') {
      if (!int(body.score, 0, 250)) {
        send(res, 400, { ok: false, error: 'Invalid Flappy score' }); return
      }
      result = { won: body.score > 0, score: body.score }
    } else if (game === 'neon' || game === 'roulette') {
      if (!int(body.score, 0, 10000000) || typeof body.won !== 'boolean' || typeof body.practice !== 'boolean') {
        send(res, 400, { ok: false, error: 'Invalid game result' }); return
      }
      result = { won: body.won, score: body.score, practice: body.practice }
    } else {
      if (!int(body.score, 0, 1000000) || !int(body.timeSec, 0, 604800) || !int(body.moves, 1, 100000)) {
        send(res, 400, { ok: false, error: 'Invalid solitaire result' }); return
      }
      result = { won: true, score: body.score, timeSec: body.timeSec, moves: body.moves }
    }

    const nonce = run.nonce
    const outcome = await updateDoc(game, async (loaded) => {
      const used = pruneUsed(loaded.usedRuns, Date.now())
      const entries = normalize(loaded.entries)
      const prior = used.find((row) => row.id === nonce)
      if (prior) {
        const sc = ctx && arcade.priorReceipt(ctx, prior)
        if (sc) {
          const mine = entries.find((e) => e.player === player) || null
          return { sc, status: 200, body: { ok: true, improved: Boolean(sc.pb), entry: mine, entries } }
        }
        return { status: 409, body: { ok: false, error: 'Run already submitted', entries } }
      }
      if (used.length >= MAX_USED_RUNS) throw new StorageUnavailable('Too many recent runs')
      const existing = entries.find((e) => e.player === player)
      const improved = !existing || result.score > existing.score
      const now = new Date().toISOString()
      const base = improved ? { ...result, updatedAt: now } : { ...existing }
      const entry = {
        ...base,
        player,
        wins: (existing ? existing.wins : 0) + (result.won ? 1 : 0),
        losses: (existing ? existing.losses : 0) + (result.won ? 0 : 1),
      }
      const next = normalize([...entries.filter((e) => e.player !== player), entry])
      const sc = ctx ? arcade.receipt(ctx, game, result, entries, next) : null
      return {
        sc,
        write: { entries: next, usedRuns: [...used, { id: nonce, at: run.startedAt, ...(sc ? { sc } : {}) }] },
        status: 200,
        body: { ok: true, improved, entry, entries: next },
      }
    })
    if (ctx && outcome.sc) arcade.settle(ctx, run, outcome.sc)
    send(res, outcome.status, outcome.body)
  } catch (err) {
    console.error('pool-leaderboard error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
    else send(res, 500, { ok: false, error: 'Leaderboard unavailable' })
  }
}
