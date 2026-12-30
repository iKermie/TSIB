import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DT,
  IDEAL_TD_END,
  IDEAL_TD_START,
  MAX_TICKS,
  RUNWAY_END,
  RUNWAY_HALF_WIDTH,
  gradeTouchdown,
  initialState,
  scenarioFromSeed,
  stepPlane,
  type PlaneControl,
  type PlaneEvent,
  type PlaneGrade,
  type PlaneScenario,
  type PlaneState,
} from '../lib/planeSim'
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
  landings?: number
  updatedAt: string
}

type Phase = 'idle' | 'flying' | 'done'

function drawCockpit(ctx: CanvasRenderingContext2D, W: number, H: number, st: PlaneState, sc: PlaneScenario) {
  const mainH = Math.round(H * 0.78)
  const profH = H - mainH
  ctx.clearRect(0, 0, W, H)

  // ---- 1. Main Perspective Approach View ----
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, W, mainH)
  ctx.clip()

  const cx = W / 2
  const horizonY = mainH * 0.48 + st.pitch * 5.2

  // Sky & ground rotated by aircraft bank
  ctx.save()
  ctx.translate(cx, horizonY)
  ctx.rotate((-st.bank * Math.PI) / 180)
  const skyGrad = ctx.createLinearGradient(0, -mainH, 0, 0)
  skyGrad.addColorStop(0, '#071326')
  skyGrad.addColorStop(0.65, '#12294a')
  skyGrad.addColorStop(1, '#264468')
  ctx.fillStyle = skyGrad
  ctx.fillRect(-W, -mainH * 1.5, W * 2, mainH * 1.5)

  const gndGrad = ctx.createLinearGradient(0, 0, 0, mainH)
  gndGrad.addColorStop(0, '#14201a')
  gndGrad.addColorStop(0.35, '#0e1713')
  gndGrad.addColorStop(1, '#080d0b')
  ctx.fillStyle = gndGrad
  ctx.fillRect(-W, 0, W * 2, mainH * 1.5)

  // Horizon line
  ctx.strokeStyle = 'rgba(130, 210, 255, 0.35)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(-W, 0)
  ctx.lineTo(W, 0)
  ctx.stroke()

  // Perspective projection for runway points (world x, lateral z, alt 0)
  const focal = W * 0.72
  const proj = (wx: number, wz: number) => {
    const dz = wx - st.x
    if (dz < 18) return null
    const sx = ((wz - st.lateral) / dz) * focal
    const sy = ((st.alt + 2.2) / dz) * focal
    return { x: sx, y: sy, dz }
  }

  // Draw runway asphalt polygon from max(x + 20, 0) to RUNWAY_END
  const rStart = Math.max(0, st.x + 22)
  const rEnd = RUNWAY_END
  if (rEnd > rStart) {
    const pFL = proj(rStart, -RUNWAY_HALF_WIDTH)
    const pFR = proj(rStart, RUNWAY_HALF_WIDTH)
    const pBL = proj(rEnd, -RUNWAY_HALF_WIDTH)
    const pBR = proj(rEnd, RUNWAY_HALF_WIDTH)
    if (pFL && pFR && pBL && pBR) {
      ctx.fillStyle = '#20262e'
      ctx.beginPath()
      ctx.moveTo(pFL.x, pFL.y)
      ctx.lineTo(pFR.x, pFR.y)
      ctx.lineTo(pBR.x, pBR.y)
      ctx.lineTo(pBL.x, pBL.y)
      ctx.closePath()
      ctx.fill()

      // Runway edge lines
      ctx.strokeStyle = 'rgba(235, 245, 255, 0.75)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(pFL.x, pFL.y); ctx.lineTo(pBL.x, pBL.y)
      ctx.moveTo(pFR.x, pFR.y); ctx.lineTo(pBR.x, pBR.y)
      ctx.stroke()

      // Ideal touchdown zone highlight (140..320m)
      const zStart = Math.max(IDEAL_TD_START, st.x + 24)
      if (IDEAL_TD_END > zStart) {
        const zFL = proj(zStart, -RUNWAY_HALF_WIDTH * 0.78)
        const zFR = proj(zStart, RUNWAY_HALF_WIDTH * 0.78)
        const zBL = proj(IDEAL_TD_END, -RUNWAY_HALF_WIDTH * 0.78)
        const zBR = proj(IDEAL_TD_END, RUNWAY_HALF_WIDTH * 0.78)
        if (zFL && zFR && zBL && zBR) {
          ctx.fillStyle = 'rgba(64, 217, 138, 0.22)'
          ctx.beginPath()
          ctx.moveTo(zFL.x, zFL.y); ctx.lineTo(zFR.x, zFR.y); ctx.lineTo(zBR.x, zBR.y); ctx.lineTo(zBL.x, zBL.y)
          ctx.closePath()
          ctx.fill()
        }
      }

      // Centerline dashes
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.lineWidth = 2
      for (let d = Math.max(40, Math.ceil((st.x + 30) / 60) * 60); d < rEnd - 40; d += 60) {
        const a = proj(d, 0)
        const b = proj(d + 28, 0)
        if (a && b) {
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
      }

      // Approach lights before threshold
      for (let d = -300; d < 0; d += 50) {
        const p = proj(d, 0)
        if (p) {
          ctx.fillStyle = d === -50 ? '#ff5566' : '#f5d061'
          ctx.beginPath()
          ctx.arc(p.x, p.y, Math.max(1.5, Math.min(4.5, 420 / p.dz)), 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // PAPI lights (left of touchdown zone at x = 180)
      const distToPapi = 180 - st.x
      if (distToPapi > 30) {
        const glideAngleDeg = (Math.atan2(st.alt, distToPapi) * 180) / Math.PI
        // 4 lights: >3.5 all white, 3.2..3.5 3W1R, 2.8..3.2 2W2R, 2.5..2.8 1W3R, <2.5 all red
        const thresholds = [2.5, 2.85, 3.15, 3.5]
        for (let i = 0; i < 4; i++) {
          const lp = proj(180, -RUNWAY_HALF_WIDTH - 10 - i * 4.5)
          if (lp) {
            ctx.fillStyle = glideAngleDeg >= thresholds[i] ? '#ffffff' : '#ff3b4f'
            ctx.beginPath()
            ctx.arc(lp.x, lp.y, Math.max(2.2, Math.min(5, 500 / lp.dz)), 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
    }
  }
  ctx.restore()

  // Center aircraft boresight / flight path marker
  ctx.strokeStyle = '#53f29d'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx - 22, mainH * 0.48); ctx.lineTo(cx - 8, mainH * 0.48); ctx.lineTo(cx - 8, mainH * 0.48 + 5)
  ctx.moveTo(cx + 22, mainH * 0.48); ctx.lineTo(cx + 8, mainH * 0.48); ctx.lineTo(cx + 8, mainH * 0.48 + 5)
  ctx.stroke()
  ctx.fillStyle = '#53f29d'
  ctx.beginPath()
  ctx.arc(cx, mainH * 0.48, 2.5, 0, Math.PI * 2)
  ctx.fill()

  // HUD top telemetry pills
  const kts = Math.round(st.speed * 1.944)
  const windDir = sc.crosswind >= 0 ? '→' : '←'
  const windKts = Math.round(Math.abs(sc.crosswind) * 1.944)

  ctx.fillStyle = 'rgba(7, 12, 20, 0.72)'
  ctx.fillRect(10, 10, 102, 54)
  ctx.fillRect(W - 118, 10, 108, 54)
  ctx.fillRect(cx - 92, 10, 184, 30)

  ctx.font = '700 11px ui-monospace, monospace'
  ctx.fillStyle = '#8fa4bd'
  ctx.fillText('AIRSPEED', 18, 25)
  ctx.fillText('ALT / VSI', W - 110, 25)

  ctx.font = '800 18px ui-monospace, monospace'
  ctx.fillStyle = st.stalled ? '#ff4d5e' : '#e8f4ff'
  ctx.fillText(kts + ' KT', 18, 46)
  ctx.fillStyle = st.alt < 25 ? '#f5c542' : '#e8f4ff'
  ctx.fillText(Math.round(st.alt) + 'm', W - 110, 46)
  ctx.font = '700 12px ui-monospace, monospace'
  ctx.fillStyle = st.vz < -5.2 ? '#ff4d5e' : '#7ce8ff'
  ctx.fillText((st.vz >= 0 ? '+' : '') + st.vz.toFixed(1) + 'm/s', W - 62, 46)

  ctx.textAlign = 'center'
  ctx.font = '700 12px ui-monospace, monospace'
  ctx.fillStyle = '#cfe4ff'
  ctx.fillText(`XWIND ${windDir} ${windKts}KT  |  DIST ${Math.round(-st.x)}m`, cx, 29)

  // Bottom HUD annunciators
  ctx.textAlign = 'left'
  ctx.font = '800 11px ui-monospace, monospace'
  const gearWarn = !st.gear && st.alt < 65
  ctx.fillStyle = st.gear ? '#4ee494' : gearWarn ? '#ff4d5e' : '#f5c542'
  ctx.fillText(st.gear ? '● GEAR DOWN' : '▲ GEAR UP!', 14, mainH - 12)
  ctx.fillStyle = '#7ce8ff'
  ctx.fillText('FLAPS ' + st.flaps, 114, mainH - 12)
  ctx.fillStyle = '#dce6f5'
  ctx.fillText('THR ' + Math.round(st.throttle * 100) + '%', 184, mainH - 12)

  if (st.stalled) {
    ctx.textAlign = 'center'
    ctx.fillStyle = 'rgba(255, 45, 65, 0.9)'
    ctx.fillRect(cx - 56, mainH * 0.28, 112, 26)
    ctx.fillStyle = '#fff'
    ctx.font = '900 14px ui-monospace, monospace'
    ctx.fillText('STALL!', cx, mainH * 0.28 + 18)
  } else if (gearWarn) {
    ctx.textAlign = 'center'
    ctx.fillStyle = 'rgba(245, 166, 35, 0.92)'
    ctx.fillRect(cx - 76, mainH * 0.28, 152, 26)
    ctx.fillStyle = '#111'
    ctx.font = '900 13px ui-monospace, monospace'
    ctx.fillText('DEPLOY GEAR!', cx, mainH * 0.28 + 17)
  }
  ctx.textAlign = 'left'
  ctx.restore()

  // ---- 2. Side Glideslope Profile Strip ----
  ctx.fillStyle = '#090e16'
  ctx.fillRect(0, mainH, W, profH)
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.beginPath()
  ctx.moveTo(0, mainH + 0.5); ctx.lineTo(W, mainH + 0.5)
  ctx.stroke()

  const mapX = (wx: number) => ((wx + 1850) / (1850 + RUNWAY_END + 100)) * (W - 24) + 12
  const groundY = mainH + profH - 14
  const mapY = (alt: number) => groundY - Math.min(profH - 22, (alt / 220) * (profH - 22))

  // Ground line & runway bar
  ctx.strokeStyle = '#2d3b4e'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(12, groundY); ctx.lineTo(W - 12, groundY)
  ctx.stroke()

  ctx.fillStyle = '#6c7d94'
  ctx.fillRect(mapX(0), groundY - 2, mapX(RUNWAY_END) - mapX(0), 5)
  ctx.fillStyle = '#40d98a'
  ctx.fillRect(mapX(IDEAL_TD_START), groundY - 3, mapX(IDEAL_TD_END) - mapX(IDEAL_TD_START), 6)

  // Ideal 3° glideslope dashed line from x=-1800, alt=110 to x=200, alt=0
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = 'rgba(64, 217, 138, 0.45)'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.moveTo(mapX(-1750), mapY(105))
  ctx.lineTo(mapX(200), groundY)
  ctx.stroke()
  ctx.setLineDash([])

  // Plane icon dot on profile
  const px = mapX(st.x)
  const py = mapY(st.alt)
  ctx.fillStyle = st.crashed ? '#ff4d5e' : '#f5c542'
  ctx.beginPath()
  ctx.arc(px, py, 4.5, 0, Math.PI * 2)
  ctx.fill()
}

export function PlaneLanding() {
  const bank = useArcadeBank()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [scenario, setScenario] = useState<PlaneScenario>(() => scenarioFromSeed(424242))
  const [hud, setHud] = useState<PlaneState>(() => initialState(scenarioFromSeed(424242)))
  const [ctrl, setCtrl] = useState<PlaneControl>({ throttle: 0.48, pitch: -1.5, bank: 0, flaps: 1, gear: false })
  const [grade, setGrade] = useState<PlaneGrade | null>(null)
  const [entries, setEntries] = useState<PlaneEntry[]>([])
  const [postMsg, setPostMsg] = useState<string>('')
  const [posting, setPosting] = useState(false)
  const [guestName, setGuestName] = useState<string>(() => {
    try { return localStorage.getItem('plane-last-player') || BANK_ROSTER[0].name } catch { return BANK_ROSTER[0].name }
  })

  const stateRef = useRef<PlaneState>(hud)
  const scenarioRef = useRef<PlaneScenario>(scenario)
  const ctrlRef = useRef<PlaneControl>(ctrl)
  const eventsRef = useRef<PlaneEvent[]>([])
  const runTokenRef = useRef<string>('')
  const phaseRef = useRef<Phase>('idle')

  const loadBoard = useCallback(async () => {
    try {
      const res = await fetch('/api/plane-leaderboard', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      if (data?.ok && Array.isArray(data.entries)) setEntries(data.entries)
    } catch { /* ignore */ }
  }, [])

  useEffect(() => { void loadBoard() }, [loadBoard])

  const recordControl = useCallback((next: PlaneControl) => {
    ctrlRef.current = next
    setCtrl(next)
    if (phaseRef.current === 'flying') {
      const tick = stateRef.current.tick
      const ev: PlaneEvent = [
        tick,
        Math.round(next.throttle * 100),
        Math.round(next.pitch * 10) / 10,
        Math.round(next.bank * 10) / 10,
        next.flaps,
        next.gear ? 1 : 0,
      ]
      const list = eventsRef.current
      if (list.length > 0 && list[list.length - 1][0] === tick) list[list.length - 1] = ev
      else list.push(ev)
    }
  }, [])

  const submitRun = useCallback(async (finalState: PlaneState) => {
    const token = runTokenRef.current
    const g = gradeTouchdown(finalState)
    setGrade(g)
    if (!token) {
      setPostMsg(finalState.landed ? 'Offline practice flight (no server token).' : finalState.reason)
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
          if (data.payout > 0) parts.push(`+${data.payout} SC`)
          if (data.pbBonus > 0) parts.push(`PB +${data.pbBonus}`)
          if (data.topBonus > 0) parts.push(`#1 +${data.topBonus}`)
          setPostMsg(parts.length ? `Verified! ${parts.join(' · ')}` : (finalState.landed ? 'Landing verified on leaderboard.' : finalState.reason))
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
          setPostMsg(finalState.landed ? `Verified for ${guestName}! Sign in to earn SC.` : finalState.reason)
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

  const startFlight = useCallback(async () => {
    let seed = Math.floor(Math.random() * 0x7ffffff0) + 1
    runTokenRef.current = ''
    try {
      const res = await fetch('/api/plane-leaderboard', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.ok && data.runToken && Number.isInteger(data.seed)) {
        seed = data.seed
        runTokenRef.current = data.runToken
      }
    } catch { /* local fallback */ }

    const sc = scenarioFromSeed(seed)
    const init = initialState(sc)
    const initCtrl: PlaneControl = { throttle: init.throttle, pitch: init.pitch, bank: 0, flaps: init.flaps, gear: false }
    scenarioRef.current = sc
    stateRef.current = init
    ctrlRef.current = initCtrl
    eventsRef.current = []
    phaseRef.current = 'flying'
    setScenario(sc)
    setHud(init)
    setCtrl(initCtrl)
    setGrade(null)
    setPostMsg('')
    setPhase('flying')
  }, [])

  // Keyboard controls
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'flying') return
      const c = ctrlRef.current
      if (e.key === 'w' || e.key === 'W') { e.preventDefault(); recordControl({ ...c, pitch: Math.max(-14, c.pitch - 1.5) }) }
      else if (e.key === 's' || e.key === 'S') { e.preventDefault(); recordControl({ ...c, pitch: Math.min(18, c.pitch + 1.5) }) }
      else if (e.key === 'a' || e.key === 'A') { e.preventDefault(); recordControl({ ...c, bank: Math.max(-20, c.bank - 2.5) }) }
      else if (e.key === 'd' || e.key === 'D') { e.preventDefault(); recordControl({ ...c, bank: Math.min(20, c.bank + 2.5) }) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); recordControl({ ...c, throttle: Math.min(1, Math.round((c.throttle + 0.08) * 100) / 100) }) }
      else if (e.key === 'ArrowDown') { e.preventDefault(); recordControl({ ...c, throttle: Math.max(0, Math.round((c.throttle - 0.08) * 100) / 100) }) }
      else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); recordControl({ ...c, flaps: ((c.flaps + 1) % 3) as 0 | 1 | 2 }) }
      else if (e.key === 'g' || e.key === 'G') { e.preventDefault(); recordControl({ ...c, gear: !c.gear }) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [recordControl])

  // Fixed-timestep simulation loop (20 Hz) + canvas render
  useEffect(() => {
    const draw = () => {
      const cv = canvasRef.current
      if (!cv) return
      const ctx = cv.getContext('2d')
      if (!ctx) return
      drawCockpit(ctx, cv.width, cv.height, stateRef.current, scenarioRef.current)
    }
    draw()
    if (phase !== 'flying') return

    let acc = 0
    let last = performance.now()
    let raf = 0

    const loop = (now: number) => {
      acc += Math.min(0.15, (now - last) / 1000)
      last = now
      let finished = false
      while (acc >= DT && phaseRef.current === 'flying') {
        acc -= DT
        const next = stepPlane(stateRef.current, ctrlRef.current, scenarioRef.current)
        stateRef.current = next
        if (next.landed || next.crashed || next.tick >= MAX_TICKS) {
          phaseRef.current = 'done'
          finished = true
          break
        }
      }
      setHud(stateRef.current)
      draw()
      if (finished) {
        setPhase('done')
        void submitRun(stateRef.current)
        return
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [phase, submitRun])

  return (
    <div className="plane-wrap" data-testid="game-plane">
      <div className="plane-head">
        <div>
          <div className="plane-kicker">STACKCADE FLIGHT DECK · FINAL APPROACH</div>
          <h2 className="plane-title">Pile-t Plane Landing</h2>
          <p className="plane-sub">
            Fight the crosswind, manage airspeed &amp; flaps, <b>drop your landing gear</b>, and flare softly into the green touchdown zone.
          </p>
        </div>
        <button type="button" className="plane-launch-btn" onClick={startFlight}>
          {phase === 'flying' ? 'Restart Approach' : phase === 'done' ? 'Fly Again' : 'Start Approach'}
        </button>
      </div>

      <ArcadeCashBar game="plane" />

      {!bank.playerId && (
        <div className="plane-guest-row">
          <label>
            Pilot name:
            <select
              value={guestName}
              onChange={(e) => {
                setGuestName(e.target.value)
                try { localStorage.setItem('plane-last-player', e.target.value) } catch {}
              }}
            >
              {BANK_ROSTER.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
            </select>
          </label>
        </div>
      )}

      <div className="plane-stage">
        <canvas ref={canvasRef} width={640} height={380} className="plane-canvas" />
        {phase === 'idle' && (
          <div className="plane-overlay">
            <div className="plane-overlay-card">
              <h3>Ready for Final Approach</h3>
              <p>Keep PAPI lights <b>2 White / 2 Red</b>, stay centered, drop <b>GEAR</b>, and flare gently at touchdown.</p>
              <button type="button" className="plane-launch-btn" onClick={startFlight}>Begin Approach</button>
            </div>
          </div>
        )}
      </div>

      <div className="plane-controls">
        <div className="plane-ctrl-group">
          <label className="plane-ctrl-label">Throttle <b>{Math.round(ctrl.throttle * 100)}%</b></label>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(ctrl.throttle * 100)}
            disabled={phase !== 'flying'}
            onChange={(e) => recordControl({ ...ctrl, throttle: Number(e.target.value) / 100 })}
          />
        </div>

        <div className="plane-ctrl-group">
          <span className="plane-ctrl-label">Pitch <b>{ctrl.pitch.toFixed(1)}°</b> <small>(W/S)</small></span>
          <div className="plane-btn-row">
            <button type="button" disabled={phase !== 'flying'} onClick={() => recordControl({ ...ctrl, pitch: Math.max(-14, ctrl.pitch - 2) })}>Nose Down</button>
            <button type="button" disabled={phase !== 'flying'} onClick={() => recordControl({ ...ctrl, pitch: 0 })}>Level</button>
            <button type="button" disabled={phase !== 'flying'} onClick={() => recordControl({ ...ctrl, pitch: Math.min(18, ctrl.pitch + 2) })}>Flare Up</button>
          </div>
        </div>

        <div className="plane-ctrl-group">
          <span className="plane-ctrl-label">Bank / Align <b>{ctrl.bank.toFixed(0)}°</b> <small>(A/D)</small></span>
          <div className="plane-btn-row">
            <button type="button" disabled={phase !== 'flying'} onClick={() => recordControl({ ...ctrl, bank: Math.max(-20, ctrl.bank - 3) })}>◀ Left</button>
            <button type="button" disabled={phase !== 'flying'} onClick={() => recordControl({ ...ctrl, bank: 0 })}>Center</button>
            <button type="button" disabled={phase !== 'flying'} onClick={() => recordControl({ ...ctrl, bank: Math.min(20, ctrl.bank + 3) })}>Right ▶</button>
          </div>
        </div>

        <div className="plane-ctrl-group plane-systems">
          <div className="plane-sys-box">
            <span className="plane-ctrl-label">Flaps <small>(F)</small></span>
            <div className="plane-btn-row">
              {([0, 1, 2] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  disabled={phase !== 'flying'}
                  className={ctrl.flaps === f ? 'is-on' : ''}
                  onClick={() => recordControl({ ...ctrl, flaps: f })}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="plane-sys-box">
            <span className="plane-ctrl-label">Landing Gear <small>(G)</small></span>
            <button
              type="button"
              disabled={phase !== 'flying'}
              className={'plane-gear-btn ' + (ctrl.gear ? 'is-down' : 'is-up')}
              onClick={() => recordControl({ ...ctrl, gear: !ctrl.gear })}
            >
              {ctrl.gear ? '● GEAR DOWN' : '▲ DROP GEAR'}
            </button>
          </div>
        </div>
      </div>

      {phase === 'done' && grade && (
        <div className={'plane-debrief ' + (grade.score > 0 ? 'is-landed' : 'is-crash')}>
          <div className="plane-debrief-top">
            <span className="plane-grade">{grade.grade}</span>
            <span className="plane-score">{grade.score} / 1,000 pts</span>
            <button type="button" className="plane-launch-btn" onClick={startFlight}>Next Approach</button>
          </div>
          <div className="plane-debrief-reason">{hud.reason}</div>
          <div className="plane-debrief-stats">
            <div><span>Sink Rate</span><b>{grade.sinkRate} m/s</b><small>{grade.breakdown.sink}/320</small></div>
            <div><span>Centerline</span><b>{grade.centerline} m</b><small>{grade.breakdown.center}/260</small></div>
            <div><span>Touchdown</span><b>{grade.touchdownX} m</b><small>{grade.breakdown.zone}/240</small></div>
            <div><span>Speed</span><b>{grade.speedKts} kts</b><small>{grade.breakdown.speed}/180</small></div>
          </div>
          {(posting || postMsg) && <div className="plane-post-msg">{posting ? 'Verifying flight on server…' : postMsg}</div>}
        </div>
      )}

      <div className="plane-board">
        <h3>Pile-t Plane Landing Leaderboard</h3>
        {entries.length === 0 ? (
          <p className="plane-empty">No landings logged yet. Be the first pilot on the board!</p>
        ) : (
          <div className="plane-table-wrap">
            <table>
              <thead>
                <tr><th>#</th><th>Pilot</th><th>Best</th><th>Grade</th><th>Sink</th><th>Center</th><th>Landings</th></tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={e.id || e.player}>
                    <td>{i + 1}</td>
                    <td><b>{e.player}</b></td>
                    <td>{e.score}</td>
                    <td>{e.grade || '—'}</td>
                    <td>{e.sinkRate != null ? e.sinkRate + ' m/s' : '—'}</td>
                    <td>{e.centerline != null ? e.centerline + ' m' : '—'}</td>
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
