import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DT,
  MAX_TICKS,
  RUNWAY_START,
  VALORANT_MAPS,
  getMapById,
  gradeTouchdown,
  initialState,
  quantizeAnalogControl,
  scenarioFromSeed,
  stepPlane,
  type PlaneControl,
  type PlaneEvent,
  type PlaneGrade,
  type PlaneScenario,
  type PlaneState,
  type ValorantMapId,
} from '../lib/planeSim'
import { drawCockpitScene } from '../lib/valorantMapRenderer'
import { BANK_ROSTER } from '../stackmarketBank'
import { ArcadeCashBar, setArcadeSession, useArcadeBank } from './ArcadeCash'
import './PlaneLanding.css'

interface PlaneEntry {
  id: string
  player: string
  score: number
  grade?: string
  sinkRate?: number
  centerline?: number
  mapId?: string | null
  mapName?: string | null
  landings?: number
  updatedAt: string
}

type Phase = 'idle' | 'flying' | 'done'
type MapChoice = 'random' | ValorantMapId

const STICK_RADIUS = 56
const DEADZONE = 0.12
const IDLE_FRAC = 0.16

function applyDeadzone(v: number): number {
  const a = Math.abs(v)
  if (a < DEADZONE) return 0
  return (Math.sign(v) * (a - DEADZONE)) / (1 - DEADZONE)
}

function leverToFrac(lever: number): number {
  if (lever <= 0) return IDLE_FRAC * ((lever + 2) / 2)
  return IDLE_FRAC + (1 - IDLE_FRAC) * (lever / 100)
}

function fracToLever(frac: number): number {
  const f = Math.max(0, Math.min(1, frac))
  if (f <= IDLE_FRAC) return -2 + (f / IDLE_FRAC) * 2
  return ((f - IDLE_FRAC) / (1 - IDLE_FRAC)) * 100
}

const INVERT_Y_KEY = 'tsib.plane.invertY'

function loadInvertY(): boolean {
  try {
    return window.localStorage.getItem(INVERT_Y_KEY) !== 'false'
  } catch {
    return true
  }
}

function coachingCue(st: PlaneState, sc: PlaneScenario, isTouch: boolean, invertY: boolean): { tone: 'warn' | 'good' | 'info'; text: string; short: string } {
  const noseUpDrag = invertY ? 'down' : 'up'
  const noseDownDrag = invertY ? 'up' : 'down'
  const noseUpKey = invertY ? 'S' : 'W'
  const noseDownKey = invertY ? 'W' : 'S'
  const up = invertY ? '↓' : '↑'
  const down = invertY ? '↑' : '↓'
  if (st.stalled) return {
    tone: 'warn',
    text: isTouch ? 'STALL · POWER up & drag ' + noseDownDrag : 'STALL · Hold E power & tap ' + noseDownKey,
    short: isTouch ? 'STALL · POWER ↑ · drag ' + down : 'STALL · E + ' + noseDownKey,
  }
  if (st.alt < 22 && st.x > -100) {
    if (Math.abs(st.bank) > 6) return { tone: 'warn', text: 'WINGS LEVEL! Center stick', short: 'WINGS LEVEL · center' }
    if (st.throttle > 0.15) return {
      tone: 'info',
      text: isTouch ? 'FLARE · Drag ' + noseUpDrag + ' & POWER to IDLE' : 'FLARE · Hold ' + noseUpKey + ' & Q to IDLE',
      short: isTouch ? 'FLARE · drag ' + up + ' · idle' : 'FLARE · ' + noseUpKey + ' · Q to idle',
    }
    return {
      tone: 'good',
      text: isTouch ? 'FLARE! Drag ' + noseUpDrag + ' gently for butter' : 'FLARE! Hold ' + noseUpKey + ' gently for butter',
      short: isTouch ? 'FLARE! Gently drag ' + up : 'FLARE! Gently hold ' + noseUpKey,
    }
  }
  if (st.alt < 52 && st.x > -340) return { tone: 'good', text: 'Almost down — get ready to flare', short: 'Get ready to flare' }
  if (st.speed < 48) return { tone: 'warn', text: isTouch ? 'Too slow · slide POWER up' : 'Too slow · hold E for power', short: isTouch ? 'Too slow · POWER ↑' : 'Too slow · hold E' }
  if (st.speed > 76) return { tone: 'warn', text: isTouch ? 'Too fast · pull POWER down' : 'Too fast · hold Q or SPACE', short: isTouch ? 'Too fast · POWER ↓' : 'Too fast · Q / SPACE' }
  if (Math.abs(st.lateral) > 10 && st.x < 120) {
    return st.lateral > 0
      ? { tone: 'info', text: 'Drifting right · bank left', short: '→ Drift · bank L' }
      : { tone: 'info', text: 'Drifting left · bank right', short: '← Drift · bank R' }
  }
  const map = getMapById(sc.mapId)
  return { tone: 'info', text: map ? map.flavor : 'Align with centerline & flare gently before touchdown', short: 'Align with centerline' }
}

type InstrumentTone = 'neutral' | 'good' | 'caution' | 'danger'

