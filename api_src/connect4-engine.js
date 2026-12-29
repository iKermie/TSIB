'use strict'
// Stack 4 Bot. A casual opponent: it always finishes a win, usually blocks yours,
// and otherwise plays from a shallow search with server-side randomness mixed in.
// Its moves are stored in the game record, so replays never need to re-derive them.
const crypto = require('node:crypto')

const COLS = 7
const ROWS = 6
const ORDER = [3, 2, 4, 1, 5, 0, 6]
const BLOCK_PCT = 85
const SLIP_PCT = 14
const DEPTH = 2
const NOISE = 10
const WIN = 100000

const rand = (n) => crypto.randomInt(n)
const chance = (pct) => rand(100) < pct
const pick = (list) => list[rand(list.length)]

// Every four-in-a-row window on the board.
const WINDOWS = []
for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
  for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const ec = c + 3 * dc, er = r + 3 * dr
    if (ec < 0 || ec >= COLS || er < 0 || er >= ROWS) continue
    WINDOWS.push([0, 1, 2, 3].map((k) => (c + k * dc) * ROWS + (r + k * dr)))
  }
}

function position(moves) {
  if (typeof moves !== 'string' || moves.length >= COLS * ROWS || !/^[1-7]*$/.test(moves)) throw new Error('Invalid position')
  const cells = new Int8Array(COLS * ROWS)
  const height = new Int8Array(COLS)
  for (let i = 0; i < moves.length; i++) {
    const c = moves.charCodeAt(i) - 49
    if (height[c] >= ROWS) throw new Error('Invalid position')
    cells[c * ROWS + height[c]++] = (i % 2) + 1
  }
  return { cells, height, count: moves.length }
}

const legal = (p) => ORDER.filter((c) => p.height[c] < ROWS)
function drop(p, c, who) { p.cells[c * ROWS + p.height[c]++] = who; p.count++ }
function lift(p, c) { p.cells[c * ROWS + --p.height[c]] = 0; p.count-- }

function connected(p, c, r) {
  const who = p.cells[c * ROWS + r]
  for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let n = 1
    for (const s of [1, -1]) {
      let x = c + dc * s, y = r + dr * s
      while (x >= 0 && x < COLS && y >= 0 && y < ROWS && p.cells[x * ROWS + y] === who) { n++; x += dc * s; y += dr * s }
    }
    if (n >= 4) return true
  }
  return false
}

function winsWith(p, c, who) {
  drop(p, c, who)
  const won = connected(p, c, p.height[c] - 1)
  lift(p, c)
  return won
}

const VALUE = [0, 1, 6, 28, WIN]
function evaluate(p, who) {
  let score = 0
  for (const w of WINDOWS) {
    let mine = 0, theirs = 0
    for (const i of w) {
      const v = p.cells[i]
      if (v === who) mine++
      else if (v) theirs++
    }
    if (mine && !theirs) score += VALUE[mine]
    else if (theirs && !mine) score -= VALUE[theirs]
  }
  for (let r = 0; r < p.height[3]; r++) score += p.cells[3 * ROWS + r] === who ? 4 : -4
  return score
}

function search(p, who, depth, alpha, beta) {
  if (p.count >= COLS * ROWS) return 0
  if (depth === 0) return evaluate(p, who)
  const other = 3 - who
  let best = -Infinity
  for (const c of ORDER) {
    if (p.height[c] >= ROWS) continue
    drop(p, c, who)
    const v = connected(p, c, p.height[c] - 1) ? WIN + depth : -search(p, other, depth - 1, -beta, -alpha)
    lift(p, c)
    if (v > best) best = v
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

function ranked(p, who, cols) {
  const other = 3 - who
  return cols.map((c) => {
    drop(p, c, who)
    const v = -search(p, other, DEPTH - 1, -Infinity, Infinity)
    lift(p, c)
    return { c, v: v + rand(NOISE + 1) }
  }).sort((a, b) => b.v - a.v).map((m) => m.c)
}

function choose(moves) {
  const p = position(moves)
  const who = (moves.length % 2) + 1
  const other = 3 - who
  const cols = legal(p)
  if (cols.length === 1) return cols[0]

  const wins = cols.filter((c) => winsWith(p, c, who))
  if (wins.length) return pick(wins)

  const threats = cols.filter((c) => winsWith(p, c, other))
  if (threats.length) {
    if (chance(BLOCK_PCT)) return pick(threats)
    const rest = cols.filter((c) => !threats.includes(c))
    return rest.length ? ranked(p, who, rest)[0] : pick(threats)
  }

  const order = ranked(p, who, cols)
  if (chance(SLIP_PCT)) return pick(order.slice(1, Math.max(3, Math.ceil(order.length * 0.75))))
  return order[0]
}

module.exports = { choose }
