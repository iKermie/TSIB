'use strict'
// Stack Fishing rod ranks (Iron 1 -> Radiant). Shared by stackmarket-bank and fishing-leaderboard.
// Every landed fish (banked, sold or released; never snaps, misses or Sunken Cases) counts once,
// server-side, keyed by the signed cast nonce. Ranks are derived from the count, never stored.

const TIERS = [
  { tier: 'iron', name: 'Iron', per: 10, color: '#7d8471', accent: '#b9bfae' },
  { tier: 'bronze', name: 'Bronze', per: 20, color: '#a9713f', accent: '#e0a86a' },
  { tier: 'silver', name: 'Silver', per: 35, color: '#a9b4bf', accent: '#e6edf3' },
  { tier: 'gold', name: 'Gold', per: 50, color: '#d9a928', accent: '#ffe08a' },
  { tier: 'platinum', name: 'Platinum', per: 75, color: '#3fb6c4', accent: '#9ff0f7' },
  { tier: 'diamond', name: 'Diamond', per: 100, color: '#b388ff', accent: '#e0ccff' },
  { tier: 'ascendant', name: 'Ascendant', per: 150, color: '#2fbf71', accent: '#8ff0b8' },
  { tier: 'immortal', name: 'Immortal', per: 200, color: '#c9364f', accent: '#ff8aa0' },
  { tier: 'radiant', name: 'Radiant', per: 0, color: '#fff1b8', accent: '#fffbe6' },
]
const RADIANT_STEP = 500

// 25 ranks. min = fish caught needed to reach that rank.
const RANKS = []
{
  let min = 0
  for (let t = 0; t < TIERS.length - 1; t++) {
    for (let d = 1; d <= 3; d++) {
      RANKS.push({ index: RANKS.length, tier: TIERS[t].tier, tierName: TIERS[t].name, division: d, name: TIERS[t].name + ' ' + d, min, color: TIERS[t].color, accent: TIERS[t].accent })
      const last = t === TIERS.length - 2 && d === 3
      min += last ? RADIANT_STEP : TIERS[t].per
    }
  }
  const r = TIERS[TIERS.length - 1]
  RANKS.push({ index: RANKS.length, tier: r.tier, tierName: r.name, division: 0, name: r.name, min, color: r.color, accent: r.accent })
}

// Perks per rank index. Iron 1 is the plain rod. Each rank-up adds a little; Radiant jumps more.
// weightMul multiplies the rolled weight; ceiling widens the species weight span (like the old lines);
// rareShift moves probability mass from Common/Uncommon into Rare+; reelLoss is how much of the
// out-of-zone reel loss remains (line strength); noSnapRare stops Rare+ fish from snapping the line.
const PERKS = RANKS.map((rk) => {
  const i = rk.index
  const radiant = i === RANKS.length - 1
  const steps = Math.min(i, 23)
  return {
    weightMul: round3(1 + steps * 0.004 + (radiant ? 0.028 : 0)),
    ceiling: round3(steps * 0.01 + (radiant ? 0.07 : 0)),
    rareShift: round3(steps * 0.002 + (radiant ? 0.014 : 0)),
    reelLoss: round3(1 - (steps * 0.015 + (radiant ? 0.155 : 0))),
    noSnapRare: radiant,
  }
})
function round3(n) { return Math.round(n * 1000) / 1000 }

const RARE_PLUS_CAP = 0.70
const MAX_WEIGHT = 500
const MAX_COUNTED = 400

const ROSTER = [
  ['kermie', 'Kermie'], ['mattio', 'Mattio'], ['chin', 'Chin'], ['ian', 'Ian'], ['coach-sully', 'Coach Sully'],
  ['ryan', 'Ryan'], ['norm', 'Norm'], ['kirsten', 'Kirsten'], ['doof', 'Doof'], ['izzi', 'Izzi'],
]
const keyOf = (s) => String(s || '').normalize('NFKC').trim().toLowerCase()
function rosterIdByName(name) {
  const k = keyOf(name)
  const row = ROSTER.find(([, n]) => n.toLowerCase() === k)
  return row ? row[0] : null
}
function rosterName(id) {
  const row = ROSTER.find(([i]) => i === id)
  return row ? row[1] : null
}

function cleanCount(n) { return Number.isInteger(n) && n > 0 ? n : 0 }

function rankIndexFor(catches) {
  const n = cleanCount(catches)
  let idx = 0
  for (let i = 0; i < RANKS.length; i++) if (n >= RANKS[i].min) idx = i
  return idx
}

