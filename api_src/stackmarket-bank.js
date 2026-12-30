// StackMarket PIN-locked banks — Vercel serverless function backed by Vercel Drive (free Hobby drive).
// Storage: drive file "/stackmarket-bank.json" => { state: { accounts, bets, boards }, secrets: { [playerId]: { pinSalt, pinHash, nonce, failedAttempts, lockedUntil } } }
// CommonJS, bundled with esbuild (only dependency: @vercel/oidc). Market metadata is embedded below.
// Readable source: /workspace/stack_deploy/src/api_src/stackmarket-bank.js
// Fails closed: a missing/unreadable bank file or exhausted write retries return 503, never a seed.

const crypto = require('node:crypto')
const blackjackEngine = require('./blackjack-engine')
const bjTable = require('./blackjack-table')
const devices = require('./bank-sessions')
const wagerTotals = require('./wager-totals')
const arcadeRewards = require('./arcade-rewards')
const fishingGear = require('./fishing-gear')
const rodRanks = require('./rod-ranks')
const fishingCases = require('./fishing-cases')
const { getVercelOidcToken } = require('@vercel/oidc')

class StorageUnavailable extends Error {
  constructor(message) {
    super(message)
    this.storage = true
  }
}

const MAX_BETS = 120
const MAX_BOARDS = 24
const PIN_RE = /^\d{4}$/
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000

const STARTING_CASH = 2000
const POOL_SEED = 500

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

// ---- StackMarket deadlines ----
const WEEKLY_CLOSE = '2027-01-03T23:59:59-05:00'
const MILESTONE_CLOSE = '2027-01-03T23:59:59-05:00'
const ACT6_CLOSE = '2027-01-05T23:59:59-05:00'
// Flash bets: locked early at 9:55 PM ET Mon Dec 21 (session started). Existing bets stay for post-session settlement.
const FLASH_CLOSE = '2026-12-22T02:55:00Z'
const VOID_SIDE = 'VOID'

const MARKET_ROWS = [
  { id: 'killdiff', title: 'Positive kill differential holds', sides: ['Yes', 'No'], openPct: { Yes: 53, No: 47 } },
  { id: 'killrace', title: 'Mattio vs Coach Sully kill race', sides: ['Mattio', 'Coach Sully'], openPct: { Mattio: 30, 'Coach Sully': 70 } },
  { id: 'stackwr', title: 'Full STACK stays above 55% WR', sides: ['Yes', 'No'], openPct: { Yes: 42, No: 58 } },
  { id: 'corrode', title: 'Corrode breaks 30% WR', sides: ['Yes', 'No'], openPct: { Yes: 55, No: 45 } },
  { id: 'weekly1', title: 'Next weekly #1 power ranking', sides: ['Kermie', 'Mattio', 'Chin', 'Someone else'], openPct: { Kermie: 24, Mattio: 56, Chin: 12, 'Someone else': 8 } },
  { id: 'pile', title: 'THE PILE breaks 45% WR', sides: ['Yes', 'No'], openPct: { Yes: 52, No: 48 } },
  { id: 'sscrown', title: 'Act 6 StackScore Crown: Mattio vs Kermie', sides: ['Mattio holds #1', 'Kermie takes #1'], openPct: { 'Mattio holds #1': 75, 'Kermie takes #1': 25 } },
  { id: 'ninehundred', title: '900+ StackScore Race: Mattio vs Kermie', sides: ['Mattio finishes ahead', 'Kermie catches & passes', 'Exact tie'], openPct: { 'Mattio finishes ahead': 64, 'Kermie catches & passes': 28, 'Exact tie': 8 } },
  { id: 'captain', title: 'Captain vs Sergeant: Coach Sully vs Ryan', sides: ['Coach Sully stays ahead', 'Ryan overtakes'], openPct: { 'Coach Sully stays ahead': 60, 'Ryan overtakes': 40 } },
  { id: 'kills1000', title: 'First to 1,000 Kills: Chin vs Norm', sides: ['Chin hits 1,000 first', 'Norm pulls the upset', 'Neither before Act ends'], openPct: { 'Chin hits 1,000 first': 28, 'Norm pulls the upset': 68, 'Neither before Act ends': 4 } },
  { id: 'club1000', title: 'The 1000 StackScore Club: Who Breaks the Tie?', sides: ['Mattio', 'Kermie', 'Coach Sully', 'Chin or field'], openPct: { Mattio: 48, Kermie: 26, 'Coach Sully': 18, 'Chin or field': 8 } },
  { id: 'clutch', title: 'Close-Game Clutch King: Mattio vs Coach Sully', sides: ['Mattio finishes higher', 'Coach Sully finishes higher'], openPct: { 'Mattio finishes higher': 75, 'Coach Sully finishes higher': 25 } },
  { id: 'lotus60', title: 'Lotus Kingdom Stays Above 60% WR', sides: ['Yes, stays 60%+', 'No, dips under 60%'], openPct: { 'Yes, stays 60%+': 55, 'No, dips under 60%': 45 } },
  { id: 'nextot', title: 'Overtime Merchants Stay Unbeatable', sides: ['Win next OT game', 'Lose or draw next OT'], openPct: { 'Win next OT game': 68, 'Lose or draw next OT': 32 } },
  { id: 'stack500', title: 'THE STACK Reaches .500 Overall in Act 6', sides: ['Yes, touches .500', 'No, stays under'], openPct: { 'Yes, touches .500': 14, 'No, stays under': 86 } },
  { id: 'sullyclump', title: 'Coach Sully + Kermie CLUMP Stays 70%+', sides: ['Stays 70%+ WR', 'Regresses under 70%'], openPct: { 'Stays 70%+ WR': 62, 'Regresses under 70%': 38 } },
  { id: 'bind500', title: 'Bind Finally Climbs Back to .500', sides: ['Yes, hits .500', 'No, stays underwater'], openPct: { 'Yes, hits .500': 15, 'No, stays underwater': 85 } },
  { id: 'maptwo', title: 'Which Map Finishes #2 Behind Lotus?', sides: ['Summit', 'Haven', 'Sunset', 'Someone else'], openPct: { Summit: 64, Haven: 11, Sunset: 20, 'Someone else': 5 } },
  { id: 'kills3000', title: 'Kermie 3,000 Kills Watch: Next Session?', sides: ['Hits 3,000 in 3 games or fewer', 'Takes 4+ games'], openPct: { 'Hits 3,000 in 3 games or fewer': 98, 'Takes 4+ games': 2 } },
  { id: 'kills3500', title: 'Kermie 3,500 Kills Watch: Before Act 6 Ends?', sides: ['Yes, hits 3,500', 'No, finishes short'], openPct: { 'Yes, hits 3,500': 90, 'No, finishes short': 10 } },
  { id: 'assists1000', title: 'Kermie Joins the 1,000-Assist Club', sides: ['Yes, within next 6 games', 'No, takes 7+ games'], openPct: { 'Yes, within next 6 games': 38, 'No, takes 7+ games': 62 } },
  { id: 'norm900', title: "Norm's First 900+ StackScore of Act 6", sides: ['Yes, drops 900+ this act', 'No, drought holds'], openPct: { 'Yes, drops 900+ this act': 26, 'No, drought holds': 74 } },
  { id: 'phoenix', title: 'Coach Sully Non-Phoenix Sighting', sides: ['Plays another agent within next 15g', 'Pure Phoenix lock-in'], openPct: { 'Plays another agent within next 15g': 18, 'Pure Phoenix lock-in': 82 } },
  { id: 'teamhigh50', title: 'Kermie Team-High Rate Stays Above 50%', sides: ['Yes, finishes above 50%', 'No, dips under 50%'], openPct: { 'Yes, finishes above 50%': 70, 'No, dips under 50%': 30 } },
  { id: 'disaster', title: 'Next 200-or-Under Disaster Game', sides: ['Ryan', 'Coach Sully', 'Norm', 'Field'], openPct: { Ryan: 35, 'Coach Sully': 33, Norm: 20, Field: 12 } },
  { id: 'kermie30', title: 'Kermie 30-Bomb Watch: 30+ Kills in a Group Game Before Act 6 Ends?', sides: ['Yes, drops a 30-bomb', 'No 30-bomb this act'], openPct: { 'Yes, drops a 30-bomb': 62, 'No 30-bomb this act': 38 } },
  { id: 'ryancurse', title: 'The Kermie + Ryan CLUMP Curse', sides: ['Win next CLUMP together', 'Curse rolls to 1-10'], openPct: { 'Win next CLUMP together': 26, 'Curse rolls to 1-10': 74 } },
  { id: 'sandworm', title: "Norm's Sandworm Prescience: Skye on Haven", sides: ['Wins next Haven Skye game', 'Prescience fails, takes an L'], openPct: { 'Wins next Haven Skye game': 58, 'Prescience fails, takes an L': 42 } },
  { id: 'sandworm2', title: "Norm's Sandworm Redemption: Next Haven Skye Game", sides: ['Wins next Haven Skye game', 'Prescience fails again, takes an L'], openPct: { 'Wins next Haven Skye game': 50, 'Prescience fails again, takes an L': 50 } },
  { id: 'guests', title: 'Guest Stacker Supremacy: Doof vs Izzi', sides: ['Doof finishes higher WR', 'Izzi overtakes'], openPct: { 'Doof finishes higher WR': 79, 'Izzi overtakes': 21 } },
  { id: 'iangames', title: "Dad-Buff Return: Ian's Act 6 Game Count", sides: ['5+ total games', '3–4 games', 'Stays at 2 games'], openPct: { '5+ total games': 98, '3–4 games': 1, 'Stays at 2 games': 1 } },
  { id: 'ian10g', title: 'Dad-Buff Encore: Ian Plays 10+ Act 6 Group Games?', sides: ['Yes, reaches 10+ games', 'No, finishes under 10'], openPct: { 'Yes, reaches 10+ games': 45, 'No, finishes under 10': 55 } },
  { id: 'royalty', title: 'Royalty Comeback Watch: Does Kirsten Un-Retire in Act 6?', sides: ['Yes, un-retires for 1+ game', 'No, stays retired as Royalty'], openPct: { 'Yes, un-retires for 1+ game': 36, 'No, stays retired as Royalty': 64 } },
  { id: 'flash-ian-neon', title: 'Ian Locks Neon Every Single Game Tonight?', sides: ['YES', 'NO'], openPct: { YES: 62, NO: 38 }, flash: true, voidable: true },
  { id: 'flash-ian-650', title: 'Ian Drops a 650+ StackScore in Any Game Tonight?', sides: ['YES', 'NO'], openPct: { YES: 45, NO: 55 }, flash: true, voidable: true },
  { id: 'flash-ian-500', title: "THE STACK Finishes Above .500 in Ian's Games Tonight?", sides: ['YES', 'NO'], openPct: { YES: 52, NO: 48 }, flash: true, voidable: true },
  { id: 'flash-ian-3g', title: 'Ian Plays 3+ Group Games Tonight? (Dad-Duty Stamina Line)', sides: ['YES (3+ Games)', 'NO (0–2 Games)'], openPct: { 'YES (3+ Games)': 48, 'NO (0–2 Games)': 52 }, flash: true },
  { id: 'couchpodium', title: 'Couch-to-Podium: Retired Kirsten (594) vs Chin (589)', sides: ['Chin passes 594', 'Kirsten holds #3 from retirement'], openPct: { 'Chin passes 594': 56, 'Kirsten holds #3 from retirement': 44 } },
  // Dec 24 board refresh: fresh Act 6 props replacing the settled ones pulled off the active board.
  { id: 'chin1k', title: 'Chin 1,000 Kills Watch: Before Act 6 Ends?', sides: ['Yes, hits 1,000', 'No, finishes short'], openPct: { 'Yes, hits 1,000': 35, 'No, finishes short': 65 } },
  { id: 'nextot2', title: 'Overtime Rematch: Does THE STACK Win the Next OT Game?', sides: ['Wins next OT game', 'Loses or draws next OT'], openPct: { 'Wins next OT game': 42, 'Loses or draws next OT': 58 } },
  { id: 'mattio2500', title: 'Mattio 2,500 Kills Watch: Before Act 6 Ends?', sides: ['Yes, hits 2,500', 'No, finishes short'], openPct: { 'Yes, hits 2,500': 42, 'No, finishes short': 58 } },
  { id: 'ryanassists', title: 'Ryan Joins the 1,000-Assist Club Before Act 6 Ends?', sides: ['Yes, hits 1,000', 'No, finishes short'], openPct: { 'Yes, hits 1,000': 47, 'No, finishes short': 53 } },
  { id: 'disaster2', title: 'Next 200-or-Under Disaster Game: Who Drops It?', sides: ['Ryan', 'Coach Sully', 'Norm', 'Field'], openPct: { Ryan: 38, 'Coach Sully': 32, Norm: 16, Field: 14 } },
  { id: 'kermie30b', title: 'Kermie Encore 30-Bomb: Another 30+ Kill Game Before Act 6 Ends?', sides: ['Yes, drops another 30-bomb', 'No more 30-bombs this act'], openPct: { 'Yes, drops another 30-bomb': 55, 'No more 30-bombs this act': 45 } },
  { id: 'sandworm3', title: "Norm's Sandworm Strikes Back: Next Haven Skye Game", sides: ['Wins next Haven Skye game', 'Prescience fades, takes an L'], openPct: { 'Wins next Haven Skye game': 55, 'Prescience fades, takes an L': 45 } },
  { id: 'ianneon', title: 'Ian Neon Lock: Still on Neon for His Next Act 6 Game?', sides: ['Yes, Neon again', 'No, picks another agent'], openPct: { 'Yes, Neon again': 85, 'No, picks another agent': 15 } },
  { id: 'ian500', title: 'Ian Climbs Above .500 in Act 6?', sides: ['Yes, finishes above .500', 'No, stays at or under .500'], openPct: { 'Yes, finishes above .500': 45, 'No, stays at or under .500': 55 } },
  // Dec 28 board refresh: replace settled weekly1, phoenix, disaster2.
  { id: 'weekly2', title: 'Next weekly #1 power ranking (Dec 27–Jan 3)', sides: ['Mattio', 'Kermie', 'Chin', 'Someone else'], openPct: { Mattio: 46, Kermie: 32, Chin: 12, 'Someone else': 10 } },
  { id: 'phoenix2', title: 'Coach Sully Pure Phoenix Through Act 6?', sides: ['Pure Phoenix to Jan 5', 'Plays another agent before Act 6 ends'], openPct: { 'Pure Phoenix to Jan 5': 80, 'Plays another agent before Act 6 ends': 20 } },
  { id: 'disaster3', title: 'Next 200-or-Under Disaster Game: Who Drops It?', sides: ['Ryan', 'Coach Sully', 'Norm', 'Field'], openPct: { Ryan: 36, 'Coach Sully': 32, Norm: 16, Field: 16 } },
]

const MARKETS = MARKET_ROWS
const MARKET_DEADLINES = {}
for (const market of MARKETS) {
  MARKET_DEADLINES[market.id] = market.flash
    ? FLASH_CLOSE
    : market.id === 'weekly1' || market.id === 'weekly2'
    ? WEEKLY_CLOSE
    : ['nextot', 'kills1000', 'club1000', 'nextot2', 'chin1k'].includes(market.id) ? MILESTONE_CLOSE : ACT6_CLOSE
}

function marketBettingClosed(board, marketId, now = Date.now()) {
  if (board && board.settledMarkets && board.settledMarkets[marketId]) return true
  const deadline = MARKET_DEADLINES[marketId]
  return Boolean(deadline) && now > Date.parse(deadline)
}

function ensureSettledMarkets(state) {
  for (const board of state.boards) {
    if (!board.settledMarkets || typeof board.settledMarkets !== 'object') board.settledMarkets = {}
  }
}

function openingPool(market) {
  const pool = {}
  if (market.openPct) {
    const totalPct = market.sides.reduce((sum, side) => sum + (market.openPct[side] ?? 0), 0) || 100
    for (const side of market.sides) {
      pool[side] = Math.max(1, Math.round(((market.openPct[side] ?? 0) / totalPct) * POOL_SEED * market.sides.length))
    }
    return pool
  }
  for (const side of market.sides) pool[side] = POOL_SEED
  return pool
}

function freshPools() {
  const pools = {}
  for (const market of MARKETS) pools[market.id] = openingPool(market)
  return pools
}

function payoutOdds(pool, side) {
  const total = Object.values(pool).reduce((sum, value) => sum + value, 0)
  return !pool[side] ? 0 : total / pool[side]
}

// Split-bet guard: a player's open bets on the same board/market/side can never pay more in total
// than one bet of the combined stake at the current (post-stake) odds. Bets already placed keep
// their locked odds; only the new bet's odds are capped (never below 1x, never above market).
function splitSafeOdds(poolAfterStake, side, stake, priorBets) {
  const market = payoutOdds(poolAfterStake, side)
  if (!priorBets.length || !(stake > 0)) return market
  const priorStake = priorBets.reduce((sum, row) => sum + row.amount, 0)
  const priorPayout = priorBets.reduce((sum, row) => sum + row.amount * row.odds, 0)
  const capped = ((priorStake + stake) * market - priorPayout) / stake
  return Math.max(1, Math.min(market, capped))
}

function nowIso() {
  return new Date().toISOString()
}

// Key hygiene: use dedicated STACK_SIGNING_SECRET / STACK_ENCRYPTION_SECRET only.
function keyMaterials(primary) {
  const val = process.env[primary]
  if (!val) throw new Error(primary + ' is not set')
  return [val]
}

const BLACKJACK_ACTIONS = new Set(['blackjack_open', 'blackjack_resume', 'blackjack_buyin', 'blackjack_topup', 'blackjack_cashout', 'blackjack_status', 'blackjack_deal', 'blackjack_hit', 'blackjack_stand', 'blackjack_double', 'blackjack_split', 'blackjack_insure', 'blackjack_decline_insurance'])

function settleBlackjack(bj, playerId, account, game) {
  account.cash = Math.round(account.cash) + game.totalPayout
  account.updatedAt = nowIso()
  const st = bj.stats[playerId] || (bj.stats[playerId] = { wins: 0, losses: 0, pushes: 0, blackjacks: 0 })
  if (game.net > 0) st.wins++
  else if (game.net < 0) st.losses++
  else st.pushes++
  if (game.hands.some((h) => h.outcome === 'blackjack')) st.blackjacks++
  blackjackEngine.recordLeaderboard(bj, playerId, game, account.updatedAt)
}

const SESSION_COOKIE_NAME = 'stack_bank_session'
const SESSION_COOKIE_MAX_AGE = Math.floor(SESSION_TTL_MS / 1000)
const ALLOWED_ORIGINS = new Set(['https://thestackisback.com', 'https://www.thestackisback.com'])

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

function setSessionAndKeepTable(res, cookie) {
  const prev = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined
  const list = prev ? (Array.isArray(prev) ? prev : [prev]) : []
  const tables = list.filter(c => String(c).startsWith(bjTable.COOKIE + '=') || String(c).startsWith(TRUST_COOKIE_NAME + '='))
  res.setHeader('Set-Cookie', tables.length ? [cookie, ...tables] : cookie)
}

function setSessionCookie(res, token) {
  // Short sessions end with the browser; remembered and legacy ones last 30 days.
  const claims = sessionClaims(token)
  const age = claims && devices.kindOf(claims.nonce) === 'short' ? '' : `; Max-Age=${SESSION_COOKIE_MAX_AGE}`
  setSessionAndKeepTable(res, `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/${age}`)
}

// A "known browser" cookie. It grants no access by itself; it only lets this browser skip the
// short account-wide PIN pause that spraying from many connections triggers.
const TRUST_COOKIE_NAME = 'stack_bank_known'
const TRUST_TTL_MS = 90 * 24 * 60 * 60 * 1000
function trustSig(playerId, issuedAt, secret, material) {
  return b64url(crypto.createHmac('sha256', 'stackmarket-known-v1:' + material)
    .update(playerId + '.' + issuedAt + '.' + secret.pinSalt + '.' + (secret.trustEpoch || '')).digest())
}
function knownBrowser(req, playerId, secret) {
  if (!secret || !secret.pinSalt || secret.adminLocked) return false
  const value = cookieValue(req, TRUST_COOKIE_NAME)
  if (!value || value.length > 200) return false
  const bits = value.split('.')
  if (bits.length !== 3 || bits[0] !== playerId) return false
  const issuedAt = Number(bits[1])
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > TRUST_TTL_MS) return false
  return signingKeyMaterials().some((m) => safeEqual(trustSig(playerId, bits[1], secret, m), bits[2]))
}
function resetKnownBrowsers(secret) {
  if (secret) secret.trustEpoch = crypto.randomBytes(8).toString('hex')
}
function appendCookie(res, cookie) {
  const name = cookie.slice(0, cookie.indexOf('=') + 1)
  const prev = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined
  const list = (prev ? [].concat(prev) : []).filter((c) => !String(c).startsWith(name))
  res.setHeader('Set-Cookie', list.length ? [...list, cookie] : cookie)
}
function setKnownBrowser(req, res, playerId, secret, persist) {
  const value = cookieValue(req, TRUST_COOKIE_NAME)
  // On a shared computer, leave another player's known-browser cookie alone.
  if (!persist && value && !value.startsWith(playerId + '.')) return
  const issuedAt = String(Date.now())
  const token = playerId + '.' + issuedAt + '.' + trustSig(playerId, issuedAt, secret, signingKeyMaterials()[0])
  const age = persist ? '; Max-Age=' + Math.floor(TRUST_TTL_MS / 1000) : ''
  appendCookie(res, TRUST_COOKIE_NAME + '=' + token + '; HttpOnly; Secure; SameSite=Lax; Path=/api/stackmarket-bank' + age)
}

function sessionClaims(token) {
  if (typeof token !== 'string' || !token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const bits = Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8').split('.')
  return bits.length === 3 ? { pid: bits[0], nonce: bits[1], issuedAt: Number(bits[2]) } : null
}

// Which banks were present in each loaded store, for the session check.
const bankPresence = new WeakMap()

// Replaces whatever session this browser had with a new per-browser one.
function startDeviceSession(secrets, playerId, remember, previousCookie) {
  const prev = previousCookie && signedSessionPlayer(previousCookie) ? sessionClaims(previousCookie) : null
  if (prev && devices.kindOf(prev.nonce) && secrets[prev.pid]) devices.revoke(secrets[prev.pid], prev.nonce)
  const token = devices.issue(secrets[playerId], remember ? 'remember' : 'short')
  return signSession(playerId, token, Date.now())
}

function clearSessionCookie(res) {
  setSessionAndKeepTable(res, `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`)
}

function parseSessionPlayer(secrets, token) {
  if (typeof token !== 'string' || !token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  let payload
  try {
    payload = Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
  } catch {
    return null
  }
  const bits = payload.split('.')
  if (bits.length !== 3) return null
  const [pid] = bits
  if (!rosterById(pid)) return null
  return verifySession(secrets, pid, token) ? pid : null
}

function signingKeyMaterials() {
  return keyMaterials('STACK_SIGNING_SECRET')
}

function encryptionKeyMaterials() {
  return keyMaterials('STACK_ENCRYPTION_SECRET')
}

function sessionSig(payload, material) {
  return b64url(crypto.createHmac('sha256', 'stackmarket-session-v1:' + material).update(payload).digest())
}

function hashPin(pin, salt) {
  return crypto.scryptSync(pin, salt, 32).toString('hex')
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function signSession(playerId, nonce, issuedAt) {
  const payload = playerId + '.' + nonce + '.' + issuedAt
  return b64url(payload) + '.' + sessionSig(payload, signingKeyMaterials()[0])
}

function issueToken(secrets, playerId) {
  const secret = secrets[playerId]
  secret.nonce = crypto.randomBytes(12).toString('hex')
  secret.failedAttempts = 0
  secret.lockedUntil = null
  return signSession(playerId, secret.nonce, Date.now())
}

// Checks a session cookie's shape and signature without reading storage.
function signedSessionPlayer(token) {
  if (typeof token !== 'string' || !token || token.length > 512) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const payload = Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
  const bits = payload.split('.')
  if (bits.length !== 3 || !rosterById(bits[0])) return null
  const issuedAt = Number(bits[2])
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > SESSION_TTL_MS) return null
  for (const material of signingKeyMaterials()) if (safeEqual(sessionSig(payload, material), parts[1])) return bits[0]
  return null
}

function verifySession(secrets, playerId, token) {
  if (!rosterById(playerId) || typeof token !== 'string' || !token) return false
  const secret = secrets[playerId]
  if (!secret) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  let payload
  try {
    payload = Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
  } catch {
    return false
  }
  const bits = payload.split('.')
  if (bits.length !== 3) return false
  const [pid, nonce, issued] = bits
  if (pid !== playerId) return false
  if (devices.kindOf(nonce)) {
    const present = bankPresence.get(secrets)
    if (present && !present.has(playerId)) return false
    if (!devices.find(secret, nonce)) return false
  } else if (!secret.nonce || nonce !== secret.nonce) return false
  const issuedAt = Number(issued)
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > SESSION_TTL_MS) return false
  let ok = false
  for (const material of signingKeyMaterials()) {
    if (safeEqual(sessionSig(payload, material), parts[1])) ok = true
  }
  return ok
}

function rosterById(playerId) {
  return BANK_ROSTER.find((player) => player.id === playerId) ?? null
}

function freshAccount(player) {
  return {
    id: player.id,
    name: player.name,
    claimed: false,
    cash: STARTING_CASH,
    granted: STARTING_CASH,
    monthsCredited: 0,
    updatedAt: nowIso(),
  }
}

function seedStore() {
  const accounts = {}
  for (const player of BANK_ROSTER) accounts[player.id] = freshAccount(player)
  return {
    state: {
      accounts,
      bets: [],
      boards: [{
        id: 'the-stack',
        name: 'THE STACK',
        seed: 'stack',
        protected: true,
        pools: freshPools(),
        customPlayers: [],
        settledMarkets: {},
      }],
    },
    secrets: {},
  }
}

const PERFORMANCE_BASELINE_MATCH_ID = 'g249'
const PERFORMANCE_BASELINE_NUM = 249
const PERFORMANCE_MAX_MATCH_SC = 200
const PERFORMANCE_RECENT_CAP = 40
const PERFORMANCE_MATCH_ID_RE = /^g(\d{3,6})$/
const PERFORMANCE_AWARD_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/

function ensurePerformancePayouts(state) {
  if (!state.performancePayouts || typeof state.performancePayouts !== 'object') {
    state.performancePayouts = {
      baselineMatchId: PERFORMANCE_BASELINE_MATCH_ID,
      settledMatches: {},
      awards: {},
      recent: [],
    }
  }
  const pp = state.performancePayouts
  if (typeof pp.baselineMatchId !== 'string' || !PERFORMANCE_MATCH_ID_RE.test(pp.baselineMatchId)) {
    pp.baselineMatchId = PERFORMANCE_BASELINE_MATCH_ID
  }
  if (!pp.settledMatches || typeof pp.settledMatches !== 'object' || Array.isArray(pp.settledMatches)) {
    pp.settledMatches = {}
  }
  if (!pp.awards || typeof pp.awards !== 'object' || Array.isArray(pp.awards)) {
    pp.awards = {}
  }
  if (!Array.isArray(pp.recent)) {
    pp.recent = []
  } else if (pp.recent.length > PERFORMANCE_RECENT_CAP) {
    pp.recent = pp.recent.slice(0, PERFORMANCE_RECENT_CAP)
  }
  return pp
}

function publicPerformancePayouts(state) {
  const pp = ensurePerformancePayouts(state)
  return {
    baselineMatchId: pp.baselineMatchId,
    settledCount: Object.keys(pp.settledMatches).length,
    awardsCount: Object.keys(pp.awards).length,
    settledMatchIds: Object.keys(pp.settledMatches),
    awardIds: Object.keys(pp.awards),
    recent: pp.recent.slice(0, PERFORMANCE_RECENT_CAP),
  }
}

function normalizeStore(parsed) {
  if (!parsed || typeof parsed !== 'object') return null
  const state = parsed.state
  if (!state || !state.accounts || !Array.isArray(state.bets) || !Array.isArray(state.boards)) return null
  const present = new Set(BANK_ROSTER.filter((p) => state.accounts[p.id] && typeof state.accounts[p.id] === 'object').map((p) => p.id))
  for (const player of BANK_ROSTER) {
    if (!state.accounts[player.id]) state.accounts[player.id] = freshAccount(player)
  }
  if (!state.boards.some((b) => b.id === 'the-stack')) {
    state.boards.unshift(seedStore().state.boards[0])
  }
  ensureSettledMarkets(state)
  ensurePerformancePayouts(state)
  const secrets = parsed.secrets && typeof parsed.secrets === 'object' ? parsed.secrets : {}
  bankPresence.set(secrets, present)
  return { state, secrets }
}

function liveBalance(account) {
  // Winnings are credited into account.cash at settlement, so the balance is just cash
  // (matches the repo version; avoids counting a won bet's payout twice).
  return account.cash
}

function publicState(state, secrets) {
  const accounts = {}
  for (const player of BANK_ROSTER) {
    const account = state.accounts[player.id] ?? freshAccount(player)
    const bets = state.bets.filter((bet) => bet.playerId === player.id)
    const caseBucket = state.cases && state.cases[player.id]
    const caseInv = caseBucket && Array.isArray(caseBucket.inventory) ? caseBucket.inventory : []
    accounts[player.id] = {
      id: account.id,
      name: account.name,
      claimed: Boolean(secrets[player.id]),
      balance: Math.round(liveBalance(account, state.bets)),
      cash: account.cash,
      granted: account.granted,
      monthsCredited: account.monthsCredited,
      wagered: bets.reduce((sum, bet) => sum + bet.amount, 0),
      won: bets.filter((bet) => bet.status === 'won').length,
      betsCount: bets.length,
      loadout: sanitizeLoadout(caseBucket && caseBucket.loadout, caseInv),
      updatedAt: account.updatedAt,
    }
  }
  return {
    ok: true,
    accounts,
    dailyCash: { amount: DAILY_CASH_AMOUNT, timeZone: 'America/New_York', lastCreditedDate: state.lastDailyCashDate ?? null },
    bets: state.bets,
    boards: state.boards,
    customBoards: state.boards.filter((board) => !board.protected),
    recentCrashes: recentCrashes(state),
    neonLeaderboard: neonLeaderboard(state),
    neonBiggestPayouts: neonBiggestPayouts(state),
    rouletteLeaderboard: rouletteLeaderboard(state),
    biggestPayouts: publicBiggestPayouts(state),
    blackjackLeaderboard: blackjackEngine.publicLeaderboard(state.blackjack),
    performancePayouts: publicPerformancePayouts(state),
    ...(state.cases ? { cases: publicCases(state) } : {}),
    stackcadeWheel: publicStackcadeWheel(state),
    ...publicExtras(state),
  }
}

// Secrets (PIN hashes) are encrypted at rest with AES-256-GCM keyed from STACK_ENCRYPTION_SECRET
// (legacy blob-token key still accepted for decryption).
function secretsKey(material) {
  return crypto.createHash('sha256').update('stackmarket-secrets-v1:' + (material ?? encryptionKeyMaterials()[0])).digest()
}

function encryptSecrets(secrets) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', secretsKey(), iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(secrets), 'utf8'), cipher.final()])
  return { v: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }
}

async function decryptSecrets(parsed) {
  if (!parsed || typeof parsed !== 'object' || !parsed.secretsEnc) return parsed
  const enc = parsed.secretsEnc
  let lastErr = null
  for (const material of encryptionKeyMaterials()) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', secretsKey(material), Buffer.from(enc.iv, 'base64'))
      decipher.setAuthTag(Buffer.from(enc.tag, 'base64'))
      const plain = Buffer.concat([decipher.update(Buffer.from(enc.data, 'base64')), decipher.final()]).toString('utf8')
      return { ...parsed, secrets: JSON.parse(plain) }
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error('Unable to decrypt secrets')
}

