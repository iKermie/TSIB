import { liveCall } from './liveBets'
import type { BetStatus } from './slipParse'

export const STARTING_CASH = 2000
export const MONTHLY_DROP = 500
export const POOL_SEED = 500
export const BOARD_KEY = 'stackmarket-board-v1'
export const BOARDS_KEY = 'stackmarket-boards-v2'
export const STACK_BOARD_ID = 'the-stack'
export const STACK_BOARD_NAME = 'THE STACK'

export const BETTING_ROSTER = ['Kermie', 'Mattio', 'Coach Sully', 'Ryan', 'Chin', 'Ian', 'Norm'] as const

export interface BoardBet {
  id: string
  marketId: string | null
  title: string
  side: string
  amount: number
  odds: number
  status: BetStatus
  at: string
  source: 'click' | 'paste'
}

export interface BoardPlayer {
  id: string
  name: string
  cash: number
  granted: number
  monthsCredited: number
  bets: BoardBet[]
}

export interface MarketBoard {
  activeName: string
  pools: Record<string, Record<string, number>>
  players: BoardPlayer[]
}

export interface NamedBoard extends MarketBoard {
  id: string
  name: string
  seed: 'stack' | 'blank' | string
  protected: boolean
}

export interface BoardBook {
  activeId: string
  boards: NamedBoard[]
}

export function freshPools(markets: { id: string; sides: string[]; openPct?: Record<string, number>; openOdds?: Record<string, number> }[]) {
  const pools: MarketBoard['pools'] = {}
  for (const market of markets) {
    pools[market.id] = openingPool(market)
  }
  return pools
}

export function openingPool(market: { sides: string[]; openPct?: Record<string, number>; openOdds?: Record<string, number> }) {
  const pool: Record<string, number> = {}
  if (market.openPct) {
    const totalPct = market.sides.reduce((sum, side) => sum + (market.openPct?.[side] ?? 0), 0) || 100
    for (const side of market.sides) {
      pool[side] = Math.max(1, Math.round(((market.openPct[side] ?? 0) / totalPct) * POOL_SEED * market.sides.length))
    }
    return pool
  }
  if (!market.openOdds) {
    for (const side of market.sides) pool[side] = POOL_SEED
    return pool
  }
  const weights = market.sides.map((side) => 1 / (market.openOdds?.[side] || 2))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  market.sides.forEach((side, index) => {
    pool[side] = Math.max(1, Math.round((weights[index] / total) * POOL_SEED * market.sides.length))
  })
  return pool
}

export function ensureMarketPools<T extends MarketBoard>(board: T, markets: { id: string; sides: string[]; openPct?: Record<string, number>; openOdds?: Record<string, number> }[]): T {
  const pools = { ...board.pools }
  for (const market of markets) {
    const current = { ...(pools[market.id] ?? {}) }
    const opening = openingPool(market)
    for (const side of market.sides) {
      if (typeof current[side] !== 'number') current[side] = opening[side]
    }
    pools[market.id] = current
  }
  return { ...board, pools }
}

export function freshPlayer(name: string): BoardPlayer {
  return {
    id: `${name.toLowerCase().replace(/\s+/g, '-')}`,
    name,
    cash: STARTING_CASH,
    granted: STARTING_CASH,
    monthsCredited: 0,
    bets: [],
  }
}

export function freshBoard(markets: { id: string; sides: string[] }[]): MarketBoard {
  return {
    activeName: 'Kermie',
    pools: freshPools(markets),
    players: BETTING_ROSTER.map((name) => freshPlayer(name)),
  }
}

export function freshStackBoard(markets: { id: string; sides: string[] }[]): NamedBoard {
  return {
    ...freshBoard(markets),
    id: STACK_BOARD_ID,
    name: STACK_BOARD_NAME,
    seed: 'stack',
    protected: true,
  }
}

