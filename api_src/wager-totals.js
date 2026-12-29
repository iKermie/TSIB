'use strict'
// All-time StackCash wagered across the site. Counts stakes only, never payouts or income.
// Stored on the bank as state.wagerTotals = { v, cases, markets, blackjack, roulette, other, since }.
// History seed (computed once, from the bank state before the first tracked wager):
//   markets   - exact: every Market bet is still stored in state.bets.
//   roulette  - exact: rouletteStats keeps lifetime wagered.
//   other     - exact: Neon Rocket (crash) lifetime wagered in neonArchive + neonRounds + live rounds.
//   blackjack - exact for cashed-out tables: blackjack leaderboard keeps lifetime wagered
//               (base stake, doubles, splits and insurance). Open tables are added separately.
//   cases     - estimated: only the number of openings is stored, so openings x the average
//               price of that player's known case drops. Completed case battles count both sides.

const CATEGORIES = ['cases', 'markets', 'blackjack', 'roulette', 'other']
const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const arr = (v) => (Array.isArray(v) ? v : [])
const sum = (list, key) => list.reduce((s, row) => s + (row ? n(row[key]) : 0), 0)

function handStake(game) {
  if (!game || (game.phase !== 'player' && game.phase !== 'insurance')) return 0
  return sum(arr(game.hands), 'bet') + n(game.insurance && game.insurance.bet)
}

function tableStake(t) {
  if (!t) return 0
  return n(t.delta && t.delta.wagered) + handStake(t.game)
}

function caseSeed(state, catalog) {
  const price = {}
  for (const c of arr(catalog.cases)) price[c.id] = n(c.price)
  for (const [old, next] of Object.entries(obj(catalog.legacyCaseIds))) if (!price[old] && price[next]) price[old] = price[next]
  // Credit a traded-away drop back to the player who opened it.
  const opener = new Map()
  for (const sale of arr(state.recentSkinSales)) if (sale && sale.itemId && sale.sellerId) opener.set(sale.itemId, sale.sellerId)
  const battleItems = new Set()
  let battles = 0
  for (const b of arr(state.caseBattles)) {
    if (!b || b.status !== 'completed') continue
    battles += 2 * n(b.price)
    for (const r of [b.creatorRoll, b.challengerRoll]) if (r && r.id) battleItems.add(r.id)
  }
  const seen = {}
  let all = 0, allCount = 0
  const cases = obj(state.cases)
  for (const [pid, c] of Object.entries(cases)) {
    for (const item of arr(c && c.inventory)) {
      if (!item || battleItems.has(item.id)) continue
      const p = price[item.caseId]
      if (!p) continue
      const who = opener.get(item.id) || pid
      const s = seen[who] || (seen[who] = { sum: 0, count: 0 })
      s.sum += p; s.count++; all += p; allCount++
    }
  }
  const prices = arr(catalog.cases).map((c) => n(c.price)).filter(Boolean).sort((a, b) => a - b)
  const fallback = allCount ? all / allCount : (prices[Math.floor(prices.length / 2)] || 0)
  let total = battles
  for (const [pid, c] of Object.entries(cases)) {
    const opened = n(c && c.opened)
    if (!opened) continue
    const s = seen[pid]
    if (s && s.count >= opened) total += s.sum
    else total += s ? s.sum + (opened - s.count) * (s.sum / s.count) : opened * fallback
  }
  return Math.round(total)
}

function seed(state, catalog) {
  const rouletteStats = Object.values(obj(state.rouletteStats))
  const roulette = rouletteStats.length
    ? sum(rouletteStats, 'wagered')
    : sum(arr(state.rouletteSpins).concat(arr(state.rouletteHistory)), 'wager')
  const rounds = arr(state.crashRounds)
  const ids = new Set(rounds.map((r) => String(r && r.roundId)))
  const other = sum(Object.values(obj(state.neonArchive)), 'wagered') + sum(rounds, 'stake') +
    sum(Object.entries(obj(state.neonRounds)).filter(([id]) => !ids.has(id)).map(([, r]) => r), 's')
  const bj = obj(state.blackjack)
  const blackjack = sum(Object.values(obj(bj.leaderboard)), 'wagered') +
    Object.values(obj(bj.games)).reduce((s, g) => s + handStake(g), 0)
  return {
    v: 1,
    cases: caseSeed(state, catalog),
    markets: Math.round(sum(arr(state.bets), 'amount')),
    blackjack: Math.round(blackjack),
    roulette: Math.round(roulette),
    other: Math.round(other),
    since: new Date().toISOString(),
  }
}

function stored(state) {
  const w = state && state.wagerTotals
  return w && typeof w === 'object' && w.v === 1 ? w : null
}

// Adds a stake. history() returns the bank state as it was before this request touched it.
function add(state, category, amount, history, catalog) {
  if (!CATEGORIES.includes(category)) throw new Error('Unknown wager category')
  const value = n(amount)
  if (!value) return
  let w = stored(state)
  if (!w) w = state.wagerTotals = seed(history(), catalog)
  w[category] = n(w[category]) + value
}

function view(w, openBlackjack) {
  const categories = {}
  let total = 0
  for (const k of CATEGORIES) {
    categories[k] = Math.round(n(w[k]) + (k === 'blackjack' ? n(openBlackjack) : 0))
    total += categories[k]
  }
  return { ok: true, total, categories, updatedAt: new Date().toISOString() }
}

module.exports = { CATEGORIES, seed, stored, add, view, tableStake }
