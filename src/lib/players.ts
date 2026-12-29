import { ACTIVE_ROSTER, ROSTER_ORDER, rosterByName, stack } from '../data'
import { GUEST_STACKER_NAMES } from '../data/alternateStackers'
import { WEEKLY_DROPS } from '../data/weeklyRankings'
import type { MapSplit } from '../types'

export function slugForName(name: string) {
  return name.toLowerCase().replace(/\s+/g, '-')
}

export function nameForSlug(slug: string) {
  const normalized = decodeURIComponent(slug).trim().toLowerCase().replace(/\s+/g, '-')
  return [...ROSTER_ORDER, ...GUEST_STACKER_NAMES].find((name) => slugForName(name) === normalized) ?? null
}

export function playerPath(name: string) {
  return `/player/${slugForName(name)}`
}

export function overallRank(name: string) {
  if (name === 'Kirsten') return null
  const ranked = [...ACTIVE_ROSTER]
    .map((player) => rosterByName(player)!)
    .sort((a, b) => b.act6.avg_stackscore - a.act6.avg_stackscore || b.act6.games - a.act6.games)
  const index = ranked.findIndex((member) => member.name === name)
  return index >= 0 ? index + 1 : null
}

export function weeklyHistory(name: string) {
  return WEEKLY_DROPS.map((drop) => {
    const active = drop.rows.filter((row) => row.player !== 'Kirsten')
    const index = active.findIndex((row) => row.player === name)
    const row = drop.rows.find((entry) => entry.player === name)
    const inactive = drop.inactive.find((entry) => entry.player === name)
    return {
      week: drop.week,
      label: drop.label,
      range: drop.range,
      rank: index >= 0 ? index + 1 : null,
      score: row?.score ?? null,
      games: row?.games ?? 0,
      moveLabel: row?.moveLabel ?? '',
      inactive: Boolean(inactive) || (!row && name !== 'Kirsten'),
      note: inactive?.note ?? null,
    }
  })
}

function decidedWinPct(row: { w: number; l: number; win_pct: number }) {
  return row.w + row.l === 0 ? -1 : row.win_pct
}

export function mapExtremes(maps: MapSplit[]) {
  const eligible = maps.filter((map) => map.n >= 5)
  const pool = eligible.length > 0 ? eligible : maps
  const ranked = [...pool].sort((a, b) => decidedWinPct(b) - decidedWinPct(a) || b.n - a.n || b.avg_stackscore - a.avg_stackscore)
  return {
    best: ranked[0] ?? null,
    worst: ranked[ranked.length - 1] ?? null,
    minGames: eligible.length > 0 ? 5 : 1,
  }
}

export function duoExtremes(name: string) {
  const rows = stack.pairs
    .filter((pair) => pair.players.includes(name))
    .map((pair) => ({
      partner: pair.players.find((player) => player !== name) ?? pair.players[0],
      pair,
    }))
  const eligible = rows.filter((row) => row.pair.n >= 5)
  const pool = (eligible.length > 0 ? eligible : rows).filter((row) => row.pair.w + row.pair.l > 0)
  const byWin = [...pool].sort((a, b) => b.pair.win_pct - a.pair.win_pct || b.pair.n - a.pair.n)
  return {
    best: byWin[0] ?? null,
    toughest: byWin[byWin.length - 1] ?? null,
    minGames: eligible.length > 0 ? 5 : 1,
  }
}
