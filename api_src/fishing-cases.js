'use strict'
// Sunken Cases in Stack Fishing. Shared by fishing-leaderboard and stackmarket-bank.
// The drop is rolled from the cast seed when the cast is issued and stored in the signed cast
// token as "sunken". The fish roll uses the first three draws of that seed; the case roll uses
// the draws after them, so ordinary fish rolls are untouched.

const BASE_CHANCE = 1 / 75
const LURE_MULTIPLIERS = { glow: 1.5, golden: 2.5 }

// Every case in src/data/casesCatalog.json that a player can open on their own (battle-only
// kinds are left out). Kept compact so the fishing function doesn't load the whole catalog;
// scripts/fishcase-tests.mjs checks this list against the catalog.
const CASES = [
  ['reaver', 100],
  ['prime', 100],
  ['rgx', 200],
  ['magepunk', 100],
  ['oni', 100],
  ['glitchpop', 200],
  ['ion', 100],
  ['gaia', 100],
  ['sovereign', 100],
  ['singularity', 200],
  ['araxys', 200],
  ['prelude', 200],
  ['kuronami', 200],
  ['sentinels', 200],
  ['neptune', 100],
  ['mystbloom', 200],
  ['neo-frontier', 200],
  ['dark-gothic', 220],
  ['dragon-mythic', 225],
  ['tactical', 135],
  ['scifi-cyber', 225],
  ['arcade-toy', 200],
  ['anime-spirit', 225],
  ['champions', 500],
  ['luxury-celestial', 100],
  ['ocean-abyss', 135],
  ['street-neon', 225],
  ['arcane-magic', 200],
  ['winter-festival', 75],
  ['forged-melee', 75],
]

// Cheaper cases are more common: weight is inverse to price.
const POOL = CASES.map(([id, price]) => ({ id, price, weight: Math.round(1000000 / price) }))
const TOTAL = POOL.reduce((s, c) => s + c.weight, 0)
const IDS = new Set(POOL.map((c) => c.id))

function rng(seed) {
  let a = seed >>> 0
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function chanceFor(gear) {
  const lure = gear && gear.lure
  const mul = typeof lure === 'string' && Object.prototype.hasOwnProperty.call(LURE_MULTIPLIERS, lure) ? LURE_MULTIPLIERS[lure] : 1
  return BASE_CHANCE * mul
}

function pickCase(u) {
  let roll = u * TOTAL
  for (const c of POOL) {
    if (roll < c.weight) return c.id
    roll -= c.weight
  }
  return POOL[POOL.length - 1].id
}

function draws(seed) {
  const rand = rng(seed)
  rand(); rand(); rand()
  return [rand(), rand()]
}

// Returns the dropped case id, or null for an ordinary fish.
function rollDrop(seed, gear) {
  const [drop, which] = draws(seed)
  return drop < chanceFor(gear) ? pickCase(which) : null
}

const isCase = (id) => typeof id === 'string' && IDS.has(id)

// Adds the drop to a cast payload before it is signed.
function stamp(cast, gear) {
  const id = rollDrop(cast.seed, gear)
  if (id) cast.sunken = id
  return cast
}

module.exports = { BASE_CHANCE, LURE_MULTIPLIERS, POOL, TOTAL, chanceFor, pickCase, draws, rollDrop, isCase, stamp }
