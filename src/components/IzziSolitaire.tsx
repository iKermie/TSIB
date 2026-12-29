import { ArcadeRoundScores, startArcadeRun } from './ArcadeScores'
import { ArcadeCashBar } from './ArcadeCash'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type Suit = 'initiator' | 'duelist' | 'controller' | 'sentinel'
type Color = 'red' | 'black'
type DrawMode = 1 | 3

interface Card {
  id: string
  suit: Suit
  rank: number // 1 (A) .. 13 (K)
  faceUp: boolean
}

interface GameState {
  stock: Card[]
  waste: Card[]
  foundations: [Card[], Card[], Card[], Card[]]
  tableau: Card[][]
  score: number
  moves: number
  recycles: number
}

interface BestStats {
  wins: number
  gamesPlayed: number
  bestScore: number
  bestTimeSec: number | null
}

type Selection =
  | { source: 'waste' }
  | { source: 'foundation'; pileIndex: number }
  | { source: 'tableau'; colIndex: number; cardIndex: number }

interface HintMove {
  from: Selection | { source: 'stock' }
  to?: { target: 'foundation'; index: number } | { target: 'tableau'; index: number }
}

interface DragState {
  selection: Selection
  cards: Card[]
  startX: number
  startY: number
  x: number
  y: number
  offsetX: number
  offsetY: number
  width: number
  height: number
  active: boolean
}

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

const STATS_KEY = 'izzi_val_solitaire_stats_v1'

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

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m + ':' + String(s).padStart(2, '0')
}

function loadStats(): BestStats {
  try {
    const raw = localStorage.getItem(STATS_KEY)
    if (!raw) return { wins: 0, gamesPlayed: 0, bestScore: 0, bestTimeSec: null }
    const parsed = JSON.parse(raw)
    return {
      wins: Number(parsed.wins) || 0,
      gamesPlayed: Number(parsed.gamesPlayed) || 0,
      bestScore: Number(parsed.bestScore) || 0,
      bestTimeSec: typeof parsed.bestTimeSec === 'number' ? parsed.bestTimeSec : null,
    }
  } catch {
    return { wins: 0, gamesPlayed: 0, bestScore: 0, bestTimeSec: null }
  }
}

function saveStats(stats: BestStats) {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats))
  } catch {
    // ignore storage errors
  }
}

function createDeck(): Card[] {
  const deck: Card[] = []
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 13; rank++) {
      deck.push({ id: suit + '-' + rank, suit, rank, faceUp: false })
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = deck[i]
    deck[i] = deck[j]
    deck[j] = tmp
  }
  return deck
}

function dealNewGame(): GameState {
  const deck = createDeck()
  const tableau: Card[][] = [[], [], [], [], [], [], []]
  let idx = 0
  for (let col = 0; col < 7; col++) {
    for (let row = 0; row <= col; row++) {
      const card = { ...deck[idx++], faceUp: row === col }
      tableau[col].push(card)
    }
  }
  const stock = deck.slice(idx).map((c) => ({ ...c, faceUp: false }))
  return {
    stock,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    score: 0,
    moves: 0,
    recycles: 0,
  }
}

function cloneState(s: GameState): GameState {
  return {
    stock: s.stock.map((c) => ({ ...c })),
    waste: s.waste.map((c) => ({ ...c })),
    foundations: [
      s.foundations[0].map((c) => ({ ...c })),
      s.foundations[1].map((c) => ({ ...c })),
      s.foundations[2].map((c) => ({ ...c })),
      s.foundations[3].map((c) => ({ ...c })),
    ],
    tableau: s.tableau.map((col) => col.map((c) => ({ ...c }))),
    score: s.score,
    moves: s.moves,
    recycles: s.recycles,
  }
}

function canPlaceOnFoundation(card: Card, pileIndex: number, foundations: GameState['foundations']): boolean {
  const expectedSuit = SUITS[pileIndex]
  if (card.suit !== expectedSuit) return false
  const pile = foundations[pileIndex]
  if (pile.length === 0) return card.rank === 1
  return pile[pile.length - 1].rank === card.rank - 1
}

function canPlaceOnTableau(movingTop: Card, col: Card[]): boolean {
  if (col.length === 0) return movingTop.rank === 13
  const destTop = col[col.length - 1]
  if (!destTop.faceUp) return false
  return suitColor(movingTop.suit) !== suitColor(destTop.suit) && movingTop.rank === destTop.rank - 1
}

