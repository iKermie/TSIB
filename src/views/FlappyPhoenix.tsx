import { useEffect, useRef, useState } from 'react'
import {
  loadLeaderboard,
  storeLeaderboardEntries,
  startLeaderboardRun,
  readSavedPlayer,
  savePlayer,
  shortBoardDate,
  type BoardEntry,
} from '../flappyLeaderboard'
import { BANK_ROSTER, fetchSession, getRememberChoice, scrubLegacySession, type BankSession } from '../stackmarketBank'
import { RememberBrowser, SessionActions } from '../components/RememberBrowser'
import { PendingScorePost } from '../components/PendingScorePost'
import { ArcadeBoard, postArcadeFlappy, useArcadeBoard } from '../components/ArcadeScores'
import { ArcadeCashBar, ArcadePayout, setArcadeSession } from '../components/ArcadeCash'

const BEST_KEY = 'stack-flappy-phoenix-best'
const RUNS_KEY = 'stack-flappy-phoenix-runs'
const RECENT_KEY = 'stack-flappy-phoenix-recent'
const MUTE_KEY = 'stack-flappy-phoenix-muted'

const W = 480
const H = 720
const GROUND = 86
const BIRD_X = 128
const BIRD_R = 18
const HIT_R = 13
const PIPE_W = 74
const FIXED_DT = 1 / 60
const GRAVITY = 1680
const FLAP_VY = -455
const MAX_FLAPS = 6000
const PREFETCH_MAX_AGE_MS = 20 * 60 * 1000

// Bit-exact Mulberry32 PRNG matching api_src/flappy-leaderboard.js
function createRng(seed: number) {
  let a = seed >>> 0
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomSeed() {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0] >>> 0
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

type Phase = 'ready' | 'playing' | 'dead'

interface Pipe {
  x: number
  gapY: number
  gap: number
  scored: boolean
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
}

interface Floater {
  x: number
  y: number
  life: number
}

interface RunRecord {
  score: number
  rank: string
  at: string
}

interface Hud {
  phase: Phase
  score: number
  best: number
  runs: number
  recent: RunRecord[]
  newBest: boolean
  muted: boolean
}

function rankFor(score: number) {
  return RANKS.find((rank) => score >= rank.min)?.name ?? 'Iron'
}

function readNumber(key: string) {
  const value = Number(localStorage.getItem(key) ?? '0')
  return Number.isFinite(value) ? value : 0
}

function readRecent(): RunRecord[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as RunRecord[]
    return Array.isArray(parsed) ? parsed.slice(0, 5) : []
  } catch {
    return []
  }
}

function gapFor(score: number) {
  return Math.max(146, 180 - score * 1.15)
}

function speedFor(score: number) {
  return Math.min(236, 158 + score * 2.1)
}

