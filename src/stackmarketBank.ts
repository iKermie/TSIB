import { ALL_MARKETS as MARKETS } from './lib/markets'
import {
  freshPools,
  openingPool,
  STARTING_CASH,
  type BoardBet,
  type BoardBook,
  type BoardPlayer,
  type NamedBoard,
} from './lib/marketBoard'
import type { BetStatus } from './lib/slipParse'

export const BANK_SESSION_KEY = 'stackmarket_bank_session_v1'
const BANK_STATE_KEY = 'stackmarket_bank_state_v1'
const BANK_SECRET_KEY = 'stackmarket_bank_secrets_v1'

export const BANK_ROSTER = [
  { id: 'kermie', name: 'Kermie' },
  { id: 'mattio', name: 'Mattio' },
  { id: 'chin', name: 'Chin' },
  { id: 'ian', name: 'Ian' },
  { id: 'coach-sully', name: 'Coach Sully' },
  { id: 'ryan', name: 'Ryan' },
  { id: 'norm', name: 'Norm' },
  { id: 'kirsten', name: 'Kirsten' },
  { id: 'doof', name: 'Doof' },
  { id: 'izzi', name: 'Izzi' },
] as const

export interface BankAccount {
  id: string
  name: string
  claimed: boolean
  balance: number
  cash: number
  granted: number
  monthsCredited: number
  wagered: number
  won: number
  betsCount: number
  loadout?: Record<string, string>
  updatedAt: string
}

export interface BankBet {
  id: string
  playerId: string
  boardId: string
  marketId: string | null
  title: string
  side: string
  amount: number
  odds: number
  status: BetStatus
  at: string
  source: 'click' | 'paste'
}

export interface BankBoard {
  id: string
  name: string
  seed: string
  protected: boolean
  pools: Record<string, Record<string, number>>
  customPlayers: { id: string; name: string; cash: number; granted: number; monthsCredited: number }[]
  settledMarkets?: Record<string, { winningSide: string; settledAt: string; paidOutTotal: number; winnersCount: number }>
}

export interface PerformancePayoutEntry {
  id: string
  kind: 'match' | 'award'
  matchId?: string
  awardId?: string
  playerId: string
  player: string
  amount: number
  rawAmount: number
  capped: boolean
  reasons: string[]
  map?: string
  matchType?: string
  result?: string
  at: string
}

export interface PerformancePayoutsState {
  baselineMatchId: string
  settledCount: number
  awardsCount: number
  settledMatchIds?: string[]
  awardIds?: string[]
  recent: PerformancePayoutEntry[]
}

export interface BankSnapshot {
  ok: true
  organizer?: boolean
  lastDropMonth?: string | null
  accounts: Record<string, BankAccount>
  bets: BankBet[]
  boards: BankBoard[]
  customBoards?: BankBoard[]
  recentCrashes?: number[]
  performancePayouts?: PerformancePayoutsState
}

export interface CrashRound {
  roundId: string
  playerId: string
  stake: number
  crashPoint: number
  startedAt: string
  cashedOut: boolean
  settled: boolean
  crashed: boolean
  multiplier: number
  payout: number
}

export interface BankSession {
  playerId: string
}

function nowIso() {
  return new Date().toISOString()
}

function rosterById(playerId: string) {
  return BANK_ROSTER.find((player) => player.id === playerId) ?? null
}

