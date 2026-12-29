'use strict'
const crypto = require('node:crypto')
const zlib = require('node:zlib')
const engine = require('./blackjack-engine')

const COOKIE = 'kermie_bj_table_v1'
const IDLE_MS = 2 * 60 * 60 * 1000
const COOKIE_MAX_AGE = 30 * 24 * 60 * 60
const PLAY_ACTIONS = new Set(['blackjack_deal', 'blackjack_hit', 'blackjack_stand', 'blackjack_double', 'blackjack_split', 'blackjack_insure', 'blackjack_decline_insurance'])

function key() {
  const material = process.env.STACK_ENCRYPTION_SECRET
  if (!material) throw new Error('Blackjack table encryption unavailable')
  return crypto.createHash('sha256').update('stack-blackjack-table-v1:' + material).digest()
}
function seal(t) {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([c.update(zlib.deflateRawSync(Buffer.from(JSON.stringify(t)))), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64url')
}
// The table cookie only names the table and the sequence number this browser last saw.
function reference(t) { return { v: 2, kind: 'ref', playerId: t.playerId, id: t.id, seq: t.seq } }
function openAny(value) { return open(value, true) }
function open(value, any) {
  if (typeof value !== 'string' || !value || value.length > 20000) return null
  try {
    const b = Buffer.from(value, 'base64url')
    if (b.length < 29) return null
    const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12))
    d.setAuthTag(b.subarray(12, 28))
    const plain = Buffer.concat([d.update(b.subarray(28)), d.final()])
    const t = JSON.parse(zlib.inflateRawSync(plain).toString('utf8'))
    if (t && t.v === 1) return t
    if (any && t && t.v === 2 && t.kind === 'ref' && typeof t.id === 'string' && Number.isSafeInteger(t.seq)) return t
    return null
  } catch { return null }
}
function appendCookie(res, cookie) {
  const prev = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined
  const list = prev ? (Array.isArray(prev) ? prev.slice() : [prev]) : []
  const filtered = list.filter(c => !String(c).startsWith(COOKIE + '='))
  filtered.push(cookie)
  res.setHeader('Set-Cookie', filtered.length === 1 ? filtered[0] : filtered)
}
function setCookie(res, t) {
  const value = seal(reference(t))
  appendCookie(res, COOKIE + '=' + value + '; HttpOnly; Secure; SameSite=Lax; Path=/api/stackmarket-bank; Max-Age=' + COOKIE_MAX_AGE)
}
function clearCookie(res) {
  appendCookie(res, COOKIE + '=; HttpOnly; Secure; SameSite=Lax; Path=/api/stackmarket-bank; Max-Age=0')
}

// Preserve existing cookies when the session cookie is replaced or cleared.
function mergeSessionCookie(res, tableCookie) {
  if (tableCookie) appendCookie(res, tableCookie)
}

function create({ playerId, amount, bankBalance, authNonce, rig, board, stats, baseGame }) {
  const now = Date.now()
  return {
    v: 1,
    id: crypto.randomBytes(16).toString('hex'),
    playerId,
    authNonce,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + IDLE_MS,
    seq: 0,
    hands: 0,
    chips: amount,
    buyIn: amount,
    bankBalance,
    rig: rig || null,
    game: null,
    stats: stats || { wins: 0, losses: 0, pushes: 0, blackjacks: 0 },
    delta: { net: 0, hands: 0, rounds: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, wagered: 0, biggestWin: 0, lastPlayedAt: null },
    payouts: [],
    board: board || { leaderboard: [], biggestPayouts: [] },
    previousId: baseGame || null,
  }
}

function playable(g) { return !!g && (g.phase === 'player' || g.phase === 'insurance') }

