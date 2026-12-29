import { ALL_MARKETS as MARKETS } from './markets'

export type LivePace = 'LEADING' | 'TRAILING' | 'ON PACE' | 'UNTRACKED'

export interface LiveCall {
  marketId: string | null
  pace: LivePace
  line: string
}

export interface MarketLive {
  id: string
  title: string
  line: string
  leader: string | null
  sides: string[]
}

export const MARKET_LIVE: MarketLive[] = MARKETS.map((market) => ({
  id: market.id,
  title: market.title,
  line: market.line,
  leader: market.leader,
  sides: market.sides,
}))

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function canonicalSide(side: string) {
  const value = normalize(side)
  if (value === 'sully' || value === 'coach sully') return 'coach sully'
  return value
}

export function matchMarket(title: string, marketId?: string | null) {
  if (marketId) {
    const exact = MARKET_LIVE.find((market) => market.id === marketId)
    if (exact) return exact
  }
  const value = normalize(title)
  const titled = MARKET_LIVE.find((market) => normalize(market.title) === value)
  if (titled) return titled
  if (value.includes('kill differential') || value.includes('kill diff')) return MARKET_LIVE.find((market) => market.id === 'killdiff') ?? null
  if (value.includes('kill race') || (value.includes('mattio') && value.includes('sully') && value.includes('kill') && !value.includes('1,000') && !value.includes('1000'))) {
    return MARKET_LIVE.find((market) => market.id === 'killrace') ?? null
  }
  if (value.includes('full stack stays') || value.includes('above 55%')) return MARKET_LIVE.find((market) => market.id === 'stackwr') ?? null
  if (value.includes('corrode breaks')) return MARKET_LIVE.find((market) => market.id === 'corrode') ?? null
  if (value.includes('next weekly #1 power ranking')) return MARKET_LIVE.find((market) => market.id === 'weekly1') ?? null
  if (value.includes('pile breaks 45%')) return MARKET_LIVE.find((market) => market.id === 'pile') ?? null
  return null
}

export function liveCall(title: string, side: string, marketId?: string | null): LiveCall {
  const market = matchMarket(title, marketId)
  if (!market) return { marketId: null, pace: 'UNTRACKED', line: 'No live Act 6 line for this market' }
  if (!market.leader) return { marketId: market.id, pace: 'ON PACE', line: market.line }
  const winning = canonicalSide(market.leader) === canonicalSide(side)
  return { marketId: market.id, pace: winning ? 'LEADING' : 'TRAILING', line: market.line }
}

export interface SlipBadge {
  label: string
  line: string
  settled: boolean
  tone: string
}

// Live pace badges (LEADING / TRAILING / ON PACE) only apply to OPEN bets.
// Settled bets (won / lost / void) get a final result badge and no live-pace copy.
export function slipBadge(status: string, title: string, side: string, marketId?: string | null): SlipBadge {
  if (status !== 'open') {
    const label = status === 'won' ? 'WON' : status === 'lost' ? 'LOST' : status === 'void' ? 'VOID' : 'SETTLED'
    const line = status === 'won' ? 'Settled · payout credited' : status === 'lost' ? 'Settled · stake lost' : 'Settled'
    return { label, line, settled: true, tone: 'pace-' + (status === 'won' ? 'won' : status === 'lost' ? 'lost' : 'void') }
  }
  const live = liveCall(title, side, marketId)
  return { label: live.pace, line: live.line, settled: false, tone: 'pace-' + live.pace.replace(' ', '-').toLowerCase() }
}
