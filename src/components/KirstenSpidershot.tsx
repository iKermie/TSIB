import { useCallback, useEffect, useRef, useState } from 'react'
import './KirstenSpidershot.css'

type Mode = 'classic' | 'practice'
type Phase = 'ready' | 'playing' | 'finished'
type Crosshair = 'cyan' | 'green'

interface Entry {
  player: string
  score: number
  accuracy: number
  avgMs: number
  hits: number
  misses: number
  bestStreak: number
  updatedAt: string
}
interface Target {
  id: number
  center: boolean
  angle: number
  fraction: number
  scale: number
  born: number
}
interface Particle { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number; color: string }
interface Ring { x: number; y: number; born: number; color: string; radius: number }
interface Floater { x: number; y: number; born: number; text: string; sub: string; color: string }
interface Game {
  phase: Phase
  mode: Mode
  started: number
  elapsed: number
  score: number
  hits: number
  misses: number
  streak: number
  bestStreak: number
  totalMs: number
  lastMs: number
  target: Target
  seq: number
  lastAngle: number
  particles: Particle[]
  rings: Ring[]
  floaters: Floater[]
}
interface Result {
  mode: Mode
  score: number
  hits: number
  misses: number
  accuracy: number
  avgMs: number
  bestStreak: number
}

const API = '/api/spidershot-leaderboard'
const PLAYERS = ['Kirsten', 'Kermie', 'Mattio', 'Chin', 'Coach Sully', 'Ryan', 'Norm', 'Ian', 'Doof', 'Izzi']
const MUTE_KEY = 'stack-spidershot-mute-v1'
const BEST_KEY = 'stack-spidershot-best-v1'
const SENS_KEY = 'stack-spidershot-valorant-sens-v1'
const DPI_KEY = 'stack-spidershot-dpi-v1'
const DEFAULT_SENS = 0.35

function parseSens(value: string | null): number | null {
  if (value === null || value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0.1 && n <= 2 ? n : null
}
function parseDpi(value: string | null): number | null {
  if (value === null || value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 50 && n <= 100000 ? n : null
}
// Valorant turns 0.07 degrees per mouse count at sensitivity 1.
// degrees = mouse counts * valorantSens * 0.07
// pixels = degrees * (canvasWidth / 103), using Valorant's 103° horizontal FOV at 16:9.
// The same scale applies vertically. Raw pointer-lock deltas are mouse counts;
// devicePixelRatio only scales the canvas backing store, so don't apply it again.
function sensPixels(counts: number, sens: number, canvasWidth: number) {
  const degrees = counts * sens * 0.07
  return degrees * (canvasWidth / 103)
}
function releaseAimLock(canvas: HTMLCanvasElement | null) {
  if (canvas && document.pointerLockElement === canvas) document.exitPointerLock()
}

const CYAN = '#22d3ee'
const RED = '#ff4655'

function newGame(mode: Mode): Game {
  return {
    phase: 'ready', mode, started: 0, elapsed: 0, score: 0, hits: 0, misses: 0,
    streak: 0, bestStreak: 0, totalMs: 0, lastMs: 0, seq: 0, lastAngle: 0,
    target: { id: 0, center: true, angle: 0, fraction: 0, scale: 1, born: 0 },
    particles: [], rings: [], floaters: [],
  }
}
function duration(mode: Mode) { return mode === 'classic' ? 60000 : 30000 }
function accuracyOf(g: { hits: number; misses: number }) {
  const shots = g.hits + g.misses
  return shots ? Math.round((g.hits / shots) * 1000) / 10 : 100
}
function avgOf(g: Game) { return g.hits ? Math.round(g.totalMs / g.hits) : 0 }
function pointsFor(ms: number, streak: number) {
  const speed = Math.max(0, Math.min(1, (1000 - ms) / 900))
  const multiplier = 1 + Math.min(Math.max(0, streak - 1), 20) * 0.025
  return Math.round((250 + 250 * speed) * multiplier)
}
function rankFor(r: Result) {
  const s = r.mode === 'practice' ? r.score * 2 : r.score
  const ranks: [number, string, string][] = [
    [90000, 'GOD', '#fff1a8'], [72000, 'Radiant', '#fff6b0'], [58000, 'Immortal', '#ff4655'],
    [46000, 'Ascendant', '#34d399'], [36000, 'Diamond', '#c084fc'], [26000, 'Platinum', '#22d3ee'],
    [16000, 'Gold', '#ffd73c'], [8000, 'Silver', '#cbd5e1'], [0, 'Bronze', '#d99562'],
  ]
  const found = ranks.find(([min]) => s >= min) || ranks[ranks.length - 1]
  return { name: found[1], color: found[2] }
}
function baseRadius(w: number, h: number) {
  return w < 480 ? Math.max(18, Math.min(23, w * 0.064)) : Math.max(22, Math.min(29, Math.min(w, h) * 0.052))
}
function position(t: Target, w: number, h: number) {
  const base = baseRadius(w, h)
  const r = base * t.scale
  const cx = w / 2, cy = h / 2
  if (t.center) return { x: cx, y: cy, r }
  const pad = base * 1.06 + 14
  const rx = Math.max(1, cx - pad), ry = Math.max(1, cy - pad)
  const dx = Math.cos(t.angle), dy = Math.sin(t.angle)
  const edge = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry))
  const minimum = Math.min(edge, base + r + 12)
  const distance = Math.max(minimum, edge * t.fraction)
  return { x: cx + dx * distance, y: cy + dy * distance, r }
}
function spawnNext(g: Game, now: number) {
  g.seq += 1
  if (!g.target.center) {
    g.target = { id: g.seq, center: true, angle: 0, fraction: 0, scale: 1, born: now }
    return
  }
  let angle = Math.random() * Math.PI * 2
  if (g.seq > 1) {
    // Vary direction between flicks while covering the full circle.
    angle = (g.lastAngle + Math.PI * (0.35 + Math.random() * 1.3)) % (Math.PI * 2)
  }
  g.lastAngle = angle
  const band = Math.random()
  const fraction = band < 0.28 ? 0.36 + Math.random() * 0.16
    : band < 0.68 ? 0.56 + Math.random() * 0.2
    : 0.8 + Math.random() * 0.2
  const shrink = Math.min(g.streak, 30) / 30 * 0.08
  g.target = { id: g.seq, center: false, angle, fraction, scale: 0.96 + Math.random() * 0.1 - shrink, born: now }
}
function stored(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
function store(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* storage is optional */ }
}
function isEntry(x: unknown): x is Entry {
  if (!x || typeof x !== 'object') return false
  const e = x as Partial<Entry>
  return typeof e.player === 'string' && Number.isFinite(e.score) && Number.isFinite(e.accuracy) && Number.isFinite(e.avgMs)
}
async function post(body: Record<string, unknown>) {
  const res = await fetch(API, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json() as {
    ok?: boolean; error?: string; runToken?: string; entries?: unknown[]; improved?: boolean
    code?: string; retryAfterMs?: number
  }
  return { res, data }
}
async function startServerRun(): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { res, data } = await post({ action: 'start_run', mode: 'classic' })
      if (res.ok && data.ok && typeof data.runToken === 'string') return data.runToken
      if (res.status < 500) return null
    } catch { /* retry once */ }
    if (attempt === 0) await new Promise((r) => setTimeout(r, 500))
  }
  return null
}

