import type {
  MapFilter,
  Match,
  PlayerSliceStats,
  Result,
  SquadFilter,
  SquadType,
  Tier,
} from '../types'
import { getGuestGame, isGuestStacker } from '../data/alternateStackers'

export function round1(value: number) {
  const scaled = value * 10
  const floor = Math.floor(scaled + 1e-9)
  const diff = scaled - floor
  if (Math.abs(diff - 0.5) < 1e-8) {
    return (floor % 2 === 0 ? floor : floor + 1) / 10
  }
  return Math.round(scaled) / 10
}

export function winPct(w: number, l: number): number | null {
  const decided = w + l
  if (decided === 0) return null
  return round1((w / decided) * 100)
}

export function formatRecord(w: number, l: number, d: number) {
  return d > 0 ? `${w}-${l}-${d}` : `${w}-${l}`
}

export function formatPct(value: number | null, digits = 1) {
  if (value === null || Number.isNaN(value)) return '—'
  return `${value.toFixed(digits)}%`
}

export function formatNum(value: number | null, digits = 1) {
  if (value === null || Number.isNaN(value)) return '—'
  return value.toFixed(digits)
}

export function tierFor(score: number): Tier {
  if (score >= 850) return 'S'
  if (score >= 700) return 'A'
  if (score >= 500) return 'B'
  if (score >= 350) return 'C'
  return 'D'
}

export function filterMatches(
  matches: Match[],
  squad: SquadFilter,
  map: MapFilter,
) {
  return matches.filter((match) => {
    if (squad !== 'ALL' && match.type !== squad) return false
    if (map !== 'ALL' && match.map !== map) return false
    return true
  })
}

export function teamRecord(matches: Match[]) {
  const w = matches.filter((m) => m.result === 'W').length
  const l = matches.filter((m) => m.result === 'L').length
  const d = matches.filter((m) => m.result === 'D').length
  return { n: matches.length, w, l, d, winPct: winPct(w, l) }
}

function emptyStats(name: string): PlayerSliceStats {
  return {
    name,
    games: 0,
    w: 0,
    l: 0,
    d: 0,
    winPct: null,
    avgStackScore: null,
    peakStackScore: null,
    rate900: null,
    teamHighPct: null,
    closeWinPct: null,
    closeGames: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    killsPerGame: null,
    assistsPerGame: null,
    kd: null,
  }
}

export function playerSliceStats(name: string, matches: Match[]): PlayerSliceStats {
  const stats = emptyStats(name)
  let scoreSum = 0
  let n900 = 0
  let teamHigh = 0
  let closeW = 0
  let closeL = 0
  let peak = 0
  let kdaGames = 0
  const guestMode = isGuestStacker(name)

  for (const match of matches) {
    if (guestMode) {
      const g = getGuestGame(name, match.id)
      if (!g) continue
      stats.games += 1
      if (match.result === 'W') stats.w += 1
      else if (match.result === 'L') stats.l += 1
      else stats.d += 1
      if (g.kills !== null && g.deaths !== null && g.assists !== null) {
        stats.kills += g.kills
        stats.deaths += g.deaths
        stats.assists += g.assists
        kdaGames += 1
      }
      scoreSum += g.stackscore
      peak = Math.max(peak, g.stackscore)
      if (g.stackscore >= 900) n900 += 1
      const top = Math.max(g.stackscore, ...match.players.map((player) => player.stackscore))
      if (g.stackscore === top) teamHigh += 1
      if (match.close_game) {
        stats.closeGames += 1
        if (match.result === 'W') closeW += 1
        else if (match.result === 'L') closeL += 1
      }
      continue
    }

    const row = match.players.find((player) => player.player === name)
    if (!row) continue
    stats.games += 1
    if (match.result === 'W') stats.w += 1
    else if (match.result === 'L') stats.l += 1
    else stats.d += 1
    stats.kills += row.kills
    stats.deaths += row.deaths
    stats.assists += row.assists
    kdaGames += 1
    scoreSum += row.stackscore
    peak = Math.max(peak, row.stackscore)
    if (row.stackscore >= 900) n900 += 1
    const top = Math.max(...match.players.map((player) => player.stackscore))
    if (row.stackscore === top) teamHigh += 1
    if (match.close_game) {
      stats.closeGames += 1
      if (match.result === 'W') closeW += 1
      else if (match.result === 'L') closeL += 1
    }
  }

  if (stats.games === 0) return stats

  stats.winPct = winPct(stats.w, stats.l)
  stats.avgStackScore = round1(scoreSum / stats.games)
  stats.peakStackScore = peak
  stats.rate900 = round1((n900 / stats.games) * 100)
  stats.teamHighPct = round1((teamHigh / stats.games) * 100)
  stats.closeWinPct = winPct(closeW, closeL)
  stats.killsPerGame = kdaGames > 0 ? round1(stats.kills / kdaGames) : null
  stats.assistsPerGame = kdaGames > 0 ? round1(stats.assists / kdaGames) : null
  stats.kd = kdaGames === 0 ? null : stats.deaths === 0 ? stats.kills : Math.round((stats.kills / stats.deaths) * 100) / 100
  return stats
}

export function allPlayerSliceStats(names: string[], matches: Match[]) {
  return names.map((name) => playerSliceStats(name, matches))
}

export function rollingAverage(values: number[], window = 5) {
  return values.map((_, index) => {
    const start = Math.max(0, index - window + 1)
    const slice = values.slice(start, index + 1)
    return Math.round((slice.reduce((sum, value) => sum + value, 0) / slice.length) * 10) / 10
  })
}

export function playerMatchLog(name: string, matches: Match[]) {
  return matches
    .filter((match) => match.players.some((player) => player.player === name))
    .map((match) => {
      const row = match.players.find((player) => player.player === name)!
      return { match, row }
    })
}

export function pairCombinedStackScore(a: string, b: string, matches: Match[]) {
  const scores: number[] = []
  for (const match of matches) {
    const left = match.players.find((player) => player.player === a)
    const right = match.players.find((player) => player.player === b)
    if (left && right) scores.push((left.stackscore + right.stackscore) / 2)
  }
  if (scores.length === 0) return null
  return Math.round((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 10) / 10
}

export function bestMapPlayer(players: { player: string; n: number; win_pct: number; avg_stackscore: number }[]) {
  const eligible = players.filter((player) => player.n >= 5)
  const pool = eligible.length > 0 ? eligible : players
  return [...pool].sort((a, b) => b.win_pct - a.win_pct || b.n - a.n || b.avg_stackscore - a.avg_stackscore)[0]
}

export function resultLabel(result: Result) {
  if (result === 'W') return 'WIN'
  if (result === 'L') return 'LOSS'
  return 'DRAW'
}

export function squadPhrase(type: SquadType) {
  if (type === 'STACK') return 'THE STACK IS BACK'
  if (type === 'PILE') return 'THE PILE IS VILE'
  return 'THE CLUMP JUMPS'
}
