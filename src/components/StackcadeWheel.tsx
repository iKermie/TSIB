import { useEffect, useMemo, useRef, useState } from 'react'
import { BANK_ROSTER, getRememberChoice, loadBank } from '../stackmarketBank'
import { setArcadeSession, useArcadeBank } from './ArcadeCash'
import { RememberBrowser } from './RememberBrowser'
import './StackcadeWheel.css'

interface WheelWedge {
  value: number
  label: string
  kind: 'cash' | 'big' | 'mega' | 'jackpot'
  color: string
  text: string
}

// Matches VISUAL_WEDGES in api_src/stackcade-wheel.js 1:1
const WEDGES: WheelWedge[] = [
  { value: 1000,   label: '1K',   kind: 'cash',    color: '#182230', text: '#e8eef7' },
  { value: 5000,   label: '5K',   kind: 'cash',    color: '#1b3b4b', text: '#7ce8ff' },
  { value: 1000,   label: '1K',   kind: 'cash',    color: '#141d28', text: '#e8eef7' },
  { value: 25000,  label: '25K',  kind: 'big',     color: '#3a2254', text: '#e2b5ff' },
  { value: 1000,   label: '1K',   kind: 'cash',    color: '#182230', text: '#e8eef7' },
  { value: 5000,   label: '5K',   kind: 'cash',    color: '#1b3b4b', text: '#7ce8ff' },
  { value: 1000,   label: '1K',   kind: 'cash',    color: '#141d28', text: '#e8eef7' },
  { value: 50000,  label: '50K',  kind: 'mega',    color: '#5a1e2e', text: '#ff8da8' },
  { value: 1000,   label: '1K',   kind: 'cash',    color: '#182230', text: '#e8eef7' },
  { value: 100000, label: '100K', kind: 'jackpot', color: '#6b4d08', text: '#ffe17d' },
]

const ODDS = [
  { label: '1,000 SC', pct: '70%', tier: 'cash' },
  { label: '5,000 SC', pct: '20%', tier: 'cash' },
  { label: '25,000 SC', pct: '7%', tier: 'big' },
  { label: '50,000 SC', pct: '2.5%', tier: 'mega' },
  { label: '100,000 SC', pct: '0.5%', tier: 'jackpot' },
]

interface PlayerWheelState {
  lastDay: string | null
  spunToday: boolean
  spinsUsedToday?: number
  spinsAllowed?: number
  spinsLeft?: number
  bonusActive?: boolean
  spins: number
  total: number
  last: { id: string; day: string; peg: number; wedge?: number; label?: string; kind?: string; payout: number; at: string } | null
}

function nextEtMidnightCountdown(): string {
  const now = new Date()
  // Compute current Eastern Time wall clock components
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const parts: Record<string, number> = {}
  for (const p of fmt.formatToParts(now)) {
    if (p.type === 'hour' || p.type === 'minute' || p.type === 'second') parts[p.type] = Number(p.value)
  }
  const h = (parts.hour || 0) % 24
  const m = parts.minute || 0
  const s = parts.second || 0
  const secsLeft = Math.max(1, 86400 - (h * 3600 + m * 60 + s))
  const rh = Math.floor(secsLeft / 3600)
  const rm = Math.floor((secsLeft % 3600) / 60)
  const rs = secsLeft % 60
  return `${String(rh).padStart(2, '0')}:${String(rm).padStart(2, '0')}:${String(rs).padStart(2, '0')}`
}

function wedgePath(index: number, total: number, r: number): string {
  const step = (Math.PI * 2) / total
  const a0 = index * step - Math.PI / 2 - step / 2
  const a1 = a0 + step
  const x0 = Math.cos(a0) * r
  const y0 = Math.sin(a0) * r
  const x1 = Math.cos(a1) * r
  const y1 = Math.sin(a1) * r
  return `M 0 0 L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`
}

