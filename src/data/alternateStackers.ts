import type { WeeklyRow } from './weeklyRankings'

export const ALTERNATE_ORDER = ['Kirsten', 'Doof', 'Izzi'] as const
export const GUEST_STACKER_NAMES = ['Doof', 'Izzi'] as const

export type GuestStackerName = (typeof GUEST_STACKER_NAMES)[number]

export interface GuestGameEntry {
  matchId: string
  dateLabel: string
  map: string
  type: 'STACK' | 'PILE' | 'CLUMP'
  result: 'W' | 'L' | 'D'
  agent: string
  kills: number | null
  deaths: number | null
  assists: number | null
  stackscore: number
}

export interface GuestProfile {
  name: GuestStackerName
  badgeLabel: string
  shape: 'diamond'
  shapeColor: string
  accent: string
  agents: { agent: string; games: number }[]
  games: GuestGameEntry[]
}

export const GUEST_PROFILES: Record<GuestStackerName, GuestProfile> = {
  Doof: {
    name: 'Doof',
    badgeLabel: 'Guest Stacker',
    shape: 'diamond',
    shapeColor: '#FF963C',
    accent: '#FF963C',
    agents: [{ agent: 'Astra', games: 7 }],
    games: [
      { matchId: 'g179', dateLabel: 'Dec 6, 2026 10:26 PM', map: 'Corrode', type: 'STACK', result: 'W', agent: 'Astra', kills: 23, deaths: 13, assists: 8, stackscore: 854 },
      { matchId: 'g205', dateLabel: 'Dec 15, 2026 10:22 PM', map: 'Summit', type: 'STACK', result: 'L', agent: 'Astra', kills: 24, deaths: 15, assists: 7, stackscore: 729 },
      { matchId: 'g206', dateLabel: 'Dec 15, 2026 11:03 PM', map: 'Lotus', type: 'STACK', result: 'W', agent: 'Astra', kills: 18, deaths: 16, assists: 11, stackscore: 870 },
      { matchId: 'g217', dateLabel: 'Dec 18, 2026 9:39 PM', map: 'Haven', type: 'STACK', result: 'L', agent: 'Astra', kills: 23, deaths: 19, assists: 8, stackscore: 744 },
      { matchId: 'g218', dateLabel: 'Dec 18, 2026 10:18 PM', map: 'Summit', type: 'STACK', result: 'W', agent: 'Astra', kills: 17, deaths: 11, assists: 12, stackscore: 967 },
      { matchId: 'g219', dateLabel: 'Dec 18, 2026 10:49 PM', map: 'Bind', type: 'STACK', result: 'W', agent: 'Astra', kills: 23, deaths: 13, assists: 8, stackscore: 917 },
      { matchId: 'g220', dateLabel: 'Dec 18, 2026 11:28 PM', map: 'Sunset', type: 'STACK', result: 'W', agent: 'Astra', kills: 29, deaths: 18, assists: 10, stackscore: 970 },
    ],
  },
  Izzi: {
    name: 'Izzi',
    badgeLabel: 'Guest Stacker',
    shape: 'diamond',
    shapeColor: '#BE78FF',
    accent: '#BE78FF',
    agents: [
      { agent: 'Reyna', games: 6 },
      { agent: 'Killjoy', games: 3 },
      { agent: 'Deadlock', games: 2 },
      { agent: 'Fade', games: 2 },
    ],
    games: [
      { matchId: 'g130', dateLabel: 'Nov 25, 2026 5:11 PM', map: 'Lotus', type: 'CLUMP', result: 'W', agent: 'Killjoy', kills: 26, deaths: 14, assists: 9, stackscore: 857 },
      { matchId: 'g131', dateLabel: 'Nov 25, 2026 5:56 PM', map: 'Bind', type: 'CLUMP', result: 'L', agent: 'Deadlock', kills: 10, deaths: 19, assists: 8, stackscore: 308 },
      { matchId: 'g132', dateLabel: 'Nov 25, 2026 6:35 PM', map: 'Abyss', type: 'CLUMP', result: 'L', agent: 'Reyna', kills: 16, deaths: 18, assists: 5, stackscore: 392 },
      { matchId: 'g133', dateLabel: 'Nov 25, 2026 7:16 PM', map: 'Summit', type: 'CLUMP', result: 'L', agent: 'Fade', kills: 18, deaths: 16, assists: 2, stackscore: 544 },
      { matchId: 'g136', dateLabel: 'Nov 26, 2026 10:55 PM', map: 'Lotus', type: 'STACK', result: 'W', agent: 'Killjoy', kills: 15, deaths: 4, assists: 3, stackscore: 818 },
      { matchId: 'g137', dateLabel: 'Nov 26, 2026 11:20 PM', map: 'Bind', type: 'STACK', result: 'L', agent: 'Deadlock', kills: 11, deaths: 14, assists: 4, stackscore: 371 },
      { matchId: 'g138', dateLabel: 'Nov 26, 2026 11:54 PM', map: 'Haven', type: 'STACK', result: 'W', agent: 'Reyna', kills: 29, deaths: 25, assists: 8, stackscore: 786 },
      { matchId: 'g139', dateLabel: 'Nov 27, 2026 12:46 AM', map: 'Lotus', type: 'STACK', result: 'W', agent: 'Killjoy', kills: 19, deaths: 9, assists: 1, stackscore: 791 },
      { matchId: 'g148', dateLabel: 'Nov 29, 2026 10:10 PM', map: 'Corrode', type: 'STACK', result: 'L', agent: 'Fade', kills: null, deaths: null, assists: null, stackscore: 334 },
      { matchId: 'g149', dateLabel: 'Nov 29, 2026 10:50 PM', map: 'Summit', type: 'STACK', result: 'W', agent: 'Reyna', kills: null, deaths: null, assists: null, stackscore: 970 },
      { matchId: 'g150', dateLabel: 'Nov 29, 2026 11:23 PM', map: 'Summit', type: 'STACK', result: 'L', agent: 'Reyna', kills: null, deaths: null, assists: null, stackscore: 713 },
      { matchId: 'g155', dateLabel: 'Nov 30, 2026 10:32 PM', map: 'Bind', type: 'STACK', result: 'L', agent: 'Reyna', kills: 18, deaths: 17, assists: 7, stackscore: 488 },
      { matchId: 'g156', dateLabel: 'Nov 30, 2026 11:19 PM', map: 'Sunset', type: 'STACK', result: 'W', agent: 'Reyna', kills: 18, deaths: 14, assists: 5, stackscore: 533 },
    ],
  },
}

