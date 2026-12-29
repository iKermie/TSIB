import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './Connect4Wheel.css'

export type WheelState = { next: string | null; left: number; total: number; spins: number; today?: number; dailyLimit?: number; resetsAt?: number; previewTest?: boolean }
export const SPIN_LIMIT_TEXT = 'Daily spin limit reached, spins reset at midnight ET.'
export type WheelSpin = { id: string; peg: number; wedge: number; kind: 'cash' | 'jackpot'; payout: number }
type SpinResponse = { ok?: boolean; spin?: WheelSpin; last?: WheelSpin; replay?: boolean; balance?: number; wheel?: WheelState; entries?: unknown[]; error?: string }

type Wedge = { v: number; w: number; c: string; ink: string }
// Mirrors api_src/connect4-wheel.js (clockwise). w is the server weight out of 10,000 and only sizes the drawing.
const WEDGES: Wedge[] = [
  { v: 1000, w: 2500, c: '#e23b3b', ink: '#fff' },
  { v: 1000000, w: 1, c: '#ffc928', ink: '#2a1a00' },
  { v: 2000, w: 1800, c: '#f7f1df', ink: '#1c1a17' },
  { v: 6000, w: 700, c: '#2f7ff0', ink: '#fff' },
  { v: 8000, w: 400, c: '#9b4df0', ink: '#fff' },
  { v: 3000, w: 1400, c: '#2bb55e', ink: '#fff' },
  { v: 7000, w: 600, c: '#ff8a1f', ink: '#1c1a17' },
  { v: 4000, w: 1100, c: '#16b5c9', ink: '#06222a' },
  { v: 9000, w: 300, c: '#ef4f9a', ink: '#fff' },
  { v: 5000, w: 900, c: '#1f2a44', ink: '#fff' },
  { v: 10000, w: 299, c: '#b5e61d', ink: '#1c1a17' },
]
const JACKPOT = 1000000
const SLIVER = 2.4
// Wedge widths follow the odds, softened a little so the small values stay readable.
const SHAPE = WEDGES.map((w) => (w.v === JACKPOT ? 0 : Math.pow(w.w, 0.8)))
const SHAPE_SUM = SHAPE.reduce((a, b) => a + b, 0)
const ARCS = (() => {
  let at = 0
  return SHAPE.map((s) => {
    const size = s ? (s / SHAPE_SUM) * (360 - SLIVER) : SLIVER
    const arc = { a0: at, a1: at + size, mid: at + size / 2, size }
    at += size
    return arc
  })
})()
const R = 190

const pt = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180
  return [r * Math.cos(a), r * Math.sin(a)]
}
const slice = (a0: number, a1: number, r = R) => {
  const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r)
  return 'M0 0 L' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + (a1 - a0 > 180 ? 1 : 0) + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2) + ' Z'
}
const money = (n: number) => n.toLocaleString('en-US')
const mod = (d: number) => ((d % 360) + 360) % 360
const wedgeAt = (rot: number) => {
  const u = mod(-rot)
  const i = ARCS.findIndex((a) => u >= a.a0 && u < a.a1)
  return i < 0 ? 0 : i
}

