export type BetStatus = 'open' | 'won' | 'lost' | 'void'

export interface ParsedBet {
  id: string
  title: string
  side: string
  amount: number
  odds: number
  status: BetStatus
  raw: string
}

export interface ParsedSlip {
  balance: number | null
  bets: ParsedBet[]
}

const CURRENCY = '(?:SC|SB)'
const BET_LINE = new RegExp(
  `^(.+?)\\s*(?:→|->|=>)\\s*(.+?)\\s*[·•|]\\s*([\\d,]+(?:\\.\\d+)?)\\s*${CURRENCY}\\s*@\\s*([\\d.]+)\\s*x\\b`,
  'i',
)
const BALANCE_LINE = new RegExp(`balance\\s*:\\s*([\\d,]+(?:\\.\\d+)?)\\s*${CURRENCY}`, 'i')

function parseNumber(value: string) {
  return Number(value.replace(/,/g, ''))
}

export function parseImessageSlip(text: string): ParsedSlip {
  const bets: ParsedBet[] = []
  let balance: number | null = null
  const lines = text
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  for (const line of lines) {
    const balanceMatch = line.match(BALANCE_LINE)
    if (balanceMatch) {
      balance = parseNumber(balanceMatch[1])
      continue
    }
    const betMatch = line.match(BET_LINE)
    if (!betMatch) continue
    const title = betMatch[1].replace(/^[-*•]\s*/, '').trim()
    const side = betMatch[2].trim()
    const amount = parseNumber(betMatch[3])
    const odds = Number(betMatch[4])
    if (!title || !side || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(odds) || odds <= 0) continue
    bets.push({
      id: `${title}-${side}-${amount}-${odds}-${bets.length}`,
      title,
      side,
      amount,
      odds,
      status: 'open',
      raw: formatBetLine({ title, side, amount, odds }),
    })
  }

  return { balance, bets }
}

export function formatBetLine(bet: Pick<ParsedBet, 'title' | 'side' | 'amount' | 'odds'>) {
  return `${bet.title} → ${bet.side} · ${bet.amount} SC @ ${bet.odds.toFixed(2)}x`
}

export function formatCash(value: number) {
  return `${Math.round(value).toLocaleString()} SC`
}