// ---- Storage: Vercel Drive "the-stack-data" (free Hobby drive), file /stackmarket-bank.json ----
// Authenticated with the deployment's own OIDC token (via @vercel/oidc),
// so no external credential is needed and nothing is publicly writable. Writes are
// conditional on the revision read (ifRevision) and flushed before returning, so
// read-after-write is consistent and concurrent writers retry instead of clobbering.
const DRIVE_API = 'https://api.vercel.com/v1/drives/the-stack-data/fs'
const DRIVE_QUERY = '?projectId=prj_AkyUI80LU8w1eZZ655FIALS9TkiW&teamId=team_Vra1u7CvdZX7nEJtdhj7rIxy'
const DRIVE_FILE = '/stackmarket-bank.json'
// OIDC token comes from @vercel/oidc (request context / VERCEL_OIDC_TOKEN), not raw request headers.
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

// Flush returns the drive's true head revision (a no-op when nothing is pending).
// Retries briefly while the drive is busy.
async function driveFlush() {
  for (let i = 0; i < 4; i++) {
    const res = await fetch(DRIVE_API + '/flush' + DRIVE_QUERY, { method: 'POST', headers: await driveAuth() })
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
async function driveReadFresh(floor) {
  const waits = [0, 300, 600, 1000, 1500, 2000, 3000, 4000, 5000, 6000]
  let head = null, r = null
  for (const w of waits) {
    if (w) await driveSleep(w)
    head = await driveFlush()
    r = await driveRead()
    if ((!head || r.revision === head) && !revisionBefore(r.revision, floor)) return r
  }
  console.error('drive read stale:', JSON.stringify({ head, read: r && r.revision }))
  throw new StorageUnavailable('Drive read behind head')
}


// Returns { status, revision, text }. status 404 when the file does not exist yet.
async function driveRead() {
  let res
  for (let i = 0; ; i++) {
    try {
      res = await fetch(DRIVE_API + '/read' + DRIVE_QUERY + '&path=' + encodeURIComponent(DRIVE_FILE), {
        headers: await driveAuth(),
        cache: 'no-store',
      })
    } catch (err) {
      if (err && err.storage) throw err
      if (i < 2) { await new Promise((r) => setTimeout(r, 120 * (i + 1))); continue }
      throw new StorageUnavailable('Drive read failed: ' + (err && err.message))
    }
    if (i < 3 && [429, 500, 502, 503, 504].includes(res.status)) {
      try { await res.text() } catch {}
      await new Promise((r) => setTimeout(r, 150 * (i + 1)))
      continue
    }
    break
  }
  if (res.status === 404) {
    // A drive that was never flushed has no revision; flush (a no-op when clean) to get one.
    let revision = res.headers.get('drive-revision')
    if (!revision) revision = await driveFlush()
    return { status: 404, revision, text: '' }
  }
  if (!res.ok) throw new StorageUnavailable('Drive read failed: ' + res.status)
  return { status: 200, revision: res.headers.get('drive-revision'), text: await res.text() }
}

function revisionBefore(a, b) {
  if (!a || !b || a === b) return false
  return /^0[0-9A-Z]{25}$/.test(a) && /^0[0-9A-Z]{25}$/.test(b) ? a < b : false
}

// Conditional write + flush. Returns true on success, false on revision conflict.
async function driveWrite(text, revision, committed) {
  if (!revision) throw new StorageUnavailable('Bank revision missing')
  const res = await fetch(DRIVE_API + '/batch' + DRIVE_QUERY, {
    method: 'POST',
    headers: { ...(await driveAuth()), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ops: [{ op: 'write', path: DRIVE_FILE, content: Buffer.from(text).toString('base64') }],
      ifRevision: revision,
      flush: true,
    }),
  })
  if (res.status === 409) {
    // A 409 can mean the drive has writes that were never flushed (pending: true).
    // Flush them so the retry is not stuck conflicting forever.
    let info = ''
    try { info = await res.text() } catch {}
    console.error('drive write conflict:', info.slice(0, 300))
    let parsed = null
    try { parsed = JSON.parse(info) } catch {}
    const e = (parsed && parsed.error) || parsed || {}
    if (e.pending === true || e.code === 'drive_busy' || Number(e.appliedOps) > 0 || Number(parsed && parsed.appliedOps) > 0) {
      try { await driveFlush() } catch {}
    }
    return false
  }
  if (res.status === 429) return false
  if (!res.ok) {
    let info = ''
    try { info = await res.text() } catch {}
    if (res.status === 503) { try { await driveFlush() } catch {} }
    throw new StorageUnavailable('Drive write failed: ' + res.status + ' ' + info.slice(0, 120))
  }
  let data = null
  try { data = await res.json() } catch {}
  const own = data && typeof data.revision === 'string' && data.revision ? data.revision : null
  const flushed = own || await driveFlush()
  if (committed) { committed.revision = flushed; committed.own = !!own }
  return true
}

let driveSleepScale = 1
function setDriveSleepScale(n) { driveSleepScale = n }
function driveSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms * driveSleepScale))
}

// ---- Drive-backed store with optimistic concurrency ----
// loadStore() remembers the revision per store object; saveStore() writes only if the
// drive is still at that revision. On conflict the handler re-runs on fresh data.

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
  if (!getCache || Date.now() - getCache.at >= GET_CACHE_MS) return null
  const daily = getCache.body && getCache.body.dailyCash
  if (daily && daily.lastCreditedDate < easternDay()) return null
  return getCache.body
}

function invalidateGetCache() {
  getCache = null
}

const storeRevisions = new WeakMap()

// Versioned snapshots let each warm instance keep the newest bank state it has seen.
// Conditional writes reject stale writes, so normal actions don't need a flush before reading.
const storeVersions = new WeakMap()
let latestBank = null
const bankRequestContext = new (require('node:async_hooks').AsyncLocalStorage)()

const storeSnapshots = new WeakMap()
function rememberBank(r, version, trusted = true) {
  if (!latestBank || version > latestBank.version || (version === latestBank.version && (version === 0 || (r.text == latestBank.text && (trusted || !latestBank.trusted))))) {
    latestBank = { revision: r.revision, text: r.text, version, trusted, at: Date.now() }
  }
}
function bankConflict(message) {
  const err = new Error(message)
  err.conflict = true
  return err
}

async function loadStore(fresh, head) {
  const ctx = bankRequestContext.getStore()
  // Blackjack moves reuse this instance's newest snapshot. The conditional write rejects it if stale.
  const warm = !head && ctx && ctx.allowWarm && !ctx.forceFlush && latestBank && latestBank.revision && Date.now() - latestBank.at < 60000
  let trusted = true
  let r
  if (warm && !ctx.usedWarm) {
    r = { status: 200, revision: latestBank.revision, text: latestBank.text }
    trusted = latestBank.trusted
    ctx.usedWarm = true
  } else r = head || (fresh && ctx && ctx.forceFlush) ? await driveReadFresh(latestBank && latestBank.revision) : await driveRead()
  // Fail closed: never fall back to an empty/seed bank when the file is missing.
  if (r.status === 404) throw new StorageUnavailable('Bank file missing')
  let parsed
  try {
    parsed = JSON.parse(r.text)
  } catch {
    throw new StorageUnavailable('Bank file unreadable')
  }
  let version = Number(parsed && parsed.bankVersion) || 0
  if (latestBank && version < latestBank.version) {
    // This read lags behind a write this instance already committed.
    r = { status: 200, revision: latestBank.revision, text: latestBank.text }
    trusted = latestBank.trusted
    parsed = JSON.parse(r.text)
    version = latestBank.version
  } else if (!warm) {
    rememberBank(r, version)
  }
  let decrypted
  try {
    decrypted = await decryptSecrets(parsed)
  } catch {
    throw new StorageUnavailable('Bank secrets unreadable')
  }
  const store = normalizeStore(decrypted)
  if (!store) throw new StorageUnavailable('Drive contents invalid')
  storeRevisions.set(store, r.revision)
  storeVersions.set(store, version)
  storeSnapshots.set(store, { text: r.text, verified: trusted })
  wagerOrigins.set(store.state, r.text)
  return store
}

async function saveStore(store) {
  // Keep Neon Rocket leaderboard rounds in sync with settled crashRounds before every write.
  if (store && store.state) { neonSyncRounds(store.state); neonUpdateHits(store.state) }
  if (store && store.secrets) scrubLegacyLocks(store.secrets)
  if (!storeRevisions.has(store)) throw new StorageUnavailable('Bank revision missing')
  const revision = storeRevisions.get(store)
  const snap = storeSnapshots.get(store)
  if (snap && !snap.verified) {
    // A second save from a snapshot this request already wrote: re-read first so we never
    // write on top of a revision that might include someone else's change.
    let now = null
    for (let i = 0; i < 6; i++) {
      if (i) await driveSleep(150 * i)
      now = await driveRead()
      if (now.status !== 200) throw bankConflict('Bank revision unconfirmed')
      if (now.revision === revision) break
      let other = 0
      try { other = Number(JSON.parse(now.text).bankVersion) || 0 } catch {}
      if (other >= (storeVersions.get(store) || 0)) throw bankConflict('Bank changed after save')
      if (i === 1) {
        const head = await driveFlush()
        if (head !== revision) throw bankConflict('Bank changed after save')
      }
    }
    if (!now || now.revision !== revision || now.text !== snap.text) throw bankConflict('Bank changed after save')
    snap.verified = true
  }
  const version = (storeVersions.get(store) || 0) + 1
  const text = JSON.stringify({ state: store.state, secretsEnc: encryptSecrets(store.secrets), bankVersion: version })
  const committed = {}
  const ok = await driveWrite(text, revision, committed)
  if (!ok) {
    const err = new Error('Drive revision conflict')
    err.conflict = true
    throw err
  }
  storeVersions.set(store, version)
  if (committed.revision) {
    storeRevisions.set(store, committed.revision)
    storeSnapshots.set(store, { text, verified: false })
    // The batch's own revision identifies the state we just committed, so the next request on
    // this instance can chain onto it; the conditional write still rejects it if anyone else wrote.
    rememberBank({ revision: committed.revision, text }, version, !!committed.own)
  } else {
    latestBank = null
    storeRevisions.delete(store)
  }
  invalidateGetCache()
  wagerCache = null
  wagerOrigins.set(store.state, text)
}

// ---- Daily StackCash: +1,000 per America/New_York calendar day (was +100 before Dec 30, 2026), starting Dec 27, 2026 ----
// The marker and all credits are saved together with the existing conditional Drive write.
const DAILY_CASH_AMOUNT = 1000
const DAILY_CASH_BASELINE = '2026-12-26'
const DAILY_CASH_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function easternDay(now = Date.now()) {
  const parts = {}
  for (const part of DAILY_CASH_FORMAT.formatToParts(new Date(now))) parts[part.type] = part.value
  return parts.year + '-' + parts.month + '-' + parts.day
}

function calendarDayNumber(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new StorageUnavailable('Daily StackCash date invalid')
  const ms = Date.parse(day + 'T00:00:00Z')
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day) throw new StorageUnavailable('Daily StackCash date invalid')
  return ms / 86400000
}

function dailyCashStatus(state, now = Date.now()) {
  const today = easternDay(now)
  const missing = !Object.prototype.hasOwnProperty.call(state, 'lastDailyCashDate')
  const last = missing ? DAILY_CASH_BASELINE : state.lastDailyCashDate
  const days = Math.max(0, calendarDayNumber(today) - calendarDayNumber(last))
  return { today, last, days, due: missing || days > 0 }
}

async function accrueDailyCash(store, isFresh) {
  if (!dailyCashStatus(store.state).due) return store
  let current = isFresh ? store : await loadStore(true, true)
  for (let attempt = 0; ; attempt++) {
    const status = dailyCashStatus(current.state)
    if (!status.due) return current
    if (!storeRevisions.get(current)) throw new StorageUnavailable('Bank revision missing')
    const state = current.state
    if (status.days > 0) {
      const amount = DAILY_CASH_AMOUNT * status.days
      const recipients = new Set(Object.values(state.accounts))
      for (const board of state.boards) {
        if (board && Array.isArray(board.customPlayers)) {
          for (const custom of board.customPlayers) recipients.add(custom)
        }
      }
      for (const recipient of recipients) {
        if (!recipient || typeof recipient !== 'object' || typeof recipient.cash !== 'number' || !Number.isFinite(recipient.cash)) {
          throw new StorageUnavailable('Daily StackCash account invalid')
        }
        if (recipient.granted != null && (typeof recipient.granted !== 'number' || !Number.isFinite(recipient.granted))) {
          throw new StorageUnavailable('Daily StackCash account invalid')
        }
      }
      const at = new Date(Date.now()).toISOString()
      for (const recipient of recipients) {
        recipient.cash += amount
        recipient.granted = (recipient.granted ?? 0) + amount
        recipient.updatedAt = at
      }
      state.lastDailyCashDate = status.today
    } else {
      state.lastDailyCashDate = status.last
    }
    try {
      await saveStore(current)
      // Read the committed bank back through the existing fresh Drive path.
      return await loadStore(true, true)
    } catch (err) {
      if (err && err.conflict && attempt < 5) {
        await driveSleep(80 + Math.floor(Math.random() * 160))
        current = await loadStore(true, true)
        continue
      }
      throw err
    }
  }
}

function send(res, status, body, keepCache) {
  const ctx = bankRequestContext.getStore()
  if (ctx && ctx.slide && status < 400) {
    const prev = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined
    const list = prev ? [].concat(prev) : []
    if (!list.some((c) => String(c).startsWith(SESSION_COOKIE_NAME + '='))) setSessionCookie(res, ctx.slide)
  }
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  if (!keepCache) res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.end(JSON.stringify(body))
}

async function readJson(req) {
  if (req.bodyTooLarge) throw new Error('too large')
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

function boardOf(state, boardId) {
  return state.boards.find((board) => board.id === boardId) ?? state.boards[0]
}

function marketOf(marketId) {
  return MARKETS.find((market) => market.id === marketId) ?? null
}

function applyOutcome(state, bet, outcome) {
  const account = state.accounts[bet.playerId]
  if (account && bet.status === 'won') account.cash -= Math.round(bet.amount * bet.odds)
  bet.status = outcome
  if (account && outcome === 'won') account.cash += Math.round(bet.amount * bet.odds)
  if (account) {
    account.cash = Math.round(account.cash)
    account.updatedAt = nowIso()
  }
}

// ---- Neon Rocket crash game ----
// Server-authoritative: the crash point is drawn with crypto.randomBytes, stored only in the
// bank file, and never sent to a client until the round is settled. Every payout is derived
// from the server clock (captured when the request arrived, before any Drive latency).
const CRASH_GROWTH = 0.16 // multiplier(t) = e^(0.16 * seconds), floored to 0.01x (client mirrors this)
const CRASH_MIN_STAKE = 10
const CRASH_MAX_STAKE = 5000
const CRASH_MAX_POINT = 50
// Crash curve: 5.5% instant 1.00x busts, 7% 1.01x busts, then a steep power-law tail from 1.02x:
// P(crash >= x) = 0.875 * (1.02 / x)^(4/3) for 1.02 <= x < 50  (~12.6% <=1.01x, ~34% <=1.25x, ~65% <=2x, ~10.6% >=5x)
const CRASH_BUST_100 = 0.055
const CRASH_BUST_101 = 0.07
const CRASH_TAIL = 1 - CRASH_BUST_100 - CRASH_BUST_101
const CRASH_TAIL_POWER = 0.75 // inverse of the 4/3 tail exponent
const CRASH_LAUNCH_DELAY_MS = 2500 // countdown the player sees AFTER the launch save lands
const CRASH_LAUNCH_SAVE_GUESS_MS = 900 // first guess at the Drive write time (learned per warm instance)
const CRASH_LAUNCH_SAVE_MAX_MS = 2500 // cap on the extra launch buffer for slow Drive writes
const CRASH_CLAIM_GRACE_MS = 350 // network-transit allowance for a clicked multiplier past the crash time
const CRASH_REVEAL_MS = 500 // crash point leaves the server only this long after the crash (> claim grace)
const CRASH_BODY_SLACK_MS = 100 // a body that trickles in slower than this is timed at its last byte
const CRASH_AUTO_EARLY_MS = 1500 // client clock skew allowance for a pre-committed auto cash out
const CRASH_WAIT_MAX_MS = 6000 // longest a status long-poll sleeps
const MAX_CRASH_ROUNDS = 40
const ROUND_ID_RE = /^[0-9a-f]{16}$/

function crashMultiplier(startMs, now = Date.now()) {
  const seconds = Math.max(0, (now - startMs) / 1000)
  return Math.floor(Math.exp(CRASH_GROWTH * seconds) * 100 + 1e-9) / 100
}

// Exact inverse of the curve: ms after liftoff at which the multiplier reaches "mult".
function elapsedForMult(mult) {
  return (Math.log(Math.max(1, mult)) / CRASH_GROWTH) * 1000
}

function timeAtMultiplier(startMs, mult) {
  return startMs + elapsedForMult(mult)
}

// Learned Drive write time for launches, so the countdown still has clean headroom when the
// save is slow (startedAt is fixed before the write, the client only sees it after).
let launchSaveMs = CRASH_LAUNCH_SAVE_GUESS_MS

function launchBufferMs() {
  return CRASH_LAUNCH_DELAY_MS + Math.min(CRASH_LAUNCH_SAVE_MAX_MS, Math.max(250, Math.round(launchSaveMs * 1.2)))
}

function noteLaunchSave(ms) {
  if (Number.isFinite(ms) && ms >= 0) launchSaveMs = Math.round(launchSaveMs * 0.6 + Math.min(10000, ms) * 0.4)
}

function crashTimeOf(round) {
  return timeAtMultiplier(roundStart(round), round.crashPoint)
}

function crashRevealAt(round) {
  return crashTimeOf(round) + CRASH_REVEAL_MS
}

// SECURITY: decides a manual cash out from the server clock at request arrival (requestTime).
// - Once the crash could have been revealed (crash + CRASH_REVEAL_MS) it always busts.
// - A clicked multiplier (what the player's screen showed) can only LOWER the payout: it must be
//   <= the server multiplier at arrival, and past the crash time it is honored only within the
//   350ms transit grace, which ends before the reveal, so nobody can see a crash and snipe it.
// - Without a claim, the server multiplier at arrival must still be below the crash point.
function manualCashout(round, requestTime, claim) {
  const start = roundStart(round)
  const crashTime = crashTimeOf(round)
  if (requestTime >= crashTime + CRASH_REVEAL_MS) return { win: false, mult: 0, reason: 'revealed' }
  const serverMult = Math.min(CRASH_MAX_POINT, crashMultiplier(start, requestTime))
  let mult = serverMult
  let claimed = false
  if (typeof claim === 'number' && Number.isFinite(claim) && claim >= 1) {
    const c = cents(claim)
    if (c <= serverMult + 1e-9) {
      if (requestTime >= crashTime && requestTime > timeAtMultiplier(start, c) + CRASH_CLAIM_GRACE_MS) {
        return { win: false, mult: 0, reason: 'grace' }
      }
      mult = c
      claimed = true
    }
    // c > serverMult: a claim from the future is capped at the arrival multiplier.
  }
  if (!claimed && requestTime >= crashTime) return { win: false, mult: 0, reason: 'late' }
  if (!(mult + 1e-9 < round.crashPoint)) return { win: false, mult: 0, reason: 'crash' }
  return { win: true, mult, reason: claimed ? 'claim' : 'server' }
}

// Keeps the function alive for work finished after the response (Vercel request context).
function keepAlive(promise) {
  try {
    const ctx = globalThis[Symbol.for('@vercel/request-context')]?.get?.()
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(promise)
  } catch {}
  return promise
}

function nextCrashPoint() {
  const unit = (crypto.randomBytes(4).readUInt32BE(0) + 1) / 0x100000000
  if (unit > 1 - CRASH_BUST_100) return 1
  if (unit > CRASH_TAIL) return 1.01
  const raw = Math.floor(1.02 * Math.pow(CRASH_TAIL / unit, CRASH_TAIL_POWER) * 100 + 1e-9) / 100
  return Math.min(CRASH_MAX_POINT, Math.max(1.02, raw))
}

function cents(value) {
  return Math.floor(value * 100 + 1e-6) / 100
}

function roundsOf(state) {
  if (!Array.isArray(state.crashRounds)) state.crashRounds = []
  return state.crashRounds
}

function recentCrashes(state) {
  return roundsOf(state).filter((round) => round.settled).slice(-12).map((round) => round.crashPoint)
}

function roundStart(round) {
  return new Date(round.startedAt).getTime()
}

function autoWins(round) {
  return typeof round.autoCashout === 'number' && round.autoCashout < round.crashPoint
}

// Settle a round as a win at "mult" (credits the account) or as a crash (pays nothing).
function settleRound(state, round, win, mult, by = 'cashout') {
  round.settled = true
  round.settledBy = by
  round.endedAt = nowIso()
  if (win) {
    const account = state.accounts[round.playerId]
    const payout = Math.floor(round.stake * mult)
    round.cashedOut = true
    round.crashed = false
    round.multiplier = mult
    round.payout = payout
    if (account) {
      account.cash = Math.round(account.cash + payout)
      account.updatedAt = round.endedAt
    }
  } else {
    round.cashedOut = false
    round.crashed = true
    round.multiplier = 0
    round.payout = 0
  }
}

// Server-side resolution of a round nobody is cashing out right now: an auto cash out that the
// clock already passed pays out; otherwise the round busts once the crash is past the grace window.
function settleIfDue(state, round, now = Date.now()) {
  if (round.settled) return false
  const start = roundStart(round)
  if (autoWins(round) && now >= timeAtMultiplier(start, round.autoCashout)) {
    settleRound(state, round, true, round.autoCashout, 'auto')
    return true
  }
  if (now >= crashRevealAt(round)) {
    settleRound(state, round, false, 0, 'reveal')
    return true
  }
  return false
}

function settleDueRounds(state, playerId, now = Date.now()) {
  let changed = false
  for (const round of roundsOf(state)) {
    if (round.settled || (playerId && round.playerId !== playerId)) continue
    if (settleIfDue(state, round, now)) changed = true
  }
  return changed
}

function activeRound(state, playerId) {
  return roundsOf(state).find((round) => round.playerId === playerId && !round.settled) ?? null
}

function findRound(state, playerId, roundId) {
  if (typeof roundId !== 'string' || !ROUND_ID_RE.test(roundId)) return null
  return roundsOf(state).find((row) => row.roundId === roundId && row.playerId === playerId) ?? null
}

function roundResult(round, account) {
  return {
    roundId: round.roundId,
    flying: false,
    cashedOut: Boolean(round.cashedOut),
    crashed: !round.cashedOut,
    crashPoint: round.crashPoint,
    multiplier: round.cashedOut ? round.multiplier : 0,
    payout: round.payout || 0,
    profit: (round.payout || 0) - round.stake,
    stake: round.stake,
    balance: account ? Math.round(account.cash) : undefined,
    serverNow: Date.now(),
  }
}

function settleMarketOnBoard(state, board, market, winningSide) {
  ensureSettledMarkets(state)
  let paidOutTotal = 0
  let winnersCount = 0
  if (winningSide === VOID_SIDE) {
    // Voided prop (e.g. Ian plays 0 games): every open stake is refunded, nobody wins or loses.
    let refundedTotal = 0
    let refundedCount = 0
    for (const bet of state.bets) {
      if (bet.status !== 'open' || bet.boardId !== board.id || bet.marketId !== market.id) continue
      const account = state.accounts[bet.playerId]
      if (account) account.cash += bet.amount
      bet.status = 'void'
      refundedTotal += bet.amount
      refundedCount += 1
    }
    const record = { winningSide: VOID_SIDE, voided: true, settledAt: nowIso(), paidOutTotal: 0, winnersCount: 0, refundedTotal, refundedCount }
    board.settledMarkets[market.id] = record
    return record
  }
  for (const bet of state.bets) {
    if (bet.status !== 'open' || bet.boardId !== board.id || bet.marketId !== market.id) continue
    const won = bet.side === winningSide
    applyOutcome(state, bet, won ? 'won' : 'lost')
    if (won) {
      paidOutTotal += Math.round(bet.amount * bet.odds)
      winnersCount += 1
    }
  }
  const record = { winningSide, settledAt: nowIso(), paidOutTotal, winnersCount }
  board.settledMarkets[market.id] = record
  return record
}

// ---- Ryan's Roulette (European, single zero) ----
// Server-authoritative: the winning pocket is drawn with crypto.randomInt(0, 37) and every
// payout is computed here. Client-supplied outcomes, colors or payouts are ignored.
const ROULETTE_MAX_BETS = 40
const ROULETTE_MAX_TOTAL = 5000
const ROULETTE_MAX_HISTORY = 60 // bounded recent-spin log in the Drive JSON (~6 KB max)
const ROULETTE_RECENT = 12
const ROULETTE_RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])
// type -> [total return multiplier including the stake, wins?]
const ROULETTE_BETS = {
  straight: [36, (n, v) => n === v],
  red: [2, (n) => ROULETTE_RED.has(n)],
  black: [2, (n) => n !== 0 && !ROULETTE_RED.has(n)],
  even: [2, (n) => n !== 0 && n % 2 === 0],
  odd: [2, (n) => n % 2 === 1],
  low: [2, (n) => n >= 1 && n <= 18],
  high: [2, (n) => n >= 19 && n <= 36],
  dozen1: [3, (n) => n >= 1 && n <= 12],
  dozen2: [3, (n) => n >= 13 && n <= 24],
  dozen3: [3, (n) => n >= 25 && n <= 36],
  col1: [3, (n) => n !== 0 && n % 3 === 1],
  col2: [3, (n) => n !== 0 && n % 3 === 2],
  col3: [3, (n) => n !== 0 && n % 3 === 0],
  split: [18, (n, v) => Array.isArray(v) && (n === v[0] || n === v[1])],
}

// Split = two distinct numbers that share an edge on the European felt:
// zero splits [0,1] [0,2] [0,3]; vertical [n, n+1] within a column (n % 3 !== 0);
// horizontal [n, n+3] between neighbouring columns.
function isValidSplit(a, b) {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return false
  if (a < 0 || b > 36 || a >= b) return false
  if (a === 0) return b >= 1 && b <= 3
  if (b === a + 1) return a % 3 !== 0
  if (b === a + 3) return a <= 33
  return false
}

function rouletteColor(n) {
  if (n === 0) return 'green'
  return ROULETTE_RED.has(n) ? 'red' : 'black'
}

// Returns { bets, total } or { error }.
function parseRouletteBets(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return { error: 'Place at least one bet' }
  if (raw.length > ROULETTE_MAX_BETS) return { error: 'Max ' + ROULETTE_MAX_BETS + ' bets per spin' }
  const bets = []
  let total = 0
  for (const row of raw) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: 'Invalid bet' }
    const type = row.type
    if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(ROULETTE_BETS, type)) return { error: 'Unknown bet type' }
    const amount = row.amount
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1 || amount > ROULETTE_MAX_TOTAL) return { error: 'Bet amounts must be whole Stack Cash of 1 or more' }
    let value = null
    if (type === 'straight') {
      value = row.value
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 36) return { error: 'Straight bets must be a number from 0 to 36' }
    }
    if (type === 'split') {
      const v = row.value
      if (!Array.isArray(v) || v.length !== 2 || !isValidSplit(v[0], v[1])) return { error: 'Split bets must be two neighbouring numbers on the table' }
      value = [v[0], v[1]]
    }
    total += amount
    if (!Number.isSafeInteger(total) || total > ROULETTE_MAX_TOTAL) return { error: 'Max ' + ROULETTE_MAX_TOTAL.toLocaleString('en-US') + ' SC per spin' }
    bets.push({ type, value, amount })
  }
  return { bets, total }
}

function settleRoulette(bets, pocket) {
  let payout = 0
  const results = bets.map((bet) => {
    const [mult, wins] = ROULETTE_BETS[bet.type]
    const win = Boolean(wins(pocket, bet.value))
    const back = win ? bet.amount * mult : 0
    payout += back
    return { type: bet.type, value: bet.value, amount: bet.amount, win, payout: back }
  })
  return { payout, results }
}

function rouletteHistoryOf(state) {
  if (!Array.isArray(state.rouletteSpins)) state.rouletteSpins = []
  return state.rouletteSpins
}

function recentRoulette(state, playerId) {
  return rouletteHistoryOf(state).filter((row) => row.playerId === playerId).slice(-ROULETTE_RECENT).reverse()
    .map((row) => ({ pocket: row.pocket, color: row.color, wager: row.wager, payout: row.payout, net: row.net, at: row.at }))
}

// ---- Roulette leaderboards (real Stack Cash spins only; practice never reaches the server) ----
const ROULETTE_TOP_HITS = 20

function rouletteHistoryRows(state) {
  const rows = []
  for (const key of ['rouletteSpins', 'rouletteHistory']) {
    if (Array.isArray(state[key])) for (const row of state[key]) if (row && typeof row === 'object') rows.push(row)
  }
  return rows
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

// Seed per-player stats from the stored spin history when stats are missing/empty, so spins
// played before stats existed are kept. Once stats exist they are updated per spin and never
// recomputed from the capped history.
function rouletteStatsOf(state) {
  const stats = state.rouletteStats
  if (stats && typeof stats === 'object' && !Array.isArray(stats) && Object.keys(stats).length > 0) return stats
  const seeded = {}
  for (const row of rouletteHistoryRows(state)) {
    if (!rosterById(row.playerId)) continue
    const s = seeded[row.playerId] ?? (seeded[row.playerId] = { spins: 0, wagered: 0, returned: 0, net: 0, biggestWin: 0, lastSpinAt: null })
    s.spins += 1
    s.wagered += num(row.wager)
    s.returned += num(row.payout)
    s.net = s.returned - s.wagered
    if (num(row.payout) > s.biggestWin) s.biggestWin = num(row.payout)
    if (typeof row.at === 'string' && (!s.lastSpinAt || row.at > s.lastSpinAt)) s.lastSpinAt = row.at
  }
  state.rouletteStats = seeded
  return seeded
}

function sortBiggestPayouts(list) {
  return list.sort((a, b) => b.payout - a.payout || b.net - a.net || String(a.at ?? '').localeCompare(String(b.at ?? '')))
}

function biggestPayoutsOf(state) {
  if (Array.isArray(state.rouletteBiggestPayouts)) return state.rouletteBiggestPayouts
  const seeded = []
  for (const row of rouletteHistoryRows(state)) {
    if (!rosterById(row.playerId) || !(num(row.payout) > 0)) continue
    seeded.push({ playerId: row.playerId, payout: num(row.payout), wagered: num(row.wager), net: num(row.payout) - num(row.wager), pocket: row.pocket, color: typeof row.color === 'string' ? row.color : rouletteColor(row.pocket), at: row.at ?? null })
  }
  state.rouletteBiggestPayouts = sortBiggestPayouts(seeded).slice(0, ROULETTE_TOP_HITS)
  return state.rouletteBiggestPayouts
}

// Must run BEFORE the new spin is appended to the history, so seeding never counts it twice.
function recordRouletteStats(state, entry) {
  const stats = rouletteStatsOf(state)
  const hits = biggestPayoutsOf(state)
  const s = stats[entry.playerId] ?? (stats[entry.playerId] = { spins: 0, wagered: 0, returned: 0, net: 0, biggestWin: 0, lastSpinAt: null })
  s.spins += 1
  s.wagered += entry.wager
  s.returned += entry.payout
  s.net = s.returned - s.wagered
  if (entry.payout > num(s.biggestWin)) s.biggestWin = entry.payout
  s.lastSpinAt = entry.at
  if (entry.payout > 0) {
    hits.push({ playerId: entry.playerId, payout: entry.payout, wagered: entry.wager, net: entry.net, pocket: entry.pocket, color: entry.color, at: entry.at })
    state.rouletteBiggestPayouts = sortBiggestPayouts(hits).slice(0, ROULETTE_TOP_HITS)
  }
}

function rouletteLeaderboard(state) {
  const stats = rouletteStatsOf(state)
  return Object.entries(stats)
    .filter(([playerId, s]) => rosterById(playerId) && s && num(s.spins) > 0)
    .map(([playerId, s]) => ({
      playerId,
      spins: num(s.spins),
      wagered: num(s.wagered),
      returned: num(s.returned),
      net: num(s.net),
      biggestWin: num(s.biggestWin),
      lastSpinAt: typeof s.lastSpinAt === 'string' ? s.lastSpinAt : null,
    }))
    .sort((a, b) => b.biggestWin - a.biggestWin || b.net - a.net || b.spins - a.spins || a.playerId.localeCompare(b.playerId))
}

function publicBiggestPayouts(state) {
  return sortBiggestPayouts(biggestPayoutsOf(state).filter((row) => row && rosterById(row.playerId) && num(row.payout) > 0).map((row) => ({
    playerId: row.playerId,
    payout: num(row.payout),
    wagered: num(row.wagered),
    net: num(row.net),
    pocket: row.pocket,
    color: typeof row.color === 'string' ? row.color : rouletteColor(row.pocket),
    at: typeof row.at === 'string' ? row.at : null,
  }))).slice(0, ROULETTE_TOP_HITS)
}

// ---- Neon Rocket leaderboards (real Stack Cash flights only; practice never reaches the server) ----
// Bounded storage:
//  - neonRounds: settled flights still present in crashRounds, keyed by roundId { p, s, pay, m, at }.
//    Re-synced from the round on every save, so a reveal-bust later turned into a win is corrected.
//  - neonArchive: per-player totals for flights already trimmed out of crashRounds (folded in right
//    before they are trimmed), so totals never shrink.
//  - neonBiggestPayouts: top 20 single-flight payouts, kept even after crashRounds rolls over.
// All three are seeded from crashRounds already stored in Drive.
const NEON_TOP_HITS = 20

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v) }

