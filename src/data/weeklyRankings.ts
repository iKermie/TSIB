export type MoveKind = 'up' | 'down' | 'flat' | 'new' | 'back' | 'none'

export interface WeeklyRow {
  player: string
  score: number
  games: number
  delta: number | null
  move: MoveKind
  moveLabel: string
  highlight?: string
}

export interface WeeklyDrop {
  id: string
  week: number
  label: string
  range: string
  drop: string
  record: string | null
  detail: string | null
  rows: WeeklyRow[]
  inactive: { player: string; note?: string }[]
}

export const WEEKLY_DROPS: WeeklyDrop[] = [
  {
    id: 'week-1',
    week: 1,
    label: 'Week 1',
    range: 'Nov 16–22',
    drop: 'Mon 11/23',
    record: null,
    detail: 'GROUP GAMES ONLY · avg StackScore',
    rows: [
      { player: 'Chin', score: 667, games: 5, delta: null, move: 'none', moveLabel: '' },
      { player: 'Kermie', score: 625, games: 21, delta: null, move: 'none', moveLabel: '' },
      { player: 'Mattio', score: 602, games: 17, delta: null, move: 'none', moveLabel: '' },
      { player: 'Ryan', score: 476, games: 21, delta: null, move: 'none', moveLabel: '' },
      { player: 'Norm', score: 467, games: 21, delta: null, move: 'none', moveLabel: '' },
      { player: 'Coach Sully', score: 451, games: 16, delta: null, move: 'none', moveLabel: '' },
    ],
    inactive: [{ player: 'Ian' }],
  },
  {
    id: 'week-2',
    week: 2,
    label: 'Week 2',
    range: 'Nov 21–28',
    drop: 'Sat 11/28',
    record: '12-15',
    detail: '27 group games · 5 full STACK',
    rows: [
      { player: 'Kermie', score: 679, games: 23, delta: 54, move: 'up', moveLabel: '▲ +1', highlight: 'Carried the volume with Reyna/Clove/Chamber flexibility' },
      { player: 'Mattio', score: 661, games: 16, delta: 59, move: 'up', moveLabel: '▲ +1', highlight: 'Vyse/Raze/Omen big nights, high efficiency in fewer games' },
      { player: 'Coach Sully', score: 500, games: 15, delta: 49, move: 'up', moveLabel: '▲ +3', highlight: 'Phoenix anchor in the most winning lobbies, 13-2 Summit' },
      { player: 'Norm', score: 427, games: 10, delta: -40, move: 'up', moveLabel: '▲ +1', highlight: 'Fade comeback, showed up for the Nov 27 full stack' },
      { player: 'Ryan', score: 335, games: 19, delta: -141, move: 'down', moveLabel: '▼ -1', highlight: 'Heavy grinder, Brimstone 13-2 Lotus' },
    ],
    inactive: [{ player: 'Chin' }, { player: 'Ian' }],
  },
  {
    id: 'week-3',
    week: 3,
    label: 'Week 3',
    range: 'Nov 28–Dec 5',
    drop: 'Sat 12/05',
    record: '14-13',
    detail: '27 group games',
    rows: [
      { player: 'Mattio', score: 617, games: 13, delta: -44, move: 'up', moveLabel: '▲ +1', highlight: 'Crown by 3, Omen nights, Haven 13-5' },
      { player: 'Chin', score: 614, games: 10, delta: null, move: 'back', moveLabel: 'BACK', highlight: 'Comeback week, Fade/Clove, Summit 13-3 closer' },
      { player: 'Kermie', score: 582, games: 23, delta: -97, move: 'down', moveLabel: '▼ -2', highlight: 'Most queues, Nov 28 Bind CLUMP win, Dec 2 full-stack Summit/Abyss wins' },
      { player: 'Ryan', score: 447, games: 18, delta: 112, move: 'up', moveLabel: '▲ +1', highlight: 'Biggest jump (+112), Cypher all week, Dec 2 Summit 5-stack' },
      { player: 'Coach Sully', score: 429, games: 14, delta: -71, move: 'down', moveLabel: '▼ -2', highlight: 'Phoenix, Dec 2 Bind/Summit/Abyss wins, Nov 29 Sunset W' },
      { player: 'Norm', score: 395, games: 10, delta: -32, move: 'down', moveLabel: '▼ -2', highlight: 'Fade in Dec 1 Haven and Dec 2 5-stack wins' },
    ],
    inactive: [{ player: 'Ian' }],
  },
  {
    id: 'week-4',
    week: 4,
    label: 'Week 4',
    range: 'Dec 5–12',
    drop: 'Sat 12/12',
    record: '7-18-1',
    detail: '26 group games · STACK 4-7 · PILE 2-6-1 · CLUMP 1-5',
    rows: [
      { player: 'Mattio', score: 563, games: 11, delta: -54, move: 'flat', moveLabel: '—', highlight: 'Second straight week on top, Omen, Dec 5 Haven & Dec 7 Summit wins' },
      { player: 'Chin', score: 542, games: 16, delta: -72, move: 'flat', moveLabel: '—', highlight: 'Glue of every stack, Chamber on Dec 6 Corrode win' },
      { player: 'Kirsten', score: 519, games: 7, delta: null, move: 'new', moveLabel: 'NEW', highlight: 'Clove in Dec 7 Summit and Dec 9 Haven wins' },
      { player: 'Kermie', score: 514, games: 22, delta: -68, move: 'flat', moveLabel: '—', highlight: 'Most queues, Dec 11 Lotus OT & 13-9 duo win' },
      { player: 'Coach Sully', score: 382, games: 16, delta: -47, move: 'up', moveLabel: '▲ +1', highlight: 'Dec 9 Haven match MVP, Lotus OT' },
      { player: 'Ryan', score: 344, games: 13, delta: -103, move: 'down', moveLabel: '▼ -1', highlight: 'Cypher grinder, Dec 8 Sunset win' },
      { player: 'Norm', score: 285, games: 8, delta: -110, move: 'flat', moveLabel: '—', highlight: 'Fade in Dec 7/8 Stack wins' },
    ],
    inactive: [{ player: 'Ian', note: 'new dad, seat saved' }],
  },
  {
    id: 'week-5',
    week: 5,
    label: 'Week 5',
    range: 'Dec 12–19',
    drop: 'Sat 12/19',
    record: '17-8',
    detail: '25 group games · STACK 7-4 · PILE 5-4 · CLUMP 5-0',
    rows: [
      { player: 'Kermie', score: 705, games: 24, delta: 191, move: 'up', moveLabel: '▲ +2', highlight: 'Third to top, Friday heater with 3 match MVPs (Abyss, Summit 13-3, Bind 13-8)' },
      { player: 'Kirsten', score: 660, games: 8, delta: 141, move: 'up', moveLabel: '▲ +1', highlight: 'Friday 7-1 run, Raze in PILE/CLUMP and late 3-1 STACK' },
      { player: 'Chin', score: 646, games: 7, delta: 104, move: 'flat', moveLabel: '—', highlight: 'Podium finish, Chamber Lotus 13-8 & Lotus 16-14 OT MVP' },
      { player: 'Mattio', score: 634, games: 10, delta: 71, move: 'down', moveLabel: '▼ -2', highlight: '8-2 week, Sunday 3-0 CLUMP, Neon Lotus 13-7' },
      { player: 'Ian', score: 481, games: 2, delta: null, move: 'back', moveLabel: 'BACK', highlight: 'Saturday Summit 13-5 return' },
      { player: 'Coach Sully', score: 451, games: 10, delta: 69, move: 'down', moveLabel: '▼ -1', highlight: 'Phoenix all 10 games, both OT STACK wins' },
      { player: 'Ryan', score: 444, games: 14, delta: 100, move: 'down', moveLabel: '▼ -1', highlight: '+100 StackScore jump, Monday & Friday Summit 13-3' },
      { player: 'Norm', score: 442, games: 11, delta: 157, move: 'down', moveLabel: '▼ -1', highlight: '+157 jump, Fade all 11 games, Friday late STACK 3-1' },
    ],
    inactive: [],
  },
  {
    id: 'week-6',
    week: 6,
    label: 'Week 6',
    range: 'Dec 19–26',
    drop: 'Sat 12/26',
    record: '10-11-1',
    detail: '22 group games · STACK 3-4 · PILE 7-6-1 · CLUMP 0-1',
    rows: [
      { player: 'Mattio', score: 794, games: 7, delta: 160, move: 'up', moveLabel: '▲ +2' },
      { player: 'Kermie', score: 641, games: 22, delta: -64, move: 'down', moveLabel: '▼ -1' },
      { player: 'Ian', score: 518, games: 7, delta: 37, move: 'up', moveLabel: '▲ +1' },
      { player: 'Norm', score: 421, games: 15, delta: -21, move: 'up', moveLabel: '▲ +3' },
      { player: 'Coach Sully', score: 412, games: 15, delta: -39, move: 'flat', moveLabel: '—' },
      { player: 'Ryan', score: 399, games: 13, delta: -45, move: 'flat', moveLabel: '—' },
    ],
    inactive: [{ player: 'Chin', note: 'no group games this week' }],
  },
]

export const CHART_PLAYERS = ['Kermie', 'Mattio', 'Chin', 'Kirsten', 'Ian', 'Coach Sully', 'Ryan', 'Norm']
