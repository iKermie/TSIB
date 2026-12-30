// Stack Pro Shop for Stack Fishing. Shared by stackmarket-bank and fishing-leaderboard.
// Gear lives in the bank (state.fishingGear[playerId]). A geared cast carries its gear in the
// signed cast token, so posting and selling both replay the same server-side boosted roll.

const LURES = {
  spinner: { id: 'spinner', name: 'Spinner', price: 500, casts: 25, weightMul: 1.15, tiers: null },
  glow: { id: 'glow', name: 'Glow Jig', price: 1500, casts: 25, weightMul: 1, tiers: [38, 25, 20, 11, 4.6, 1.4] },
  golden: { id: 'golden', name: 'Golden Lure', price: 5000, casts: 10, weightMul: 1.5, tiers: [24, 21, 24, 18, 9, 4] },
}
const LINES = {
  braided: { id: 'braided', name: 'Braided', price: 2000, ceiling: 0.2 },
  titanium: { id: 'titanium', name: 'Titanium', price: 7500, ceiling: 0.4 },
}
const rodRanks = require('./rod-ranks')
const MAX_WEIGHT = 500
const MAX_PACKS = 10
const MAX_PURCHASES = 60
const RID = /^[a-f0-9]{32}$/

const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k)
const isLure = (k) => has(LURES, k)
const isLine = (k) => has(LINES, k)