// Read-only presentation values. These bands do not affect flight physics or scoring.
function flightInstruments(st: PlaneState, sc: PlaneScenario): {
  id: string; label: string; value: string; unit: string; detail: string; tone: InstrumentTone
}[] {
  const gust = Math.sin(st.tick * DT * sc.gustFreq + sc.gustPhase) * sc.gustAmp
  const wind = sc.crosswind + gust
  const windCalm = Math.abs(wind) < 0.05
  const sink = Math.max(0, -st.vz)
  const vsTone: InstrumentTone = sink > 4.8 ? 'danger' : sink > 4.0 ? 'caution' : 'good'
  const speedTone: InstrumentTone =
    st.stalled || st.speed < 30 ? 'danger' :
    st.speed > 86 ? 'danger' :
    st.speed < 48 || st.speed > 76 ? 'caution' : 'good'
  const speedDetail =
    st.stalled ? 'STALL' :
    st.speed < 30 ? 'VERY SLOW' :
    st.speed < 48 ? 'SLOW' :
    st.speed > 86 ? 'TOO FAST' :
    st.speed > 76 ? 'FAST' : 'NORMAL'

  const idealAlt = Math.max(0, ((220 - st.x) / 1970) * 180)
  const glideDiff = st.alt - idealAlt
  const glideTolerance = 10 + Math.max(0, idealAlt) * 0.1
  const glideHigh = glideDiff > glideTolerance
  const glideLow = glideDiff < -glideTolerance
  const glideAngle = Math.atan2(st.alt, Math.max(1, 220 - st.x)) * (180 / Math.PI)
  const onGround = st.landed || st.crashed

  return [
    { id: 'airspeed', label: 'AIRSPEED', value: String(Math.round(st.speed * 1.944)), unit: 'kts', detail: speedDetail, tone: speedTone },
    { id: 'altitude', label: 'ALTITUDE', value: String(Math.max(0, Math.round(st.alt))), unit: 'm', detail: onGround ? 'ON GROUND' : st.alt < 25 ? 'LOW ALTITUDE' : 'ABOVE RUNWAY', tone: !onGround && st.alt < 25 ? 'caution' : 'neutral' },
    { id: 'vertical', label: 'VERTICAL SPEED', value: (st.vz >= 0 ? '+' : '') + st.vz.toFixed(1), unit: 'm/s', detail: vsTone === 'danger' ? 'TOO FAST' : vsTone === 'caution' ? 'HIGH SINK RATE' : st.vz > 0.05 ? 'CLIMBING' : 'SAFE', tone: vsTone },
    { id: 'wind', label: 'CROSSWIND', value: (windCalm ? '' : wind > 0 ? '→ ' : '← ') + Math.abs(wind).toFixed(1), unit: 'm/s', detail: 'GUSTS ±' + sc.gustAmp.toFixed(1) + ' m/s', tone: 'neutral' },
    { id: 'distance', label: st.x < RUNWAY_START ? 'TO THRESHOLD' : 'ON RUNWAY', value: String(Math.abs(Math.round(st.x - RUNWAY_START))), unit: 'm', detail: Math.abs(st.lateral) < 3 ? 'CENTERLINE' : Math.round(Math.abs(st.lateral)) + ' m ' + (st.lateral > 0 ? 'RIGHT' : 'LEFT'), tone: 'neutral' },
    { id: 'glide', label: 'GLIDESLOPE', value: glideAngle.toFixed(1), unit: '°', detail: onGround ? 'FLIGHT ENDED' : glideHigh ? '▲ HIGH' : glideLow ? '▼ LOW' : '● ON PATH', tone: onGround ? 'neutral' : glideLow ? 'danger' : glideHigh ? 'caution' : 'good' },
  ]
}