const GUEST_GAME_MAP: Record<GuestStackerName, Map<string, GuestGameEntry>> = {
  Doof: new Map(GUEST_PROFILES.Doof.games.map((g) => [g.matchId, g])),
  Izzi: new Map(GUEST_PROFILES.Izzi.games.map((g) => [g.matchId, g])),
}

export function isGuestStacker(name: string): name is GuestStackerName {
  return name === 'Doof' || name === 'Izzi'
}

export function getGuestProfile(name: string): GuestProfile | null {
  return isGuestStacker(name) ? GUEST_PROFILES[name] : null
}

export function getGuestGame(name: string, matchId: string): GuestGameEntry | undefined {
  if (!isGuestStacker(name)) return undefined
  return GUEST_GAME_MAP[name].get(matchId)
}

export function getGuestSummary(name: GuestStackerName) {
  const games = GUEST_PROFILES[name].games
  const n = games.length
  const w = games.filter((g) => g.result === 'W').length
  const l = games.filter((g) => g.result === 'L').length
  const d = games.filter((g) => g.result === 'D').length
  const stackGames = games.filter((g) => g.type === 'STACK').length
  const avgStackScore = Math.round((games.reduce((s, g) => s + g.stackscore, 0) / n) * 10) / 10
  const peakStackScore = Math.max(...games.map((g) => g.stackscore))
  const winPct = Math.round((w / (w + l)) * 1000) / 10
  return { n, w, l, d, stackGames, avgStackScore, peakStackScore, winPct }
}

// Weekly power-ranking rows computed from real Act 6 group games in each week's date window.
export const GUEST_WEEKLY_ROWS: Record<string, WeeklyRow[]> = {
  'week-2': [
    {
      player: 'Izzi',
      score: 608,
      games: 8,
      delta: null,
      move: 'new',
      moveLabel: 'GUEST',
      highlight: '8 group games (5-3) · Killjoy 3-0 on Lotus & Reyna Haven win',
    },
  ],
  'week-3': [
    {
      player: 'Izzi',
      score: 608,
      games: 5,
      delta: 0,
      move: 'flat',
      moveLabel: '—',
      highlight: '5 full-STACK games · 970 peak on Summit Reyna',
    },
  ],
  'week-4': [
    {
      player: 'Doof',
      score: 854,
      games: 1,
      delta: null,
      move: 'new',
      moveLabel: 'GUEST',
      highlight: '1 full-STACK game · Dec 6 Corrode Astra win',
    },
  ],
  'week-5': [
    {
      player: 'Doof',
      score: 866,
      games: 6,
      delta: 12,
      move: 'flat',
      moveLabel: '—',
      highlight: '6 full-STACK games (4-2) · Astra all 6, 970 peak & MVP on Sunset',
    },
  ],
}
