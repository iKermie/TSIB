import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  COLORS, HEAD, MARGIN, POCKETS, R, TH, TW, advance, canPlace, chooseComputerShot,
  legalTargets, newPoolGame, onEight, placeCue, poolScore, remaining, shoot, trace,
} from '../lib/poolEngine'
import type { Difficulty, Player, PoolGame } from '../lib/poolEngine'
import './KirstenPool.css'
import { ArcadeBoard, ArcadePost, startArcadeRun, useArcadeBoard } from './ArcadeScores'
import { ArcadeCashBar } from './ArcadeCash'

const RECORD_KEY = 'stack-pool-record-v1'
const SAVE_KEY = 'stack-pool-game-v1'
const MUTE_KEY = 'stack-pool-mute-v1'

type LocalRecord = { wins: number; losses: number; streak: number; best: number }
type Gesture = {
  id: number
  kind: 'aim' | 'place' | 'pull'
  startAlong: number
  pulled: number
  previousPower: number
}

function loadRecord(): LocalRecord {
  try {
    const v = JSON.parse(localStorage.getItem(RECORD_KEY) || 'null')
    if (v && [v.wins, v.losses, v.streak, v.best].every((n) => Number.isInteger(n) && n >= 0)) return v
  } catch { /* Storage may be unavailable. */ }
  return { wins: 0, losses: 0, streak: 0, best: 0 }
}

function loadGame(): PoolGame {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') as PoolGame | null
    if (v && Array.isArray(v.balls) && v.balls.length === 16 &&
      v.balls.every((b, i) => b.id === i && Number.isFinite(b.x) && Number.isFinite(b.y) && typeof b.pocketed === 'boolean') &&
      (v.turn === 0 || v.turn === 1) && Array.isArray(v.groups) && v.groups.length === 2 &&
      Array.isArray(v.shots) && (v.difficulty === 'easy' || v.difficulty === 'normal') &&
      v.winner === null && !v.balls[0].pocketed) {
      return { ...v, shot: null, soundEvents: [], balls: v.balls.map((b) => ({ ...b, vx: 0, vy: 0 })) }
    }
  } catch { /* Start a fresh game. */ }
  return newPoolGame()
}

function saveGame(g: PoolGame) {
  try {
    if (g.winner !== null) localStorage.removeItem(SAVE_KEY)
    else if (!g.shot) localStorage.setItem(SAVE_KEY, JSON.stringify({ ...g, soundEvents: [] }))
  } catch { /* Storage may be unavailable. */ }
}

function pocketName(i: number, vertical: boolean): string {
  if (!vertical) return POCKETS[i].name
  // Portrait view: the break starts at the bottom and the rack is toward the top.
  return ['Bottom left', 'Middle left', 'Top left', 'Bottom right', 'Middle right', 'Top right'][i]
}

function MiniBall({ id, gone = false }: { id: number; gone?: boolean }) {
  const color = COLORS[id]
  return (
    <span
      className={'kp-mini' + (gone ? ' gone' : '') + (id > 8 ? ' stripe' : '')}
      style={{ background: id > 8 ? 'linear-gradient(to bottom, #f4eee6 0 25%, ' + color + ' 25% 75%, #f4eee6 75%)' : color }}
      aria-hidden="true"
    >
      <i>{id}</i>
    </span>
  )
}