type SortKey = 'rank' | 'player' | 'score' | 'accuracy' | 'avgMs'

export function KirstenSpidershot() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game>(newGame('classic'))
  const sizeRef = useRef({ w: 0, h: 0 })
  const pointerRef = useRef<{ x: number; y: number; visible: boolean }>({ x: 0, y: 0, visible: false })
  const audioRef = useRef<AudioContext | null>(null)
  const mutedRef = useRef(stored(MUTE_KEY) === '1')
  const crossRef = useRef<Crosshair>('cyan')
  const tokenRef = useRef<Promise<string | null> | null>(null)
  const submitLock = useRef(false)
  const boardVersion = useRef(0)
  const mounted = useRef(true)

  const [mode, setMode] = useState<Mode>('classic')
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, remaining: 60000, hits: 0, misses: 0, accuracy: 100, avgMs: 0, streak: 0, lastMs: 0 })
  const [result, setResult] = useState<Result | null>(null)
  const [muted, setMuted] = useState(mutedRef.current)
  const [crosshair, setCrosshair] = useState<Crosshair>('cyan')
  const [sensText, setSensText] = useState(() => String(parseSens(stored(SENS_KEY)) ?? DEFAULT_SENS))
  const sens = parseSens(sensText)
  const sensRef = useRef(sens ?? DEFAULT_SENS)
  const [dpiText, setDpiText] = useState(() => String(parseDpi(stored(DPI_KEY)) ?? ''))
  const dpi = parseDpi(dpiText)
  const [locked, setLocked] = useState(false)
  const [lockError, setLockError] = useState('')
  const lockPending = useRef(false)
  const [touchMode, setTouchMode] = useState(() => window.matchMedia('(pointer: coarse)').matches)
  const [board, setBoard] = useState<Entry[]>([])
  const [boardState, setBoardState] = useState<'loading' | 'live' | 'offline'>('loading')
  const [player, setPlayer] = useState('Kirsten')
  const [submitting, setSubmitting] = useState(false)
  const [posted, setPosted] = useState(false)
  const [message, setMessage] = useState('')
  const [best, setBest] = useState(() => Number(stored(BEST_KEY)) || 0)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'rank', dir: 1 })

  const syncHud = useCallback(() => {
    const g = gameRef.current
    setHud({
      score: g.score, remaining: Math.max(0, duration(g.mode) - g.elapsed),
      hits: g.hits, misses: g.misses, accuracy: accuracyOf(g), avgMs: avgOf(g),
      streak: g.streak, lastMs: g.lastMs,
    })
  }, [])

  const refreshBoard = useCallback(async () => {
    const version = boardVersion.current
    try {
      const res = await fetch(API, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error('offline')
      const data = await res.json() as { ok?: boolean; entries?: unknown }
      if (!data.ok || !Array.isArray(data.entries)) throw new Error('offline')
      if (mounted.current && version === boardVersion.current) {
        setBoard(data.entries.filter(isEntry))
        setBoardState('live')
      }
    } catch {
      if (mounted.current && version === boardVersion.current) setBoardState('offline')
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void refreshBoard()
    const timer = window.setInterval(() => {
      if (!document.hidden && gameRef.current.phase !== 'playing') void refreshBoard()
    }, 15000)
    return () => {
      mounted.current = false
      window.clearInterval(timer)
      const audio = audioRef.current
      audioRef.current = null
      if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
    }
  }, [refreshBoard])

  const unlockAudio = () => {
    if (mutedRef.current) return
    try {
      if (!audioRef.current || audioRef.current.state === 'closed') {
        const W = window as Window & { webkitAudioContext?: typeof AudioContext }
        const Ctor = window.AudioContext || W.webkitAudioContext
        if (Ctor) audioRef.current = new Ctor()
      }
      if (audioRef.current?.state === 'suspended') void audioRef.current.resume().catch(() => {})
    } catch { /* audio is optional */ }
  }

  const sound = (kind: 'hit' | 'center' | 'miss' | 'end') => {
    const audio = audioRef.current
    if (mutedRef.current || !audio || audio.state !== 'running') return
    try {
      const now = audio.currentTime
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      const len = kind === 'miss' ? 0.13 : kind === 'end' ? 0.4 : 0.075
      osc.type = kind === 'miss' ? 'triangle' : 'sine'
      if (kind === 'miss') {
        osc.frequency.setValueAtTime(150, now)
        osc.frequency.exponentialRampToValueAtTime(55, now + len)
      } else if (kind === 'end') {
        osc.frequency.setValueAtTime(440, now)
        osc.frequency.exponentialRampToValueAtTime(880, now + len)
      } else {
        const pitch = (kind === 'center' ? 620 : 820) + Math.min(gameRef.current.streak, 20) * 12
        osc.frequency.setValueAtTime(pitch, now)
        osc.frequency.exponentialRampToValueAtTime(pitch * 0.55, now + len)
      }
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(kind === 'miss' ? 0.12 : 0.075, now + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + len)
      osc.connect(gain)
      gain.connect(audio.destination)
      osc.start(now)
      osc.stop(now + len + 0.01)
      osc.onended = () => { osc.disconnect(); gain.disconnect() }
    } catch { /* audio is optional */ }
  }

  const publishTarget = useCallback(() => {
    const c = canvasRef.current
    if (!c) return
    const g = gameRef.current
    const { w, h } = sizeRef.current
    const p = position(g.target, w, h)
    c.dataset.target = g.phase === 'finished' ? 'none' : g.target.center ? 'center' : 'outer'
    c.dataset.x = p.x.toFixed(2)
    c.dataset.y = p.y.toFixed(2)
    c.dataset.r = p.r.toFixed(2)
    c.dataset.phase = g.phase
  }, [])

  const finish = useCallback(() => {
    const g = gameRef.current
    if (g.phase !== 'playing') return
    g.phase = 'finished'
    g.elapsed = duration(g.mode)
    releaseAimLock(canvasRef.current)
    const r: Result = {
      mode: g.mode, score: g.score, hits: g.hits, misses: g.misses,
      accuracy: accuracyOf(g), avgMs: avgOf(g), bestStreak: g.bestStreak,
    }
    setResult(r)
    setPhase('finished')
    setPlayer('Kirsten')
    setPosted(false)
    setMessage('')
    if (g.mode === 'classic') {
      const previous = Number(stored(BEST_KEY)) || 0
      if (g.score > previous) {
        store(BEST_KEY, String(g.score))
        setBest(g.score)
      }
    }
    syncHud()
    publishTarget()
    sound('end')
    void refreshBoard()
    // sound only uses refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishTarget, refreshBoard, syncHud])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const background = document.createElement('canvas')
    let raf = 0
    let lastFrame = performance.now()
    let lastHud = 0
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const w = rect.width, h = rect.height
      const previous = sizeRef.current
      if (previous.w > 0 && previous.h > 0) {
        pointerRef.current.x = Math.max(0, Math.min(w - 1, pointerRef.current.x * w / previous.w))
        pointerRef.current.y = Math.max(0, Math.min(h - 1, pointerRef.current.y * h / previous.h))
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      sizeRef.current = { w, h }
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      background.width = canvas.width
      background.height = canvas.height
      const b = background.getContext('2d')
      if (b) {
        b.setTransform(dpr, 0, 0, dpr, 0, 0)
        b.fillStyle = '#0a0b10'
        b.fillRect(0, 0, w, h)
        const glow = b.createRadialGradient(w / 2, h * 0.46, 0, w / 2, h * 0.46, Math.max(w, h) * 0.65)
        glow.addColorStop(0, 'rgba(34,211,238,0.10)')
        glow.addColorStop(0.55, 'rgba(20,40,65,0.08)')
        glow.addColorStop(1, 'rgba(10,11,16,0)')
        b.fillStyle = glow
        b.fillRect(0, 0, w, h)

        // Perspective shooting range: back wall, side walls, and floor.
        const left = w * 0.27, right = w * 0.73, top = h * 0.25, bottom = h * 0.66
        b.lineWidth = 1
        b.strokeStyle = 'rgba(100,160,190,0.16)'
        b.strokeRect(left, top, right - left, bottom - top)
        const line = (x1: number, y1: number, x2: number, y2: number) => {
          b.beginPath(); b.moveTo(x1, y1); b.lineTo(x2, y2); b.stroke()
        }
        line(0, 0, left, top); line(w, 0, right, top)
        line(0, h, left, bottom); line(w, h, right, bottom)
        b.strokeStyle = 'rgba(100,160,190,0.09)'
        for (let i = 1; i < 8; i++) {
          const x = left + (right - left) * i / 8
          line(x, top, x, bottom)
          line(w * (i / 8), 0, x, top)
          line(-w * 0.5 + w * 2 * (i / 8), h, x, bottom)
        }
        for (let i = 1; i < 6; i++) {
          const y = top + (bottom - top) * i / 6
          line(left, y, right, y)
          line(0, h * i / 6, left, y)
          line(w, h * i / 6, right, y)
        }
        for (let i = 1; i <= 7; i++) {
          const t = Math.pow(i / 7, 1.8)
          const yb = bottom + (h - bottom) * t
          line(left * (1 - t), yb, right + (w - right) * t, yb)
          const yt = top * (1 - t)
          line(left * (1 - t), yt, right + (w - right) * t, yt)
        }
        b.strokeStyle = 'rgba(34,211,238,0.13)'
        b.setLineDash([3, 7])
        for (const f of [0.4, 0.7, 1]) {
          b.beginPath()
          b.ellipse(w / 2, h / 2, Math.max(1, (w / 2 - 45) * f), Math.max(1, (h / 2 - 45) * f), 0, 0, Math.PI * 2)
          b.stroke()
        }
        b.setLineDash([])
        b.strokeStyle = 'rgba(34,211,238,0.22)'
        line(w / 2 - 12, h / 2, w / 2 + 12, h / 2)
        line(w / 2, h / 2 - 12, w / 2, h / 2 + 12)
        // Corner brackets.
        b.strokeStyle = 'rgba(34,211,238,0.55)'
        b.lineWidth = 2
        for (const [x, y, sx, sy] of [[10, 10, 1, 1], [w - 10, 10, -1, 1], [10, h - 10, 1, -1], [w - 10, h - 10, -1, -1]]) {
          b.beginPath(); b.moveTo(x + sx * 18, y); b.lineTo(x, y); b.lineTo(x, y + sy * 18); b.stroke()
        }
      }
      publishTarget()
    }

    const draw = (now: number) => {
      const g = gameRef.current
      const dt = Math.min(50, Math.max(0, now - lastFrame))
      lastFrame = now
      if (g.phase === 'playing') {
        g.elapsed = Math.min(duration(g.mode), now - g.started)
        if (g.elapsed >= duration(g.mode)) finish()
      }
      if (now - lastHud > 90) {
        lastHud = now
        if (g.phase === 'playing') syncHud()
      }
      const { w, h } = sizeRef.current
      if (w > 0 && h > 0) {
        ctx.drawImage(background, 0, 0, w, h)
        if (g.phase === 'playing' && g.streak >= 10) {
          const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7)
          edge.addColorStop(0, 'rgba(255,70,85,0)')
          edge.addColorStop(1, 'rgba(255,70,85,' + Math.min(0.2, 0.08 + g.streak * 0.003) + ')')
          ctx.fillStyle = edge
          ctx.fillRect(0, 0, w, h)
        }

        g.rings = g.rings.filter((r) => now - r.born < 380)
        for (const ring of g.rings) {
          const t = Math.max(0, (now - ring.born) / 380)
          ctx.globalAlpha = 1 - t
          ctx.strokeStyle = ring.color
          ctx.lineWidth = 2.5 * (1 - t) + 0.5
          ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.radius * (0.7 + t * 1.5), 0, Math.PI * 2); ctx.stroke()
        }
        g.particles = g.particles.filter((p) => now - p.born < p.life)
        for (const p of g.particles) {
          p.x += p.vx * dt / 16.67
          p.y += p.vy * dt / 16.67
          p.vx *= 0.96; p.vy = p.vy * 0.96 + 0.035 * dt / 16.67
          const t = Math.max(0, (now - p.born) / p.life)
          ctx.globalAlpha = 1 - t
          ctx.fillStyle = p.color
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.3, p.size * (1 - t * 0.6)), 0, Math.PI * 2); ctx.fill()
        }
        ctx.globalAlpha = 1

        if (g.phase !== 'finished') {
          const t = g.target
          const p = position(t, w, h)
          const color = t.center ? RED : CYAN
          const rgb = t.center ? '255,70,85' : '34,211,238'
          const glow = ctx.createRadialGradient(p.x, p.y, p.r * 0.4, p.x, p.y, p.r * 2.1)
          glow.addColorStop(0, 'rgba(' + rgb + ',0.38)')
          glow.addColorStop(1, 'rgba(' + rgb + ',0)')
          ctx.fillStyle = glow
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2.1, 0, Math.PI * 2); ctx.fill()

          const pulse = reduced ? 0.35 : ((now - t.born) % 1000) / 1000
          ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.65 * (1 - pulse)) + ')'
          ctx.lineWidth = 1.5
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 3 + pulse * 9, 0, Math.PI * 2); ctx.stroke()

          const orb = ctx.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.4, p.r * 0.05, p.x, p.y, p.r)
          if (t.center) {
            orb.addColorStop(0, '#fff1f2'); orb.addColorStop(0.16, '#ff9aa3')
            orb.addColorStop(0.5, '#ff4655'); orb.addColorStop(1, '#b91c36')
          } else {
            orb.addColorStop(0, '#f0fdff'); orb.addColorStop(0.16, '#a5f3fc')
            orb.addColorStop(0.5, '#22d3ee'); orb.addColorStop(1, '#087f9c')
          }
          ctx.fillStyle = orb
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill()
          ctx.strokeStyle = color
          ctx.lineWidth = 1
          ctx.stroke()
          ctx.fillStyle = 'rgba(255,255,255,0.85)'
          ctx.beginPath(); ctx.ellipse(p.x - p.r * 0.32, p.y - p.r * 0.38, p.r * 0.2, p.r * 0.12, -0.6, 0, Math.PI * 2); ctx.fill()
        }

        g.floaters = g.floaters.filter((f) => now - f.born < 750)
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        for (const f of g.floaters) {
          const t = Math.max(0, (now - f.born) / 750)
          const x = Math.max(38, Math.min(w - 38, f.x))
          const y = Math.max(18, Math.min(h - 36, f.y - 30 - t * 28))
          ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4
          ctx.font = '700 17px "Barlow Condensed", sans-serif'
          ctx.lineWidth = 3
          ctx.strokeStyle = 'rgba(10,11,16,0.9)'
          ctx.strokeText(f.text, x, y)
          ctx.fillStyle = f.color
          ctx.fillText(f.text, x, y)
          if (f.sub) {
            ctx.font = '600 13px "Barlow Condensed", sans-serif'
            ctx.strokeText(f.sub, x, y + 16)
            ctx.fillStyle = '#e2e8f0'
            ctx.fillText(f.sub, x, y + 16)
          }
        }
        ctx.globalAlpha = 1

        const pointer = pointerRef.current
        if (pointer.visible && g.phase !== 'finished') {
          const { x, y } = pointer
          const drawCross = (stroke: string, width: number) => {
            ctx.strokeStyle = stroke
            ctx.lineWidth = width
            ctx.beginPath()
            ctx.moveTo(x - 11, y); ctx.lineTo(x - 4, y)
            ctx.moveTo(x + 4, y); ctx.lineTo(x + 11, y)
            ctx.moveTo(x, y - 11); ctx.lineTo(x, y - 4)
            ctx.moveTo(x, y + 4); ctx.lineTo(x, y + 11)
            ctx.stroke()
          }
          drawCross('rgba(0,0,0,0.95)', 5)
          drawCross(crossRef.current === 'green' ? '#4ade80' : '#67f5ff', 2)
          ctx.fillStyle = '#fff'
          ctx.fillRect(x - 1, y - 1, 2, 2)
        }
      }
      raf = requestAnimationFrame(draw)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    raf = requestAnimationFrame(draw)
    // Background tabs throttle animation frames; finish on the real deadline too.
    const timer = window.setInterval(() => {
      const g = gameRef.current
      if (g.phase === 'playing' && performance.now() - g.started >= duration(g.mode)) finish()
    }, 250)
    const preventTouch = (e: TouchEvent) => { if (e.cancelable) e.preventDefault() }
    canvas.addEventListener('touchstart', preventTouch, { passive: false })
    canvas.addEventListener('touchmove', preventTouch, { passive: false })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
      window.clearInterval(timer)
      canvas.removeEventListener('touchstart', preventTouch)
      canvas.removeEventListener('touchmove', preventTouch)
    }
  }, [finish, publishTarget, syncHud])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const isLocked = () => document.pointerLockElement === canvas
    const publishAim = () => {
      canvas.dataset.aimX = pointerRef.current.x.toFixed(3)
      canvas.dataset.aimY = pointerRef.current.y.toFixed(3)
      canvas.dataset.locked = String(isLocked())
    }
    const onChange = () => {
      const active = isLocked()
      if (active && gameRef.current.phase === 'finished') {
        releaseAimLock(canvas)
        return
      }
      lockPending.current = false
      setLocked(active)
      if (active) {
        const { w, h } = sizeRef.current
        if (gameRef.current.phase === 'ready') {
          pointerRef.current = { x: w / 2, y: h / 2, visible: true }
        } else {
          pointerRef.current.visible = true
        }
        setLockError('')
      } else {
        pointerRef.current.visible = false
      }
      publishAim()
    }
    const onMove = (e: MouseEvent) => {
      if (!isLocked() || gameRef.current.phase === 'finished') return
      const { w, h } = sizeRef.current
      if (w <= 0 || h <= 0) return
      const p = pointerRef.current
      p.x = Math.max(0, Math.min(w - 1, p.x + sensPixels(e.movementX || 0, sensRef.current, w)))
      p.y = Math.max(0, Math.min(h - 1, p.y + sensPixels(e.movementY || 0, sensRef.current, w)))
      p.visible = true
      publishAim()
    }
    const release = () => releaseAimLock(canvas)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') release() }
    const onVisibility = () => { if (document.hidden) release() }
    const onError = () => {
      if (!isLocked()) {
        lockPending.current = false
      }
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (isLocked() && entry.intersectionRatio < 0.5) release()
      }
    }, { threshold: [0, 0.5, 1] })
    observer.observe(canvas)
    document.addEventListener('pointerlockchange', onChange)
    document.addEventListener('pointerlockerror', onError)
    document.addEventListener('mousemove', onMove)
    document.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', release)
    window.addEventListener('hashchange', release)
    window.addEventListener('popstate', release)
    return () => {
      observer.disconnect()
      document.removeEventListener('pointerlockchange', onChange)
      document.removeEventListener('pointerlockerror', onError)
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', release)
      window.removeEventListener('hashchange', release)
      window.removeEventListener('popstate', release)
      lockPending.current = false
      release()
    }
  }, [])

  const lockAim = () => {
    const canvas = canvasRef.current
    if (!canvas || lockPending.current || gameRef.current.phase === 'finished') return
    if (sens === null) {
      setLockError('Enter a Valorant sensitivity between 0.1 and 2.0.')
      return
    }
    if (typeof canvas.requestPointerLock !== 'function') {
      setLockError('This browser does not support pointer lock. Try a browser that supports it to play with a mouse.')
      return
    }
    unlockAudio()
    setLockError('')
    const rect = canvas.getBoundingClientRect()
    if (rect.top < 0 || rect.bottom > window.innerHeight) canvas.scrollIntoView({ block: 'center', behavior: 'instant' })
    lockPending.current = true
    const failed = () => {
      lockPending.current = false
      if (mounted.current) setLockError('Could not lock aim. Click the arena to try again.')
    }
    const completed = () => {
      lockPending.current = false
      if (!canvas.isConnected || gameRef.current.phase === 'finished') releaseAimLock(canvas)
    }
    const fallback = () => {
      if (!canvas.isConnected || gameRef.current.phase === 'finished') {
        lockPending.current = false
        return
      }
      try {
        const p = canvas.requestPointerLock() as Promise<void> | undefined
        if (p && typeof p.then === 'function') p.then(completed, failed)
      } catch { failed() }
    }
    try {
      const p = canvas.requestPointerLock({ unadjustedMovement: true }) as Promise<void> | undefined
      if (p && typeof p.then === 'function') {
        p.then(completed, (err: unknown) => {
          if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'NotSupportedError') fallback()
          else failed()
        })
      }
    } catch (err) {
      if (err instanceof TypeError) fallback()
      else failed()
    }
  }

  const shoot = (x: number, y: number) => {
    const g = gameRef.current
    const { w, h } = sizeRef.current
    const now = performance.now()
    if (g.phase === 'finished') return
    if (g.phase === 'playing' && now - g.started >= duration(g.mode)) {
      finish()
      return
    }
    const p = position(g.target, w, h)
    const hit = Math.hypot(x - p.x, y - p.y) <= p.r
    if (g.phase === 'ready' && !hit) return
    unlockAudio()

    if (!hit) {
      g.misses += 1
      g.streak = 0
      const penalty = Math.min(100, g.score)
      g.score -= penalty
      g.rings.push({ x, y, born: now, color: RED, radius: 9 })
      g.floaters.push({ x, y, born: now, text: penalty ? '-' + penalty : 'MISS', sub: '', color: RED })
      sound('miss')
    } else {
      const starting = g.phase === 'ready'
      const wasCenter = g.target.center
      const color = wasCenter ? RED : CYAN
      if (starting) {
        g.phase = 'playing'
        g.started = now
        g.elapsed = 0
        setPhase('playing')
        tokenRef.current = g.mode === 'classic' ? startServerRun() : null
        g.floaters.push({ x: p.x, y: p.y, born: now, text: 'GO!', sub: '', color: RED })
      } else {
        const ms = Math.max(1, now - g.target.born)
        g.hits += 1
        g.streak += 1
        g.bestStreak = Math.max(g.bestStreak, g.streak)
        g.totalMs += ms
        g.lastMs = Math.round(ms)
        const points = Math.min(pointsFor(ms, g.streak), 200000 - g.score)
        g.score += points
        g.floaters.push({ x: p.x, y: p.y, born: now, text: '+' + points, sub: g.lastMs + 'ms', color })
      }
      g.rings.push({ x: p.x, y: p.y, born: now, color, radius: p.r })
      for (let i = 0; i < 18; i++) {
        const angle = Math.random() * Math.PI * 2
        const speed = 1.5 + Math.random() * 4.2
        g.particles.push({
          x: p.x, y: p.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          born: now, life: 280 + Math.random() * 300, size: 1.3 + Math.random() * 2.6,
          color: i % 4 === 0 ? '#ffffff' : color,
        })
      }
      if (g.particles.length > 120) g.particles.splice(0, g.particles.length - 120)
      sound(wasCenter ? 'center' : 'hit')
      spawnNext(g, now)
    }
    if (g.floaters.length > 8) g.floaters.splice(0, g.floaters.length - 8)
    if (g.rings.length > 12) g.rings.splice(0, g.rings.length - 12)
    publishTarget()
    syncHud()
  }

  const reset = (nextMode: Mode = mode) => {
    if (submitLock.current) return
    gameRef.current = newGame(nextMode)
    tokenRef.current = null
    setMode(nextMode)
    setPhase('ready')
    setResult(null)
    setPosted(false)
    setMessage('')
    setPlayer('Kirsten')
    syncHud()
    publishTarget()
  }

  const submit = async () => {
    if (!result || result.mode !== 'classic' || result.hits < 1 || submitLock.current || posted) return
    submitLock.current = true
    setSubmitting(true)
    setMessage('Posting score…')
    const chosen = player
    try {
      const token = await tokenRef.current
      if (!token) throw new Error('Could not start a ranked run. Play again to post a score.')
      const payload = { action: 'submit', player: chosen, runToken: token, finished: true, ...result }
      for (let attempt = 0; attempt < 3; attempt++) {
        const { res, data } = await post(payload)
        if (data.code === 'too_early' && attempt < 2 && typeof data.retryAfterMs === 'number' && data.retryAfterMs <= 15000) {
          setMessage('Syncing round time…')
          await new Promise((r) => setTimeout(r, Math.max(250, data.retryAfterMs || 0) + 150))
          continue
        }
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not post score. Try again.')
        boardVersion.current += 1
        if (Array.isArray(data.entries)) {
          setBoard(data.entries.filter(isEntry))
          setBoardState('live')
        }
        setPosted(true)
        setMessage(data.improved ? 'New personal best posted for ' + chosen + '!' : 'Score posted. ' + chosen + "'s higher best stays on the board.")
        break
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not post score. Try again.')
    } finally {
      submitLock.current = false
      setSubmitting(false)
    }
  }

  const toggleMute = () => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    store(MUTE_KEY, next ? '1' : '0')
    if (!next) unlockAudio()
  }

  const ranked = board.map((entry, i) => ({ ...entry, rank: i + 1 }))
  const sorted = [...ranked].sort((a, b) => {
    const diff = sort.key === 'player' ? a.player.localeCompare(b.player) : a[sort.key] - b[sort.key]
    return diff * sort.dir || a.rank - b.rank
  })
  const sortBy = (key: SortKey) => setSort((s) => s.key === key
    ? { key, dir: s.dir === 1 ? -1 : 1 }
    : { key, dir: key === 'score' || key === 'accuracy' ? -1 : 1 })
  const multiplier = (1 + Math.min(Math.max(0, hud.streak - 1), 20) * 0.025).toFixed(2)
  const rank = result ? rankFor(result) : null

  return (
    <div className="ss-page" id="kirsten-spidershot" data-testid="kirsten-spidershot"
      onPointerDownCapture={(e) => setTouchMode(e.pointerType === 'touch' || e.pointerType === 'pen')}
      onPointerMoveCapture={(e) => { if (e.pointerType === 'mouse' && touchMode) setTouchMode(false) }}>
      <div className="ss-header">
        <div>
          <div className="kicker">Kirsten&apos;s Profile Arcade · Aim Trainer</div>
          <h2>SPIDERSHOT</h2>
          <p className="ss-sub">Pop the center. Flick out. Snap back. Repeat.</p>
        </div>
        <div className="ss-controls">
          <button type="button" className="ss-btn" onClick={() => {
            const next = crosshair === 'cyan' ? 'green' : 'cyan'
            crossRef.current = next
            setCrosshair(next)
          }} aria-label={'Crosshair color: ' + crosshair + '. Change color'}>
            <span className={'ss-cross-icon ' + crosshair} aria-hidden="true">+</span> Crosshair
          </button>
          <button type="button" className="ss-btn" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound: Off' : 'Sound: On'}</button>
        </div>
      </div>

      <div className="ss-layout">
        <div className="ss-main">
          <div className="ss-toolbar">
            <div className="ss-modes" role="group" aria-label="Game mode">
              <button type="button" className={mode === 'classic' ? 'active' : ''} aria-pressed={mode === 'classic'} disabled={phase === 'playing' || submitting} onClick={() => reset('classic')}>60s Classic <span>RANKED</span></button>
              <button type="button" className={mode === 'practice' ? 'active' : ''} aria-pressed={mode === 'practice'} disabled={phase === 'playing' || submitting} onClick={() => reset('practice')}>30s Quick <span>PRACTICE</span></button>
            </div>
            <span className="ss-best">Local best <b>{best.toLocaleString()}</b></span>
          </div>

          <div className="ss-sens" data-testid="spidershot-sensitivity">
            <label className="ss-sens-field">
              <span>Valorant sensitivity</span>
              <input
                type="number" inputMode="decimal" min="0.1" max="2" step="any"
                value={sensText}
                disabled={phase === 'playing'}
                aria-invalid={sens === null}
                aria-describedby="ss-sens-help"
                data-testid="spidershot-sens-input"
                onChange={(e) => {
                  const value = e.target.value
                  setSensText(value)
                  const parsed = parseSens(value)
                  if (parsed !== null) {
                    sensRef.current = parsed
                    store(SENS_KEY, String(parsed))
                    setLockError('')
                  }
                }}
              />
            </label>
            <label className="ss-sens-field ss-dpi">
              <span>DPI <small>(optional)</small></span>
              <input
                type="number" inputMode="numeric" min="50" max="100000" step="any"
                value={dpiText} placeholder="DPI"
                disabled={phase === 'playing'}
                onChange={(e) => {
                  const value = e.target.value
                  setDpiText(value)
                  const parsed = parseDpi(value)
                  if (parsed !== null) store(DPI_KEY, String(parsed))
                  else if (value === '') store(DPI_KEY, '')
                }}
              />
            </label>
            <div className="ss-sens-info" id="ss-sens-help">
              {sens === null ? <span className="ss-sens-error">Enter a sensitivity from 0.1 to 2.0.</span> : (
                <span>
                  <b>Valorant sens {sens}</b>
                  {dpi !== null && <> · <b>{(360 / (sens * 0.07) / dpi * 2.54).toFixed(1)} cm/360</b></>}
                </span>
              )}
              <span className="ss-sens-desktop" hidden={touchMode}>{locked ? 'Aim locked · Esc to release' : '103° FOV · saved on this device'}</span>
              <span className="ss-sens-touch" hidden={!touchMode}>Mouse only · touch still uses direct taps</span>
            </div>
          </div>

          <div className="ss-stats" data-testid="spidershot-hud">
            <div><span>SCORE</span><b data-testid="ss-score">{hud.score.toLocaleString()}</b></div>
            <div className={phase === 'playing' && hud.remaining <= 10000 ? 'ss-urgent' : ''}><span>TIME</span><b data-testid="ss-time">{(hud.remaining / 1000).toFixed(1)}s</b></div>
            <div><span>ACC %</span><b data-testid="ss-acc">{hud.accuracy}%</b></div>
            <div><span>AVG TTK</span><b data-testid="ss-avg">{hud.avgMs ? hud.avgMs + 'ms' : '—'}</b></div>
            <div className="ss-streak"><span>STREAK</span><b data-testid="ss-streak">{hud.streak}</b></div>
          </div>

          <div className={'ss-stage' + (phase === 'finished' ? ' ss-stage-finished' : '')}>
            <canvas
              ref={canvasRef}
              className="ss-canvas"
              data-testid="spidershot-canvas"
              aria-label="Spidershot arena. Click or tap the red center orb to start, then alternate between cyan outer orbs and the red center orb."
              role="img"
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return
                e.preventDefault()
                if (e.pointerType === 'mouse') {
                  if (document.pointerLockElement !== e.currentTarget) {
                    lockAim()
                    return
                  }
                  shoot(pointerRef.current.x, pointerRef.current.y)
                  return
                }
                const rect = e.currentTarget.getBoundingClientRect()
                const x = e.clientX - rect.left, y = e.clientY - rect.top
                pointerRef.current = { x, y, visible: false }
                shoot(x, y)
              }}
              onPointerUp={() => { if (gameRef.current.phase === 'playing') unlockAudio() }}
              onPointerLeave={() => {
                if (document.pointerLockElement !== canvasRef.current) pointerRef.current.visible = false
              }}
              onContextMenu={(e) => e.preventDefault()}
              onDoubleClick={(e) => e.preventDefault()}
            />
            {phase !== 'finished' && (
              <div className="ss-ready">
                <div className="ss-desktop-hint" hidden={touchMode}>
                  {!locked ? (
                    <>
                      <strong>CLICK THE ARENA TO LOCK AIM</strong>
                      <span>{phase === 'playing' ? 'The round is still running. Relock to keep aiming.' : 'Then click the red center orb to start.'}</span>
                    </>
                  ) : phase === 'ready' ? (
                    <>
                      <strong>CLICK THE RED CENTER ORB TO START</strong>
                      <span>The {mode === 'classic' ? '60' : '30'}-second clock starts instantly. Esc releases aim.</span>
                    </>
                  ) : null}
                  {lockError && <span className="ss-sens-error" role="status">{lockError}</span>}
                </div>
                {phase === 'ready' && (
                  <div className="ss-touch-hint" hidden={!touchMode}>
                    <strong>TAP THE RED CENTER ORB</strong>
                    <span>The {mode === 'classic' ? '60' : '30'}-second clock starts instantly.</span>
                  </div>
                )}
              </div>
            )}
            {phase === 'finished' && (
              <div className="ss-ended">
                <span>TIME</span>
                <strong>{result?.score.toLocaleString()}</strong>
                <button type="button" className="ss-btn ss-primary" disabled={submitting} onClick={() => reset()}>Play again</button>
              </div>
            )}
          </div>
          <div className="ss-footer">
            <span><i className="ss-dot red" /> Center <i className="ss-dot cyan" /> Outer flick</span>
            <span data-testid="ss-shots">{hud.hits} hits · {hud.misses} misses</span>
            <span>Multiplier <b>×{multiplier}</b></span>
          </div>

          {result && rank && (
            <div className="ss-results" data-testid="spidershot-results">
              <div className="ss-result-head">
                <div>
                  <div className="kicker">{result.mode === 'classic' ? '60s Classic · Ranked' : '30s Quick · Practice'}</div>
                  <div className="ss-final">{result.score.toLocaleString()} <small>FINAL SCORE</small></div>
                </div>
                <div className="ss-rank" style={{ color: rank.color, borderColor: rank.color }}>{rank.name}</div>
              </div>
              <div className="ss-summary">
                <div><span>Hits</span><b>{result.hits}</b></div>
                <div><span>Misses</span><b>{result.misses}</b></div>
                <div><span>Accuracy</span><b>{result.accuracy}%</b></div>
                <div><span>Avg Reaction</span><b>{result.avgMs ? result.avgMs + 'ms' : '—'}</b></div>
                <div><span>Best Streak</span><b>{result.bestStreak}</b></div>
              </div>
              {result.mode === 'classic' ? (
                <div className="ss-post">
                  <h3>POST TO KIRSTEN&apos;S LIVE LEADERBOARD</h3>
                  <div className="ss-pills" role="group" aria-label="Choose your Stacker name">
                    {PLAYERS.map((name) => (
                      <button type="button" key={name} className={player === name ? 'active' : ''} aria-pressed={player === name} disabled={submitting || posted} onClick={() => setPlayer(name)}>{name}</button>
                    ))}
                  </div>
                  <div className="ss-result-actions">
                    <button type="button" className="ss-btn ss-primary" disabled={submitting || posted || result.hits < 1} onClick={() => void submit()}>
                      {submitting ? 'Posting…' : posted ? 'Posted ✓' : 'Post score as ' + player}
                    </button>
                    <button type="button" className="ss-btn" disabled={submitting} onClick={() => reset()}>Play again</button>
                  </div>
                  {result.hits < 1 && <p className="ss-sub">Hit at least one target after starting to post a score.</p>}
                  <p className="ss-message" role="status">{message}</p>
                </div>
              ) : (
                <div className="ss-post">
                  <p className="ss-sub">Practice rounds aren&apos;t posted. Switch to 60s Classic to get on the live leaderboard.</p>
                  <div className="ss-result-actions">
                    <button type="button" className="ss-btn ss-primary" onClick={() => reset('classic')}>Play 60s Classic</button>
                    <button type="button" className="ss-btn" onClick={() => reset('practice')}>Practice again</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <aside className="ss-board" data-testid="spidershot-leaderboard">
          <div className="ss-board-head">
            <div>
              <div className="kicker"><span className={'ss-live ' + boardState} />{boardState === 'live' ? 'Live' : boardState === 'loading' ? 'Loading' : 'Offline'} · 60s Classic</div>
              <h3>STACK LEADERBOARD</h3>
            </div>
            <button type="button" className="ss-btn ss-refresh" onClick={() => void refreshBoard()} aria-label="Refresh Spidershot leaderboard">↻</button>
          </div>
          <table>
            <thead>
              <tr>
                {([
                  ['rank', '#'], ['player', 'Player'], ['score', 'Score'], ['accuracy', 'Acc %'], ['avgMs', 'Avg ms'],
                ] as [SortKey, string][]).map(([key, label]) => (
                  <th key={key} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => sortBy(key)}>{label}{sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((e) => (
                <tr key={e.player} className={posted && e.player === player ? 'ss-selected' : ''}>
                  <td className="ss-place">{e.rank}</td>
                  <td>{e.player}</td>
                  <td className="ss-board-score">{e.score.toLocaleString()}</td>
                  <td>{e.accuracy}%</td>
                  <td>{e.avgMs}</td>
                </tr>
              ))}
              {!sorted.length && (
                <tr><td colSpan={5} className="ss-empty">{boardState === 'loading' ? 'Loading scores…' : boardState === 'offline' ? 'Leaderboard unavailable right now. Try refreshing.' : 'No scores yet. Set the first Stack record!'}</td></tr>
              )}
            </tbody>
          </table>
          <div className="ss-rules">
            <h4>HOW TO PLAY</h4>
            <p>Start on the red orb. Every center hit sends out a cyan orb; every cyan hit brings you back to center.</p>
            <p>Fast, accurate flicks build your streak multiplier, up to <b>×1.50</b>. A miss costs <b>100 points</b> and resets your streak.</p>
            <p>Only 60s Classic counts toward the leaderboard. Each Stacker&apos;s best run is saved.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}