export function PlaneLanding() {
  const bank = useArcadeBank()
  const [guestName, setGuestName] = useState<string>(BANK_ROSTER[0].name)
  const [selectedMap, setSelectedMap] = useState<MapChoice>('random')
  const [invertY, setInvertY] = useState<boolean>(loadInvertY)
  const [hasSteered, setHasSteered] = useState<boolean>(false)

  const [phase, setPhase] = useState<Phase>('idle')
  const [scenario, setScenario] = useState<PlaneScenario>(() => scenarioFromSeed(20261230, 'ascent'))
  const [hud, setHud] = useState<PlaneState>(() => initialState(scenarioFromSeed(20261230, 'ascent')))
  const [leverUi, setLeverUi] = useState<number>(48)
  const [flapsUi, setFlapsUi] = useState<0 | 1 | 2>(1)
  const [grade, setGrade] = useState<PlaneGrade | null>(null)
  const [entries, setEntries] = useState<PlaneEntry[]>([])
  const [posting, setPosting] = useState(false)
  const [postMsg, setPostMsg] = useState('')
  const [stickVis, setStickVis] = useState<{ active: boolean; ox: number; oy: number; dx: number; dy: number }>({
    active: false,
    ox: 0,
    oy: 0,
    dx: 0,
    dy: 0,
  })
  const [leverDragging, setLeverDragging] = useState(false)

  const shellRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const leverTrackRef = useRef<HTMLDivElement | null>(null)
  const leverKnobRef = useRef<HTMLDivElement | null>(null)

  const phaseRef = useRef<Phase>('idle')
  const scenarioRef = useRef<PlaneScenario>(scenario)
  const stateRef = useRef<PlaneState>(hud)
  const invertRef = useRef<boolean>(invertY)
  const runTokenRef = useRef<string>('')
  const eventsRef = useRef<PlaneEvent[]>([])
  const lastQuantRef = useRef<{ lever: number; pitch: number; bank: number; flaps: 0 | 1 | 2; gear: 0 | 1 } | null>(null)

  // Live Landle-style analog input state
  const pointerStickRef = useRef<{ id: number | null; ox: number; oy: number; x: number; y: number }>({
    id: null,
    ox: 0,
    oy: 0,
    x: 0,
    y: 0,
  })
  const pointerLeverRef = useRef<{ id: number | null; grabOffset: number }>({ id: null, grabOffset: 0 })
  const leverValRef = useRef<number>(48) // -2..100
  const brakeKeyRef = useRef<boolean>(false)
  const flapsRef = useRef<0 | 1 | 2>(1)
  const keysRef = useRef<Set<string>>(new Set())
  const kbSmoothRef = useRef<{ x: number; y: number; idlePause: number; lastMs: number }>({
    x: 0,
    y: 0,
    idlePause: 0,
    lastMs: 0,
  })

  const toggleInvertY = () => {
    const next = !invertRef.current
    invertRef.current = next
    setInvertY(next)
    try {
      window.localStorage.setItem(INVERT_Y_KEY, String(next))
    } catch { /* Keep the choice for this session if storage is unavailable */ }
  }

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await fetch('/api/plane-leaderboard', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      if (data && data.ok && Array.isArray(data.entries)) setEntries(data.entries)
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    loadLeaderboard()
  }, [loadLeaderboard])

  // React touch listeners are passive. Block the browser's default touch scrolling
  // natively, including on iOS, while leaving gestures outside the game alone.
  useEffect(() => {
    if (typeof document === 'undefined' || !document.documentElement) return
    const touches = new Set<number>()
    const roots = [document.documentElement, document.body]
    let saved: { el: HTMLElement; value: string; priority: string }[] | null = null
    let lockedX = 0
    let lockedY = 0

    const active = () => touches.size > 0 ||
      (phaseRef.current === 'flying' && (pointerStickRef.current.id !== null || pointerLeverRef.current.id !== null))

    const lock = () => {
      if (saved) return
      lockedX = window.scrollX
      lockedY = window.scrollY
      saved = roots.filter(Boolean).map(el => ({
        el,
        value: el.style.getPropertyValue('overscroll-behavior'),
        priority: el.style.getPropertyPriority('overscroll-behavior'),
      }))
      for (const s of saved) {
        s.el.style.setProperty('overscroll-behavior', 'none', 'important')
      }
    }
    const unlock = () => {
      if (!saved) return
      for (const s of saved) {
        if (s.value) s.el.style.setProperty('overscroll-behavior', s.value, s.priority)
        else {
          s.el.style.removeProperty('overscroll-behavior-x')
          s.el.style.removeProperty('overscroll-behavior-y')
        }
      }
      saved = null
    }
    const flightElement = (target: EventTarget | null): boolean => {
      const shell = shellRef.current
      if (!shell || !(target instanceof Element) || !shell.contains(target)) return false
      return !!target.closest('.plane-cockpit, .plane-sys-strip button')
    }
    const start = (e: TouchEvent) => {
      for (const touch of Array.from(e.changedTouches)) {
        if (phaseRef.current === 'flying' && flightElement(touch.target)) touches.add(touch.identifier)
      }
      if (active()) {
        lock()
      }
    }
    const touchMove = (e: TouchEvent) => {
      if (!active()) return
      lock()
      if (e.cancelable) e.preventDefault()
    }
    const pointerDown = (e: PointerEvent) => {
      if (phaseRef.current === 'flying' && e.pointerType === 'touch' && flightElement(e.target)) lock()
    }
    const pointerMove = (e: PointerEvent) => {
      if (!active()) return
      if (e.cancelable) e.preventDefault()
    }
    const endTouch = (e: TouchEvent) => {
      for (const touch of Array.from(e.changedTouches)) touches.delete(touch.identifier)
      if (e.touches.length === 0) {
        touches.clear()
        unlock()
      } else if (!active()) unlock()
    }
    const endPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && touches.size > 0) return
      const stick = pointerStickRef.current.id
      const lever = pointerLeverRef.current.id
      if ((stick === null || stick === e.pointerId) && (lever === null || lever === e.pointerId)) unlock()
    }
    const onScroll = () => {
      if (!saved || !active()) return
      if (window.scrollX !== lockedX || window.scrollY !== lockedY) {
        window.scrollTo({ left: lockedX, top: lockedY, behavior: 'instant' as ScrollBehavior })
      }
      const shell = shellRef.current
      if (shell) {
        shell.scrollTop = 0
        shell.scrollLeft = 0
        shell.querySelectorAll<HTMLElement>('.plane-cockpit, .plane-stage').forEach(el => {
          el.scrollTop = 0
          el.scrollLeft = 0
        })
      }
    }
    const gesture = (e: Event) => {
      if ((active() || (phaseRef.current === 'flying' && flightElement(e.target))) && e.cancelable) e.preventDefault()
    }
    const reset = () => {
      touches.clear()
      unlock()
    }
    const opts = { capture: true, passive: false }
    window.addEventListener('touchstart', start, opts)
    window.addEventListener('touchmove', touchMove, opts)
    window.addEventListener('touchend', endTouch, opts)
    window.addEventListener('touchcancel', endTouch, opts)
    window.addEventListener('pointerdown', pointerDown, opts)
    window.addEventListener('pointermove', pointerMove, opts)
    window.addEventListener('pointerup', endPointer, opts)
    window.addEventListener('pointercancel', endPointer, opts)
    window.addEventListener('gesturestart', gesture, opts)
    window.addEventListener('gesturechange', gesture, opts)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('blur', reset)
    return () => {
      reset()
      window.removeEventListener('touchstart', start, opts)
      window.removeEventListener('touchmove', touchMove, opts)
      window.removeEventListener('touchend', endTouch, opts)
      window.removeEventListener('touchcancel', endTouch, opts)
      window.removeEventListener('pointerdown', pointerDown, opts)
      window.removeEventListener('pointermove', pointerMove, opts)
      window.removeEventListener('pointerup', endPointer, opts)
      window.removeEventListener('pointercancel', endPointer, opts)
      window.removeEventListener('gesturestart', gesture, opts)
      window.removeEventListener('gesturechange', gesture, opts)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('blur', reset)
    }
  }, [])

  // Draw preview canvas whenever idle map selection changes
  useEffect(() => {
    if (phase !== 'idle') return
    const previewMapId = selectedMap === 'random' ? 'ascent' : selectedMap
    const sc = scenarioFromSeed(20261230, previewMapId)
    const init = initialState(sc)
    scenarioRef.current = sc
    stateRef.current = init
    setScenario(sc)
    setHud(init)
    const c = canvasRef.current
    if (c) {
      const ctx = c.getContext('2d')
      if (ctx) drawCockpitScene(ctx, c.width, c.height, init, sc)
    }
  }, [selectedMap, phase])

  // Keep the instrument panel, approach view and flaps visible when a flight starts.
  useEffect(() => {
    if (phase !== 'flying' || typeof document === 'undefined') return
    const cockpit = stageRef.current?.parentElement
    if (!cockpit || typeof cockpit.getBoundingClientRect !== 'function' || typeof window.scrollBy !== 'function') return
    const header = document.querySelector('.topbar')
    const position = header && typeof window.getComputedStyle === 'function' ? window.getComputedStyle(header).position : ''
    const top = (header && (position === 'sticky' || position === 'fixed') ? header.getBoundingClientRect().height : 0) + 6
    const rect = cockpit.getBoundingClientRect()
    const flaps = cockpit.parentElement?.querySelector('.plane-sys-strip')
    const bottom = (flaps ?? cockpit).getBoundingClientRect().bottom
    if (rect.top < top || bottom > window.innerHeight) {
      window.scrollBy({ top: rect.top - top, behavior: 'instant' as ScrollBehavior })
    }
  }, [phase])

  // Paint initial frame on mount
  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (ctx) drawCockpitScene(ctx, c.width, c.height, stateRef.current, scenarioRef.current)
  }, [])

  const submitFlight = useCallback(async (finalState: PlaneState, g: PlaneGrade) => {
    const token = runTokenRef.current
    if (!token) {
      setPostMsg(finalState.landed ? 'Score ' + g.score + ' (offline practice run).' : finalState.reason)
      return
    }
    setPosting(true)
    setPostMsg('')
    try {
      if (bank.playerId) {
        const res = await fetch('/api/stackmarket-bank', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'arcade_payout',
            arcade: 'plane',
            runToken: token,
            run: { events: eventsRef.current },
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.ok) {
          if (Array.isArray(data.entries)) setEntries(data.entries)
          const parts: string[] = []
          if (data.payout > 0) parts.push('+' + data.payout + ' SC')
          if (data.pbBonus > 0) parts.push('PB +' + data.pbBonus)
          if (data.topBonus > 0) parts.push('#1 +' + data.topBonus)
          setPostMsg(parts.length ? 'Verified! ' + parts.join(' · ') : (finalState.landed ? 'Landing verified on leaderboard.' : finalState.reason))
          setArcadeSession(bank.playerId)
        } else {
          setPostMsg(data.error || 'Could not post flight.')
        }
      } else {
        const res = await fetch('/api/plane-leaderboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit',
            player: guestName,
            runToken: token,
            events: eventsRef.current,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.ok) {
          if (Array.isArray(data.entries)) setEntries(data.entries)
          setPostMsg(finalState.landed ? 'Verified for ' + guestName + '! Sign in to earn SC.' : finalState.reason)
        } else {
          setPostMsg(data.error || 'Could not post score.')
        }
      }
    } catch {
      setPostMsg('Network error posting flight.')
    } finally {
      setPosting(false)
    }
  }, [bank.playerId, guestName])

  const startFlight = useCallback(async (overrideMap?: MapChoice) => {
    const choice = overrideMap ?? selectedMap
    let seed = Math.floor(Math.random() * 0x7ffffff0) + 1
    let resolvedMapId: string | undefined = choice === 'random' ? undefined : choice
    runTokenRef.current = ''
    try {
      const res = await fetch('/api/plane-leaderboard', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', mapId: choice }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok && data.runToken && Number.isInteger(data.seed)) {
        seed = data.seed
        runTokenRef.current = data.runToken
        if (typeof data.mapId === 'string') resolvedMapId = data.mapId
      }
    } catch { /* local fallback */ }

    const sc = scenarioFromSeed(seed, resolvedMapId)
    const init = initialState(sc)
    scenarioRef.current = sc
    stateRef.current = init
    eventsRef.current = []
    lastQuantRef.current = null
    pointerStickRef.current = { id: null, ox: 0, oy: 0, x: 0, y: 0 }
    pointerLeverRef.current = { id: null, grabOffset: 0 }
    leverValRef.current = 48
    brakeKeyRef.current = false
    flapsRef.current = init.flaps
    keysRef.current.clear()
    kbSmoothRef.current = { x: 0, y: 0, idlePause: 0, lastMs: performance.now() }

    phaseRef.current = 'flying'
    setScenario(sc)
    setHud(init)
    setLeverUi(48)
    setFlapsUi(init.flaps)
    setStickVis({ active: false, ox: 0, oy: 0, dx: 0, dy: 0 })
    setLeverDragging(false)
    setGrade(null)
    setPostMsg('')
    setPhase('flying')
  }, [selectedMap])

  // Keyboard handlers (Landle-style smooth analog ramping + throttle detent)
  useEffect(() => {
    const codeMap: Record<string, string> = {
      KeyW: 'w', KeyS: 's', KeyA: 'a', KeyD: 'd',
      ArrowUp: 'arrowUp', ArrowDown: 'arrowDown', ArrowLeft: 'left', ArrowRight: 'right',
      KeyE: 'powerUp', KeyQ: 'powerDown', PageUp: 'pageUp', PageDown: 'pageDown', Space: 'brake', KeyB: 'brake',
    }
    const onDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return
      if (e.metaKey || e.ctrlKey) return
      const mapped = codeMap[e.code]
      if (phaseRef.current !== 'flying') {
        if (e.code === 'KeyR' && phaseRef.current === 'done') {
          e.preventDefault()
          startFlight()
        }
        return
      }
      if (mapped) {
        e.preventDefault()
        keysRef.current.add(mapped)
        if (mapped === 'brake') brakeKeyRef.current = true
      } else if (e.code === 'KeyF' && !e.repeat) {
        e.preventDefault()
        const next = ((flapsRef.current + 1) % 3) as 0 | 1 | 2
        flapsRef.current = next
        setFlapsUi(next)
      } else if (e.code === 'KeyR' && !e.repeat) {
        e.preventDefault()
        startFlight()
      }
    }
    const onUp = (e: KeyboardEvent) => {
      const mapped = codeMap[e.code]
      if (!mapped) return
      keysRef.current.delete(mapped)
      if (mapped === 'brake') {
        brakeKeyRef.current = false
        if (leverValRef.current < 0) {
          leverValRef.current = 0
          setLeverUi(0)
        }
      }
    }
    const onBlur = () => {
      keysRef.current.clear()
      brakeKeyRef.current = false
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [startFlight])

  // Main 20 Hz simulation loop + 60 fps smooth canvas render
  useEffect(() => {
    if (phase !== 'flying') return
    let raf = 0
    let last = performance.now()
    let acc = 0

    const rampAxis = (cur: number, dir: number, dt: number, riseSec: number, fallSec: number) => {
      if (dir === 0) {
        return cur - Math.sign(cur) * Math.min(Math.abs(cur), dt / fallSec)
      }
      if (cur * dir < 0.4) return dir * 0.4
      return Math.max(-1, Math.min(1, cur + dir * dt * (0.6 / riseSec)))
    }

    const sampleInput = (dtSec: number) => {
      const keys = keysRef.current
      const kb = kbSmoothRef.current

      // Smooth throttle ramping via E / Q or PageUp / PageDown with 0.35s IDLE detent pause
      const thrDir = (keys.has('powerUp') || keys.has('pageUp') ? 1 : 0) - (keys.has('powerDown') || keys.has('pageDown') ? 1 : 0)
      if (thrDir !== 0 && pointerLeverRef.current.id === null) {
        if (kb.idlePause > 0) {
          kb.idlePause = Math.max(0, kb.idlePause - dtSec)
        } else {
          const prev = leverValRef.current
          const rate = prev < 0 || (thrDir < 0 && prev <= 0) ? 10 : 52
          let next = Math.max(-2, Math.min(100, prev + thrDir * dtSec * rate))
          if (prev > 0 && next <= 0) {
            next = 0
            kb.idlePause = 0.35
          }
          leverValRef.current = next
        }
      } else {
        kb.idlePause = 0
      }

      // Keyboard analog stick ramping
      const kPitch = (keys.has('w') || keys.has('arrowUp') ? 1 : 0) - (keys.has('s') || keys.has('arrowDown') ? 1 : 0)
      const kRoll = (keys.has('d') || keys.has('right') ? 1 : 0) - (keys.has('a') || keys.has('left') ? 1 : 0)
      kb.y = rampAxis(kb.y, kPitch, dtSec, 0.20, 0.10)
      kb.x = rampAxis(kb.x, kRoll, dtSec, 0.15, 0.08)

      // Pointer stick overrides keyboard when actively held
      const ps = pointerStickRef.current
      const sx = ps.id !== null ? ps.x : kb.x
      const rawSy = ps.id !== null ? ps.y : kb.y
      // Invert before quantizing so recorded events always contain the effective pitch.
      const sy = rawSy === 0 ? 0 : invertRef.current ? -rawSy : rawSy
      const lever = brakeKeyRef.current ? -2 : leverValRef.current

      return { sx, sy, lever }
    }

    const tickLoop = (now: number) => {
      const dtSec = Math.min(0.1, (now - last) / 1000)
      last = now
      acc += dtSec

      const { sx, sy, lever } = sampleInput(dtSec)

      while (acc >= DT && phaseRef.current === 'flying') {
        acc -= DT
        const st = stateRef.current
        const q = quantizeAnalogControl(sx, sy, lever, flapsRef.current)
        const prevQ = lastQuantRef.current
        if (
          !prevQ ||
          prevQ.lever !== q.lever ||
          prevQ.pitch !== q.pitch ||
          prevQ.bank !== q.bank ||
          prevQ.flaps !== q.flaps ||
          prevQ.gear !== q.gear
        ) {
          eventsRef.current.push([st.tick, q.lever, q.pitch, q.bank, q.flaps, q.gear])
          lastQuantRef.current = q
        }

        const ctrl: PlaneControl = {
          throttle: q.lever > 0 ? q.lever / 100 : 0,
          brake: q.lever < 0 ? Math.min(1, -q.lever / 2) : 0,
          pitch: q.pitch,
          bank: q.bank,
          flaps: q.flaps,
          gear: q.gear === 1,
        }

        const next = stepPlane(st, ctrl, scenarioRef.current)
        stateRef.current = next
        if (next.landed || next.crashed || next.tick >= MAX_TICKS) {
          if (!next.landed && !next.crashed) {
            next.crashed = true
            next.reason = 'Approach timed out'
          }
          phaseRef.current = 'done'
          const g = gradeTouchdown(next)
          setHud(next)
          setLeverUi(Math.round(lever))
          setGrade(g)
          setPhase('done')
          submitFlight(next, g)
          break
        }
      }

      const c = canvasRef.current
      if (c) {
        const ctx = c.getContext('2d')
        if (ctx) drawCockpitScene(ctx, c.width, c.height, stateRef.current, scenarioRef.current)
      }
      if (phaseRef.current === 'flying') {
        setHud({ ...stateRef.current })
        setLeverUi(Math.round(leverValRef.current))
        raf = requestAnimationFrame(tickLoop)
      }
    }

    raf = requestAnimationFrame(tickLoop)
    return () => cancelAnimationFrame(raf)
  }, [phase, submitFlight])

  // Floating Landle-style virtual thumbstick handlers
  const onStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== 'flying') return
    if (pointerStickRef.current.id !== null && pointerStickRef.current.id !== e.pointerId) return
    e.preventDefault()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    const rect = stageRef.current?.getBoundingClientRect()
    const ox = rect ? e.clientX - rect.left : e.clientX
    const oy = rect ? e.clientY - rect.top : e.clientY
    pointerStickRef.current = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }
    setStickVis({ active: true, ox, oy, dx: 0, dy: 0 })
  }

  const onStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ps = pointerStickRef.current
    if (ps.id !== e.pointerId) return
    if (e.cancelable) e.preventDefault()
    let dx = e.clientX - ps.ox
    let dy = e.clientY - ps.oy
    const dist = Math.hypot(dx, dy)
    if (dist > STICK_RADIUS) {
      dx = (dx / dist) * STICK_RADIUS
      dy = (dy / dist) * STICK_RADIUS
    }
    if (dist > 16 && !hasSteered) setHasSteered(true)
    ps.x = applyDeadzone(dx / STICK_RADIUS)
    ps.y = applyDeadzone(-dy / STICK_RADIUS)
    setStickVis((prev) => ({ ...prev, dx, dy }))
  }

  const onStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStickRef.current.id !== e.pointerId) return
    pointerStickRef.current = { id: null, ox: 0, oy: 0, x: 0, y: 0 }
    setStickVis({ active: false, ox: 0, oy: 0, dx: 0, dy: 0 })
  }

  // Right-side vertical Landle-style POWER / BRAKE lever handlers
  const setLeverFromClientY = (clientY: number) => {
    const track = leverTrackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    const frac = (rect.bottom - clientY) / Math.max(1, rect.height)
    const val = fracToLever(frac)
    leverValRef.current = val
    setLeverUi(Math.round(val))
  }

  const onLeverDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== 'flying') return
    if (pointerLeverRef.current.id !== null && pointerLeverRef.current.id !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    const knob = leverKnobRef.current
    let grabOffset = 0
    if (knob) {
      const kr = knob.getBoundingClientRect()
      const delta = (kr.top + kr.bottom) / 2 - e.clientY
      if (Math.abs(delta) <= 32) grabOffset = delta
    }
    pointerLeverRef.current = { id: e.pointerId, grabOffset }
    setLeverDragging(true)
    if (!grabOffset) setLeverFromClientY(e.clientY)
  }

  const onLeverMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerLeverRef.current.id !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()
    setLeverFromClientY(e.clientY + pointerLeverRef.current.grabOffset)
  }

  const onLeverUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerLeverRef.current.id !== e.pointerId) return
    pointerLeverRef.current = { id: null, grabOffset: 0 }
    setLeverDragging(false)
  }

  // Mobile browsers may only synthesize clicks for the primary touch.
  // Activate flight buttons directly for every touch, while retaining mouse and keyboard clicks.
  const buttonTouchesRef = useRef(new Map<number, { button: HTMLButtonElement; x: number; y: number }>())
  const touchHandledRef = useRef(new WeakMap<HTMLButtonElement, number>())
  const touchButton = (action: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType !== 'touch' || e.currentTarget.disabled) {
        touchHandledRef.current.delete(e.currentTarget)
        return
      }
      e.stopPropagation()
      e.preventDefault()
      touchHandledRef.current.delete(e.currentTarget)
      buttonTouchesRef.current.set(e.pointerId, { button: e.currentTarget, x: e.clientX, y: e.clientY })
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType !== 'touch') return
      const touch = buttonTouchesRef.current.get(e.pointerId)
      if (!touch || touch.button !== e.currentTarget) return
      buttonTouchesRef.current.delete(e.pointerId)
      e.stopPropagation()
      const r = e.currentTarget.getBoundingClientRect()
      if (e.currentTarget.disabled || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return
      touchHandledRef.current.set(e.currentTarget, performance.now())
      action()
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      buttonTouchesRef.current.delete(e.pointerId)
    },
    onTouchEnd: (e: React.TouchEvent<HTMLButtonElement>) => {
      // Suppress the compatibility click generated after a touch.
      if (e.cancelable) e.preventDefault()
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      const handled = touchHandledRef.current.get(e.currentTarget)
      touchHandledRef.current.delete(e.currentTarget)
      if (e.detail !== 0 && handled !== undefined && performance.now() - handled < 800) {
        e.preventDefault()
        return
      }
      action()
    },
  })

  const activeMap = getMapById(scenario.mapId) || VALORANT_MAPS[0]
  const isTouchDevice = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window)
  const cue = coachingCue(hud, scenario, isTouchDevice, invertY)
  const leverLabel = leverUi <= -2 ? 'BRAKES' : leverUi < 0 ? 'BRAKE' : leverUi === 0 ? 'IDLE' : leverUi + '%'
  const knobBottomPct = leverToFrac(leverUi) * 100
  const instruments = flightInstruments(hud, scenario)

  return (
    <div ref={shellRef} className={'plane-shell' + (phase === 'flying' ? ' is-flying' : '')}>
      <div className="plane-header">
        <div>
          <h2 className="plane-title">Pile-t Plane Landing</h2>
          <p className="plane-sub">
            Land across 12 Valorant maps with Landle-style analog stick &amp; power lever. Gear is down and locked.
          </p>
        </div>
        <div className="plane-top-actions">
          <span className="plane-map-pill" style={{ borderColor: activeMap.palette.accent }}>
            <i className="plane-map-dot" style={{ background: activeMap.palette.accent }} />
            <strong>{activeMap.name}</strong>
            <small>{activeMap.region}</small>
          </span>
        </div>
      </div>

      <ArcadeCashBar game="plane" />
      {!bank.playerId && (
        <div className="plane-guest-bar">
          <label htmlFor="plane-guest-select">Pilot:</label>
          <select id="plane-guest-select" value={guestName} onChange={(e) => setGuestName(e.target.value)}>
            {BANK_ROSTER.map((p) => (
              <option key={p.id} value={p.name}>{p.name}</option>
            ))}
          </select>
          <span>Sign in above to earn up to 66 SC per landing + PB &amp; #1 bonuses</span>
        </div>
      )}

      {/* Valorant Map Picker */}
      <div className="plane-map-bar" role="radiogroup" aria-label="Choose Valorant landing map">
        <button
          type="button"
          className={'plane-map-chip' + (selectedMap === 'random' ? ' is-active' : '')}
          disabled={phase === 'flying'}
          onClick={() => setSelectedMap('random')}
        >
          🎲 Random
        </button>
        {VALORANT_MAPS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={'plane-map-chip' + (selectedMap === m.id ? ' is-active' : '')}
            disabled={phase === 'flying'}
            onClick={() => setSelectedMap(m.id)}
          >
            <i className="plane-map-dot" style={{ background: m.palette.accent }} />
            {m.name}
          </button>
        ))}
      </div>

      {/* Dedicated instrument panel above the cockpit and its controls */}
      <div className="plane-cockpit">
        <div className="plane-instruments" role="group" aria-label="Flight instruments">
          <div className="plane-top-hud">
            <div className="plane-approach-tag">
              <span className="plane-approach-map">{activeMap.name}</span>
              <span className="plane-approach-rwy">{activeMap.runwayName}</span>
            </div>
            {phase === 'flying' && (
              <div className={'plane-cue is-' + cue.tone} aria-live="polite" title={cue.text}>
                <span className="plane-cue-full">{cue.text}</span>
                <span className="plane-cue-short">{cue.short}</span>
              </div>
            )}
          </div>
          <dl className="plane-instrument-grid">
            {instruments.map((item) => (
              <div key={item.id} className={'plane-instrument tone-' + item.tone} data-instrument={item.id}>
                <dt>{item.label}</dt>
                <dd>
                  <span className="plane-instrument-reading">
                    <strong>{item.value}</strong><small>{item.unit}</small>
                  </span>
                  <span className="plane-instrument-detail">{item.detail}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>

      {/* Main Interactive Flight Viewport with Landle-style Overlay Controls */}
      <div className="plane-stage" ref={stageRef} data-pitch={hud.pitch.toFixed(2)}>
        <canvas ref={canvasRef} width={760} height={420} className="plane-canvas" />

        {/* Left/Center Floating Virtual Thumbstick Zone (Landle-style) */}
        {phase === 'flying' && (
          <div
            className={'plane-stick-zone' + (stickVis.active ? ' is-using' : '') + (!hasSteered ? ' is-teach' : '')}
            onPointerDown={onStickDown}
            onPointerMove={onStickMove}
            onPointerUp={onStickUp}
            onPointerCancel={onStickUp}
            onLostPointerCapture={onStickUp}
            aria-label={invertY ? 'Flight control stick: drag down for nose up, drag up for nose down' : 'Flight control stick: drag up for nose up, drag down for nose down'}
          >
            {!stickVis.active && !hasSteered && (
              <div className="plane-ghost-stick" aria-hidden="true">
                <div className="plane-ghost-ring">
                  <span className="plane-arrow u" />
                  <span className="plane-arrow d" />
                  <span className="plane-arrow l" />
                  <span className="plane-arrow r" />
                  <i className="plane-ghost-knob" />
                </div>
                <div className="plane-ghost-label">
                  Drag to fly
                  <small>{invertY ? '↓ Drag / S: nose up · ↑ Drag / W: nose down' : '↑ Drag / W: nose up · ↓ Drag / S: nose down'}</small>
                </div>
              </div>
            )}

            {stickVis.active && (
              <div
                className="plane-stick-ring"
                style={{ left: stickVis.ox + 'px', top: stickVis.oy + 'px' }}
                aria-hidden="true"
              >
                <span className="plane-arrow u" />
                <span className="plane-arrow d" />
                <span className="plane-arrow l" />
                <span className="plane-arrow r" />
                <i
                  className="plane-stick-knob"
                  style={{ transform: 'translate(' + stickVis.dx + 'px, ' + stickVis.dy + 'px)' }}
                />
              </div>
            )}
          </div>
        )}

        {/* Right-side Vertical POWER / IDLE / BRAKE Lever (Landle-style, independent multitouch) */}
        {phase === 'flying' && (
          <div
            className={'plane-lever' + (leverDragging ? ' is-on' : '') + (leverUi < 0 ? ' is-brk' : '')}
            onPointerDown={onLeverDown}
            onPointerMove={onLeverMove}
            onPointerUp={onLeverUp}
            onPointerCancel={onLeverUp}
            onLostPointerCapture={onLeverUp}
            role="slider"
            aria-label="Power and brake lever"
            aria-valuemin={-2}
            aria-valuemax={100}
            aria-valuenow={leverUi}
          >
            <div className="plane-lever-track" ref={leverTrackRef}>
              <div className="plane-lever-brk-zone" />
              <div className="plane-lever-idle-mark" />
              <div
                className="plane-lever-knob"
                ref={leverKnobRef}
                style={{ bottom: knobBottomPct + '%' }}
              />
            </div>
            <span className="plane-lever-lab">{leverLabel}</span>
          </div>
        )}

        {/* Idle Start Overlay */}
        {phase === 'idle' && (
          <div className="plane-overlay">
            <div className="plane-overlay-card">
              <span className="plane-overlay-kicker">
                {selectedMap === 'random' ? 'RANDOM VALORANT MAP' : (activeMap.name.toUpperCase() + ' · ' + activeMap.region.toUpperCase())}
              </span>
              <h3>Cleared for Final Approach</h3>
              <p className="plane-overlay-flavor">
                {selectedMap === 'random'
                  ? 'Server picks one of 12 Valorant maps on launch. Drag anywhere to steer, slide POWER on the right, and flare gently before touchdown. Gear is already down and locked.'
                  : activeMap.flavor}
              </p>
              <div className="plane-overlay-hints">
                <span>{invertY ? 'Drag down / S / ↓: Nose up' : 'Drag up / W / ↑: Nose up'}</span>
                <span>{invertY ? 'Drag up / W / ↑: Nose down' : 'Drag down / S / ↓: Nose down'}</span>
                <span>🕹️ A/D &amp; ←→: Bank</span>
                <span>⚡ Right Lever / E &amp; Q: Power &amp; Brakes</span>
                <span>F: Flaps</span>
              </div>
              <button type="button" className="plane-start-btn" onClick={() => startFlight()}>
                ✈ Launch Approach
              </button>
            </div>
          </div>
        )}

        {/* Result Overlay */}
        {phase === 'done' && grade && (
          <div className="plane-overlay">
            <div className={'plane-overlay-card plane-result-card grade-' + grade.grade.toLowerCase()}>
              <div className="plane-result-top">
                <span className="plane-grade-badge">{grade.grade}</span>
                <span className="plane-result-map">{activeMap.name}</span>
              </div>
              <div className="plane-score-big">
                {grade.score} <span>/ 1,000</span>
              </div>
              <p className="plane-reason">{hud.reason}</p>
              <div className="plane-breakdown">
                <div><span>Sink ({grade.sinkRate} m/s)</span><b>{grade.breakdown.sink}/320</b></div>
                <div><span>Center ({grade.centerline}m)</span><b>{grade.breakdown.center}/260</b></div>
                <div><span>Zone ({grade.touchdownX}m)</span><b>{grade.breakdown.zone}/240</b></div>
                <div><span>Speed/Flare ({grade.speedKts}kt)</span><b>{grade.breakdown.speed}/180</b></div>
              </div>
              {postMsg && <p className="plane-post-msg">{posting ? 'Verifying flight…' : postMsg}</p>}
              <div className="plane-result-actions">
                <button type="button" className="plane-start-btn" onClick={() => startFlight()}>
                  ✈ Fly Again
                </button>
                <button
                  type="button"
                  className="plane-secondary-btn"
                  onClick={() => {
                    phaseRef.current = 'idle'
                    setPhase('idle')
                  }}
                >
                  Change Map
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      </div>

      {/* Compact Systems Bar (Flaps, Invert Y, Restart) */}
      <div className="plane-sys-strip">
        <div className="plane-flaps-group" role="group" aria-label="Flaps setting">
          <span className="plane-sys-lbl">Flaps <small>(F)</small></span>
          {([0, 1, 2] as const).map((f) => (
            <button
              key={f}
              type="button"
              disabled={phase !== 'flying'}
              className={'plane-flap-btn' + (flapsUi === f ? ' is-on' : '')}
              {...touchButton(() => {
                if (phaseRef.current !== 'flying') return
                flapsRef.current = f
                setFlapsUi(f)
              })}
            >
              {f}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={'plane-toggle-btn' + (invertY ? ' is-on' : '')}
          {...touchButton(toggleInvertY)}
          aria-pressed={invertY}
          title={invertY ? 'Flight-stick controls: drag down for nose up. Click to switch to drag up for nose up.' : 'Standard controls: drag up for nose up. Click to switch to flight-stick controls.'}
        >
          {invertY ? 'Invert Y: ON' : 'Invert Y: OFF'}
        </button>

        {phase === 'flying' && (
          <button
            type="button"
            className="plane-toggle-btn"
            {...touchButton(() => { void startFlight() })}
            title="Restart approach (R)"
          >
            ↺ Retry
          </button>
        )}
      </div>

      {/* Leaderboard */}
      <div className="plane-lb">
        <h3>Pile-t Plane Landing Leaderboard</h3>
        {entries.length === 0 ? (
          <p className="plane-lb-empty">No verified landings yet. Be the first to butter a Valorant map!</p>
        ) : (
          <div className="plane-lb-wrap">
            <table className="plane-lb-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Pilot</th>
                  <th>Score</th>
                  <th>Grade</th>
                  <th>Map</th>
                  <th>Sink</th>
                  <th>Center</th>
                  <th>Landings</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={e.id || e.player}>
                    <td>{i + 1}</td>
                    <td><strong>{e.player}</strong></td>
                    <td className="plane-lb-score">{e.score}</td>
                    <td><span className={'plane-lb-grade grade-' + String(e.grade || 'firm').toLowerCase()}>{e.grade || '—'}</span></td>
                    <td>{e.mapName || '—'}</td>
                    <td>{typeof e.sinkRate === 'number' ? (e.sinkRate + ' m/s') : '—'}</td>
                    <td>{typeof e.centerline === 'number' ? (e.centerline + 'm') : '—'}</td>
                    <td>{e.landings ?? 1}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