export function StackcadeWheel() {
  const bank = useArcadeBank()
  const [wheelMap, setWheelMap] = useState<Record<string, PlayerWheelState>>({})
  const [spinning, setSpinning] = useState(false)
  const [rotation, setRotation] = useState(0)
  const [banner, setBanner] = useState<{ kind: 'win' | 'info' | 'err'; text: string } | null>(null)
  const [countdown, setCountdown] = useState(nextEtMidnightCountdown)
  const [signInOpen, setSignInOpen] = useState(false)
  const [pick, setPick] = useState<string>(() => {
    try {
      const last = localStorage.getItem('bj-last-player') || ''
      return BANK_ROSTER.some((p) => p.id === last) ? last : BANK_ROSTER[0].id
    } catch { return BANK_ROSTER[0].id }
  })
  const [pin, setPin] = useState('')
  const [signBusy, setSignBusy] = useState(false)
  const [signErr, setSignErr] = useState('')
  const lockRef = useRef(false)

  useEffect(() => {
    const id = window.setInterval(() => setCountdown(nextEtMidnightCountdown()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const res = await fetch('/api/stackmarket-bank', { cache: 'no-store' })
        if (!res.ok) return
        const data = await res.json()
        if (alive && data?.stackcadeWheel?.players) {
          setWheelMap(data.stackcadeWheel.players)
        }
      } catch {
        // ignore offline/preview read
      }
    })()
    return () => { alive = false }
  }, [bank.playerId])

  const playerWheel = useMemo<PlayerWheelState | null>(() => {
    if (!bank.playerId) return null
    return wheelMap[bank.playerId] ?? null
  }, [bank.playerId, wheelMap])

  const bonusActive = Boolean(bank.playerId && playerWheel?.bonusActive)
  const spinsLeft = playerWheel && typeof playerWheel.spinsLeft === 'number' ? playerWheel.spinsLeft : (playerWheel?.spunToday ? 0 : 1)
  const spunToday = bank.playerId ? spinsLeft <= 0 : false

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault()
    if (signBusy) return
    if (!/^\d{4}$/.test(pin)) { setSignErr('Enter your 4-digit PIN.'); return }
    setSignBusy(true)
    setSignErr('')
    try {
      const res = await fetch('/api/stackmarket-bank', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', playerId: pick, pin, remember: getRememberChoice() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) { setSignErr(data.error || 'Could not sign in.'); return }
      try { localStorage.setItem('bj-last-player', pick) } catch {}
      setPin('')
      setSignInOpen(false)
      setArcadeSession(pick)
      void loadBank()
    } catch {
      setSignErr('Bank unreachable.')
    } finally {
      setSignBusy(false)
    }
  }

  async function handleSpin() {
    if (lockRef.current || spinning || spunToday) return
    if (!bank.playerId) {
      setSignInOpen(true)
      return
    }
    lockRef.current = true
    setSpinning(true)
    setBanner(null)
    try {
      const res = await fetch('/api/stackmarket-bank', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stackcade_wheel_spin' }),
      })
      const data = await res.json().catch(() => ({}))
      if (data?.stackcadeWheel?.players) setWheelMap(data.stackcadeWheel.players)
      if (res.status === 401 || data.needsBank) {
        setSpinning(false)
        lockRef.current = false
        setSignInOpen(true)
        setBanner({ kind: 'err', text: 'Sign in with your bank PIN to spin.' })
        return
      }
      if (res.status === 409 || data.alreadySpun) {
        setSpinning(false)
        lockRef.current = false
        const amt = data?.last?.payout ? ` (${Number(data.last.payout).toLocaleString()} SC)` : ''
        setBanner({ kind: 'info', text: `Already spun today${amt}. Next spin at midnight ET.` })
        return
      }
      if (!res.ok || !data.ok) {
        setSpinning(false)
        lockRef.current = false
        setBanner({ kind: 'err', text: data.error || 'Wheel unavailable right now.' })
        return
      }

      const wedgeIdx = Number.isInteger(data.wedge) ? data.wedge : 0
      const stepDeg = 360 / WEDGES.length
      const targetAngle = (360 - wedgeIdx * stepDeg) % 360
      const extraSpins = 360 * 6
      const jitter = (Math.random() - 0.5) * (stepDeg * 0.45)
      setRotation((prev) => {
        const base = prev - (prev % 360)
        return base + extraSpins + targetAngle + jitter
      })

      window.setTimeout(() => {
        setSpinning(false)
        lockRef.current = false
        const payout = Number(data.payout) || 0
        setBanner({
          kind: 'win',
          text: `+${payout.toLocaleString()} SC credited! Balance: ${Number(data.balance || 0).toLocaleString()} SC`,
        })
        if (bank.playerId) setArcadeSession(bank.playerId)
      }, 4500)
    } catch {
      setSpinning(false)
      lockRef.current = false
      setBanner({ kind: 'err', text: 'Could not reach the bank. Try again.' })
    }
  }

  return (
    <section className="scw-card" data-testid="stackcade-wheel">
      <div className="scw-left">
        <div className="scw-kicker">STACKCADE DAILY WHEEL · FREE SPIN</div>
        <h2 className="scw-title">Spin for up to 100,000 SC</h2>
        <p className="scw-sub">
          1 free spin per Stacker every day · resets at midnight ET (<span className="scw-mono">{countdown}</span>)
        </p>

        <div className="scw-odds" aria-label="Daily wheel odds">
          {ODDS.map((o) => (
            <span key={o.label} className={`scw-odd scw-odd-${o.tier}`}>
              <b>{o.label}</b> <em>{o.pct}</em>
            </span>
          ))}
        </div>

        {bonusActive && (
          <div className="scw-bonus" data-testid="stackcade-launch-bonus">
            {spinsLeft} {spinsLeft === 1 ? 'spin' : 'spins'} left today 🎉 launch bonus
          </div>
        )}

        <div className="scw-actions">
          {!bank.playerId ? (
            <button type="button" className="scw-btn scw-btn-primary" onClick={() => setSignInOpen((v) => !v)}>
              {signInOpen ? 'Close Sign-In' : 'Sign in to Spin'}
            </button>
          ) : (
            <button
              type="button"
              className="scw-btn scw-btn-primary"
              disabled={spinning || spunToday}
              onClick={handleSpin}
            >
              {spinning ? 'Spinning…' : spunToday ? 'Spun Today ✓' : bonusActive && (playerWheel?.spinsUsedToday ?? 0) > 0 ? 'Spin Bonus Spin' : 'Spin Daily Wheel'}
            </button>
          )}
          {bank.playerId && (
            <span className="scw-acct">
              Signed in as <b>{bank.player}</b>
              {bank.balance !== null && <> · <b>{bank.balance.toLocaleString()} SC</b></>}
            </span>
          )}
        </div>

        {spunToday && playerWheel?.last && !banner && (
          <div className="scw-banner scw-banner-info">
            Today&apos;s spin: <b>+{playerWheel.last.payout.toLocaleString()} SC</b> · Resets in <span className="scw-mono">{countdown}</span>
          </div>
        )}
        {banner && (
          <div className={`scw-banner scw-banner-${banner.kind}`}>{banner.text}</div>
        )}

        {signInOpen && !bank.playerId && (
          <form className="scw-signin" onSubmit={handleSignIn}>
            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Stacker">
              {BANK_ROSTER.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="4-digit PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              aria-label="4-digit bank PIN"
            />
            <button type="submit" className="scw-btn scw-btn-primary" disabled={signBusy}>
              {signBusy ? 'Signing in…' : 'Sign In'}
            </button>
            <RememberBrowser />
            {signErr && <div className="scw-err">{signErr}</div>}
          </form>
        )}
      </div>

      <div className="scw-right">
        <div className="scw-wheel-wrap">
          <div className="scw-pointer" aria-hidden="true" />
          <svg
            className="scw-wheel-svg"
            viewBox="-120 -120 240 240"
            role="img"
            aria-label="Stackcade Daily Wheel"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? 'transform 4.4s cubic-bezier(0.12, 0.85, 0.16, 1)' : 'none',
            }}
          >
            <circle cx="0" cy="0" r="115" fill="#0d131c" stroke="#2c3a4f" strokeWidth="4" />
            {WEDGES.map((w, i) => {
              const angleDeg = (i * 360) / WEDGES.length
              return (
                <g key={i}>
                  <path d={wedgePath(i, WEDGES.length, 110)} fill={w.color} stroke="#0a0f16" strokeWidth="1.8" />
                  <g transform={`rotate(${angleDeg})`}>
                    <text
                      x="0"
                      y="-72"
                      textAnchor="middle"
                      fill={w.text}
                      fontSize={w.label.length >= 4 ? '12' : '14'}
                      fontWeight="800"
                      letterSpacing="0.04em"
                    >
                      {w.label}
                    </text>
                  </g>
                </g>
              )
            })}
            <circle cx="0" cy="0" r="24" fill="#0b1018" stroke="#f5c542" strokeWidth="3" />
            <text x="0" y="4" textAnchor="middle" fill="#f5c542" fontSize="9.5" fontWeight="800">SC</text>
          </svg>
        </div>
      </div>
    </section>
  )
}
