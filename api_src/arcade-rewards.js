// Arcade StackCash rewards. No daily caps.
// Leaderboard handlers record a receipt on the used run; the bank credits it once.
const crypto = require('node:crypto')

const PB_BONUS = 25
const TOP_BONUS = 100
const WANTED_RUN_MAX = 150
const GAMES = {
  flappy: { ttl: 30 * 60 * 1000 },
  pool: { ttl: 7 * 24 * 60 * 60 * 1000 },
  solitaire: { ttl: 7 * 24 * 60 * 60 * 1000 },
  ump: { ttl: 60 * 60 * 1000 },
  wanted: { ttl: 3 * 60 * 60 * 1000 },
  plane: { ttl: 30 * 60 * 1000 },
  golf: { ttl: 60 * 60 * 1000 },
}
const MAX_RUNS = 1500
const RECENT = 20

function isGame(game) {
  return typeof game === 'string' && Object.prototype.hasOwnProperty.call(GAMES, game)
}

function basePayout(game, r) {
  if (game === 'flappy') return Math.max(0, r.score) * 2
  if (game === 'pool') {
    if (r.won) return r.difficulty === 'normal' ? 75 : 40
    return Math.max(0, r.potted) * 5
  }
  if (game === 'solitaire') return 50 + Math.floor(Math.max(0, r.score) / 20)
  if (game === 'ump') return Math.floor(Math.max(0, r.score) / 20)
  if (game === 'wanted') return Math.min(WANTED_RUN_MAX, Math.max(0, r.level) * 3)
  if (game === 'plane') return Math.floor(Math.max(0, r.score) / 15)
  if (game === 'golf') return Math.floor(Math.max(0, r.score) / 10)
  throw new Error('Unknown arcade game')
}

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase()

// before / after are the ranked boards. key is 'score' or 'level'.
function receipt(ctx, game, result, before, after, key = 'score') {
  const value = Number(result[key]) || 0
  const prev = before.find((e) => same(e.player, ctx.player))
  const pb = Boolean(prev) && value > Number(prev[key])
  const leader = after[0]
  // #1 contender: this run is the player's board-leading entry (new leader, or an existing leader
  // matching or beating their own best). The bank pays it only the first time.
  const top = Boolean(leader) && same(leader.player, ctx.player) && value > 0 && value >= Number(leader[key])
  return { p: ctx.playerId, b: basePayout(game, result), pb, top }
}

// ---- token ownership ----
// Binds a freshly issued run token to the browser's signed bank session, when there is one.
function sessionOwner(req) {
  try {
    const raw = req && req.headers && req.headers.cookie
    if (typeof raw !== 'string') return null
    const m = /(?:^|;\s*)stack_bank_session=([^;]+)/.exec(raw)
    if (!m) return null
    const parts = decodeURIComponent(m[1]).split('.')
    if (parts.length !== 2) return null
    const payload = Buffer.from(parts[0], 'base64url').toString('utf8')
    const bits = payload.split('.')
    if (bits.length !== 3 || !/^[a-z-]+$/.test(bits[0])) return null
    const key = process.env.STACK_SIGNING_SECRET
    if (!key) return null
    const want = crypto.createHmac('sha256', 'stackmarket-session-v1:' + key).update(payload).digest('base64url')
    const a = Buffer.from(want), b = Buffer.from(parts[1])
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? bits[0] : null
  } catch {
    return null
  }
}

function ownerMismatch(ctx, run) {
  return Boolean(ctx && run && run.owner !== undefined && run.owner !== ctx.playerId)
}

// ---- in-process bridge from the bank to a leaderboard handler ----
const CTX = Symbol('arcade-payout')
const contextOf = (req) => (req && req[CTX]) || null

async function runHandler(handler, req, body, ctx) {
  let status = 200
  let out = null
  const res = {
    get statusCode() { return status },
    set statusCode(v) { status = v },
    setHeader() {},
    getHeader() {},
    end(text) { out = JSON.parse(text || '{}') },
  }
  const headers = { ...(req.headers || {}) }
  delete headers['content-length']
  const inner = { method: 'POST', url: req.url, headers, body, socket: req.socket, [CTX]: ctx }
  await handler(inner, res)
  return { status, body: out || { ok: false, error: 'Leaderboard unavailable' } }
}

function priorReceipt(ctx, row) {
  return row && row.sc && row.sc.p === ctx.playerId ? row.sc : null
}

function settle(ctx, run, sc) {
  ctx.claim = { nonce: run.nonce, startedAt: run.startedAt, sc }
}

// ---- bank ledger ----
function validClaim(sc, playerId) {
  return sc && sc.p === playerId && Number.isSafeInteger(sc.b) && sc.b >= 0 && sc.b <= 60000
}

// Returns { duplicate, payout, base, pb, top }. Mutates state (except on duplicate).
function credit(state, playerId, game, claim, now = Date.now()) {
  if (!state.arcadeEarnings || typeof state.arcadeEarnings !== 'object' || Array.isArray(state.arcadeEarnings)) state.arcadeEarnings = {}
  const led = state.arcadeEarnings[playerId] || { total: 0, games: {}, runs: [], floor: 0, recent: [] }
  if (!led.games || typeof led.games !== 'object') led.games = {}
  if (!Array.isArray(led.recent)) led.recent = []
  let runs = (Array.isArray(led.runs) ? led.runs : []).filter((r) => Array.isArray(r) && r[2] > now - 120000)
  const id = (game === 'plane' || game === 'golf' ? game + ':' : game[0]) + claim.nonce
  if (runs.some((r) => r[0] === id) || claim.startedAt <= (Number(led.floor) || 0)) {
    const seen = led.recent.find((r) => r && r.id === id)
    return { duplicate: true, payout: seen ? seen.payout : 0, base: seen ? seen.base : 0, pb: seen ? seen.pb : 0, top: seen ? seen.top : 0 }
  }
  const g = led.games[game] || { total: 0, runs: 0, top: false }
  const base = claim.sc.b
  const pb = claim.sc.pb === true ? PB_BONUS : 0
  const top = claim.sc.top === true && !g.top ? TOP_BONUS : 0
  const payout = base + pb + top
  runs.push([id, claim.startedAt, claim.startedAt + GAMES[game].ttl])
  if (runs.length > MAX_RUNS) {
    runs.sort((x, y) => x[1] - y[1])
    const dropped = runs.slice(0, runs.length - MAX_RUNS)
    led.floor = Math.max(Number(led.floor) || 0, dropped[dropped.length - 1][1])
    runs = runs.slice(runs.length - MAX_RUNS)
  }
  led.runs = runs
  led.total = (Number(led.total) || 0) + payout
  led.games[game] = { total: (Number(g.total) || 0) + payout, runs: (Number(g.runs) || 0) + 1, top: Boolean(g.top) || top > 0 }
  led.recent = [...led.recent, { id, game, base, pb, top, payout, at: new Date(now).toISOString() }].slice(-RECENT)
  state.arcadeEarnings[playerId] = led
  return { duplicate: false, payout, base, pb, top }
}

module.exports = { PB_BONUS, TOP_BONUS, WANTED_RUN_MAX, isGame, basePayout, receipt, sessionOwner, ownerMismatch, contextOf, runHandler, priorReceipt, settle, validClaim, credit }
