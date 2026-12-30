'use strict'
// Stackcade Daily Wheel: 1 free spin per player per Eastern Time day (resets midnight ET).
// Approved odds (weights out of 10,000):
//   1,000 SC  -> 70.0% (7000)
//   5,000 SC  -> 20.0% (2000)
//  25,000 SC  ->  7.0%  (700)
//  50,000 SC  ->  2.5%  (250)
// 100,000 SC  ->  0.5%   (50)
// Expected value = 5,200 SC per spin.
const crypto = require('node:crypto')

const TIERS = [
  { value: 1000, weight: 7000, label: '1K', kind: 'cash' },
  { value: 5000, weight: 2000, label: '5K', kind: 'cash' },
  { value: 25000, weight: 700, label: '25K', kind: 'big' },
  { value: 50000, weight: 250, label: '50K', kind: 'mega' },
  { value: 100000, weight: 50, label: '100K', kind: 'jackpot' },
]

// 10 visual wedges on the wheel for rich arcade feel; server maps each rolled tier to a matching wedge.
const VISUAL_WEDGES = [
  { value: 1000, label: '1K', kind: 'cash' },
  { value: 5000, label: '5K', kind: 'cash' },
  { value: 1000, label: '1K', kind: 'cash' },
  { value: 25000, label: '25K', kind: 'big' },
  { value: 1000, label: '1K', kind: 'cash' },
  { value: 5000, label: '5K', kind: 'cash' },
  { value: 1000, label: '1K', kind: 'cash' },
  { value: 50000, label: '50K', kind: 'mega' },
  { value: 1000, label: '1K', kind: 'cash' },
  { value: 100000, label: '100K', kind: 'jackpot' },
]

const PEGS = 10000
const ENDS = []
let running = 0
for (const t of TIERS) { running += t.weight; ENDS.push(running) }
if (running !== PEGS) throw new Error('Stackcade wheel weights must total ' + PEGS)

const PAYOUTS = new Set(TIERS.map((t) => t.value))

const ET_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function easternDay(now = Date.now()) {
  const parts = {}
  for (const p of ET_FORMAT.formatToParts(new Date(now))) parts[p.type] = p.value
  return parts.year + '-' + parts.month + '-' + parts.day
}

function validPeg(peg) {
  return Number.isInteger(peg) && peg >= 0 && peg < PEGS
}

function outcome(peg) {
  if (!validPeg(peg)) throw new Error('Invalid stackcade wheel peg')
  let tierIdx = 0
  while (peg >= ENDS[tierIdx]) tierIdx++
  const t = TIERS[tierIdx]
  // Deterministically pick one of the matching visual wedges for this peg
  const matching = []
  for (let i = 0; i < VISUAL_WEDGES.length; i++) {
    if (VISUAL_WEDGES[i].value === t.value) matching.push(i)
  }
  const wedge = matching[peg % matching.length]
  return { peg, tierIdx, wedge, kind: t.kind, label: t.label, payout: t.value }
}

function roll() {
  return crypto.randomInt(0, PEGS)
}

function firstPeg(value) {
  const i = TIERS.findIndex((t) => t.value === value)
  if (i < 0) throw new Error('Unknown stackcade wheel value')
  return i === 0 ? 0 : ENDS[i - 1]
}

module.exports = { TIERS, VISUAL_WEDGES, PEGS, PAYOUTS, easternDay, validPeg, outcome, roll, firstPeg }
