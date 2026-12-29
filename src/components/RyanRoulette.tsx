import { ArcadeRoundScores } from './ArcadeScores'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { fetchSession, loadBank, type BankSession } from '../stackmarketBank'
import { SessionActions } from './RememberBrowser'
import { stack } from '../data'

// Ryan's Roulette — European single-zero wheel on Ryan's profile.
// Real mode is server-authoritative: POST roulette_spin draws the pocket with crypto.randomInt
// and computes every payout; this component only animates the wheel to the server's pocket.
// Practice mode is free client-side play with fake chips (never touches the bank).

export const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36])
const STEP = 360 / 37
const CHIPS = [10, 25, 50, 100, 250]
// Ryan's top 5 most-played agents, same source and order as his profile's Agent pool
// (member.agents sorted by games desc, then avg StackScore desc). #5 -> 10 chip ... #1 -> 250 chip, left to right (Cypher on the 250 high-roller chip).
const RYAN_TOP_AGENTS: string[] = (() => {
  const ryan = stack.roster.find((m) => m.name === 'Ryan')
  if (!ryan) return []
  return [...ryan.agents].sort((a, b) => b.n - a.n || b.avg_stackscore - a.avg_stackscore).slice(0, 5).map((a) => a.agent)
})()
const chipAgent = (c: number) => RYAN_TOP_AGENTS[RYAN_TOP_AGENTS.length - 1 - CHIPS.indexOf(c)] ?? null
const chipRank = (c: number) => RYAN_TOP_AGENTS.length - CHIPS.indexOf(c)
const agentFile = (agent: string) => `/agents/${agent.replace('/', '')}_displayIcon.png`
const MAX_TOTAL = 5000
const PRACTICE_KEY = 'ryan_roulette_practice_v1'
const PRACTICE_START = 2000
const SPIN_MS = 5200

export type PocketColor = 'red' | 'black' | 'green'
export function pocketColor(n: number): PocketColor {
  if (n === 0) return 'green'
  return REDS.has(n) ? 'red' : 'black'
}

type OutsideType = 'red' | 'black' | 'even' | 'odd' | 'low' | 'high' | 'dozen1' | 'dozen2' | 'dozen3' | 'col1' | 'col2' | 'col3'
interface Spot { key: string; type: 'straight' | 'split' | OutsideType; value?: number; pair?: [number, number] }

interface SplitSpot { key: string; a: number; b: number; kind: 'zero' | 'h' | 'v'; col: number; row: number }

// Every split on the European felt. Grid: zero = column 1, numbers = columns 2..13, rows 1 (top: 3,6,..36) .. 3 (bottom: 1,4,..34).
const SPLITS: SplitSpot[] = (() => {
  const list: SplitSpot[] = []
  const colOf = (n: number) => Math.floor((n - 1) / 3) + 2
  const rowOf = (n: number) => 3 - ((n - 1) % 3)
  for (const z of [3, 2, 1]) list.push({ key: `s0-${z}`, a: 0, b: z, kind: 'zero', col: 2, row: rowOf(z) })
  for (let n = 1; n <= 33; n++) list.push({ key: `s${n}-${n + 3}`, a: n, b: n + 3, kind: 'h', col: colOf(n), row: rowOf(n) })
  for (let n = 1; n <= 35; n++) if (n % 3 !== 0) list.push({ key: `s${n}-${n + 1}`, a: n, b: n + 1, kind: 'v', col: colOf(n), row: rowOf(n) })
  return list
})()

const OUTSIDE: Record<OutsideType, { mult: number; wins: (n: number) => boolean }> = {
  red: { mult: 2, wins: (n) => REDS.has(n) },
  black: { mult: 2, wins: (n) => n !== 0 && !REDS.has(n) },
  even: { mult: 2, wins: (n) => n !== 0 && n % 2 === 0 },
  odd: { mult: 2, wins: (n) => n % 2 === 1 },
  low: { mult: 2, wins: (n) => n >= 1 && n <= 18 },
  high: { mult: 2, wins: (n) => n >= 19 && n <= 36 },
  dozen1: { mult: 3, wins: (n) => n >= 1 && n <= 12 },
  dozen2: { mult: 3, wins: (n) => n >= 13 && n <= 24 },
  dozen3: { mult: 3, wins: (n) => n >= 25 && n <= 36 },
  col1: { mult: 3, wins: (n) => n !== 0 && n % 3 === 1 },
  col2: { mult: 3, wins: (n) => n !== 0 && n % 3 === 2 },
  col3: { mult: 3, wins: (n) => n !== 0 && n % 3 === 0 },
}

function spotWins(spot: Spot, n: number) {
  if (spot.type === 'straight') return n === spot.value
  if (spot.type === 'split') return Boolean(spot.pair && (n === spot.pair[0] || n === spot.pair[1]))
  return OUTSIDE[spot.type].wins(n)
}
function spotMult(spot: Spot) {
  if (spot.type === 'straight') return 36
  if (spot.type === 'split') return 18
  return OUTSIDE[spot.type].mult
}
function parseSpot(key: string): Spot {
  if (key.startsWith('n')) return { key, type: 'straight', value: Number(key.slice(1)) }
  if (key.startsWith('s')) {
    const [a, b] = key.slice(1).split('-').map(Number)
    return { key, type: 'split', pair: [a, b] }
  }
  return { key, type: key as OutsideType }
}

