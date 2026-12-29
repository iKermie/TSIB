export type SquadType = 'STACK' | 'PILE' | 'CLUMP'
export type SquadFilter = 'ALL' | SquadType
export type MapFilter = 'ALL' | string
export type Result = 'W' | 'L' | 'D'
export type Tier = 'S' | 'A' | 'B' | 'C' | 'D'

export interface RecordLine {
  n: number
  w: number
  l: number
  d: number
  win_pct: number
}

export interface MatchPlayer {
  player: string
  agent: string
  kills: number
  deaths: number
  assists: number
  kd: number
  stackscore: number
}

export interface Match {
  id: string
  date: string
  time: string
  datetime_local: string
  date_label: string
  map: string
  type: SquadType
  members: string[]
  member_count: number
  guest_stackers: string[]
  score: string
  our_rounds: number
  their_rounds: number
  result: Result
  duration: string
  duration_seconds: number
  first_half: string
  close_game: boolean
  players: MatchPlayer[]
  other_teammates: { agent: string; guest_stacker?: string }[]
  match_mvp: string | null
  mvp_note: string | null
  top_stackscore: number
  top_stackscore_players: string[]
  flags: string[]
}

export interface RosterMember {
  name: string
  shape: string
  shape_color: string
  accent: string
  stack_rank: string
  emoji: string
  card_art_agent: string
  usual_agents: { agent: string; games: number }[]
  agents: AgentSplit[]
  maps: MapSplit[]
  best_map_min5: { map: string; record: string; win_pct: number; games: number } | null
  act6: {
    games: number
    w: number
    l: number
    d: number
    win_pct: number
    record: string
    kd: number
    kills: number
    deaths: number
    assists: number
    avg_kills: number
    avg_deaths: number
    avg_assists: number
    avg_stackscore: number
    peak_stackscore: number
    peak_games: { stackscore: number; map: string; agent: string; date: string; match_id: string }[]
    stackscore_900_plus: number
    stackscore_900_plus_rate: number
    team_high_stackscore_rate: number
    team_high_stackscore_games: number
    recorded_match_mvps: number
    close_games: RecordLine & { avg_stackscore: number }
    by_type: Record<SquadType, RecordLine & { avg_stackscore: number; kills: number; deaths: number; assists: number }>
    first_game: string
    last_game: string
    last5: { match_id: string; date: string; map: string; result: Result; agent: string; stackscore: number }[]
    last5_avg_stackscore: number
  }
}

export interface AgentSplit {
  agent: string
  role: string
  n: number
  w: number
  l: number
  d: number
  win_pct: number
  kills: number
  deaths: number
  assists: number
  kd: number
  avg_stackscore: number
}

export interface MapSplit {
  map: string
  n: number
  w: number
  l: number
  d: number
  win_pct: number
  avg_stackscore: number
}

export interface PairRow {
  players: [string, string] | string[]
  n: number
  w: number
  l: number
  d: number
  win_pct: number
  by_type: Partial<Record<SquadType, RecordLine>>
}

export interface LineupRow {
  type: SquadType
  members: string[]
  guest_stackers: string[]
  n: number
  w: number
  l: number
  d: number
  win_pct: number
}

export interface GuestRow {
  guest: string
  n: number
  w: number
  l: number
  d: number
  win_pct: number
  stack_games: number
}

export interface MapRow {
  map: string
  n: number
  w: number
  l: number
  d: number
  win_pct: number
  by_type: Record<SquadType, RecordLine>
  avg_stackscore_all_members: number
  players: {
    player: string
    n: number
    w: number
    l: number
    d: number
    win_pct: number
    avg_stackscore: number
  }[]
}

export interface RankingRow {
  rank: number
  player: string
  score: number
  detail?: string
}

export interface RankingSnapshot {
  date: string
  heading: string
  kind: string
  metric: string
  rankings: RankingRow[]
  blurbs?: Record<string, string>
  notes?: string[]
  overall_tracker_score?: RankingRow[]
}

export interface StackBundle {
  meta: {
    title: string
    slogan: string
    analyst: string
    season: string
    data_through: string
    definitions: Record<string, unknown>
  }
  team: {
    data_through: string
    games: number
    overall: RecordLine
    by_type: Record<SquadType, RecordLine>
    close_games: RecordLine
    overtime: RecordLine
    date_range: { first: string; last: string }
  }
  roster: RosterMember[]
  squad_types: {
    type: SquadType
    label: string
    members: string
    description: string
    phrase: string
    n: number
    w: number
    l: number
    d: number
    win_pct: number
  }[]
  lineups: LineupRow[]
  pairs: PairRow[]
  guests: GuestRow[]
  maps: MapRow[]
  agents: { agent: string; role: string; picks: number; n: number; win_pct: number; avg_stackscore: number }[]
  matches: Match[]
  power_rankings: {
    entries: RankingSnapshot[]
    latest_weekly: RankingSnapshot
  }
  branding: {
    team_name: string
    sub_squads: Record<SquadType, { tagline: string; definition: string }>
    socials: {
      x: string
      x_url: string
      instagram: string
      instagram_url: string
      guest_email: string
    }
    stackscore_tiers: Record<Tier, { color: string; min: number }>
  }
}

export interface PlayerSliceStats {
  name: string
  games: number
  w: number
  l: number
  d: number
  winPct: number | null
  avgStackScore: number | null
  peakStackScore: number | null
  rate900: number | null
  teamHighPct: number | null
  closeWinPct: number | null
  closeGames: number
  kills: number
  deaths: number
  assists: number
  killsPerGame: number | null
  assistsPerGame: number | null
  kd: number | null
}