function WheelFace() {
  const j = WEDGES.findIndex((w) => w.v === JACKPOT)
  const ja = ARCS[j]
  const [jx, jy] = pt(ja.mid, R)
  return (
    <g>
      {WEDGES.map((w, i) => {
        if (i === j) return null
        const a = ARCS[i]
        return (
          <g key={w.v} data-wedge={w.v}>
            <path d={slice(a.a0, a.a1)} fill={w.c} stroke="rgba(0,0,0,.35)" strokeWidth={1.5} />
            <g transform={'rotate(' + a.mid + ')'}>
              <text className="cw-label" x={0} y={-128} transform="rotate(-90 0 -128)" fill={w.ink} fontSize={a.size > 30 ? 30 : a.size > 20 ? 24 : 20} textAnchor="middle" dominantBaseline="central">
                {money(w.v)}
              </text>
            </g>
          </g>
        )
      })}
      <g data-wedge={JACKPOT} className="cw-jackpot-wedge">
        <path d={slice(ja.a0 - 1.2, ja.a1 + 1.2)} fill="#2a1a00" opacity={0.55} />
        <path d={slice(ja.a0, ja.a1)} fill="url(#cw-gold)" stroke="#fff6c2" strokeWidth={1.4} />
        <line x1={0} y1={0} x2={jx} y2={jy} stroke="#fffbe0" strokeWidth={1.2} className="cw-shine" />
        <g transform={'rotate(' + ja.mid + ')'}>
          <rect x={-19} y={-150} width={38} height={22} rx={5} transform="rotate(-90 0 -139)" fill="#1a1200" stroke="#ffd34d" strokeWidth={2} />
          <text className="cw-jackpot-label" x={0} y={-139} transform="rotate(-90 0 -139)" textAnchor="middle" dominantBaseline="central">1M</text>
        </g>
      </g>
      {ARCS.map((a, i) => {
        const [x, y] = pt(a.a0, R + 6)
        return <circle key={i} cx={x} cy={y} r={3.4} fill="#fff3c4" stroke="#6d4a08" strokeWidth={1.2} />
      })}
    </g>
  )
}

const CONFETTI = ['#ffd34d', '#fff2a8', '#ff4655', '#22d3ee', '#3dcc7a', '#ff8a1f', '#ffffff']

function JackpotParty({ onClose }: { onClose: () => void }) {
  const bits = useMemo(() => Array.from({ length: 90 }, (_, i) => ({
    left: (i * 37.7) % 100, delay: ((i * 0.137) % 1.6), dur: 2.2 + ((i * 0.29) % 1.8),
    c: CONFETTI[i % CONFETTI.length], s: 6 + (i % 5) * 2, coin: i % 4 === 0,
  })), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="cw-party" role="dialog" aria-modal="true" aria-labelledby="cw-party-title" data-testid="c4-wheel-jackpot">
      <div className="cw-rays" aria-hidden="true" />
      <div className="cw-confetti" aria-hidden="true">
        {bits.map((b, i) => (
          <i key={i} className={b.coin ? 'coin' : ''} style={{ left: b.left + '%', width: b.s, height: b.coin ? b.s + 6 : b.s * 1.6, background: b.coin ? undefined : b.c, animationDelay: b.delay + 's', animationDuration: b.dur + 's' }} />
        ))}
      </div>
      <div className="cw-party-card">
        <span className="cw-party-kicker">1 in 10,000</span>
        <h2 id="cw-party-title">JACKPOT!</h2>
        <b>+{money(JACKPOT)} SC</b>
        <p>You hit the 1M sliver. It's in your StackMarket bank.</p>
        <button type="button" className="cw-go" onClick={onClose} autoFocus data-testid="c4-wheel-jackpot-close">Let's go!</button>
      </div>
    </div>,
    document.body,
  )
}