function neonArchiveOf(state) {
  if (!isObj(state.neonArchive)) state.neonArchive = {}
  return state.neonArchive
}

function neonSyncRounds(state) {
  if (!isObj(state.neonRounds)) state.neonRounds = {}
  const live = state.neonRounds
  for (const round of roundsOf(state)) {
    if (!round || !round.settled || !rosterById(round.playerId)) continue
    live[String(round.roundId)] = {
      p: round.playerId,
      s: num(round.stake),
      pay: round.cashedOut ? num(round.payout) : 0,
      m: round.cashedOut ? num(round.multiplier) : 0,
      at: round.endedAt ?? round.startedAt ?? null,
    }
  }
  return live
}

// Called right before crashRounds are trimmed: fold the flights about to be dropped into the archive.
function neonArchiveTrimmed(state, keep) {
  const live = neonSyncRounds(state)
  const keepIds = new Set(keep.map((round) => String(round.roundId)))
  const archive = neonArchiveOf(state)
  neonUpdateHits(state) // snapshot top hits while the rounds about to be trimmed are still tracked
  for (const [id, row] of Object.entries(live)) {
    if (keepIds.has(id)) continue
    if (row && rosterById(row.p)) {
      const a = archive[row.p] ?? (archive[row.p] = { flights: 0, wagered: 0, returned: 0, biggestWin: 0, bestMultiplier: 0, lastFlightAt: null })
      a.flights += 1
      a.wagered += num(row.s)
      a.returned += num(row.pay)
      if (num(row.pay) > num(a.biggestWin)) a.biggestWin = num(row.pay)
      if (num(row.m) > num(a.bestMultiplier)) a.bestMultiplier = num(row.m)
      if (typeof row.at === 'string' && (!a.lastFlightAt || row.at > a.lastFlightAt)) a.lastFlightAt = row.at
    }
    delete live[id]
  }
  neonUpdateHits(state)
}

function sortNeonHits(list) {
  return list.sort((a, b) => b.payout - a.payout || b.multiplier - a.multiplier || String(a.at ?? '').localeCompare(String(b.at ?? '')))
}

function neonUpdateHits(state) {
  const live = isObj(state.neonRounds) ? state.neonRounds : {}
  const hits = []
  // Archived hits (their round is gone) stay as stored.
  if (Array.isArray(state.neonBiggestPayouts)) {
    for (const hit of state.neonBiggestPayouts) {
      if (!hit || !rosterById(hit.playerId) || !(num(hit.payout) > 0)) continue
      if (hit.roundId && live[hit.roundId]) continue
      hits.push(hit)
    }
  }
  for (const [id, row] of Object.entries(live)) {
    if (!row || !rosterById(row.p) || !(num(row.pay) > 0)) continue
    hits.push({ roundId: id, playerId: row.p, payout: num(row.pay), wagered: num(row.s), net: num(row.pay) - num(row.s), multiplier: num(row.m), at: typeof row.at === 'string' ? row.at : null })
  }
  state.neonBiggestPayouts = sortNeonHits(hits).slice(0, NEON_TOP_HITS)
  return state.neonBiggestPayouts
}

function neonLeaderboard(state) {
  const live = neonSyncRounds(state)
  const byPlayer = {}
  const get = (pid) => byPlayer[pid] ?? (byPlayer[pid] = { playerId: pid, flights: 0, wagered: 0, returned: 0, net: 0, biggestWin: 0, bestMultiplier: 0, lastFlightAt: null })
  for (const [pid, a] of Object.entries(neonArchiveOf(state))) {
    if (!rosterById(pid) || !a) continue
    const s = get(pid)
    s.flights += num(a.flights)
    s.wagered += num(a.wagered)
    s.returned += num(a.returned)
    s.biggestWin = Math.max(s.biggestWin, num(a.biggestWin))
    s.bestMultiplier = Math.max(s.bestMultiplier, num(a.bestMultiplier))
    if (typeof a.lastFlightAt === 'string' && (!s.lastFlightAt || a.lastFlightAt > s.lastFlightAt)) s.lastFlightAt = a.lastFlightAt
  }
  for (const row of Object.values(live)) {
    if (!row || !rosterById(row.p)) continue
    const s = get(row.p)
    s.flights += 1
    s.wagered += num(row.s)
    s.returned += num(row.pay)
    if (num(row.pay) > s.biggestWin) s.biggestWin = num(row.pay)
    if (num(row.m) > s.bestMultiplier) s.bestMultiplier = num(row.m)
    if (typeof row.at === 'string' && (!s.lastFlightAt || row.at > s.lastFlightAt)) s.lastFlightAt = row.at
  }
  return Object.values(byPlayer)
    .filter((s) => s.flights > 0)
    .map((s) => ({ ...s, net: s.returned - s.wagered }))
    .sort((a, b) => b.biggestWin - a.biggestWin || b.net - a.net || b.flights - a.flights || a.playerId.localeCompare(b.playerId))
}

function neonBiggestPayouts(state) {
  neonSyncRounds(state)
  return neonUpdateHits(state).map((row) => ({ playerId: row.playerId, payout: num(row.payout), wagered: num(row.wagered), net: num(row.net), multiplier: num(row.multiplier), at: typeof row.at === 'string' ? row.at : null }))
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
  const given = headerValue(req, 'x-stackmarket-secret')
  return secretMatches(given, process.env.STACKMARKET_ADMIN_SECRET)
}

const MAX_STAKE = 100000000
const MAX_BODY_BYTES = 32 * 1024
// Automatic PIN timeouts always expire on their own and never exceed one hour.
const PIN_MAX_LOCK_MS = 60 * 60 * 1000
const PIN_PAIR_STEPS = [[5, 5], [8, 15], [11, 30], [14, 60]]
const PIN_FAIL_MEMORY_MS = 24 * 60 * 60 * 1000
const PIN_ACCOUNT_SPRAY = 20
const PIN_ACCOUNT_PAUSE_MS = 5 * 60 * 1000
const IP_WINDOW_MS = 15 * 60 * 1000
const IP_MAX_FAILURES = 10
const IP_LOCK_MS = 30 * 60 * 1000
const IP_DAY_MS = 24 * 60 * 60 * 1000
const IP_DAY_FAILURES = 30
const CLAIM_TTL_MS = 7 * 24 * 60 * 60 * 1000


// ---- Stack Fishing sell_fish helpers (must stay synced with api_src/fishing-leaderboard.js) ----
const FISH_SPECIES = [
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
const FISH_TIER_WEIGHTS = [46, 27, 16, 7.5, 2.8, 0.7]
const FISH_CAST_MAX_AGE_MS = 20 * 60 * 1000
const FISH_CAST_MIN_ELAPSED_MS = 1500
const FISH_SELL_RATE_PER_LB = 5
const FISH_MAX_WEIGHT_LBS = fishingGear.MAX_WEIGHT
const FISH_SELL_COOLDOWN_MS = 2500
const FISH_SALES_MAX_HISTORY = 100
const FISH_DRIVE_READ_URL = 'https://api.vercel.com/v1/drives/the-stack-flappy/fs/read' + DRIVE_QUERY + '&path=' + encodeURIComponent('/stack-fishing.json')

function fishRng(seed) {
  let a = seed >>> 0
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function rollFishCatch(seed) {
  const rand = fishRng(seed)
  const total = FISH_TIER_WEIGHTS.reduce((a, b) => a + b, 0)
  let pick = rand() * total
  let tier = 0
  for (let i = 0; i < FISH_TIER_WEIGHTS.length; i++) {
    pick -= FISH_TIER_WEIGHTS[i]
    if (pick < 0) { tier = i; break }
    tier = i
  }
  const pool = FISH_SPECIES.filter((s) => s.tier === tier)
  const species = pool[Math.floor(rand() * pool.length) % pool.length]
  const weight = Math.round((species.wMin + rand() * (species.wMax - species.wMin)) * 10) / 10
  return { species, weight }
}

function fishCastSig(key, payload) {
  return b64url(crypto.createHmac('sha256', 'stack-fishing-cast-v1:' + key).update(payload).digest())
}

function readFishCastToken(token) {
  if (typeof token !== 'string' || token.length > 768) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  let ok = false
  for (const key of signingKeyMaterials()) {
    if (safeEqual(fishCastSig(key, parts[0]), parts[1])) ok = true
  }
  if (!ok) return null
  try {
    const raw = Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
    const p = JSON.parse(raw)
    if (!p || typeof p.player !== 'string' || !Number.isFinite(p.startedAt) || typeof p.nonce !== 'string' || !p.nonce) return null
    if (!Number.isInteger(p.seed) || p.seed < 0 || p.seed > 0xffffffff) return null
    if (p.gear !== undefined && !fishingGear.decode(p.gear)) return null
    if (p.sunken !== undefined && !fishingCases.isCase(p.sunken)) return null
    return p
  } catch {
    return null
  }
}

// ---- Stack Pro Shop. Purchases are spend, not wagers, so they never touch Total Wagered. ----
const PROSHOP_ACTIONS = new Set(['proshop_status', 'proshop_buy', 'proshop_equip', 'proshop_cast'])
const PROSHOP_QUIET = new Set(['proshop_status', 'proshop_equip', 'proshop_cast'])
const proshopCasts = new Map()
function proshopCastLimited(playerId) {
  const now = Date.now()
  let row = proshopCasts.get(playerId)
  if (!row || now - row.start >= 60000) { row = { start: now, count: 0 }; proshopCasts.set(playerId, row) }
  row.count += 1
  return row.count > 60
}
function proshopCastBody(cast) {
  const payload = b64url(JSON.stringify(cast))
  const castToken = payload + '.' + fishCastSig(signingKeyMaterials()[0], payload)
  const gear = cast.gear ? fishingGear.decode(cast.gear) : null
  if (!gear) return { seed: cast.seed, castToken, boosted: null }
  const { species, weight } = fishingGear.rollBoosted(cast.seed, FISH_SPECIES, FISH_TIER_WEIGHTS, gear)
  const rod = gear.rod ? rodRanks.perksFor(gear.rod) : null
  return { seed: cast.seed, castToken, boosted: { fishId: species.id, weight, lure: gear.lure, line: gear.line, rod: gear.rod || 0, reelLoss: rod ? rod.reelLoss : 1, noSnapRare: rod ? rod.noSnapRare : false } }
}

function pruneSoldFishCasts(list, now) {
  return (Array.isArray(list) ? list : [])
    .filter((row) => row && typeof row.id === 'string' && Number.isFinite(row.at) && now - row.at < FISH_CAST_MAX_AGE_MS)
    .slice(-500)
}

// ---- Sunken Cases. Free opens, so they never touch Total Wagered. ----
// state.sunkenCases holds every opened drop for as long as its cast token is valid.
function pruneSunkenCases(list, now) {
  return (Array.isArray(list) ? list : [])
    .filter((row) => row && typeof row.id === 'string' && Number.isFinite(row.at) && now - row.at <= FISH_CAST_MAX_AGE_MS)
}
// Fails closed: a drop can't be opened unless the fishing file confirms it wasn't released.
async function readSunkenStatus(nonce) {
  const r = await otherReadFresh('https://api.vercel.com/v1/drives/the-stack-flappy/fs', '/stack-fishing.json')
  if (r.status === 404) return { released: false, calhoun: false }
  let parsed
  try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Fishing file unreadable') }
  const released = Array.isArray(parsed && parsed.releasedCases) && parsed.releasedCases.some((row) => row && row.id === nonce)
  const calhoun = Boolean(parsed && parsed.calhoun && parsed.calhoun.nonce === nonce)
  return { released, calhoun }
}

// One-time special catch: read its record from the fishing file (written by fishing-leaderboard).
const CALHOUN_SELL_VALUE = 6900
async function readCalhounRecord() {
  try {
    const res = await fetch(FISH_DRIVE_READ_URL, { headers: await driveAuth(), cache: 'no-store', signal: AbortSignal.timeout(3000) })
    if (!res.ok) return null
    const parsed = JSON.parse(await res.text())
    const c = parsed && parsed.calhoun
    return c && typeof c === 'object' && typeof c.playerId === 'string' ? c : null
  } catch {
    return null
  }
}

async function isFishCastPostedOnBoard(nonce) {
  try {
    const res = await fetch(FISH_DRIVE_READ_URL, { headers: await driveAuth(), cache: 'no-store', signal: AbortSignal.timeout(3000) })
    if (!res.ok) return false
    const parsed = JSON.parse(await res.text())
    return Array.isArray(parsed && parsed.usedCasts) && parsed.usedCasts.some((row) => row && row.id === nonce)
  } catch {
    return false
  }
}

// Only these actions are available to players (PIN or session token).
const PLAYER_ACTIONS = new Set(['blackjack_open', 'blackjack_resume', 'blackjack_buyin', 'blackjack_topup', 'blackjack_cashout', 'blackjack_status', 'blackjack_deal', 'blackjack_hit', 'blackjack_stand', 'blackjack_double', 'blackjack_split', 'blackjack_insure', 'blackjack_decline_insurance', 'place_bet', 'crash_wager', 'crash_cashout', 'crash_status', 'roulette_spin', 'sell_fish', 'fish_case_open', 'proshop_status', 'proshop_buy', 'proshop_equip', 'proshop_cast', 'claim', 'unlock', 'lock', 'sign_out', 'sign_out_everywhere', 'case_open', 'case_sell', 'case_keep', 'showcase_add', 'showcase_remove', 'showcase_move', 'list_skin', 'cancel_skin_listing', 'buy_skin_listing', 'propose_skin_trade', 'accept_skin_trade', 'decline_skin_trade', 'cancel_skin_trade', 'trade_up', 'battle_create', 'battle_cancel', 'battle_join', 'save_loadout'])

function validStake(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_STAKE
}

// Converts any leftover hard or over-long automatic locks into the temporary scheme.
function scrubLegacyLocks(secrets) {
  let changed = false
  const now = Date.now()
  for (const player of BANK_ROSTER) {
    const s = secrets[player.id]
    if (!s) continue
    if (s.hardLocked !== undefined) { delete s.hardLocked; s.failedAttempts = 0; s.lockedUntil = null; changed = true }
    if (s.lockedUntil && !s.lockV2) { s.lockedUntil = null; s.failedAttempts = 0; changed = true }
  }
  const rows = secrets.__ipFailures
  if (rows && typeof rows === 'object') for (const row of Object.values(rows)) if (row && row.lockedUntil > now + PIN_MAX_LOCK_MS) { row.lockedUntil = now + PIN_MAX_LOCK_MS; changed = true }
  return changed
}
function hasLegacyLocks(secrets) {
  const now = Date.now()
  for (const player of BANK_ROSTER) {
    const s = secrets[player.id]
    if (s && (s.hardLocked !== undefined || (s.lockedUntil && !s.lockV2))) return true
  }
  const rows = secrets.__ipFailures
  return !!rows && typeof rows === 'object' && Object.values(rows).some((row) => row && row.lockedUntil > now + PIN_MAX_LOCK_MS)
}

function pairMinutes(n) {
  if (n > 14) return (n - 14) % 3 === 0 ? 60 : 0
  const step = PIN_PAIR_STEPS.find(([k]) => k === n)
  return step ? step[1] : 0
}

function pinLockedFor(secret, req, trusted = false) {
  const now = Date.now()
  const key = ipKey(req)
  const pair = secret.pairFails && secret.pairFails[key]
  if (pair && pair.until > now) return pair.until - now
  const until = secret.lockV2 && secret.lockedUntil ? new Date(secret.lockedUntil).getTime() : 0
  const known = trusted || (Array.isArray(secret.knownIps) && secret.knownIps.includes(key))
  if (until > now && !known) return until - now
  return 0
}
// Kept on the bank record (not in the public view) so Kermie can spot repeated pause chaining.
function notePinPause(state, playerId) {
  if (!isObj(state.pinPauseLog)) state.pinPauseLog = {}
  const at = nowIso()
  const row = state.pinPauseLog[playerId] || { count: 0, firstAt: at, recent: [] }
  row.count = (Number(row.count) || 0) + 1
  row.lastAt = at
  row.recent = [at, ...(Array.isArray(row.recent) ? row.recent : [])].slice(0, 20)
  state.pinPauseLog[playerId] = row
}
function pauseBypass(secrets, playerId, req) {
  const secret = secrets[playerId]
  if (knownBrowser(req, playerId, secret)) return true
  return verifySession(secrets, playerId, cookieValue(req, SESSION_COOKIE_NAME))
}

// Failures keep counting across timeouts for 24h; a correct PIN from that connection clears them.
function registerPinFailure(secret, req) {
  const now = Date.now()
  const key = ipKey(req)
  if (!secret.pairFails || typeof secret.pairFails !== 'object') secret.pairFails = {}
  const pairs = secret.pairFails
  for (const [k, v] of Object.entries(pairs)) if (!v || (now - v.at >= PIN_FAIL_MEMORY_MS && !(v.until > now))) delete pairs[k]
  const pair = pairs[key] || (pairs[key] = { n: 0, at: now, until: 0 })
  pair.n++
  pair.at = now
  const mins = pairMinutes(pair.n)
  if (mins) pair.until = now + Math.min(PIN_MAX_LOCK_MS, mins * 60 * 1000)
  const keys = Object.keys(pairs)
  if (keys.length > 50) {
    keys.filter((k) => k !== key).sort((a, b) => (pairs[a].until > now) - (pairs[b].until > now) || pairs[a].n - pairs[b].n || pairs[a].at - pairs[b].at)
      .slice(0, keys.length - 50).forEach((k) => delete pairs[k])
  }
  // Guessing spread over many connections gets only a short account-wide pause; known connections skip it.
  if (!secret.lockV2 || !secret.lastFailAt || now - secret.lastFailAt >= PIN_FAIL_MEMORY_MS) { secret.failedAttempts = 0; secret.lockedUntil = null }
  secret.lockV2 = true
  secret.lastFailAt = now
  secret.failedAttempts = Number(secret.failedAttempts ?? 0) + 1
  if (secret.failedAttempts >= PIN_ACCOUNT_SPRAY && (secret.failedAttempts - PIN_ACCOUNT_SPRAY) % 10 === 0) {
    secret.lockedUntil = new Date(now + PIN_ACCOUNT_PAUSE_MS).toISOString()
    return true
  }
  return false
}

function clearPinFailures(secret, req) {
  const key = ipKey(req)
  if (secret.pairFails) delete secret.pairFails[key]
  secret.knownIps = [key, ...(Array.isArray(secret.knownIps) ? secret.knownIps.filter((k) => k !== key) : [])].slice(0, 5)
  secret.failedAttempts = 0
  secret.lockedUntil = null
  delete secret.lastFailAt
  delete secret.hardLocked
}

function lockError(ms) {
  const mins = Math.max(1, Math.ceil(ms / 60000))
  return 'Too many PIN attempts. Try again in ' + mins + (mins === 1 ? ' minute.' : ' minutes.')
}

// One bucket per IPv4 address or IPv6 /64.
function ipBucket(ip) {
  if (!ip.includes(':')) return ip
  const v4 = ip.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (v4 && /^(?:::ffff:|0:0:0:0:0:ffff:)/i.test(ip)) return v4[1]
  const [head, tail] = ip.toLowerCase().split('::')
  const a = head ? head.split(':') : []
  const b = tail === undefined ? [] : (tail ? tail.split(':') : [])
  const groups = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return groups.slice(0, 4).map((g) => (parseInt(g || '0', 16) || 0).toString(16)).join(':') + '::/64'
}
function ipKey(req) {
  return crypto.createHmac('sha256', 'stackmarket-ip-v1:' + signingKeyMaterials()[0]).update(ipBucket(clientIp(req))).digest('hex').slice(0, 24)
}
function ipRow(secrets, req) {
  const rows = secrets.__ipFailures
  const row = rows && typeof rows === 'object' ? rows[ipKey(req)] : null
  if (!row || typeof row !== 'object') return null
  const now = Date.now()
  if (now - row.dayAt >= IP_DAY_MS && !(row.lockedUntil > now)) return null
  return row
}
function ipLocked(secrets, req) {
  const row = ipRow(secrets, req)
  return !!(row && row.lockedUntil > Date.now())
}
function registerIpFailure(secrets, req) {
  const now = Date.now()
  if (!secrets.__ipFailures || typeof secrets.__ipFailures !== 'object') secrets.__ipFailures = {}
  const rows = secrets.__ipFailures
  for (const [k, v] of Object.entries(rows)) if (!v || (now - v.dayAt >= IP_DAY_MS && !(v.lockedUntil > now))) delete rows[k]
  const key = ipKey(req)
  const row = rows[key] || (rows[key] = { at: now, n: 0, dayAt: now, day: 0, lockedUntil: 0 })
  if (now - row.at >= IP_WINDOW_MS) { row.at = now; row.n = 0 }
  if (now - row.dayAt >= IP_DAY_MS) { row.dayAt = now; row.day = 0 }
  row.n++
  row.day++
  if (row.n >= IP_MAX_FAILURES) { row.lockedUntil = now + IP_LOCK_MS; row.at = now; row.n = 0 }
  if (row.day >= IP_DAY_FAILURES) row.lockedUntil = now + PIN_MAX_LOCK_MS
  row.lockedUntil = Math.min(row.lockedUntil, now + PIN_MAX_LOCK_MS)
  const keys = Object.keys(rows)
  if (keys.length > 500) {
    const locked = (k) => (rows[k].lockedUntil > now ? 1 : 0)
    const order = keys.filter((k) => k !== key).sort((a, b) => locked(a) - locked(b) ||
      (locked(a) ? rows[a].lockedUntil - rows[b].lockedUntil : (rows[a].day || 0) - (rows[b].day || 0) || rows[a].dayAt - rows[b].dayAt))
    for (const k of order.slice(0, keys.length - 500)) delete rows[k]
  }
}

// Returns null when the PIN is right; otherwise an { status, error } after persisting any failure.
async function checkPin(req, store, playerId, pin) {
  const secrets = store.secrets
  const secret = secrets[playerId]
  if (ipLocked(secrets, req)) return { status: 429, error: 'Too many PIN attempts from this connection. Try again later.' }
  if (!secret) return { status: 409, error: 'Bank is unclaimed' }
  scrubLegacyLocks(secrets)
  if (secret.adminLocked) return { status: 423, error: 'This bank was locked by Kermie. Ask Kermie to unlock it.' }
  const trusted = pauseBypass(secrets, playerId, req)
  const wait = pinLockedFor(secret, req, trusted)
  if (wait) return { status: 429, error: lockError(wait) }
  if (!safeEqual(secret.pinHash, hashPin(pin, secret.pinSalt))) {
    if (registerPinFailure(secret, req)) notePinPause(store.state, playerId)
    registerIpFailure(secrets, req)
    await saveStore(store)
    const after = pinLockedFor(secret, req, trusted)
    if (after) return { status: 429, error: lockError(after) }
    if (ipLocked(secrets, req)) return { status: 429, error: 'Too many PIN attempts from this connection. Try again later.' }
    return { status: 401, error: 'Wrong PIN' }
  }
  return null
}

// Cheap in-memory gate so a flood of PIN attempts is turned away before storage.
const pinGate = new Map()
function pinGateLimited(req) {
  const now = Date.now()
  if (pinGate.size > 5000) for (const [k, v] of pinGate) if (now - v.at >= 60000) pinGate.delete(k)
  const ip = ipBucket(clientIp(req))
  let row = pinGate.get(ip)
  if (!row || now - row.at >= 60000) { row = { at: now, n: 0 }; pinGate.set(ip, row) }
  return ++row.n > 20
}

const CLAIM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function normalizeClaim(code) {
  return typeof code === 'string' ? code.toUpperCase().replace(/[\s-]/g, '') : ''
}
function validClaimShape(code) { return /^[A-Z2-9]{10}$/.test(normalizeClaim(code)) }
function claimHash(playerId, salt, code) {
  return crypto.createHmac('sha256', 'stackmarket-claim-v1:' + signingKeyMaterials()[0]).update(playerId + ':' + salt + ':' + normalizeClaim(code)).digest('hex')
}
function issueClaimCode(secrets, playerId) {
  if (!secrets.__claims || typeof secrets.__claims !== 'object') secrets.__claims = {}
  let code = ''
  for (let i = 0; i < 10; i++) code += CLAIM_ALPHABET[crypto.randomInt(CLAIM_ALPHABET.length)]
  const salt = crypto.randomBytes(12).toString('hex')
  const expiresAt = Date.now() + CLAIM_TTL_MS
  secrets.__claims[playerId] = { salt, hash: claimHash(playerId, salt, code), issuedAt: nowIso(), expiresAt, failures: 0 }
  return { claimCode: code.slice(0, 5) + '-' + code.slice(5), expiresAt: new Date(expiresAt).toISOString() }
}
function claimRecord(secrets, playerId) {
  const c = secrets.__claims && secrets.__claims[playerId]
  return c && c.expiresAt > Date.now() ? c : null
}


// ---- Cases and profile Showcases ----
// Inventory, balances and showcases commit together through the existing conditional bank write.
const CASE_CATALOG = require('../src/data/casesCatalog.json')
const CASE_ACTIONS = new Set(['fish_case_open', 'case_open', 'case_sell', 'case_keep', 'showcase_add', 'showcase_remove', 'showcase_move', 'list_skin', 'cancel_skin_listing', 'buy_skin_listing', 'propose_skin_trade', 'accept_skin_trade', 'decline_skin_trade', 'cancel_skin_trade', 'trade_up', 'battle_create', 'battle_cancel', 'battle_join', 'save_loadout'])


function marketListings(state) {
  return Array.isArray(state.skinMarket) ? state.skinMarket : []
}
function listedItemIds(state) {
  return new Set(marketListings(state).map((row) => row.itemId))
}

function resolveSkin(skinId) {
  const resolved = (CASE_CATALOG.legacyIds && CASE_CATALOG.legacyIds[skinId]) || skinId
  return CASE_CATALOG.skins.find((s) => s.id === resolved) || null
}
function isGoldKnifeSkin(s) {
  return s && s.weaponType === 'Melee' && s.rarity === 'exclusive'
}
const LOADOUT_SLOTS = new Set([
  'classic', 'shorty', 'frenzy', 'ghost', 'bandit', 'sheriff',
  'stinger', 'spectre', 'bucky', 'judge',
  'bulldog', 'guardian', 'warden', 'phantom', 'vandal', 'melee',
  'marshal', 'outlaw', 'operator', 'ares', 'odin',
])
function loadoutSlotForSkin(skin) {
  if (!skin) return null
  if (skin.rarity === 'mythic') return 'melee'
  const key = String(skin.weapon || '').trim().toLowerCase()
  return LOADOUT_SLOTS.has(key) ? key : null
}
function sanitizeLoadout(raw, inventory) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(inventory)) return out
  const byId = new Map(inventory.map((item) => [item.id, item]))
  for (const [slot, itemId] of Object.entries(raw)) {
    if (!LOADOUT_SLOTS.has(slot) || typeof itemId !== 'string' || !itemId) continue
    const item = byId.get(itemId)
    if (!item) continue
    const skin = resolveSkin(item.skinId)
    if (!skin || loadoutSlotForSkin(skin) !== slot) continue
    out[slot] = item.id
  }
  return out
}
function dropLoadoutItem(c, itemId) {
  if (!c || !c.loadout || typeof c.loadout !== 'object') return
  for (const [slot, id] of Object.entries(c.loadout)) {
    if (id === itemId) delete c.loadout[slot]
  }
}
function rollStackTrak() {
  return crypto.randomInt(0, 10) === 0
}
function rollCaseSkin(box) {
  const odds = box.odds || Object.fromEntries(Object.entries(CASE_CATALOG.rarities).map(([k, v]) => [k, v.weight]))
  const entries = Object.entries(odds)
    .map(([k, w]) => [k, Math.round(Number(w) * 100)])
    .filter(([, w]) => w > 0)
  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0)
  let roll = crypto.randomInt(0, totalWeight)
  let rarity = entries[0][0]
  for (const [key, weight] of entries) {
    if (roll < weight) { rarity = key; break }
    roll -= weight
  }
  const inCase = (s) => Array.isArray(box.skins) && box.skins.length ? box.skins.includes(s.id) : s.caseId === box.id
  let pool
  if (box.pools && Array.isArray(box.pools[rarity]) && box.pools[rarity].length) {
    const ids = new Set(box.pools[rarity])
    pool = CASE_CATALOG.skins.filter((s) => ids.has(s.id))
  } else if (rarity === 'knife') pool = CASE_CATALOG.skins.filter((s) => inCase(s) && isGoldKnifeSkin(s))
  else if (rarity === 'mythic') pool = CASE_CATALOG.skins.filter((s) => s.id === 'joe-milton')
  else pool = CASE_CATALOG.skins.filter((s) => inCase(s) && s.rarity === rarity && !isGoldKnifeSkin(s))
  if (!pool.length) pool = CASE_CATALOG.skins.filter((s) => inCase(s) && s.id !== 'joe-milton' && s.rarity !== 'standard')
  if (!pool.length) pool = CASE_CATALOG.skins.filter((s) => inCase(s) && s.rarity !== 'standard')
  const skin = pool[crypto.randomInt(0, pool.length)]
  const variants = Array.isArray(skin.variants) && skin.variants.length ? skin.variants : null
  const variant = variants ? variants[crypto.randomInt(0, variants.length)] : null
  return {
    skinId: skin.id,
    variantId: variant ? variant.id : undefined,
    itemId: crypto.randomBytes(8).toString('hex'),
    stackTrak: rollStackTrak(),
  }
}
function makeItem(roll, caseId) {
  return {
    id: roll.itemId,
    skinId: roll.skinId,
    ...(roll.variantId ? { variantId: roll.variantId } : {}),
    caseId,
    at: nowIso(),
    pending: true,
    ...(roll.stackTrak ? { stackTrak: true } : {}),
  }
}
function itemWorth(item) {
  const skin = resolveSkin(item.skinId)
  const base = skin ? skin.value : 0
  return item.stackTrak ? base * 2 : base
}
function noteBigPull(state, playerId, item, source) {
  const skin = resolveSkin(item.skinId)
  if (!skin) return
  const big = item.stackTrak || skin.rarity === 'premium' || skin.rarity === 'ultra' || skin.rarity === 'exclusive' || skin.rarity === 'mythic' || isGoldKnifeSkin(skin)
  if (!big) return
  if (!Array.isArray(state.bigPulls)) state.bigPulls = []
  state.bigPulls.unshift({
    id: crypto.randomBytes(6).toString('hex'),
    playerId,
    skinId: skin.id,
    ...(item.variantId ? { variantId: item.variantId } : {}),
    rarity: skin.rarity,
    stackTrak: Boolean(item.stackTrak),
    source,
    at: nowIso(),
  })
  state.bigPulls = state.bigPulls.slice(0, 25)
}
function publicExtras(state) {
  return {
    ...publicMarket(state),
    bigPulls: Array.isArray(state.bigPulls) ? state.bigPulls.slice(0, 25) : [],
    caseBattles: Array.isArray(state.caseBattles) ? state.caseBattles : [],
  }
}