// Public rank view for a catch count.
function rankView(catches) {
  const n = cleanCount(catches)
  const i = rankIndexFor(n)
  const rk = RANKS[i]
  const next = i + 1 < RANKS.length ? RANKS[i + 1] : null
  const p = PERKS[i]
  return {
    catches: n,
    index: i,
    tier: rk.tier,
    division: rk.division,
    name: rk.name,
    color: rk.color,
    accent: rk.accent,
    rankStart: rk.min,
    next: next ? next.name : null,
    nextAt: next ? next.min : null,
    progress: next ? n - rk.min : null,
    needed: next ? next.min - rk.min : null,
    toNext: next ? next.min - n : 0,
    maxed: !next,
    perks: { weightMul: p.weightMul, ceiling: p.ceiling, rareShift: p.rareShift, reelLoss: p.reelLoss, noSnapRare: p.noSnapRare },
  }
}

function perksFor(index) {
  return Number.isInteger(index) && index >= 0 && index < PERKS.length ? PERKS[index] : PERKS[0]
}

// Tier weights after the rod's Rare+ shift, then capped so Rare+ never exceeds RARE_PLUS_CAP.
function shiftedTiers(baseTiers, index) {
  const p = perksFor(index)
  const t = baseTiers.slice()
  if (p.rareShift > 0) {
    const low = t[0] + t[1]
    const move = low * p.rareShift
    const high = t[2] + t[3] + t[4] + t[5]
    t[0] -= move * (t[0] / low)
    t[1] -= move * (t[1] / low)
    for (let i = 2; i < 6; i++) t[i] += move * (t[i] / high)
  }
  const total = t.reduce((a, b) => a + b, 0)
  const rare = t[2] + t[3] + t[4] + t[5]
  if (rare / total > RARE_PLUS_CAP) {
    const lowSum = t[0] + t[1]
    const wantLow = rare * (1 - RARE_PLUS_CAP) / RARE_PLUS_CAP
    const k = wantLow / lowSum
    t[0] *= k
    t[1] *= k
  }
  return t
}

function rarePlusChance(tiers) {
  const total = tiers.reduce((a, b) => a + b, 0)
  return (tiers[2] + tiers[3] + tiers[4] + tiers[5]) / total
}

// ---- catch ledger in the bank: state.rodRanks ----
function ledgerOf(state) {
  const r = state.rodRanks
  return r && typeof r === 'object' && !Array.isArray(r) ? r : null
}

// Past catches we can prove: sold fish (state.fishSales) plus posted catches (fishing board usedCasts).
// Released fish were never recorded anywhere, so they can't be credited.
function historyCounts(state, fishingDoc) {
  const seen = new Map() // nonce -> playerId
  const sales = Array.isArray(state && state.fishSales) ? state.fishSales : []
  for (const row of sales) {
    if (!row || typeof row.id !== 'string' || typeof row.playerId !== 'string') continue
    if (!rosterName(row.playerId)) continue
    if (row.fish === 'Calhoun' || /^Sunken /.test(String(row.fish || ''))) {
      if (/^Sunken /.test(String(row.fish || ''))) continue
    }
    if (!seen.has(row.id)) seen.set(row.id, row.playerId)
  }
  const used = fishingDoc && Array.isArray(fishingDoc.usedCasts) ? fishingDoc.usedCasts : []
  for (const row of used) {
    if (!row || typeof row.id !== 'string' || typeof row.player !== 'string') continue
    const pid = rosterIdByName(row.player)
    if (!pid) continue
    if (!seen.has(row.id)) seen.set(row.id, pid)
  }
  const counts = {}
  for (const [id] of ROSTER) counts[id] = 0
  for (const pid of seen.values()) counts[pid] += 1
  return { counts, ids: seen }
}

// Seeds the ledger once from history. Returns true if it changed the state.
function seedLedger(state, fishingDoc, now) {
  if (ledgerOf(state) && state.rodRanks.seededAt) return false
  const { counts, ids } = historyCounts(state, fishingDoc)
  const players = {}
  for (const [id] of ROSTER) players[id] = { base: counts[id] || 0, counted: [] }
  state.rodRanks = { version: 1, seededAt: now, players }
  // Remember the history nonces so a late post/sell retry of an old catch can't count twice.
  const seeded = []
  for (const [nonce] of ids) seeded.push(nonce)
  state.rodRanks.seeded = seeded.slice(-2000)
  return true
}

function playerRow(state, playerId) {
  const led = ledgerOf(state)
  if (!led || !led.players || typeof led.players !== 'object') return null
  const row = led.players[playerId]
  return row && typeof row === 'object' ? row : null
}

function catchesOf(state, playerId) {
  const row = playerRow(state, playerId)
  if (!row) return 0
  return cleanCount(row.base) + (Array.isArray(row.counted) ? row.counted.length : 0)
}