function mergeBoard(board, playerId, delta, payouts) {
  const src = board || { leaderboard: [], biggestPayouts: [] }
  const rows = (src.leaderboard || []).map(r => ({ ...r }))
  if (delta && delta.rounds > 0) {
    let row = rows.find(r => r.playerId === playerId)
    if (!row) {
      row = { playerId, name: engine.LB_NAMES[playerId], net: 0, hands: 0, rounds: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, wagered: 0, biggestWin: 0, lastPlayedAt: null }
      rows.push(row)
    }
    for (const k of ['net', 'hands', 'rounds', 'wins', 'losses', 'pushes', 'blackjacks', 'wagered']) row[k] = (Number(row[k]) || 0) + (Number(delta[k]) || 0)
    row.biggestWin = Math.max(Number(row.biggestWin) || 0, delta.biggestWin || 0)
    row.lastPlayedAt = delta.lastPlayedAt
  }
  rows.sort((a, b) => b.net - a.net || b.biggestWin - a.biggestWin || b.hands - a.hands || String(a.playerId).localeCompare(String(b.playerId)))
  const all = [...(src.biggestPayouts || []), ...(payouts || [])]
  all.sort((a, b) => b.payout - a.payout || String(b.at || '').localeCompare(String(a.at || '')))
  return { leaderboard: rows, biggestPayouts: all.slice(0, 5) }
}

function settle(t) {
  const g = t.game
  t.chips += g.totalPayout
  t.stats = { ...t.stats }
  if (g.net > 0) t.stats.wins++
  else if (g.net < 0) t.stats.losses++
  else t.stats.pushes++
  if (g.hands.some(h => h.outcome === 'blackjack')) t.stats.blackjacks++
  const temp = { leaderboard: { [t.playerId]: { ...t.delta } }, biggestPayouts: t.payouts.slice() }
  engine.recordLeaderboard(temp, t.playerId, g, g.finishedAt)
  t.delta = temp.leaderboard[t.playerId]
  t.payouts = temp.biggestPayouts
}

// Used by automatic settlement: finish an unfinished hand with the normal engine rules.
function finish(t) {
  if (!playable(t.game)) return
  if (t.game.phase === 'insurance') {
    const r = engine.applyAction(t.game, 'decline_insurance', t.chips)
    if (!r.ok) throw new Error(r.error)
  }
  let guard = 0
  while (playable(t.game)) {
    if (++guard > 10) throw new Error('Unable to finish Blackjack hand')
    const r = engine.applyAction(t.game, 'stand', t.chips)
    if (!r.ok) throw new Error(r.error)
  }
  settle(t)
}

function play(t, action, body) {
  if (Date.now() >= t.expiresAt) return { ok: false, status: 409, error: 'Your table session expired. Cash out to return your chips.' }
  let next // caller passes a decoded copy
  if (action === 'blackjack_deal') {
    if (playable(t.game)) return { ok: false, status: 400, error: 'Finish the hand in play first.' }
    const bet = Number(body.bet)
    if (!Number.isInteger(bet) || bet < 5 || bet > 10000) return { ok: false, status: 400, error: 'Bet must be a whole amount from 5 to 10,000 SC' }
    if (bet > t.chips) return { ok: false, status: 400, error: 'Not enough table chips' }
    const rig = t.playerId === 'kermie' && !!t.rig && !t.rig.used
    const game = engine.startGame({ bet, rig, rand: n => crypto.randomInt(n) })
    if (rig) t.rig.used = true
    if (rig && t.rig.hidePayout) game.hidePayout = true
    t.chips -= bet
    t.hands += 1
    t.game = game
  } else {
    if (!playable(t.game)) return { ok: false, status: 400, error: 'No hand in play. Deal first.' }
    const r = engine.applyAction(t.game, action.slice('blackjack_'.length), t.chips)
    if (!r.ok) return { ok: false, status: 400, error: r.error }
    t.chips -= r.extra
  }
  if (t.game.phase === 'done') {
    settle(t)
    // Keep only the visible result once the hand is finished.
    delete t.game.deck
    delete t.game.next
  }
  t.seq += 1
  t.updatedAt = Date.now()
  t.expiresAt = t.updatedAt + IDLE_MS
  return { ok: true }
}

function publicGame(t) {
  return engine.publicGame(t.game, t.chips)
}

module.exports = { COOKIE, IDLE_MS, PLAY_ACTIONS, seal, open, openAny, reference, setCookie, clearCookie, appendCookie, mergeSessionCookie, create, playable, play, finish, mergeBoard, publicGame }