function publicMarket(state) {
  return {
    skinMarket: marketListings(state),
    recentSkinSales: Array.isArray(state.recentSkinSales) ? state.recentSkinSales.slice(0, 20) : [],
    skinTrades: Array.isArray(state.skinTrades) ? state.skinTrades : [],
  }
}
function cloneCases(state, playerId) {
  const existing = state.cases && state.cases[playerId]
  const c = existing ? JSON.parse(JSON.stringify(existing)) : { inventory: [], showcase: [], opened: 0, requests: [], loadout: {} }
  if (!Array.isArray(c.inventory)) c.inventory = []
  if (!Array.isArray(c.showcase)) c.showcase = []
  if (!c.loadout || typeof c.loadout !== 'object' || Array.isArray(c.loadout)) c.loadout = {}
  return c
}
function dropShowcaseItem(c, itemId) {
  c.showcase = c.showcase.filter((e) => !(e.type === 'skin' && e.itemId === itemId))
  dropLoadoutItem(c, itemId)
}
function cashOf(state, playerId) {
  const account = state.accounts[playerId]
  if (!account || typeof account.cash !== 'number' || !Number.isFinite(account.cash)) return null
  return account.cash
}

function publicCases(state) {
  const out = {}
  for (const p of BANK_ROSTER) {
    const c = state.cases && state.cases[p.id]
    const inv = c && Array.isArray(c.inventory) ? c.inventory : []
    out[p.id] = {
      inventory: inv,
      showcase: c && Array.isArray(c.showcase) ? c.showcase : [],
      opened: c && Number.isInteger(c.opened) ? c.opened : 0,
      loadout: sanitizeLoadout(c && c.loadout, inv),
    }
  }
  return out
}

function showcaseKey(entry) {
  return entry.type === 'skin' ? 'skin:' + entry.itemId : 'game:' + entry.gameId
}

