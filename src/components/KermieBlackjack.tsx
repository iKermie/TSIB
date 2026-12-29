import { useEffect, useRef, useState } from 'react'
import { getRememberChoice, scrubLegacySession, type BankSession } from '../stackmarketBank'
import { RememberBrowser, SessionActions } from './RememberBrowser'
import { stack } from '../data'
import { agentIcon } from '../lib/assets'
import { BlackjackLeaderboard, type BjBoard } from './BlackjackLeaderboard'

// Kermie's Blackjack — lives on Kermie's profile (/player/kermie).
// Card faces and backs are the exact same Valorant playing cards as Izzi's Valorant Solitaire
// (same markup + the shared .vs-card / .vs-card-face / .vs-card-back styles).
// Dealing, hits, dealer play and payouts are server-authoritative.
// On preview deployments the game runs in isolated TEST mode via /api/blackjack
// (test chips in an encrypted cookie; real Stack Cash and the live first-game rig are never touched).
// On production it plays real Stack Cash through the StackMarket bank session, like Ryan's Roulette.

type Suit = 'initiator' | 'duelist' | 'controller' | 'sentinel'
type Color = 'red' | 'black'
interface Card { r: number; s: number }

const SUITS: Suit[] = ['initiator', 'duelist', 'controller', 'sentinel']
const SUIT_META: Record<Suit, { label: string; short: string; color: Color }> = {
  initiator: { label: 'Initiator', short: 'INIT', color: 'red' },
  duelist: { label: 'Duelist', short: 'DUEL', color: 'red' },
  controller: { label: 'Controller', short: 'CTRL', color: 'black' },
  sentinel: { label: 'Sentinel', short: 'SENT', color: 'black' },
}
const FACE_AGENTS: Record<number, { name: string; img: string }> = {
  13: { name: 'REYNA', img: '/agents/Reyna_displayIcon.png' },
  12: { name: 'KILLJOY', img: '/agents/Killjoy_displayIcon.png' },
  11: { name: 'FADE', img: '/agents/Fade_displayIcon.png' },
}
function suitColor(suit: Suit): Color {
  return SUIT_META[suit].color
}
function rankText(rank: number): string {
  if (rank === 1) return 'A'
  if (rank === 11) return 'J'
  if (rank === 12) return 'Q'
  if (rank === 13) return 'K'
  return String(rank)
}