export function Connect4Wheel({ wheel, signedIn, locked, fresh, onSpun, onSignedOut, children }: {
  wheel: WheelState | null
  signedIn: boolean
  locked?: boolean
  fresh?: boolean
  onSpun: (wheel: WheelState, entries?: unknown[]) => void
  onSignedOut: (message: string) => void
  children?: ReactNode
}) {
  const [phase, setPhase] = useState<'idle' | 'waiting' | 'spinning' | 'done'>('idle')
  const [result, setResult] = useState<WheelSpin | null>(null)
  const [balance, setBalance] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [fast, setFast] = useState(false)
  const [party, setParty] = useState(false)
  const rotor = useRef<SVGGElement>(null)
  const ticker = useRef<SVGGElement>(null)
  const angle = useRef(-ARCS[0].mid)
  const frame = useRef(0)
  const audio = useRef<AudioContext | null>(null)
  const [muted, setMuted] = useState(() => { try { return localStorage.getItem('c4-wheel-muted') === '1' } catch { return false } })
  const mutedRef = useRef(muted)
  const alive = useRef(true)
  const inFlight = useRef(false)
  const reduced = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, [])
  const closeParty = useMemo(() => () => setParty(false), [])

  const setAngle = (deg: number) => {
    angle.current = deg
    rotor.current?.setAttribute('transform', 'rotate(' + deg + ')')
  }
  const tone = (freq: number, at = 0, dur = 0.02, vol = 0.025, type: OscillatorType = 'square') => {
    const ctx = audio.current
    if (!ctx || mutedRef.current) return
    const t = ctx.currentTime + at
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(ctx.destination)
    o.start(t); o.stop(t + dur + 0.01)
  }
  const kick = (strength: number) => ticker.current?.setAttribute('transform', 'rotate(' + (-16 * strength) + ' 0 -222)')

  useLayoutEffect(() => { setAngle(angle.current) }, [])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      cancelAnimationFrame(frame.current)
      void audio.current?.close().catch(() => undefined)
      audio.current = null
    }
  }, [])

  const busy = phase === 'waiting' || phase === 'spinning'
  const spinId = signedIn && !locked ? wheel?.next ?? null : null
  const left = spinId ? wheel?.left ?? 0 : 0
  const ready = !!spinId && !busy

  const [now, setNow] = useState(() => Date.now())
  const resetsAt = wheel?.resetsAt ?? 0
  useEffect(() => {
    if (!resetsAt) return
    setNow(Date.now())
    const wait = resetsAt - Date.now()
    if (wait <= 0) return
    const id = window.setTimeout(() => setNow(Math.max(Date.now(), resetsAt)), Math.min(wait + 250, 2 ** 31 - 1))
    return () => window.clearTimeout(id)
  }, [resetsAt])
  const limit = wheel?.dailyLimit ?? 3
  const today = resetsAt && now >= resetsAt ? 0 : Math.min(limit, Math.max(0, wheel?.today ?? 0))
  const capped = signedIn && !!wheel && today >= limit

  const spin = async () => {
    if (inFlight.current || !spinId) return
    inFlight.current = true
    setError('')
    setResult(null)
    setParty(false)
    setPhase('waiting')
    if (!mutedRef.current && !audio.current && typeof AudioContext !== 'undefined') {
      try { audio.current = new AudioContext() } catch { /* silent */ }
    }
    let last = performance.now(), lastW = wedgeAt(angle.current), speed = 0, k = 0
    const move = (deg: number, dt: number) => {
      setAngle(deg)
      const w = wedgeAt(deg)
      if (w !== lastW) { lastW = w; k = 1; kick(1); tone(1500 + Math.random() * 200) }
      else if (k > 0.02) { k *= Math.pow(0.0005, dt / 1000); kick(k) }
    }
    const stop = () => { cancelAnimationFrame(frame.current); kick(0); setFast(false); inFlight.current = false }
    if (!reduced) {
      setFast(true)
      const loop = (t: number) => {
        const dt = Math.min(50, t - last); last = t
        speed = Math.min(1.1, speed + dt * 0.004)
        move(angle.current + speed * dt, dt)
        frame.current = requestAnimationFrame(loop)
      }
      frame.current = requestAnimationFrame(loop)
    }
    try {
      const send = () => fetch('/api/stackmarket-bank', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'connect4_spin', spinId }),
      })
      let res = await send()
      if (res.status === 503) {
        await new Promise((r) => window.setTimeout(r, 1200))
        res = await send()
      }
      const data = (await res.json().catch(() => null)) as SpinResponse | null
      cancelAnimationFrame(frame.current)
      if (!alive.current) return
      if (res.status === 401) { stop(); onSignedOut(data?.error || 'Sign in again to spin.'); return }
      const got = res.ok && data?.ok ? data.spin : (data?.replay ? data.last : undefined)
      if (!got) {
        if (data?.wheel) onSpun(data.wheel, data.entries)
        stop()
        setError(data?.error || 'Could not reach the wheel. Your spin is saved, so try again.')
        setPhase('idle')
        return
      }
      const isJackpot = got.kind === 'jackpot' || got.payout === JACKPOT
      const idx = WEDGES.findIndex((w) => w.v === got.payout)
      const arc = ARCS[idx >= 0 ? idx : 0]
      // The server chose the wedge; this only nudges where inside it the pointer rests.
      const off = idx < 0 || isJackpot ? 0 : (Math.random() - 0.5) * arc.size * 0.5
      const finish = () => {
        stop()
        setResult(got)
        setBalance(typeof data?.balance === 'number' ? data.balance : null)
        setPhase('done')
        if (isJackpot) {
          setParty(true)
          ;[523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.11, 0.22, 0.06, 'triangle'))
        } else {
          ;[660, 880].forEach((f, i) => tone(f, i * 0.09, 0.15, 0.04, 'triangle'))
        }
        if (data?.wheel) onSpun(data.wheel, data.entries)
      }
      const from = angle.current
      const delta = mod(-(arc.mid + off) - from)
      if (reduced) { setAngle(from + delta); finish(); return }
      setPhase('spinning')
      setFast(true)
      const to = from + 360 * 4 + delta
      const dur = 5200
      const start = performance.now()
      last = start
      const run = (t: number) => {
        const p = Math.min(1, Math.max(0, (t - start) / dur))
        const eased = 1 - Math.pow(1 - p, 3.2)
        const dt = Math.max(1, t - last); last = t
        move(from + (to - from) * eased, dt)
        if (p > 0.35) setFast(false)
        if (p < 1) frame.current = requestAnimationFrame(run)
        else { setAngle(to); finish() }
      }
      frame.current = requestAnimationFrame(run)
    } catch {
      if (!alive.current) return
      stop()
      setError('Connection dropped. Try again and the wheel will finish your spin.')
      setPhase('idle')
    }
  }

  const toggleMute = () => {
    const next = !muted
    mutedRef.current = next
    setMuted(next)
    try { localStorage.setItem('c4-wheel-muted', next ? '1' : '0') } catch { /* optional */ }
  }

  const landedJackpot = !!result && (result.kind === 'jackpot' || result.payout === JACKPOT)
  const idleText = !signedIn ? 'Sign in and beat the Bot to earn a spin.'
    : locked ? 'Finish switching players to spin.'
    : left > 0 ? (fresh ? 'You beat the Bot! ' : '') + (left > 1 ? left + ' spins ready.' : 'Your reward spin is ready.')
    : capped ? 'Wins still count on the leaderboard. New spins unlock at midnight ET.'
    : 'Beat the Bot to earn a spin.'

  return (
    <section id="c4-wheel" className={'cw-card' + (ready ? ' ready' : '') + (landedJackpot ? ' jackpot' : '')} aria-labelledby="cw-title"
      data-testid="c4-wheel" data-phase={phase} data-ready={ready ? 'true' : 'false'}>
      <div className="cw-head">
        <div>
          <h3 id="cw-title">OG REWARD WHEEL</h3>
          <p>1,000–10,000 SC · <span className="cw-gold">1M jackpot</span></p>
        </div>
        <button type="button" className="cw-sound" onClick={toggleMute} aria-pressed={!muted} aria-label={muted ? 'Turn wheel sound on' : 'Mute wheel sound'}>{muted ? '🔇' : '🔊'}</button>
      </div>
      {signedIn && wheel && (
        <div className={'cw-daily' + (capped ? ' capped' : '')} data-testid="c4-wheel-daily" data-today={today} data-limit={limit}>
          <div className="cw-daily-row">
            <span className="cw-daily-count" data-testid="c4-wheel-today">Spins today: <b>{today}/{limit}</b></span>
            <span className="cw-pips" aria-hidden="true">
              {Array.from({ length: limit }, (_, i) => <i key={i} className={i < today ? 'on' : ''} />)}
            </span>
          </div>
          <p data-testid="c4-wheel-daily-note">{capped ? SPIN_LIMIT_TEXT : 'Earn up to ' + limit + ' spins a day. Resets at midnight ET.'}</p>
        </div>
      )}
      <div className={'cw-stage' + (fast ? ' fast' : '') + (phase === 'done' ? ' done' : '')}>
        <svg viewBox="-222 -236 444 458" role="img" aria-label="OG reward wheel with prizes from 1,000 to 10,000 SC and a 1,000,000 SC jackpot">
          <defs>
            <linearGradient id="cw-rim" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff4c2" /><stop offset=".35" stopColor="#d4a12a" /><stop offset=".6" stopColor="#ffe79a" /><stop offset="1" stopColor="#8e6410" />
            </linearGradient>
            <linearGradient id="cw-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fffbe0" /><stop offset=".4" stopColor="#ffd23a" /><stop offset=".7" stopColor="#fff0a0" /><stop offset="1" stopColor="#e0a010" />
            </linearGradient>
            <radialGradient id="cw-hub" cx="40%" cy="35%" r="75%">
              <stop offset="0" stopColor="#fff1b0" /><stop offset=".6" stopColor="#e2a91d" /><stop offset="1" stopColor="#9a6a0a" />
            </radialGradient>
            <linearGradient id="cw-ptr" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff8a94" /><stop offset="1" stopColor="#d81f33" />
            </linearGradient>
          </defs>
          <circle r={214} fill="url(#cw-rim)" />
          <circle r={202} fill="#15151c" />
          <g ref={rotor} className="cw-rotor"><WheelFace /></g>
          <circle r={40} fill="url(#cw-hub)" stroke="#fff4c2" strokeWidth={2.5} />
          <circle r={32} fill="#1c1a17" />
          <text y={-5} className="cw-hubtext" textAnchor="middle" dominantBaseline="central">OG</text>
          <text y={16} className="cw-hubsub" textAnchor="middle" dominantBaseline="central">STACK</text>
          <g ref={ticker}>
            <path d="M-15 -226 L15 -226 L0 -180 Z" fill="url(#cw-ptr)" stroke="#fff" strokeWidth={2.5} strokeLinejoin="round" />
            <circle cx={0} cy={-222} r={11} fill="url(#cw-ptr)" stroke="#fff" strokeWidth={2.5} />
            <circle cx={0} cy={-222} r={3.5} fill="#fff" />
          </g>
        </svg>
      </div>
      <div className={'cw-status ' + (landedJackpot ? 'jackpot' : result ? 'good' : error ? 'bad' : ready ? 'ready' : 'idle')} role="status" aria-live="polite"
        data-testid="c4-wheel-result" data-kind={result?.kind ?? ''} data-payout={result?.payout ?? ''}>
        {result ? (
          <>
            <b>{(landedJackpot ? 'JACKPOT! +' : '+') + money(result.payout) + ' SC'}</b>
            <span>Added to your StackMarket bank.{balance !== null ? ' Balance: ' + money(balance) + ' SC.' : ''}{left > 0 ? ' ' + (left === 1 ? '1 more spin ready.' : left + ' more spins ready.') : ''}</span>
          </>
        ) : error ? <span className="cw-err">{error}</span>
          : <span>{busy ? 'Round and round it goes…' : idleText}</span>}
      </div>
      <button type="button" className="cw-go" onClick={() => void spin()} disabled={!ready} data-testid="c4-wheel-spin">
        {busy ? 'Spinning…' : error && ready ? 'Try again' : ready ? (result ? 'Spin again' : 'Spin the wheel') : capped ? 'Back at midnight' : 'No spin yet'}
      </button>
      {children}
      {party && <JackpotParty onClose={closeParty} />}
    </section>
  )
}