function rng(seed) {
  let a = seed >>> 0
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Gear code: "lure:line" (legacy casts) or "lure:line:rN" where N is the rod rank index (1-24).
const ROD_RE = /^r([1-9]|1[0-9]|2[0-4])$/
function encode(lure, line, rod) {
  const base = (isLure(lure) ? lure : '') + ':' + (isLine(line) ? line : '')
  const r = Number.isInteger(rod) && rod > 0 && rod < rodRanks.RANKS.length ? rod : 0
  if (base === ':' && !r) return ''
  return r ? base + ':r' + r : base
}
function decode(code) {
  if (typeof code !== 'string' || code.length > 32) return null
  const parts = code.split(':')
  if (parts.length !== 2 && parts.length !== 3) return null
  const [lure, line] = parts
  if ((lure && !isLure(lure)) || (line && !isLine(line))) return null
  let rod = 0
  if (parts.length === 3) {
    const m = ROD_RE.exec(parts[2])
    if (!m) return null
    rod = Number(m[1])
  }
  if (!lure && !line && !rod) return null
  return { lure: lure || null, line: line || null, rod }
}

// Only called for casts that carry gear. Plain casts keep the original roll.
function rollBoosted(seed, speciesList, baseTiers, gear) {
  const lure = gear.lure ? LURES[gear.lure] : null
  const line = gear.line ? LINES[gear.line] : null
  const rod = Number.isInteger(gear.rod) && gear.rod > 0 ? gear.rod : 0
  const perk = rodRanks.perksFor(rod)
  const lureTiers = (lure && lure.tiers) || baseTiers
  const tiers = rod ? rodRanks.shiftedTiers(lureTiers, rod) : lureTiers
  const rand = rng(seed)
  const total = tiers.reduce((a, b) => a + b, 0)
  let pick = rand() * total
  let tier = 0
  for (let i = 0; i < tiers.length; i++) {
    pick -= tiers[i]
    if (pick < 0) { tier = i; break }
    tier = i
  }
  const pool = speciesList.filter((s) => s.tier === tier)
  const species = pool[Math.floor(rand() * pool.length) % pool.length]
  const span = (species.wMax - species.wMin) * (1 + (line ? line.ceiling : 0) + (rod ? perk.ceiling : 0))
  const raw = (species.wMin + rand() * span) * (lure ? lure.weightMul : 1) * (rod ? perk.weightMul : 1)
  const weight = Math.min(MAX_WEIGHT, Math.round(raw * 10) / 10)
  return { species, weight }
}

function gearOf(state, playerId) {
  const all = state.fishingGear && typeof state.fishingGear === 'object' ? state.fishingGear : (state.fishingGear = {})
  const g = all[playerId] && typeof all[playerId] === 'object' ? all[playerId] : (all[playerId] = {})
  if (!g.lures || typeof g.lures !== 'object') g.lures = {}
  if (!Array.isArray(g.lines)) g.lines = []
  if (!Array.isArray(g.purchases)) g.purchases = []
  for (const k of Object.keys(LURES)) {
    const n = g.lures[k]
    g.lures[k] = Number.isInteger(n) && n > 0 ? n : 0
  }
  g.lines = g.lines.filter((k, i, arr) => isLine(k) && arr.indexOf(k) === i)
  g.lure = isLure(g.lure) && g.lures[g.lure] > 0 ? g.lure : null
  g.line = isLine(g.line) && g.lines.includes(g.line) ? g.line : null
  return g
}

function peek(state, playerId) {
  const g = state.fishingGear && state.fishingGear[playerId]
  if (!g || typeof g !== 'object') return { lures: { spinner: 0, glow: 0, golden: 0 }, lines: [], lure: null, line: null }
  const copy = { fishingGear: { [playerId]: JSON.parse(JSON.stringify(g)) } }
  return view(gearOf(copy, playerId))
}

function view(g) {
  const lures = {}
  for (const k of Object.keys(LURES)) lures[k] = g.lures[k] || 0
  return { lures, lines: [...g.lines], lure: g.lure || null, line: g.line || null }
}

// Mutates g and account. Returns { error, status } or { duplicate }.
function buy(g, account, itemId, requestId, now) {
  if (typeof requestId !== 'string' || !RID.test(requestId)) return { status: 400, error: 'Invalid purchase request' }
  if (isLine(itemId)) return { status: 400, error: 'Lines are retired — rod ranks upgrade your rod as you catch fish' }
  const item = isLure(itemId) ? LURES[itemId] : null
  if (!item) return { status: 400, error: 'Unknown item' }
  const prev = g.purchases.find((p) => p && p.requestId === requestId)
  if (prev) {
    if (prev.itemId !== itemId) return { status: 409, error: 'Purchase request already used' }
    return { duplicate: true, item }
  }
  if (isLine(itemId) && g.lines.includes(itemId)) return { status: 409, error: 'You already own ' + item.name + ' line' }
  if (isLure(itemId) && g.lures[itemId] + item.casts > item.casts * MAX_PACKS) return { status: 400, error: 'Your tackle box is full of ' + item.name }
  if (typeof account.cash !== 'number' || !Number.isFinite(account.cash) || Math.round(account.cash) < item.price) return { status: 400, error: 'Not enough StackCash' }
  account.cash = Math.round(account.cash) - item.price
  account.updatedAt = now
  if (isLure(itemId)) { g.lures[itemId] += item.casts; g.lure = itemId }
  else { g.lines.push(itemId); g.line = itemId }
  g.purchases.push({ requestId, itemId, price: item.price, at: now })
  if (g.purchases.length > MAX_PURCHASES) g.purchases = g.purchases.slice(-MAX_PURCHASES)
  return { duplicate: false, item }
}

function equip(g, slot, itemId) {
  if (slot !== 'lure' && slot !== 'line') return { status: 400, error: 'Unknown gear slot' }
  if (itemId === null) {
    if (!g[slot]) return { changed: false }
    g[slot] = null
    return { changed: true }
  }
  if (slot === 'lure') {
    if (!isLure(itemId) || !(g.lures[itemId] > 0)) return { status: 400, error: 'You don’t have that lure' }
  } else if (!isLine(itemId) || !g.lines.includes(itemId)) return { status: 400, error: 'You don’t have that line' }
  if (g[slot] === itemId) return { changed: false }
  g[slot] = itemId
  return { changed: true }
}

// Spends one cast of the equipped lure and returns the gear code for this cast.
function consume(g) {
  const lure = g.lure
  const code = encode(lure, g.line)
  if (lure) {
    g.lures[lure] -= 1
    if (g.lures[lure] <= 0) { g.lures[lure] = 0; g.lure = null }
  }
  return code
}

function cleanCastName(value, known) {
  if (typeof value !== 'string') return ''
  const trimmed = value.normalize('NFKC').replace(/\s+/g, ' ').trim()
  if (!trimmed || trimmed.length > 20) return ''
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(trimmed)) return ''
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return ''
  return known.find((n) => n.toLowerCase() === trimmed.toLowerCase()) || trimmed
}

module.exports = { LURES, LINES, MAX_WEIGHT, RID, encode, decode, rollBoosted, gearOf, peek, view, buy, equip, consume, cleanCastName }