function getSelectedCards(state: GameState, sel: Selection): Card[] {
  if (sel.source === 'waste') {
    return state.waste.length > 0 ? [state.waste[state.waste.length - 1]] : []
  }
  if (sel.source === 'foundation') {
    const pile = state.foundations[sel.pileIndex]
    return pile.length > 0 ? [pile[pile.length - 1]] : []
  }
  const col = state.tableau[sel.colIndex]
  if (!col || sel.cardIndex < 0 || sel.cardIndex >= col.length) return []
  if (!col[sel.cardIndex].faceUp) return []
  return col.slice(sel.cardIndex)
}

function applyMoveToFoundation(state: GameState, sel: Selection, fIdx: number): GameState | null {
  const cards = getSelectedCards(state, sel)
  if (cards.length !== 1) return null
  const card = cards[0]
  if (!canPlaceOnFoundation(card, fIdx, state.foundations)) return null
  if (sel.source === 'foundation' && sel.pileIndex === fIdx) return null

  const next = cloneState(state)
  let deltaScore = 0

  if (sel.source === 'waste') {
    next.waste.pop()
    deltaScore += 10
  } else if (sel.source === 'foundation') {
    next.foundations[sel.pileIndex].pop()
  } else {
    const col = next.tableau[sel.colIndex]
    col.pop()
    deltaScore += 10
    if (col.length > 0 && !col[col.length - 1].faceUp) {
      col[col.length - 1].faceUp = true
      deltaScore += 5
    }
  }

  next.foundations[fIdx].push({ ...card, faceUp: true })
  next.score = Math.max(0, next.score + deltaScore)
  next.moves += 1
  return next
}

function applyMoveToTableau(state: GameState, sel: Selection, destCol: number): GameState | null {
  const cards = getSelectedCards(state, sel)
  if (cards.length === 0) return null
  if (sel.source === 'tableau' && sel.colIndex === destCol) return null
  if (!canPlaceOnTableau(cards[0], state.tableau[destCol])) return null

  const next = cloneState(state)
  let deltaScore = 0

  if (sel.source === 'waste') {
    next.waste.pop()
    deltaScore += 5
  } else if (sel.source === 'foundation') {
    next.foundations[sel.pileIndex].pop()
    deltaScore -= 15
  } else {
    const srcCol = next.tableau[sel.colIndex]
    srcCol.splice(sel.cardIndex)
    if (srcCol.length > 0 && !srcCol[srcCol.length - 1].faceUp) {
      srcCol[srcCol.length - 1].faceUp = true
      deltaScore += 5
    }
  }

  next.tableau[destCol].push(...cards.map((c) => ({ ...c, faceUp: true })))
  next.score = Math.max(0, next.score + deltaScore)
  next.moves += 1
  return next
}

function findHint(state: GameState): HintMove | null {
  // 1. Any tableau top card to foundation
  for (let c = 0; c < 7; c++) {
    const col = state.tableau[c]
    if (col.length === 0) continue
    const top = col[col.length - 1]
    const fIdx = SUITS.indexOf(top.suit)
    if (canPlaceOnFoundation(top, fIdx, state.foundations)) {
      return {
        from: { source: 'tableau', colIndex: c, cardIndex: col.length - 1 },
        to: { target: 'foundation', index: fIdx },
      }
    }
  }
  // 2. Waste top card to foundation
  if (state.waste.length > 0) {
    const top = state.waste[state.waste.length - 1]
    const fIdx = SUITS.indexOf(top.suit)
    if (canPlaceOnFoundation(top, fIdx, state.foundations)) {
      return {
        from: { source: 'waste' },
        to: { target: 'foundation', index: fIdx },
      }
    }
  }
  // 3. Tableau run move that exposes a face-down card or moves a non-base King to an empty column
  for (let c = 0; c < 7; c++) {
    const col = state.tableau[c]
    const firstUp = col.findIndex((card) => card.faceUp)
    if (firstUp === -1) continue
    const lead = col[firstUp]
    for (let dest = 0; dest < 7; dest++) {
      if (dest === c) continue
      if (!canPlaceOnTableau(lead, state.tableau[dest])) continue
      // Skip pointless King shuffle between two empty-base columns
      if (lead.rank === 13 && firstUp === 0 && state.tableau[dest].length === 0) continue
      // Prefer moves that reveal a face-down card or clear a column
      if (firstUp > 0 || state.tableau[dest].length > 0) {
        return {
          from: { source: 'tableau', colIndex: c, cardIndex: firstUp },
          to: { target: 'tableau', index: dest },
        }
      }
    }
  }
  // 4. Waste top card to tableau
  if (state.waste.length > 0) {
    const top = state.waste[state.waste.length - 1]
    for (let dest = 0; dest < 7; dest++) {
      if (canPlaceOnTableau(top, state.tableau[dest])) {
        return {
          from: { source: 'waste' },
          to: { target: 'tableau', index: dest },
        }
      }
    }
  }
  // 5. Draw from stock or recycle
  if (state.stock.length > 0 || state.waste.length > 0) {
    return { from: { source: 'stock' } }
  }
  return null
}