export function KirstenPool() {
  const gameRef = useRef<PoolGame | null>(null)
  if (!gameRef.current) gameRef.current = loadGame()
  const [, setVersion] = useState(0)
  const sync = useCallback(() => {
    dirtyRef.current = true
    setVersion((v) => v + 1)
  }, [])
  const g = gameRef.current
  const board = useArcadeBoard('pool')
  const tokenRef = useRef<{ game: PoolGame; promise: Promise<string | null> } | null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const dirtyRef = useRef(true)
  const verticalRef = useRef(false)
  const [vertical, setVertical] = useState(false)
  const angleRef = useRef(0)
  const initialPower = g.breaking ? 100 : 50
  const powerRef = useRef(initialPower)
  const humanPowerRef = useRef(initialPower)
  const [power, setPowerState] = useState(initialPower)
  const [placing, setPlacing] = useState(false)
  const placingRef = useRef(false)
  const [record, setRecord] = useState<LocalRecord>(loadRecord)
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem(MUTE_KEY) !== '0' } catch { return true }
  })
  const mutedRef = useRef(muted)
  const audioRef = useRef<AudioContext | null>(null)
  const lastSoundRef = useRef(0)
  const gestureRef = useRef<Gesture | null>(null)
  const hoverRef = useRef<{ x: number; y: number } | null>(null)
  const [gameId, setGameId] = useState(0)

  const setPower = (value: number, remember = true) => {
    const v = Math.max(1, Math.min(100, Math.round(value)))
    powerRef.current = v
    if (remember) humanPowerRef.current = v
    setPowerState(v)
    dirtyRef.current = true
  }
  const setPlacement = (value: boolean) => {
    placingRef.current = value
    setPlacing(value)
    hoverRef.current = null
    dirtyRef.current = true
  }

  const humanTurn = g.turn === 0 && !g.shot && g.winner === null

  const playSounds = useCallback(() => {
    const game = gameRef.current!
    const events = game.soundEvents
    if (!events.length) return
    const strength = Math.max(...events)
    events.length = 0
    if (mutedRef.current) return
    const ctx = audioRef.current
    if (!ctx || ctx.state !== 'running') return
    const now = ctx.currentTime
    if (now - lastSoundRef.current < 0.025) return
    lastSoundRef.current = now
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(850 + strength * 500, now)
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.045)
    gain.gain.setValueAtTime(0.015 + strength * 0.09, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.065)
  }, [])

  const unlockAudio = () => {
    if (mutedRef.current) return
    try {
      if (!audioRef.current) audioRef.current = new AudioContext()
      if (audioRef.current.state === 'suspended') void audioRef.current.resume()
    } catch { /* Audio is optional. */ }
  }

  const toggleMute = () => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    try { localStorage.setItem(MUTE_KEY, next ? '1' : '0') } catch { /* ignore */ }
    if (!next) {
      try {
        if (!audioRef.current) audioRef.current = new AudioContext()
        void audioRef.current.resume()
      } catch { /* ignore */ }
    }
  }

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const game = gameRef.current
    if (!canvas || !game) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const vert = verticalRef.current
    const fw = vert ? TH + 2 * MARGIN : TW + 2 * MARGIN
    const fh = vert ? TW + 2 * MARGIN : TH + 2 * MARGIN
    const scale = canvas.width / fw
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(scale, 0, 0, canvas.height / fh, 0, 0)

    // Wooden outer frame and dark inner rail.
    const frame = ctx.createLinearGradient(0, 0, fw, fh)
    frame.addColorStop(0, '#3b2925')
    frame.addColorStop(0.5, '#211b1c')
    frame.addColorStop(1, '#342621')
    ctx.fillStyle = frame
    ctx.fillRect(0, 0, fw, fh)

    if (vert) ctx.transform(0, -1, 1, 0, MARGIN, TW + MARGIN)
    else ctx.translate(MARGIN, MARGIN)

    ctx.fillStyle = '#101216'
    ctx.fillRect(-22, -22, TW + 44, TH + 44)

    const felt = ctx.createRadialGradient(TW / 2, TH / 2, 40, TW / 2, TH / 2, 620)
    felt.addColorStop(0, '#137d70')
    felt.addColorStop(0.65, '#0d665d')
    felt.addColorStop(1, '#084b46')
    ctx.fillStyle = felt
    ctx.fillRect(-12, -12, TW + 24, TH + 24)

    // Cushions, broken at each pocket.
    ctx.fillStyle = '#07564e'
    ctx.strokeStyle = 'rgba(255,255,255,.10)'
    ctx.lineWidth = 1.5
    const cushion = (x: number, y: number, w: number, h: number) => {
      ctx.fillRect(x, y, w, h)
      ctx.strokeRect(x, y, w, h)
    }
    cushion(26, -13, TW / 2 - 48, 13)
    cushion(TW / 2 + 22, -13, TW / 2 - 48, 13)
    cushion(26, TH, TW / 2 - 48, 13)
    cushion(TW / 2 + 22, TH, TW / 2 - 48, 13)
    cushion(-13, 26, 13, TH - 52)
    cushion(TW, 26, 13, TH - 52)

    ctx.strokeStyle = 'rgba(244,238,230,.16)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(HEAD, 0)
    ctx.lineTo(HEAD, TH)
    ctx.stroke()
    ctx.fillStyle = 'rgba(244,238,230,.3)'
    for (const x of [HEAD, 720]) {
      ctx.beginPath(); ctx.arc(x, TH / 2, 3, 0, Math.PI * 2); ctx.fill()
    }

    // Rail sights.
    ctx.fillStyle = '#d8cbb7'
    for (let i = 1; i < 8; i++) {
      if (i === 4) continue
      for (const y of [-31, TH + 31]) {
        const x = i * TW / 8
        ctx.beginPath()
        ctx.moveTo(x, y - 4); ctx.lineTo(x + 3, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 3, y)
        ctx.closePath(); ctx.fill()
      }
    }
    for (let i = 1; i < 4; i++) {
      for (const x of [-31, TW + 31]) {
        const y = i * TH / 4
        ctx.beginPath()
        ctx.moveTo(x, y - 3); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 3); ctx.lineTo(x - 4, y)
        ctx.closePath(); ctx.fill()
      }
    }

    const calling = game.winner === null && onEight(game, game.turn)
    POCKETS.forEach((p, i) => {
      ctx.fillStyle = '#050506'
      ctx.strokeStyle = '#51443b'
      ctx.lineWidth = 4
      ctx.beginPath(); ctx.arc(p.x, p.y, i === 1 || i === 4 ? 25 : 28, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      if (calling) {
        const selected = game.called === i
        ctx.strokeStyle = selected ? '#22d3ee' : 'rgba(244,238,230,.65)'
        ctx.lineWidth = selected ? 5 : 2
        ctx.beginPath(); ctx.arc(p.x, p.y, 31, 0, Math.PI * 2); ctx.stroke()
        ctx.save()
        ctx.translate(p.x, p.y)
        if (vert) ctx.rotate(Math.PI / 2)
        ctx.fillStyle = selected ? '#67e8f9' : '#f4eee6'
        ctx.font = '700 18px Barlow Condensed, sans-serif'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(String.fromCharCode(65 + i), 0, 1)
        ctx.restore()
      }
    })

    const cue = game.balls[0]
    const aiming = !game.shot && game.winner === null && !cue.pocketed
    const angle = angleRef.current
    const dx = Math.cos(angle), dy = Math.sin(angle)

    if (aiming && !placingRef.current) {
      const hit = trace(game, angle)
      const legal = !hit.ball || legalTargets(game).includes(hit.ball.id)
      const color = game.turn === 1 ? '#ffb454' : legal ? 'rgba(244,238,230,.9)' : '#ff4655'
      ctx.save()
      ctx.strokeStyle = color
      ctx.lineWidth = vert ? 2.6 : 2
      ctx.setLineDash([10, 8])
      ctx.beginPath(); ctx.moveTo(cue.x + dx * R, cue.y + dy * R); ctx.lineTo(hit.x, hit.y); ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath(); ctx.arc(hit.x, hit.y, R, 0, Math.PI * 2); ctx.stroke()

      if (hit.ball) {
        const b = hit.ball
        const len = Math.hypot(b.x - hit.x, b.y - hit.y) || 1
        const nx = (b.x - hit.x) / len, ny = (b.y - hit.y) / len
        ctx.strokeStyle = legal ? '#67e8f9' : '#ff4655'
        ctx.lineWidth = vert ? 3 : 2.5
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + nx * 115, b.y + ny * 115); ctx.stroke()

        const dot = dx * nx + dy * ny
        let tx = dx - dot * nx, ty = dy - dot * ny
        const tl = Math.hypot(tx, ty)
        if (tl > 0.08) {
          tx /= tl; ty /= tl
          ctx.strokeStyle = 'rgba(244,238,230,.4)'
          ctx.lineWidth = 1.5
          ctx.beginPath(); ctx.moveTo(hit.x, hit.y); ctx.lineTo(hit.x + tx * 65 * tl, hit.y + ty * 65 * tl); ctx.stroke()
        }
      } else {
        let rx = dx, ry = dy
        if (hit.x <= R + 0.5 || hit.x >= TW - R - 0.5) rx = -rx
        if (hit.y <= R + 0.5 || hit.y >= TH - R - 0.5) ry = -ry
        ctx.strokeStyle = 'rgba(244,238,230,.35)'
        ctx.setLineDash([6, 8])
        ctx.beginPath(); ctx.moveTo(hit.x, hit.y); ctx.lineTo(hit.x + rx * 100, hit.y + ry * 100); ctx.stroke()
      }
      ctx.restore()
    }

    const targets = legalTargets(game)
    for (const b of game.balls) {
      if (b.pocketed) continue
      ctx.save()
      ctx.fillStyle = 'rgba(0,0,0,.32)'
      ctx.beginPath(); ctx.ellipse(b.x + 2, b.y + 3, R + 0.5, R + 0.5, 0, 0, Math.PI * 2); ctx.fill()

      ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2)
      ctx.fillStyle = b.id > 8 ? '#f4eee6' : COLORS[b.id]
      ctx.fill()
      ctx.save()
      ctx.clip()
      if (b.id > 8) {
        ctx.fillStyle = COLORS[b.id]
        ctx.fillRect(b.x - R, b.y - R * 0.58, R * 2, R * 1.16)
      }
      const shade = ctx.createRadialGradient(b.x - 4, b.y - 4, 1, b.x, b.y, R + 1)
      shade.addColorStop(0, 'rgba(255,255,255,.48)')
      shade.addColorStop(0.35, 'rgba(255,255,255,.05)')
      shade.addColorStop(1, 'rgba(0,0,0,.38)')
      ctx.fillStyle = shade
      ctx.fillRect(b.x - R, b.y - R, R * 2, R * 2)
      ctx.restore()

      if (b.id !== 0) {
        ctx.fillStyle = '#fffaf0'
        ctx.beginPath(); ctx.arc(b.x, b.y, 6.2, 0, Math.PI * 2); ctx.fill()
        ctx.translate(b.x, b.y)
        if (vert) ctx.rotate(Math.PI / 2)
        ctx.fillStyle = '#111116'
        ctx.font = '700 ' + (b.id >= 10 ? 8.5 : 10) + 'px Barlow Condensed, sans-serif'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(String(b.id), 0, 0.5)
      }
      ctx.restore()

      if (game.winner === null && !game.shot && game.groups[game.turn] && targets.includes(b.id)) {
        ctx.strokeStyle = game.turn === 0 ? 'rgba(103,232,249,.65)' : 'rgba(255,180,84,.65)'
        ctx.lineWidth = 1.5
        ctx.beginPath(); ctx.arc(b.x, b.y, R + 3, 0, Math.PI * 2); ctx.stroke()
      }
    }

    if (game.ballInHand && !game.shot && game.winner === null && !cue.pocketed) {
      ctx.strokeStyle = '#22d3ee'
      ctx.lineWidth = 2
      ctx.setLineDash([4, 4])
      ctx.beginPath(); ctx.arc(cue.x, cue.y, R + 7, 0, Math.PI * 2); ctx.stroke()
      ctx.setLineDash([])
    }

    const hover = hoverRef.current
    if (placingRef.current && hover && game.turn === 0) {
      const ok = canPlace(game, hover.x, hover.y)
      ctx.fillStyle = ok ? 'rgba(244,238,230,.65)' : 'rgba(255,70,85,.65)'
      ctx.beginPath(); ctx.arc(hover.x, hover.y, R, 0, Math.PI * 2); ctx.fill()
    }

    if (aiming && !placingRef.current) {
      const pull = 12 + powerRef.current * 0.48
      const start = R + pull
      const end = start + 300
      ctx.save()
      ctx.lineCap = 'round'
      ctx.strokeStyle = 'rgba(0,0,0,.3)'
      ctx.lineWidth = 10
      ctx.beginPath()
      ctx.moveTo(cue.x - dx * start + 3, cue.y - dy * start + 5)
      ctx.lineTo(cue.x - dx * end + 3, cue.y - dy * end + 5)
      ctx.stroke()

      const segment = (a: number, b: number, color: string, width: number) => {
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.beginPath()
        ctx.moveTo(cue.x - dx * a, cue.y - dy * a)
        ctx.lineTo(cue.x - dx * b, cue.y - dy * b)
        ctx.stroke()
      }
      ctx.lineCap = 'butt'
      segment(start, start + 170, '#e8d3ad', 5)
      segment(start + 170, end, '#a96d3d', 8)
      segment(start + 235, end, '#17171c', 9)
      segment(start + 230, start + 235, '#ff4655', 9)
      segment(start, start + 5, '#67e8f9', 5)
      ctx.restore()
    }
  }, [])

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    const root = wrap?.parentElement
    const probe = viewportRef.current
    if (!wrap || !canvas || !root || !probe) return
    let frame = 0
    const resize = () => {
      const width = wrap.clientWidth
      if (!width) return
      const vert = width < 600
      verticalRef.current = vert
      setVertical(vert)
      const fw = vert ? TH + 2 * MARGIN : TW + 2 * MARGIN
      const fh = vert ? TW + 2 * MARGIN : TH + 2 * MARGIN
      let cssWidth = vert ? Math.min(width, 420) : width
      const panel = root.querySelector<HTMLElement>(':scope > .kp-panel')
      if (panel) {
        const panelRect = panel.getBoundingClientRect()
        const rects = Array.from(root.children)
          .filter((child) => child !== probe)
          .map((child) => child.getBoundingClientRect())
          .filter((rect) => rect.height > 0 && rect.bottom <= panelRect.bottom + 1)
        const top = rects.length ? Math.min(...rects.map((rect) => rect.top)) : panelRect.top
        // Use the page's starting position so scrolling never changes the table size unnecessarily.
        const documentTop = top + window.scrollY
        const viewportHeight = probe.getBoundingClientRect().height || window.innerHeight
        const safeBottom = parseFloat(getComputedStyle(probe).paddingBottom) || 0
        const overhead = panelRect.bottom - top - wrap.getBoundingClientRect().height
        const availableHeight = Math.max(100, viewportHeight - documentTop - overhead - 8 - safeBottom)
        cssWidth = Math.min(cssWidth, availableHeight * fw / fh)
      }
      cssWidth = Math.floor(cssWidth * 100) / 100
      const cssHeight = cssWidth * fh / fw
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      canvas.style.width = cssWidth + 'px'
      canvas.style.height = cssHeight + 'px'
      const pixelWidth = Math.round(cssWidth * dpr)
      const pixelHeight = Math.round(cssHeight * dpr)
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight
      draw()
    }
    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        resize()
      })
    }
    resize()
    const observer = new ResizeObserver(schedule)
    observer.observe(wrap)
    observer.observe(root)
    observer.observe(probe)
    const topbar = document.querySelector('.topbar')
    const shell = document.querySelector('.app-shell')
    if (topbar) observer.observe(topbar)
    if (shell) observer.observe(shell)
    const mutations = new MutationObserver(schedule)
    mutations.observe(root, { childList: true, subtree: true, characterData: true })
    const preventScroll = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault()
    }
    canvas.addEventListener('touchmove', preventScroll, { passive: false })
    window.addEventListener('resize', schedule)
    window.addEventListener('orientationchange', schedule)
    window.addEventListener('pageshow', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      mutations.disconnect()
      canvas.removeEventListener('touchmove', preventScroll)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('orientationchange', schedule)
      window.removeEventListener('pageshow', schedule)
      window.visualViewport?.removeEventListener('resize', schedule)
    }
  }, [draw])

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      const game = gameRef.current!
      if (game.shot) {
        // Slightly faster than real time keeps turns moving without hiding the action.
        const ended = advance(game, dt * 1.35)
        playSounds()
        dirtyRef.current = true
        if (ended) {
          if (game.winner !== null) {
            const winner = game.winner
            setRecord((prev) => {
              const streak = winner === 0 ? prev.streak + 1 : 0
              const next = {
                wins: prev.wins + (winner === 0 ? 1 : 0),
                losses: prev.losses + (winner === 1 ? 1 : 0),
                streak,
                best: Math.max(prev.best, streak),
              }
              try { localStorage.setItem(RECORD_KEY, JSON.stringify(next)) } catch { /* ignore */ }
              return next
            })
          }
          if (game.turn === 0) {
            const p = humanPowerRef.current === 100 && game.shots[0] === 1 ? 50 : humanPowerRef.current
            powerRef.current = p
            humanPowerRef.current = p
            setPowerState(p)
            // Point toward the nearest legal ball for a convenient starting aim.
            const cue = game.balls[0]
            const targets = legalTargets(game, 0).map((id) => game.balls[id])
            targets.sort((a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y))
            if (targets[0]) angleRef.current = Math.atan2(targets[0].y - cue.y, targets[0].x - cue.x)
          }
          saveGame(game)
          sync()
        }
      }
      if (dirtyRef.current) {
        dirtyRef.current = false
        draw()
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [draw, playSounds, sync])

  const computerWaiting = g.turn === 1 && !g.shot && g.winner === null
  const turnKey = gameId + ':' + g.shots[0] + ':' + g.shots[1]

  useEffect(() => {
    if (!computerWaiting) return
    const game = gameRef.current!
    let second = 0
    const first = window.setTimeout(() => {
      if (gameRef.current !== game || game.turn !== 1 || game.shot || game.winner !== null) return
      const choice = chooseComputerShot(game)
      if (game.ballInHand) placeCue(game, choice.x, choice.y)
      angleRef.current = choice.angle
      game.called = choice.called
      powerRef.current = Math.round(choice.power * 100)
      setPowerState(powerRef.current)
      game.message = 'Computer is lining up a shot…'
      sync()
      second = window.setTimeout(() => {
        if (gameRef.current !== game || game.turn !== 1 || game.shot || game.winner !== null) return
        shoot(game, choice.angle, choice.power)
        sync()
      }, 900)
    }, 650)
    return () => {
      window.clearTimeout(first)
      window.clearTimeout(second)
    }
  }, [computerWaiting, turnKey, sync])

  useEffect(() => () => {
    if (audioRef.current) {
      void audioRef.current.close().catch(() => {})
      audioRef.current = null
    }
  }, [])

  const fire = () => {
    const game = gameRef.current!
    if (game.turn !== 0 || game.shot || game.winner !== null) return
    if (onEight(game, 0) && game.called === null) {
      game.message = 'Call a pocket for the 8 ball first.'
      sync()
      return
    }
    unlockAudio()
    setPlacement(false)
    if (shoot(game, angleRef.current, powerRef.current / 100)) {
      if (!game.runToken && tokenRef.current?.game !== game) {
        const promise = startArcadeRun('pool').then((token) => {
          if (token) {
            game.runToken = token
            if (gameRef.current === game) saveGame(game)
          }
          return token
        })
        tokenRef.current = { game, promise }
      }
      playSounds()
      sync()
    }
  }

  const reset = (difficulty: Difficulty = gameRef.current!.difficulty) => {
    const next = newPoolGame(difficulty)
    gameRef.current = next
    gestureRef.current = null
    angleRef.current = 0
    setPower(100)
    setPlacement(false)
    setGameId((v) => v + 1)
    saveGame(next)
    sync()
  }

  const point = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const vert = verticalRef.current
    const fw = vert ? TH + 2 * MARGIN : TW + 2 * MARGIN
    const fh = vert ? TW + 2 * MARGIN : TH + 2 * MARGIN
    const sx = (e.clientX - rect.left) / rect.width * fw
    const sy = (e.clientY - rect.top) / rect.height * fh
    return vert ? { x: TW - (sy - MARGIN), y: sx - MARGIN } : { x: sx - MARGIN, y: sy - MARGIN }
  }

  const aimAt = (p: { x: number; y: number }) => {
    const cue = gameRef.current!.balls[0]
    if (Math.hypot(p.x - cue.x, p.y - cue.y) < 4) return
    angleRef.current = Math.atan2(p.y - cue.y, p.x - cue.x)
    dirtyRef.current = true
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const game = gameRef.current!
    if (game.turn !== 0 || game.shot || game.winner !== null) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (gestureRef.current) return
    unlockAudio()
    e.currentTarget.focus({ preventScroll: true })
    const p = point(e)
    const cue = game.balls[0]

    if (onEight(game, 0)) {
      const pi = POCKETS.findIndex((pk) => Math.hypot(pk.x - p.x, pk.y - p.y) < 38)
      if (pi >= 0) {
        game.called = pi
        sync()
        return
      }
    }

    const rect = e.currentTarget.getBoundingClientRect()
    const unitsPerPixel = (verticalRef.current ? TH + 2 * MARGIN : TW + 2 * MARGIN) / rect.width
    const touchRadius = Math.max(R + 8, (e.pointerType === 'mouse' ? 14 : 22) * unitsPerPixel)
    const nearCue = Math.hypot(p.x - cue.x, p.y - cue.y) <= touchRadius
    const angle = angleRef.current
    const along = (p.x - cue.x) * Math.cos(angle) + (p.y - cue.y) * Math.sin(angle)
    const perp = Math.abs(-(p.x - cue.x) * Math.sin(angle) + (p.y - cue.y) * Math.cos(angle))

    let kind: Gesture['kind'] = 'aim'
    if (game.ballInHand && (placingRef.current || nearCue)) {
      kind = 'place'
      if (placingRef.current) {
        if (placeCue(game, p.x, p.y)) sync()
      }
    } else if (
      (nearCue && !game.ballInHand) ||
      (along < -R && along > -260 && perp < Math.max(12, 12 * unitsPerPixel))
    ) {
      kind = 'pull'
    }

    gestureRef.current = { id: e.pointerId, kind, startAlong: along, pulled: 0, previousPower: powerRef.current }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (kind === 'aim') aimAt(p)
    e.preventDefault()
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const game = gameRef.current!
    if (game.turn !== 0 || game.shot || game.winner !== null) return
    const p = point(e)
    const gesture = gestureRef.current
    if (gesture && gesture.id !== e.pointerId) return
    if (!gesture) {
      if (e.pointerType !== 'mouse') return
      if (placingRef.current) {
        hoverRef.current = p
        dirtyRef.current = true
      } else {
        aimAt(p)
      }
      return
    }
    if (gesture.kind === 'aim') aimAt(p)
    else if (gesture.kind === 'place') {
      hoverRef.current = p
      if (placeCue(game, p.x, p.y)) {
        saveGame(game)
        dirtyRef.current = true
      }
    } else {
      const cue = game.balls[0]
      const angle = angleRef.current
      const along = (p.x - cue.x) * Math.cos(angle) + (p.y - cue.y) * Math.sin(angle)
      const pulled = gesture.startAlong - along
      gesture.pulled = pulled
      if (pulled > 8) setPower(Math.min(100, pulled / 1.8))
      else setPower(gesture.previousPower)
    }
  }

  const endPointer = (e: ReactPointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    const gesture = gestureRef.current
    if (!gesture || gesture.id !== e.pointerId) return
    gestureRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (gesture.kind === 'place') {
      setPlacement(false)
      saveGame(gameRef.current!)
      sync()
    } else if (gesture.kind === 'pull') {
      if (!cancelled && gesture.pulled > 8) fire()
      else setPower(gesture.previousPower)
    }
  }

  const rotateAim = (degrees: number) => {
    const game = gameRef.current!
    if (game.turn !== 0 || game.shot || game.winner !== null) return
    angleRef.current += degrees * Math.PI / 180
    dirtyRef.current = true
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const game = gameRef.current!
    if (game.turn !== 0 || game.shot || game.winner !== null) return
    const step = e.shiftKey ? 0.2 : 1
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      rotateAim(e.key === 'ArrowLeft' ? -step : step)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      setPower(powerRef.current + (e.key === 'ArrowUp' ? 5 : -5))
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat) fire()
    } else if (e.key === 'Escape') {
      setPlacement(false)
    }
  }

  const needsCall = humanTurn && onEight(g, 0) && g.called === null

  return (
    <div className="kp-page" id="kirsten-pool" data-testid="kirsten-pool"
      data-turn={g.turn} data-moving={g.shot ? 'true' : 'false'}
      data-shots={g.shots[0] + g.shots[1]} data-winner={g.winner === null ? '' : g.winner}
      data-ball-in-hand={g.ballInHand ? 'true' : 'false'}
      data-potted={g.balls.filter((b) => b.pocketed).map((b) => b.id).join(',')}>
      <div className="kp-viewport-probe" ref={viewportRef} aria-hidden="true" />
      <div className="kp-header">
        <div>
          <div className="kicker">Kirsten&apos;s Profile Arcade · Pool Hall</div>
          <h2>8 BALL STACK</h2>
          <p className="kp-sub">Clear your balls, then sink the 8. You vs. the computer.</p>
        </div>
        <div className="kp-controls">
          <div className="kp-difficulty" role="group" aria-label="Computer difficulty">
            {(['easy', 'normal'] as Difficulty[]).map((d) => (
              <button type="button" key={d} className={'kp-btn' + (g.difficulty === d ? ' active' : '')}
                aria-pressed={g.difficulty === d}
                onClick={() => { if (g.difficulty !== d) reset(d) }}
                title="Start a new game on this difficulty">
                {d === 'easy' ? 'Easy' : 'Normal'}
              </button>
            ))}
          </div>
          <button type="button" className="kp-btn" onClick={toggleMute} aria-pressed={!muted}>
            Sound {muted ? 'off' : 'on'}
          </button>
          <button type="button" className="kp-btn" onClick={() => reset()} data-testid="pool-new-game">New game</button>
        </div>
      </div>

      <ArcadeCashBar game="pool" />

      <div className="kp-score">
        {([0, 1] as Player[]).map((p) => {
          const group = g.groups[p]
          const ids = group === 'solids' ? [1, 2, 3, 4, 5, 6, 7] : group === 'stripes' ? [9, 10, 11, 12, 13, 14, 15] : []
          return (
            <div key={p} className={'kp-player' + (g.turn === p && g.winner === null ? ' active' : '')}>
              <div className="kp-player-head">
                <b>{p === 0 ? 'You' : 'Computer'}</b>
                <span>{group ? group[0].toUpperCase() + group.slice(1) + ' · ' + remaining(g, group).length + ' left' : 'Open table'}</span>
              </div>
              <div className="kp-tray">
                {ids.length ? ids.map((id) => <MiniBall key={id} id={id} gone={g.balls[id].pocketed} />) : <span className="kp-open">Sink a ball to claim solids or stripes</span>}
              </div>
            </div>
          )
        })}
      </div>

      <div className={'kp-status' + (g.winner !== null ? ' ended' : '')} role="status" aria-live="polite" data-testid="pool-status">
        <span>{g.message}{g.winner !== null ? ' Score: ' + poolScore(g).toLocaleString() + '.' : ''}</span>
        {g.winner !== null && <button type="button" className="kp-btn kp-primary" onClick={() => reset()}>Play again</button>}
      </div>

      {g.winner !== null && (
        <ArcadePost key={'post-' + gameId} game="pool"
          result={{ won: g.winner === 0, potted: g.pottedBy?.[0] ?? 0, shots: Math.max(1, g.shots[0]), difficulty: g.difficulty }}
          getToken={async () => {
            if (g.runToken) return g.runToken
            if (tokenRef.current?.game === g) return await tokenRef.current.promise
            return null
          }}
          onUpdate={board.update} />
      )}

      <div className="kp-wrap" ref={wrapRef}>
        <canvas ref={canvasRef} className={'kp-canvas' + (placing ? ' placing' : '')}
          tabIndex={0} role="img"
          aria-label="8 ball stack table. Use arrow keys to aim and change power, and Space to shoot."
          data-testid="pool-canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endPointer(e, false)}
          onPointerCancel={(e) => endPointer(e, true)}
          onPointerLeave={() => { if (!gestureRef.current) { hoverRef.current = null; dirtyRef.current = true } }}
          onKeyDown={onKeyDown}
          onContextMenu={(e) => e.preventDefault()} />
      </div>

      {g.winner === null && onEight(g, g.turn) && (
        <div className="kp-call" data-testid="pool-call">
          <b>{g.turn === 0 ? 'Call your pocket for the 8' : 'Computer called pocket'}</b>
          <div>
            {POCKETS.map((_, i) => (
              <button type="button" key={i} className={'kp-btn' + (g.called === i ? ' active' : '')}
                          aria-label={String.fromCharCode(65 + i) + ' · ' + pocketName(i, vertical)}
                disabled={!humanTurn} aria-pressed={g.called === i}
                onClick={() => { g.called = i; saveGame(g); sync() }}>
                {String.fromCharCode(65 + i)}<span className="kp-pocket-name"> · {pocketName(i, vertical)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="kp-panel">
        <div className="kp-aim">
          <span>Fine aim</span>
          <button type="button" className="kp-btn" disabled={!humanTurn} onClick={() => rotateAim(-1)} aria-label="Aim left 1 degree">−1°</button>
          <button type="button" className="kp-btn" disabled={!humanTurn} onClick={() => rotateAim(-0.2)} aria-label="Aim left 0.2 degrees">−0.2°</button>
          <button type="button" className="kp-btn" disabled={!humanTurn} onClick={() => rotateAim(0.2)} aria-label="Aim right 0.2 degrees">+0.2°</button>
          <button type="button" className="kp-btn" disabled={!humanTurn} onClick={() => rotateAim(1)} aria-label="Aim right 1 degree">+1°</button>
          {g.ballInHand && g.turn === 0 && g.winner === null && (
            <button type="button" className={'kp-btn kp-place' + (placing ? ' active' : '')}
              disabled={!humanTurn} aria-pressed={placing}
              onClick={() => setPlacement(!placing)} data-testid="pool-place">
              {placing ? 'Cancel move' : 'Move cue ball'}
            </button>
          )}
        </div>
        <div className="kp-power">
          <label htmlFor="kp-power">Power <b>{power}%</b></label>
          <input id="kp-power" type="range" min="1" max="100" step="1" value={power}
            disabled={!humanTurn} onChange={(e) => setPower(Number(e.target.value))} />
          <button type="button" className="kp-btn kp-primary kp-shoot" disabled={!humanTurn || needsCall}
            onClick={fire} data-testid="pool-shoot">
            {g.winner !== null ? 'Game over' : g.shot ? 'Rolling…' : g.turn === 1 ? 'Computer…' : g.breaking ? 'Break' : 'Shoot'}
          </button>
        </div>
      </div>

      <p className="kp-help">
        {placing
          ? (g.breaking ? 'Tap or click behind the head line to place the cue ball.' : 'Tap or click an open spot to place the cue ball.')
          : 'Point, click, or tap the table to aim. Set power and press Shoot, or pull the cue stick backward and release.'}
        {g.ballInHand && humanTurn && !placing ? ' You can also drag the white cue ball to move it.' : ''}
      </p>

      <ArcadeBoard game="pool" board={board} />

      <div className="kp-bottom">
        <details className="kp-rules">
          <summary>How to play 8 ball</summary>
          <ul>
            <li>The table starts open. The first legal pot gives you that group: solids (1–7) or stripes (9–15).</li>
            <li>Pocket one of your balls to shoot again. Otherwise, the turn switches.</li>
            <li>Hit one of your own balls first. A scratch, a miss, hitting the wrong ball first, or failing to reach a rail or pocket is a foul. Fouls give the opponent ball in hand.</li>
            <li>After clearing your group, call a pocket and sink the 8 there to win. Sinking the 8 early, in the wrong pocket, or with a foul loses the game. An 8 sunk on the break is put back on the table.</li>
            <li>Keyboard: focus the table, use left and right arrows to aim, up and down arrows for power, and Space to shoot. Changing difficulty starts a new game.</li>
          </ul>
        </details>
        <div className="kp-record" data-testid="pool-record">
          <span>Your record on this device</span>
          <b>{record.wins} W · {record.losses} L</b>
          <small>Streak {record.streak} · Best {record.best}</small>
        </div>
      </div>
    </div>
  )
}
