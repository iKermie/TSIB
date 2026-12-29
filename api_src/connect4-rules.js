'use strict'

// Board columns are numbered 0-6; rows run from bottom (0) to top (5).
function emptyBoard() {
  return Array.from({ length: 7 }, () => [])
}

function linesThrough(board, col, row) {
  const who = board[col][row]
  const winning = []
  const seen = new Set()
  for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const line = [[col, row]]
    for (const dir of [-1, 1]) {
      let c = col + dc * dir
      let r = row + dr * dir
      while (c >= 0 && c < 7 && r >= 0 && r < 6 && board[c][r] === who) {
        line.push([c, r])
        c += dc * dir
        r += dr * dir
      }
    }
    if (line.length >= 4) {
      for (const cell of line) {
        const k = cell.join(',')
        if (!seen.has(k)) { seen.add(k); winning.push(cell) }
      }
    }
  }
  return winning
}

function replay(moves, color, resigned = false) {
  if (typeof moves !== 'string' || moves.length > 42 || !/^[1-7]*$/.test(moves)) return null
  const board = emptyBoard()
  let winner = null
  let line = []
  for (let i = 0; i < moves.length; i++) {
    if (winner !== null) return null
    const c = moves.charCodeAt(i) - 49
    if (board[c].length >= 6) return null
    const who = i % 2 === 0 ? 0 : 1
    board[c].push(who)
    line = linesThrough(board, c, board[c].length - 1)
    if (line.length) winner = who
  }
  let result = null
  if (winner !== null) result = winner === color ? 'win' : 'loss'
  else if (moves.length === 42) result = 'draw'
  else if (resigned) result = 'loss'
  return { board, result, line, winner, turn: moves.length % 2 }
}

// Leaderboard ranking by Win % (wins over W+L+D, rounded to the whole percent shown).
// Ties go to more wins, then fewer games. Players with no games are left off.
function gamesOf(e) {
  return (Number(e.wins) || 0) + (Number(e.losses) || 0) + (Number(e.draws) || 0)
}
function winPct(e) {
  const n = gamesOf(e)
  return n > 0 ? Math.round(((Number(e.wins) || 0) * 100) / n) : 0
}
function rankBoard(entries) {
  return entries
    .filter((e) => e && gamesOf(e) > 0)
    .map((e) => ({ ...e, winPct: winPct(e) }))
    .sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || gamesOf(a) - gamesOf(b) || String(a.player).localeCompare(String(b.player)))
}

module.exports = { replay, linesThrough, gamesOf, winPct, rankBoard }