interface Placed { key: string; amount: number }
interface SpinRecord { pocket: number; color: PocketColor; wager: number; payout: number; net: number; practice: boolean }
interface RecentRow { pocket: number; wager: number; payout: number; net: number }
export interface RouletteLeaderRow { playerId: string; spins: number; wagered: number; returned: number; net: number; biggestWin: number; lastSpinAt: string | null }
export interface BiggestPayoutRow { playerId: string; payout: number; wagered: number; net: number; pocket: number; color: PocketColor; at: string | null }

function readLeaderboards(src: unknown): { players: RouletteLeaderRow[]; hits: BiggestPayoutRow[] } | null {
  if (!src || typeof src !== 'object') return null
  const o = src as { rouletteLeaderboard?: unknown; biggestPayouts?: unknown }
  if (!Array.isArray(o.rouletteLeaderboard) && !Array.isArray(o.biggestPayouts)) return null
  const players = Array.isArray(o.rouletteLeaderboard) ? (o.rouletteLeaderboard as RouletteLeaderRow[]).filter((r) => r && typeof r.playerId === 'string') : []
  const hits = Array.isArray(o.biggestPayouts) ? (o.biggestPayouts as BiggestPayoutRow[]).filter((r) => r && typeof r.playerId === 'string' && typeof r.payout === 'number') : []
  return { players, hits }
}

function whenLabel(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'
}

function signed(n: number) {
  const v = Math.round(n)
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US')
}
function netClass(n: number) {
  return n > 0 ? 'rr-net-up' : n < 0 ? 'rr-net-down' : 'rr-net-flat'
}

interface Banner { kind: 'win' | 'push' | 'lose'; pocket: number; color: PocketColor; text: string; sub: string }

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')

function readPractice() {
  try {
    const raw = localStorage.getItem(PRACTICE_KEY)
    const n = raw == null ? NaN : Number(raw)
    if (Number.isFinite(n) && n >= 0) return Math.floor(n)
  } catch { /* ignore */ }
  return PRACTICE_START
}

function chipClass(amount: number) {
  if (amount >= 1000) return 'rr-chip-gold'
  if (amount >= 250) return 'rr-chip-purple'
  if (amount >= 100) return 'rr-chip-black'
  if (amount >= 50) return 'rr-chip-blue'
  if (amount >= 25) return 'rr-chip-green'
  return 'rr-chip-red'
}
function chipLabel(amount: number) {
  return amount >= 1000 ? `${(amount / 1000).toFixed(amount % 1000 ? 1 : 0)}k` : String(amount)
}
function displayName(id: string) {
  if (id === 'coach-sully') return 'Coach Sully'
  return id.charAt(0).toUpperCase() + id.slice(1)
}

function polar(r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180
  return [200 + r * Math.cos(a), 200 + r * Math.sin(a)]
}

function wedgePath(i: number) {
  const a0 = i * STEP - STEP / 2
  const a1 = i * STEP + STEP / 2
  const [x0o, y0o] = polar(184, a0)
  const [x1o, y1o] = polar(184, a1)
  const [x1i, y1i] = polar(128, a1)
  const [x0i, y0i] = polar(128, a0)
  return `M${x0o.toFixed(2)},${y0o.toFixed(2)} A184,184 0 0 1 ${x1o.toFixed(2)},${y1o.toFixed(2)} L${x1i.toFixed(2)},${y1i.toFixed(2)} A128,128 0 0 0 ${x0i.toFixed(2)},${y0i.toFixed(2)} Z`
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3.2)