export function scrubLegacySession() {
  try {
    localStorage.removeItem(BANK_SESSION_KEY)
    localStorage.removeItem(BANK_SECRET_KEY)
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function readSession(): BankSession | null {
  scrubLegacySession()
  return null
}

export function saveSession(_session: BankSession | null) {
  scrubLegacySession()
}

// The "Remember this browser" choice for PIN sign-in. On by default.
let rememberChoice = true
const rememberListeners = new Set<(v: boolean) => void>()
export function getRememberChoice() { return rememberChoice }
export function setRememberChoice(v: boolean) {
  rememberChoice = v
  rememberListeners.forEach((l) => l(v))
}
export function subscribeRememberChoice(l: (v: boolean) => void) {
  rememberListeners.add(l)
  return () => { rememberListeners.delete(l) }
}

export async function signOutSession(everywhere = false): Promise<boolean> {
  try {
    const response = await fetch('/api/stackmarket-bank', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ action: everywhere ? 'sign_out_everywhere' : 'sign_out' }),
    })
    const data = (await response.json().catch(() => null)) as { ok?: boolean } | null
    // A session that already ended can't revoke others; clear this browser either way.
    if (everywhere && response.status === 401) {
      await signOutSession(false)
      return false
    }
    if (!response.ok || data?.ok !== true) return false
    setRememberChoice(true)
    window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
    return true
  } catch {
    return false
  }
}
export const SIGNED_OUT_EVENT = 'stackmarket-signed-out'

let sessionCheck: Promise<BankSession | null> | null = null
// Components mounting together share one session check.
export function fetchSession(): Promise<BankSession | null> {
  if (!sessionCheck) sessionCheck = readServerSession().finally(() => { sessionCheck = null })
  return sessionCheck
}

async function readServerSession(): Promise<BankSession | null> {
  scrubLegacySession()
  try {
    const response = await fetch('/api/stackmarket-bank', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ action: 'session' }),
    })
    if (!response.ok) return null
    const data = (await response.json().catch(() => null)) as { ok?: boolean; authenticated?: boolean; playerId?: unknown } | null
    if (data && data.ok === true && data.authenticated === true && typeof data.playerId === 'string' && rosterById(data.playerId)) {
      return { playerId: data.playerId }
    }
  } catch {
    // Offline or static preview.
  }
  return null
}

function freshAccount(player: { id: string; name: string }): BankAccount {
  return {
    id: player.id,
    name: player.name,
    claimed: false,
    balance: STARTING_CASH,
    cash: STARTING_CASH,
    granted: STARTING_CASH,
    monthsCredited: 0,
    wagered: 0,
    won: 0,
    betsCount: 0,
    updatedAt: nowIso(),
  }
}

function seedSnapshot(): BankSnapshot {
  const accounts: Record<string, BankAccount> = {}
  for (const player of BANK_ROSTER) accounts[player.id] = freshAccount(player)
  return {
    ok: true,
    accounts,
    bets: [],
    boards: [{
      id: 'the-stack',
      name: 'THE STACK',
      seed: 'stack',
      protected: true,
      pools: freshPools(MARKETS),
      customPlayers: [],
    }],
  }
}

function liveBalance(account: BankAccount) {
  return account.cash
}

function refreshAccounts(snapshot: BankSnapshot) {
  for (const player of BANK_ROSTER) {
    const account = snapshot.accounts[player.id] ?? freshAccount(player)
    const bets = snapshot.bets.filter((bet) => bet.playerId === player.id)
    snapshot.accounts[player.id] = {
      ...account,
      id: player.id,
      name: player.name,
      balance: Math.round(liveBalance(account)),
      wagered: bets.reduce((sum, bet) => sum + bet.amount, 0),
      won: bets.filter((bet) => bet.status === 'won').length,
      betsCount: bets.length,
    }
  }
  snapshot.customBoards = snapshot.boards.filter((board) => !board.protected)
  const rounds = Array.isArray((snapshot as BankSnapshot & { crashRounds?: CrashRound[] }).crashRounds)
    ? (snapshot as BankSnapshot & { crashRounds?: CrashRound[] }).crashRounds ?? []
    : []
  snapshot.recentCrashes = rounds.filter((round) => round.settled).slice(-12).map((round) => round.crashPoint)
  return snapshot
}

const CRASH_GROWTH = 0.16

export function crashMultiplier(startedAt: string, now = Date.now()) {
  const seconds = Math.max(0, (now - new Date(startedAt).getTime()) / 1000)
  return Math.floor(Math.exp(CRASH_GROWTH * seconds) * 100) / 100
}

