'use strict'
// Connect 4 reward wheel: the OG wheel. Ten StackCash wedges from 1,000 to 10,000
// plus a 1-in-10,000 jackpot of 1,000,000. Weights are tickets out of 10,000.
const crypto = require('node:crypto')

const WEDGES = [
  { value: 1000, weight: 2500 },
  { value: 1000000, weight: 1, kind: 'jackpot' },
  { value: 2000, weight: 1800 },
  { value: 6000, weight: 700 },
  { value: 8000, weight: 400 },
  { value: 3000, weight: 1400 },
  { value: 7000, weight: 600 },
  { value: 4000, weight: 1100 },
  { value: 9000, weight: 300 },
  { value: 5000, weight: 900 },
  { value: 10000, weight: 299 },
]

const PEGS = 10000
const ENDS = []
let running = 0
for (const w of WEDGES) { running += w.weight; ENDS.push(running) }
if (running !== PEGS) throw new Error('Wheel weights must total ' + PEGS)

function validPeg(peg) {
  return Number.isInteger(peg) && peg >= 0 && peg < PEGS
}

// A peg is one ticket. The wedge owning that ticket is the result.
function outcome(peg) {
  if (!validPeg(peg)) throw new Error('Invalid wheel peg')
  let wedge = 0
  while (peg >= ENDS[wedge]) wedge++
  const w = WEDGES[wedge]
  return { peg, wedge, kind: w.kind || 'cash', payout: w.value }
}

function roll() {
  return crypto.randomInt(0, PEGS)
}

function firstPeg(value) {
  const i = WEDGES.findIndex((w) => w.value === value)
  if (i < 0) throw new Error('Unknown wheel value')
  return i === 0 ? 0 : ENDS[i - 1]
}

const PAYOUTS = new Set(WEDGES.map((w) => w.value))

module.exports = { WEDGES, PEGS, PAYOUTS, validPeg, outcome, roll, firstPeg }
