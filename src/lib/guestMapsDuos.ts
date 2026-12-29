import { stack } from '../data'
import { GUEST_PROFILES, GUEST_STACKER_NAMES } from '../data/alternateStackers'
import type { Match } from '../types'

type Squad = 'STACK' | 'PILE' | 'CLUMP'

export interface GuestPairRow {
  players: [string, string]
  n: number
  w: number
  l: number
  d: number
  win_pct: number
  combined: number | null
  by_type: Partial<Record<Squad, { n: number; w: number; l: number; d: number; win_pct: number }>>
}

export interface GuestMapPlayer {
  player: string
  n: number
  w: number
  l: number
  d: number
  win_pct: number
  avg_stackscore: number
}

interface Acc {
  n: number
  w: number
  l: number
  d: number
}

function bump(a: Acc, result: string) {
  a.n += 1
  if (result === 'W') a.w += 1
  else if (result === 'L') a.l += 1
  else a.d += 1
}

function pct(a: Acc) {
  return a.w + a.l === 0 ? 0 : Math.round((a.w / (a.w + a.l)) * 1000) / 10
}

function guestGames() {
  const byId = new Map(stack.matches.map((m) => [m.id, m]))
  const out: { guest: string; match: Match; stackscore: number }[] = []
  for (const guest of GUEST_STACKER_NAMES) {
    for (const g of GUEST_PROFILES[guest].games) {
      const match = byId.get(g.matchId)
      if (match) out.push({ guest, match, stackscore: g.stackscore })
    }
  }
  return out
}

/** Duo rows for Doof/Izzi with each stacker they queued with, from their real Act 6 group games. */
export function guestPairRows(): GuestPairRow[] {
  const rows = new Map<string, { guest: string; partner: string; all: Acc; types: Partial<Record<Squad, Acc>>; combinedSum: number; combinedN: number }>()
  for (const { guest, match, stackscore } of guestGames()) {
    for (const partner of match.members) {
      const key = guest + '|' + partner
      const row = rows.get(key) ?? { guest, partner, all: { n: 0, w: 0, l: 0, d: 0 }, types: {}, combinedSum: 0, combinedN: 0 }
      bump(row.all, match.result)
      const type = match.type as Squad
      const t = row.types[type] ?? { n: 0, w: 0, l: 0, d: 0 }
      bump(t, match.result)
      row.types[type] = t
      const partnerRow = match.players.find((p) => p.player === partner)
      if (partnerRow) {
        row.combinedSum += (partnerRow.stackscore + stackscore) / 2
        row.combinedN += 1
      }
      rows.set(key, row)
    }
  }
  return [...rows.values()].map((row) => {
    const by_type: GuestPairRow['by_type'] = {}
    for (const type of ['STACK', 'PILE', 'CLUMP'] as Squad[]) {
      const t = row.types[type]
      if (t) by_type[type] = { ...t, win_pct: pct(t) }
    }
    return {
      players: [row.guest, row.partner] as [string, string],
      ...row.all,
      win_pct: pct(row.all),
      combined: row.combinedN ? Math.round((row.combinedSum / row.combinedN) * 10) / 10 : null,
      by_type,
    }
  })
}

/** Per-map records for Doof/Izzi from their real Act 6 group games, keyed by map. */
export function guestMapPlayers(): Map<string, GuestMapPlayer[]> {
  const out = new Map<string, Map<string, Acc & { ss: number }>>()
  for (const { guest, match, stackscore } of guestGames()) {
    const forMap = out.get(match.map) ?? new Map<string, Acc & { ss: number }>()
    const a = forMap.get(guest) ?? { n: 0, w: 0, l: 0, d: 0, ss: 0 }
    bump(a, match.result)
    a.ss += stackscore
    forMap.set(guest, a)
    out.set(match.map, forMap)
  }
  const result = new Map<string, GuestMapPlayer[]>()
  for (const [map, players] of out) {
    result.set(map, [...players.entries()].map(([player, a]) => ({
      player,
      n: a.n,
      w: a.w,
      l: a.l,
      d: a.d,
      win_pct: pct(a),
      avg_stackscore: Math.round((a.ss / a.n) * 10) / 10,
    })))
  }
  return result
}