function readLocalSnapshot(): BankSnapshot {
  try {
    const parsed = JSON.parse(localStorage.getItem(BANK_STATE_KEY) ?? 'null') as BankSnapshot | null
    if (parsed?.accounts && Array.isArray(parsed.bets) && Array.isArray(parsed.boards)) return refreshAccounts(parsed)
  } catch {
    // Start a fresh local bank.
  }
  const seeded = seedSnapshot()
  localStorage.setItem(BANK_STATE_KEY, JSON.stringify(seeded))
  return seeded
}

async function readApi(response: Response) {
  const text = await response.text()
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    return null
  }
}

function validSnapshot(value: unknown): value is BankSnapshot {
  if (!value || typeof value !== 'object') return false
  const snapshot = value as BankSnapshot
  return snapshot.ok === true && Boolean(snapshot.accounts) && Array.isArray(snapshot.bets) && Array.isArray(snapshot.boards)
}

export async function loadBank(): Promise<{ live: boolean; state: BankSnapshot }> {
  try {
    const response = await fetch('/api/stackmarket-bank', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    const parsed = await readApi(response)
    if (response.ok && validSnapshot(parsed)) return { live: true, state: refreshAccounts(parsed) }
  } catch {
    // Static previews use the local bank.
  }
  return { live: false, state: readLocalSnapshot() }
}

export async function postBank(body: Record<string, unknown>, live: boolean): Promise<{ status: number; data: Record<string, unknown>; live: boolean }> {
  const offline = { ok: false, error: 'StackMarket bank is unavailable right now. Try again.' }
  try {
    const response = await fetch('/api/stackmarket-bank', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    })
    const parsed = await readApi(response)
    if (parsed && response.status < 500) return { status: response.status, data: parsed, live: true }
    return { status: response.status || 503, data: offline, live }
  } catch {
    return { status: 503, data: offline, live }
  }
}

function toBoardBet(bet: BankBet): BoardBet {
  return {
    id: bet.id,
    marketId: bet.marketId,
    title: bet.title,
    side: bet.side,
    amount: bet.amount,
    odds: bet.odds,
    status: bet.status,
    at: bet.at,
    source: bet.source,
  }
}

function rosterPlayer(snapshot: BankSnapshot, boardId: string, playerId: string): BoardPlayer {
  const account = snapshot.accounts[playerId]
  return {
    id: playerId,
    name: account?.name ?? playerId,
    cash: account?.cash ?? STARTING_CASH,
    granted: account?.granted ?? STARTING_CASH,
    monthsCredited: account?.monthsCredited ?? 0,
    bets: snapshot.bets.filter((bet) => bet.playerId === playerId && bet.boardId === boardId).map(toBoardBet),
  }
}

// Markets the server hasn't seeded a pool for yet (e.g. new Flash Bets) show their opening pool,
// exactly what the bank creates on the first bet. Existing pools are never altered.
function withOpeningPools(pools: Record<string, Record<string, number>>) {
  const missing = MARKETS.filter((market) => !pools[market.id])
  if (missing.length === 0) return pools
  const filled = { ...pools }
  for (const market of missing) filled[market.id] = openingPool(market)
  return filled
}

export function bookFromBank(snapshot: BankSnapshot, activeId: string, activeName: string): BoardBook {
  const boards: NamedBoard[] = snapshot.boards.map((board) => {
    const roster = BANK_ROSTER.map((player) => rosterPlayer(snapshot, board.id, player.id))
    const custom = board.customPlayers.map((player) => ({
      ...player,
      bets: snapshot.bets.filter((bet) => bet.playerId === player.id && bet.boardId === board.id).map(toBoardBet),
    }))
    const players = board.protected ? roster : [...roster, ...custom]
    const selected = players.some((player) => player.name === activeName) ? activeName : (players[0]?.name ?? 'Kermie')
    return {
      id: board.id,
      name: board.name,
      seed: board.seed,
      protected: board.protected,
      activeName: selected,
      pools: withOpeningPools(board.pools),
      players,
    }
  })
  const active = boards.some((board) => board.id === activeId) ? activeId : 'the-stack'
  return { activeId: active, boards }
}
