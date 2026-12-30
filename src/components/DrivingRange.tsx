import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BALLS_PER_ROUND,
  CLUBS,
  CLUB_LIST,
  generateTargets,
  recommendClub,
  simulateShot,
  type ClubId,
  type GolfBallResult,
  type GolfShotInput,
  type GolfTarget,
} from '../lib/golfSim'
import { BANK_ROSTER } from '../stackmarketBank'
import { ArcadeCashBar, setArcadeSession, useArcadeBank } from './ArcadeCash'
import './DrivingRange.css'

interface GolfEntry {
  id: string
  player: string
  score: number
  greensHit?: number
  bestShot?: number
  avgProximity?: number
  rounds?: number
  updatedAt: string
}

type RoundPhase = 'idle' | 'playing' | 'done'
type SwingPhase = 'aim' | 'power' | 'accuracy' | 'flight'

function windLabel(deg: number): string {
  const dirs = ['TAIL', 'R-TAIL', 'RIGHT', 'R-HEAD', 'HEAD', 'L-HEAD', 'LEFT', 'L-TAIL']
  return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8]
}

function drawRange(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  target: GolfTarget,
  aimDeg: number,
  clubId: ClubId,
  flight: { result: GolfBallResult; progress: number } | null,
  history: GolfBallResult[],
) {
  ctx.clearRect(0, 0, W, H)

  // Night driving range turf gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#071512')
  bg.addColorStop(0.5, '#0b221b')
  bg.addColorStop(1, '#103024')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Coordinate mapping: tee at (W/2, H - 28), 310 yds = top margin 24
  const teeX = W / 2
  const teeY = H - 26
  const pxPerYdY = (H - 54) / 315
  const pxPerYdX = (W - 40) / 170
  const toScreen = (xYd: number, yYd: number) => ({
    x: teeX + xYd * pxPerYdX,
    y: teeY - yYd * pxPerYdY,
  })

  // Yardage markers & lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.lineWidth = 1
  ctx.font = '700 10px ui-monospace, monospace'
  ctx.fillStyle = 'rgba(180, 220, 200, 0.45)'
  for (const yd of [50, 100, 150, 200, 250, 300]) {
    const p = toScreen(0, yd)
    ctx.beginPath()
    ctx.moveTo(20, p.y)
    ctx.lineTo(W - 20, p.y)
    ctx.stroke()
    ctx.fillText(yd + 'y', 8, p.y - 3)
  }

  // Target green
  const gp = toScreen(target.offsetX, target.dist)
  const grX = target.greenRadius * pxPerYdX
  const grY = target.greenRadius * pxPerYdY
  // Fringe glow
  ctx.fillStyle = 'rgba(52, 211, 153, 0.14)'
  ctx.beginPath()
  ctx.ellipse(gp.x, gp.y, grX * 1.45, grY * 1.45, 0, 0, Math.PI * 2)
  ctx.fill()
  // Putting green
  ctx.fillStyle = 'rgba(34, 197, 94, 0.38)'
  ctx.strokeStyle = '#4ade80'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.ellipse(gp.x, gp.y, grX, grY, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Pin & flag
  ctx.fillStyle = '#0b1410'
  ctx.beginPath()
  ctx.arc(gp.x, gp.y, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(gp.x, gp.y)
  ctx.lineTo(gp.x, gp.y - 22)
  ctx.stroke()
  ctx.fillStyle = '#ff4d5e'
  ctx.beginPath()
  ctx.moveTo(gp.x, gp.y - 22)
  ctx.lineTo(gp.x + 13, gp.y - 17)
  ctx.lineTo(gp.x, gp.y - 12)
  ctx.closePath()
  ctx.fill()

  // Previous balls in this round (subtle dots)
  for (const h of history) {
    const hp = toScreen(h.landX, h.landY)
    ctx.fillStyle = h.onGreen ? 'rgba(74, 222, 128, 0.65)' : 'rgba(226, 232, 240, 0.35)'
    ctx.beginPath()
    ctx.arc(hp.x, hp.y, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Aiming line
  const club = CLUBS[clubId]
  const aimRad = (aimDeg * Math.PI) / 180
  const estYd = club.maxCarry * (1 + club.rollFactor)
  const aimEnd = toScreen(Math.sin(aimRad) * estYd, Math.cos(aimRad) * estYd)
  ctx.save()
  ctx.setLineDash([5, 5])
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(teeX, teeY)
  ctx.lineTo(aimEnd.x, aimEnd.y)
  ctx.stroke()
  ctx.restore()

  // Tee box mat
  ctx.fillStyle = '#1e3a2f'
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'
  ctx.fillRect(teeX - 18, teeY - 5, 36, 10)
  ctx.strokeRect(teeX - 18, teeY - 5, 36, 10)

  // Active ball flight animation (0..0.78 carry arc, 0.78..1.0 roll)
  if (flight) {
    const { result, progress } = flight
    const carryFrac = result.total > 0 ? result.carry / result.total : 0.9
    const carryX = result.landX * carryFrac
    const carryY = result.landY * carryFrac
    const pCarry = toScreen(carryX, carryY)
    const pLand = toScreen(result.landX, result.landY)

    // Draw tracer path up to current progress
    ctx.strokeStyle = '#fde047'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(teeX, teeY)
    const steps = 28
    const maxT = Math.min(1, progress)
    for (let i = 1; i <= steps; i++) {
      const t = (i / steps) * maxT
      let bx: number, by: number, lift: number
      if (t <= 0.78) {
        const u = t / 0.78
        bx = teeX + (pCarry.x - teeX) * u
        by = teeY + (pCarry.y - teeY) * u
        lift = Math.sin(u * Math.PI) * 34
      } else {
        const u = (t - 0.78) / 0.22
        bx = pCarry.x + (pLand.x - pCarry.x) * u
        by = pCarry.y + (pLand.y - pCarry.y) * u
        lift = Math.sin(u * Math.PI) * 5
      }
      ctx.lineTo(bx, by - lift)
    }
    ctx.stroke()

    // Ball dot
    let bx: number, by: number, lift: number
    if (maxT <= 0.78) {
      const u = maxT / 0.78
      bx = teeX + (pCarry.x - teeX) * u
      by = teeY + (pCarry.y - teeY) * u
      lift = Math.sin(u * Math.PI) * 34
    } else {
      const u = (maxT - 0.78) / 0.22
      bx = pCarry.x + (pLand.x - pCarry.x) * u
      by = pCarry.y + (pLand.y - pCarry.y) * u
      lift = Math.sin(u * Math.PI) * 5
    }
    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'
    ctx.beginPath()
    ctx.ellipse(bx, by, 4, 2, 0, 0, Math.PI * 2)
    ctx.fill()
    // Ball
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(bx, by - lift, 4.2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // Ball waiting on tee
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(teeX, teeY, 3.8, 0, Math.PI * 2)
    ctx.fill()
  }

  // HUD Top-Left: Target info
  ctx.fillStyle = 'rgba(7, 13, 18, 0.78)'
  ctx.fillRect(10, 10, 150, 46)
  ctx.fillStyle = '#86efac'
  ctx.font = '800 11px ui-monospace, monospace'
  ctx.fillText(`BALL ${target.ball} / ${BALLS_PER_ROUND}`, 18, 25)
  ctx.fillStyle = '#f8fafc'
  ctx.font = '800 16px ui-monospace, monospace'
  ctx.fillText(`PIN ${target.dist} YDS`, 18, 45)

  // HUD Top-Right: Wind compass
  ctx.fillStyle = 'rgba(7, 13, 18, 0.78)'
  ctx.fillRect(W - 144, 10, 134, 46)
  ctx.fillStyle = '#7ce8ff'
  ctx.font = '800 11px ui-monospace, monospace'
  ctx.fillText(`WIND ${target.windSpeed} MPH`, W - 134, 26)
  ctx.fillStyle = '#cbd5e1'
  ctx.font = '700 11px ui-monospace, monospace'
  ctx.fillText(windLabel(target.windDirDeg), W - 134, 44)

  // Wind arrow
  ctx.save()
  ctx.translate(W - 30, 33)
  ctx.rotate((target.windDirDeg * Math.PI) / 180)
  ctx.strokeStyle = '#7ce8ff'
  ctx.fillStyle = '#7ce8ff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, 11); ctx.lineTo(0, -10)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(0, -12); ctx.lineTo(-4.5, -5); ctx.lineTo(4.5, -5)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

export function DrivingRange() {
  const bank = useArcadeBank()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [roundPhase, setRoundPhase] = useState<RoundPhase>('idle')
  const [swingPhase, setSwingPhase] = useState<SwingPhase>('aim')
  const [targets, setTargets] = useState<GolfTarget[]>(() => generateTargets(77777))
  const [ballIdx, setBallIdx] = useState(0)
  const [club, setClub] = useState<ClubId>('wedge')
  const [aimDeg, setAimDeg] = useState(0)
  const [powerVal, setPowerVal] = useState(0.5)
  const [accVal, setAccVal] = useState(0)
  const [results, setResults] = useState<GolfBallResult[]>([])
  const [lastBall, setLastBall] = useState<GolfBallResult | null>(null)
  const [entries, setEntries] = useState<GolfEntry[]>([])
  const [postMsg, setPostMsg] = useState('')
  const [posting, setPosting] = useState(false)
  const [guestName, setGuestName] = useState<string>(() => {
    try { return localStorage.getItem('golf-last-player') || BANK_ROSTER[0].name } catch { return BANK_ROSTER[0].name }
  })

  const runTokenRef = useRef('')
  const shotsRef = useRef<GolfShotInput[]>([])
  const powerRef = useRef(0.5)
  const accRef = useRef(0)
  const lockedPowerRef = useRef(0.85)
  const flightRef = useRef<{ result: GolfBallResult; progress: number } | null>(null)

  const currentTarget = targets[Math.min(ballIdx, targets.length - 1)]

  const loadBoard = useCallback(async () => {
    try {
      const res = await fetch('/api/golf-leaderboard', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      if (data?.ok && Array.isArray(data.entries)) setEntries(data.entries)
    } catch { /* ignore */ }
  }, [])

  useEffect(() => { void loadBoard() }, [loadBoard])

  const submitRound = useCallback(async (shots: GolfShotInput[], totalScore: number) => {
    const token = runTokenRef.current
    if (!token) {
      setPostMsg(`Practice round complete: ${totalScore} pts (offline).`)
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
            arcade: 'golf',
            runToken: token,
            run: { shots },
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.ok) {
          if (Array.isArray(data.entries)) setEntries(data.entries)
          const parts: string[] = []
          if (data.payout > 0) parts.push(`+${data.payout} SC`)
          if (data.pbBonus > 0) parts.push(`PB +${data.pbBonus}`)
          if (data.topBonus > 0) parts.push(`#1 +${data.topBonus}`)
          setPostMsg(parts.length ? `Verified! ${parts.join(' · ')}` : 'Round verified on leaderboard.')
          setArcadeSession(bank.playerId)
        } else {
          setPostMsg(data.error || 'Could not post round.')
        }
      } else {
        const res = await fetch('/api/golf-leaderboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit',
            player: guestName,
            runToken: token,
            shots,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.ok) {
          if (Array.isArray(data.entries)) setEntries(data.entries)
          setPostMsg(`Verified for ${guestName}! Sign in to earn SC.`)
        } else {
          setPostMsg(data.error || 'Could not post round.')
        }
      }
    } catch {
      setPostMsg('Network error posting round.')
    } finally {
      setPosting(false)
    }
  }, [bank.playerId, guestName])

  const startRound = useCallback(async () => {
    let seed = Math.floor(Math.random() * 0x7ffffff0) + 1
    runTokenRef.current = ''
    try {
      const res = await fetch('/api/golf-leaderboard', {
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

    const tList = generateTargets(seed)
    shotsRef.current = []
    flightRef.current = null
    setTargets(tList)
    setBallIdx(0)
    setClub(recommendClub(tList[0].dist))
    setAimDeg(0)
    setResults([])
    setLastBall(null)
    setPostMsg('')
    setSwingPhase('aim')
    setRoundPhase('playing')
  }, [])

  // Swing meter animation loop (power / accuracy / ball flight)
  useEffect(() => {
    const paint = () => {
      const cv = canvasRef.current
      if (!cv) return
      const ctx = cv.getContext('2d')
      if (!ctx) return
      drawRange(ctx, cv.width, cv.height, currentTarget, aimDeg, club, flightRef.current, results)
    }
    paint()

    if (roundPhase !== 'playing' || swingPhase === 'aim') return

    let raf = 0
    const start = performance.now()
    const loop = (now: number) => {
      const sec = (now - start) / 1000
      if (swingPhase === 'power') {
        // Smooth ping-pong 0.20 .. 1.05
        const cycle = (sec * 1.15) % 2
        const tri = cycle <= 1 ? cycle : 2 - cycle
        const p = Math.round((0.2 + tri * 0.85) * 1000) / 1000
        powerRef.current = p
        setPowerVal(p)
      } else if (swingPhase === 'accuracy') {
        // Smooth ping-pong -1 .. +1
        const cycle = (sec * 1.55) % 2
        const tri = cycle <= 1 ? cycle : 2 - cycle
        const a = Math.round((-1 + tri * 2) * 1000) / 1000
        accRef.current = a
        setAccVal(a)
      } else if (swingPhase === 'flight' && flightRef.current) {
        const prog = Math.min(1, sec / 1.25)
        flightRef.current = { ...flightRef.current, progress: prog }
        paint()
        if (prog >= 1) {
          const res = flightRef.current.result
          flightRef.current = null
          setLastBall(res)
          const nextResults = [...results, res]
          setResults(nextResults)
          if (ballIdx + 1 >= BALLS_PER_ROUND) {
            setRoundPhase('done')
            setSwingPhase('aim')
            const total = nextResults.reduce((s, r) => s + r.points, 0)
            void submitRound(shotsRef.current, total)
          } else {
            const nextIdx = ballIdx + 1
            setBallIdx(nextIdx)
            setClub(recommendClub(targets[nextIdx].dist))
            setAimDeg(0)
            setSwingPhase('aim')
          }
          return
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [roundPhase, swingPhase, currentTarget, aimDeg, club, results, ballIdx, targets, submitRound])

  const handleSwingAction = useCallback(() => {
    if (roundPhase !== 'playing') return
    if (swingPhase === 'aim') {
      powerRef.current = 0.2
      setPowerVal(0.2)
      setSwingPhase('power')
    } else if (swingPhase === 'power') {
      lockedPowerRef.current = powerRef.current
      accRef.current = -1
      setAccVal(-1)
      setSwingPhase('accuracy')
    } else if (swingPhase === 'accuracy') {
      const shot: GolfShotInput = {
        club,
        aimDeg,
        power: lockedPowerRef.current,
        accuracy: accRef.current,
      }
      shotsRef.current = [...shotsRef.current, shot]
      const res = simulateShot(currentTarget, shot)
      flightRef.current = { result: res, progress: 0 }
      setSwingPhase('flight')
    }
  }, [roundPhase, swingPhase, club, aimDeg, currentTarget])

  // Spacebar triggers swing meter
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && roundPhase === 'playing' && swingPhase !== 'flight') {
        e.preventDefault()
        handleSwingAction()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [roundPhase, swingPhase, handleSwingAction])

  const totalScore = results.reduce((s, r) => s + r.points, 0)
  const greensHit = results.filter((r) => r.onGreen).length
  const avgProx = results.length ? (results.reduce((s, r) => s + r.proximity, 0) / results.length).toFixed(1) : '—'

  return (
    <div className="golf-wrap" data-testid="game-golf">
      <div className="golf-head">
        <div>
          <div className="golf-kicker">STACKCADE STACKING RANGE · 10-BALL SESSION</div>
          <h2 className="golf-title">Stacking Range</h2>
          <p className="golf-sub">
            Pick your club, read the wind, aim for the green, and nail the 3-tap swing meter across 10 target pins.
          </p>
        </div>
        <button type="button" className="golf-start-btn" onClick={startRound}>
          {roundPhase === 'playing' ? 'Restart Bucket' : roundPhase === 'done' ? 'New 10-Ball Bucket' : 'Start 10-Ball Bucket'}
        </button>
      </div>

      <ArcadeCashBar game="golf" />

      {!bank.playerId && (
        <div className="golf-guest-row">
          <label>
            Golfer name:
            <select
              value={guestName}
              onChange={(e) => {
                setGuestName(e.target.value)
                try { localStorage.setItem('golf-last-player', e.target.value) } catch {}
              }}
            >
              {BANK_ROSTER.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
            </select>
          </label>
        </div>
      )}

      <div className="golf-stage">
        <canvas ref={canvasRef} width={640} height={360} className="golf-canvas" />
        {roundPhase === 'idle' && (
          <div className="golf-overlay">
            <div className="golf-overlay-card">
              <h3>Grab a 10-Ball Bucket</h3>
              <p>Tap <b>Start Swing</b>, tap again to set <b>Power</b>, and tap a third time in the green zone for a pure strike.</p>
              <button type="button" className="golf-start-btn" onClick={startRound}>Tee Up Ball 1</button>
            </div>
          </div>
        )}
      </div>

      {roundPhase === 'playing' && (
        <div className="golf-controls">
          <div className="golf-clubs" role="group" aria-label="Club selection">
            {CLUB_LIST.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={swingPhase !== 'aim'}
                className={'golf-club-btn ' + (club === c.id ? 'is-active' : '')}
                onClick={() => setClub(c.id)}
              >
                <b>{c.name}</b>
                <small>{c.maxCarry}y</small>
              </button>
            ))}
          </div>

          <div className="golf-aim-row">
            <span>Aim <b>{aimDeg > 0 ? `+${aimDeg}° R` : aimDeg < 0 ? `${aimDeg}° L` : '0° Center'}</b></span>
            <input
              type="range"
              min={-25}
              max={25}
              step={1}
              value={aimDeg}
              disabled={swingPhase !== 'aim'}
              onChange={(e) => setAimDeg(Number(e.target.value))}
            />
          </div>

          <div className="golf-meter-box">
            <div className="golf-meter-labels">
              <span>Power: <b>{Math.round((swingPhase === 'power' ? powerVal : lockedPowerRef.current) * 100)}%</b></span>
              <span>Sweet Spot Accuracy</span>
            </div>
            <div className="golf-meter-bars">
              <div className="golf-bar-track">
                <div
                  className="golf-bar-fill"
                  style={{ width: `${Math.min(100, Math.round(((swingPhase === 'power' ? powerVal : swingPhase === 'aim' ? 0 : lockedPowerRef.current) / 1.05) * 100))}%` }}
                />
              </div>
              <div className="golf-acc-track">
                <div className="golf-acc-sweet" />
                <div
                  className="golf-acc-needle"
                  style={{ left: `${((swingPhase === 'accuracy' ? accVal : 0) + 1) * 50}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              className="golf-swing-btn"
              disabled={swingPhase === 'flight'}
              onClick={handleSwingAction}
            >
              {swingPhase === 'aim'
                ? '1 · Start Swing (Space / Tap)'
                : swingPhase === 'power'
                ? '2 · Lock Power!'
                : swingPhase === 'accuracy'
                ? '3 · Strike Sweet Spot!'
                : 'Ball in Flight…'}
            </button>
          </div>
        </div>
      )}

      {lastBall && (
        <div className="golf-shot-banner">
          <b>Ball {lastBall.ball}: {lastBall.label}</b> · Carry {lastBall.carry}y + Roll {lastBall.roll}y = <b>{lastBall.total}y</b> · {lastBall.proximity}y from pin · <span className="golf-pts">+{lastBall.points} pts</span>
        </div>
      )}

      <div className="golf-scorecard">
        <div className="golf-sc-head">
          <span>Scorecard ({results.length}/{BALLS_PER_ROUND})</span>
          <span>Total: <b>{totalScore}</b> pts · Greens: <b>{greensHit}</b> · Avg Prox: <b>{avgProx}y</b></span>
        </div>
        <div className="golf-sc-grid">
          {Array.from({ length: BALLS_PER_ROUND }).map((_, i) => {
            const r = results[i]
            return (
              <div key={i} className={'golf-sc-cell ' + (r ? (r.onGreen ? 'is-green' : 'is-done') : i === ballIdx && roundPhase === 'playing' ? 'is-now' : '')}>
                <span>#{i + 1}</span>
                <b>{r ? r.points : '—'}</b>
              </div>
            )
          })}
        </div>
      </div>

      {roundPhase === 'done' && (
        <div className="golf-debrief">
          <div className="golf-debrief-top">
            <h3>Round Complete · {totalScore} / 1,500 pts</h3>
            <button type="button" className="golf-start-btn" onClick={startRound}>Hit Another Bucket</button>
          </div>
          <p>Greens Hit: <b>{greensHit}/10</b> · Avg Proximity: <b>{avgProx} yds</b></p>
          {(posting || postMsg) && <div className="golf-post-msg">{posting ? 'Verifying 10 shots on server…' : postMsg}</div>}
        </div>
      )}

      <div className="golf-board">
        <h3>Stacking Range Leaderboard</h3>
        {entries.length === 0 ? (
          <p className="golf-empty">No buckets logged yet. Step up to the tee!</p>
        ) : (
          <div className="golf-table-wrap">
            <table>
              <thead>
                <tr><th>#</th><th>Golfer</th><th>Best</th><th>Greens</th><th>Avg Prox</th><th>Best Ball</th><th>Rounds</th></tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={e.id || e.player}>
                    <td>{i + 1}</td>
                    <td><b>{e.player}</b></td>
                    <td>{e.score}</td>
                    <td>{e.greensHit ?? '—'}/10</td>
                    <td>{e.avgProximity != null ? e.avgProximity + 'y' : '—'}</td>
                    <td>{e.bestShot ?? '—'}</td>
                    <td>{e.rounds ?? 1}</td>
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