function Wheel({ rotation, ballAngle, ballR, pocket, landed }: { rotation: number; ballAngle: number; ballR: number; pocket: number | null; landed: boolean }) {
  const [bx, by] = polar(ballR, ballAngle)
  return (
    <svg className="rr-wheel" viewBox="0 0 400 400" role="img" aria-label={landed && pocket != null ? `Roulette wheel, ball on ${pocket}` : 'European roulette wheel'}>
      <defs>
        <radialGradient id="rrWood" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#23262f" />
          <stop offset="70%" stopColor="#15171d" />
          <stop offset="100%" stopColor="#08090c" />
        </radialGradient>
        <radialGradient id="rrHub" cx="45%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#2c2028" />
          <stop offset="60%" stopColor="#16121a" />
          <stop offset="100%" stopColor="#08070a" />
        </radialGradient>
        <radialGradient id="rrCone" cx="42%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#f3d27a" />
          <stop offset="45%" stopColor="#b8862f" />
          <stop offset="100%" stopColor="#5e4314" />
        </radialGradient>
        <radialGradient id="rrBall" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#e6e6ea" />
          <stop offset="100%" stopColor="#8d8d96" />
        </radialGradient>
        <linearGradient id="rrRim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f1cf7a" />
          <stop offset="50%" stopColor="#9c7430" />
          <stop offset="100%" stopColor="#e7c36b" />
        </linearGradient>
      </defs>
      <circle cx="200" cy="200" r="198" fill="url(#rrRim)" />
      <circle cx="200" cy="200" r="195" fill="none" stroke="#ff4655" strokeWidth="1.6" opacity="0.85" />
      <circle cx="200" cy="200" r="192" fill="url(#rrWood)" />
      <circle cx="200" cy="200" r="187" fill="none" stroke="#0a0604" strokeWidth="2" />
      <circle cx="200" cy="200" r="176" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="14" />
      {Array.from({ length: 37 }, (_, i) => {
        const [ax, ay] = polar(189, i * STEP)
        const [bx2, by2] = polar(i % 4 === 0 ? 194 : 192.5, i * STEP)
        return <line key={`rim${i}`} x1={ax} y1={ay} x2={bx2} y2={by2} stroke={i % 4 === 0 ? '#ff4655' : 'rgba(20,14,6,0.55)'} strokeWidth={i % 4 === 0 ? 1.6 : 1} />
      })}
      <g transform={`rotate(${rotation} 200 200)`} data-rot={rotation.toFixed(2)}>
        {WHEEL_ORDER.map((n, i) => {
          const c = pocketColor(n)
          const fill = c === 'green' ? '#0f8a4b' : c === 'red' ? '#c8102e' : '#141418'
          const [tx, ty] = polar(160, i * STEP)
          const win = landed && pocket === n
          return (
            <g key={n}>
              <path d={wedgePath(i)} fill={fill} stroke={win ? '#ffd73c' : '#d9b866'} strokeWidth={win ? 3 : 0.8} className={win ? 'rr-pocket-win' : undefined} data-pocket={n} />
              <text x={tx} y={ty} fill="#fff" fontSize="13" fontWeight="700" textAnchor="middle" dominantBaseline="central" transform={`rotate(${i * STEP} ${tx} ${ty})`} style={{ fontFamily: 'var(--condensed)' }}>{n}</text>
            </g>
          )
        })}
        {WHEEL_ORDER.map((_, i) => {
          const [x0, y0] = polar(128, i * STEP - STEP / 2)
          const [x1, y1] = polar(150, i * STEP - STEP / 2)
          return <line key={`f${i}`} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#e7c36b" strokeWidth="1.4" />
        })}
        <circle cx="200" cy="200" r="128" fill="#0e0f14" stroke="#c9a24e" strokeWidth="2" />
        <circle cx="200" cy="200" r="124" fill="none" stroke="rgba(255,70,85,0.55)" strokeWidth="1.2" />
        <circle cx="200" cy="200" r="112" fill="url(#rrHub)" />
        <circle cx="200" cy="200" r="112" fill="none" stroke="rgba(201,162,78,0.45)" strokeWidth="1" />
        {/* original angular "spike crystal" shards ringing the hub */}
        {Array.from({ length: 8 }, (_, i) => (
          <g key={`shard${i}`} transform={`rotate(${i * 45 + 22.5} 200 200)`}>
            <path d="M200,112 L210,92 L200,66 L190,92 Z" fill={i % 2 ? '#ff4655' : '#e7c36b'} opacity="0.9" stroke="#07070a" strokeWidth="1" />
          </g>
        ))}
        <circle cx="200" cy="200" r="70" fill="none" stroke="rgba(255,70,85,0.35)" strokeWidth="1" strokeDasharray="6 5" />
        {[0, 90, 180, 270].map((a) => (
          <g key={`brk${a}`} transform={`rotate(${a} 200 200)`}>
            <path d="M176,118 L176,110 L184,110" fill="none" stroke="#ff4655" strokeWidth="2" />
          </g>
        ))}
        {[0, 45, 90, 135].map((a) => (
          <g key={a} transform={`rotate(${a} 200 200)`}>
            <rect x="197" y="96" width="6" height="208" rx="3" fill="url(#rrCone)" />
            <circle cx="200" cy="96" r="5" fill="#f3d27a" stroke="#5e4314" />
            <circle cx="200" cy="304" r="5" fill="#f3d27a" stroke="#5e4314" />
          </g>
        ))}
        <circle cx="200" cy="200" r="30" fill="url(#rrCone)" stroke="#5e4314" strokeWidth="2" />
        <circle cx="200" cy="200" r="9" fill="#f8e3a1" />
      </g>
      <path d="M192,4 L208,4 L200,16 Z" fill="#ff4655" stroke="#ffd73c" strokeWidth="1" />
      {/* Cypher ball: portrait clipped to a circle, kept upright, with a glowing rim */}
      <defs>
        <clipPath id="rrCypherClip" clipPathUnits="userSpaceOnUse">
          <circle cx={bx} cy={by} r="9.6" />
        </clipPath>
        <radialGradient id="rrCypherBack" cx="45%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#3a4152" />
          <stop offset="100%" stopColor="#12141b" />
        </radialGradient>
      </defs>
      <circle cx={bx} cy={by} r="13.5" fill="rgba(120, 230, 255, 0.16)" />
      <circle cx={bx} cy={by} r="11.4" fill="url(#rrCypherBack)" />
      <image href="/agents/Cypher_displayIcon.png" x={bx - 12.2} y={by - 11.4} width="24.4" height="24.4" clipPath="url(#rrCypherClip)" preserveAspectRatio="xMidYMin slice" data-ball="1" />
      <circle cx={bx} cy={by} r="10" fill="none" stroke="#ffffff" strokeWidth="1.6" />
      <circle cx={bx} cy={by} r="11.6" fill="none" stroke={landed ? '#ffd73c' : '#6fe6ff'} strokeWidth="1.4" opacity="0.95" className={landed ? 'rr-cypher-landed' : undefined} />
    </svg>
  )
}