// ---- Same card rendering as IzziSolitaire.tsx ----
function RoleSuitIcon({ suit, className = '' }: { suit: Suit; className?: string }) {
  const colorClass = suitColor(suit) === 'red' ? 'vs-suit-red' : 'vs-suit-black'
  return (
    <svg
      className={`vs-role-svg ${colorClass} ${className}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      {suit === 'initiator' && (
        <path
          d="M13.9 4.2 L7.6 13.1 H11.7 L10.1 19.8 L16.4 10.9 H12.3 L13.9 4.2 Z"
          fill="#f8fafc"
        />
      )}
      {suit === 'duelist' && (
        <g fill="#f8fafc">
          <path d="M12 5.4 L17.4 10.4 L15.6 12.1 L12 8.8 L8.4 12.1 L6.6 10.4 Z" />
          <path d="M12 11.4 L17.4 16.4 L15.6 18.1 L12 14.8 L8.4 18.1 L6.6 16.4 Z" />
        </g>
      )}
      {suit === 'controller' && (
        <path
          d="M6.4 8.2 H17.6 L12 17.8 Z"
          fill="#f8fafc"
        />
      )}
      {suit === 'sentinel' && (
        <path
          d="M8.1 6.4 L12 10.3 L15.9 6.4 L17.6 8.1 L13.7 12 L17.6 15.9 L15.9 17.6 L12 13.7 L8.1 17.6 L6.4 15.9 L10.3 12 L6.4 8.1 Z"
          fill="#f8fafc"
        />
      )}
    </svg>
  )
}

// Classic playing-card pip layouts (x/y in % of the inner pip field; pips in the
// bottom half are rotated 180 degrees, exactly like a real deck).
interface PipPos {
  x: number
  y: number
  flip?: boolean
}

const PIP_L = 27
const PIP_R = 73
const PIP_C = 50

const PIP_LAYOUTS: Record<number, PipPos[]> = {
  2: [
    { x: PIP_C, y: 8 },
    { x: PIP_C, y: 92, flip: true },
  ],
  3: [
    { x: PIP_C, y: 8 },
    { x: PIP_C, y: 50 },
    { x: PIP_C, y: 92, flip: true },
  ],
  4: [
    { x: PIP_L, y: 9 },
    { x: PIP_R, y: 9 },
    { x: PIP_L, y: 91, flip: true },
    { x: PIP_R, y: 91, flip: true },
  ],
  5: [
    { x: PIP_L, y: 9 },
    { x: PIP_R, y: 9 },
    { x: PIP_C, y: 50 },
    { x: PIP_L, y: 91, flip: true },
    { x: PIP_R, y: 91, flip: true },
  ],
  6: [
    { x: PIP_L, y: 9 },
    { x: PIP_R, y: 9 },
    { x: PIP_L, y: 50 },
    { x: PIP_R, y: 50 },
    { x: PIP_L, y: 91, flip: true },
    { x: PIP_R, y: 91, flip: true },
  ],
  7: [
    { x: PIP_L, y: 9 },
    { x: PIP_R, y: 9 },
    { x: PIP_C, y: 29.5 },
    { x: PIP_L, y: 50 },
    { x: PIP_R, y: 50 },
    { x: PIP_L, y: 91, flip: true },
    { x: PIP_R, y: 91, flip: true },
  ],
  8: [
    { x: PIP_L, y: 9 },
    { x: PIP_R, y: 9 },
    { x: PIP_C, y: 29.5 },
    { x: PIP_L, y: 50 },
    { x: PIP_R, y: 50 },
    { x: PIP_C, y: 70.5, flip: true },
    { x: PIP_L, y: 91, flip: true },
    { x: PIP_R, y: 91, flip: true },
  ],
  9: [
    { x: PIP_L, y: 8 },
    { x: PIP_R, y: 8 },
    { x: PIP_L, y: 36 },
    { x: PIP_R, y: 36 },
    { x: PIP_C, y: 50 },
    { x: PIP_L, y: 64, flip: true },
    { x: PIP_R, y: 64, flip: true },
    { x: PIP_L, y: 92, flip: true },
    { x: PIP_R, y: 92, flip: true },
  ],
  10: [
    { x: PIP_L, y: 8 },
    { x: PIP_R, y: 8 },
    { x: PIP_C, y: 22 },
    { x: PIP_L, y: 36 },
    { x: PIP_R, y: 36 },
    { x: PIP_L, y: 64, flip: true },
    { x: PIP_R, y: 64, flip: true },
    { x: PIP_C, y: 78, flip: true },
    { x: PIP_L, y: 92, flip: true },
    { x: PIP_R, y: 92, flip: true },
  ],
}

function CornerIndex({ label, suit, pos }: { label: string; suit: Suit; pos: 'tl' | 'tr' | 'bl' | 'br' }) {
  return (
    <div className={`vs-corner vs-corner-${pos}`} aria-hidden={pos === 'tl' ? undefined : true}>
      <span className={label === '10' ? 'vs-rank vs-rank-wide' : 'vs-rank'}>{label}</span>
      <RoleSuitIcon suit={suit} className="vs-corner-suit" />
    </div>
  )
}

function CardFace({ card }: { card: { suit: Suit; rank: number } }) {
  const color = suitColor(card.suit)
  const rLabel = rankText(card.rank)
  const faceAgent = FACE_AGENTS[card.rank]
  const pips = PIP_LAYOUTS[card.rank]

  return (
    <div className={`vs-card-face vs-color-${color} ${faceAgent ? 'vs-is-face' : ''} ${card.rank === 1 ? 'vs-is-ace' : ''}`}>
      {/* Classic 4-corner stacked indices: top pair upright, bottom pair rotated 180° */}
      <CornerIndex label={rLabel} suit={card.suit} pos="tl" />
      <CornerIndex label={rLabel} suit={card.suit} pos="tr" />

      <div className="vs-card-center">
        {faceAgent ? (
          <div className="vs-agent-frame">
            <div className="vs-court-half vs-court-top">
              <img src={faceAgent.img} alt={faceAgent.name} className="vs-agent-img" draggable={false} />
              <RoleSuitIcon suit={card.suit} className="vs-court-suit vs-court-suit-tl" />
            </div>
            <div className="vs-court-half vs-court-bottom" aria-hidden="true">
              <img src={faceAgent.img} alt="" className="vs-agent-img" draggable={false} />
              <RoleSuitIcon suit={card.suit} className="vs-court-suit vs-court-suit-tl" />
            </div>
            <span className="vs-agent-tag">{faceAgent.name}</span>
          </div>
        ) : card.rank === 1 ? (
          <div className="vs-ace-emblem">
            <RoleSuitIcon suit={card.suit} className="vs-ace-suit" />
          </div>
        ) : pips ? (
          <div className="vs-pips" aria-hidden="true">
            {pips.map((p, i) => (
              <span
                key={i}
                className={`vs-pip ${p.flip ? 'vs-pip-flip' : ''}`}
                style={{ left: p.x + '%', top: p.y + '%' }}
              >
                <RoleSuitIcon suit={card.suit} className="vs-pip-suit" />
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <CornerIndex label={rLabel} suit={card.suit} pos="bl" />
      <CornerIndex label={rLabel} suit={card.suit} pos="br" />
    </div>
  )
}

function CardBack() {
  return (
    <div className="vs-card-back" aria-hidden="true">
      <div className="vs-back-inner">
        <svg className="vs-back-crest" viewBox="0 0 40 40" aria-hidden="true">
          <polygon points="20,4 36,20 20,36 4,20" fill="none" stroke="rgba(255,70,85,0.55)" strokeWidth="1.5" />
          <path d="M12 13 L20 28 L28 13 L24 13 L20 21 L16 13 Z" fill="#ff4655" />
        </svg>
      </div>
    </div>
  )
}


interface HandView {
  cards: Card[]
  bet: number
  value: number
  soft: boolean
  done: boolean
  doubled: boolean
  fromSplit: boolean
  blackjack: boolean
  outcome: 'blackjack' | 'win' | 'lose' | 'push' | 'bust' | null
  payout: number
}
interface GameView {
  phase: 'insurance' | 'player' | 'done'
  insurance?: { cost: number; decision: 'yes' | 'no' | null; bet: number; payout: number; result: 'won' | 'lost' | null; canTake: boolean } | null
  bet: number
  rigged?: boolean
  dealer: (Card | null)[]
  dealerValue: number
  dealerSoft: boolean
  dealerBlackjack: boolean
  hands: HandView[]
  active: number
  canDouble: boolean
  canSplit: boolean
  totalBet: number
  totalPayout: number | null
  net: number | null
}
interface BjResponse {
  ok: boolean
  mode: 'preview' | 'real'
  balance: number
  rigAvailable: boolean
  stats: { wins: number; losses: number; pushes: number; blackjacks: number }
  game: GameView | null
  error?: string
  previewPlayer?: string
  playerId?: string
  bankBalance?: number
  table?: { id: string; buyIn: number; chips: number; hands: number; seq: number; net: number; expiresAt: number } | null
  legacy?: boolean
  notice?: string
  tableRefresh?: boolean
  leaderboard?: BjBoard['leaderboard']
  biggestPayouts?: BjBoard['biggestPayouts']
}

const PREVIEW_PLAYERS: [string, string][] = [['kermie', 'Kermie'], ['chin', 'Chin'], ['coach-sully', 'Coach Sully'], ['ian', 'Ian'], ['mattio', 'Mattio'], ['norm', 'Norm'], ['ryan', 'Ryan'], ['kirsten', 'Kirsten'], ['doof', 'Doof'], ['izzi', 'Izzi']]

const CHIPS = [5, 25, 50, 100, 250, 500, 1000]
const MIN_BET = 5
const MAX_BET = 10000

// Chamber is pinned to the 1,000 chip, Jett to the 25 chip and Sage to the 5 chip (Kermie, Dec 28, 2026);
// Kermie's other agents fill the rest from high to low by real play count.
const CHIP_AGENTS: Record<number, string> = (() => {
  const kermie = stack.roster.find((m) => m.name === 'Kermie')
  const counts = new Map<string, { agent: string; n: number; avg: number }>()
  for (const a of kermie?.agents ?? []) {
    const prev = counts.get(a.agent)
    counts.set(a.agent, { agent: a.agent, n: (prev?.n ?? 0) + a.n, avg: a.avg_stackscore })
  }
  const ranked = [...counts.values()].sort((a, b) => b.n - a.n || b.avg - a.avg).map((a) => a.agent)
  const pinned: Record<number, string> = { 1000: 'Chamber', 25: 'Jett', 5: 'Sage' }
  const result: Record<number, string> = { ...pinned }
  const pinnedAgents = new Set(Object.values(pinned))
  const others = ranked.filter((a) => !pinnedAgents.has(a))
  const fallback = ['Chamber', ...others]
  const desc = [...CHIPS].sort((a, b) => b - a).filter((c) => !(c in pinned))
  desc.forEach((c, i) => {
    result[c] = i < others.length ? others[i] : fallback[(i - others.length) % fallback.length]
  })
  return result
})()
const IS_PROD_HOST = typeof window !== 'undefined' && (window.location.hostname === 'thestackisback.com' || window.location.hostname === 'www.thestackisback.com')

function fmt(n: number) {
  return n.toLocaleString('en-US')
}

function shortAmount(n: number) {
  if (n >= 1000) return Number((n / 1000).toFixed(3)) + 'K'
  return String(n)
}

function outcomeText(h: HandView, unit: string) {
  switch (h.outcome) {
    case 'blackjack': return 'BLACKJACK! +' + fmt(h.payout - h.bet) + ' ' + unit
    case 'win': return 'WIN +' + fmt(h.payout - h.bet) + ' ' + unit
    case 'push': return 'PUSH · bet returned'
    case 'bust': return 'BUST −' + fmt(h.bet) + ' ' + unit
    case 'lose': return 'LOSE −' + fmt(h.bet) + ' ' + unit
    default: return ''
  }
}

function PlayingCard({ card, index }: { card: Card | null; index: number }) {
  const label = card ? rankText(card.r) + ' of ' + SUIT_META[SUITS[card.s]].label : 'Face-down card'
  return (
    <div className="vs-card bj-card" style={{ ['--i' as string]: index }} role="img" aria-label={label} data-card={card ? rankText(card.r) + '-' + SUITS[card.s] : 'back'}>
      {card ? <CardFace card={{ suit: SUITS[card.s], rank: card.r }} /> : <CardBack />}
    </div>
  )
}

let leaving = 0

export function KermieBlackjack() {
  const testMode = !IS_PROD_HOST
  const unit = testMode ? 'test SC' : 'SC'
  const [session, setSession] = useState<BankSession | null>(null)
  const [sessionChecked, setSessionChecked] = useState(testMode)
  const [data, setData] = useState<BjResponse | null>(null)
  const [betHistory, setBetHistory] = useState<{ chips: number[]; previous: number[][] }>({ chips: [], previous: [] })
  const [lastBet, setLastBet] = useState<number[] | null>(null)
  const placedChips = betHistory.chips
  const bet = placedChips.reduce((sum, c) => sum + c, 0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [loadError, setLoadError] = useState('')
  const [publicBoard, setPublicBoard] = useState<BjBoard | null>(null)
  const [lbFailed, setLbFailed] = useState(false)

  const [loginPlayer, setLoginPlayer] = useState(() => {
    try { return localStorage.getItem('bj-last-player') || 'kermie' } catch { return 'kermie' }
  })
  const [pin, setPin] = useState('')
  const [loginError, setLoginError] = useState('')
  const [pending, setPending] = useState('')
  const [funds, setFunds] = useState('1000')
  const [topUpOpen, setTopUpOpen] = useState(false)
  const lock = useRef(false)
  const dataRef = useRef<BjResponse | null>(null)
  const sessionRef = useRef<BankSession | null>(null)

  const storeData = (next: BjResponse | null) => {
    dataRef.current = next
    setData(next)
  }
  const storeSession = (next: BankSession | null) => {
    sessionRef.current = next
    setSession(next)
  }

  const post = async (body: Record<string, unknown>, keepalive = false) => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 20000)
    try {
      const res = await fetch('/api/stackmarket-bank', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: keepalive ? undefined : controller.signal,
        keepalive,
      })
      const json = (await res.json().catch(() => null)) as BjResponse | null
      return { status: res.status, json }
    } finally {
      window.clearTimeout(timer)
    }
  }

  const call = async (action: string, extra: Record<string, unknown> = {}) => {
    if (testMode) {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 20000)
      try {
        const res = await fetch('/api/blackjack', {
          method: action === 'status' ? 'GET' : 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: action === 'status' ? undefined : JSON.stringify({ action, ...extra }),
          signal: controller.signal,
        })
        const json = (await res.json().catch(() => null)) as BjResponse | null
        return { status: res.status, json }
      } finally {
        window.clearTimeout(timer)
      }
    }
    const pid = sessionRef.current?.playerId
    if (!pid) return { status: 401, json: null }
    const table = dataRef.current?.table
    return post({
      action: 'blackjack_' + action,
      playerId: pid,
      ...(table && action !== 'buyin' && action !== 'open' && action !== 'resume' && action !== 'status' ? { tableId: table.id, tableSeq: table.seq } : {}),
      ...extra,
    })
  }

  const loadPublicBoard = async () => {
    try {
      const res = await fetch('/api/stackmarket-bank', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      const json = await res.json()
      if (!res.ok) throw new Error('unavailable')
      const board = json && json.blackjackLeaderboard
      if (board && Array.isArray(board.leaderboard) && Array.isArray(board.biggestPayouts)) {
        setPublicBoard(board)
        setLbFailed(false)
      }
    } catch {
      setLbFailed(true)
    }
  }

  const accept = (json: BjResponse) => {
    storeData(json)
    setLoadError('')
    if (json.notice) setNotice(json.notice)
    if (!testMode && !json.table && !json.legacy && typeof json.bankBalance === 'number') {
      const available = Math.floor(json.bankBalance)
      setFunds(String(available >= 1000 ? 1000 : Math.max(available, 0)))
    }
  }

  const load = async () => {
    setLoadError('')
    try {
      if (!testMode) scrubLegacySession()
      const response = testMode ? await call('status') : await post({ action: 'blackjack_resume' })
      const { status, json } = response
      if (status === 401) {
        storeSession(null)
        storeData(null)
        void loadPublicBoard()
        return
      }
      if (json && typeof json.balance === 'number') {
        if (!testMode && json.playerId) storeSession({ playerId: json.playerId })
        accept(json)
      } else {
        setLoadError((json && json.error) || 'StackJack table unavailable — try again in a moment.')
      }
    } catch {
      setLoadError('StackJack table unavailable — check your connection and try again.')
    } finally {
      setSessionChecked(true)
    }
  }

  useEffect(() => {
    window.clearTimeout(leaving)
    void load()
    return () => {
      // Leaving the arcade page cashes the table out. Wait a tick so StrictMode's
      // development remount can cancel this cleanup.
      const initialTable = dataRef.current?.table
      const pid = sessionRef.current?.playerId
      if (!testMode && pid && (initialTable || lock.current)) {
        const settleLeft = () => {
          if (lock.current) { leaving = window.setTimeout(settleLeft, 250); return }
          const table = dataRef.current?.table
          if (table) void post({ action: 'blackjack_cashout', playerId: pid, tableId: table.id, tableSeq: table.seq, leave: true }, true).catch(() => {})
        }
        leaving = window.setTimeout(settleLeft, 250)
      }
    }
    // The table loads once; subsequent moves return their own complete table state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testMode])

  const refreshTable = async (): Promise<boolean> => {
    try {
      const { status, json } = await call(testMode ? 'status' : 'resume')
      if (status === 401) {
        storeSession(null)
        storeData(null)
        return false
      }
      if (json && typeof json.balance === 'number') {
        storeData(json)
        return true
      }
    } catch { /* Keep the current view and show the original error. */ }
    return false
  }

  const act = async (action: string, extra: Record<string, unknown> = {}): Promise<boolean> => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setPending(action)
    setNotice('')
    try {
      const { status, json } = await call(action, extra)
      if (status === 401) {
        storeSession(null)
        storeData(null)
        setLoginError('Your bank session expired. Enter your PIN to return to your table.')
      } else if (json && typeof json.balance === 'number') {
        accept(json)
        if (!json.ok && json.error) setNotice(json.error)
        if (json.ok && (action === 'cashout' || action === 'buyin' || action === 'topup')) {
          setTopUpOpen(false)
          if (action !== 'topup') setBetHistory({ chips: [], previous: [] })
        }
        return status >= 200 && status < 300 && json.ok
      } else {
        if (!testMode && (json?.tableRefresh || status >= 500)) await refreshTable()
        setNotice((json && json.error) || 'Something went wrong. Reload the table and try again.')
      }
    } catch {
      const recovered = await refreshTable()
      setNotice(recovered ? 'Connection interrupted. Your latest table has been restored.' : 'Table unavailable — check your connection and reload the table.')
      if (!recovered) setLoadError('Could not confirm the last move. Reload the table to check your chips.')
    } finally {
      lock.current = false
      setBusy(false)
      setPending('')
    }
    return false
  }

  const signIn = async (e: { preventDefault(): void }) => {
    e.preventDefault()
    if (lock.current) return
    if (!/^\d{4}$/.test(pin)) {
      setLoginError('Enter your 4-digit PIN.')
      return
    }
    lock.current = true
    setBusy(true)
    setPending('signin')
    setLoginError('')
    setNotice('')
    try {
      const { status, json } = await post({ action: 'unlock', playerId: loginPlayer, pin, remember: getRememberChoice(), compact: true, openBlackjack: true })
      const result = json as (BjResponse & { authenticated?: boolean; blackjack?: BjResponse | null }) | null
      if (status >= 200 && status < 300 && result?.authenticated && result.playerId) {
        storeSession({ playerId: result.playerId })
        setPin('')
        try { localStorage.setItem('bj-last-player', result.playerId) } catch { /* Optional preference. */ }
        if (result.blackjack) accept(result.blackjack)
        else await refreshTable()
      } else {
        setLoginError(json?.error || 'Could not sign in. Try again.')
      }
    } catch {
      setLoginError('Could not sign in. Check your connection and try again.')
    } finally {
      lock.current = false
      setBusy(false)
      setPending('')
    }
  }

  const expiresAt = data?.table?.expiresAt
  useEffect(() => {
    if (testMode || !expiresAt) return
    const id = window.setTimeout(() => {
      if (!lock.current) void act('resume')
    }, Math.max(1000, expiresAt - Date.now() + 500))
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testMode, expiresAt])

  const game = data?.game ?? null
  const inPlay = !!game && game.phase !== 'done'
  const done = !!game && game.phase === 'done'
  const table = data?.table ?? null
  const needsBuyIn = !testMode && !!data && !table && !data.legacy
  const dealing = pending === 'deal'
  const balance = data?.balance ?? null
  const signedOut = !testMode && sessionChecked && !session
  const maxBet = balance == null ? 0 : Math.max(0, Math.floor(Math.min(MAX_BET, balance)))

  const changeBet = (next: (current: number[]) => number[] | null) => {
    setBetHistory((h) => {
      const chips = next(h.chips)
      if (!chips) return h
      return { chips, previous: [...h.previous.slice(-199), h.chips] }
    })
  }
  const sumChips = (chips: number[]) => chips.reduce((sum, c) => sum + c, 0)
  const addChip = (c: number) => {
    if (busy || balance == null) return
    setNotice('')
    setBetHistory((h) => {
      if (sumChips(h.chips) + c > maxBet) return h
      return { chips: [...h.chips, c], previous: [...h.previous.slice(-199), h.chips] }
    })
  }
  const undoBet = () => setBetHistory((h) => h.previous.length
    ? { chips: h.previous[h.previous.length - 1], previous: h.previous.slice(0, -1) }
    : h)
  const raiseBet = (target: number) => changeBet((current) => {
    const capped = Math.min(target, maxBet)
    let remaining = capped - sumChips(current)
    if (remaining <= 0) return null
    const added: number[] = []
    for (const c of [...CHIPS].sort((a, b) => b - a)) {
      while (remaining >= c) { added.push(c); remaining -= c }
    }
    if (remaining > 0) added.push(remaining)
    return [...current, ...added]
  })
  const dealBet = async () => {
    const wager = placedChips
    const ok = await act('deal', { bet })
    if (ok) {
      setLastBet(wager)
      setBetHistory({ chips: [], previous: [] })
    }
  }
  const lastBetAmount = lastBet ? sumChips(lastBet) : 0
  const rebetDealBlocked = busy || balance == null || lastBetAmount > balance || lastBetAmount > maxBet || lastBetAmount < MIN_BET
  const rebetAndDeal = async () => {
    if (!lastBet || rebetDealBlocked) return
    const wager = [...lastBet]
    const ok = await act('deal', { bet: sumChips(wager) })
    if (ok) {
      setLastBet(wager)
      setBetHistory({ chips: [], previous: [] })
    }
  }
  const showRebetDeal = done && !!lastBet
  const chipGroups = [...CHIPS].sort((a, b) => b - a)
    .map((c) => ({ c, count: placedChips.filter((x) => x === c).length }))
    .filter((g) => g.count > 0)
  const remainderChips = placedChips.filter((c) => !CHIPS.includes(c))

  const resultBanner = (() => {
    if (!done || !game) return null
    const net = game.net ?? 0
    const bj = game.hands.some((h) => h.outcome === 'blackjack')
    if (bj && net > 0) return { kind: 'bj', text: 'BLACKJACK!', sub: '+' + fmt(net) + ' ' + unit + ' · paid 3:2' }
    if (net > 0) return { kind: 'win', text: 'YOU WIN', sub: '+' + fmt(net) + ' ' + unit }
    if (net < 0) return { kind: 'lose', text: game.dealerBlackjack ? 'DEALER BLACKJACK' : game.hands.every((h) => h.outcome === 'bust') ? 'BUST' : 'DEALER WINS', sub: '−' + fmt(-net) + ' ' + unit }
    if (game.insurance?.result === 'won') return { kind: 'push', text: 'EVEN', sub: 'Insurance covered your lost bet · 0 ' + unit }
    return { kind: 'push', text: 'PUSH', sub: 'Bet returned' }
  })()

  return (
    <div className="vs-page bj-page" data-testid="kermie-blackjack">
      <div className="vs-hud bj-hud">
        <div>
          <div className="kicker">Profile arcade · StackJack · Pays 3:2</div>
          <h2>Kermie's StackJack</h2>
        </div>
        <div className="vs-stat-chips">
          <div className="vs-chip"><span>{testMode ? 'TEST CHIPS' : 'TABLE CHIPS'}</span><b data-testid="bj-balance">{balance == null ? '—' : fmt(needsBuyIn || (!testMode && !data) ? 0 : dealing ? balance - bet : balance)}</b></div>
          {!testMode && <div className="vs-chip"><span>BANK</span><b data-testid="bj-bank-balance">{data?.bankBalance == null ? '—' : fmt(data.bankBalance)}</b></div>}
          <div className="vs-chip"><span>WINS</span><b>{data?.stats?.wins ?? 0}</b></div>
          <div className="vs-chip"><span>BLACKJACKS</span><b data-testid="bj-blackjacks">{data?.stats?.blackjacks ?? 0}</b></div>
        </div>
      </div>

      {testMode && (
        <div className="bj-test-banner" data-testid="bj-test-banner">
          <div><b>PREVIEW TEST MODE</b> · Test chips only — real Stack Cash and the live site are not touched.</div>
          <label className="bj-preview-player">
            <span>Test player</span>
            <select value={data?.previewPlayer || 'kermie'} disabled={busy || inPlay || !data} onChange={(e) => { setBetHistory({ chips: [], previous: [] }); setLastBet(null); void act('switch_player', { player: e.target.value }) }} data-testid="bj-preview-player">
              {PREVIEW_PLAYERS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            <small>Switch test players to compare them on the preview leaderboard.</small>
          </label>
        </div>
      )}

      <div className="bj-table">
        <span className="rr-corner rr-corner-tl" aria-hidden="true" />
        <span className="rr-corner rr-corner-tr" aria-hidden="true" />
        <span className="rr-corner rr-corner-bl" aria-hidden="true" />
        <span className="rr-corner rr-corner-br" aria-hidden="true" />

        {!testMode && !sessionChecked ? (
          <div className="bj-signin bj-loading" role="status" data-testid="bj-loading"><span className="bj-spinner" aria-hidden="true" /><p>Opening your StackJack table…</p></div>
        ) : !testMode && !session && loadError ? (
          <div className="bj-signin" role="status">
            <p>{loadError}</p>
            <button type="button" className="solid" onClick={() => { setSessionChecked(false); void load() }}>Try again</button>
          </div>
        ) : signedOut ? (
          <div className="bj-signin" data-testid="bj-signin">
            <form className="bj-login-form" onSubmit={(e) => void signIn(e)}>
              <h3>Sit down at the table</h3>
              <p>Sign in with your StackMarket PIN to play for real Stack Cash.</p>
              <label>Player
                <select value={loginPlayer} disabled={busy} onChange={(e) => setLoginPlayer(e.target.value)} data-testid="bj-login-player">
                  {PREVIEW_PLAYERS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <label>4-digit PIN
                <input type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]{4}" maxLength={4} value={pin} disabled={busy} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="••••" data-testid="bj-login-pin" />
              </label>
              <RememberBrowser disabled={busy} />
              {loginError && <div className="bj-notice" role="alert">{loginError}</div>}
              <button type="submit" className="solid" disabled={busy || pin.length !== 4} data-testid="bj-login-submit">
                {busy ? <><span className="bj-spinner" aria-hidden="true" /> Signing in…</> : 'Sign in & play'}
              </button>
            </form>
          </div>
        ) : (
          <>
            {!testMode && table && (
              <div className="bj-session-bar" data-testid="bj-session-bar">
                <span>{inPlay ? 'Hand in progress' : 'Session '}<b>{inPlay ? '' : (table.net >= 0 ? '+' : '−') + fmt(Math.abs(table.net)) + ' SC'}</b></span>
                <div>
                  <button type="button" className="chip" disabled={busy || (data?.bankBalance ?? 0) < 10} onClick={() => { setFunds(String(Math.min(1000, Math.floor(data?.bankBalance ?? 0)))); setTopUpOpen(!topUpOpen) }} data-testid="bj-topup-open">Top up</button>
                  <button type="button" className="solid" disabled={busy || inPlay} title={inPlay ? 'Finish your current hand before cashing out' : 'Return your table chips to your bank'} onClick={() => void act('cashout')} data-testid="bj-cashout">{pending === 'cashout' ? 'Cashing out…' : 'Cash out'}</button>
                </div>
              </div>
            )}
            <div className="bj-zone bj-dealer">
              <div className="bj-zone-label">
                <span>DEALER</span>
                {game && <b data-testid="bj-dealer-value">{game.dealerValue}{!done && game.dealer.length > 1 ? ' + ?' : ''}{done && game.dealerBlackjack ? ' · Blackjack' : ''}</b>}
                <small>Stands on all 17s</small>
              </div>
              <div className="bj-cards" data-testid="bj-dealer-cards">
                {dealing ? <><PlayingCard card={null} index={1} /><PlayingCard card={null} index={3} /></> : game ? game.dealer.map((c, i) => <PlayingCard key={i + '-' + (c ? c.r + '-' + c.s : 'x')} card={c} index={i} />) : <div className="bj-empty-slot" aria-hidden="true" />}
              </div>
            </div>

            <div className="bj-middle" aria-live="polite">
              {dealing ? (
                <div className="bj-rules" data-testid="bj-dealing">Dealing…</div>
              ) : resultBanner ? (
                <div className={'bj-result ' + resultBanner.kind} data-testid="bj-result"><b>{resultBanner.text}</b><span>{resultBanner.sub}</span></div>
              ) : inPlay ? (
                <div className="bj-rules">{game.phase === 'insurance' ? 'Dealer shows an Ace · Insurance pays 2:1' : 'Blackjack pays 3:2 · Dealer stands on soft 17'}</div>
              ) : (
                <div className="bj-rules">{needsBuyIn ? 'Buy in to start' : 'Place your bet and deal'} · Blackjack pays 3:2 · Double down & split allowed</div>
              )}
              {game?.insurance?.decision && (
                <div className={'bj-insurance-status ' + (game.insurance.result || '')} data-testid="bj-insurance-status">
                  {game.insurance.decision === 'no'
                    ? 'No insurance · ' + (game.dealerBlackjack ? 'Dealer has Blackjack' : 'Dealer does not have Blackjack')
                    : game.insurance.result === 'won'
                      ? 'Insurance won · pays 2:1 · +' + fmt(game.insurance.payout - game.insurance.bet) + ' ' + unit
                      : 'No dealer Blackjack · insurance lost −' + fmt(game.insurance.bet) + ' ' + unit}
                </div>
              )}
            </div>

            <div className={'bj-zone bj-player ' + (!dealing && game && game.hands.length > 1 ? 'bj-split' : '')}>
              {dealing ? (
                <div className="bj-hand bj-hand-active" data-testid="bj-pending-hand">
                  <div className="bj-cards"><PlayingCard card={null} index={0} /><PlayingCard card={null} index={2} /></div>
                  <div className="bj-zone-label"><span>YOU</span><small>Bet {fmt(bet)} {unit}</small></div>
                </div>
              ) : game ? game.hands.map((h, i) => (
                <div key={i} className={'bj-hand ' + (inPlay && game.active === i ? 'bj-hand-active' : '') + (h.outcome ? ' bj-hand-' + h.outcome : '')} data-testid={'bj-hand-' + i}>
                  <div className="bj-cards">
                    {h.cards.map((c, j) => <PlayingCard key={j + '-' + c.r + '-' + c.s} card={c} index={j} />)}
                    {(pending === 'hit' || pending === 'double') && game.active === i && <PlayingCard card={null} index={h.cards.length} />}
                  </div>
                  <div className="bj-zone-label">
                    <span>{game.hands.length > 1 ? 'HAND ' + (i + 1) : 'YOU'}{h.doubled ? ' · DOUBLED' : ''}</span>
                    <b data-testid={'bj-hand-value-' + i}>{h.blackjack ? 'Blackjack' : h.value}{h.soft && !h.blackjack && h.value !== 21 ? ' soft' : ''}</b>
                    <small>Bet {fmt(h.bet)} {unit}</small>
                  </div>
                  {h.outcome && <div className={'bj-hand-outcome ' + h.outcome} data-testid={'bj-outcome-' + i}>{outcomeText(h, unit)}</div>}
                </div>
              )) : (
                <div className="bj-hand"><div className="bj-empty-slot" aria-hidden="true" /><div className="bj-zone-label"><span>YOU</span></div></div>
              )}
            </div>

            <div className="bj-controls">
              {needsBuyIn || (!testMode && table && topUpOpen) ? (
                <form className="bj-buyin" data-testid={needsBuyIn ? 'bj-buyin' : 'bj-topup'} onSubmit={(e) => {
                  e.preventDefault()
                  const amount = Number(funds)
                  const available = Math.floor(data?.bankBalance ?? 0)
                  if (!Number.isSafeInteger(amount) || amount < 10 || amount > available) {
                    setNotice('Enter a whole amount from 10 SC up to your bank balance.')
                    return
                  }
                  void act(needsBuyIn ? 'buyin' : 'topup', { amount })
                }}>
                  <div className="bj-buyin-heading">
                    <h3>{needsBuyIn ? 'Buy in to play' : 'Top up your table'}</h3>
                    <p>{needsBuyIn ? 'Move chips to the table for fast hands. Cash out anytime between hands to save your results.' : 'Add more Stack Cash to your current table stack.'}</p>
                  </div>
                  <div className="bj-buyin-presets">
                    {[500, 1000, 5000, 10000].map((n) => (
                      <button type="button" className={'chip' + (Number(funds) === n ? ' selected' : '')} key={n} disabled={busy || n > (data?.bankBalance ?? 0)} onClick={() => setFunds(String(n))} data-testid={'bj-buyin-' + n}>{fmt(n)}</button>
                    ))}
                    <button type="button" className="chip" disabled={busy || (data?.bankBalance ?? 0) < 10} onClick={() => setFunds(String(Math.floor(data?.bankBalance ?? 0)))} data-testid="bj-buyin-all">All in</button>
                  </div>
                  <div className="bj-buyin-row">
                    <label><span>Amount (SC)</span><input type="number" inputMode="numeric" min={10} max={Math.floor(data?.bankBalance ?? 0)} step={1} value={funds} disabled={busy} onChange={(e) => setFunds(e.target.value)} data-testid="bj-buyin-amount" /></label>
                    <button type="submit" className="solid" disabled={busy || !Number.isSafeInteger(Number(funds)) || Number(funds) < 10 || Number(funds) > Math.floor(data?.bankBalance ?? 0)} data-testid="bj-buyin-submit">
                      {busy ? <><span className="bj-spinner" aria-hidden="true" /> {needsBuyIn ? 'Buying in…' : 'Topping up…'}</> : (needsBuyIn ? 'Buy in' : 'Add chips') + (Number(funds) >= 10 ? ' · ' + fmt(Number(funds)) + ' SC' : '')}
                    </button>
                    {!needsBuyIn && <button type="button" className="chip" disabled={busy} onClick={() => setTopUpOpen(false)}>Cancel</button>}
                  </div>
                  {(data?.bankBalance ?? 0) < 10 && <p className="bj-buyin-help">You need at least 10 SC in your bank to buy in.</p>}
                  {needsBuyIn && <p className="bj-buyin-help">Leaving this page or using another bank feature returns your chips automatically.</p>}
                </form>
              ) : !inPlay ? (
                <>
                  <div className={'bj-bet-spot' + (bet > 0 ? ' has-chips' : '')} data-testid="bj-bet-spot">
                    {bet > 0 ? (
                      <>
                        <div className="bj-stacks" data-testid="bj-stacks">
                          {[...chipGroups, ...remainderChips.map((c) => ({ c, count: 1 }))].map((g, gi) => (
                            <div className="bj-stack" key={g.c + '-' + gi} data-chip={g.c} data-count={g.count}>
                              <div className="bj-stack-pile" style={{ height: 34 + (Math.min(g.count, 5) - 1) * 5 }}>
                                {Array.from({ length: Math.min(g.count, 5) }, (_, i) => (
                                  <span key={i} className={'bj-mini-chip bj-chip-' + (CHIPS.includes(g.c) ? g.c : 5)} style={{ bottom: i * 5, ['--bj-stack-offset' as string]: i * 2 + 'px' }}>
                                    {i === Math.min(g.count, 5) - 1 ? (g.c === 1000 ? '1K' : g.c) : ''}
                                  </span>
                                ))}
                              </div>
                              <span className="bj-stack-count">×{g.count}</span>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="bj-bet-empty">Tap chips to add them to your bet</div>
                    )}
                    <div className="bj-bet-total" aria-live="polite">
                      <span className="bj-bet-label">Bet <b data-testid="bj-bet">{fmt(bet)}</b> {unit}</span>
                      <small data-testid="bj-chip-count">{placedChips.length} {placedChips.length === 1 ? 'chip' : 'chips'}</small>
                      <small className="bj-mobile-limit">Limits {MIN_BET}–{fmt(MAX_BET)}</small>
                    </div>
                  </div>
                  <div className="bj-chips" role="group" aria-label="Add chips to bet">
                    {CHIPS.map((c) => (
                      <button key={c} type="button" className={'bj-chip bj-chip-' + c} onClick={() => addChip(c)} disabled={busy || balance == null || bet + c > maxBet} aria-label={'Add ' + c + ' chip · ' + CHIP_AGENTS[c]} title={'Add ' + c + ' · ' + CHIP_AGENTS[c]} data-agent={CHIP_AGENTS[c]} data-testid={'bj-chip-' + c}>
                        <img className="bj-chip-face" src={agentIcon(CHIP_AGENTS[c])} alt="" draggable={false} />
                        <span className="bj-chip-denom">{c === 1000 ? '1K' : c}</span>
                        <span className="bj-chip-agent">{CHIP_AGENTS[c]}</span>
                      </button>
                    ))}
                  </div>
                  <div className="bj-bet-adjust">
                    <button type="button" className="chip" onClick={undoBet} disabled={busy || betHistory.previous.length === 0} data-testid="bj-bet-undo">Undo</button>
                    <button type="button" className="chip" onClick={() => changeBet((current) => current.length ? [] : null)} disabled={busy || bet === 0} data-testid="bj-bet-clear">Clear</button>
                    <button type="button" className="chip" onClick={() => raiseBet(bet * 2)} disabled={busy || bet === 0 || bet >= maxBet} aria-label="2× bet" data-testid="bj-bet-double"><span className="bj-full-label">2× bet</span><span className="bj-short-label" aria-hidden="true">2×</span></button>
                    <button type="button" className="chip" onClick={() => raiseBet(maxBet)} disabled={busy || maxBet < MIN_BET || bet >= maxBet} aria-label={'Max ' + fmt(Math.max(maxBet, MIN_BET))} data-testid="bj-bet-max"><span className="bj-full-label">Max {fmt(Math.max(maxBet, MIN_BET))}</span><span className="bj-short-label" aria-hidden="true">Max<small>{shortAmount(Math.max(maxBet, MIN_BET))}</small></span></button>
                    {lastBet && (
                      <button type="button" className="chip bj-rebet" aria-label={'Rebet ' + fmt(sumChips(lastBet))} onClick={() => changeBet(() => [...lastBet])} disabled={busy || sumChips(lastBet) > maxBet || (lastBet.length === placedChips.length && lastBet.every((c, i) => c === placedChips[i]))} data-testid="bj-rebet"><span className="bj-full-label">Rebet {fmt(sumChips(lastBet))}</span><span className="bj-short-label" aria-hidden="true">Rebet<small>{shortAmount(sumChips(lastBet))}</small></span></button>
                    )}
                  </div>
                  <span className="bj-bet-limit">Limits {MIN_BET}–{fmt(MAX_BET)}</span>
                  <div className={'bj-bet-row' + (showRebetDeal ? ' bj-has-rebet-deal' : '')}>
                    {showRebetDeal && lastBet && (
                      <button type="button" className="solid bj-rebet-deal" onClick={() => void rebetAndDeal()} disabled={rebetDealBlocked}
                        title={lastBetAmount > (balance ?? 0) ? 'Your last bet is more than your table chips' : 'Place your last bet and deal'}
                        aria-label={'Rebet ' + fmt(lastBetAmount) + ' and deal'} data-testid="bj-rebet-deal">
                        {busy && pending === 'deal' ? 'Dealing…' : 'Rebet & Deal · ' + fmt(lastBetAmount)}
                      </button>
                    )}
                    <button type="button" className="solid bj-deal" onClick={() => void dealBet()} disabled={busy || balance == null || bet > balance || bet < MIN_BET || !Number.isInteger(bet) || bet > MAX_BET} data-testid="bj-deal">
                      {busy ? 'Dealing…' : bet > 0 ? (done ? 'Deal again · ' : 'Deal · ') + fmt(bet) : done ? 'Deal again' : 'Deal'}
                    </button>
                    {testMode && balance != null && balance < 10 && (
                      <button type="button" className="chip" onClick={() => void act('reset')} disabled={busy} data-testid="bj-reset">Reset test chips</button>
                    )}
                  </div>

                </>
              ) : game.phase === 'insurance' && game.insurance ? (
                <div className="bj-insurance" role="group" aria-label="Insurance?" data-testid="bj-insurance">
                  <b className="bj-insurance-title">Insurance?</b>
                  <p>Insure for {fmt(game.insurance.cost)} {unit} (half your bet). If the dealer has Blackjack, insurance pays 2:1: {fmt(game.insurance.cost * 3)} {unit} back.</p>
                  {game.hands[0].blackjack && <p>You have a natural Blackjack. Taking insurance here guarantees even money on your main bet: +{fmt(game.bet)} {unit}.</p>}
                  {!game.insurance.canTake && <p>Not enough {unit} for insurance.</p>}
                  <div className="bj-insurance-buttons">
                    <button type="button" className="solid" disabled={busy || !game.insurance.canTake} onClick={() => void act('insure')} data-testid="bj-insure-yes">Yes · {fmt(game.insurance.cost)} {unit}</button>
                    <button type="button" className="chip" disabled={busy} onClick={() => void act('decline_insurance')} data-testid="bj-insure-no">No</button>
                  </div>
                </div>
              ) : (
                <div className="bj-actions">
                  <button type="button" className="solid" onClick={() => void act('hit')} disabled={busy} data-testid="bj-hit">Hit</button>
                  <button type="button" className="chip" onClick={() => void act('stand')} disabled={busy} data-testid="bj-stand">Stand</button>
                  <button type="button" className="chip bj-double" onClick={() => void act('double')} disabled={busy || !game.canDouble} data-testid="bj-double" title={game.canDouble ? 'Double your bet, take one card' : 'Double down only on your first two cards with enough Stack Cash'}>Double Down</button>
                  <button type="button" className="chip bj-split" onClick={() => void act('split')} disabled={busy || !game.canSplit} data-testid="bj-split" title={game.canSplit ? 'Split your pair into two hands' : 'Split needs a pair and enough Stack Cash'}>Split</button>
                </div>
              )}
              {notice && <div className="bj-notice" role="status" data-testid="bj-notice">{notice}</div>}
              {loadError && <div className="bj-notice" role="status">{loadError} <button type="button" className="chip" disabled={busy} onClick={() => void load()}>Try again</button></div>}
              {!testMode && session && (
                <div className="bj-signed sb-signed">
                  <span>Signed in as {PREVIEW_PLAYERS.find(([id]) => id === session.playerId)?.[1] || session.playerId}</span>
                  {!inPlay && (
                    <SessionActions playerId={session.playerId} disabled={busy}
                      before={() => (dataRef.current?.table ? act('cashout') : true)}
                      onSignedOut={() => { setLoginPlayer(session.playerId); storeSession(null); storeData(null); setNotice(''); setLoginError(''); void loadPublicBoard() }} />
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
      <BlackjackLeaderboard
        board={data && Array.isArray(data.leaderboard) && Array.isArray(data.biggestPayouts) ? { leaderboard: data.leaderboard, biggestPayouts: data.biggestPayouts } : publicBoard}
        failed={lbFailed}
        testMode={testMode}
      />
    </div>
  )
}
