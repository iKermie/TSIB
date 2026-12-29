export const BOARD_KEY = 'stack_flappy_leaderboard_v1'
export const PLAYER_KEY = 'stack_flappy_player_v1'

export const FLAPPY_ROSTER = [
  'Kermie',
  'Mattio',
  'Chin',
  'Ian',
  'Coach Sully',
  'Ryan',
  'Norm',
  'Kirsten',
] as const

export interface BoardEntry {
  id: string
  player: string
  score: number
  rank: string
  updatedAt: string
}

export interface BoardResult {
  live: boolean
  improved: boolean
  entries: BoardEntry[]
}

const RANKS = [
  { min: 100, name: 'Radiant' },
  { min: 70, name: 'Immortal' },
  { min: 50, name: 'Ascendant' },
  { min: 35, name: 'Diamond' },
  { min: 25, name: 'Platinum' },
  { min: 15, name: 'Gold' },
  { min: 10, name: 'Silver' },
  { min: 5, name: 'Bronze' },
  { min: 0, name: 'Iron' },
] as const

export function rankForScore(score: number) {
  return RANKS.find((rank) => score >= rank.min)?.name ?? 'Iron'
}

export function canonicalPlayer(value: string) {
  const trimmed = value.replace(/\s+/g, ' ').trim().slice(0, 20)
  if (!trimmed) return ''
  const roster = FLAPPY_ROSTER.find((name) => name.toLowerCase() === trimmed.toLowerCase())
  return roster ?? trimmed
}

export function shortBoardDate(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function validEntry(entry: unknown): entry is BoardEntry {
  if (!entry || typeof entry !== 'object') return false
  const item = entry as BoardEntry
  return typeof item.id === 'string'
    && typeof item.player === 'string'
    && item.player.trim().length > 0
    && Number.isInteger(item.score)
    && item.score >= 1
    && typeof item.rank === 'string'
    && typeof item.updatedAt === 'string'
}

function sortEntries(entries: BoardEntry[]) {
  return [...entries].sort((a, b) => b.score - a.score || a.player.localeCompare(b.player)).slice(0, 50)
}

export function readLocalBoard(): BoardEntry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(BOARD_KEY) ?? '[]') as unknown
    return Array.isArray(parsed) ? sortEntries(parsed.filter(validEntry)) : []
  } catch {
    return []
  }
}

export function writeLocalBoard(entries: BoardEntry[]) {
  localStorage.setItem(BOARD_KEY, JSON.stringify(sortEntries(entries)))
}

export function readSavedPlayer() {
  try {
    return canonicalPlayer(localStorage.getItem(PLAYER_KEY) ?? '')
  } catch {
    return ''
  }
}

export function savePlayer(player: string) {
  localStorage.setItem(PLAYER_KEY, player)
}

async function readApi(response: Response) {
  const text = await response.text()
  if (!response.ok) return null
  try {
    const parsed = JSON.parse(text) as { ok?: boolean; entries?: unknown; improved?: boolean }
    if (!parsed || parsed.ok !== true || !Array.isArray(parsed.entries)) return null
    const entries = parsed.entries.filter(validEntry)
    return { improved: parsed.improved === true, entries: sortEntries(entries) }
  } catch {
    return null
  }
}

export async function loadLeaderboard(): Promise<BoardResult> {
  try {
    const response = await fetch('/api/flappy-leaderboard', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    const parsed = await readApi(response)
    if (parsed) {
      writeLocalBoard(parsed.entries)
      return { live: true, improved: false, entries: parsed.entries }
    }
  } catch {
    // Static hosts and offline previews use the local board.
  }
  return { live: false, improved: false, entries: readLocalBoard() }
}

export interface RunStart {
  runToken: string | null
  seed: number | null
  needsBank: boolean
}


const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' }

// Starts an official run for the player behind an unlocked StackMarket bank session cookie.
export async function startLeaderboardRun(): Promise<RunStart> {
  try {
    const response = await fetch('/api/flappy-leaderboard', {
      method: 'POST',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify({ action: 'start_run' }),
    })
    if (response.status === 401) return { runToken: null, seed: null, needsBank: true }
    if (!response.ok) return { runToken: null, seed: null, needsBank: false }
    const parsed = (await response.json()) as { ok?: boolean; runToken?: unknown; seed?: unknown }
    const valid = parsed && parsed.ok === true && typeof parsed.runToken === 'string' && typeof parsed.seed === 'number' && Number.isInteger(parsed.seed)
    return {
      runToken: valid ? (parsed.runToken as string) : null,
      seed: valid ? (parsed.seed as number) : null,
      needsBank: false,
    }
  } catch {
    return { runToken: null, seed: null, needsBank: false }
  }
}

// Keeps the board returned by an official paid run.
export function storeLeaderboardEntries(entries: unknown[]): BoardEntry[] {
  const sorted = sortEntries(entries.filter(validEntry))
  writeLocalBoard(sorted)
  return sorted
}