function ChipBadge({ amount }: { amount: number }) {
  if (!amount) return null
  return <span className={`rr-chip-badge ${chipClass(amount)}`} aria-hidden="true">{chipLabel(amount)}</span>
}

export function RyanRoulette() {
  const [session, setSession] = useState<BankSession | null>(null)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [bankBalance, setBankBalance] = useState<number | null>(null)
  const [practiceBalance, setPracticeBalance] = useState(readPractice)
  const [practiceMode, setPracticeMode] = useState(true)
  const [chip, setChip] = useState(25)
  const [bets, setBets] = useState<Record<string, number>>({})
  const [placed, setPlaced] = useState<Placed[]>([])
  const [lastBets, setLastBets] = useState<Record<string, number> | null>(null)
  const [spinning, setSpinning] = useState(false)
  const [notice, setNotice] = useState('')
  const [banner, setBanner] = useState<Banner | null>(null)
  const [history, setHistory] = useState<SpinRecord[]>([])
  const [finishedSpin, setFinishedSpin] = useState<{ id: string; score: number; won: boolean; practice: boolean } | null>(null)
  const [landedPocket, setLandedPocket] = useState<number | null>(null)
  const [hoverSplit, setHoverSplit] = useState<[number, number] | null>(null)
  const [lbPlayers, setLbPlayers] = useState<RouletteLeaderRow[]>([])
  const [lbHits, setLbHits] = useState<BiggestPayoutRow[]>([])
  const [lbLoaded, setLbLoaded] = useState(false)
  const [lbTab, setLbTab] = useState<'hits' | 'players'>('hits')

  const wheelRef = useRef({ rot: 0, ball: 0, ballR: 176 })
  const [, force] = useState(0)
  const rafRef = useRef<number | null>(null)
  const aliveRef = useRef(true)

  const signedIn = Boolean(session)
  const real = signedIn && !practiceMode
  const balance = real ? bankBalance : practiceBalance
  const unit = real ? 'SC' : 'Practice SC'

  const total = useMemo(() => Object.values(bets).reduce((s, v) => s + v, 0), [bets])

  const applyLeaderboards = useCallback((src: unknown) => {
    const parsed = readLeaderboards(src)
    if (!parsed) return false
    setLbPlayers(parsed.players)
    setLbHits(parsed.hits)
    setLbLoaded(true)
    return true
  }, [])

  const refreshLeaderboards = useCallback(async () => {
    try {
      const res = await fetch('/api/stackmarket-bank', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      const data = await res.json().catch(() => null)
      if (aliveRef.current && res.ok) applyLeaderboards(data)
    } catch { /* offline: keep what we have */ }
  }, [applyLeaderboards])

  useEffect(() => {
    aliveRef.current = true
    void refreshLeaderboards()
    void fetchSession().then(async (saved) => {
      if (!aliveRef.current) return
      if (saved) {
        setSession(saved)
        setPracticeMode(false)
        const bank = await loadBank()
        if (!aliveRef.current) return
        const bal = bank.live ? bank.state.accounts[saved.playerId]?.balance : undefined
        if (typeof bal === 'number') setBankBalance(bal)
      }
      setSessionChecked(true)
    })
    return () => {
      aliveRef.current = false
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  useEffect(() => {
    try { localStorage.setItem(PRACTICE_KEY, String(practiceBalance)) } catch { /* ignore */ }
  }, [practiceBalance])

  const refresh = useCallback(() => force((v) => v + 1), [])

  const canBet = !spinning && (real ? bankBalance != null : practiceMode)

  const place = (key: string) => {
    if (!canBet) return
    if (balance != null && total + chip > balance) { setNotice(`Not enough ${unit} for a ${chip} chip.`); return }
    if (total + chip > MAX_TOTAL) { setNotice(`Max ${fmt(MAX_TOTAL)} ${unit} per spin.`); return }
    setNotice('')
    setBanner(null)
    setBets((b) => ({ ...b, [key]: (b[key] ?? 0) + chip }))
    setPlaced((p) => [...p, { key, amount: chip }])
  }

  const removeOne = (key: string) => {
    if (!canBet) return
    const idx = placed.map((p) => p.key).lastIndexOf(key)
    if (idx === -1) return
    const amount = placed[idx].amount
    setPlaced((p) => p.filter((_, i) => i !== idx))
    setBets((b) => {
      const next = { ...b }
      const left = (next[key] ?? 0) - amount
      if (left > 0) next[key] = left
      else delete next[key]
      return next
    })
  }

  const undo = () => {
    if (!canBet || placed.length === 0) return
    removeOne(placed[placed.length - 1].key)
  }
  const clear = () => {
    if (!canBet) return
    setBets({}); setPlaced([]); setNotice('')
  }
  const rebet = () => {
    if (!canBet || !lastBets) return
    const t = Object.values(lastBets).reduce((s, v) => s + v, 0)
    if (balance != null && t > balance) { setNotice(`Not enough ${unit} to rebet.`); return }
    setBets({ ...lastBets })
    setPlaced(Object.entries(lastBets).map(([key, amount]) => ({ key, amount })))
    setNotice('')
  }
  const double = () => {
    if (!canBet || total === 0) return
    if (balance != null && total * 2 > balance) { setNotice(`Not enough ${unit} to double.`); return }
    if (total * 2 > MAX_TOTAL) { setNotice(`Max ${fmt(MAX_TOTAL)} ${unit} per spin.`); return }
    setBets((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v * 2])))
    setPlaced((p) => [...p, ...p])
    setNotice('')
  }

  const animateTo = (pocket: number) => new Promise<void>((resolve) => {
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const dur = reduced ? 900 : SPIN_MS
    const idx = WHEEL_ORDER.indexOf(pocket)
    const w = wheelRef.current
    const startRot = w.rot
    const startBall = w.ball
    // Wheel turns clockwise; the final rotation centers the winning pocket at the top.
    const targetMod = (((-(idx * STEP)) % 360) + 360) % 360
    const curMod = ((startRot % 360) + 360) % 360
    const endRot = startRot + 360 * (reduced ? 1 : 5) + ((targetMod - curMod + 360) % 360)
    // Ball runs counter-clockwise and ends in the same top pocket.
    const ballMod = ((startBall % 360) + 360) % 360
    const endBall = startBall - 360 * (reduced ? 2 : 8) - ballMod
    const t0 = performance.now()
    const tick = (now: number) => {
      if (!aliveRef.current) { resolve(); return }
      const t = Math.min(1, (now - t0) / dur)
      const e = easeOut(t)
      w.rot = startRot + (endRot - startRot) * e
      const eb = easeOut(Math.min(1, t / 0.9))
      w.ball = startBall + (endBall - startBall) * eb
      const drop = t < 0.72 ? 0 : Math.min(1, (t - 0.72) / 0.22)
      const bounce = t > 0.94 && t < 1 ? Math.sin(((t - 0.94) / 0.06) * Math.PI) * 4 : 0
      w.ballR = 176 - (176 - 139) * drop + bounce
      refresh()
      if (t < 1) rafRef.current = requestAnimationFrame(tick)
      else {
        w.rot = ((endRot % 360) + 360) % 360
        w.ball = 0
        w.ballR = 139
        refresh()
        resolve()
      }
    }
    rafRef.current = requestAnimationFrame(tick)
  })

  const spin = async () => {
    if (spinning) return
    const entries = Object.entries(bets).filter(([, v]) => v > 0)
    if (entries.length === 0) { setNotice('Place a chip on the table first.'); return }
    if (balance != null && total > balance) { setNotice(`Not enough ${unit}.`); return }
    const snapshot = { ...bets }
    const wager = total
    const isPractice = !real
    setSpinning(true)
    setFinishedSpin(null)
    setBanner(null)
    setLandedPocket(null)
    setNotice('No more bets…')

    let pocket: number
    let payout: number
    let newBalance: number | null = null
    let serverRecent: RecentRow[] | null = null

    if (isPractice) {
      const buf = new Uint32Array(1)
      crypto.getRandomValues(buf)
      pocket = buf[0] % 37
      payout = entries.reduce((s, [k, v]) => { const spot = parseSpot(k); return s + (spotWins(spot, pocket) ? v * spotMult(spot) : 0) }, 0)
      setPracticeBalance((b) => b - wager)
    } else {
      const pid = session!.playerId
      try {
        const res = await fetch('/api/stackmarket-bank', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            action: 'roulette_spin',
            playerId: pid,
            bets: entries.map(([k, v]) => { const s = parseSpot(k); return s.type === 'straight' ? { type: 'straight', value: s.value, amount: v } : s.type === 'split' ? { type: 'split', value: s.pair, amount: v } : { type: s.type, amount: v } }),
          }),
        })
        const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
        if (res.status === 401) {
          setSession(null); setPracticeMode(true); setBankBalance(null)
          setNotice('Your bank session expired. Sign in on StackMarket to play for real SC.')
          setSpinning(false)
          return
        }
        if (!res.ok || !data || data.ok !== true || typeof data.pocket !== 'number' || typeof data.totalPayout !== 'number') {
          setNotice(typeof data?.error === 'string' ? (data.error as string) : 'Spin failed — your Stack Cash was not changed.')
          setSpinning(false)
          return
        }
        pocket = data.pocket
        payout = data.totalPayout
        newBalance = typeof data.balance === 'number' ? data.balance : null
        if (!applyLeaderboards(data) && data.state) applyLeaderboards(data.state)
        if (Array.isArray(data.recent)) serverRecent = data.recent as RecentRow[]
      } catch {
        setNotice('Bank unavailable — try again.')
        setSpinning(false)
        return
      }
    }

    await animateTo(pocket)
    if (!aliveRef.current) return
    const color = pocketColor(pocket)
    const net = payout - wager
    setLandedPocket(pocket)
    if (isPractice) setPracticeBalance((b) => b + payout)
    else if (newBalance != null) setBankBalance(newBalance)
    const label = `${pocket} ${color.toUpperCase()}`
    if (payout > wager) setBanner({ kind: 'win', pocket, color, text: `${label} · You win ${fmt(net)} ${unit}!`, sub: `Paid back ${fmt(payout)} ${unit} on ${fmt(wager)} wagered` })
    else if (payout === wager && payout > 0) setBanner({ kind: 'push', pocket, color, text: `${label} · Break even`, sub: `${fmt(payout)} ${unit} returned` })
    else if (payout > 0) setBanner({ kind: 'lose', pocket, color, text: `${label} · ${fmt(payout)} ${unit} back`, sub: `Net −${fmt(-net)} ${unit}` })
    else setBanner({ kind: 'lose', pocket, color, text: `${label} · No win`, sub: `−${fmt(wager)} ${unit}` })
    setNotice('')
    if (!isPractice && serverRecent) {
      setHistory(serverRecent.map((r) => ({ pocket: r.pocket, color: pocketColor(r.pocket), wager: r.wager, payout: r.payout, net: r.net, practice: false })))
    } else {
      setHistory((h) => [{ pocket, color, wager, payout, net, practice: isPractice }, ...h].slice(0, 12))
    }
    setFinishedSpin({ id: crypto.randomUUID(), score: payout, won: payout > wager, practice: isPractice })
    setLastBets(snapshot)
    setBets({})
    setPlaced([])
    setSpinning(false)
  }

  const resetPractice = () => { if (!spinning) { setPracticeBalance(PRACTICE_START); setNotice('') } }
  const switchMode = (practice: boolean) => {
    if (spinning) return
    setPracticeMode(practice); setBets({}); setPlaced([]); setBanner(null); setHistory([]); setNotice(''); setLandedPocket(null)
  }

  const spotProps = (key: string) => ({
    type: 'button' as const,
    onClick: () => place(key),
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); removeOne(key) },
    disabled: !canBet,
    'data-spot': key,
  })
  const spotClass = (key: string) => {
    const winSpot = landedPocket != null && spotWins(parseSpot(key), landedPocket)
    const winner = landedPocket != null && key === `n${landedPocket}`
    return `rr-spot${winSpot ? ' rr-hit' : ''}${winner ? ' rr-winner' : ''}`
  }

  const columns = Array.from({ length: 12 }, (_, c) => c)
  const rows = [3, 2, 1]

  return (
    <section className="section rr-section" data-testid="ryan-roulette">
      <div className="section-head rr-head">
        <div>
          <div className="kicker">Ryan's table · European roulette · single zero</div>
          <h2>Stack Cash Roulette</h2>
        </div>
        <div className={`rr-mode ${real ? 'live' : 'practice'}`} data-testid="rr-mode">{real ? 'REAL STACK CASH' : 'PRACTICE'}</div>
      </div>

      <div className="rr-table rr-valorant">
        <span className="rr-corner rr-corner-tl" aria-hidden="true" />
        <span className="rr-corner rr-corner-tr" aria-hidden="true" />
        <span className="rr-corner rr-corner-bl" aria-hidden="true" />
        <span className="rr-corner rr-corner-br" aria-hidden="true" />
        <div className="rr-tac-strip" aria-hidden="true"><span>RADIANITE TABLE</span><i /><span>SPIKE ZERO · 0–36</span></div>
        <div className="rr-topbar">
          {real ? (
            <div className="rr-balance" data-testid="rr-balance">
              <span>Your Stack Cash</span>
              <b>{bankBalance == null ? '—' : fmt(bankBalance)} SC</b>
              {session && <small>Signed in as {displayName(session.playerId)}</small>}
            </div>
          ) : (
            <div className="rr-balance practice" data-testid="rr-balance">
              <span>Practice SC — not real bank</span>
              <b>{fmt(practiceBalance)}</b>
              <button type="button" className="rr-link" onClick={resetPractice} disabled={spinning}>Reset to {fmt(PRACTICE_START)}</button>
            </div>
          )}
          {signedIn && (
            <button type="button" className="chip" onClick={() => switchMode(!practiceMode)} disabled={spinning} data-testid="rr-mode-toggle">
              {practiceMode ? 'Play real SC' : 'Practice mode'}
            </button>
          )}
          {signedIn && <SessionActions disabled={spinning} onSignedOut={() => { setSession(null); setPracticeMode(true); setBankBalance(null) }} />}
        </div>

        {sessionChecked && !signedIn && (
          <div className="rr-signin" data-testid="rr-signin">
            <span>Sign in on StackMarket to bet real Stack Cash</span>
            <a className="solid rr-signin-link" href="/#/market">Open StackMarket</a>
            <label className="rr-practice-toggle">
              <input type="checkbox" checked={practiceMode} onChange={(e) => switchMode(!e.target.checked)} disabled={spinning} data-testid="rr-practice-toggle" />
              Practice Mode (free chips)
            </label>
          </div>
        )}
        {signedIn && practiceMode && <div className="rr-signin">Practice mode — Practice SC, not real bank.</div>}

        <div className="rr-stage">
          <div className="rr-wheel-wrap">
            <Wheel rotation={wheelRef.current.rot} ballAngle={wheelRef.current.ball} ballR={wheelRef.current.ballR} pocket={landedPocket} landed={landedPocket != null} />
            <div className={`rr-result ${banner ? banner.kind : ''} ${landedPocket != null ? `c-${pocketColor(landedPocket)}` : ''}`} data-testid="rr-result" aria-live="polite">
              {landedPocket != null ? landedPocket : spinning ? '…' : '–'}
            </div>
          </div>

          <div className="rr-felt-wrap">
            <div className="rr-felt">
              <div className="rr-grid">
                <button {...spotProps('n0')} className={`${spotClass('n0')} rr-zero rr-green${hoverSplit && hoverSplit[0] === 0 ? ' rr-split-lit' : ''}`} aria-label={`Bet on 0${bets.n0 ? `, ${bets.n0} placed` : ''}`}>
                  0<ChipBadge amount={bets.n0 ?? 0} />
                </button>
                {rows.map((r) => columns.map((c) => {
                  const n = c * 3 + r
                  const key = `n${n}`
                  return (
                    <button key={n} {...spotProps(key)} className={`${spotClass(key)} ${pocketColor(n) === 'red' ? 'rr-red' : 'rr-black'}${hoverSplit && (hoverSplit[0] === n || hoverSplit[1] === n) ? ' rr-split-lit' : ''}`} style={{ gridColumn: c + 2, gridRow: 4 - r }} aria-label={`Bet on ${n}${bets[key] ? `, ${bets[key]} placed` : ''}`}>
                      {n}<ChipBadge amount={bets[key] ?? 0} />
                    </button>
                  )
                }))}
                {[3, 2, 1].map((c) => {
                  const key = `col${c}`
                  return (
                    <button key={key} {...spotProps(key)} className={`${spotClass(key)} rr-outside rr-col`} style={{ gridColumn: 14, gridRow: 4 - c }} aria-label={`Bet on column ${c}, pays 2 to 1${bets[key] ? `, ${bets[key]} placed` : ''}`}>
                      2:1<ChipBadge amount={bets[key] ?? 0} />
                    </button>
                  )
                })}
                {[['dozen1', '1st 12'], ['dozen2', '2nd 12'], ['dozen3', '3rd 12']].map(([key, label], i) => (
                  <button key={key} {...spotProps(key)} className={`${spotClass(key)} rr-outside`} style={{ gridColumn: `${2 + i * 4} / span 4`, gridRow: 4 }} aria-label={`Bet on ${label}${bets[key] ? `, ${bets[key]} placed` : ''}`}>
                    {label}<ChipBadge amount={bets[key] ?? 0} />
                  </button>
                ))}
                {([['low', '1–18'], ['even', 'EVEN'], ['red', '◆'], ['black', '◆'], ['odd', 'ODD'], ['high', '19–36']] as [string, string][]).map(([key, label], i) => (
                  <button key={key} {...spotProps(key)} className={`${spotClass(key)} rr-outside ${key === 'red' ? 'rr-red rr-diamond' : ''} ${key === 'black' ? 'rr-black rr-diamond' : ''}`} style={{ gridColumn: `${2 + i * 2} / span 2`, gridRow: 5 }} aria-label={`Bet on ${key}${bets[key] ? `, ${bets[key]} placed` : ''}`}>
                    {label}<ChipBadge amount={bets[key] ?? 0} />
                  </button>
                ))}
                <div className="rr-splits">
                  {SPLITS.map((sp) => {
                    const winSplit = landedPocket != null && (landedPocket === sp.a || landedPocket === sp.b)
                    return (
                      <button
                        key={sp.key}
                        {...spotProps(sp.key)}
                        className={`rr-split rr-split-${sp.kind}${(bets[sp.key] ?? 0) > 0 ? ' has-chip' : ''}${winSplit ? ' rr-split-win' : ''}`}
                        style={{ gridColumn: sp.col, gridRow: sp.row }}
                        aria-label={`Split bet on ${sp.a} and ${sp.b}, pays 17 to 1${bets[sp.key] ? `, ${bets[sp.key]} placed` : ''}`}
                        data-testid={`rr-split-${sp.a}-${sp.b}`}
                        onMouseEnter={() => setHoverSplit([sp.a, sp.b])}
                        onMouseLeave={() => setHoverSplit(null)}
                        onFocus={() => setHoverSplit([sp.a, sp.b])}
                        onBlur={() => setHoverSplit(null)}
                      >
                        <ChipBadge amount={bets[sp.key] ?? 0} />
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
            <p className="rr-hint">Tap a spot to add the selected chip · tap a line between two numbers for a split (17:1) · right-click a spot (or Undo) to take a chip back</p>
          </div>
        </div>

        <div className="rr-controls">
          <div className="rr-chips" role="group" aria-label="Chip value">
            {CHIPS.map((c) => (
              <button key={c} type="button" className={`rr-chip-pick ${chipClass(c)} ${chip === c ? 'on' : ''}${chipAgent(c) ? ' rr-chip-agent' : ''}`} onClick={() => setChip(c)} disabled={spinning} aria-pressed={chip === c} aria-label={chipAgent(c) ? `${c} chip · Ryan's #${chipRank(c)} agent ${chipAgent(c)}` : `${c} chip`} data-chip={c} data-agent={chipAgent(c) ?? undefined}>
                {chipAgent(c) ? (
                  <>
                    <img className="rr-chip-face" src={agentFile(chipAgent(c)!)} alt="" draggable={false} />
                    <span className="rr-chip-denom">{c}</span>
                  </>
                ) : c}
              </button>
            ))}
          </div>
          <div className="rr-stats">
            <div><span>Total bet</span><b data-testid="rr-total">{fmt(total)} {unit}</b></div>
            <div><span>Max / spin</span><b>{fmt(MAX_TOTAL)} SC</b></div>
          </div>
          <div className="rr-actions">
            <button type="button" className="ghost" onClick={undo} disabled={!canBet || placed.length === 0} data-testid="rr-undo">Undo</button>
            <button type="button" className="ghost" onClick={clear} disabled={!canBet || total === 0} data-testid="rr-clear">Clear</button>
            <button type="button" className="ghost" onClick={rebet} disabled={!canBet || !lastBets} data-testid="rr-rebet">Rebet</button>
            <button type="button" className="ghost" onClick={double} disabled={!canBet || total === 0} data-testid="rr-double">2×</button>
            <button type="button" className="solid rr-spin" onClick={() => void spin()} disabled={spinning || total === 0 || (!real && !practiceMode)} data-testid="rr-spin">{spinning ? 'Spinning…' : 'Spin'}</button>
          </div>
        </div>

        {notice && <div className="rr-notice" role="status" data-testid="rr-notice">{notice}</div>}
        {banner && !spinning && (
          <div className={`rr-banner ${banner.kind}`} role="status" data-testid="rr-banner">
            <span className={`rr-banner-num c-${banner.color}`}>{banner.pocket}</span>
            <div><b>{banner.text}</b><small>{banner.sub}{!real ? ' · Practice SC — not real bank' : ''}</small></div>
          </div>
        )}

        <div className="rr-history">
          <span className="kicker">Recent spins</span>
          <div className="rr-pills" data-testid="rr-history">
            {history.length === 0 && <span className="muted rr-empty">No spins yet</span>}
            {history.map((h, i) => (
              <span key={i} className={`rr-pill c-${h.color}`} title={`${h.pocket} · bet ${fmt(h.wager)} · ${h.net >= 0 ? '+' : ''}${fmt(h.net)}`}>{h.pocket}</span>
            ))}
          </div>
        </div>
        <ArcadeRoundScores game="roulette" round={spinning ? null : finishedSpin} />

        <div className="rr-lb" data-testid="rr-leaderboard">
          <div className="rr-lb-head">
            <div>
              <div className="kicker">Real Stack Cash only · practice spins never count</div>
              <h3>Stack Cash Roulette Leaderboard</h3>
            </div>
            <div className="rr-lb-tabs" role="tablist" aria-label="Leaderboard view">
              <button type="button" role="tab" aria-selected={lbTab === 'hits'} className={`chip ${lbTab === 'hits' ? 'active' : ''}`} onClick={() => setLbTab('hits')} data-testid="rr-lb-tab-hits">Biggest Payouts</button>
              <button type="button" role="tab" aria-selected={lbTab === 'players'} className={`chip ${lbTab === 'players' ? 'active' : ''}`} onClick={() => setLbTab('players')} data-testid="rr-lb-tab-players">Player Highs / Net</button>
            </div>
          </div>
          {lbTab === 'hits' ? (
            lbHits.length === 0 ? (
              <p className="rr-lb-empty" data-testid="rr-lb-empty">{lbLoaded ? 'No real Stack Cash spins on the board yet — sign in on StackMarket and spin to claim #1.' : 'Loading leaderboard…'}</p>
            ) : (
              <div className="rr-lb-scroll">
                <table className="rr-lb-table" data-testid="rr-lb-hits">
                  <thead><tr><th>#</th><th>Player</th><th>Payout</th><th>Pocket</th><th>Wagered</th><th>Net</th><th className="rr-lb-when">When</th></tr></thead>
                  <tbody>
                    {lbHits.map((h, i) => (
                      <tr key={`${h.playerId}-${h.at ?? i}-${i}`} className={i === 0 ? 'rr-lb-top' : ''}>
                        <td>{i === 0 ? '👑 1' : i + 1}</td>
                        <td className="rr-lb-player">{displayName(h.playerId)}</td>
                        <td className="rr-lb-payout">{fmt(h.payout)} SC</td>
                        <td><span className={`rr-pill c-${h.color ?? pocketColor(h.pocket)}`}>{h.pocket}</span></td>
                        <td>{fmt(h.wagered)}</td>
                        <td className={netClass(h.net)}>{signed(h.net)}</td>
                        <td className="rr-lb-when muted">{whenLabel(h.at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : lbPlayers.length === 0 ? (
            <p className="rr-lb-empty" data-testid="rr-lb-empty">{lbLoaded ? 'No real Stack Cash spins on the board yet — sign in on StackMarket and spin to claim #1.' : 'Loading leaderboard…'}</p>
          ) : (
            <div className="rr-lb-scroll">
              <table className="rr-lb-table" data-testid="rr-lb-players">
                <thead><tr><th>#</th><th>Player</th><th>Best Hit</th><th>Net SC</th><th>Spins</th><th>Wagered</th></tr></thead>
                <tbody>
                  {lbPlayers.map((r, i) => (
                    <tr key={r.playerId} className={i === 0 ? 'rr-lb-top' : ''}>
                      <td>{i === 0 ? '👑 1' : i + 1}</td>
                      <td className="rr-lb-player">{displayName(r.playerId)}</td>
                      <td className="rr-lb-payout">{fmt(r.biggestWin)} SC</td>
                      <td className={netClass(r.net)}>{signed(r.net)}</td>
                      <td>{fmt(r.spins)}</td>
                      <td>{fmt(r.wagered)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="rr-fine muted">Straight 35:1 · Split 17:1 · dozens &amp; columns 2:1 · red/black, even/odd, 1–18/19–36 1:1 · 0 loses all outside bets. Real SC spins are drawn and paid by the StackMarket bank server.</p>
      </div>
    </section>
  )
}