export function freshCustomBoard(
  markets: { id: string; sides: string[] }[],
  name: string,
  starter: string | null,
): NamedBoard {
  const cleanStarter = starter?.trim() || null
  return {
    id: `board-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    seed: cleanStarter ?? 'blank',
    protected: false,
    activeName: cleanStarter ?? '',
    pools: freshPools(markets),
    players: cleanStarter ? [freshPlayer(cleanStarter)] : [],
  }
}

export function resetNamedBoard(board: NamedBoard, markets: { id: string; sides: string[] }[]): NamedBoard {
  if (board.protected || board.seed === 'stack') {
    return { ...freshStackBoard(markets), id: board.id, name: STACK_BOARD_NAME }
  }
  if (board.seed === 'blank') {
    return {
      ...board,
      activeName: '',
      pools: freshPools(markets),
      players: [],
    }
  }
  return {
    ...board,
    activeName: board.seed,
    pools: freshPools(markets),
    players: [freshPlayer(board.seed)],
  }
}

function isMarketBoard(value: unknown): value is MarketBoard {
  if (!value || typeof value !== 'object') return false
  const board = value as MarketBoard
  return Boolean(board.pools) && Array.isArray(board.players) && typeof board.activeName === 'string'
}

function readLegacyBoard(): MarketBoard | null {
  try {
    const raw = localStorage.getItem(BOARD_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as MarketBoard
    return isMarketBoard(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function loadBoard(markets: { id: string; sides: string[] }[]): MarketBoard {
  return readLegacyBoard() ?? freshBoard(markets)
}

function asStackBoard(board: MarketBoard): NamedBoard {
  return {
    ...board,
    id: STACK_BOARD_ID,
    name: STACK_BOARD_NAME,
    seed: 'stack',
    protected: true,
  }
}

export function loadBoardBook(markets: { id: string; sides: string[] }[]): BoardBook {
  try {
    const raw = localStorage.getItem(BOARDS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as BoardBook
      if (parsed && Array.isArray(parsed.boards)) {
        const boards = parsed.boards
          .filter((board) => board && typeof board.id === 'string' && typeof board.name === 'string' && isMarketBoard(board))
          .map((board) => (
            board.id === STACK_BOARD_ID
              ? { ...board, name: STACK_BOARD_NAME, seed: 'stack' as const, protected: true }
              : { ...board, protected: false, seed: board.seed || 'blank' }
          ))
        if (!boards.some((board) => board.id === STACK_BOARD_ID)) {
          boards.unshift(asStackBoard(readLegacyBoard() ?? freshBoard(markets)))
        }
        const activeId = boards.some((board) => board.id === parsed.activeId) ? parsed.activeId : STACK_BOARD_ID
        return { activeId, boards: boards.map((board) => ensureMarketPools(board, markets)) }
      }
    }
  } catch {
    // Fall through to the legacy single-board save.
  }
  return {
    activeId: STACK_BOARD_ID,
    boards: [ensureMarketPools(asStackBoard(readLegacyBoard() ?? freshBoard(markets)), markets)],
  }
}

export function saveBoardBook(book: BoardBook) {
  localStorage.setItem(BOARDS_KEY, JSON.stringify(book))
  const stackBoard = book.boards.find((board) => board.id === STACK_BOARD_ID)
  if (!stackBoard) return
  const legacy: MarketBoard = {
    activeName: stackBoard.activeName,
    pools: stackBoard.pools,
    players: stackBoard.players,
  }
  localStorage.setItem(BOARD_KEY, JSON.stringify(legacy))
}

export function findPlayer(board: MarketBoard, name: string) {
  return board.players.find((player) => player.name.toLowerCase() === name.trim().toLowerCase())
}

// Real StackCash balance. Settlement already credits won payouts (stake x odds) into `cash`,
// so never add won bets again here (that double-counted settled winnings on the leaderboard).
export function liveCash(player: BoardPlayer) {
  return player.cash
}

export function inAction(player: BoardPlayer) {
  return player.bets.reduce((sum, bet) => (bet.status === 'open' ? sum + bet.amount : sum), 0)
}

export function wagered(player: BoardPlayer) {
  return player.bets.reduce((sum, bet) => sum + bet.amount, 0)
}

export function settledPnl(player: BoardPlayer) {
  return player.bets.reduce((sum, bet) => {
    if (bet.status === 'won') return sum + bet.amount * bet.odds - bet.amount
    if (bet.status === 'lost') return sum - bet.amount
    return sum
  }, 0)
}

export function liveProjected(player: BoardPlayer) {
  const winningOpen = player.bets.reduce((sum, bet) => {
    if (bet.status !== 'open') return sum
    return liveCall(bet.title, bet.side, bet.marketId).pace === 'LEADING' ? sum + bet.amount * bet.odds : sum
  }, 0)
  return liveCash(player) + winningOpen
}

export function netVsGranted(player: BoardPlayer) {
  return liveCash(player) + inAction(player) - player.granted
}

export function payoutOdds(pool: Record<string, number>, side: string) {
  const total = Object.values(pool).reduce((sum, value) => sum + value, 0)
  return pool[side] === 0 ? 0 : total / pool[side]
}

// Odds a new bet locks in: post-stake pool odds, capped so a player's open bets on the same
// board/market/side never pay more in total than one bet of the combined stake (split-bet guard).
// Mirrors splitSafeOdds() in api/stackmarket-bank.js.
export function lockedOdds(pool: Record<string, number>, side: string, stake: number, priorBets: Array<{ amount: number; odds: number }> = []) {
  const after = { ...pool, [side]: (pool[side] ?? 0) + Math.max(0, stake) }
  const market = payoutOdds(after, side)
  if (priorBets.length === 0 || !(stake > 0)) return market
  const priorStake = priorBets.reduce((sum, bet) => sum + bet.amount, 0)
  const priorPayout = priorBets.reduce((sum, bet) => sum + bet.amount * bet.odds, 0)
  const capped = ((priorStake + stake) * market - priorPayout) / stake
  return Math.max(1, Math.min(market, capped))
}

export function implied(pool: Record<string, number>, side: string) {
  const total = Object.values(pool).reduce((sum, value) => sum + value, 0)
  return total === 0 ? 0 : pool[side] / total
}