// Records one landed fish for playerId. Idempotent per nonce. Returns { counted, before, after }.
function recordCatch(state, playerId, nonce) {
  const led = ledgerOf(state)
  if (!led || !rosterName(playerId) || typeof nonce !== 'string' || !nonce) return { counted: false }
  if (!led.players || typeof led.players !== 'object') led.players = {}
  let row = playerRow(state, playerId)
  if (!row) { row = { base: 0, counted: [] }; led.players[playerId] = row }
  if (!Array.isArray(row.counted)) row.counted = []
  const before = catchesOf(state, playerId)
  if (Array.isArray(led.seeded) && led.seeded.includes(nonce)) return { counted: false, before, after: before }
  for (const id of Object.keys(led.players)) {
    const other = led.players[id]
    if (other && Array.isArray(other.counted) && other.counted.includes(nonce)) return { counted: false, before, after: before }
  }
  row.counted.push(nonce)
  if (row.counted.length > MAX_COUNTED) {
    const drop = row.counted.length - MAX_COUNTED
    row.counted = row.counted.slice(drop)
    row.base = cleanCount(row.base) + drop
  }
  return { counted: true, before, after: before + 1 }
}

function allRanks(state) {
  const out = {}
  for (const [id, name] of ROSTER) out[id] = { player: name, ...rankView(catchesOf(state, id)) }
  return out
}

// ---- line refund (production migration, runs once) ----
const LINE_PRICES = { braided: 2000, titanium: 7500 }
function lineRefundPlan(state) {
  const gear = state && state.fishingGear && typeof state.fishingGear === 'object' ? state.fishingGear : {}
  const plan = []
  for (const [pid] of ROSTER) {
    const g = gear[pid]
    if (!g || typeof g !== 'object') continue
    const owned = new Set()
    if (Array.isArray(g.lines)) for (const l of g.lines) if (LINE_PRICES[l]) owned.add(l)
    const paid = {}
    if (Array.isArray(g.purchases)) for (const p of g.purchases) {
      if (p && LINE_PRICES[p.itemId]) { owned.add(p.itemId); paid[p.itemId] = Number.isFinite(p.price) && p.price > 0 ? Math.round(p.price) : LINE_PRICES[p.itemId] }
    }
    for (const l of ['braided', 'titanium']) {
      if (owned.has(l)) plan.push({ playerId: pid, itemId: l, amount: paid[l] || LINE_PRICES[l] })
    }
  }
  return plan
}

function applyLineRefund(state, now) {
  if (state.rodLineRefund && state.rodLineRefund.done) return { applied: false, refunds: state.rodLineRefund.refunds || [] }
  const plan = lineRefundPlan(state)
  const refunds = []
  for (const r of plan) {
    const acct = state.accounts && state.accounts[r.playerId]
    if (!acct || typeof acct.cash !== 'number' || !Number.isFinite(acct.cash)) continue
    acct.cash = Math.round(acct.cash) + r.amount
    acct.updatedAt = now
    refunds.push({ ...r, balance: acct.cash })
  }
  const gear = state.fishingGear && typeof state.fishingGear === 'object' ? state.fishingGear : {}
  for (const pid of Object.keys(gear)) {
    const g = gear[pid]
    if (!g || typeof g !== 'object') continue
    g.lines = []
    g.line = null
  }
  state.rodLineRefund = { done: true, at: now, refunds }
  return { applied: true, refunds }
}

// Admin starting-credit: raise a player's catch count up to a floor. Never lowers it.
// Returns { ok, raised, before, after, rank } or { ok: false, error }.
function raiseCatchFloor(state, playerId, floor, now, reason) {
  if (!rosterName(playerId)) return { ok: false, error: 'Unknown player' }
  if (!Number.isInteger(floor) || floor < 0 || floor > 100000) return { ok: false, error: 'floor must be an integer from 0 to 100000' }
  const led = ledgerOf(state)
  if (!led || !led.seededAt) return { ok: false, error: 'Rod ranks are not seeded yet' }
  if (!led.players || typeof led.players !== 'object' || Array.isArray(led.players)) led.players = {}
  let row = playerRow(state, playerId)
  if (!row) { row = { base: 0, counted: [] }; led.players[playerId] = row }
  const before = catchesOf(state, playerId)
  if (before >= floor) return { ok: true, raised: false, before, after: before, rank: rankView(before) }
  const base = Number.isInteger(row.base) ? row.base : 0
  row.base = base + (floor - before)
  const after = catchesOf(state, playerId)
  if (!Array.isArray(led.credits)) led.credits = []
  led.credits.push({
    playerId,
    floor,
    before,
    after,
    added: after - before,
    at: now,
    reason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : 'starting catch credit',
  })
  if (led.credits.length > 200) led.credits = led.credits.slice(-200)
  return { ok: true, raised: true, before, after, rank: rankView(after) }
}

module.exports = {
  TIERS, RANKS, PERKS, RARE_PLUS_CAP, MAX_WEIGHT, RADIANT_STEP, LINE_PRICES,
  rankIndexFor, rankView, perksFor, shiftedTiers, rarePlusChance,
  rosterIdByName, rosterName, ledgerOf, historyCounts, seedLedger, catchesOf, recordCatch, allRanks,
  lineRefundPlan, applyLineRefund, raiseCatchFloor,
}