async function handleCases(req, res, store, action, body, playerId, account) {
  const state = store.state
  const fail = (status, error) => send(res, status, { ok: false, error })
  if (state.cases !== undefined && (!state.cases || typeof state.cases !== 'object' || Array.isArray(state.cases))) {
    throw new StorageUnavailable('Cases data unreadable')
  }
  const existing = state.cases && state.cases[playerId]
  if (existing !== undefined && (!existing || !Array.isArray(existing.inventory) || !Array.isArray(existing.showcase))) {
    throw new StorageUnavailable('Cases data unreadable')
  }
  const c = existing ? JSON.parse(JSON.stringify(existing)) : { inventory: [], showcase: [], opened: 0, requests: [], loadout: {} }
  if (!Array.isArray(c.requests)) c.requests = []
  if (!c.loadout || typeof c.loadout !== 'object' || Array.isArray(c.loadout)) c.loadout = {}
  let result = {}
  let cashChange = 0


  if (action === 'list_skin' || action === 'cancel_skin_listing' || action === 'buy_skin_listing' || action === 'propose_skin_trade' || action === 'accept_skin_trade' || action === 'decline_skin_trade' || action === 'cancel_skin_trade') {
    if (!Array.isArray(state.skinMarket)) state.skinMarket = []
    if (!Array.isArray(state.recentSkinSales)) state.recentSkinSales = []
    if (!Array.isArray(state.skinTrades)) state.skinTrades = []
    if (!state.cases) state.cases = {}

    if (action === 'list_skin') {
      const price = body.price
      if (typeof price !== 'number' || !Number.isInteger(price) || price < 1 || price > 1000000) return fail(400, 'Enter a whole StackCash price from 1 to 1,000,000')
      const item = c.inventory.find((x) => x.id === body.itemId)
      if (!item) return fail(404, 'This skin is not in your inventory')
      if (state.skinMarket.some((row) => row.itemId === item.id)) return fail(409, 'This skin is already listed')
      const listing = {
        id: crypto.randomBytes(8).toString('hex'),
        sellerId: playerId,
        itemId: item.id,
        skinId: item.skinId,
        ...(item.variantId ? { variantId: item.variantId } : {}),
        caseId: item.caseId,
        price,
        at: nowIso(),
      }
      state.skinMarket.unshift(listing)
      dropShowcaseItem(c, item.id)
      item.pending = false
      state.cases[playerId] = c
      await saveStore(store)
      return send(res, 200, { ok: true, listing, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }

    if (action === 'cancel_skin_listing') {
      const index = state.skinMarket.findIndex((row) => row.id === body.listingId)
      if (index < 0) return fail(404, 'Listing not found')
      if (state.skinMarket[index].sellerId !== playerId) return fail(403, 'You can only cancel your own listing')
      const [listing] = state.skinMarket.splice(index, 1)
      await saveStore(store)
      return send(res, 200, { ok: true, canceled: listing.id, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }

    if (action === 'buy_skin_listing') {
      const index = state.skinMarket.findIndex((row) => row.id === body.listingId)
      if (index < 0) return fail(409, 'This listing is no longer available')
      const listing = state.skinMarket[index]
      if (listing.sellerId === playerId) return fail(400, 'You cannot buy your own listing')
      const seller = state.accounts[listing.sellerId]
      if (!seller || typeof seller.cash !== 'number' || !Number.isFinite(seller.cash)) throw new StorageUnavailable('Seller account unreadable')
      if (typeof account.cash !== 'number' || !Number.isFinite(account.cash)) throw new StorageUnavailable('Bank account unreadable')
      if (account.cash < listing.price) return fail(400, 'Not enough StackCash')
      const sellerCases = cloneCases(state, listing.sellerId)
      const itemIndex = sellerCases.inventory.findIndex((x) => x.id === listing.itemId)
      if (itemIndex < 0) {
        state.skinMarket.splice(index, 1)
        await saveStore(store)
        return fail(409, 'This listing is no longer available')
      }
      if (c.inventory.length >= CASE_CATALOG.maxInventory) return fail(400, 'Inventory is full. Quicksell a skin to buy another.')
      const [item] = sellerCases.inventory.splice(itemIndex, 1)
      dropShowcaseItem(sellerCases, item.id)
      item.pending = false
      c.inventory.unshift(item)
      account.cash -= listing.price
      seller.cash += listing.price
      account.updatedAt = nowIso()
      seller.updatedAt = nowIso()
      state.cases[listing.sellerId] = sellerCases
      state.cases[playerId] = c
      state.skinMarket.splice(index, 1)
      state.recentSkinSales.unshift({
        id: crypto.randomBytes(8).toString('hex'),
        listingId: listing.id,
        sellerId: listing.sellerId,
        buyerId: playerId,
        itemId: item.id,
        skinId: item.skinId,
        ...(item.variantId ? { variantId: item.variantId } : {}),
        price: listing.price,
        at: nowIso(),
      })
      state.recentSkinSales = state.recentSkinSales.slice(0, 20)
      await saveStore(store)
      return send(res, 200, { ok: true, item, price: listing.price, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }

    const intCash = (value) => value === undefined || value === null ? 0 : value
    if (action === 'propose_skin_trade') {
      const targetId = body.targetId
      if (typeof targetId !== 'string' || !rosterById(targetId)) return fail(400, 'Pick a Stacker to trade with')
      if (targetId === playerId) return fail(400, 'You cannot trade with yourself')
      const offeredItemIds = Array.isArray(body.offeredItemIds) ? body.offeredItemIds : []
      const requestedItemIds = Array.isArray(body.requestedItemIds) ? body.requestedItemIds : []
      const offeredCash = intCash(body.offeredCash)
      const requestedCash = intCash(body.requestedCash)
      if (!offeredItemIds.every((id) => typeof id === 'string') || !requestedItemIds.every((id) => typeof id === 'string')) return fail(400, 'Invalid skins')
      if (new Set(offeredItemIds).size !== offeredItemIds.length || new Set(requestedItemIds).size !== requestedItemIds.length) return fail(400, 'Duplicate skins in trade')
      if (typeof offeredCash !== 'number' || !Number.isInteger(offeredCash) || offeredCash < 0 || offeredCash > 1000000) return fail(400, 'Offered StackCash must be a whole number from 0 to 1,000,000')
      if (typeof requestedCash !== 'number' || !Number.isInteger(requestedCash) || requestedCash < 0 || requestedCash > 1000000) return fail(400, 'Requested StackCash must be a whole number from 0 to 1,000,000')
      if (!offeredItemIds.length && !requestedItemIds.length && !offeredCash && !requestedCash) return fail(400, 'Add at least one skin or some StackCash')
      const targetCases = cloneCases(state, targetId)
      const listed = listedItemIds(state)
      for (const id of offeredItemIds) {
        if (!c.inventory.some((x) => x.id === id)) return fail(409, 'You no longer own one of the offered skins')
        if (listed.has(id)) return fail(409, 'A skin in this trade is listed on the Skin Market')
      }
      for (const id of requestedItemIds) {
        if (!targetCases.inventory.some((x) => x.id === id)) return fail(409, 'They no longer own one of the requested skins')
        if (listed.has(id)) return fail(409, 'A skin in this trade is listed on the Skin Market')
      }
      if (offeredCash > 0 && (typeof account.cash !== 'number' || account.cash < offeredCash)) return fail(400, 'Not enough StackCash for that offer')
      const trade = {
        id: crypto.randomBytes(8).toString('hex'),
        fromId: playerId,
        toId: targetId,
        offeredItemIds,
        requestedItemIds,
        offeredCash,
        requestedCash,
        offeredSkins: offeredItemIds.map((id) => {
          const item = c.inventory.find((x) => x.id === id)
          return { itemId: id, skinId: item.skinId, ...(item.variantId ? { variantId: item.variantId } : {}) }
        }),
        requestedSkins: requestedItemIds.map((id) => {
          const item = targetCases.inventory.find((x) => x.id === id)
          return { itemId: id, skinId: item.skinId, ...(item.variantId ? { variantId: item.variantId } : {}) }
        }),
        status: 'pending',
        at: nowIso(),
      }
      state.skinTrades.unshift(trade)
      await saveStore(store)
      return send(res, 200, { ok: true, trade, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }

    const tradeIndex = state.skinTrades.findIndex((row) => row.id === body.tradeId)
    if (tradeIndex < 0) return fail(404, 'Trade not found')
    const trade = state.skinTrades[tradeIndex]
    if (trade.status !== 'pending') return fail(409, 'This trade is no longer pending')

    if (action === 'decline_skin_trade') {
      if (trade.toId !== playerId) return fail(403, 'Only the receiving Stacker can decline this trade')
      trade.status = 'declined'
      trade.resolvedAt = nowIso()
      await saveStore(store)
      return send(res, 200, { ok: true, trade, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }
    if (action === 'cancel_skin_trade') {
      if (trade.fromId !== playerId) return fail(403, 'Only the proposer can cancel this trade')
      trade.status = 'canceled'
      trade.resolvedAt = nowIso()
      await saveStore(store)
      return send(res, 200, { ok: true, trade, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }
    if (action === 'accept_skin_trade') {
      if (trade.toId !== playerId) return fail(403, 'Only the receiving Stacker can accept this trade')
      const fromCases = cloneCases(state, trade.fromId)
      const toCases = c
      const listed = listedItemIds(state)
      const offered = []
      const requested = []
      for (const id of trade.offeredItemIds) {
        const item = fromCases.inventory.find((x) => x.id === id)
        if (!item) return fail(409, 'The offered skins are no longer available')
        if (listed.has(id)) return fail(409, 'A skin in this trade is listed on the Skin Market')
        offered.push(item)
      }
      for (const id of trade.requestedItemIds) {
        const item = toCases.inventory.find((x) => x.id === id)
        if (!item) return fail(409, 'The requested skins are no longer available')
        if (listed.has(id)) return fail(409, 'A skin in this trade is listed on the Skin Market')
        requested.push(item)
      }
      const fromCash = cashOf(state, trade.fromId)
      const toCash = cashOf(state, trade.toId)
      if (fromCash === null || toCash === null) throw new StorageUnavailable('Bank account unreadable')
      if (fromCash < trade.offeredCash) return fail(400, 'The proposer does not have enough StackCash')
      if (toCash < trade.requestedCash) return fail(400, 'Not enough StackCash to accept this trade')
      const fromNext = fromCases.inventory.length - offered.length + requested.length
      const toNext = toCases.inventory.length - requested.length + offered.length
      if (fromNext > CASE_CATALOG.maxInventory || toNext > CASE_CATALOG.maxInventory) return fail(400, 'An inventory would be full after this trade')
      fromCases.inventory = fromCases.inventory.filter((x) => !trade.offeredItemIds.includes(x.id))
      toCases.inventory = toCases.inventory.filter((x) => !trade.requestedItemIds.includes(x.id))
      for (const item of offered) {
        dropShowcaseItem(fromCases, item.id)
        item.pending = false
        toCases.inventory.unshift(item)
      }
      for (const item of requested) {
        dropShowcaseItem(toCases, item.id)
        item.pending = false
        fromCases.inventory.unshift(item)
      }
      const fromAccount = state.accounts[trade.fromId]
      const toAccount = state.accounts[trade.toId]
      fromAccount.cash = fromCash - trade.offeredCash + trade.requestedCash
      toAccount.cash = toCash - trade.requestedCash + trade.offeredCash
      fromAccount.updatedAt = nowIso()
      toAccount.updatedAt = nowIso()
      state.cases[trade.fromId] = fromCases
      state.cases[trade.toId] = toCases
      trade.status = 'accepted'
      trade.resolvedAt = nowIso()
      await saveStore(store)
      return send(res, 200, { ok: true, trade, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }
    return fail(400, 'Unknown action')
  }


  if (action === 'trade_up' || action === 'battle_create' || action === 'battle_cancel' || action === 'battle_join') {
    if (!state.cases) state.cases = {}
    if (!Array.isArray(state.caseBattles)) state.caseBattles = []
    if (!Array.isArray(state.bigPulls)) state.bigPulls = []

    if (action === 'trade_up') {
      const itemIds = Array.isArray(body.itemIds) ? body.itemIds : []
      if (itemIds.length !== 5 || new Set(itemIds).size !== 5 || !itemIds.every((id) => typeof id === 'string')) return fail(400, 'Pick 5 different skins')
      const listed = listedItemIds(state)
      const equippedIds = new Set(Object.values(sanitizeLoadout(c.loadout, c.inventory)))
      const showcaseIds = new Set(c.showcase.filter((e) => e && e.type === 'skin').map((e) => e.itemId))
      const items = []
      for (const id of itemIds) {
        const item = c.inventory.find((x) => x.id === id)
        if (!item) return fail(409, 'You no longer own one of those skins')
        if (listed.has(id)) return fail(409, 'A listed skin cannot be used in a trade-up')
        const inLoadout = equippedIds.has(id)
        const inShowcase = showcaseIds.has(id)
        if (inLoadout && inShowcase) return fail(409, 'A skin that is equipped in your loadout and on your showcase cannot be used in a trade-up. Unequip it and remove it from your showcase first.')
        if (inLoadout) return fail(409, 'A skin equipped in your loadout cannot be used in a trade-up. Unequip it first.')
        if (inShowcase) return fail(409, 'A skin on your showcase cannot be used in a trade-up. Remove it from your showcase first.')
        const skin = resolveSkin(item.skinId)
        if (!skin) return fail(400, 'Unknown skin')
        items.push({ item, skin })
      }
      const rarity = items[0].skin.rarity
      if (!items.every((row) => row.skin.rarity === rarity)) return fail(400, 'All 5 skins must be the same rarity')
      if (!['select', 'deluxe', 'premium', 'ultra'].includes(rarity)) return fail(400, 'That rarity cannot be traded up')
      if (items.some((row) => isGoldKnifeSkin(row.skin))) return fail(400, 'Gold knives cannot be traded up')
      let pool
      if (rarity === 'select') pool = CASE_CATALOG.skins.filter((s) => s.rarity === 'deluxe' && s.id !== 'joe-milton')
      else if (rarity === 'deluxe') pool = CASE_CATALOG.skins.filter((s) => s.rarity === 'premium')
      else if (rarity === 'premium') {
        const knife = crypto.randomInt(0, 100) < 5
        pool = knife
          ? CASE_CATALOG.skins.filter((s) => isGoldKnifeSkin(s))
          : CASE_CATALOG.skins.filter((s) => s.rarity === 'ultra' && s.weaponType !== 'Melee')
      } else pool = CASE_CATALOG.skins.filter((s) => isGoldKnifeSkin(s))
      if (!pool.length) return fail(500, 'Trade-up pool is empty')
      const skin = pool[crypto.randomInt(0, pool.length)]
      const variants = Array.isArray(skin.variants) && skin.variants.length ? skin.variants : null
      const variant = variants ? variants[crypto.randomInt(0, variants.length)] : null
      const output = makeItem({
        itemId: crypto.randomBytes(8).toString('hex'),
        skinId: skin.id,
        variantId: variant ? variant.id : undefined,
        stackTrak: rollStackTrak(),
      }, 'trade-up')
      const remove = new Set(itemIds)
      c.inventory = c.inventory.filter((x) => !remove.has(x.id))
      c.showcase = c.showcase.filter((e) => !(e.type === 'skin' && remove.has(e.itemId)))
      for (const removedId of remove) dropLoadoutItem(c, removedId)
      c.inventory.unshift(output)
      state.cases[playerId] = c
      noteBigPull(state, playerId, output, 'trade-up')
      await saveStore(store)
      return send(res, 200, { ok: true, item: output, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }

    if (action === 'battle_create') {
      const box = CASE_CATALOG.cases.find((x) => x.id === body.caseId)
      if (!box) return fail(400, 'Unknown case')
      if (typeof account.cash !== 'number' || account.cash < box.price) return fail(400, 'Not enough StackCash')
      account.cash -= box.price
      account.updatedAt = nowIso()
      const battle = {
        id: crypto.randomBytes(8).toString('hex'),
        caseId: box.id,
        price: box.price,
        creatorId: playerId,
        status: 'open',
        at: nowIso(),
      }
      state.caseBattles.unshift(battle)
      await saveStore(store)
      return send(res, 200, { ok: true, battle, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }

    if (action === 'battle_cancel') {
      const battle = state.caseBattles.find((row) => row.id === body.battleId)
      if (!battle || battle.status !== 'open') return fail(409, 'That battle is no longer open')
      if (battle.creatorId !== playerId) return fail(403, 'Only the creator can cancel this battle')
      battle.status = 'canceled'
      battle.resolvedAt = nowIso()
      account.cash += battle.price
      account.updatedAt = nowIso()
      await saveStore(store)
      return send(res, 200, { ok: true, battle, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }

    if (action === 'battle_join') {
      const battle = state.caseBattles.find((row) => row.id === body.battleId)
      if (!battle || battle.status !== 'open') return fail(409, 'That battle is no longer open')
      if (battle.creatorId === playerId) return fail(400, 'You cannot join your own battle')
      const box = CASE_CATALOG.cases.find((x) => x.id === battle.caseId)
      if (!box) return fail(400, 'Unknown case')
      if (typeof account.cash !== 'number' || account.cash < battle.price) return fail(400, 'Not enough StackCash')
      const creatorCases = cloneCases(state, battle.creatorId)
      const creatorRoll = makeItem(rollCaseSkin(box), box.id)
      const challengerRoll = makeItem(rollCaseSkin(box), box.id)
      const creatorValue = itemWorth(creatorRoll)
      const challengerValue = itemWorth(challengerRoll)
      let winnerId = battle.creatorId
      if (challengerValue > creatorValue) winnerId = playerId
      else if (challengerValue === creatorValue) winnerId = crypto.randomInt(0, 2) === 0 ? battle.creatorId : playerId
      const winnerCases = winnerId === playerId ? c : creatorCases
      if (winnerCases.inventory.length + 2 > CASE_CATALOG.maxInventory) return fail(400, 'The winner would not have room for both skins')
      account.cash -= battle.price
      noteWager(state, 'cases', 2 * battle.price)
      account.updatedAt = nowIso()
      winnerCases.inventory.unshift(challengerRoll)
      winnerCases.inventory.unshift(creatorRoll)
      state.cases[battle.creatorId] = creatorCases
      state.cases[playerId] = c
      if (winnerId === playerId) state.cases[playerId] = winnerCases
      noteBigPull(state, battle.creatorId, creatorRoll, 'battle')
      noteBigPull(state, playerId, challengerRoll, 'battle')
      battle.status = 'completed'
      battle.challengerId = playerId
      battle.winnerId = winnerId
      battle.creatorRoll = creatorRoll
      battle.challengerRoll = challengerRoll
      battle.creatorValue = creatorValue
      battle.challengerValue = challengerValue
      battle.resolvedAt = nowIso()
      const finished = state.caseBattles.filter((row) => row.status !== 'open')
      const open = state.caseBattles.filter((row) => row.status === 'open')
      state.caseBattles = open.concat(finished.slice(0, 20))
      await saveStore(store)
      return send(res, 200, { ok: true, battle, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }
  }

  if (action === 'fish_case_open') {
    if (process.env.VERCEL_ENV !== 'production' && !/^\/[a-z0-9-]+-preview\/[^/]+$/.test(DRIVE_FILE)) {
      throw new StorageUnavailable('Sunken Case preview has no isolated bank')
    }
    const cast = readFishCastToken(body.castToken)
    if (!cast || cast.sunken === undefined) return fail(400, 'This catch is not a Sunken Case')
    const box = CASE_CATALOG.cases.find((x) => x.id === cast.sunken)
    if (!box) return fail(400, 'Unknown case')
    const now = Date.now()
    const age = now - cast.startedAt
    if (age > FISH_CAST_MAX_AGE_MS || age < -60 * 1000) return fail(400, 'This Sunken Case expired. Cast again.')
    if (age < FISH_CAST_MIN_ELAPSED_MS) return fail(400, 'Sunken Case opened too quickly')
    const opened = pruneSunkenCases(state.sunkenCases, now)
    const prior = opened.find((row) => row.id === cast.nonce)
    if (prior) {
      if (prior.playerId !== playerId) return fail(409, 'This Sunken Case was already opened')
      const item = c.inventory.find((x) => x.id === prior.itemId) || null
      return send(res, 200, { ok: true, duplicate: true, item, caseId: box.id, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }
    if (c.inventory.length >= CASE_CATALOG.maxInventory) return fail(400, 'Inventory is full. Quicksell a skin in Cases, then open this one.')
    if (!req.stackSunkenStatus) req.stackSunkenStatus = await readSunkenStatus(cast.nonce)
    if (req.stackSunkenStatus.released) return fail(409, 'This Sunken Case was released')
    if (req.stackSunkenStatus.calhoun) return fail(409, 'This catch is the Calhoun')
    // Freeze the wager history first so this free open is never counted as a paid one.
    if (!wagerTotals.stored(state)) {
      const origin = wagerOrigins.get(state)
      state.wagerTotals = wagerTotals.seed(origin ? JSON.parse(origin).state : state, CASE_CATALOG)
    }
    if (!req.stackCaseRoll) req.stackCaseRoll = rollCaseSkin(box)
    const item = { ...makeItem(req.stackCaseRoll, box.id), pending: false }
    c.inventory.unshift(item)
    noteBigPull(state, playerId, item, 'case')
    c.opened = (Number.isInteger(c.opened) ? c.opened : 0) + 1
    opened.push({ id: cast.nonce, at: cast.startedAt, playerId, itemId: item.id })
    state.sunkenCases = opened
    result = { item, caseId: box.id }
  } else if (action === 'case_open') {
    const box = CASE_CATALOG.cases.find((x) => x.id === body.caseId)
    if (!box) return fail(400, 'Unknown case')
    if (typeof body.requestId !== 'string' || !/^[a-f0-9]{32}$/.test(body.requestId)) return fail(400, 'Invalid opening request')
    const previous = c.requests.find((x) => x.requestId === body.requestId)
    if (previous) {
      const item = c.inventory.find((x) => x.id === previous.itemId) || null
      return send(res, 200, { ok: true, duplicate: true, item, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
    }
    if (c.inventory.length >= CASE_CATALOG.maxInventory) return fail(400, 'Inventory is full. Quicksell a skin to open another case.')
    if (typeof account.cash !== 'number' || !Number.isFinite(account.cash) || account.cash < box.price) return fail(400, 'Not enough StackCash')

    if (!req.stackCaseRoll) req.stackCaseRoll = rollCaseSkin(box)
    const item = {
      id: req.stackCaseRoll.itemId,
      skinId: req.stackCaseRoll.skinId,
      ...(req.stackCaseRoll.variantId ? { variantId: req.stackCaseRoll.variantId } : {}),
      caseId: box.id,
      at: nowIso(),
      pending: true,
      ...(req.stackCaseRoll.stackTrak ? { stackTrak: true } : {}),
    }
    c.inventory.unshift(item)
    noteBigPull(state, playerId, item, 'case')
    noteWager(state, 'cases', box.price)
    c.opened = (Number.isInteger(c.opened) ? c.opened : 0) + 1
    c.requests.push({ requestId: body.requestId, itemId: item.id })
    c.requests = c.requests.slice(-30)
    cashChange = -box.price
    result = { item }
  } else if (action === 'case_sell' || action === 'case_keep') {
    const index = c.inventory.findIndex((x) => x.id === body.itemId)
    if (index < 0) return fail(409, 'This skin is no longer in your inventory')
    const item = c.inventory[index]
    if (action === 'case_sell') {
      if (listedItemIds(state).has(item.id)) return fail(409, 'This skin is listed on the Skin Market. Cancel the listing first.')
      const resolvedSkinId = (CASE_CATALOG.legacyIds && CASE_CATALOG.legacyIds[item.skinId]) || item.skinId
      const skin = CASE_CATALOG.skins.find((s) => s.id === resolvedSkinId)
      if (!skin) return fail(400, 'Unknown skin')
      if (typeof account.cash !== 'number' || !Number.isFinite(account.cash)) throw new StorageUnavailable('Bank account unreadable')
      c.inventory.splice(index, 1)
      c.showcase = c.showcase.filter((e) => !(e.type === 'skin' && e.itemId === item.id))
      dropLoadoutItem(c, item.id)
      const payout = item.stackTrak ? skin.value * 2 : skin.value
      cashChange = payout
      result = { sold: item.id, payout }
    } else {
      item.pending = false
      result = { item }
    }
  } else if (action === 'showcase_add') {
    let entry
    if (body.type === 'skin') {
      const item = c.inventory.find((x) => x.id === body.itemId)
      if (!item) return fail(404, 'This skin is not in your inventory')
      if (listedItemIds(state).has(item.id)) return fail(409, 'This skin is listed on the Skin Market. Cancel the listing first.')
      entry = { type: 'skin', itemId: item.id }
    } else if (body.type === 'game') {
      if (!CASE_CATALOG.games.some((g) => g.id === body.gameId)) return fail(400, 'Unknown game')
      entry = { type: 'game', gameId: body.gameId }
    } else {
      return fail(400, 'Invalid showcase item')
    }
    const key = showcaseKey(entry)
    if (c.showcase.some((e) => showcaseKey(e) === key)) return fail(409, 'Already on your Showcase')
    if (c.showcase.length >= CASE_CATALOG.maxShowcase) return fail(400, 'Showcase is full. Remove an item first.')
    c.showcase.push(entry)
    if (entry.type === 'skin') c.inventory.find((x) => x.id === entry.itemId).pending = false
  } else if (action === 'showcase_remove' || action === 'showcase_move') {
    const index = c.showcase.findIndex((e) => showcaseKey(e) === body.key)
    if (index < 0) return fail(404, 'Showcase item not found')
    if (action === 'showcase_remove') c.showcase.splice(index, 1)
    else {
      if (body.direction !== -1 && body.direction !== 1) return fail(400, 'Invalid move')
      const next = index + body.direction
      if (next < 0 || next >= c.showcase.length) return fail(400, 'Cannot move further')
      const temp = c.showcase[index]
      c.showcase[index] = c.showcase[next]
      c.showcase[next] = temp
    }
  } else if (action === 'save_loadout') {
    const listed = listedItemIds(state)
    const applySlot = (slot, itemId) => {
      if (typeof slot !== 'string' || !LOADOUT_SLOTS.has(slot)) return 'Invalid weapon slot'
      if (itemId === null || itemId === undefined || itemId === '') {
        delete c.loadout[slot]
        return null
      }
      if (typeof itemId !== 'string') return 'Invalid skin item'
      const item = c.inventory.find((x) => x.id === itemId)
      if (!item) return 'This skin is not in your inventory'
      if (listed.has(item.id)) return 'This skin is listed on the Skin Market. Cancel the listing first.'
      const skin = resolveSkin(item.skinId)
      if (!skin || loadoutSlotForSkin(skin) !== slot) return 'That skin does not fit this weapon slot'
      item.pending = false
      c.loadout[slot] = item.id
      return null
    }
    if (typeof body.slot === 'string') {
      const err = applySlot(body.slot.trim().toLowerCase(), body.itemId)
      if (err) return fail(err.includes('not in your inventory') ? 404 : err.includes('listed') ? 409 : 400, err)
    } else if (body.loadout && typeof body.loadout === 'object' && !Array.isArray(body.loadout)) {
      for (const [rawSlot, rawItemId] of Object.entries(body.loadout)) {
        const err = applySlot(String(rawSlot).trim().toLowerCase(), rawItemId)
        if (err) return fail(err.includes('not in your inventory') ? 404 : err.includes('listed') ? 409 : 400, err)
      }
    } else {
      return fail(400, 'Missing loadout slot or loadout map')
    }
    c.loadout = sanitizeLoadout(c.loadout, c.inventory)
    result = { loadout: c.loadout }
  } else {
    return fail(400, 'Unknown action')
  }

  if (!state.cases) state.cases = {}
  state.cases[playerId] = c
  if (cashChange !== 0) {
    account.cash += cashChange
    account.updatedAt = nowIso()
  }
  await saveStore(store)
  return send(res, 200, { ok: true, ...result, balance: account.cash, cases: publicCases(state), ...publicExtras(state) })
}

// One additional rigged blackjack for Kermie, requested December 28, 2026.
// The unique persisted key prevents cold starts and redeploys from granting it again.
const KERMIE_EXTRA_RIG_ID = 'kermie-extra-blackjack-2026-12-28'
function hasKermieExtraRigRecord(state) {
  const bj = state.blackjack
  return !!(bj && bj.extraRigs && Object.prototype.hasOwnProperty.call(bj.extraRigs, KERMIE_EXTRA_RIG_ID))
}
function grantKermieExtraRig(state) {
  if (process.env.VERCEL_ENV !== 'production' || hasKermieExtraRigRecord(state)) return false
  if (!state.blackjack || typeof state.blackjack !== 'object') state.blackjack = {}
  const bj = state.blackjack
  if (!bj.extraRigs || typeof bj.extraRigs !== 'object') bj.extraRigs = {}
  bj.extraRigs[KERMIE_EXTRA_RIG_ID] = { grantedAt: nowIso(), usedAt: null }
  return true
}
function kermieExtraRigAvailable(bj) {
  const credit = bj && bj.extraRigs && bj.extraRigs[KERMIE_EXTRA_RIG_ID]
  return !!credit && credit.usedAt === null
}

// One more rigged blackjack for Kermie, requested December 28, 2026 (evening).
// Its win counts on the leaderboard, but it stays out of Biggest Payouts and biggestWin.
const KERMIE_THIRD_RIG_ID = 'kermie-third-blackjack-2026-12-28'
function hasKermieThirdRigRecord(state) {
  const bj = state.blackjack
  return !!(bj && bj.extraRigs && Object.prototype.hasOwnProperty.call(bj.extraRigs, KERMIE_THIRD_RIG_ID))
}
function grantKermieThirdRig(state) {
  if (process.env.VERCEL_ENV !== 'production' || hasKermieThirdRigRecord(state)) return false
  if (!state.blackjack || typeof state.blackjack !== 'object') state.blackjack = {}
  const bj = state.blackjack
  if (!bj.extraRigs || typeof bj.extraRigs !== 'object') bj.extraRigs = {}
  bj.extraRigs[KERMIE_THIRD_RIG_ID] = { grantedAt: nowIso(), usedAt: null, hidePayout: true }
  return true
}
function kermieThirdRigAvailable(bj) {
  const credit = bj && bj.extraRigs && bj.extraRigs[KERMIE_THIRD_RIG_ID]
  return !!credit && credit.usedAt === null
}
function kermieAnyExtraRigAvailable(bj) {
  return kermieExtraRigAvailable(bj) || kermieThirdRigAvailable(bj)
}

const ADMIN_ACTIONS = new Set(['admin_reprice_pools', 'admin_settle_market', 'admin_adjust_balance', 'admin_reset_pin', 'admin_issue_claim_code', 'admin_unlock_pin', 'admin_lock_bank', 'admin_sync_performance_payouts', 'admin_award_performance_payout', 'admin_security_status', 'admin_recover_blackjack', 'admin_grant_stackcade_bonus_spin_all', 'admin_raise_rod_catches'])

// ---- Blackjack buy-in tables ----
// The bank records each open table and funds it. Live table state lives on its own Drive, so
// ordinary moves don't rewrite the bank. Money only moves through the bank's conditional write.
const BJ_BACKUP_API = 'https://api.vercel.com/v1/drives/the-stack-flappy/fs'
const BJ_SIDE_API = 'https://api.vercel.com/v1/drives/the-stack-blackjack/fs'
const BJ_SIDE_FILE = '/tables.json'
// Tables opened before server-side state wait this long past their expiry for the owner's browser.
const BJ_LEGACY_GRACE_MS = 24 * 60 * 60 * 1000

function bjCookie(req, playerId) {
  const t = bjTable.openAny(cookieValue(req, bjTable.COOKIE))
  return t && t.playerId === playerId ? t : null
}
function bjBackupPath(playerId) {
  if (!Object.prototype.hasOwnProperty.call(blackjackEngine.LB_NAMES, playerId)) throw new Error('Unknown blackjack player')
  return '/blackjack-table-' + playerId + '.json'
}
async function otherFlush(api) {
  for (let i = 0; i < 5; i++) {
    const res = await fetch(api + '/flush' + DRIVE_QUERY, { method: 'POST', headers: await driveAuth() })
    if (res.ok) { const d = await res.json().catch(() => null); return (d && d.revision) || null }
    if (![409, 423, 429, 502, 503, 504].includes(res.status)) throw new StorageUnavailable('Drive flush failed: ' + res.status)
    await driveSleep(150 * (i + 1))
  }
  throw new StorageUnavailable('Drive busy')
}
async function otherRead(api, path) {
  for (let i = 0; ; i++) {
    let res
    try {
      res = await fetch(api + '/read' + DRIVE_QUERY + '&path=' + encodeURIComponent(path), { headers: await driveAuth(), cache: 'no-store' })
    } catch (err) {
      if (err && err.storage) throw err
      if (i < 2) { await driveSleep(120 * (i + 1)); continue }
      throw new StorageUnavailable('Drive read failed: ' + (err && err.message))
    }
    if (i < 3 && [429, 500, 502, 503, 504].includes(res.status)) { try { await res.text() } catch {} await driveSleep(150 * (i + 1)); continue }
    if (res.status === 404) return { status: 404, revision: res.headers.get('drive-revision'), text: '' }
    if (!res.ok) throw new StorageUnavailable('Drive read failed: ' + res.status)
    return { status: 200, revision: res.headers.get('drive-revision'), text: await res.text() }
  }
}
// Only returns a read confirmed to be at (or after) the drive's flushed head.
async function otherReadFresh(api, path, floor) {
  for (const w of [0, 200, 400, 800, 1200, 1800, 2500]) {
    if (w) await driveSleep(w)
    const head = await otherFlush(api)
    const r = await otherRead(api, path)
    // A missing file carries no revision, so confirm the head didn't move around the read.
    if (!r.revision && r.status === 404 && head) {
      if (!revisionBefore(head, floor) && (await otherFlush(api)) === head && w >= 400) return { ...r, revision: head }
      continue
    }
    const current = !head || r.revision === head || (revisionBefore(head, r.revision))
    if (current && !revisionBefore(r.revision, floor)) return r
  }
  throw new StorageUnavailable('Drive read behind head')
}
// Only used once, to carry over a table that was opened before state moved to the server.
async function bjReadBackup(playerId) {
  const r = await otherReadFresh(BJ_BACKUP_API, bjBackupPath(playerId))
  if (r.status === 404) return { t: null }
  let data
  try { data = JSON.parse(r.text) } catch { throw new StorageUnavailable('Blackjack recovery data unreadable') }
  return { t: bjTable.open(data && data.state) }
}
function bjNewer(a, b) {
  if (!a) return b
  if (!b) return a
  if (a.id !== b.id) return a.createdAt >= b.createdAt ? a : b
  return b.seq > a.seq ? b : a
}

// ---- Separate table-state Drive ----
let bjSideCache = null
function bjSideParse(r) {
  let doc = { version: 0, tables: {} }
  if (r.status === 200) {
    try { doc = JSON.parse(r.text) } catch { throw new StorageUnavailable('Blackjack tables unreadable') }
    if (!doc || typeof doc.tables !== 'object' || !doc.tables) throw new StorageUnavailable('Blackjack tables invalid')
    doc.version = Number(doc.version) || 0
  }
  return { doc, revision: r.revision }
}
async function bjSideLoad(mode) {
  const ctx = bankRequestContext.getStore()
  if (mode === 'cache' && bjSideCache && Date.now() - bjSideCache.at < 60000 && !(ctx && ctx.forceFlush)) {
    return { doc: JSON.parse(bjSideCache.text), revision: bjSideCache.revision, cached: true }
  }
  const fresh = mode === 'fresh' || (ctx && ctx.forceFlush)
  const floor = bjSideCache && bjSideCache.revision
  let r
  if (!fresh && ctx && ctx.sideRead) { r = await ctx.sideRead; ctx.sideRead = null }
  else r = fresh ? await otherReadFresh(BJ_SIDE_API, BJ_SIDE_FILE, floor) : await otherRead(BJ_SIDE_API, BJ_SIDE_FILE)
  if (r.status === 404 && !r.revision) { r = { ...r, revision: await otherFlush(BJ_SIDE_API) } }
  const side = bjSideParse(r)
  if (r.status === 404) side.doc = { version: 0, tables: {} }
  if (bjSideCache && side.doc.version < bjSideCache.version) {
    return { doc: JSON.parse(bjSideCache.text), revision: bjSideCache.revision, cached: true }
  }
  bjSideCache = { text: JSON.stringify(side.doc), revision: side.revision, version: side.doc.version, at: Date.now() }
  return side
}
async function bjSideSave(side, playerId, t, closed) {
  const copy = { ...t, board: null }
  delete copy.authNonce
  const doc = { ...side.doc, version: side.doc.version + 1, tables: { ...side.doc.tables } }
  doc.tables[playerId] = { id: t.id, seq: t.seq, closed: !!closed, state: bjTable.seal(copy) }
  await bjSideWrite(side, doc)
}
// Record that this player's sessions were revoked at a given bank version. A Blackjack move made
// from an older bank snapshot sees it here (or fails its conditional write) and rechecks fresh.
async function bjNoteRevocation(store, playerId) {
  if (process.env.VERCEL_ENV !== 'production') return
  const record = store.state.blackjack && store.state.blackjack.tables && store.state.blackjack.tables[playerId]
  if (!record || record.server !== 3) return
  const version = storeVersions.get(store) || 0
  for (let i = 0; i < 5; i++) {
    try {
      const side = await bjSideLoad('fresh')
      const auth = { ...(isObj(side.doc.auth) ? side.doc.auth : {}) }
      if ((Number(auth[playerId]) || 0) >= version) return
      auth[playerId] = version
      await bjSideWrite(side, { ...side.doc, version: side.doc.version + 1, tables: { ...side.doc.tables }, auth })
      return
    } catch (err) {
      bjSideCache = null
      if (i === 4) console.error('blackjack revocation note failed:', err && err.message)
      else await driveSleep(100 * (i + 1))
    }
  }
}
// A new sign-in that replaced or pushed out an older session on an open table counts as a revocation.
async function bjNoteReplaced(store, previousCookie, playerId) {
  const prev = signedSessionPlayer(previousCookie) ? sessionClaims(previousCookie) : null
  if (prev && devices.kindOf(prev.nonce)) await bjNoteRevocation(store, prev.pid)
  const list = store.secrets[playerId] && store.secrets[playerId].devices
  if (Array.isArray(list) && list.length >= 12 && !(prev && prev.pid === playerId && devices.kindOf(prev.nonce))) await bjNoteRevocation(store, playerId)
}
function bjCheckRevocation(store, playerId, side) {
  const floor = side && isObj(side.doc.auth) ? Number(side.doc.auth[playerId]) || 0 : 0
  if (floor > (storeVersions.get(store) || 0)) throw bankConflict('Bank read behind revoked session')
}
async function bjSideWrite(side, doc) {
  const text = JSON.stringify(doc)
  if (!side.revision) throw new StorageUnavailable('Blackjack tables revision missing')
  let res
  for (let i = 0; ; i++) {
    res = await fetch(BJ_SIDE_API + '/batch' + DRIVE_QUERY, {
      method: 'POST',
      headers: { ...(await driveAuth()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ ops: [{ op: 'write', path: BJ_SIDE_FILE, content: Buffer.from(text).toString('base64') }], ifRevision: side.revision, flush: true }),
    })
    if (res.status === 429 && i < 3) { try { await res.text() } catch {} await driveSleep(200 * (i + 1)); continue }
    break
  }
  if (res.status === 409) {
    const info = await res.json().catch(() => null)
    const e = (info && info.error) || info || {}
    if (e.pending === true || e.code === 'drive_busy' || Number(e.appliedOps) > 0) { try { await otherFlush(BJ_SIDE_API) } catch {} }
    bjSideCache = null
    throw bankConflict('Blackjack tables changed')
  }
  if (!res.ok) {
    bjSideCache = null
    if (res.status === 503) { try { await otherFlush(BJ_SIDE_API) } catch {} }
    throw new StorageUnavailable('Blackjack tables write failed: ' + res.status)
  }
  const data = await res.json().catch(() => null)
  if (data && typeof data.revision === 'string' && data.revision) {
    bjSideCache = { text, revision: data.revision, version: doc.version, at: Date.now() }
    side.doc = doc
    side.revision = data.revision
  } else {
    bjSideCache = null
    await otherFlush(BJ_SIDE_API)
    side.revision = null
  }
}

function bjStoreTable(state, playerId, t) {
  const bj = bjEnsure(state)
  const prev = bj.tables[playerId]
  const copy = { ...t, board: null }
  delete copy.authNonce
  if (prev && prev.id === t.id && prev.server === 2) {
    bj.tables[playerId] = { id: t.id, createdAt: t.createdAt, expiresAt: t.expiresAt, server: 2, seq: t.seq, checkpoint: bjTable.seal(copy) }
    return
  }
  copy.funded = t.buyIn
  t.funded = t.buyIn
  bj.tables[playerId] = { id: t.id, createdAt: t.createdAt, expiresAt: t.expiresAt, server: 3, seq: t.seq, funded: t.buyIn, checkpoint: bjTable.seal(copy) }
}
// Apply buy-in top-ups that the bank has already charged.
function bjApplyFunding(record, t) {
  const funded = Number(record.funded) || 0
  const have = Number(t.funded) || 0
  if (funded > have) {
    const add = funded - have
    t.chips += add
    t.buyIn += add
    t.funded = funded
    if (record.touchAt) t.expiresAt = Math.max(t.expiresAt, record.touchAt + bjTable.IDLE_MS)
  } else if (have > funded) {
    // This bank read predates a top-up the table already holds.
    throw bankConflict('Bank read behind Blackjack top-up')
  }
  if (record.thirdGrant && !t.thirdGranted) {
    if (!t.rig || t.rig.used) t.rig = { kind: 'third', used: false, hidePayout: true }
    t.thirdGranted = true
  }
  return t
}

function bjEnsure(state) {
  if (!state.blackjack || typeof state.blackjack !== 'object') state.blackjack = {}
  const bj = state.blackjack
  if (!bj.games || typeof bj.games !== 'object') bj.games = {}
  if (!bj.rigUsed || typeof bj.rigUsed !== 'object') bj.rigUsed = {}
  if (!bj.stats || typeof bj.stats !== 'object') bj.stats = {}
  if (!bj.tables || typeof bj.tables !== 'object') bj.tables = {}
  return bj
}

const bjMigrated = new WeakMap()
const bjSideOf = new WeakMap()
const bjHasRow = new WeakSet()

async function bjLoadSide(store, playerId, req, mode) {
  const record = store.state.blackjack.tables[playerId]
  const stored = bjTable.open(record.checkpoint)
  if (!stored || stored.playerId !== playerId || stored.id !== record.id || stored.seq !== record.seq) throw new StorageUnavailable('Blackjack table state invalid')
  let side = await bjSideLoad(mode)
  const has = (s) => { const row = s.doc.tables[playerId]; return !!row && row.id === record.id }
  // Once a table has been written to its own Drive, a missing row must never restart it from the buy-in.
  const seen = req ? bjCookie(req, playerId) : null
  const clientSeq = req && req.stackBjSeq && req.stackBjSeq.id === record.id ? req.stackBjSeq.seq : -1
  const beyond = Math.max(seen && seen.v === 2 && seen.id === record.id ? seen.seq : -1, clientSeq) > record.seq
  if (!has(side) && (record.written || record.touchAt || beyond)) {
    if (mode !== 'fresh') { bjSideCache = null; side = await bjSideLoad('fresh') }
    if (!has(side)) {
      bjCheckRevocation(store, playerId, side)
      const err = new Error('StackJack table state missing')
      err.bjMissing = playerId
      throw err
    }
  }
  const pick = (s) => {
    const row = s.doc.tables[playerId]
    if (!row || row.id !== record.id) return { t: { ...stored }, closed: false }
    const t = bjTable.open(row.state)
    if (!t || t.playerId !== playerId || t.id !== record.id || t.seq !== row.seq) throw new StorageUnavailable('Blackjack table state invalid')
    return { t, closed: !!row.closed }
  }
  let found = pick(side)
  const cookie = req ? bjCookie(req, playerId) : null
  const wanted = cookie && cookie.v === 2 && cookie.id === record.id ? cookie.seq : -1
  if (mode !== 'fresh' && found.t.seq < wanted) {
    if (bjSideCache && bjSideCache.revision === side.revision && side.cached) bjSideCache = null
    side = await bjSideLoad('fresh')
    found = pick(side)
  }
  bjCheckRevocation(store, playerId, side)
  if (!has(side) && (record.written || record.touchAt || beyond)) {
    const err = new Error('StackJack table state missing')
    err.bjMissing = playerId
    throw err
  }
  bjApplyFunding(record, found.t)
  bjSideOf.set(found.t, side)
  if (has(side)) bjHasRow.add(found.t)
  found.t.closing = found.closed || undefined
  return found.t
}

async function bjLatest(store, playerId, req, mode = 'read') {
  const bj = store.state.blackjack
  const record = bj && bj.tables && bj.tables[playerId]
  if (!record) return null
  let latest
  if (record.server === 3) {
    latest = await bjLoadSide(store, playerId, req, mode)
  } else if (record.server === 2) {
    const stored = bjTable.open(record.checkpoint)
    latest = stored && stored.playerId === playerId && stored.id === record.id ? stored : null
    if (!latest || latest.seq !== record.seq) throw new StorageUnavailable('Blackjack table state invalid')
  } else {
    const stored = bjTable.open(record.checkpoint)
    latest = stored && stored.playerId === playerId && stored.id === record.id ? stored : null
    const backup = await bjReadBackup(playerId)
    const legacyCookie = req ? bjCookie(req, playerId) : null
    for (const c of [backup.t, legacyCookie && legacyCookie.v === 1 ? legacyCookie : null]) {
      if (c && c.playerId === playerId && c.id === record.id) latest = bjNewer(latest, c)
    }
    if (!latest) throw new StorageUnavailable('Blackjack table recovery data missing')
    latest = JSON.parse(JSON.stringify(latest))
    // Advance the sequence so neither the old cookie nor a second migration can be reused.
    latest.seq += 1
    bjStoreTable(store.state, playerId, latest)
    bjMigrated.set(store, true)
    bjSideOf.set(latest, null)
  }
  latest.bankBalance = Math.round(store.state.accounts[playerId].cash)
  latest.board = blackjackEngine.publicLeaderboard(bj)
  delete latest.authNonce
  return latest
}

// Freeze a table's final state before the bank credits it, so no move can land in between.
async function bjFreeze(store, playerId, t) {
  const record = bjEnsure(store.state).tables[playerId]
  if (!record || record.server !== 3 || t.closing) return t
  let side = bjSideOf.get(t)
  if (!side) side = await bjSideLoad('fresh')
  bjTable.finish(t)
  if (!Number.isSafeInteger(t.chips) || t.chips < 0) throw new Error('Invalid blackjack table balance')
  t.seq += 1
  t.closing = true
  await bjSideSave(side, playerId, t, true)
  await bjMarkFrozen(store, playerId, t)
  return t
}
// Flag a frozen table on the bank so the next GET finishes the payout if this request stops here.
async function bjMarkFrozen(store, playerId, t) {
  const record = bjEnsure(store.state).tables[playerId]
  if (!record || record.server !== 3 || record.id !== t.id || record.frozen || !t.closing) return
  // Expired tables are already picked up by the next GET.
  if (record.expiresAt <= Date.now()) return
  record.frozen = nowIso()
  record.written = true
  await saveStore(store)
  bjMigrated.delete(store)
}
// Write a table's starting row to the table Drive and note that on the bank record, so the bank
// checkpoint is never used to restart a table that has already been played.
async function bjPinTable(store, playerId, t) {
  const record = store.state.blackjack.tables[playerId]
  if (!record || record.server !== 3 || record.id !== t.id || record.written || t.closing) return
  if (!bjHasRow.has(t)) {
    for (let i = 0; ; i++) {
      const side = await bjSideLoad(i ? 'fresh' : 'read')
      const row = side.doc.tables[playerId]
      if (row && row.id === t.id) break
      try {
        await bjSideSave(side, playerId, t, false)
        bjSideOf.set(t, side)
        break
      } catch (err) {
        if (!err.conflict || i >= 3) throw err
      }
    }
    bjHasRow.add(t)
  }
  record.written = true
  try { await saveStore(store) } catch (err) { delete record.written; throw err }
}

// Commit a change to a live table in whichever store owns it.
async function bjCommitTable(store, playerId, t) {
  const record = bjEnsure(store.state).tables[playerId]
  if (record && record.id === t.id && record.server === 3) {
    if (bjMigrated.get(store)) { await saveStore(store); bjMigrated.delete(store) }
    const side = bjSideOf.get(t) || await bjSideLoad('fresh')
    await bjSideSave(side, playerId, t, false)
    return
  }
  bjStoreTable(store.state, playerId, t)
  await saveStore(store)
}

function bjView(t, extra = {}) {
  return {
    ok: true,
    mode: 'real',
    balance: t.chips,
    bankBalance: t.bankBalance,
    playerId: t.playerId,
    table: { id: t.id, buyIn: t.buyIn, chips: t.chips, hands: t.hands, seq: t.seq, net: t.chips - t.buyIn, expiresAt: t.expiresAt },
    rigAvailable: t.playerId === 'kermie' && !!t.rig && !t.rig.used,
    stats: t.stats,
    game: bjTable.publicGame(t),
    leaderboard: t.board.leaderboard,
    biggestPayouts: t.board.biggestPayouts,
    ...extra,
  }
}
function bjBankView(store, playerId, extra = {}) {
  const bj = store.state.blackjack || {}
  const account = store.state.accounts[playerId]
  const balance = Math.round(account.cash)
  return {
    ok: true,
    mode: 'real',
    balance,
    bankBalance: balance,
    playerId,
    table: null,
    rigAvailable: playerId === 'kermie' ? (!(bj.rigUsed && bj.rigUsed.kermie) || kermieAnyExtraRigAvailable(bj)) : false,
    stats: (bj.stats && bj.stats[playerId]) || { wins: 0, losses: 0, pushes: 0, blackjacks: 0 },
    game: null,
    ...blackjackEngine.publicLeaderboard(bj),
    ...extra,
  }
}

// Apply a cash-out to the in-memory bank. Caller saves the bank once.
function bjApplyCashout(state, playerId, t) {
  const bj = bjEnsure(state)
  const record = bj.tables[playerId]
  if (!record || record.id !== t.id || t.playerId !== playerId) throw new Error('Blackjack table already closed')
  bjTable.finish(t)
  if (!Number.isSafeInteger(t.chips) || t.chips < 0) throw new Error('Invalid blackjack table balance')
  const account = state.accounts[playerId]
  account.cash = Math.round(account.cash) + t.chips
  account.updatedAt = nowIso()
  bj.stats[playerId] = { ...t.stats }
  if (t.delta.rounds > 0) {
    if (!bj.leaderboard || typeof bj.leaderboard !== 'object') bj.leaderboard = {}
    if (!Array.isArray(bj.biggestPayouts)) bj.biggestPayouts = []
    const current = { leaderboard: bj.leaderboard[playerId] ? [{ playerId, name: blackjackEngine.LB_NAMES[playerId], ...bj.leaderboard[playerId] }] : [], biggestPayouts: bj.biggestPayouts }
    const merged = bjTable.mergeBoard(current, playerId, t.delta, t.payouts)
    const row = merged.leaderboard.find(r => r.playerId === playerId)
    const { playerId: ignoredId, name: ignoredName, ...stored } = row
    bj.leaderboard[playerId] = stored
    bj.biggestPayouts = merged.biggestPayouts
  }
  if (t.rig && !t.rig.used && playerId === 'kermie') {
    if (t.rig.kind === 'first') bj.rigUsed.kermie = false
    if (t.rig.kind === 'extra' && hasKermieExtraRigRecord(state)) bj.extraRigs[KERMIE_EXTRA_RIG_ID].usedAt = null
    if (t.rig.kind === 'third' && hasKermieThirdRigRecord(state)) bj.extraRigs[KERMIE_THIRD_RIG_ID].usedAt = null
  }
  if (t.delta && t.delta.rounds > 0) noteWager(state, 'blackjack', Number(t.delta.wagered) || 0)
  delete bj.tables[playerId]
  if (!bj.closedTables || typeof bj.closedTables !== 'object') bj.closedTables = {}
  bj.closedTables[playerId] = { id: t.id, closedAt: nowIso(), seq: t.seq, amount: t.chips }
  return t.chips
}

// Settle expired tables. Also return a player's table to the bank before another bank action.
const bjRecheck = new Map()
const bjMissingUntil = new Map()
async function bjAutoSettle(store, req, playerId = null, owner = null) {
  if (process.env.VERCEL_ENV !== 'production') return false
  const tables = store.state.blackjack && store.state.blackjack.tables
  if (!tables || typeof tables !== 'object') return false
  let closed = 0
  for (const pid of Object.keys(tables)) {
    const record = tables[pid]
    if (!record) continue
    const requested = pid === playerId
    if (!requested) {
      if (record.expiresAt > Date.now() && !record.frozen) continue
      const legacy = record.server !== 2 && record.server !== 3
      if (legacy && owner !== pid && record.expiresAt + BJ_LEGACY_GRACE_MS > Date.now()) continue
      if (record.server === 3 && owner !== pid && !record.frozen && (bjRecheck.get(record.id) || 0) > Date.now()) continue
    }
    if (bjMissingUntil.get(record.id) > Date.now()) continue
    let t
    try { t = await bjLatest(store, pid, req) } catch (err) {
      // A table whose live state is missing waits for Kermie's recovery instead of blocking the bank.
      if (!err || !err.bjMissing) throw err
      bjMissingUntil.set(record.id, Date.now() + 5 * 60 * 1000)
      if (bjMissingUntil.size > 100) for (const [k, v] of bjMissingUntil) if (v <= Date.now()) bjMissingUntil.delete(k)
      console.error('blackjack table missing:', pid)
      continue
    }
    if (!requested && !t.closing && !record.frozen && t.expiresAt > Date.now()) {
      if (record.server === 3) bjRecheck.set(record.id, Math.min(t.expiresAt, Date.now() + 10 * 60 * 1000))
      if (bjRecheck.size > 100) for (const [k, v] of bjRecheck) if (v <= Date.now()) bjRecheck.delete(k)
      continue
    }
    await bjFreeze(store, pid, t)
    bjApplyCashout(store.state, pid, t)
    bjRecheck.delete(record.id)
    closed++
  }
  if (!closed) {
    if (bjMigrated.get(store)) { await saveStore(store); bjMigrated.delete(store) }
    return false
  }
  await saveStore(store)
  bjMigrated.delete(store)
  return true
}

function bjSettleDue(state) {
  const tables = state.blackjack && state.blackjack.tables
  if (!tables || typeof tables !== 'object') return false
  const now = Date.now()
  return Object.values(tables).some((r) => {
    if (!r || (bjMissingUntil.get(r.id) || 0) > now) return false
    if (r.frozen && r.server === 3) return true
    if (r.expiresAt > now) return false
    if (!bjIsServer(r)) return r.expiresAt + BJ_LEGACY_GRACE_MS <= now
    return r.server !== 3 || (bjRecheck.get(r.id) || 0) <= now
  })
}

function bjStale(cookie, body, record, t) {
  return !cookie || cookie.v !== 2 || cookie.id !== record.id || cookie.seq !== t.seq ||
    body.tableId !== record.id || body.tableSeq !== t.seq
}
const bjIsServer = (record) => !!record && (record.server === 2 || record.server === 3)

// A client ahead of the state we read means our read lagged; retry on the flushed head.
function bjCheckLag(req, cookie, body, store, playerId) {
  if (req.stackForceFlush) return
  const bj = store.state.blackjack || {}
  const record = bj.tables && bj.tables[playerId]
  const closed = bj.closedTables && bj.closedTables[playerId]
  const id = (cookie && cookie.id) || body.tableId
  if (!id) return
  const seq = Math.max(cookie && Number.isSafeInteger(cookie.seq) ? cookie.seq : -1, Number.isSafeInteger(body.tableSeq) ? body.tableSeq : -1)
  if (record && record.id === id) {
    if (record.server === 2 && seq > record.seq) throw bankConflict('Bank read behind Blackjack table')
  } else if (!(closed && closed.id === id)) {
    throw bankConflict('Bank read behind Blackjack table')
  }
}

async function bjPlayAction(req, res, store, action, body, playerId) {
  const cookie = bjCookie(req, playerId)
  const record = store.state.blackjack && store.state.blackjack.tables && store.state.blackjack.tables[playerId]
  if (!record) return false
  if (!cookie) {
    send(res, 409, { ok: false, tableRefresh: true, error: 'Your table session is missing from this browser. Reopen the table to recover it.' })
    return true
  }
  const wasLegacy = !bjIsServer(record)
  const t = await bjLatest(store, playerId, req, 'cache')
  const current = store.state.blackjack.tables[playerId]
  const side = bjSideOf.get(t)
  if (t.closing) {
    bjApplyCashout(store.state, playerId, t)
    await saveStore(store)
    bjTable.clearCookie(res)
    send(res, 409, bjBankView(store, playerId, { ok: false, error: 'This table has already been cashed out.' }))
    return true
  }
  if (wasLegacy || bjStale(cookie, body, current, t)) {
    if (side && side.cached && !req.stackForceFlush) throw bankConflict('Recheck cached Blackjack table')
    if (wasLegacy) await saveStore(store)
    bjTable.setCookie(res, t)
    send(res, 409, bjView(t, { ok: false, error: 'Your table changed. The latest table is shown.' }))
    return true
  }
  const result = bjTable.play(t, action, body)
  if (!result.ok) {
    if (side && side.cached && !req.stackForceFlush) throw bankConflict('Recheck cached Blackjack table')
    send(res, result.status, bjView(t, { ok: false, error: result.error }))
    return true
  }
  await bjCommitTable(store, playerId, t)
  bjTable.setCookie(res, t)
  send(res, 200, bjView(t))
  return true
}

const BJ_TABLE_ACTIONS = new Set(['blackjack_open', 'blackjack_resume', 'blackjack_buyin', 'blackjack_topup', 'blackjack_cashout'])

async function bjBankAction(req, res, store, action, body, playerId) {
  const state = store.state
  const bj = bjEnsure(state)
  const account = state.accounts[playerId]
  const record = bj.tables[playerId]

  // blackjack_open is a pure read: no cash-out, no rig attach, no cookie writes, no saves.
  // The side effects it used to have live in blackjack_resume (and expired tables are also
  // returned by bjAutoSettle before other bank actions and on the public GET).
  if (action === 'blackjack_open') {
    if (record) {
      let t = null
      if (bjIsServer(record)) {
        t = await bjLatest(store, playerId, req)
      } else {
        // Legacy table: show the newest copy without migrating it (resume does the migration).
        const stored = bjTable.open(record.checkpoint)
        t = stored && stored.playerId === playerId && stored.id === record.id ? stored : null
        try {
          const backup = await bjReadBackup(playerId)
          for (const c of [backup.t]) {
            if (c && c.playerId === playerId && c.id === record.id) t = bjNewer(t, c)
          }
        } catch (err) {
          if (!t) throw err
        }
        const legacyCookie = bjCookie(req, playerId)
        if (legacyCookie && legacyCookie.v === 1 && legacyCookie.id === record.id) t = bjNewer(t, legacyCookie)
        if (t) t = JSON.parse(JSON.stringify(t))
      }
      if (!t) throw new StorageUnavailable('Blackjack table state invalid')
      if (t.expiresAt <= Date.now() || t.closing) {
        send(res, 200, bjBankView(store, playerId, { notice: 'Your table session expired. ' + Math.round(t.chips).toLocaleString('en-US') + ' SC will be returned to your bank.', expiredTable: true }))
        return
      }
      t.bankBalance = Math.round(account.cash)
      t.board = blackjackEngine.publicLeaderboard(bj)
      delete t.authNonce
      send(res, 200, bjView(t))
      return
    }
    const legacy = bj.games[playerId]
    if (bjTable.playable(legacy)) {
      send(res, 200, bjBankView(store, playerId, { game: blackjackEngine.publicGame(legacy, Math.round(account.cash)), legacy: true }))
      return
    }
    send(res, 200, bjBankView(store, playerId))
    return
  }

  if (action === 'blackjack_resume' || action === 'blackjack_status') {
    if (record) {
      let t = await bjLatest(store, playerId, req)
      if (t.expiresAt <= Date.now() || t.closing) {
        await bjFreeze(store, playerId, t)
        const amount = bjApplyCashout(state, playerId, t)
        await saveStore(store)
        bjTable.clearCookie(res)
        send(res, 200, bjBankView(store, playerId, { notice: 'Your table session expired. ' + amount.toLocaleString('en-US') + ' SC was returned to your bank.' }))
        return
      }
      if (bjMigrated.get(store)) {
        await saveStore(store)
        bjMigrated.delete(store)
        t = await bjLatest(store, playerId, req)
      }
      await bjPinTable(store, playerId, t)
      // Kermie already seated with no unused rig: hand him the third credit for his next deal.
      if (playerId === 'kermie' && (!t.rig || t.rig.used)) {
        grantKermieThirdRig(state)
        const live = bj.tables[playerId]
        if (kermieThirdRigAvailable(state.blackjack) && !kermieExtraRigAvailable(state.blackjack)) {
          state.blackjack.extraRigs[KERMIE_THIRD_RIG_ID].usedAt = nowIso()
          if (live.server === 3) {
            live.thirdGrant = true
            await saveStore(store)
            bjApplyFunding(live, t)
            t.seq += 1
            await bjCommitTable(store, playerId, t)
          } else {
            t.rig = { kind: 'third', used: false, hidePayout: true }
            t.seq += 1
            bjStoreTable(state, playerId, t)
            await saveStore(store)
          }
        }
      }
      bjTable.setCookie(res, t)
      send(res, 200, bjView(t))
      return
    }
    if (cookieValue(req, bjTable.COOKIE)) bjTable.clearCookie(res)
    if (grantKermieExtraRig(state) || grantKermieThirdRig(state)) await saveStore(store)
    const legacy = bj.games[playerId]
    if (bjTable.playable(legacy)) {
      send(res, 200, bjBankView(store, playerId, { game: blackjackEngine.publicGame(legacy, Math.round(account.cash)), legacy: true }))
      return
    }
    send(res, 200, bjBankView(store, playerId))
    return
  }

  if (action === 'blackjack_buyin') {
    if (record) {
      const t = await bjLatest(store, playerId, req)
      if (t.closing) {
        const amount = bjApplyCashout(state, playerId, t)
        await saveStore(store)
        bjTable.clearCookie(res)
        send(res, 409, bjBankView(store, playerId, { ok: false, error: 'Your last table was cashed out for ' + amount.toLocaleString('en-US') + ' SC. Buy in again.' }))
        return
      }
      if (bjMigrated.get(store)) await saveStore(store)
      bjTable.setCookie(res, t)
      send(res, 409, bjView(t, { ok: false, error: 'You already have chips at this table.' }))
      return
    }
    if (bjTable.playable(bj.games[playerId])) {
      send(res, 400, bjBankView(store, playerId, { ok: false, error: 'Finish your previous hand first.', legacy: true, game: blackjackEngine.publicGame(bj.games[playerId], Math.round(account.cash)) }))
      return
    }
    const amount = Number(body.amount)
    const balance = Math.round(account.cash)
    if (!Number.isSafeInteger(amount) || amount < 10) {
      send(res, 400, { ok: false, error: 'Buy-in must be a whole amount of at least 10 SC.' })
      return
    }
    if (amount > balance) {
      send(res, 400, { ok: false, error: 'Not enough Stack Cash for this buy-in.' })
      return
    }
    grantKermieExtraRig(state)
    grantKermieThirdRig(state)
    const bj2 = bjEnsure(state)
    let rig = null
    if (playerId === 'kermie' && !bj2.rigUsed.kermie) {
      rig = { kind: 'first', used: false }
      bj2.rigUsed.kermie = true
    } else if (playerId === 'kermie' && kermieExtraRigAvailable(bj2)) {
      rig = { kind: 'extra', used: false }
      bj2.extraRigs[KERMIE_EXTRA_RIG_ID].usedAt = nowIso()
    } else if (playerId === 'kermie' && kermieThirdRigAvailable(bj2)) {
      rig = { kind: 'third', used: false, hidePayout: true }
      bj2.extraRigs[KERMIE_THIRD_RIG_ID].usedAt = nowIso()
    }
    account.cash = balance - amount
    account.updatedAt = nowIso()
    const t = bjTable.create({
      playerId, amount, bankBalance: account.cash,
      rig,
      board: blackjackEngine.publicLeaderboard(bj2),
      stats: bj2.stats[playerId] ? { ...bj2.stats[playerId] } : null,
    })
    bjStoreTable(state, playerId, t)
    await saveStore(store)
    try { await bjPinTable(store, playerId, t) } catch (err) {
      // The buy-in is committed; the next resume pins the table instead of replaying the buy-in.
      console.error('blackjack table pin deferred:', err && err.message)
    }
    bjTable.setCookie(res, t)
    send(res, 200, bjView(t))
    return
  }

  if (action === 'blackjack_topup' || action === 'blackjack_cashout') {
    const cookie = bjCookie(req, playerId)
    if (!record) {
      bjTable.clearCookie(res)
      send(res, 409, bjBankView(store, playerId, { ok: false, error: 'This table has already been cashed out.' }))
      return
    }
    const wasLegacy = !bjIsServer(record)
    const t = await bjLatest(store, playerId, req)
    const live = bj.tables[playerId]
    if (t.closing) {
      const amount = bjApplyCashout(state, playerId, t)
      await saveStore(store)
      bjTable.clearCookie(res)
      if (action === 'blackjack_cashout' && body.tableId === t.id) send(res, 200, bjBankView(store, playerId, { notice: 'Cashed out ' + amount.toLocaleString('en-US') + ' SC to your bank.', cashedOut: amount }))
      else send(res, 409, bjBankView(store, playerId, { ok: false, error: 'This table has already been cashed out.' }))
      return
    }
    // Leaving the page always returns the server's own balance for this same table.
    const leaving = action === 'blackjack_cashout' && body.leave === true && body.tableId === record.id && (!wasLegacy || (cookie && cookie.id === record.id))
    const reserved = action === 'blackjack_topup' && req.stackTopup && req.stackTopup.id === t.id && req.stackTopup.seq === t.seq
    if (!leaving && !reserved && (wasLegacy || bjStale(cookie, body, live, t))) {
      if (wasLegacy) await saveStore(store)
      bjTable.setCookie(res, t)
      send(res, 409, bjView(t, { ok: false, error: 'Your table was behind. The latest table has been restored; try again.' }))
      return
    }

    if (action === 'blackjack_topup') {
      if (t.expiresAt <= Date.now()) {
        send(res, 409, bjView(t, { ok: false, error: 'Your table session expired. Cash out to return your chips.' }))
        return
      }
      const amount = Number(body.amount)
      const balance = Math.round(account.cash)
      if (!Number.isSafeInteger(amount) || amount < 10 || amount > balance) {
        if (reserved) bjTable.setCookie(res, t)
        send(res, 400, bjView(t, { ok: false, error: 'Enter a top-up of at least 10 SC, up to your bank balance.' }))
        return
      }
      if (live.server === 3) {
        // Claim the next sequence on the table first; the chips arrive only once the bank commits.
        if (!reserved) {
          t.seq += 1
          t.updatedAt = Date.now()
          t.expiresAt = t.updatedAt + bjTable.IDLE_MS
          await bjSideSave(bjSideOf.get(t), playerId, t, false)
          req.stackTopup = { id: t.id, seq: t.seq }
        }
        account.cash = balance - amount
        account.updatedAt = nowIso()
        live.funded = (Number(live.funded) || 0) + amount
        live.touchAt = Date.now()
        live.written = true
        await saveStore(store)
        bjApplyFunding(live, t)
        t.bankBalance = account.cash
        bjTable.setCookie(res, t)
        send(res, 200, bjView(t))
        return
      }
      account.cash = balance - amount
      account.updatedAt = nowIso()
      t.chips += amount
      t.buyIn += amount
      t.bankBalance = account.cash
      t.seq += 1
      t.updatedAt = Date.now()
      t.expiresAt = t.updatedAt + bjTable.IDLE_MS
      bjStoreTable(state, playerId, t)
      await saveStore(store)
      bjTable.setCookie(res, t)
      send(res, 200, bjView(t))
      return
    }

    if (bjTable.playable(t.game) && t.expiresAt > Date.now() && body.leave !== true) {
      send(res, 400, bjView(t, { ok: false, error: 'Finish your current hand before cashing out.' }))
      return
    }
    await bjFreeze(store, playerId, t)
    const amount = bjApplyCashout(state, playerId, t)
    await saveStore(store)
    bjTable.clearCookie(res)
    send(res, 200, bjBankView(store, playerId, { notice: 'Cashed out ' + amount.toLocaleString('en-US') + ' SC to your bank.', cashedOut: amount }))
  }
}

// Extends a remembered session that was last refreshed over 12 hours ago.
// A failed refresh never blocks the request; the current session stays valid until its expiry.
async function slideSession(store, playerId, claims) {
  if (!claims || devices.kindOf(claims.nonce) !== 'remember') return null
  if (!devices.slideDue(devices.find(store.secrets[playerId], claims.nonce))) return null
  try {
    for (let i = 0; i < 2; i++) {
      const target = i === 0 ? store : await loadStore(true, true)
      const row = devices.find(target.secrets[playerId], claims.nonce)
      if (!row) return null
      if (!devices.slideDue(row)) {
        return Date.now() - claims.issuedAt >= devices.SLIDE_AFTER_MS ? signSession(playerId, claims.nonce, row.at) : null
      }
      const now = Date.now()
      devices.slide(row, now)
      try {
        await saveStore(target)
        return signSession(playerId, claims.nonce, now)
      } catch (err) {
        if (!(err && err.conflict)) throw err
      }
    }
  } catch (err) {
    console.error('session refresh failed:', err && err.message)
  }
  return null
}

// ---- All-time wager totals (see wager-totals.js) ----
const wagerOrigins = new WeakMap()
let wagerCache = null
let wagerPending = null
function noteWager(state, category, amount) {
  wagerTotals.add(state, category, amount, () => {
    const origin = wagerOrigins.get(state)
    return origin ? JSON.parse(origin).state : state
  }, CASE_CATALOG)
}
function isWagerTotalsRead(req) {
  if (req.query && req.query.action === 'wager_totals') return true
  const url = typeof req.url === 'string' ? req.url : ''
  const q = url.indexOf('?')
  return q >= 0 && new URLSearchParams(url.slice(q + 1)).get('action') === 'wager_totals'
}
// Live wagers on Blackjack tables that have not been cashed out yet.
async function openBlackjackWagers(state) {
  const tables = isObj(state.blackjack && state.blackjack.tables) ? state.blackjack.tables : {}
  const rows = Object.entries(tables).filter(([, r]) => r && r.id)
  if (!rows.length) return 0
  let side = {}
  if (rows.some(([, r]) => r.server === 3)) {
    try { side = bjSideParse(await otherRead(BJ_SIDE_API, BJ_SIDE_FILE)).doc.tables || {} } catch (err) {
      console.error('wager totals: blackjack tables unavailable:', err && err.message)
      if (bjSideCache) side = JSON.parse(bjSideCache.text).tables || {}
    }
  }
  let total = 0
  for (const [pid, record] of rows) {
    try {
      let t = bjTable.open(record.checkpoint)
      const row = record.server === 3 ? side[pid] : null
      if (row && row.id === record.id) {
        const live = bjTable.open(row.state)
        if (live && live.id === record.id && (!t || live.seq >= t.seq)) t = live
      }
      if (t && t.id === record.id && t.playerId === pid) total += wagerTotals.tableStake(t)
    } catch {}
  }
  return total
}
// Read-only aggregate. Never writes the bank and never decrypts its secrets.
async function readWagerTotals() {
  if (wagerCache && Date.now() - wagerCache.at < 8000) return wagerCache.body
  if (wagerPending) return wagerPending
  wagerPending = (async () => {
    const r = await driveRead()
    if (r.status === 404) throw new StorageUnavailable('Bank file missing')
    let parsed
    try { parsed = JSON.parse(r.text) } catch { throw new StorageUnavailable('Bank file unreadable') }
    if (latestBank && (Number(parsed && parsed.bankVersion) || 0) < latestBank.version) parsed = JSON.parse(latestBank.text)
    const state = parsed && parsed.state
    if (!state || !state.accounts || !Array.isArray(state.bets)) throw new StorageUnavailable('Drive contents invalid')
    const base = wagerTotals.stored(state) || wagerTotals.seed(state, CASE_CATALOG)
    const body = wagerTotals.view(base, await openBlackjackWagers(state))
    wagerCache = { at: Date.now(), body }
    return body
  })()
  try { return await wagerPending } finally { wagerPending = null }
}


// ---- Rod ranks migration (production only, runs once): seed past catches + refund retired lines. ----
function rodMigrationDue(state) {
  if (!state || typeof state !== 'object') return false
  const seeded = state.rodRanks && typeof state.rodRanks === 'object' && state.rodRanks.seededAt
  const refunded = state.rodLineRefund && state.rodLineRefund.done === true
  return !seeded || !refunded
}
async function readFishingDocForSeed() {
  try {
    const r = await otherReadFresh('https://api.vercel.com/v1/drives/the-stack-flappy/fs', '/stack-fishing.json')
    if (r.status === 404) return {}
    const parsed = JSON.parse(r.text)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return null
  }
}
async function runRodMigration(store) {
  if (process.env.VERCEL_ENV !== 'production') return false
  let changed = false
  const now = nowIso()
  if (!(store.state.rodRanks && store.state.rodRanks.seededAt)) {
    const doc = await readFishingDocForSeed()
    // If the fishing file can't be read right now, wait for a later request rather than under-credit.
    if (doc) changed = rodRanks.seedLedger(store.state, doc, now) || changed
  }
  if (!(store.state.rodLineRefund && store.state.rodLineRefund.done === true)) {
    const out = rodRanks.applyLineRefund(store.state, now)
    if (out.applied) {
      changed = true
      console.log('rod line refunds:', JSON.stringify(out.refunds))
    }
  }
  if (changed) await saveStore(store)
  return changed
}
// Current rod rank for a player. Before the seed, fall back to provable history.
function rodRankFor(state, playerId) {
  if (state.rodRanks && state.rodRanks.seededAt) return rodRanks.rankView(rodRanks.catchesOf(state, playerId))
  const { counts } = rodRanks.historyCounts(state, null)
  return rodRanks.rankView(counts[playerId] || 0)
}
function rodIndexForCast(state, playerId) {
  return rodRankFor(state, playerId).index
}

async function handleStackmarketBank(req, res) {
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
      if (isWagerTotalsRead(req)) {
        const totals = await readWagerTotals()
        send(res, 200, totals)
        return
      }
      let body = cachedGet()
      res.setHeader('X-Stack-Store', body ? 'memory' : 'drive')
      if (!body) {
        const ctxGet = bankRequestContext.getStore()
        let store = await loadStore(!!(ctxGet && ctxGet.forceFlush))
        // GET side effects run against the confirmed head and commit with the conditional write.
        const dueWork = (s) => hasLegacyLocks(s.secrets) || dailyCashStatus(s.state).due || (process.env.VERCEL_ENV === 'production' && (
          !hasKermieExtraRigRecord(s.state) || !hasKermieThirdRigRecord(s.state) || bjSettleDue(s.state) || rodMigrationDue(s.state)))
        if (dueWork(store)) {
          store = await loadStore(true, true)
          store = await accrueDailyCash(store, true)
          if (scrubLegacyLocks(store.secrets)) { await saveStore(store); store = await loadStore(true, true) }
          if (process.env.VERCEL_ENV === 'production' && rodMigrationDue(store.state)) {
            try {
              if (await runRodMigration(store)) store = await loadStore(true, true)
            } catch (err) {
              if (err && err.conflict) throw err
              console.error('rod rank migration failed:', err && err.message)
              store = await loadStore(true, true)
            }
          }
          if (process.env.VERCEL_ENV === 'production') {
            const grantedExtra = grantKermieExtraRig(store.state)
            const grantedThird = grantKermieThirdRig(store.state)
            if (grantedExtra || grantedThird) { await saveStore(store); store = await loadStore(true, true) }
          }
          try {
            await bjAutoSettle(store, null, null, null)
          } catch (err) {
            if (err && err.conflict) throw err
            console.error('expired blackjack settlement failed:', err && err.message)
            store = await loadStore(true, true)
          }
        }
        body = publicState(store.state, store.secrets)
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
    if (!adminSecretOk(req) && !originAllowed(req)) {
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
    if (action === 'session') {
      const cookieTok = cookieValue(req, SESSION_COOKIE_NAME)
      if (!cookieTok) {
        send(res, 200, { ok: true, authenticated: false, playerId: null })
        return
      }
      if (!signedSessionPlayer(cookieTok)) {
        clearSessionCookie(res)
        send(res, 200, { ok: true, authenticated: false, playerId: null })
        return
      }
      const claims = sessionClaims(cookieTok)
      const device = devices.kindOf(claims.nonce)
      let readOnlyStore = await loadStore(false)
      let authPid = parseSessionPlayer(readOnlyStore.secrets, cookieTok)
      if (!authPid && device && Date.now() - claims.issuedAt < 120000) {
        // A session issued moments ago on another instance may not be visible in a lagging read.
        readOnlyStore = await loadStore(true, true)
        authPid = parseSessionPlayer(readOnlyStore.secrets, cookieTok)
      }
      if (!authPid) {
        clearSessionCookie(res)
        send(res, 200, { ok: true, authenticated: false, playerId: null })
        return
      }
      if (device === 'remember') {
        const slid = await slideSession(readOnlyStore, authPid, claims)
        if (slid) setSessionCookie(res, slid)
      }
      const authPlayer = rosterById(authPid)
      send(res, 200, { ok: true, authenticated: true, playerId: authPid, player: authPlayer ? authPlayer.name : authPid, remembered: device === 'remember' })
      return
    }

    // Ends this browser's session. Harmless when there is none left, so a stale cookie still clears.
    if (action === 'sign_out' && (body.pin === undefined || body.pin === '' || body.pin === null)) {
      const cookieTok = cookieValue(req, SESSION_COOKIE_NAME)
      const pid = signedSessionPlayer(cookieTok)
      if (!pid) {
        clearSessionCookie(res)
        send(res, 200, { ok: true, authenticated: false, playerId: null })
        return
      }
      const out = await loadStore(true)
      if (!verifySession(out.secrets, pid, cookieTok)) {
        if (!req.stackForceFlush && Date.now() - sessionClaims(cookieTok).issuedAt < 120000) throw bankConflict('Bank read behind session')
        clearSessionCookie(res)
        send(res, 200, { ok: true, authenticated: false, playerId: null })
        return
      }
      const secret = out.secrets[pid]
      const claims = sessionClaims(cookieTok)
      if (devices.kindOf(claims.nonce)) devices.revoke(secret, claims.nonce)
      else secret.nonce = null
      await saveStore(out)
      await bjNoteRevocation(out, pid)
      // Browsers signed in before the known-browser cookie existed pick one up here.
      if (devices.kindOf(claims.nonce) !== 'short' && !cookieValue(req, TRUST_COOKIE_NAME)) setKnownBrowser(req, res, pid, secret, true)
      clearSessionCookie(res)
      send(res, 200, { ok: true, authenticated: false, playerId: null })
      return
    }

    // Server clock at the moment this request arrived (before any Drive latency or conflict retries).
    // Server clock at request arrival (captured before body read, auth or Drive I/O). A body that
    // trickles in slowly is timed at its last byte so a claim can't be written after a reveal.
    const arrivedAt = typeof req.stackReceivedAt === 'number' ? req.stackReceivedAt : Date.now()
    const bodyAt = typeof req.stackBodyAt === 'number' ? req.stackBodyAt : arrivedAt
    const requestTime = bodyAt - arrivedAt > CRASH_BODY_SLACK_MS ? bodyAt : arrivedAt
    if (BLACKJACK_ACTIONS.has(action) && process.env.VERCEL_ENV !== 'production') {
      send(res, 404, { ok: false, error: 'StackJack real-cash play is production only' })
      return
    }
    let playerId = typeof body.playerId === 'string' ? body.playerId : ''
    const sessionCookieIn = cookieValue(req, SESSION_COOKIE_NAME)
    const signedPid = signedSessionPlayer(sessionCookieIn)
    if (action === 'blackjack_open' || action === 'blackjack_resume' || (action === 'sign_out_everywhere' && !playerId)) {
      playerId = signedPid || ''
      if (!playerId) {
        send(res, 401, { ok: false, error: 'Enter your PIN' })
        return
      }
    }
    const player = rosterById(playerId)

    // Turn away requests that can't authenticate before touching storage.
    const isAdminAction = ADMIN_ACTIONS.has(action)
    if (isAdminAction) {
      if (!adminSecretOk(req)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
    } else if (!PLAYER_ACTIONS.has(action)) {
      const known = ['settle_bet', 'settle_market', 'delete_bet', 'cancel_bet', 'paste_slip', 'create_board', 'delete_board', 'add_player', 'remove_player', 'add_bettor', 'reset_bank', 'monthly_drop', 'clear_board', 'crash_bust']
      if (known.includes(action) || action.startsWith('admin_')) { send(res, 403, { ok: false, error: 'Admin only' }); return }
      send(res, 400, { ok: false, error: 'Unknown action' }); return
    } else {
      const sentPin = typeof body.pin === 'string' ? body.pin : ''
      if (action === 'claim' || action === 'unlock') {
        if (!player || !PIN_RE.test(sentPin)) { send(res, 400, { ok: false, error: 'Player and PIN are required' }); return }
        if (action === 'claim' && !validClaimShape(body.claimCode)) { send(res, 403, { ok: false, error: 'A one-time claim code from Kermie is required to claim this bank.' }); return }
      } else {
        if (!player) { send(res, 400, { ok: false, error: 'Unknown player' }); return }
        // PINs are only accepted by unlock and claim; every other action needs the session cookie.
        if ((body.pin !== undefined && body.pin !== '' && body.pin !== null) || signedPid !== playerId) {
          send(res, 401, { ok: false, error: 'Enter your PIN', signInRequired: true }); return
        }
      }
      if (sentPin && !req.stackPinCounted) {
        req.stackPinCounted = true
        if (pinGateLimited(req)) { send(res, 429, { ok: false, error: 'Too many PIN attempts. Try again later.' }); return }
      }
    }

    const isBjPlay = process.env.VERCEL_ENV === 'production' && bjTable.PLAY_ACTIONS.has(action)
    const ctx = bankRequestContext.getStore()
    // Fetch table state alongside the bank so the session check doesn't add a round trip.
    if (ctx && !ctx.forceFlush && process.env.VERCEL_ENV === 'production' && BLACKJACK_ACTIONS.has(action) && action !== 'blackjack_buyin' &&
        !(isBjPlay && bjSideCache && Date.now() - bjSideCache.at < 60000)) {
      const known = latestBank ? JSON.parse(latestBank.text).state?.blackjack?.tables?.[playerId] : null
      if (!latestBank || (known && known.server === 3)) {
        ctx.sideRead = otherRead(BJ_SIDE_API, BJ_SIDE_FILE)
        ctx.sideRead.catch(() => {})
      }
    }
    if (BLACKJACK_ACTIONS.has(action) && typeof body.tableId === 'string' && Number.isSafeInteger(body.tableSeq)) req.stackBjSeq = { id: body.tableId, seq: body.tableSeq }
    let store = await loadStore(true)
    if (process.env.VERCEL_ENV === 'production' && player && signedPid === playerId && BLACKJACK_ACTIONS.has(action) && action !== 'blackjack_open' && action !== 'blackjack_resume' && action !== 'blackjack_buyin') {
      const c = bjCookie(req, playerId)
      if (c || action === 'blackjack_cashout' || action === 'blackjack_topup') bjCheckLag(req, c, body, store, playerId)
    }
    // Credit before balance-changing actions. PIN, claim, lock and deleted actions are left as-is.
    const dailyPost = PLAYER_ACTIONS.has(action)
      ? !['claim', 'unlock', 'lock', 'sign_out', 'sign_out_everywhere', 'blackjack_open'].includes(action) && !isBjPlay
      : ['admin_reprice_pools', 'admin_settle_market', 'admin_adjust_balance', 'admin_sync_performance_payouts', 'admin_award_performance_payout'].includes(action) && adminSecretOk(req)
    if (!isAdminAction && action !== 'claim' && action !== 'unlock' && !verifySession(store.secrets, playerId, sessionCookieIn)) {
      if (!req.stackForceFlush) throw bankConflict('Bank read behind session')
      send(res, 401, { ok: false, error: 'Enter your PIN' }); return
    }
    if (!isAdminAction && ctx && !['claim', 'unlock', 'lock', 'sign_out', 'sign_out_everywhere', 'blackjack_open'].includes(action)) {
      const claims = sessionClaims(sessionCookieIn)
      if (claims && devices.kindOf(claims.nonce) === 'remember' && devices.slideDue(devices.find(store.secrets[playerId], claims.nonce))) {
        const slid = await slideSession(store, playerId, claims)
        if (slid) ctx.slide = slid
        // Continue on the state that is now stored.
        store = await loadStore(true)
        if (!verifySession(store.secrets, playerId, sessionCookieIn)) {
          ctx.slide = null
          if (!req.stackForceFlush) throw bankConflict('Bank read behind session')
          send(res, 401, { ok: false, error: 'Enter your PIN' }); return
        }
      }
    }
    if (dailyPost && dailyCashStatus(store.state).due) {
      store = await accrueDailyCash(store, true)
    }
    const state = store.state
    const secrets = store.secrets

    if (action === 'claim' || action === 'unlock') {
      const pin = body.pin
      if (action === 'claim') {
        if (ipLocked(secrets, req)) { send(res, 429, { ok: false, error: 'Too many attempts from this connection. Try again later.' }); return }
        if (secrets[playerId]) {
          send(res, 409, { ok: false, error: 'Bank already claimed' })
          return
        }
        const claim = claimRecord(secrets, playerId)
        if (!claim) {
          // A newly issued code may not be visible in a lagging read yet.
          if (!req.stackClaimRetried) { req.stackClaimRetried = true; throw bankConflict('Confirm claim code') }
          send(res, 403, { ok: false, error: 'That claim code is invalid or expired. Ask Kermie for a new one.' })
          return
        }
        if (!safeEqual(claim.hash, claimHash(playerId, claim.salt, body.claimCode))) {
          registerIpFailure(secrets, req)
          await saveStore(store)
          if (ipLocked(secrets, req)) { send(res, 429, { ok: false, error: 'Too many attempts from this connection. Try again later.' }); return }
          send(res, 403, { ok: false, error: 'That claim code is invalid or expired. Ask Kermie for a new one.' })
          return
        }
        delete secrets.__claims[playerId]
        const salt = crypto.randomBytes(16).toString('hex')
        secrets[playerId] = { pinSalt: salt, pinHash: hashPin(pin, salt), nonce: null, failedAttempts: 0, lockedUntil: null }
        state.accounts[playerId] = { ...(state.accounts[playerId] ?? freshAccount(player)), claimed: true, updatedAt: nowIso() }
        let token
        if (typeof body.remember === 'boolean') {
          secrets[playerId].nonce = crypto.randomBytes(12).toString('hex')
          token = startDeviceSession(secrets, playerId, body.remember, sessionCookieIn)
        } else token = issueToken(secrets, playerId)
        await saveStore(store)
        await bjNoteReplaced(store, sessionCookieIn, playerId)
        setSessionCookie(res, token)
        setKnownBrowser(req, res, playerId, secrets[playerId], body.remember !== false)
        send(res, 200, { ok: true, authenticated: true, playerId, state: publicState(state, secrets) })
        return
      }

      const failed = await checkPin(req, store, playerId, pin)
      if (failed) { send(res, failed.status, { ok: false, error: failed.error }); return }
      const secret = secrets[playerId]
      if (!secret.nonce) secret.nonce = crypto.randomBytes(12).toString('hex')
      clearPinFailures(secret, req)
      // Commit every accepted PIN attempt against the bank we checked, so a guess made against
      // state that has since changed is retried (and a concurrent lockout is honored).
      secret.pinChecks = (Number(secret.pinChecks) || 0) + 1
      const token = typeof body.remember === 'boolean'
        ? startDeviceSession(secrets, playerId, body.remember, sessionCookieIn)
        : signSession(playerId, secret.nonce, Date.now())
      await saveStore(store)
      if (typeof body.remember === 'boolean') await bjNoteReplaced(store, sessionCookieIn, playerId)
      setKnownBrowser(req, res, playerId, secret, body.remember !== false)
      if (body.compact === true) {
        if (body.openBlackjack === true && process.env.VERCEL_ENV === 'production') {
          let loginStore = store
          if (dailyCashStatus(store.state).due) loginStore = await accrueDailyCash(store, true)
          await bjAutoSettle(loginStore, req, null, playerId)
          const wrapped = {
            get headersSent() { return res.headersSent },
            setHeader: (k, v) => res.setHeader(k, v),
            getHeader: (k) => typeof res.getHeader === 'function' ? res.getHeader(k) : undefined,
            set statusCode(v) { res.statusCode = v },
            get statusCode() { return res.statusCode },
            end(text) {
              const data = JSON.parse(text)
              const ok = res.statusCode >= 200 && res.statusCode < 300
              res.statusCode = 200
              res.end(JSON.stringify({ ok: true, authenticated: true, playerId, blackjack: ok ? data : null }))
            },
          }
          wrapped.end = ((orig) => (text) => { setSessionCookie(res, token); orig.call(wrapped, text) })(wrapped.end)
          try { await bjBankAction(req, wrapped, loginStore, 'blackjack_resume', {}, playerId) } catch (err) {
            if (!err || !err.bjMissing || res.headersSent) throw err
            res.statusCode = 409
            wrapped.end('{}')
          }
          return
        }
        setSessionCookie(res, token)
        send(res, 200, { ok: true, authenticated: true, playerId })
        return
      }
      setSessionCookie(res, token)
      send(res, 200, { ok: true, authenticated: true, playerId, state: publicState(state, secrets) })
      return
    }

    if (action === 'admin_reprice_pools') {
      if (!adminSecretOk(req)) {
        send(res, 401, { ok: false, error: 'Unauthorized' })
        return
      }
      const adminBoardId = typeof body.boardId === 'string' && body.boardId ? body.boardId : 'the-stack'
      const adminBoard = state.boards.find((row) => row.id === adminBoardId)
      if (!adminBoard) {
        send(res, 404, { ok: false, error: 'Board not found' })
        return
      }
      const incoming = body.pools
      if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
        send(res, 400, { ok: false, error: 'pools object required' })
        return
      }
      ensureSettledMarkets(state)
      const entries = Object.entries(incoming)
      if (entries.length === 0) {
        send(res, 400, { ok: false, error: 'No markets specified' })
        return
      }
      const validated = {}
      for (const [marketId, sidePools] of entries) {
        const market = marketOf(marketId)
        if (!market) {
          send(res, 400, { ok: false, error: `Unknown market: ${marketId}` })
          return
        }
        if (adminBoard.settledMarkets[market.id]) {
          send(res, 409, { ok: false, error: `Market already settled: ${market.id}` })
          return
        }
        if (!sidePools || typeof sidePools !== 'object' || Array.isArray(sidePools)) {
          send(res, 400, { ok: false, error: `Invalid pool for ${market.id}` })
          return
        }
        const sideKeys = Object.keys(sidePools)
        if (sideKeys.length !== market.sides.length || !market.sides.every((s) => Object.prototype.hasOwnProperty.call(sidePools, s))) {
          send(res, 400, { ok: false, error: `Sides mismatch for ${market.id}` })
          return
        }
        const cleanPool = {}
        for (const s of market.sides) {
          const val = sidePools[s]
          if (typeof val !== 'number' || !Number.isInteger(val) || val < 1 || val > 1000000) {
            send(res, 400, { ok: false, error: `Invalid pool value for ${market.id}.${s}` })
            return
          }
          cleanPool[s] = val
        }
        validated[market.id] = cleanPool
      }
      if (!adminBoard.pools || typeof adminBoard.pools !== 'object') adminBoard.pools = {}
      for (const [marketId, cleanPool] of Object.entries(validated)) {
        adminBoard.pools[marketId] = cleanPool
      }
      await saveStore(store)
      send(res, 200, { ok: true, boardId: adminBoard.id, updated: Object.keys(validated), state: publicState(state, secrets) })
      return
    }

    if (action === 'admin_settle_market') {
      if (!adminSecretOk(req)) {
        send(res, 401, { ok: false, error: 'Unauthorized' })
        return
      }
      const adminBoardId = typeof body.boardId === 'string' && body.boardId ? body.boardId : 'the-stack'
      const adminBoard = state.boards.find((row) => row.id === adminBoardId)
      const market = marketOf(body.marketId)
      const winningSide = typeof body.winningSide === 'string' ? body.winningSide : ''
      if (!adminBoard) {
        send(res, 404, { ok: false, error: 'Board not found' })
        return
      }
      if (!market || !(market.sides.includes(winningSide) || (winningSide === VOID_SIDE && market.voidable))) {
        send(res, 400, { ok: false, error: 'Invalid market' })
        return
      }
      ensureSettledMarkets(state)
      if (adminBoard.settledMarkets[market.id]) {
        send(res, 409, { ok: false, error: 'Market already paid out', settled: adminBoard.settledMarkets[market.id], state: publicState(state, secrets) })
        return
      }
      const settled = settleMarketOnBoard(state, adminBoard, market, winningSide)
      await saveStore(store)
      send(res, 200, { ok: true, marketId: market.id, settled, state: publicState(state, secrets) })
      return
    }

    if (action === 'admin_adjust_balance') {
      if (!adminSecretOk(req)) {
        send(res, 401, { ok: false, error: 'Unauthorized' })
        return
      }
      if (!player) {
        send(res, 400, { ok: false, error: 'Unknown player' })
        return
      }
      const delta = body.delta
      if (typeof delta !== 'number' || !Number.isInteger(delta) || Math.abs(delta) > 100000000) {
        send(res, 400, { ok: false, error: 'delta must be an integer' })
        return
      }
      // Optional idempotency key for one-time admin grants.
      const adjustmentId = body.adjustmentId
      if (adjustmentId !== undefined && (typeof adjustmentId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(adjustmentId))) {
        send(res, 400, { ok: false, error: 'Invalid adjustmentId' })
        return
      }
      const adjustmentKey = adjustmentId !== undefined ? adjustmentId + ':' + playerId : null
      if (adjustmentKey && state.adminAdjustments && Object.prototype.hasOwnProperty.call(state.adminAdjustments, adjustmentKey)) {
        send(res, 200, { ok: true, duplicate: true, playerId, balance: state.accounts[playerId].cash, state: publicState(state, secrets) })
        return
      }
      const target = state.accounts[playerId] ?? (state.accounts[playerId] = freshAccount(player))
      target.cash = Math.max(0, Math.round(target.cash + delta))
      target.granted = Math.max(0, Math.round((target.granted ?? 0) + delta))
      target.updatedAt = nowIso()
      if (adjustmentKey) {
        if (!state.adminAdjustments || typeof state.adminAdjustments !== 'object') state.adminAdjustments = {}
        state.adminAdjustments[adjustmentKey] = { delta, at: target.updatedAt }
      }
      await saveStore(store)
      send(res, 200, { ok: true, playerId, balance: target.cash, state: publicState(state, secrets) })
      return
    }

    if (action === 'admin_reset_pin') {
      if (!adminSecretOk(req)) {
        send(res, 401, { ok: false, error: 'Unauthorized' })
        return
      }
      if (!player) {
        send(res, 400, { ok: false, error: 'Unknown player' })
        return
      }
      devices.revokeAll(secrets[playerId])
      delete secrets[playerId]
      if (state.accounts[playerId]) {
        state.accounts[playerId].claimed = false
        state.accounts[playerId].updatedAt = nowIso()
      }
      // The bank stays closed until this one-time claim code is used.
      const issued = issueClaimCode(secrets, playerId)
      // Any in-flight Neon Rocket round stays as-is; balance, bets and boards are untouched.
      await saveStore(store)
      await bjNoteRevocation(store, playerId)
      send(res, 200, { ok: true, playerId, ...issued, state: publicState(state, secrets) })
      return
    }

    if (action === 'admin_issue_claim_code') {
      if (!adminSecretOk(req)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      if (!player) { send(res, 400, { ok: false, error: 'Unknown player' }); return }
      if (secrets[playerId]) { send(res, 409, { ok: false, error: 'Bank already claimed. Use admin_reset_pin to issue a new claim code.' }); return }
      const issued = issueClaimCode(secrets, playerId)
      await saveStore(store)
      send(res, 200, { ok: true, playerId, ...issued })
      return
    }

    if (action === 'admin_lock_bank') {
      if (!adminSecretOk(req)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      if (!player || !secrets[playerId]) { send(res, 400, { ok: false, error: 'Unknown or unclaimed player' }); return }
      secrets[playerId].adminLocked = nowIso()
      secrets[playerId].nonce = null
      devices.revokeAll(secrets[playerId])
      resetKnownBrowsers(secrets[playerId])
      await saveStore(store)
      await bjNoteRevocation(store, playerId)
      send(res, 200, { ok: true, playerId, locked: true })
      return
    }

    if (action === 'admin_raise_rod_catches') {
      if (!adminSecretOk(req)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      if (process.env.VERCEL_ENV !== 'production') { send(res, 404, { ok: false, error: 'Production only' }); return }
      const floors = body.floors && typeof body.floors === 'object' && !Array.isArray(body.floors) ? body.floors : null
      const singleId = typeof body.playerId === 'string' ? body.playerId : null
      const jobs = []
      if (floors) {
        for (const [id, floor] of Object.entries(floors)) jobs.push([id, floor])
      } else if (singleId) {
        jobs.push([singleId, body.floor])
      } else {
        send(res, 400, { ok: false, error: 'Send playerId + floor, or floors' })
        return
      }
      if (!jobs.length || jobs.length > 20) { send(res, 400, { ok: false, error: 'No players to credit' }); return }
      for (const [id, floor] of jobs) {
        if (!rodRanks.rosterName(id)) { send(res, 400, { ok: false, error: 'Unknown player' }); return }
        if (!Number.isInteger(floor) || floor < 0 || floor > 100000) { send(res, 400, { ok: false, error: 'floor must be an integer from 0 to 100000' }); return }
      }
      const reason = typeof body.reason === 'string' ? body.reason : 'starting catch credit'
      for (let attempt = 0; ; attempt++) {
        try {
          const store = await loadStore(true, true)
          if (rodMigrationDue(store.state)) {
            try { await runRodMigration(store) } catch (err) {
              if (err && err.conflict) throw err
              console.error('rod rank migration failed:', err && err.message)
            }
          }
          const fresh = await loadStore(true, true)
          const state = fresh.state
          if (!(state.rodRanks && state.rodRanks.seededAt)) {
            send(res, 409, { ok: false, error: 'Rod ranks are not seeded yet' })
            return
          }
          const now = nowIso()
          const results = []
          let changed = false
          for (const [id, floor] of jobs) {
            const out = rodRanks.raiseCatchFloor(state, id, floor, now, reason)
            if (!out.ok) { send(res, 400, { ok: false, error: out.error, playerId: id }); return }
            if (out.raised) changed = true
            results.push({ playerId: id, floor, raised: out.raised, before: out.before, after: out.after, rank: out.rank && out.rank.name, catches: out.after })
          }
          if (changed) await saveStore(fresh)
          send(res, 200, { ok: true, changed, results, credits: (state.rodRanks && state.rodRanks.credits) || [], rodRanks: rodRanks.allRanks(state), rodLineRefund: state.rodLineRefund || null })
          return
        } catch (err) {
          if (err && err.conflict && attempt < 6) { await driveSleep(80 + Math.floor(Math.random() * 160)); continue }
          throw err
        }
      }
    }

    if (action === 'admin_grant_stackcade_bonus_spin_all') {
      if (!adminSecretOk(req)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      if (process.env.VERCEL_ENV !== 'production') { send(res, 404, { ok: false, error: 'Production only' }); return }
      const sw = require('./stackcade-wheel')
      for (let attempt = 0; ; attempt++) {
        try {
          const store = await loadStore(true, true)
          const state = store.state
          const today = sw.easternDay()
          if (state.stackcadeBonus && state.stackcadeBonus.day === today) {
            send(res, 200, { ok: true, duplicate: true, day: today, granted: [], stackcadeWheel: publicStackcadeWheel(state) })
            return
          }
          if (!state.stackcadeWheel || typeof state.stackcadeWheel !== 'object' || Array.isArray(state.stackcadeWheel)) state.stackcadeWheel = {}
          const at = nowIso()
          const granted = []
          for (const pl of BANK_ROSTER) {
            const prev = state.stackcadeWheel[pl.id] && typeof state.stackcadeWheel[pl.id] === 'object'
              ? state.stackcadeWheel[pl.id]
              : { lastDay: null, spins: 0, total: 0, last: null, ledger: [] }
            const ledger = Array.isArray(prev.ledger) ? prev.ledger : []
            state.stackcadeWheel[pl.id] = {
              ...prev,
              ledger: [...ledger, { id: 'sw-bonus-' + today + '-' + pl.id, day: today, kind: 'launch_bonus', bonusSpins: 1, at }].slice(-60),
            }
            granted.push(pl.id)
          }
          state.stackcadeBonus = { day: today, at, players: granted }
          await saveStore(store)
          send(res, 200, { ok: true, duplicate: false, day: today, granted, expiresAt: 'next midnight ET', stackcadeWheel: publicStackcadeWheel(state) })
          return
        } catch (err) {
          if (err && err.conflict && attempt < 6) { await driveSleep(80 + Math.floor(Math.random() * 160)); continue }
          throw err
        }
      }
    }

    if (action === 'admin_security_status') {
      if (!adminSecretOk(req)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      const head = await loadStore(true, true)
      const missingTables = []
      const tables = (head.state.blackjack && head.state.blackjack.tables) || {}
      if (process.env.VERCEL_ENV === 'production') {
        for (const pid of Object.keys(tables)) {
          if (!tables[pid] || tables[pid].server !== 3) continue
          try { await bjLoadSide(head, pid, null, 'fresh') } catch (err) {
            if (!err || !err.bjMissing) throw err
            missingTables.push({ playerId: pid, tableId: tables[pid].id, funded: Number(tables[pid].funded) || 0 })
          }
        }
      }
      send(res, 200, { ok: true, pinPauseLog: head.state.pinPauseLog || {}, missingTables })
      return
    }

    // Kermie can return the buy-in of a table whose live state is gone. Paid once, on the bank's CAS write.
    if (action === 'admin_recover_blackjack') {
      if (!adminSecretOk(req)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      if (process.env.VERCEL_ENV !== 'production') { send(res, 404, { ok: false, error: 'Production only' }); return }
      if (!player) { send(res, 400, { ok: false, error: 'Unknown player' }); return }
      const head = await loadStore(true, true)
      const bj = bjEnsure(head.state)
      const record = bj.tables[playerId]
      if (!record || record.server !== 3) { send(res, 409, { ok: false, error: 'No open table to recover' }); return }
      let missing = false
      try { await bjLoadSide(head, playerId, null, 'fresh') } catch (err) {
        if (!err || !err.bjMissing) throw err
        missing = true
      }
      if (!missing) { send(res, 409, { ok: false, error: 'This table is intact; cash it out normally' }); return }
      const t = bjApplyFunding(record, bjTable.open(record.checkpoint))
      if (body.amount !== undefined) {
        if (!Number.isSafeInteger(body.amount) || body.amount < 0 || body.amount > MAX_STAKE) { send(res, 400, { ok: false, error: 'Invalid amount' }); return }
        t.chips = body.amount
      }
      // An untouched checkpoint can carry an unused rig; Kermie decides whether it comes back.
      if (body.restoreRig !== true && t.rig) t.rig.used = true
      t.game = null
      const amount = bjApplyCashout(head.state, playerId, t)
      bj.closedTables[playerId].recovered = true
      await saveStore(head)
      bjMissingUntil.delete(record.id)
      send(res, 200, { ok: true, playerId, recovered: amount, balance: head.state.accounts[playerId].cash })
      return
    }

    if (action === 'admin_unlock_pin') {
      if (!adminSecretOk(req)) { send(res, 401, { ok: false, error: 'Unauthorized' }); return }
      if (!player || !secrets[playerId]) { send(res, 400, { ok: false, error: 'Unknown or unclaimed player' }); return }
      secrets[playerId].failedAttempts = 0
      secrets[playerId].lockedUntil = null
      for (const k of ['hardLocked', 'adminLocked', 'pairFails', 'lastFailAt']) delete secrets[playerId][k]
      devices.revokeAll(secrets[playerId])
      resetKnownBrowsers(secrets[playerId])
      if (body.clearIpLocks === true) delete secrets.__ipFailures
      await saveStore(store)
      await bjNoteRevocation(store, playerId)
      send(res, 200, { ok: true, playerId })
      return
    }

    if (action === 'admin_sync_performance_payouts') {
      if (!adminSecretOk(req)) {
        send(res, 401, { ok: false, error: 'Unauthorized' })
        return
      }
      const incoming = Array.isArray(body.matches) ? body.matches : null
      if (!incoming || incoming.length > 50) {
        send(res, 400, { ok: false, error: 'matches must be an array (max 50)' })
        return
      }
      const pp = ensurePerformancePayouts(state)
      const baselineMatch = PERFORMANCE_MATCH_ID_RE.exec(pp.baselineMatchId)
      const baselineNum = baselineMatch ? Number(baselineMatch[1]) : PERFORMANCE_BASELINE_NUM
      const applied = []
      const skipped = []
      let totalCredited = 0
      const now = nowIso()

      for (const entry of incoming) {
        if (!entry || typeof entry !== 'object') {
          send(res, 400, { ok: false, error: 'Invalid match entry' })
          return
        }
        const matchId = typeof entry.matchId === 'string' ? entry.matchId.trim() : ''
        const mNumMatch = PERFORMANCE_MATCH_ID_RE.exec(matchId)
        if (!mNumMatch) {
          send(res, 400, { ok: false, error: 'Invalid matchId: ' + matchId })
          return
        }
        const mNum = Number(mNumMatch[1])
        if (mNum <= baselineNum) {
          skipped.push({ matchId, reason: 'baseline' })
          continue
        }
        if (Object.prototype.hasOwnProperty.call(pp.settledMatches, matchId)) {
          skipped.push({ matchId, reason: 'already_settled' })
          continue
        }
        const payouts = Array.isArray(entry.payouts) ? entry.payouts : []
        const seenPlayers = new Set()
        const matchPayoutMap = {}
        let matchTotal = 0
        const matchRecent = []

        for (const row of payouts) {
          if (!row || typeof row !== 'object') {
            send(res, 400, { ok: false, error: 'Invalid payout row in ' + matchId })
            return
          }
          const pid = typeof row.playerId === 'string' ? row.playerId : ''
          const p = rosterById(pid)
          if (!p) {
            send(res, 400, { ok: false, error: 'Unknown playerId: ' + pid })
            return
          }
          if (seenPlayers.has(pid)) {
            send(res, 400, { ok: false, error: 'Duplicate playerId in ' + matchId + ': ' + pid })
            return
          }
          seenPlayers.add(pid)
          const amount = row.amount
          if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0 || amount > PERFORMANCE_MAX_MATCH_SC) {
            send(res, 400, { ok: false, error: 'Invalid payout amount for ' + pid + ' in ' + matchId })
            return
          }
          if (amount === 0) continue
          const rawAmount = typeof row.rawAmount === 'number' && Number.isInteger(row.rawAmount) && row.rawAmount >= amount ? row.rawAmount : amount
          const capped = Boolean(row.capped || rawAmount > amount)
          const reasons = Array.isArray(row.reasons) ? row.reasons.filter((r) => typeof r === 'string' && r.trim()).slice(0, 8).map((r) => r.trim().slice(0, 80)) : []
          const target = state.accounts[pid] ?? (state.accounts[pid] = freshAccount(p))
          target.cash = Math.max(0, Math.round(target.cash + amount))
          target.granted = Math.max(0, Math.round((target.granted ?? 0) + amount))
          target.updatedAt = now
          matchPayoutMap[pid] = amount
          matchTotal += amount
          matchRecent.push({
            id: matchId + ':' + pid,
            kind: 'match',
            matchId,
            playerId: pid,
            player: p.name,
            amount,
            rawAmount,
            capped,
            reasons,
            map: typeof entry.map === 'string' ? entry.map.slice(0, 40) : '',
            matchType: typeof entry.matchType === 'string' ? entry.matchType.slice(0, 16) : '',
            result: typeof entry.result === 'string' ? entry.result.slice(0, 4) : '',
            at: now,
          })
        }

        pp.settledMatches[matchId] = {
          id: matchId,
          date: typeof entry.date === 'string' ? entry.date.slice(0, 32) : '',
          map: typeof entry.map === 'string' ? entry.map.slice(0, 40) : '',
          type: typeof entry.matchType === 'string' ? entry.matchType.slice(0, 16) : '',
          result: typeof entry.result === 'string' ? entry.result.slice(0, 4) : '',
          total: matchTotal,
          payouts: matchPayoutMap,
          settledAt: now,
        }
        if (matchRecent.length > 0) {
          pp.recent = [...matchRecent, ...pp.recent].slice(0, PERFORMANCE_RECENT_CAP)
        }
        totalCredited += matchTotal
        applied.push({ matchId, total: matchTotal, payouts: matchPayoutMap })
      }

      if (applied.length > 0) {
        await saveStore(store)
      }
      send(res, 200, { ok: true, applied, skipped, totalCredited, state: publicState(state, secrets) })
      return
    }

    if (action === 'admin_award_performance_payout') {
      if (!adminSecretOk(req)) {
        send(res, 401, { ok: false, error: 'Unauthorized' })
        return
      }
      const awardId = typeof body.awardId === 'string' ? body.awardId.trim() : ''
      if (!PERFORMANCE_AWARD_ID_RE.test(awardId)) {
        send(res, 400, { ok: false, error: 'Invalid awardId' })
        return
      }
      if (!player) {
        send(res, 400, { ok: false, error: 'Unknown player' })
        return
      }
      const amount = body.amount
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > 1000) {
        send(res, 400, { ok: false, error: 'amount must be an integer between 1 and 1000' })
        return
      }
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 120) : ''
      if (!reason) {
        send(res, 400, { ok: false, error: 'reason is required' })
        return
      }
      const pp = ensurePerformancePayouts(state)
      if (Object.prototype.hasOwnProperty.call(pp.awards, awardId)) {
        send(res, 200, {
          ok: true,
          duplicate: true,
          awardId,
          award: pp.awards[awardId],
          balance: state.accounts[playerId].cash,
          state: publicState(state, secrets),
        })
        return
      }
      const now = nowIso()
      const target = state.accounts[playerId] ?? (state.accounts[playerId] = freshAccount(player))
      target.cash = Math.max(0, Math.round(target.cash + amount))
      target.granted = Math.max(0, Math.round((target.granted ?? 0) + amount))
      target.updatedAt = now
      const award = {
        id: awardId,
        playerId,
        player: player.name,
        amount,
        reason,
        awardedAt: now,
      }
      pp.awards[awardId] = award
      pp.recent = [
        {
          id: 'award:' + awardId,
          kind: 'award',
          awardId,
          playerId,
          player: player.name,
          amount,
          rawAmount: amount,
          capped: false,
          reasons: [reason],
          at: now,
        },
        ...pp.recent,
      ].slice(0, PERFORMANCE_RECENT_CAP)
      await saveStore(store)
      send(res, 200, { ok: true, duplicate: false, awardId, award, balance: target.cash, state: publicState(state, secrets) })
      return
    }

    if (!PLAYER_ACTIONS.has(action)) {
      const known = ['settle_bet', 'settle_market', 'delete_bet', 'cancel_bet', 'paste_slip', 'create_board', 'delete_board', 'add_player', 'remove_player', 'add_bettor', 'reset_bank', 'monthly_drop', 'clear_board', 'crash_bust']
      if (known.includes(action) || action.startsWith('admin_')) {
        send(res, 403, { ok: false, error: 'Admin only' })
        return
      }
      send(res, 400, { ok: false, error: 'Unknown action' })
      return
    }

    if (!player) {
      send(res, 400, { ok: false, error: 'Unknown player' })
      return
    }

    // Player actions authenticate only with the session cookie issued by unlock or claim.
    if (!verifySession(secrets, playerId, sessionCookieIn)) {
      send(res, 401, { ok: false, error: 'Enter your PIN' })
      return
    }
    if (action === 'sign_out_everywhere') {
      devices.revokeAll(secrets[playerId])
      secrets[playerId].nonce = null
      resetKnownBrowsers(secrets[playerId])
      await saveStore(store)
      await bjNoteRevocation(store, playerId)
      clearSessionCookie(res)
      send(res, 200, { ok: true, authenticated: false, playerId: null })
      return
    }
    const account = state.accounts[playerId] ?? (state.accounts[playerId] = freshAccount(player))

    if (BLACKJACK_ACTIONS.has(action) && bjTable.PLAY_ACTIONS.has(action) && process.env.VERCEL_ENV === 'production') {
      if (await bjPlayAction(req, res, store, action, body, playerId)) return
    }

    if (process.env.VERCEL_ENV === 'production' && action !== 'blackjack_open') {
      // Other bank actions return this player's table chips to the bank first.
      // Polling status requests only settle tables that have expired.
      const autoPlayer = !BLACKJACK_ACTIONS.has(action) && action !== 'crash_status' && !PROSHOP_QUIET.has(action) ? playerId : null
      const settled = await bjAutoSettle(store, req, autoPlayer, playerId)
      if (settled) {
        const c = bjCookie(req, playerId)
        const closedT = state.blackjack && state.blackjack.closedTables && state.blackjack.closedTables[playerId]
        if (c && closedT && closedT.id === c.id) bjTable.clearCookie(res)
      }
    }

    if (BJ_TABLE_ACTIONS.has(action) || action === 'blackjack_status') {
      if ((action === 'blackjack_open' || action === 'blackjack_resume') && body.playerId && body.playerId !== playerId) {
        send(res, 401, { ok: false, error: 'Enter your PIN' })
        return
      }
      await bjBankAction(req, res, store, action, body, playerId)
      return
    }

    if (BLACKJACK_ACTIONS.has(action)) {
      const activeTable = state.blackjack && state.blackjack.tables && state.blackjack.tables[playerId]
      const legacy = state.blackjack && state.blackjack.games && state.blackjack.games[playerId]
      if (activeTable || action === 'blackjack_deal' || !bjTable.playable(legacy)) {
        send(res, 409, { ok: false, tableRefresh: true, error: activeTable ? 'Your table session is missing from this browser. Reopen the table to recover it.' : 'Buy in to the StackJack table first.' })
        return
      }
    }

    if (CASE_ACTIONS.has(action)) return await handleCases(req, res, store, action, body, playerId, account)

    const board = boardOf(state, typeof body.boardId === 'string' ? body.boardId : 'the-stack')

    if (action === 'lock') {
      const own = sessionClaims(sessionCookieIn)
      if (own && devices.kindOf(own.nonce)) devices.revoke(secrets[playerId], own.nonce)
      else secrets[playerId].nonce = null
      await saveStore(store)
      await bjNoteRevocation(store, playerId)
      clearSessionCookie(res)
      send(res, 200, { ok: true, state: publicState(state, secrets) })
      return
    }

    if (action === 'place_bet') {
      const bet = body.bet && typeof body.bet === 'object' ? body.bet : {}
      const market = marketOf(bet.marketId)
      const stake = Number(bet.amount)
      const spendable = liveBalance(account, state.bets)
      if (market && marketBettingClosed(board, market.id)) {
        send(res, 400, { ok: false, error: 'Betting is closed for this prop' })
        return
      }
      if (!market || !market.sides.includes(bet.side) || !validStake(bet.amount) || stake > spendable) {
        send(res, 400, { ok: false, error: 'Invalid bet' })
        return
      }
      if (state.bets.filter((row) => row.playerId === playerId).length >= MAX_BETS) {
        send(res, 400, { ok: false, error: 'Bet limit reached' })
        return
      }
      if (!board.pools[market.id]) board.pools[market.id] = freshPools()[market.id]
      // Post-stake parimutuel odds: add the new stake to the pool first, then lock odds,
      // so a large bet cannot lock the inflated pre-stake price.
      board.pools[market.id][bet.side] = (board.pools[market.id][bet.side] ?? 0) + stake
      const odds = splitSafeOdds(board.pools[market.id], bet.side, stake, state.bets.filter((row) => row.status === 'open' && row.playerId === playerId && row.boardId === board.id && row.marketId === market.id && row.side === bet.side))
      account.cash -= stake
      account.updatedAt = nowIso()
      const saved = {
        id: Date.now() + '-' + market.id + '-' + playerId,
        playerId,
        boardId: board.id,
        marketId: market.id,
        title: market.title,
        side: bet.side,
        amount: stake,
        odds,
        status: 'open',
        at: account.updatedAt,
        source: 'click',
      }
      noteWager(state, 'markets', stake)
      state.bets.unshift(saved)
      await saveStore(store)
      send(res, 200, { ok: true, bet: saved, state: publicState(state, secrets) })
      return
    }

    if (action === 'crash_wager') {
      settleDueRounds(state, playerId, requestTime)
      const stake = body.stake
      if (typeof stake !== 'number' || !Number.isInteger(stake) || stake < CRASH_MIN_STAKE || stake > CRASH_MAX_STAKE) {
        send(res, 400, { ok: false, error: 'Wager must be ' + CRASH_MIN_STAKE + '–' + CRASH_MAX_STAKE + ' SC' })
        return
      }
      if (stake > liveBalance(account, state.bets)) {
        send(res, 400, { ok: false, error: 'Not enough StackCash' })
        return
      }
      let autoCashout = null
      if (body.autoCashout !== undefined && body.autoCashout !== null) {
        const raw = body.autoCashout
        if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1.01 || raw > CRASH_MAX_POINT) {
          send(res, 400, { ok: false, error: 'Auto cash out must be 1.01x–' + CRASH_MAX_POINT + 'x' })
          return
        }
        autoCashout = cents(raw)
      }
      if (activeRound(state, playerId)) {
        send(res, 409, { ok: false, error: 'Finish the current flight first' })
        return
      }
      account.cash -= stake
      account.updatedAt = nowIso()
      const round = {
        roundId: crypto.randomBytes(8).toString('hex'),
        playerId,
        stake,
        autoCashout,
        crashPoint: nextCrashPoint(),
        startedAt: new Date(Date.now() + launchBufferMs()).toISOString(),
        cashedOut: false,
        settled: false,
        crashed: false,
        multiplier: 0,
        payout: 0,
      }
      noteWager(state, 'other', stake)
      roundsOf(state).push(round)
      if (state.crashRounds.length > MAX_CRASH_ROUNDS) {
        // Trim oldest settled rounds only, never an in-flight round.
        const keep = []
        let excess = state.crashRounds.length - MAX_CRASH_ROUNDS
        for (const row of state.crashRounds) {
          if (excess > 0 && row.settled) { excess -= 1; continue }
          keep.push(row)
        }
        neonArchiveTrimmed(state, keep) // keep leaderboard totals/top hits for trimmed flights
        state.crashRounds = keep
      }
      const saveFrom = Date.now()
      await saveStore(store)
      noteLaunchSave(Date.now() - saveFrom)
      // SECURITY: the crash point never leaves the server until the round is settled.
      // serverNow is stamped after the save, right before the response, so the client clock
      // offset (serverNow - receive time) is a tight lower bound and never runs ahead.
      const serverNow = Date.now()
      send(res, 200, {
        ok: true,
        roundId: round.roundId,
        startedAt: round.startedAt,
        serverNow,
        launchInMs: Math.max(0, roundStart(round) - serverNow),
        stake,
        autoCashout,
        balance: Math.round(account.cash),
        state: publicState(state, secrets),
      })
      return
    }

    if (BLACKJACK_ACTIONS.has(action)) {
      // Kermie's Blackjack (his profile). Production only: preview deployments use the isolated
      // /api/blackjack test endpoint, so a preview can never move real Stack Cash or use up
      // Kermie's first-game blackjack rig.
      if (process.env.VERCEL_ENV !== 'production') {
        send(res, 404, { ok: false, error: 'StackJack real-cash play is production only' })
        return
      }
      const extraRigGranted = grantKermieExtraRig(state)
      const bj = state.blackjack
      if (!bj.games || typeof bj.games !== 'object') bj.games = {}
      if (!bj.rigUsed || typeof bj.rigUsed !== 'object') bj.rigUsed = {}
      if (!bj.stats || typeof bj.stats !== 'object') bj.stats = {}
      const bjRand = (n) => crypto.randomInt(0, n)
      const bjGame = bj.games[playerId] && typeof bj.games[playerId] === 'object' ? bj.games[playerId] : null
      const bjView = () => ({
        ok: true,
        mode: 'real',
        playerId,
        legacy: bjTable.playable(bjGameNow()),
        table: null,
        bankBalance: Math.round(account.cash),
        balance: Math.round(account.cash),
        rigAvailable: playerId === 'kermie' ? (!bj.rigUsed.kermie || kermieAnyExtraRigAvailable(bj)) : false,
        stats: bj.stats[playerId] || { wins: 0, losses: 0, pushes: 0, blackjacks: 0 },
        game: blackjackEngine.publicGame(bjGameNow(), Math.round(account.cash)),
        ...blackjackEngine.publicLeaderboard(bj),
      })
      let bjCurrent = bjGame
      const bjGameNow = () => bjCurrent
      if (action === 'blackjack_status') {
        if (extraRigGranted) await saveStore(store)
        send(res, 200, bjView())
        return
      }
      if (action === 'blackjack_deal') {
        if (bjCurrent && (bjCurrent.phase === 'player' || bjCurrent.phase === 'insurance')) {
          send(res, 400, { ...bjView(), ok: false, error: 'Finish the hand in play first.' })
          return
        }
        const bet = Number(body.bet)
        if (!Number.isInteger(bet) || bet < 5 || bet > 10000) {
          send(res, 400, { ok: false, error: 'Bet must be a whole amount from 5 to 10,000 SC' })
          return
        }
        const bal = Math.round(liveBalance(account))
        if (bet > bal) {
          send(res, 400, { ok: false, error: 'Not enough Stack Cash', balance: bal })
          return
        }
        const extraRig = playerId === 'kermie' && kermieExtraRigAvailable(bj)
        const thirdRig = playerId === 'kermie' && !extraRig && bj.rigUsed.kermie && kermieThirdRigAvailable(bj)
        const rig = playerId === 'kermie' && (!bj.rigUsed.kermie || extraRig || thirdRig)
        const game = blackjackEngine.startGame({ bet, rig, rand: bjRand })
        if (rig) {
          // Consume only one credit per hand.
          if (!bj.rigUsed.kermie) bj.rigUsed.kermie = true
          else if (extraRig) bj.extraRigs[KERMIE_EXTRA_RIG_ID].usedAt = nowIso()
          else bj.extraRigs[KERMIE_THIRD_RIG_ID].usedAt = nowIso()
        }
        if (rig && thirdRig) game.hidePayout = true
        noteWager(state, 'blackjack', bet)
        account.cash = bal - bet
        account.updatedAt = nowIso()
        bj.games[playerId] = game
        bjCurrent = game
        if (game.phase === 'done') settleBlackjack(bj, playerId, account, game)
        await saveStore(store)
        send(res, 200, bjView())
        return
      }
      if (!bjCurrent || (bjCurrent.phase !== 'player' && bjCurrent.phase !== 'insurance')) {
        send(res, 400, { ok: false, error: 'No hand in play. Deal first.' })
        return
      }
      const bjAction = action.slice('blackjack_'.length)
      const bjResult = blackjackEngine.applyAction(bjCurrent, bjAction, Math.round(account.cash))
      if (!bjResult.ok) {
        send(res, 400, { ok: false, error: bjResult.error, balance: Math.round(account.cash) })
        return
      }
      noteWager(state, 'blackjack', bjResult.extra)
      account.cash = Math.round(account.cash) - bjResult.extra
      account.updatedAt = nowIso()
      if (bjCurrent.phase === 'done') settleBlackjack(bj, playerId, account, bjCurrent)
      await saveStore(store)
      send(res, 200, bjView())
      return
    }

    if (action === 'roulette_spin') {
      const parsed = parseRouletteBets(body.bets)
      if (parsed.error) {
        send(res, 400, { ok: false, error: parsed.error })
        return
      }
      const balanceBefore = liveBalance(account, state.bets)
      if (parsed.total > balanceBefore) {
        send(res, 400, { ok: false, error: 'Not enough Stack Cash', balance: Math.round(balanceBefore) })
        return
      }
      const pocket = crypto.randomInt(0, 37)
      const { payout, results } = settleRoulette(parsed.bets, pocket)
      account.cash = balanceBefore - parsed.total + payout
      account.updatedAt = nowIso()
      const color = rouletteColor(pocket)
      const net = payout - parsed.total
      noteWager(state, 'roulette', parsed.total)
      recordRouletteStats(state, { playerId, pocket, color, wager: parsed.total, payout, net, at: account.updatedAt })
      const history = rouletteHistoryOf(state)
      history.push({ playerId, pocket, color, wager: parsed.total, payout, net, at: account.updatedAt })
      if (history.length > ROULETTE_MAX_HISTORY) state.rouletteSpins = history.slice(-ROULETTE_MAX_HISTORY)
      await saveStore(store)
      send(res, 200, {
        ok: true,
        pocket,
        color,
        totalWager: parsed.total,
        totalPayout: payout,
        net,
        balance: Math.round(account.cash),
        results,
        recent: recentRoulette(state, playerId),
        rouletteLeaderboard: rouletteLeaderboard(state),
        biggestPayouts: publicBiggestPayouts(state),
        state: publicState(state, secrets),
      })
      return
    }

    if (PROSHOP_ACTIONS.has(action)) {
      const previewBank = process.env.VERCEL_ENV !== 'production' && !/^\/[a-z0-9-]+-preview\/[^/]+$/.test(DRIVE_FILE)
      // Previews may read the tackle box and rod rank, but never write the live bank.
      if (previewBank && action !== 'proshop_status' && action !== 'proshop_cast') {
        throw new StorageUnavailable('Pro Shop preview has no isolated bank')
      }
      if (typeof account.cash !== 'number' || !Number.isFinite(account.cash)) throw new StorageUnavailable('Bank account unreadable')
      const reply = (gear, extra = {}) => send(res, 200, { ok: true, playerId, gear, balance: Math.round(account.cash), rod: rodRankFor(state, playerId), preview: previewBank || undefined, ...extra })
      if (action === 'proshop_status') {
        reply(fishingGear.peek(state, playerId))
        return
      }
      if (action === 'proshop_cast') {
        const castName = fishingGear.cleanCastName(body.player, BANK_ROSTER.map((r) => r.name))
        const rid = body.requestId
        if (!castName || typeof rid !== 'string' || !fishingGear.RID.test(rid)) {
          send(res, 400, { ok: false, error: 'Invalid cast request' })
          return
        }
        if (!req.stackProshopCounted) {
          req.stackProshopCounted = true
          if (proshopCastLimited(playerId)) { send(res, 429, { ok: false, error: 'Too many requests, slow down' }); return }
        }
        const stored = state.fishingGear && state.fishingGear[playerId]
        const last = stored && stored.lastCast
        if (last && last.rid === rid && last.cast) {
          reply(fishingGear.peek(state, playerId), { duplicate: true, ...proshopCastBody(last.cast) })
          return
        }
        const current = fishingGear.peek(state, playerId)
        // A preview never spends a lure from the live bank.
        if (previewBank && current.lure) { send(res, 409, { ok: false, error: 'Lure casts are off on previews', previewLure: true }); return }
        const lureUsed = previewBank ? null : current.lure
        const bucket = lureUsed ? fishingGear.gearOf(state, playerId) : null
        // Lines are retired; the rod rank replaces them and is stamped into the signed cast.
        if (bucket) fishingGear.consume(bucket)
        const code = fishingGear.encode(lureUsed, null, rodIndexForCast(state, playerId))
        const cast = { player: castName, seed: crypto.randomBytes(4).readUInt32BE(0), startedAt: Date.now(), nonce: crypto.randomBytes(12).toString('hex') }
        if (code) cast.gear = code
        fishingCases.stamp(cast, code ? fishingGear.decode(code) : null)
        if (bucket) {
          bucket.lastCast = { rid, cast }
          await saveStore(store)
        }
        reply(bucket ? fishingGear.view(bucket) : current, proshopCastBody(cast))
        return
      }
      const bucket = fishingGear.gearOf(state, playerId)
      if (action === 'proshop_buy') {
        const out = fishingGear.buy(bucket, account, body.itemId, body.requestId, nowIso())
        if (out.error) { send(res, out.status, { ok: false, error: out.error, gear: fishingGear.view(bucket), balance: Math.round(account.cash) }); return }
        if (!out.duplicate) await saveStore(store)
        reply(fishingGear.view(bucket), { duplicate: out.duplicate, itemId: out.item.id, price: out.item.price })
        return
      }
      const out = fishingGear.equip(bucket, body.slot, body.itemId)
      if (out.error) { send(res, out.status, { ok: false, error: out.error, gear: fishingGear.view(bucket), balance: Math.round(account.cash) }); return }
      if (out.changed) await saveStore(store)
      reply(fishingGear.view(bucket))
      return
    }

    if (action === 'sell_fish') {
      const cast = readFishCastToken(body.castToken)
      if (!cast) {
        send(res, 400, { ok: false, error: 'Invalid fishing cast token' })
        return
      }
      const now = Date.now()
      const age = now - cast.startedAt
      if (age > FISH_CAST_MAX_AGE_MS || age < -60 * 1000) {
        send(res, 400, { ok: false, error: 'Catch expired — cast again' })
        return
      }
      if (age < FISH_CAST_MIN_ELAPSED_MS) {
        send(res, 400, { ok: false, error: 'Catch sold too quickly' })
        return
      }
      const castGear = cast.gear === undefined ? null : fishingGear.decode(cast.gear)
      let { species, weight } = castGear ? fishingGear.rollBoosted(cast.seed, FISH_SPECIES, FISH_TIER_WEIGHTS, castGear) : rollFishCatch(cast.seed)
      const calhoun = await readCalhounRecord()
      const isCalhoun = Boolean(calhoun && typeof calhoun.nonce === 'string' && calhoun.nonce && calhoun.nonce === cast.nonce)
      if (isCalhoun && calhoun.playerId !== playerId) {
        send(res, 403, { ok: false, error: 'Only the Stacker who caught the Calhoun can sell it' })
        return
      }
      if (cast.sunken !== undefined && !isCalhoun) {
        send(res, 409, { ok: false, error: 'A Sunken Case can’t be sold as a fish' })
        return
      }
      if (isCalhoun) {
        species = { id: 'calhoun', name: 'Calhoun', rarity: 'Mythic' }
        weight = 0
      }
      if (!isCalhoun && (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0 || weight > FISH_MAX_WEIGHT_LBS)) {
        send(res, 400, { ok: false, error: 'Invalid fish weight' })
        return
      }
      const soldCasts = pruneSoldFishCasts(state.soldFishCasts, now)
      if (soldCasts.some((row) => row.id === cast.nonce)) {
        send(res, 409, { ok: false, error: 'Catch already sold for StackCash' })
        return
      }
      const sales = Array.isArray(state.fishSales) ? state.fishSales : []
      for (let i = sales.length - 1; i >= 0; i--) {
        const row = sales[i]
        if (row && row.playerId === playerId && typeof row.at === 'string') {
          const prevAt = Date.parse(row.at)
          if (Number.isFinite(prevAt) && now - prevAt < FISH_SELL_COOLDOWN_MS) {
            send(res, 429, { ok: false, error: 'Slow down — wait a moment before selling again' })
            return
          }
          break
        }
      }
      if (await isFishCastPostedOnBoard(cast.nonce)) {
        send(res, 409, { ok: false, error: 'Catch already posted to leaderboard — cannot sell for StackCash' })
        return
      }
      if (typeof account.cash !== 'number' || !Number.isFinite(account.cash)) {
        throw new StorageUnavailable('Bank account unreadable')
      }
      const payout = isCalhoun ? CALHOUN_SELL_VALUE : Math.max(1, Math.round(weight * FISH_SELL_RATE_PER_LB))
      account.cash = Math.round(liveBalance(account)) + payout
      account.updatedAt = nowIso()
      soldCasts.push({ id: cast.nonce, at: cast.startedAt })
      state.soldFishCasts = soldCasts
      sales.push({
        id: cast.nonce,
        playerId,
        fish: species.name,
        rarity: species.rarity,
        weight,
        payout,
        at: account.updatedAt,
      })
      state.fishSales = sales.slice(-FISH_SALES_MAX_HISTORY)
      // Rod rank safety net: a sold fish counts once even if the landing report never arrived.
      let rodResult = null
      if (process.env.VERCEL_ENV === 'production') {
        try {
          if (!(state.rodRanks && state.rodRanks.seededAt)) {
            const doc = await readFishingDocForSeed()
            if (doc) rodRanks.seedLedger(state, doc, nowIso())
          }
          if (state.rodRanks && state.rodRanks.seededAt) {
            const beforeIdx = rodRanks.rankIndexFor(rodRanks.catchesOf(state, playerId))
            const rec = rodRanks.recordCatch(state, playerId, cast.nonce)
            const view = rodRanks.rankView(rodRanks.catchesOf(state, playerId))
            rodResult = { counted: Boolean(rec.counted), rank: view, rankedUp: Boolean(rec.counted) && view.index > beforeIdx }
          }
        } catch (err) { console.error('rod rank sell credit failed:', err && err.message) }
      }
      await saveStore(store)
      send(res, 200, {
        ok: true,
        rod: rodResult || undefined,
        fish: species.name,
        rarity: species.rarity,
        weight,
        payout,
        balance: Math.round(account.cash),
        state: publicState(state, secrets),
      })
      return
    }

    if (action === 'crash_status') {
      const round = findRound(state, playerId, body.roundId)
      if (!round) {
        send(res, 404, { ok: false, error: 'Flight not found' })
        return
      }
      if (!round.settled && body.wait === true) {
        // Long-poll: sleep until the next moment this round could settle (an auto cash out or the
        // crash reveal), capped. A concurrent cash out makes the save below conflict, so the
        // handler re-runs on fresh data and reports that result instead.
        const start = roundStart(round)
        const revealAt = crashRevealAt(round)
        const nextAt = autoWins(round) ? Math.min(revealAt, timeAtMultiplier(start, round.autoCashout)) : revealAt
        const wait = Math.min(CRASH_WAIT_MAX_MS, Math.max(0, nextAt - Date.now() + 25))
        if (wait > 0) await driveSleep(wait)
      }
      if (!round.settled && settleIfDue(state, round, Date.now())) {
        if (!round.cashedOut) {
          // Crash reveal: nothing is paid, and every cash out is judged by its own arrival time
          // (which has to precede this reveal), so answer first and persist the bust after.
          send(res, 200, { ok: true, ...roundResult(round, account), state: publicState(state, secrets) })
          try {
            await keepAlive(saveStore(store))
          } catch (err) {
            if (!(err && err.conflict)) console.error('stackmarket-bank crash persist:', err && err.message)
          }
          return
        }
        await saveStore(store)
      }
      if (round.settled) {
        send(res, 200, { ok: true, ...roundResult(round, account), state: publicState(state, secrets) })
        return
      }
      send(res, 200, { ok: true, roundId: round.roundId, flying: true, startedAt: round.startedAt, serverNow: Date.now(), autoCashout: round.autoCashout ?? null })
      return
    }

    if (action === 'crash_cashout') {
      // SECURITY: the payout multiplier comes from the server clock at the moment the request
      // arrived (requestTime). A client "atMultiplier" can only LOWER it, within the latency grace,
      // and crashes are never revealed before that grace passes, so it cannot be used to snipe.
      const round = findRound(state, playerId, body.roundId)
      if (!round) {
        send(res, 404, { ok: false, error: 'Flight not found' })
        return
      }
      const claim = typeof body.clientMultiplier === 'number' ? body.clientMultiplier : body.atMultiplier
      if (round.settled && !round.cashedOut && round.settledBy === 'reveal' && body.auto !== true && requestTime < crashRevealAt(round)) {
        // The crash-reveal bust was saved while this cash out (which arrived BEFORE the reveal)
        // was still waiting on Drive. Judge it on its own arrival time; a valid one wins.
        const verdict = manualCashout(round, requestTime, claim)
        if (verdict.win) {
          settleRound(state, round, true, verdict.mult, 'cashout')
          await saveStore(store)
          send(res, 200, { ok: true, ...roundResult(round, account), state: publicState(state, secrets) })
          return
        }
      }
      if (round.settled) {
        send(res, 409, { ok: false, error: round.cashedOut ? 'Already cashed out' : 'Neon overloaded', ...roundResult(round, account), state: publicState(state, secrets) })
        return
      }
      const start = roundStart(round)
      let win = false
      let mult = 0
      if (autoWins(round) && (requestTime >= timeAtMultiplier(start, round.autoCashout) || (body.auto === true && requestTime >= timeAtMultiplier(start, round.autoCashout) - CRASH_AUTO_EARLY_MS))) {
        win = true
        mult = round.autoCashout
      } else if (body.auto === true && typeof round.autoCashout === 'number' && requestTime >= timeAtMultiplier(start, round.autoCashout) - CRASH_AUTO_EARLY_MS) {
        // The pre-committed auto target is at or above the crash point: the flight can never reach it.
        win = false
      } else {
        if (requestTime < start) {
          send(res, 409, { ok: false, error: 'Still on the launch pad' })
          return
        }
        const verdict = manualCashout(round, requestTime, claim)
        win = verdict.win
        mult = verdict.mult
      }
      settleRound(state, round, win, mult, body.auto === true ? 'auto' : 'cashout')
      await saveStore(store)
      send(res, 200, { ok: true, ...roundResult(round, account), state: publicState(state, secrets) })
      return
    }

    send(res, 400, { ok: false, error: 'Unknown action' })
  } catch (err) {
    if (err && err.conflict && !res.headersSent) throw err
    if (err && err.bjMissing && !res.headersSent) {
      console.error('blackjack table missing:', err.bjMissing)
      send(res, 409, { ok: false, tableMissing: true, error: 'This StackJack table could not be loaded, so it is paused to keep your chips safe. Ask Kermie to restore your buy-in.' })
      return
    }
    console.error('stackmarket-bank error:', err && err.message)
    if (err && err.storage) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
    else send(res, 500, { ok: false, error: 'Bank unavailable' })
  }
}

// Entry point: re-run the handler on a fresh read if a concurrent write changed the store
// first (the conflict is detected before anything is written or any response is sent).
// Exhausted retries return a clean 503 instead of an uncaught error.
module.exports = async function handler(req, res) {
  if (typeof req.stackReceivedAt !== 'number') req.stackReceivedAt = Date.now()
  if (req.method === 'POST' && (req.body === undefined || req.body === null)) {
    // Buffer the raw stream once so a conflict retry can parse the same body again.
    try {
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        chunks.push(chunk)
        if (size > MAX_BODY_BYTES) {
          req.bodyTooLarge = true
          if (size > ARCADE_MAX_BODY_BYTES) {
            req.arcadeTooLarge = true
            break
          }
        }
      }
      req.body = Buffer.concat(chunks)
      req.stackBodyAt = Date.now()
    } catch {
      req.body = Buffer.alloc(0)
    }
  }
  if (req.method === 'POST' && !req.bodyTooLarge && isConnect4WheelRequest(req)) {
    if (!originAllowed(req)) { send(res, 403, { ok: false, error: 'Forbidden origin' }); return }
    return require('./connect4').handleWheel(req, res, creditConnect4Wheel)
  }
  if (req.method === 'POST' && !req.bodyTooLarge && isStackcadeWheelRequest(req)) {
    if (!originAllowed(req)) { send(res, 403, { ok: false, error: 'Forbidden origin' }); return }
    return handleStackcadeWheelSpin(req, res)
  }
  const arcadeBody = req.method === 'POST' && !req.arcadeTooLarge ? arcadeRequest(req) : null
  if (arcadeBody) {
    if (!originAllowed(req)) { send(res, 403, { ok: false, error: 'Forbidden origin' }); return }
    return handleArcadePayout(req, res, arcadeBody)
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await bankRequestContext.run({ forceFlush: !!req.stackForceFlush }, () => handleStackmarketBank(req, res))
    } catch (err) {
      if (err && err.conflict && attempt < 5 && !res.headersSent) {
        req.stackForceFlush = true
        await driveSleep(80 + Math.floor(Math.random() * 160))
        continue
      }
      console.error('stackmarket-bank error:', err && err.message)
      if (!res.headersSent) {
        if (err && (err.conflict || err.storage)) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
        else send(res, 500, { ok: false, error: 'Bank unavailable' })
      }
      return
    }
  }
}
module.exports.handleStackmarketBank = handleStackmarketBank

// ---- Connect 4 reward wheel. The spin flow lives in connect4.js; the bank only credits it once. ----
const CONNECT4_WHEEL_PAYOUTS = new Set([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 1000000])

function isConnect4WheelRequest(req) {
  const b = req.body
  try {
    if (b && typeof b === 'object' && !Buffer.isBuffer(b)) {
      if (b.action !== 'connect4_spin') return false
      req.wheelBody = b
      return true
    }
    const text = Buffer.isBuffer(b) ? (b.length <= 2048 ? b.toString('utf8') : '') : (typeof b === 'string' && b.length <= 2048 ? b : '')
    if (!text.includes('connect4_spin')) return false
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || parsed.action !== 'connect4_spin') return false
    req.wheelBody = parsed
    return true
  } catch {
    return false
  }
}

async function creditConnect4Wheel({ playerId, session, spinId, seq, peg }) {
  // Preview deployments must never pay into the live bank.
  if (process.env.VERCEL_ENV !== 'production' && !/^\/[a-z0-9-]+-preview\/[^/]+$/.test(DRIVE_FILE)) {
    throw new StorageUnavailable('Reward wheel preview has no isolated bank')
  }
  const c4Wheel = require('./connect4-wheel')
  if (!rosterById(playerId) || !c4Wheel.validPeg(peg) || !Number.isSafeInteger(seq) || seq < 1 || typeof spinId !== 'string') {
    throw new Error('Invalid wheel credit')
  }
  const payout = c4Wheel.outcome(peg).payout
  if (!CONNECT4_WHEEL_PAYOUTS.has(payout)) throw new Error('Invalid wheel credit')
  for (let attempt = 0; ; attempt++) {
    try {
      return await bankRequestContext.run({ allowWarm: attempt === 0, forceFlush: attempt > 0 }, async () => {
        const store = await loadStore(attempt > 0, attempt > 0)
        if (!verifySession(store.secrets, playerId, session)) {
          if (attempt === 0) throw bankConflict('Bank read behind session')
          return { signIn: true }
        }
        const state = store.state
        const account = state.accounts[playerId]
        if (!account || typeof account.cash !== 'number' || !Number.isFinite(account.cash)) throw new StorageUnavailable('Bank account unreadable')
        if (!state.connect4Wheel || typeof state.connect4Wheel !== 'object' || Array.isArray(state.connect4Wheel)) state.connect4Wheel = {}
        const prev = state.connect4Wheel[playerId] || { seq: 0, total: 0, spins: 0 }
        if (seq <= (Number(prev.seq) || 0)) {
          if (prev.last && prev.last.id === spinId && c4Wheel.validPeg(prev.last.peg)) return { peg: prev.last.peg, balance: Math.round(account.cash), already: true }
          if (attempt === 0) throw bankConflict('Bank wheel ledger reread')
          const mismatch = new Error('Wheel ledger mismatch')
          mismatch.ledger = { seq: Number(prev.seq) || 0, lastId: prev.last ? prev.last.id : null }
          throw mismatch
        }
        const at = nowIso()
        if (payout > 0) {
          account.cash = Math.round(liveBalance(account)) + payout
          account.updatedAt = at
        }
        state.connect4Wheel[playerId] = {
          seq,
          total: (Number(prev.total) || 0) + payout,
          spins: (Number(prev.spins) || 0) + 1,
          last: { id: spinId, peg, payout, at },
        }
        await saveStore(store)
        return { peg, balance: Math.round(account.cash) }
      })
    } catch (err) {
      if (err && err.conflict && attempt < 5) {
        await driveSleep(80 + Math.floor(Math.random() * 160))
        continue
      }
      throw err
    }
  }
}

// ---- Arcade rewards. Earnings are credited once per run and never count as wagers. ----
const ARCADE_MAX_BODY_BYTES = 68 * 1024
const ARCADE_BOARDS = {
  flappy: ['', () => require('./flappy-leaderboard')],
  pool: ['submit', () => require('./pool-leaderboard')],
  solitaire: ['submit', () => require('./pool-leaderboard')],
  ump: ['submit_score', () => require('./ump-leaderboard')],
  wanted: ['submit_score', () => require('./wanted-leaderboard')],
  plane: ['submit', () => require('./plane-leaderboard')],
  golf: ['submit', () => require('./golf-leaderboard')],
}

function arcadeRequest(req) {
  const b = req.body
  try {
    let parsed = b
    if (!b || typeof b !== 'object' || Buffer.isBuffer(b)) {
      if (!b || b.length > ARCADE_MAX_BODY_BYTES) return null
      const text = Buffer.isBuffer(b) ? b.toString('utf8') : (typeof b === 'string' ? b : '')
      if (!text.includes('arcade_payout')) return null
      parsed = JSON.parse(text)
    }
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.action === 'arcade_payout' ? parsed : null
  } catch {
    return null
  }
}

async function creditArcade(playerId, session, game, claim, loaded) {
  if (!arcadeRewards.validClaim(claim.sc, playerId)) throw new Error('Invalid arcade credit')
  for (let attempt = 0; ; attempt++) {
    try {
      return await bankRequestContext.run({ allowWarm: attempt === 0, forceFlush: attempt > 0 }, async () => {
        const store = attempt === 0 && loaded ? loaded : await loadStore(attempt > 0, attempt > 0)
        if (!verifySession(store.secrets, playerId, session)) {
          if (attempt === 0) throw bankConflict('Bank read behind session')
          return { signIn: true }
        }
        const state = store.state
        const account = state.accounts[playerId]
        if (!account || typeof account.cash !== 'number' || !Number.isFinite(account.cash)) throw new StorageUnavailable('Bank account unreadable')
        const result = arcadeRewards.credit(state, playerId, game, claim)
        if (result.duplicate) return { ...result, balance: Math.round(account.cash) }
        if (result.payout > 0) {
          account.cash = Math.round(liveBalance(account)) + result.payout
          account.updatedAt = nowIso()
        }
        await saveStore(store)
        return { ...result, balance: Math.round(account.cash) }
      })
    } catch (err) {
      if (err && err.conflict && attempt < 6) {
        await driveSleep(80 + Math.floor(Math.random() * 160))
        continue
      }
      throw err
    }
  }
}

async function handleArcadePayout(req, res, body) {
  try {
    const game = body.arcade
    if (!arcadeRewards.isGame(game)) { send(res, 400, { ok: false, error: 'Unknown arcade game' }); return }
    const session = cookieValue(req, SESSION_COOKIE_NAME)
    const playerId = signedSessionPlayer(session)
    const needsBank = { ok: false, error: 'Sign in to earn SC', needsBank: true }
    if (!playerId) { send(res, 401, needsBank); return }
    if (process.env.VERCEL_ENV !== 'production' && !/^\/[a-z0-9-]+-preview\/[^/]+$/.test(DRIVE_FILE)) {
      throw new StorageUnavailable('Arcade preview has no isolated bank')
    }
    let store = await loadStore(false)
    if (!verifySession(store.secrets, playerId, session)) store = await loadStore(true, true)
    if (!verifySession(store.secrets, playerId, session)) { send(res, 401, needsBank); return }
    const player = rosterById(playerId).name
    const [action, board] = ARCADE_BOARDS[game]
    const run = body.run && typeof body.run === 'object' && !Array.isArray(body.run) ? { ...body.run } : {}
    delete run.action
    delete run.game
    run.player = player
    run.runToken = body.runToken
    if (action) run.action = action
    if (game === 'pool' || game === 'solitaire') run.game = game
    const ctx = { game, playerId, player, claim: null }
    const out = await arcadeRewards.runHandler(board(), req, run, ctx)
    if (out.status !== 200 || !out.body.ok) { send(res, out.status === 200 ? 400 : out.status, out.body); return }
    if (!ctx.claim) throw new Error('Arcade receipt missing')
    const paid = await creditArcade(playerId, session, game, ctx.claim, store)
    if (paid.signIn) { send(res, 401, needsBank); return }
    send(res, 200, {
      ok: true,
      game,
      player,
      improved: Boolean(out.body.improved),
      ...(out.body.dailyPractice ? { practice: true, dailyPractice: true, message: out.body.message || 'Daily already played, practice run, no SC' } : {}),
      entry: out.body.entry || null,
      entries: out.body.entries || [],
      duplicate: paid.duplicate,
      payout: paid.payout,
      base: paid.base,
      pbBonus: paid.pb,
      topBonus: paid.top,
      balance: paid.balance,
    })
  } catch (err) {
    console.error('arcade payout error:', err && err.message)
    if (!res.headersSent) {
      if (err && (err.conflict || err.storage)) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
      else send(res, 500, { ok: false, error: 'Payout unavailable' })
    }
  }
}


// ---- Stackcade Daily Wheel (1 free spin per player per Eastern Time day, CAS-protected) ----
// Launch bonus: 1 extra spin for every player on the ET day it was granted; expires at midnight ET.
function stackcadeBonusActive(state, today) {
  const b = state && state.stackcadeBonus
  return Boolean(b && typeof b === 'object' && b.day === today)
}
function stackcadeSpinsUsed(row, today) {
  if (!row || row.lastDay !== today) return 0
  return Number.isInteger(row.spinsToday) && row.spinsToday > 0 ? row.spinsToday : 1
}
function publicStackcadeWheel(state) {
  const sw = require('./stackcade-wheel')
  const today = sw.easternDay()
  const raw = state && state.stackcadeWheel && typeof state.stackcadeWheel === 'object' && !Array.isArray(state.stackcadeWheel)
    ? state.stackcadeWheel
    : {}
  const bonus = stackcadeBonusActive(state, today)
  const allowed = 1 + (bonus ? 1 : 0)
  const players = {}
  const ids = new Set([...Object.keys(raw), ...(bonus ? BANK_ROSTER.map((r) => r.id) : [])])
  for (const pid of ids) {
    const row = raw[pid] && typeof raw[pid] === 'object' ? raw[pid] : {}
    const used = stackcadeSpinsUsed(row, today)
    players[pid] = {
      lastDay: typeof row.lastDay === 'string' ? row.lastDay : null,
      spunToday: used >= allowed,
      spinsUsedToday: used,
      spinsAllowed: allowed,
      spinsLeft: Math.max(0, allowed - used),
      bonusActive: bonus,
      spins: Number(row.spins) || 0,
      total: Number(row.total) || 0,
      last: row.lastDay === today ? row.last || null : row.last || null,
    }
  }
  return { today, timeZone: 'America/New_York', bonusActive: bonus, players }
}

function isStackcadeWheelRequest(req) {
  const b = req.body
  try {
    if (b && typeof b === 'object' && !Buffer.isBuffer(b)) {
      if (b.action !== 'stackcade_wheel_spin') return false
      req.stackcadeWheelBody = b
      return true
    }
    const text = Buffer.isBuffer(b) ? (b.length <= 2048 ? b.toString('utf8') : '') : (typeof b === 'string' && b.length <= 2048 ? b : '')
    if (!text.includes('stackcade_wheel_spin')) return false
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || parsed.action !== 'stackcade_wheel_spin') return false
    req.stackcadeWheelBody = parsed
    return true
  } catch {
    return false
  }
}

async function handleStackcadeWheelSpin(req, res) {
  try {
    const sw = require('./stackcade-wheel')
    const session = cookieValue(req, SESSION_COOKIE_NAME)
    const playerId = signedSessionPlayer(session)
    const needsBank = { ok: false, error: 'Sign in to spin the Daily Wheel', needsBank: true }
    if (!playerId || !rosterById(playerId)) { send(res, 401, needsBank); return }
    // Preview deployments must never pay into the live bank.
    if (process.env.VERCEL_ENV !== 'production' && !/^\/[a-z0-9-]+-preview\/[^/]+$/.test(DRIVE_FILE)) {
      throw new StorageUnavailable('Stackcade wheel preview has no isolated bank')
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await bankRequestContext.run({ allowWarm: false, forceFlush: true }, async () => {
          const store = await loadStore(true, true)
          if (!verifySession(store.secrets, playerId, session)) return { signIn: true }
          const state = store.state
          const account = state.accounts[playerId]
          if (!account || typeof account.cash !== 'number' || !Number.isFinite(account.cash)) {
            throw new StorageUnavailable('Bank account unreadable')
          }
          if (!state.stackcadeWheel || typeof state.stackcadeWheel !== 'object' || Array.isArray(state.stackcadeWheel)) {
            state.stackcadeWheel = {}
          }
          const today = sw.easternDay()
          const prev = state.stackcadeWheel[playerId] || { lastDay: null, spins: 0, total: 0, last: null, ledger: [] }
          const bonusToday = stackcadeBonusActive(state, today)
          const allowedToday = 1 + (bonusToday ? 1 : 0)
          const usedToday = stackcadeSpinsUsed(prev, today)
          if (usedToday >= allowedToday) {
            return {
              alreadySpun: true,
              today,
              last: prev.last || null,
              balance: Math.round(liveBalance(account)),
              stackcadeWheel: publicStackcadeWheel(state),
            }
          }
          const peg = sw.roll()
          const rolled = sw.outcome(peg)
          const payout = rolled.payout
          if (!sw.PAYOUTS.has(payout)) throw new Error('Invalid stackcade wheel payout')
          const spinId = 'sw-' + today + '-' + crypto.randomBytes(6).toString('hex')
          const at = nowIso()
          account.cash = Math.round(liveBalance(account)) + payout
          account.updatedAt = at
          const entry = { id: spinId, day: today, peg, wedge: rolled.wedge, label: rolled.label, kind: rolled.kind, payout, at }
          const prevLedger = Array.isArray(prev.ledger) ? prev.ledger : []
          state.stackcadeWheel[playerId] = {
            lastDay: today,
            spinsToday: usedToday + 1,
            spins: (Number(prev.spins) || 0) + 1,
            total: (Number(prev.total) || 0) + payout,
            last: entry,
            ledger: [...prevLedger, { id: spinId, day: today, peg, payout, at }].slice(-60),
          }
          await saveStore(store)
          return {
            ok: true,
            today,
            spinId,
            peg,
            wedge: rolled.wedge,
            label: rolled.label,
            kind: rolled.kind,
            payout,
            balance: Math.round(account.cash),
            stackcadeWheel: publicStackcadeWheel(state),
          }
        })
        if (result.signIn) { send(res, 401, needsBank); return }
        if (result.alreadySpun) {
          send(res, 409, { ok: false, alreadySpun: true, error: 'Already spun today — resets at midnight ET', ...result })
          return
        }
        send(res, 200, result)
        return
      } catch (err) {
        if (err && err.conflict && attempt < 6) {
          await driveSleep(80 + Math.floor(Math.random() * 160))
          continue
        }
        throw err
      }
    }
  } catch (err) {
    console.error('stackcade wheel error:', err && err.message)
    if (!res.headersSent) {
      if (err && (err.conflict || err.storage)) send(res, 503, { ok: false, error: 'Storage temporarily unavailable' })
      else send(res, 500, { ok: false, error: 'Wheel unavailable' })
    }
  }
}