export function FlappyPhoenix({ embedded = false }: { embedded?: boolean } = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const armedRef = useRef(false)
  const embeddedRef = useRef(embedded)
  embeddedRef.current = embedded
  const flapRef = useRef<() => void>(() => {})
  const finishRef = useRef<(score: number) => void>(() => {})
  const consumeRunRef = useRef<() => { runToken: string | null; seed: number }>(() => ({ runToken: null, seed: randomSeed() }))
  const prefetchRunRef = useRef<() => void>(() => {})
  const playerRef = useRef('')
  const pendingRef = useRef(0)
  const postedRef = useRef(false)
  const prefetchedRunRef = useRef<{ runToken: string; seed: number; fetchedAt: number } | null>(null)
  const prefetchInFlightRef = useRef(false)
  const activeRunTokenRef = useRef<string | null>(null)
  const flapsRef = useRef<number[]>([])
  const sessionRef = useRef<BankSession | null>(null)
  const [player, setPlayer] = useState('')
  const [bankSession, setBankSession] = useState<BankSession | null>(null)
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [unlockId, setUnlockId] = useState<string>(BANK_ROSTER[0].id)
  const [unlockPin, setUnlockPin] = useState('')
  const [unlockError, setUnlockError] = useState('')
  const [unlockBusy, setUnlockBusy] = useState(false)
  const [board, setBoard] = useState<BoardEntry[]>([])
  const [boardMode, setBoardMode] = useState<'live' | 'local'>('local')
  const [boardBusy, setBoardBusy] = useState(false)
  const [postNote, setPostNote] = useState('')
  const [finishedRun, setFinishedRun] = useState<{ id: number; score: number; token: string | null; flaps: number[]; initialName: string } | null>(null)
  const arcadeBoard = useArcadeBoard('flappy')
  const [hud, setHud] = useState<Hud>(() => ({
    phase: 'ready',
    score: 0,
    best: 0,
    runs: 0,
    recent: [],
    newBest: false,
    muted: false,
  }))
  const hudRef = useRef(hud)
  hudRef.current = hud

  useEffect(() => {
    setHud((current) => ({
      ...current,
      best: readNumber(BEST_KEY),
      runs: readNumber(RUNS_KEY),
      recent: readRecent(),
      muted: localStorage.getItem(MUTE_KEY) === '1',
    }))
    let active = true
    const saved = readSavedPlayer()
    const savedPlayer = BANK_ROSTER.find((row) => row.name.toLowerCase() === saved.toLowerCase())
    if (savedPlayer) setUnlockId(savedPlayer.id)
    void fetchSession().then((session) => {
      if (!active || !session) return
      const sessionPlayer = BANK_ROSTER.find((row) => row.id === session.playerId)
      if (sessionPlayer) applySession(session)
    })
    void refreshBoard()
    return () => { active = false }
  }, [])

  const refreshBoard = async () => {
    setBoardBusy(true)
    const result = await loadLeaderboard()
    setBoard(result.entries)
    setBoardMode(result.live ? 'live' : 'local')
    setBoardBusy(false)
  }

  // Official posting is tied to an unlocked StackMarket bank session; anyone can still play.
  const prefetchRun = () => {
    const session = sessionRef.current
    if (!session || prefetchInFlightRef.current) return
    const existing = prefetchedRunRef.current
    if (existing && Date.now() - existing.fetchedAt < PREFETCH_MAX_AGE_MS) return
    prefetchInFlightRef.current = true
    void startLeaderboardRun().then((result) => {
      prefetchInFlightRef.current = false
      if (sessionRef.current !== session) return
      if (result.runToken && result.seed !== null) {
        prefetchedRunRef.current = { runToken: result.runToken, seed: result.seed, fetchedAt: Date.now() }
      } else if (result.needsBank) {
        dropSession()
      }
    })
  }

  function applySession(session: BankSession) {
    const rosterPlayer = BANK_ROSTER.find((row) => row.id === session.playerId)
    if (!rosterPlayer) return
    sessionRef.current = session
    setBankSession(session)
    setArcadeSession(session.playerId)
    setPlayer(rosterPlayer.name)
    playerRef.current = rosterPlayer.name
    setUnlockId(rosterPlayer.id)
    savePlayer(rosterPlayer.name)
    prefetchedRunRef.current = null
    prefetchRun()
  }

  const dropSession = () => {
    scrubLegacySession()
    sessionRef.current = null
    prefetchedRunRef.current = null
    activeRunTokenRef.current = null
    setBankSession(null)
    setArcadeSession(null)
  }

  const unlockBank = async () => {
    if (!/^\d{4}$/.test(unlockPin)) {
      setUnlockError('Enter your 4-digit PIN.')
      return
    }
    setUnlockBusy(true)
    setUnlockError('')
    try {
      const response = await fetch('/api/stackmarket-bank', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'unlock', playerId: unlockId, pin: unlockPin, remember: getRememberChoice() }),
      })
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: unknown } | null
      if (response.ok && data && data.ok === true) {
        scrubLegacySession()
        applySession({ playerId: unlockId })
        setUnlockOpen(false)
        setUnlockPin('')
      } else if (response.status === 409) {
        setUnlockError('That bank is not claimed yet — claim it in StackMarket with a code from Kermie.')
      } else if (response.status === 429) {
        setUnlockError((typeof data?.error === 'string' ? data.error : 'Too many PIN attempts. Try again later.'))
      } else if (response.status === 401) {
        setUnlockError('Wrong PIN — try again')
      } else {
        setUnlockError('Bank unavailable right now.')
      }
    } catch {
      setUnlockError('Bank unavailable right now.')
    }
    setUnlockBusy(false)
  }

  const consumeRun = () => {
    const cached = prefetchedRunRef.current
    prefetchedRunRef.current = null
    if (sessionRef.current && cached && Date.now() - cached.fetchedAt < PREFETCH_MAX_AGE_MS) {
      activeRunTokenRef.current = cached.runToken
      return { runToken: cached.runToken, seed: cached.seed }
    }
    activeRunTokenRef.current = null
    if (sessionRef.current) prefetchRun()
    return { runToken: null, seed: randomSeed() }
  }

  consumeRunRef.current = consumeRun
  prefetchRunRef.current = prefetchRun

  finishRef.current = (score: number) => {
    pendingRef.current = score
    postedRef.current = false
    setPostNote('')
    setFinishedRun(null)
    const token = activeRunTokenRef.current
    activeRunTokenRef.current = null
    setFinishedRun({
      id: Date.now(), score, token, flaps: flapsRef.current.slice(),
      initialName: sessionRef.current ? playerRef.current : '',
    })
    if (sessionRef.current) prefetchRun()
  }

  useEffect(() => {
    const canvas = canvasRef.current
    const stage = stageRef.current
    if (!canvas || !stage) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const phoenix = new Image()
    phoenix.src = '/agents/Phoenix_displayIcon.png'

    let audio: AudioContext | null = null
    const sound = (kind: 'flap' | 'score' | 'best' | 'crash') => {
      if (hudRef.current.muted) return
      audio ??= new AudioContext()
      if (audio.state === 'suspended') void audio.resume()
      const now = audio.currentTime
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.connect(gain)
      gain.connect(audio.destination)
      if (kind === 'flap') {
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(420, now)
        osc.frequency.exponentialRampToValueAtTime(180, now + 0.12)
        gain.gain.setValueAtTime(0.05, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
        osc.start(now)
        osc.stop(now + 0.15)
      } else if (kind === 'score') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(660, now)
        osc.frequency.setValueAtTime(880, now + 0.07)
        gain.gain.setValueAtTime(0.06, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
        osc.start(now)
        osc.stop(now + 0.17)
      } else if (kind === 'best') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(523, now)
        osc.frequency.setValueAtTime(659, now + 0.1)
        osc.frequency.setValueAtTime(784, now + 0.2)
        gain.gain.setValueAtTime(0.07, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42)
        osc.start(now)
        osc.stop(now + 0.44)
      } else {
        osc.type = 'square'
        osc.frequency.setValueAtTime(140, now)
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.22)
        gain.gain.setValueAtTime(0.07, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
        osc.start(now)
        osc.stop(now + 0.25)
      }
    }

    const game = {
      phase: 'ready' as Phase,
      y: H * 0.42,
      vy: 0,
      pipes: [] as Pipe[],
      particles: [] as Particle[],
      floaters: [] as Floater[],
      score: 0,
      spawn: 0,
      ground: 0,
      sky: 0,
      shake: 0,
      flash: 0,
      ring: 0,
      deadAt: 0,
      bob: 0,
      tick: 0,
      acc: 0,
      pendingFlap: false,
      rand: createRng(randomSeed()),
    }

    const publish = (patch: Partial<Hud>) => {
      setHud((current) => {
        const next = { ...current, ...patch }
        hudRef.current = next
        return next
      })
    }

    const burst = (x: number, y: number, count: number) => {
      for (let i = 0; i < count; i += 1) {
        game.particles.push({
          x,
          y,
          vx: -40 - Math.random() * 90,
          vy: (Math.random() - 0.5) * 80,
          life: 0.35 + Math.random() * 0.35,
          max: 0.7,
          size: 2 + Math.random() * 3,
        })
      }
    }

    const resetRun = () => {
      game.phase = 'ready'
      game.y = H * 0.42
      game.vy = 0
      game.pipes = []
      game.particles = []
      game.floaters = []
      game.score = 0
      game.spawn = 0
      game.shake = 0
      game.flash = 0
      game.ring = 0
      game.tick = 0
      game.acc = 0
      game.pendingFlap = false
      prefetchRunRef.current()
      publish({ phase: 'ready', score: 0, newBest: false })
    }

    const stepPhysics = () => {
      if (game.phase !== 'playing') return
      if (game.pendingFlap) {
        game.pendingFlap = false
        game.vy = FLAP_VY
        if (flapsRef.current.length < MAX_FLAPS) {
          flapsRef.current.push(game.tick)
        }
      }
      game.vy += GRAVITY * FIXED_DT
      game.y += game.vy * FIXED_DT
      game.spawn -= FIXED_DT
      if (game.spawn <= 0) {
        const gap = gapFor(game.score)
        const margin = 70
        game.pipes.push({
          x: W + 20,
          gapY: margin + gap / 2 + game.rand() * (H - GROUND - margin * 2 - gap),
          gap,
          scored: false,
        })
        game.spawn = 1.55 - Math.min(0.28, game.score * 0.008)
      }
      const speed = speedFor(game.score)
      for (const pipe of game.pipes) {
        pipe.x -= speed * FIXED_DT
        if (!pipe.scored && pipe.x + PIPE_W < BIRD_X) {
          pipe.scored = true
          game.score += 1
          game.ring = 1
          game.floaters.push({ x: BIRD_X + 28, y: game.y - 24, life: 1 })
          sound('score')
          publish({ score: game.score })
        }
      }
      game.pipes = game.pipes.filter((pipe) => pipe.x + PIPE_W > -20)
      game.tick += 1
      if (hits()) die()
    }

    const flap = () => {
      if (game.phase === 'dead') {
        if (performance.now() - game.deadAt < 350) return
        resetRun()
        return
      }
      if (game.phase === 'ready') {
        const run = consumeRunRef.current()
        game.phase = 'playing'
        game.y = H * 0.42
        game.vy = 0
        game.pipes = []
        game.score = 0
        game.spawn = 0
        game.tick = 0
        game.acc = 0
        game.rand = createRng(run.seed)
        flapsRef.current = []
        game.pendingFlap = true
        publish({ phase: 'playing', score: 0 })
        burst(BIRD_X - 8, game.y + 6, 7)
        sound('flap')
        stepPhysics()
        return
      }
      game.pendingFlap = true
      burst(BIRD_X - 8, game.y + 6, 7)
      sound('flap')
    }

    const die = () => {
      if (game.phase !== 'playing') return
      game.phase = 'dead'
      game.deadAt = performance.now()
      game.shake = 0.35
      game.flash = 0.28
      burst(BIRD_X, game.y, 22)
      sound('crash')
      const score = game.score
      const best = Math.max(hudRef.current.best, score)
      const newBest = score > hudRef.current.best && score > 0
      const runs = hudRef.current.runs + 1
      const recent = [{ score, rank: rankFor(score), at: new Date().toLocaleString() }, ...hudRef.current.recent].slice(0, 5)
      localStorage.setItem(BEST_KEY, String(best))
      localStorage.setItem(RUNS_KEY, String(runs))
      localStorage.setItem(RECENT_KEY, JSON.stringify(recent))
      if (newBest) sound('best')
      publish({ phase: 'dead', score, best, runs, recent, newBest })
      finishRef.current(score)
    }

    const hits = () => {
      if (game.y - HIT_R < 0 || game.y + HIT_R > H - GROUND) return true
      return game.pipes.some((pipe) => {
        const top = pipe.gapY - pipe.gap / 2
        const bot = pipe.gapY + pipe.gap / 2
        const nearX = Math.max(pipe.x, Math.min(BIRD_X, pipe.x + PIPE_W))
        const hitTop = Math.hypot(BIRD_X - nearX, game.y - Math.max(0, Math.min(game.y, top))) < HIT_R && game.y - HIT_R < top
        const hitBot = game.y + HIT_R > bot && Math.hypot(BIRD_X - nearX, game.y - Math.min(H, Math.max(game.y, bot))) < HIT_R
        const insideX = BIRD_X + HIT_R > pipe.x && BIRD_X - HIT_R < pipe.x + PIPE_W
        return insideX && (game.y - HIT_R < top || game.y + HIT_R > bot || hitTop || hitBot)
      })
    }

    const resize = () => {
      const css = Math.min(520, stage.clientWidth)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.style.width = `${css}px`
      canvas.style.height = `${css * (H / W)}px`
      canvas.width = Math.round(css * dpr)
      canvas.height = Math.round(css * (H / W) * dpr)
    }

    const drawPipe = (pipe: Pipe) => {
      const top = pipe.gapY - pipe.gap / 2
      const bot = pipe.gapY + pipe.gap / 2
      const drawColumn = (y: number, h: number, capAtBottom: boolean) => {
        const gradient = ctx.createLinearGradient(pipe.x, 0, pipe.x + PIPE_W, 0)
        gradient.addColorStop(0, '#5a1420')
        gradient.addColorStop(0.45, '#ff4655')
        gradient.addColorStop(1, '#7a1d28')
        ctx.fillStyle = gradient
        ctx.fillRect(pipe.x, y, PIPE_W, h)
        ctx.fillStyle = '#ffd73c'
        ctx.fillRect(pipe.x - 5, capAtBottom ? y + h - 16 : y, PIPE_W + 10, 16)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
        ctx.fillRect(pipe.x + 8, y, 6, h)
      }
      drawColumn(0, top, true)
      drawColumn(bot, H - GROUND - bot, false)
    }

    const drawBird = (tilt: number) => {
      ctx.save()
      ctx.translate(BIRD_X, game.y)
      ctx.rotate(tilt)
      ctx.beginPath()
      ctx.arc(0, 0, BIRD_R + 6, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 90, 40, 0.28)'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(0, 0, BIRD_R, 0, Math.PI * 2)
      ctx.fillStyle = '#2a1014'
      ctx.fill()
      ctx.strokeStyle = '#ffb347'
      ctx.lineWidth = 2
      ctx.stroke()
      if (phoenix.complete && phoenix.naturalWidth > 0) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(0, 0, BIRD_R - 2, 0, Math.PI * 2)
        ctx.clip()
        ctx.drawImage(phoenix, -BIRD_R + 1, -BIRD_R + 1, (BIRD_R - 1) * 2, (BIRD_R - 1) * 2)
        ctx.restore()
      } else {
        ctx.fillStyle = '#ff7a2f'
        ctx.beginPath()
        ctx.moveTo(-8, 4)
        ctx.quadraticCurveTo(0, -16, 12, 2)
        ctx.quadraticCurveTo(2, 10, -8, 4)
        ctx.fill()
      }
      ctx.restore()
    }

    const draw = () => {
      const dpr = canvas.width / Math.max(1, canvas.clientWidth)
      const scale = canvas.clientWidth / W
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0)
      ctx.save()
      if (game.shake > 0) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8)

      const sky = ctx.createLinearGradient(0, 0, 0, H)
      sky.addColorStop(0, '#1a0c12')
      sky.addColorStop(0.55, '#12090d')
      sky.addColorStop(1, '#09090b')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, W, H)

      ctx.strokeStyle = 'rgba(255, 70, 85, 0.08)'
      ctx.lineWidth = 1
      const gridShift = game.sky % 40
      for (let x = -40; x < W + 40; x += 40) {
        ctx.beginPath()
        ctx.moveTo(x - gridShift, 0)
        ctx.lineTo(x - gridShift, H)
        ctx.stroke()
      }
      for (let y = 0; y < H; y += 40) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(W, y)
        ctx.stroke()
      }

      ctx.fillStyle = '#1a1014'
      const skyline = game.sky * 0.35
      for (let i = 0; i < 9; i += 1) {
        const x = ((i * 70 - skyline) % (W + 70)) - 40
        const h = 70 + ((i * 37) % 90)
        ctx.fillRect(x, H - GROUND - h, 46, h)
        ctx.fillStyle = 'rgba(255, 215, 60, 0.18)'
        ctx.fillRect(x + 10, H - GROUND - h + 16, 6, 6)
        ctx.fillStyle = '#1a1014'
      }

      for (const pipe of game.pipes) drawPipe(pipe)

      for (const particle of game.particles) {
        ctx.globalAlpha = Math.max(0, particle.life / particle.max)
        ctx.fillStyle = particle.life > 0.3 ? '#ffd73c' : '#ff4655'
        ctx.beginPath()
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      if (game.ring > 0) {
        ctx.strokeStyle = `rgba(255, 215, 60, ${game.ring})`
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(BIRD_X, game.y, 28 + (1 - game.ring) * 18, 0, Math.PI * 2)
        ctx.stroke()
      }

      const tilt = game.phase === 'ready' ? Math.sin(game.bob) * 0.08 : Math.max(-0.45, Math.min(0.7, game.vy / 700))
      drawBird(tilt)

      for (const floater of game.floaters) {
        ctx.globalAlpha = Math.max(0, floater.life)
        ctx.fillStyle = '#ffd73c'
        ctx.font = '700 28px Oswald, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('+1', floater.x, floater.y)
      }
      ctx.globalAlpha = 1

      ctx.fillStyle = '#161016'
      ctx.fillRect(0, H - GROUND, W, GROUND)
      ctx.fillStyle = '#ff4655'
      ctx.fillRect(0, H - GROUND, W, 4)
      ctx.fillStyle = '#2a1a1e'
      for (let x = -((game.ground) % 36); x < W; x += 36) ctx.fillRect(x, H - GROUND + 18, 18, 6)

      if (game.phase === 'playing' || game.phase === 'dead') {
        ctx.fillStyle = '#f4eee6'
        ctx.font = '700 64px Oswald, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(String(game.score), W / 2, 86)
      }

      if (game.flash > 0) {
        ctx.fillStyle = `rgba(255, 180, 70, ${game.flash})`
        ctx.fillRect(0, 0, W, H)
      }
      ctx.restore()
    }

    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      game.bob += dt * 3
      game.sky += dt * 28
      game.ground += dt * (game.phase === 'playing' ? speedFor(game.score) : 40)
      game.shake = Math.max(0, game.shake - dt)
      game.flash = Math.max(0, game.flash - dt)
      game.ring = Math.max(0, game.ring - dt * 2.4)

      if (game.phase === 'ready') {
        game.y = H * 0.42 + Math.sin(game.bob) * 8
      }

      if (game.phase === 'playing') {
        game.acc += dt
        while (game.acc >= FIXED_DT && game.phase === 'playing') {
          stepPhysics()
          game.acc -= FIXED_DT
        }
        if (Math.random() < 0.4) burst(BIRD_X - 10, game.y + 8, 1)
      }

      for (const particle of game.particles) {
        particle.life -= dt
        particle.x += particle.vx * dt
        particle.y += particle.vy * dt
      }
      game.particles = game.particles.filter((particle) => particle.life > 0)
      for (const floater of game.floaters) {
        floater.life -= dt * 1.4
        floater.y -= 28 * dt
      }
      game.floaters = game.floaters.filter((floater) => floater.life > 0)

      draw()
      frame = requestAnimationFrame(tick)
    }

    const onKey = (event: KeyboardEvent) => {
      // Embedded on a profile page: only take Space/ArrowUp/W once the player has clicked or
      // tapped the game, so scrolling the profile is never hijacked.
      if (embeddedRef.current && !armedRef.current) return
      if ((event.target as HTMLElement).closest('input, textarea, select, .asc-payout, .asc-bar')) return
      if (event.code !== 'Space' && event.code !== 'ArrowUp' && event.key !== 'w' && event.key !== 'W') return
      event.preventDefault()
      if (event.repeat) return
      flap()
    }
    const onPointer = (event: PointerEvent) => {
      armedRef.current = true
      if ((event.target as HTMLElement).closest('button, input, .flappy-picker, .flappy-post')) return
      event.preventDefault()
      flap()
    }

    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(stage)
    window.addEventListener('keydown', onKey)
    stage.addEventListener('pointerdown', onPointer)
    frame = requestAnimationFrame(tick)

    flapRef.current = () => flap()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('keydown', onKey)
      stage.removeEventListener('pointerdown', onPointer)
      void audio?.close()
    }
  }, [])

  const toggleMute = () => {
    setHud((current) => {
      const muted = !current.muted
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
      const next = { ...current, muted }
      hudRef.current = next
      return next
    })
  }

  return (
    <div className="flappy-page">
      <div className="flappy-hud">
        <div>
          <div className="kicker">Arcade · Coach Sully approved</div>
          <h2>Flappy Phoenix</h2>
        </div>
        <div className="flappy-chips">
          <span className="flappy-chip">Best <b>{hud.best}</b></span>
          <span className="flappy-chip">Runs <b>{hud.runs}</b></span>
          <button className="ghost" type="button" onClick={toggleMute}>{hud.muted ? 'Muted' : 'Sound On'}</button>
        </div>
      </div>

      <BankPost
        name={player}
        unlocked={Boolean(bankSession)}
        open={unlockOpen}
        pickId={unlockId}
        pin={unlockPin}
        error={unlockError}
        busy={unlockBusy}
        onOpen={() => setUnlockOpen(true)}
        onPick={(id) => {
          setUnlockId(id)
          setUnlockError('')
        }}
        onPin={setUnlockPin}
        onUnlock={() => void unlockBank()}
        onSignOut={dropSession}
      />
      <ArcadeCashBar game="flappy" external onSignIn={() => setUnlockOpen(true)} />
      {finishedRun && finishedRun.token && bankSession && (
        <ArcadePayout key={finishedRun.id} game="flappy"
          getToken={async () => finishedRun.token}
          run={{ score: finishedRun.score, flaps: finishedRun.flaps.slice(0, 6000) }}
          onPaid={(paid) => {
            if (Array.isArray(paid.entries)) { setBoard(storeLeaderboardEntries(paid.entries)); setBoardMode('live') }
            setPostNote('+' + (paid.payout || 0).toLocaleString('en-US') + ' SC' + (paid.pbBonus ? ' · PB +' + paid.pbBonus : '') + (paid.topBonus ? ' · #1 +' + paid.topBonus : ''))
          }} />
      )}

      <div className="flappy-layout">
        <div className="flappy-stage" ref={stageRef}>
          <canvas ref={canvasRef} aria-label="Flappy Phoenix game" />
          {hud.phase === 'ready' && (
            <div className="flappy-overlay">
              <p>Tap or press Space to fly</p>
              <p className="muted">Personal best {hud.best}</p>
            </div>
          )}
          {hud.phase === 'dead' && (
            <div
              className="flappy-overlay flappy-over"
              onPointerDown={(event) => {
                if ((event.target as HTMLElement).closest('button, input, .flappy-picker, .flappy-post')) return
                flapRef.current()
              }}
            >
              <div className="kicker">Flashed!</div>
              <h3>Run it back</h3>
              <div className="flappy-result">
                <span>Score <b>{hud.score}</b></span>
                <span>Best <b>{hud.best}</b></span>
              </div>
              {hud.newBest && <div className="flappy-newbest">New best!</div>}
              <div className="flappy-medal">{rankFor(hud.score)}</div>
              {postNote && <div className={finishedRun?.token && bankSession ? 'asc-flappy' : 'flappy-postnote'}>{postNote}</div>}
              {!postNote && finishedRun?.token && bankSession && <div className="flappy-postnote">Banking your SC above</div>}
              {bankSession && finishedRun && !finishedRun.token && <div className="flappy-postnote">Practice run: the next flight will earn SC</div>}
              {!bankSession && <div className="flappy-postnote" data-testid="flappy-sc-signedout">Sign in to earn SC</div>}
              {hud.score >= 1 && !bankSession && (
                <div className="flappy-post">
                  <button className="ghost" type="button" onClick={() => setUnlockOpen(true)}>Unlock bank to post</button>
                </div>
              )}
              <button className="solid" type="button" onClick={() => flapRef.current()}>Run it back</button>
            </div>
          )}
        </div>

        <aside className="flappy-side">
          {hud.phase === 'dead' && finishedRun && !(finishedRun.token && bankSession) && (
            <PendingScorePost key={finishedRun.id} title="Post to the live Flappy Phoenix leaderboard"
              initialName={finishedRun.initialName} testId="flappy-end-picker"
              onPost={async (name) => {
                const run = finishedRun
                const result = await postArcadeFlappy(name, run.score)
                if (result.ok) {
                  setPostNote(result.message)
                  void arcadeBoard.refresh()
                }
                return result
              }} />
          )}
          <section className="panel flappy-board">
            <div className="flappy-board-head">
              <div>
                <div className="kicker">Broadcast</div>
                <h3>Flappy Phoenix Leaderboard</h3>
              </div>
              <div className="flappy-board-tools">
                <span className={boardMode === 'live' ? 'flappy-live on' : 'flappy-live'}>{boardMode === 'live' ? 'Live' : 'Local'}</span>
                <button className="ghost" type="button" onClick={() => void refreshBoard()} disabled={boardBusy}>Refresh</button>
              </div>
            </div>
            {board.length === 0 ? (
              <p className="muted">No flights posted yet — set the #1 score.</p>
            ) : (
              <ol className="flappy-board-list">
                {board.map((entry, index) => {
                  const place = index + 1
                  const mine = player && entry.player.toLowerCase() === player.toLowerCase()
                  return (
                    <li key={entry.id} className={`place-${Math.min(place, 4)}${mine ? ' mine' : ''}`}>
                      <span className="flappy-place">{place === 1 ? '♛' : ''}#{place}</span>
                      <b>{entry.player}</b>
                      <strong>{entry.score}</strong>
                      <span className="flappy-tier">{entry.rank}</span>
                      <span className="muted">{shortBoardDate(entry.updatedAt)}</span>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
          <section className="panel">
            <div className="kicker">Last 5 flights</div>
            <h3>Recent runs</h3>
            {hud.recent.length === 0 ? <p className="muted">No runs yet. Fly the gap.</p> : (
              <ul className="flappy-recent">
                {hud.recent.map((run) => (
                  <li key={`${run.at}-${run.score}`}>
                    <b>{run.score}</b>
                    <span>{run.rank}</span>
                    <span className="muted">{run.at}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <ArcadeBoard game="flappy" board={arcadeBoard} />
        </aside>
      </div>
    </div>
  )
}

function BankPost({
  name,
  unlocked,
  open,
  pickId,
  pin,
  error,
  busy,
  onOpen,
  onPick,
  onPin,
  onUnlock,
  onSignOut,
}: {
  name: string
  unlocked: boolean
  open: boolean
  pickId: string
  pin: string
  error: string
  busy: boolean
  onOpen: () => void
  onPick: (id: string) => void
  onPin: (value: string) => void
  onUnlock: () => void
  onSignOut: () => void
}) {
  if (unlocked) {
    return (
      <div className="flappy-picker flappy-bank">
        <div className="flappy-bank-row">
          <span className="kicker">Live board</span>
          <span>Posting as <b>{name}</b> · StackMarket bank unlocked</span>
          <SessionActions onSignedOut={onSignOut} />
        </div>
      </div>
    )
  }
  return (
    <div className="flappy-picker flappy-bank">
      <div className="flappy-bank-row">
        <span className="kicker">Playing for fun</span>
        <span className="muted">Pick your name when the game ends to post to the Flappy Phoenix arcade leaderboard, or unlock your StackMarket bank to post to the official leaderboard.</span>
        {!open && <button className="ghost" type="button" onClick={onOpen}>Unlock to post</button>}
      </div>
      {open && (
        <form
          className="flappy-picks"
          onSubmit={(event) => {
            event.preventDefault()
            onUnlock()
          }}
        >
          {BANK_ROSTER.map((row) => (
            <button key={row.id} className={pickId === row.id ? 'chip on' : 'chip'} type="button" onClick={() => onPick(row.id)}>
              {row.name}
            </button>
          ))}
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={pin}
            placeholder="PIN"
            aria-label="StackMarket PIN"
            onChange={(event) => onPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          <button className="solid" type="submit" disabled={busy || pin.length !== 4}>{busy ? 'Unlocking…' : 'Unlock'}</button>
          <RememberBrowser disabled={busy} />
          {error && <span className="flappy-bank-error">{error}</span>}
        </form>
      )}
    </div>
  )
}