/**
 * Valorant 4 Agent Role circular negative-space suit emblems:
 * - Initiator (RED): lightning bolt inside circle
 * - Duelist (RED): stacked double upward chevrons inside circle
 * - Controller (BLACK): inverted triangle inside circle
 * - Sentinel (BLACK): bold X cross inside circle
 */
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

function CardFace({ card }: { card: Card }) {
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

export function IzziSolitaire() {
  const [drawMode, setDrawMode] = useState<DrawMode>(1)
  const [game, setGame] = useState<GameState>(() => dealNewGame())
  const [history, setHistory] = useState<GameState[]>([])
  const [selected, setSelected] = useState<Selection | null>(null)
  const [hint, setHint] = useState<HintMove | null>(null)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [started, setStarted] = useState(false)
  const [stats, setStats] = useState<BestStats>(() => loadStats())
  const [autoCompleting, setAutoCompleting] = useState(false)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [dropHover, setDropHover] = useState<string | null>(null)

  const winRecordedRef = useRef(false)
  const [dealId, setDealId] = useState(0)
  const runTokenRef = useRef<Promise<string | null> | null>(null)
  useEffect(() => {
    if (started && !runTokenRef.current) runTokenRef.current = startArcadeRun('solitaire')
  }, [started])
  const lastTapRef = useRef<{ key: string; time: number } | null>(null)
  const suppressClickRef = useRef(false)
  const foundationRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null])
  const tableauRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null, null, null, null])

  const won = useMemo(
    () => game.foundations.every((pile) => pile.length === 13),
    [game.foundations],
  )

  const canAutoComplete = useMemo(() => {
    if (won || autoCompleting) return false
    const allTableauUp = game.tableau.every((col) => col.every((c) => c.faceUp))
    if (!allTableauUp) return false
    if (drawMode === 1) return true
    return game.stock.length === 0 && game.waste.length <= 1
  }, [won, autoCompleting, game.tableau, game.stock.length, game.waste.length, drawMode])

  // Game timer
  useEffect(() => {
    if (!started || won) return
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(id)
  }, [started, won])

  // Record win stats once per game
  useEffect(() => {
    if (!won || winRecordedRef.current) return
    winRecordedRef.current = true
    setAutoCompleting(false)
    setSelected(null)
    setHint(null)
    setStats((prev) => {
      const next: BestStats = {
        wins: prev.wins + 1,
        gamesPlayed: prev.gamesPlayed + 1,
        bestScore: Math.max(prev.bestScore, game.score),
        bestTimeSec: prev.bestTimeSec === null ? elapsedSec : Math.min(prev.bestTimeSec, elapsedSec),
      }
      saveStats(next)
      return next
    })
  }, [won, game.score, elapsedSec])

  // Clear hint after 2.2s
  useEffect(() => {
    if (!hint) return
    const t = window.setTimeout(() => setHint(null), 2200)
    return () => window.clearTimeout(t)
  }, [hint])

  // Auto-complete animation step
  useEffect(() => {
    if (!autoCompleting || won) return
    const timer = window.setTimeout(() => {
      setGame((curr) => {
        // 1. Check tableau tops
        for (let c = 0; c < 7; c++) {
          const col = curr.tableau[c]
          if (col.length === 0) continue
          const top = col[col.length - 1]
          const fIdx = SUITS.indexOf(top.suit)
          if (canPlaceOnFoundation(top, fIdx, curr.foundations)) {
            const moved = applyMoveToFoundation(curr, { source: 'tableau', colIndex: c, cardIndex: col.length - 1 }, fIdx)
            if (moved) return moved
          }
        }
        // 2. Check waste top
        if (curr.waste.length > 0) {
          const top = curr.waste[curr.waste.length - 1]
          const fIdx = SUITS.indexOf(top.suit)
          if (canPlaceOnFoundation(top, fIdx, curr.foundations)) {
            const moved = applyMoveToFoundation(curr, { source: 'waste' }, fIdx)
            if (moved) return moved
          }
        }
        // 3. Draw or recycle in Draw 1
        if (curr.stock.length > 0) {
          const next = cloneState(curr)
          const drawn = next.stock.pop()!
          drawn.faceUp = true
          next.waste.push(drawn)
          next.moves += 1
          return next
        }
        if (curr.waste.length > 0) {
          const next = cloneState(curr)
          next.stock = next.waste.reverse().map((c) => ({ ...c, faceUp: false }))
          next.waste = []
          next.moves += 1
          return next
        }
        setAutoCompleting(false)
        return curr
      })
    }, 65)
    return () => window.clearTimeout(timer)
  }, [autoCompleting, won, game])

  const commitState = useCallback((next: GameState) => {
    setHistory((h) => [...h, game])
    setGame(next)
    setSelected(null)
    setHint(null)
    if (!started) setStarted(true)
  }, [game, started])

  const handleNewDeal = useCallback((nextMode?: DrawMode) => {
    if (nextMode) setDrawMode(nextMode)
    if (started && !won) {
      setStats((prev) => {
        const updated = { ...prev, gamesPlayed: prev.gamesPlayed + 1 }
        saveStats(updated)
        return updated
      })
    }
    winRecordedRef.current = false
    runTokenRef.current = null
    setDealId((n) => n + 1)
    setGame(dealNewGame())
    setHistory([])
    setSelected(null)
    setHint(null)
    setElapsedSec(0)
    setStarted(false)
    setAutoCompleting(false)
    setDrag(null)
    setDropHover(null)
  }, [started, won])

  const handleToggleDraw = useCallback((mode: DrawMode) => {
    if (mode === drawMode) return
    if (game.moves === 0) {
      setDrawMode(mode)
      setSelected(null)
      setHint(null)
    } else {
      handleNewDeal(mode)
    }
  }, [drawMode, game.moves, handleNewDeal])

  const handleUndo = useCallback(() => {
    if (history.length === 0 || autoCompleting) return
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    setGame(prev)
    setSelected(null)
    setHint(null)
  }, [history, autoCompleting])

  const handleHint = useCallback(() => {
    if (won || autoCompleting) return
    setSelected(null)
    setHint(findHint(game))
  }, [game, won, autoCompleting])

  const handleStockClick = useCallback(() => {
    if (won || autoCompleting) return
    setSelected(null)
    setHint(null)
    const next = cloneState(game)
    if (next.stock.length > 0) {
      const count = Math.min(drawMode, next.stock.length)
      for (let i = 0; i < count; i++) {
        const card = next.stock.pop()!
        card.faceUp = true
        next.waste.push(card)
      }
      next.moves += 1
      commitState(next)
    } else if (next.waste.length > 0) {
      next.stock = next.waste.reverse().map((c) => ({ ...c, faceUp: false }))
      next.waste = []
      next.recycles += 1
      if (drawMode === 1 || next.recycles > 3) {
        next.score = Math.max(0, next.score - 20)
      }
      next.moves += 1
      commitState(next)
    }
  }, [game, drawMode, won, autoCompleting, commitState])

  const tryAutoMove = useCallback((sel: Selection): boolean => {
    const cards = getSelectedCards(game, sel)
    if (cards.length === 0) return false
    // 1. Try foundation if single card
    if (cards.length === 1) {
      const fIdx = SUITS.indexOf(cards[0].suit)
      const toF = applyMoveToFoundation(game, sel, fIdx)
      if (toF) {
        commitState(toF)
        return true
      }
    }
    // 2. Try first valid tableau column
    for (let dest = 0; dest < 7; dest++) {
      if (sel.source === 'tableau' && sel.colIndex === dest) continue
      const toT = applyMoveToTableau(game, sel, dest)
      if (toT) {
        commitState(toT)
        return true
      }
    }
    return false
  }, [game, commitState])

  const handleCardTap = useCallback((sel: Selection, tapKey: string) => {
    if (won || autoCompleting) return

    const now = Date.now()
    const isDouble = lastTapRef.current !== null && lastTapRef.current.key === tapKey && now - lastTapRef.current.time < 340
    lastTapRef.current = { key: tapKey, time: now }

    if (isDouble) {
      lastTapRef.current = null
      if (tryAutoMove(sel)) return
    }

    if (!selected) {
      setSelected(sel)
      return
    }

    // Clicking same selection deselects
    if (
      selected.source === sel.source &&
      ((selected.source === 'waste') ||
        (selected.source === 'foundation' && sel.source === 'foundation' && selected.pileIndex === sel.pileIndex) ||
        (selected.source === 'tableau' && sel.source === 'tableau' && selected.colIndex === sel.colIndex && selected.cardIndex === sel.cardIndex))
    ) {
      setSelected(null)
      return
    }

    // Try moving current selection onto tapped target
    if (sel.source === 'foundation') {
      const moved = applyMoveToFoundation(game, selected, sel.pileIndex)
      if (moved) {
        commitState(moved)
        return
      }
    } else if (sel.source === 'tableau') {
      const moved = applyMoveToTableau(game, selected, sel.colIndex)
      if (moved) {
        commitState(moved)
        return
      }
    }

    // Otherwise switch selection to newly tapped card
    setSelected(sel)
  }, [won, autoCompleting, selected, game, commitState, tryAutoMove])

  const handleEmptyFoundationClick = useCallback((fIdx: number) => {
    if (won || autoCompleting || !selected) return
    const moved = applyMoveToFoundation(game, selected, fIdx)
    if (moved) commitState(moved)
    else setSelected(null)
  }, [won, autoCompleting, selected, game, commitState])

  const handleEmptyTableauClick = useCallback((colIdx: number) => {
    if (won || autoCompleting || !selected) return
    const moved = applyMoveToTableau(game, selected, colIdx)
    if (moved) commitState(moved)
    else setSelected(null)
  }, [won, autoCompleting, selected, game, commitState])

  // Find best overlapping drop zone for pointer drag
  const findDropTarget = useCallback((dragRect: { left: number; top: number; right: number; bottom: number }, cards: Card[], sel: Selection) => {
    let best: { kind: 'foundation' | 'tableau'; index: number; area: number } | null = null

    const overlapArea = (el: HTMLElement | null) => {
      if (!el) return 0
      const r = el.getBoundingClientRect()
      const x = Math.max(0, Math.min(dragRect.right, r.right) - Math.max(dragRect.left, r.left))
      const y = Math.max(0, Math.min(dragRect.bottom, r.bottom) - Math.max(dragRect.top, r.top))
      return x * y
    }

    if (cards.length === 1) {
      for (let f = 0; f < 4; f++) {
        if (sel.source === 'foundation' && sel.pileIndex === f) continue
        if (!canPlaceOnFoundation(cards[0], f, game.foundations)) continue
        const area = overlapArea(foundationRefs.current[f])
        if (area > 0 && (!best || area > best.area)) {
          best = { kind: 'foundation', index: f, area }
        }
      }
    }

    for (let c = 0; c < 7; c++) {
      if (sel.source === 'tableau' && sel.colIndex === c) continue
      if (!canPlaceOnTableau(cards[0], game.tableau[c])) continue
      const area = overlapArea(tableauRefs.current[c])
      if (area > 0 && (!best || area > best.area)) {
        best = { kind: 'tableau', index: c, area }
      }
    }

    return best
  }, [game])

  const startPointerDrag = useCallback((e: React.PointerEvent<HTMLElement>, sel: Selection) => {
    if (won || autoCompleting) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const cards = getSelectedCards(game, sel)
    if (cards.length === 0) return

    const rect = e.currentTarget.getBoundingClientRect()
    setDrag({
      selection: sel,
      cards,
      startX: e.clientX,
      startY: e.clientY,
      x: rect.left,
      y: rect.top,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
    })
  }, [won, autoCompleting, game])

  useEffect(() => {
    if (!drag) return

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      const active = drag.active || Math.hypot(dx, dy) > 6
      const nextX = e.clientX - drag.offsetX
      const nextY = e.clientY - drag.offsetY

      if (active) {
        const target = findDropTarget(
          { left: nextX, top: nextY, right: nextX + drag.width, bottom: nextY + drag.height },
          drag.cards,
          drag.selection,
        )
        setDropHover(target ? `${target.kind}-${target.index}` : null)
      }

      setDrag((prev) => (prev ? { ...prev, x: nextX, y: nextY, active } : null))
    }

    const onUp = (e: PointerEvent) => {
      if (drag.active) {
        suppressClickRef.current = true
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 50)
        const nextX = e.clientX - drag.offsetX
        const nextY = e.clientY - drag.offsetY
        const target = findDropTarget(
          { left: nextX, top: nextY, right: nextX + drag.width, bottom: nextY + drag.height },
          drag.cards,
          drag.selection,
        )
        if (target) {
          const moved = target.kind === 'foundation'
            ? applyMoveToFoundation(game, drag.selection, target.index)
            : applyMoveToTableau(game, drag.selection, target.index)
          if (moved) commitState(moved)
        }
      }
      setDrag(null)
      setDropHover(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [drag, findDropTarget, game, commitState])

  const isDraggingCard = (sel: Selection): boolean => {
    if (!drag || !drag.active) return false
    const s = drag.selection
    if (s.source !== sel.source) return false
    if (s.source === 'waste') return true
    if (s.source === 'foundation' && sel.source === 'foundation') return s.pileIndex === sel.pileIndex
    if (s.source === 'tableau' && sel.source === 'tableau') {
      return s.colIndex === sel.colIndex && sel.cardIndex >= s.cardIndex
    }
    return false
  }

  const isSelectedCard = (sel: Selection): boolean => {
    if (!selected || selected.source !== sel.source) return false
    if (selected.source === 'waste') return true
    if (selected.source === 'foundation' && sel.source === 'foundation') return selected.pileIndex === sel.pileIndex
    if (selected.source === 'tableau' && sel.source === 'tableau') {
      return selected.colIndex === sel.colIndex && sel.cardIndex >= selected.cardIndex
    }
    return false
  }

  const isHintSource = (sel: Selection | { source: 'stock' }): boolean => {
    if (!hint) return false
    const f = hint.from
    if (f.source !== sel.source) return false
    if (f.source === 'stock' || f.source === 'waste') return true
    if (f.source === 'foundation' && sel.source === 'foundation') return f.pileIndex === sel.pileIndex
    if (f.source === 'tableau' && sel.source === 'tableau') {
      return f.colIndex === sel.colIndex && sel.cardIndex >= f.cardIndex
    }
    return false
  }

  const visibleWaste = useMemo(() => {
    if (game.waste.length === 0) return []
    const count = drawMode === 3 ? Math.min(3, game.waste.length) : 1
    return game.waste.slice(game.waste.length - count)
  }, [game.waste, drawMode])

  return (
    <div className="vs-page" data-testid="izzi-solitaire">
      <div className="vs-hud">
        <div className="vs-title-block">
          <div className="kicker">Izzi&apos;s Profile Arcade · Klondike</div>
          <h2>STACK SOLITAIRE</h2>
        </div>

        <div className="vs-stat-chips" aria-label="Stack Solitaire stats">
          <div className="vs-chip">
            <span>SCORE</span>
            <b data-testid="vs-score">{game.score}</b>
          </div>
          <div className="vs-chip">
            <span>MOVES</span>
            <b data-testid="vs-moves">{game.moves}</b>
          </div>
          <div className="vs-chip">
            <span>TIME</span>
            <b data-testid="vs-time">{formatTime(elapsedSec)}</b>
          </div>
          <div className="vs-chip vs-chip-accent">
            <span>WINS</span>
            <b>{stats.wins}</b>
          </div>
          {stats.bestTimeSec !== null && (
            <div className="vs-chip">
              <span>BEST</span>
              <b>{formatTime(stats.bestTimeSec)}</b>
            </div>
          )}
        </div>
      </div>

      <ArcadeCashBar game="solitaire" />

      <div className="vs-controls">
        <div className="vs-draw-toggle" role="group" aria-label="Draw mode">
          <button
            type="button"
            className={`vs-btn ${drawMode === 1 ? 'vs-btn-active' : ''}`}
            onClick={() => handleToggleDraw(1)}
          >
            Draw 1
          </button>
          <button
            type="button"
            className={`vs-btn ${drawMode === 3 ? 'vs-btn-active' : ''}`}
            onClick={() => handleToggleDraw(3)}
          >
            Draw 3
          </button>
        </div>

        <div className="vs-action-btns">
          <button
            type="button"
            className="vs-btn"
            onClick={handleUndo}
            disabled={history.length === 0 || autoCompleting}
            data-testid="vs-undo"
          >
            Undo
          </button>
          <button
            type="button"
            className="vs-btn"
            onClick={handleHint}
            disabled={won || autoCompleting}
            data-testid="vs-hint"
          >
            Hint
          </button>
          {canAutoComplete && (
            <button
              type="button"
              className="vs-btn vs-btn-cyan"
              onClick={() => setAutoCompleting(true)}
              data-testid="vs-autocomplete"
            >
              Auto-Complete
            </button>
          )}
          <button
            type="button"
            className="vs-btn vs-btn-red"
            onClick={() => handleNewDeal()}
            data-testid="vs-new-deal"
          >
            New Deal
          </button>
        </div>
      </div>

      <div className="vs-table">
        <span className="vs-corner-mark vs-cm-tl" aria-hidden="true" />
        <span className="vs-corner-mark vs-cm-tr" aria-hidden="true" />
        <span className="vs-corner-mark vs-cm-bl" aria-hidden="true" />
        <span className="vs-corner-mark vs-cm-br" aria-hidden="true" />

        <div className="vs-tac-strip">
          <span>RED: INITIATOR · DUELIST</span>
          <i aria-hidden="true" />
          <span>BLACK: CONTROLLER · SENTINEL</span>
          <i aria-hidden="true" />
          <span>K REYNA · Q KILLJOY · J FADE</span>
        </div>

        {/* Top row: Stock, Waste, Spacer, 4 Foundations */}
        <div className="vs-top-row">
          {/* Stock */}
          <div className="vs-slot-wrap">
            <button
              type="button"
              className={`vs-slot vs-stock-slot ${isHintSource({ source: 'stock' }) ? 'vs-hint-glow' : ''}`}
              onClick={handleStockClick}
              aria-label={game.stock.length > 0 ? `Draw from stock (${game.stock.length} left)` : 'Recycle waste to stock'}
              data-testid="vs-stock"
            >
              {game.stock.length > 0 ? (
                <>
                  <CardBack />
                  <span className="vs-stock-count">{game.stock.length}</span>
                </>
              ) : (
                <span className="vs-recycle-icon" aria-hidden="true">↻</span>
              )}
            </button>
          </div>

          {/* Waste */}
          <div className="vs-slot-wrap vs-waste-wrap" data-testid="vs-waste">
            <div className="vs-slot vs-slot-empty">
              {visibleWaste.map((card, i) => {
                const isTop = i === visibleWaste.length - 1
                const sel: Selection = { source: 'waste' }
                const hiddenByDrag = isTop && isDraggingCard(sel)
                return (
                  <div
                    key={card.id}
                    className={`vs-card vs-waste-card ${isTop ? 'vs-playable' : ''} ${isTop && isSelectedCard(sel) ? 'vs-selected' : ''} ${isTop && isHintSource(sel) ? 'vs-hint-glow' : ''} ${hiddenByDrag ? 'vs-drag-ghost' : ''}`}
                    style={{ ['--fan' as string]: i }}
                    onPointerDown={isTop ? (e) => startPointerDrag(e, sel) : undefined}
                    onClick={
                      isTop
                        ? () => {
                            if (suppressClickRef.current) return
                            handleCardTap(sel, 'waste-' + card.id)
                          }
                        : undefined
                    }
                    data-testid={isTop ? 'vs-waste-top' : undefined}
                  >
                    <CardFace card={card} />
                  </div>
                )
              })}
            </div>
          </div>

          <div className="vs-spacer" aria-hidden="true" />

          {/* 4 Foundations (one per Valorant role suit) */}
          {SUITS.map((suit, fIdx) => {
            const pile = game.foundations[fIdx]
            const top = pile.length > 0 ? pile[pile.length - 1] : null
            const sel: Selection = { source: 'foundation', pileIndex: fIdx }
            const isTargetHint = hint?.to?.target === 'foundation' && hint.to.index === fIdx
            const isHovered = dropHover === `foundation-${fIdx}`
            const hiddenByDrag = top ? isDraggingCard(sel) : false
            const underTop = hiddenByDrag && pile.length > 1 ? pile[pile.length - 2] : null

            return (
              <div
                key={suit}
                ref={(el) => { foundationRefs.current[fIdx] = el }}
                className={`vs-slot-wrap vs-foundation-wrap ${isTargetHint ? 'vs-hint-glow' : ''} ${isHovered ? 'vs-drop-hover' : ''}`}
                onClick={() => {
                  if (suppressClickRef.current) return
                  if (!top) handleEmptyFoundationClick(fIdx)
                }}
                data-testid={`vs-foundation-${suit}`}
              >
                <div className="vs-slot vs-foundation-slot">
                  <div className="vs-foundation-watermark">
                    <RoleSuitIcon suit={suit} className="vs-watermark-icon" />
                    <span>{SUIT_META[suit].short}</span>
                  </div>

                  {underTop && (
                    <div className="vs-card vs-card-abs">
                      <CardFace card={underTop} />
                    </div>
                  )}

                  {top && (
                    <div
                      className={`vs-card vs-card-abs vs-playable ${isSelectedCard(sel) ? 'vs-selected' : ''} ${isHintSource(sel) ? 'vs-hint-glow' : ''} ${hiddenByDrag ? 'vs-drag-ghost' : ''}`}
                      onPointerDown={(e) => startPointerDrag(e, sel)}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (suppressClickRef.current) return
                        handleCardTap(sel, `f-${fIdx}-${top.id}`)
                      }}
                    >
                      <CardFace card={top} />
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Tableau: 7 columns */}
        <div className="vs-tableau" data-testid="vs-tableau">
          {game.tableau.map((col, colIdx) => {
            const isTargetHint = hint?.to?.target === 'tableau' && hint.to.index === colIdx
            const isHovered = dropHover === `tableau-${colIdx}`

            // Compute cumulative vertical offsets cleanly for face-down vs face-up cards
            let downCount = 0
            let upCount = 0
            const offsets = col.map((card, i) => {
              const offset = { down: downCount, up: upCount }
              if (i < col.length - 1) {
                if (card.faceUp) upCount += 1
                else downCount += 1
              }
              return offset
            })

            return (
              <div
                key={colIdx}
                ref={(el) => { tableauRefs.current[colIdx] = el }}
                className={`vs-col ${isTargetHint ? 'vs-hint-glow' : ''} ${isHovered ? 'vs-drop-hover' : ''}`}
                style={{
                  ['--down-steps' as string]: downCount,
                  ['--up-steps' as string]: upCount,
                }}
                onClick={() => {
                  if (suppressClickRef.current) return
                  if (col.length === 0) handleEmptyTableauClick(colIdx)
                }}
                data-testid={`vs-col-${colIdx}`}
              >
                <div className="vs-slot vs-col-base" aria-hidden="true">
                  <span className="vs-king-mark">K</span>
                </div>

                {col.map((card, cardIdx) => {
                  const sel: Selection = { source: 'tableau', colIndex: colIdx, cardIndex: cardIdx }
                  const hiddenByDrag = card.faceUp && isDraggingCard(sel)
                  const selectedHere = card.faceUp && isSelectedCard(sel)
                  const hintedHere = card.faceUp && isHintSource(sel)

                  return (
                    <div
                      key={card.id}
                      className={`vs-card vs-tableau-card ${card.faceUp ? 'vs-playable' : 'vs-facedown'} ${selectedHere ? 'vs-selected' : ''} ${hintedHere ? 'vs-hint-glow' : ''} ${hiddenByDrag ? 'vs-drag-ghost' : ''}`}
                      style={{
                        ['--d' as string]: offsets[cardIdx].down,
                        ['--u' as string]: offsets[cardIdx].up,
                        zIndex: cardIdx + 2,
                      }}
                      onPointerDown={card.faceUp ? (e) => startPointerDrag(e, sel) : undefined}
                      onClick={
                        card.faceUp
                          ? (e) => {
                              e.stopPropagation()
                              if (suppressClickRef.current) return
                              handleCardTap(sel, `t-${colIdx}-${card.id}`)
                            }
                          : undefined
                      }
                      data-testid={`vs-card-${card.id}`}
                    >
                      {card.faceUp ? <CardFace card={card} /> : <CardBack />}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>

        {/* Win overlay */}
        {won && (
          <div className="vs-win-overlay" role="dialog" aria-label="Stack Solitaire Victory" data-testid="vs-win">
            <div className="vs-win-card">
              <div className="vs-win-kicker">ROUND WON · FLAWLESS</div>
              <h3>CLUTCH // ACE</h3>
              <p className="muted">All 4 Valorant role foundations cleared.</p>
              <div className="vs-win-stats">
                <div><span>SCORE</span><b>{game.score}</b></div>
                <div><span>TIME</span><b>{formatTime(elapsedSec)}</b></div>
                <div><span>MOVES</span><b>{game.moves}</b></div>
              </div>
              <ArcadeRoundScores game="solitaire" getToken={async () => (runTokenRef.current ? await runTokenRef.current : null) || startArcadeRun('solitaire')} round={{ id: 'solitaire-' + dealId, score: game.score, won: true, practice: false, timeSec: elapsedSec, moves: game.moves }} />
              <button type="button" className="vs-btn vs-btn-red vs-btn-lg" onClick={() => handleNewDeal()}>
                Deal Again
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floating drag stack */}
      {drag && drag.active && (
        <div
          className="vs-drag-layer"
          style={{
            left: drag.x,
            top: drag.y,
            width: drag.width,
          }}
        >
          {drag.cards.map((card, i) => (
            <div
              key={card.id}
              className="vs-card vs-drag-card"
              style={{
                top: `calc(${i} * var(--up-gap))`,
                height: drag.height,
                zIndex: i + 1,
              }}
            >
              <CardFace card={card} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
