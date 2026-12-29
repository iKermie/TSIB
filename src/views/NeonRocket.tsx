import { useCallback, useEffect, useRef, useState } from 'react'
import { ArcadeRoundScores } from '../components/ArcadeScores'
import { formatCash } from '../lib/slipParse'
import { BANK_ROSTER, fetchSession, getRememberChoice, scrubLegacySession, type BankSession } from '../stackmarketBank'
import { RememberBrowser, SessionActions } from '../components/RememberBrowser'

// Neon Rocket — crash game. Live mode is fully server-authoritative (the server draws the
// crash point and computes every payout); this component only animates the shared curve.
const GROWTH = 0.16 // must match api/stackmarket-bank.js
const MIN_STAKE = 10
const MAX_STAKE = 5000
const MAX_POINT = 50
const PRACTICE_KEY = 'neon_rocket_practice_v1'
const PRACTICE_START = 1000
const PRACTICE_DELAY_MS = 1500
const STAKE_CHIPS = [25, 50, 100, 250, 500]
const API = '/api/stackmarket-bank'

type Phase = 'idle' | 'launching' | 'countdown' | 'flying' | 'cashed' | 'crashed'

interface Flight {
  phase: Phase
  practice: boolean
  roundId: string
  stake: number
  auto: number | null
  startMs: number // flight start on the server clock
  offset: number // server clock − local clock (what the display uses; only ever slews forward)
  targetOffset: number // best (tightest lower-bound) estimate of the server clock offset
  crashPoint: number | null // known only after the round settles (or locally in practice)
  cashMult: number | null
  payout: number
  pending: boolean // a cash out request is in flight
  lockMult: number | null // multiplier frozen on screen the instant Cash Out was pressed
  cashSent: boolean // a cash out was sent this flight (its answer beats a crash-reveal poll)
  autoSent: boolean
  endedAtLocal: number
  // Ghost flight: after a settled cash out the rocket keeps flying (win already banked) up to the
  // real crash point so the player sees where it would've overloaded. Purely visual.
  ghostBaseMs: number // curve time the ghost flight starts from (the cash-out point)
  ghostT0: number // local performance.now() when the ghost flight started (0 = none)
  ghostDone: boolean // reached the crash point (or was cancelled by a new launch)
  crashLogged: boolean // crash point pushed to the recent-crashes strip (exactly once)
  winText: string
  gen: number
}

interface LogRow {
  id: string
  practice: boolean
  stake: number
  mult: number | null
  crash: number
  net: number
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; hue: number }

const idle = (gen = 0): Flight => ({
  phase: 'idle', practice: true, roundId: '', stake: 0, auto: null, startMs: 0, offset: 0, targetOffset: 0, crashPoint: null,
  cashMult: null, payout: 0, pending: false, lockMult: null, cashSent: false, autoSent: false, endedAtLocal: 0,
  ghostBaseMs: 0, ghostT0: 0, ghostDone: false, crashLogged: false, winText: '', gen,
})

function multAt(ms: number) {
  return Math.floor(Math.exp(GROWTH * Math.max(0, ms) / 1000) * 100 + 1e-9) / 100
}

function msAt(mult: number) {
  return (Math.log(Math.max(1, mult)) / GROWTH) * 1000
}

// Ghost multiplier: the same curve, continued on the local clock from the cash-out point.
function ghostMult(f: Flight, now = performance.now()) {
  if (f.crashPoint === null) return f.cashMult ?? 1
  return Math.min(f.crashPoint, multAt(f.ghostBaseMs + Math.max(0, now - f.ghostT0)))
}

function practiceCrash() {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  const unit = (buf[0] + 1) / 0x100000000
  // Mirrors the server curve: 5.5% at 1.00x, 7% at 1.01x, then P(crash >= x) = 0.875 * (1.02 / x)^(4/3)
  if (unit > 1 - 0.055) return 1
  if (unit > 0.875) return 1.01
  return Math.min(MAX_POINT, Math.max(1.02, Math.floor(1.02 * Math.pow(0.875 / unit, 0.75) * 100 + 1e-9) / 100))
}

function readPractice() {
  try {
    const raw = localStorage.getItem(PRACTICE_KEY)
    const value = raw === null ? NaN : Number(raw)
    return Number.isFinite(value) && value >= 0 && value <= 10_000_000 ? Math.floor(value) : PRACTICE_START
  } catch {
    return PRACTICE_START
  }
}

function multClass(mult: number) {
  if (mult < 2) return 'low'
  if (mult < 10) return 'mid'
  return 'high'
}

// Server clock sync. serverNow is stamped right before the response is sent (after any Drive
// work), so serverNow − receive time is a lower bound on the true offset that is off only by the
// download time (~tens of ms). RTT-midpoint would be WRONG here: the server spends 0.5–2s on Drive
// before stamping, which would push the estimate ahead of the server. The tightest (largest)
// lower bound wins, and the displayed offset slews forward so the rocket never jumps back.
function noteServerClock(f: Flight, serverNow: unknown, receivedAt: number, first = false) {
  if (typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return
  const sample = serverNow - receivedAt
  if (first) {
    f.offset = sample
    f.targetOffset = sample
  } else if (sample > f.targetOffset) f.targetOffset = sample
}

function slewClock(f: Flight) {
  const gap = f.targetOffset - f.offset
  if (gap > 0) f.offset += Math.min(gap, 6)
}

async function api(body: Record<string, unknown>) {
  const response = await fetch(API, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
  return { status: response.status, data: data ?? {} }
}

function errorText(status: number, data: Record<string, unknown>) {
  if (status === 403 && !data.error) return 'Slow down a sec — too many requests.'
  if (status === 429) return 'Too many requests — give it a few seconds.'
  if (status === 503 || status >= 500) return 'Bank is busy right now — try again.'
  return typeof data.error === 'string' ? data.error : 'Something went wrong — try again.'
}

// ---- Neon Rocket Biggest Payout leaderboard (real Stack Cash flights only) ----
interface NeonLeaderRow { playerId: string; flights: number; wagered: number; returned: number; net: number; biggestWin: number; bestMultiplier: number; lastFlightAt: string | null }
interface NeonHitRow { playerId: string; payout: number; wagered: number; net: number; multiplier: number; at: string | null }

function neonName(id: string) {
  return BANK_ROSTER.find((p) => p.id === id)?.name ?? id
}
function neonSigned(n: number) {
  const v = Math.round(n)
  return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toLocaleString('en-US')
}
function neonNetClass(n: number) {
  return n > 0 ? 'rr-net-up' : n < 0 ? 'rr-net-down' : 'rr-net-flat'
}
function neonWhen(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'
}
const neonFmt = (n: number) => Math.round(n).toLocaleString('en-US')

function NeonLeaderboard({ players, hits, loaded }: { players: NeonLeaderRow[]; hits: NeonHitRow[]; loaded: boolean }) {
  const [tab, setTab] = useState<'hits' | 'players'>('hits')
  const empty = <p className="rr-lb-empty" data-testid="neon-lb-empty">{loaded ? 'No real Stack Cash cash-outs on the board yet — sign in on StackMarket and cash out to claim #1.' : 'Loading leaderboard…'}</p>
  return (
    <section className="rr-lb neon-lb" data-testid="neon-leaderboard">
      <div className="rr-lb-head">
        <div>
          <div className="kicker">Real Stack Cash only · practice flights never count</div>
          <h3>Neon Rocket Biggest Payout Leaderboard</h3>
        </div>
        <div className="rr-lb-tabs" role="tablist" aria-label="Leaderboard view">
          <button type="button" role="tab" aria-selected={tab === 'hits'} className={`chip ${tab === 'hits' ? 'active' : ''}`} onClick={() => setTab('hits')} data-testid="neon-lb-tab-hits">Biggest Payouts</button>
          <button type="button" role="tab" aria-selected={tab === 'players'} className={`chip ${tab === 'players' ? 'active' : ''}`} onClick={() => setTab('players')} data-testid="neon-lb-tab-players">Player Highs / Net</button>
        </div>
      </div>
      {tab === 'hits' ? (
        hits.length === 0 ? empty : (
          <div className="rr-lb-scroll">
            <table className="rr-lb-table" data-testid="neon-lb-hits">
              <thead><tr><th>#</th><th>Player</th><th>Payout</th><th>Cashed at</th><th>Wagered</th><th>Net</th><th className="rr-lb-when">When</th></tr></thead>
              <tbody>
                {hits.map((h, i) => (
                  <tr key={`${h.playerId}-${h.at ?? i}-${i}`} className={i === 0 ? 'rr-lb-top' : ''}>
                    <td>{i === 0 ? '👑 1' : i + 1}</td>
                    <td className="rr-lb-player">{neonName(h.playerId)}</td>
                    <td className="rr-lb-payout">{neonFmt(h.payout)} SC</td>
                    <td>{h.multiplier.toFixed(2)}x</td>
                    <td>{neonFmt(h.wagered)}</td>
                    <td className={neonNetClass(h.net)}>{neonSigned(h.net)}</td>
                    <td className="rr-lb-when muted">{neonWhen(h.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : players.length === 0 ? empty : (
        <div className="rr-lb-scroll">
          <table className="rr-lb-table" data-testid="neon-lb-players">
            <thead><tr><th>#</th><th>Player</th><th>Best Hit</th><th>Best x</th><th>Net SC</th><th>Flights</th><th>Wagered</th></tr></thead>
            <tbody>
              {players.map((r, i) => (
                <tr key={r.playerId} className={i === 0 ? 'rr-lb-top' : ''}>
                  <td>{i === 0 ? '👑 1' : i + 1}</td>
                  <td className="rr-lb-player">{neonName(r.playerId)}</td>
                  <td className="rr-lb-payout">{neonFmt(r.biggestWin)} SC</td>
                  <td>{r.bestMultiplier > 0 ? r.bestMultiplier.toFixed(2) + 'x' : '—'}</td>
                  <td className={neonNetClass(r.net)}>{neonSigned(r.net)}</td>
                  <td>{neonFmt(r.flights)}</td>
                  <td>{neonFmt(r.wagered)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function NeonRocket({ embedded = false }: { embedded?: boolean } = {}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const armedRef = useRef(false)
  const embeddedRef = useRef(embedded)
  embeddedRef.current = embedded
  const multRef = useRef<HTMLDivElement | null>(null)
  const ghostRef = useRef<HTMLDivElement | null>(null)
  const flightRef = useRef<Flight>(idle())
  const particlesRef = useRef<Particle[]>([])
  const sessionRef = useRef<BankSession | null>(null)
  const iconRef = useRef<HTMLImageElement | null>(null)

  const [session, setSession] = useState<BankSession | null>(null)
  const [bankOnline, setBankOnline] = useState<boolean | null>(null)
  const [balance, setBalance] = useState<number | null>(null)
  const [practiceBank, setPracticeBank] = useState(readPractice)
  const [practiceMode, setPracticeMode] = useState(true)
  const [stake, setStake] = useState(50)
  const [stakeText, setStakeText] = useState('50')
  const [autoOn, setAutoOn] = useState(false)
  const [autoText, setAutoText] = useState('2.00')
  const [phase, setPhase] = useState<Phase>('idle')
  const [notice, setNotice] = useState('')
  const [cashing, setCashing] = useState(false)
  const [lockLabel, setLockLabel] = useState('')
  const [ghost, setGhost] = useState<{ crash: number; done: boolean } | null>(null)
  const [history, setHistory] = useState<number[]>([])
  const [log, setLog] = useState<LogRow[]>([])
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [unlockId, setUnlockId] = useState<string>(BANK_ROSTER[0].id)
  const [unlockPin, setUnlockPin] = useState('')
  const [unlockError, setUnlockError] = useState('')
  const [unlockBusy, setUnlockBusy] = useState(false)
  const [neonLbPlayers, setNeonLbPlayers] = useState<NeonLeaderRow[]>([])
  const [neonLbHits, setNeonLbHits] = useState<NeonHitRow[]>([])
  const [neonLbLoaded, setNeonLbLoaded] = useState(false)

  const live = Boolean(session) && bankOnline === true && !practiceMode
  const playerName = session ? BANK_ROSTER.find((row) => row.id === session.playerId)?.name ?? session.playerId : ''

  const refreshBank = useCallback(async () => {
    try {
      const response = await fetch(API, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      const data = (await response.json().catch(() => null)) as { ok?: boolean; accounts?: Record<string, { balance?: number }>; recentCrashes?: number[]; neonLeaderboard?: NeonLeaderRow[]; neonBiggestPayouts?: NeonHitRow[] } | null
      if (!response.ok || !data || data.ok !== true || !data.accounts) throw new Error('offline')
      setBankOnline(true)
      if (Array.isArray(data.neonLeaderboard)) setNeonLbPlayers(data.neonLeaderboard.filter((r) => r && typeof r.playerId === 'string'))
      if (Array.isArray(data.neonBiggestPayouts)) setNeonLbHits(data.neonBiggestPayouts.filter((r) => r && typeof r.playerId === 'string'))
      if (Array.isArray(data.neonLeaderboard) || Array.isArray(data.neonBiggestPayouts)) setNeonLbLoaded(true)
      if (Array.isArray(data.recentCrashes)) setHistory((current) => (current.length ? current : data.recentCrashes!.slice(-12).reverse()))
      const id = sessionRef.current?.playerId
      if (id && typeof data.accounts[id]?.balance === 'number') setBalance(data.accounts[id].balance!)
    } catch {
      setBankOnline(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void fetchSession().then((saved) => {
      if (!active) return
      if (saved) {
        sessionRef.current = saved
        setSession(saved)
        setPracticeMode(false)
      }
      void refreshBank()
    })
    const img = new Image()
    img.src = '/agents/Neon_displayIcon.png'
    img.onload = () => { iconRef.current = img }
    return () => { active = false }
  }, [refreshBank])

  useEffect(() => {
    localStorage.setItem(PRACTICE_KEY, String(practiceBank))
  }, [practiceBank])

  const dropSession = useCallback(() => {
    scrubLegacySession()
    sessionRef.current = null
    setSession(null)
    setBalance(null)
    setPracticeMode(true)
  }, [])

  const unlockBank = async () => {
    if (!/^\d{4}$/.test(unlockPin)) {
      setUnlockError('Enter your 4-digit PIN.')
      return
    }
    setUnlockBusy(true)
    setUnlockError('')
    try {
      const { status, data } = await api({ action: 'unlock', playerId: unlockId, pin: unlockPin, remember: getRememberChoice() })
      if (status === 200 && data.ok === true) {
        const next = { playerId: unlockId }
        scrubLegacySession()
        sessionRef.current = next
        setSession(next)
        setPracticeMode(false)
        setUnlockOpen(false)
        setUnlockPin('')
        setBankOnline(true)
        const accounts = (data.state as { accounts?: Record<string, { balance?: number }> } | undefined)?.accounts
        if (accounts && typeof accounts[unlockId]?.balance === 'number') setBalance(accounts[unlockId].balance!)
        else void refreshBank()
      } else if (status === 409) setUnlockError('That bank is not claimed yet — claim it in StackMarket with a code from Kermie.')
      else if (status === 429) setUnlockError((typeof data?.error === 'string' ? data.error : 'Too many PIN attempts. Try again later.'))
      else if (status === 401) setUnlockError('Wrong PIN — try again')
      else setUnlockError('Bank unavailable right now.')
    } catch {
      setUnlockError('Bank unavailable right now.')
    }
    setUnlockBusy(false)
  }

  // ---- flight lifecycle ----
  const serverNow = (f: Flight) => Date.now() + f.offset

  const finish = useCallback((f: Flight, result: { cashed: boolean; mult: number | null; crash: number; payout: number; balance?: number }) => {
    if (flightRef.current !== f || f.phase === 'cashed' || f.phase === 'crashed' || f.phase === 'idle') return
    const shownBefore = displayMult(f)
    f.crashPoint = result.crash
    f.cashMult = result.cashed ? result.mult : null
    f.payout = result.payout
    f.pending = false
    f.phase = result.cashed ? 'cashed' : 'crashed'
    f.lockMult = null
    f.endedAtLocal = performance.now()
    if (result.cashed && result.mult !== null) {
      // Win is banked. Start the ghost flight from what was on screen (never below the cash-out
      // point, never past the crash) so the rocket keeps climbing with no jump.
      f.ghostBaseMs = msAt(Math.min(result.crash, Math.max(result.mult, shownBefore)))
      f.ghostT0 = performance.now()
      f.ghostDone = false
      f.winText = 'Cashed out at ' + result.mult.toFixed(2) + 'x · +' + formatCash(result.payout)
      setGhost({ crash: result.crash, done: false })
    } else {
      burst(f)
      logCrash(f)
      setGhost(null)
    }
    setPhase(f.phase)
    setCashing(false)
    setLockLabel('')
    if (f.practice) setPracticeBank((value) => value + result.payout)
    else if (typeof result.balance === 'number') setBalance(result.balance)
    setNotice(result.cashed ? f.winText : 'Neon overloaded at ' + result.crash.toFixed(2) + 'x')
    setLog((current) => [{ id: f.roundId, practice: f.practice, stake: f.stake, mult: result.cashed ? result.mult : null, crash: result.crash, net: result.payout - f.stake }, ...current].slice(0, 10))
  }, [])

  // Push a settled round's crash point to the recent-crashes strip exactly once.
  function logCrash(f: Flight) {
    if (f.crashLogged || f.crashPoint === null) return
    f.crashLogged = true
    const crash = f.crashPoint
    setHistory((current) => [crash, ...current].slice(0, 12))
  }

  // A new launch cancels a ghost flight still in the air (its crash point still gets logged).
  function endGhost(prev: Flight) {
    if (prev.phase === 'cashed' && !prev.ghostDone) {
      prev.ghostDone = true
      logCrash(prev)
    }
    setGhost(null)
  }

  function burst(f: Flight) {
    const canvas = canvasRef.current
    if (!canvas) return
    const tip = tipPosition(canvas, Math.min(f.crashPoint ?? 1, displayMult(f)))
    const parts: Particle[] = []
    for (let i = 0; i < 70; i += 1) {
      const a = Math.random() * Math.PI * 2
      const s = 1 + Math.random() * 5
      parts.push({ x: tip.x, y: tip.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, hue: Math.random() < 0.5 ? 190 : 330 })
    }
    particlesRef.current = parts
  }

  const applyServerResult = useCallback((f: Flight, data: Record<string, unknown>) => {
    if (typeof data.crashPoint !== 'number') return false
    finish(f, {
      cashed: data.cashedOut === true,
      mult: typeof data.multiplier === 'number' ? data.multiplier : null,
      crash: data.crashPoint,
      payout: typeof data.payout === 'number' ? data.payout : 0,
      balance: typeof data.balance === 'number' ? data.balance : undefined,
    })
    return true
  }, [finish])

  // Long-poll the server until the round settles (crash reveal or auto cash out).
  const watchRound = useCallback(async (f: Flight) => {
    let failures = 0
    while (flightRef.current === f && (f.phase === 'countdown' || f.phase === 'flying')) {
      const s = sessionRef.current
      if (!s) return
      try {
        // After a cash out was sent, only a plain (fresh-read) status call may settle the flight:
        // the cash out's own answer is authoritative, so a crash reveal never overrides a click.
        const wait = !f.cashSent
        const { status, data } = await api({ action: 'crash_status', playerId: s.playerId, roundId: f.roundId, wait })
        const receivedAt = Date.now()
        if (flightRef.current !== f) return
        if (status === 200 && data.flying === false) {
          if (f.pending) {
            await new Promise((resolve) => setTimeout(resolve, 600))
            continue
          }
          if (f.cashSent && wait) continue
          applyServerResult(f, data)
          return
        }
        if (status === 200) {
          noteServerClock(f, data.serverNow, receivedAt)
          failures = 0
          if (!wait) {
            await new Promise((resolve) => setTimeout(resolve, 1000))
            continue
          }
          await new Promise((resolve) => setTimeout(resolve, 400))
          continue
        }
        if (status === 401) {
          dropSession()
          setNotice('Bank locked — unlock again. Your flight still settles on the server.')
          return
        }
        failures += 1
      } catch {
        failures += 1
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(4000, 600 * failures)))
    }
  }, [applyServerResult, dropSession])

  const launch = useCallback(async () => {
    const current = flightRef.current
    if (current.phase === 'launching' || current.phase === 'countdown' || current.phase === 'flying') return
    const auto = autoOn ? Math.floor(Number(autoText) * 100 + 1e-6) / 100 : null
    if (auto !== null && (!Number.isFinite(auto) || auto < 1.01 || auto > MAX_POINT)) {
      setNotice('Auto cash out must be 1.01x–' + MAX_POINT + 'x')
      return
    }
    if (!Number.isInteger(stake) || stake < MIN_STAKE || stake > MAX_STAKE) {
      setNotice('Bet ' + MIN_STAKE + '–' + MAX_STAKE.toLocaleString() + ' SC')
      return
    }
    particlesRef.current = []
    const f: Flight = { ...idle(current.gen + 1), stake, auto }
    if (!live) {
      if (stake > practiceBank) {
        setNotice('Not enough practice cash — hit Refill.')
        return
      }
      f.practice = true
      f.roundId = 'p' + Date.now().toString(36)
      f.crashPoint = practiceCrash()
      f.startMs = Date.now() + PRACTICE_DELAY_MS
      f.phase = 'countdown'
      endGhost(current)
      flightRef.current = f
      setPracticeBank((value) => value - stake)
      setPhase('countdown')
      setNotice('')
      return
    }
    const s = sessionRef.current
    if (!s) return
    if (balance !== null && stake > balance) {
      setNotice('Not enough StackCash for that bet.')
      return
    }
    f.practice = false
    f.phase = 'launching'
    endGhost(current)
    flightRef.current = f
    setPhase('launching')
    setNotice('')
    try {
      const body: Record<string, unknown> = { action: 'crash_wager', playerId: s.playerId, stake }
      if (auto !== null) body.autoCashout = auto
      const { status, data } = await api(body)
      if (flightRef.current !== f) return
      if (status === 200 && typeof data.roundId === 'string' && typeof data.startedAt === 'string') {
        const receivedAt = Date.now()
        f.roundId = data.roundId
        // Lock the countdown + flight timer to the server's startedAt (see noteServerClock).
        noteServerClock(f, data.serverNow, receivedAt, true)
        f.startMs = new Date(data.startedAt).getTime()
        f.auto = typeof data.autoCashout === 'number' ? data.autoCashout : null
        f.phase = 'countdown'
        if (typeof data.balance === 'number') setBalance(data.balance)
        setPhase('countdown')
        void watchRound(f)
        return
      }
      flightRef.current = idle(f.gen)
      setPhase('idle')
      if (status === 401) {
        dropSession()
        setNotice('Bank locked — unlock again to fly for real StackCash.')
        return
      }
      if (status === 409) setNotice('Your last flight is still in the air — give it a few seconds.')
      else setNotice(errorText(status, data))
      void refreshBank()
    } catch {
      flightRef.current = idle(f.gen)
      setPhase('idle')
      setNotice('Bank unreachable — check your connection.')
      void refreshBank()
    }
  }, [autoOn, autoText, balance, dropSession, live, practiceBank, refreshBank, stake, watchRound])

  const cashOut = useCallback(async (auto = false) => {
    const f = flightRef.current
    if (f.phase !== 'flying' || f.pending) return
    // Freeze exactly what the player saw at the click (2 decimals, same as the readout).
    const clicked = multAt(serverNow(f) - f.startMs)
    const shown = auto && f.auto !== null ? Math.min(f.auto, clicked) : clicked
    if (f.practice) {
      const crash = f.crashPoint ?? 1
      if (shown < crash) finish(f, { cashed: true, mult: shown, crash, payout: Math.floor(f.stake * shown) })
      return
    }
    const s = sessionRef.current
    if (!s) return
    f.pending = true
    f.cashSent = true
    f.lockMult = shown
    const label = 'Locking ' + shown.toFixed(2) + 'x…'
    setCashing(true)
    setLockLabel(label)
    setNotice(label)
    try {
      const body: Record<string, unknown> = { action: 'crash_cashout', playerId: s.playerId, roundId: f.roundId, clientMultiplier: shown }
      if (auto) body.auto = true
      const { status, data } = await api(body)
      if (flightRef.current !== f) {
        setCashing(false)
        setLockLabel('')
        return
      }
      if ((status === 200 || status === 409) && applyServerResult(f, data)) return
      setCashing(false)
      setLockLabel('')
      f.pending = false
      f.lockMult = null
      window.setTimeout(() => { f.autoSent = false }, 900)
      if (status === 401) {
        dropSession()
        setNotice('Bank locked — unlock again. Your flight still settles on the server.')
        return
      }
      setNotice(errorText(status, data))
    } catch {
      setCashing(false)
      setLockLabel('')
      f.pending = false
      f.lockMult = null
      window.setTimeout(() => { f.autoSent = false }, 900)
      setNotice('Network hiccup — tap Cash Out again.')
    }
  }, [applyServerResult, dropSession, finish])

  // ---- render loop ----
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    const stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.4 + 0.3, s: Math.random() * 0.6 + 0.2 }))
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()
    let lastPhase: Phase = 'idle'
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame)
      const f = flightRef.current
      slewClock(f)
      // phase transitions driven by the clock
      if (f.phase === 'countdown' && serverNow(f) >= f.startMs) {
        f.phase = 'flying'
      }
      if (f.phase === 'flying') {
        const m = multAt(serverNow(f) - f.startMs)
        if (f.practice && f.crashPoint !== null && m >= f.crashPoint) {
          finish(f, { cashed: false, mult: null, crash: f.crashPoint, payout: 0 })
        } else if (f.auto !== null && m >= f.auto && !f.autoSent && !f.pending) {
          f.autoSent = true
          void cashOut(true)
        }
      }
      if (f.phase === 'cashed' && !f.ghostDone && f.ghostT0 > 0 && f.crashPoint !== null && ghostMult(f) >= f.crashPoint) {
        f.ghostDone = true
        burst(f)
        logCrash(f)
        setGhost({ crash: f.crashPoint, done: true })
        setNotice(f.winText + " · Would've crashed at " + f.crashPoint.toFixed(2) + 'x')
      }
      if (f.phase !== lastPhase) {
        lastPhase = f.phase
        setPhase(f.phase)
      }
      draw(ctx, canvas, f, stars, t)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cashOut, finish])

  function displayMult(f: Flight) {
    if (f.phase === 'idle' || f.phase === 'launching' || f.phase === 'countdown') return 1
    if (f.phase === 'crashed' && f.crashPoint !== null) return f.crashPoint
    if (f.phase === 'cashed' && f.cashMult !== null) {
      if (f.ghostT0 <= 0) return f.cashMult
      return f.ghostDone && f.crashPoint !== null ? f.crashPoint : ghostMult(f)
    }
    if (f.lockMult !== null) return f.lockMult
    return multAt(serverNow(f) - f.startMs)
  }

  function tipPosition(canvas: HTMLCanvasElement, mult: number) {
    const w = canvas.width
    const h = canvas.height
    const pad = Math.round(Math.min(w, h) * 0.08)
    const elapsed = msAt(mult)
    const spanMs = Math.max(8000, elapsed * 1.15)
    const topMult = Math.max(2, mult * 1.2)
    const x = pad + (elapsed / spanMs) * (w - pad * 2)
    const y = h - pad - ((mult - 1) / (topMult - 1)) * (h - pad * 2)
    return { x, y, spanMs, topMult, pad }
  }

  function draw(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, f: Flight, stars: { x: number; y: number; r: number; s: number }[], t: number) {
    const w = canvas.width
    const h = canvas.height
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    ctx.clearRect(0, 0, w, h)
    const bg = ctx.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, '#0b0620')
    bg.addColorStop(1, '#05070d')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
    const flying = f.phase === 'flying' || (f.phase === 'cashed' && !f.ghostDone)
    for (const star of stars) {
      const drift = flying ? (t * 0.00004 * star.s) % 1 : 0
      const x = ((star.x - drift + 1) % 1) * w
      ctx.fillStyle = 'rgba(200,220,255,' + (0.25 + star.s * 0.5) + ')'
      ctx.fillRect(x, star.y * h, star.r * dpr, star.r * dpr)
    }
    const mult = displayMult(f)
    const tip = tipPosition(canvas, mult)
    // grid + axis labels
    ctx.strokeStyle = 'rgba(92, 240, 255, 0.08)'
    ctx.lineWidth = 1
    ctx.font = 11 * dpr + 'px Barlow Condensed, sans-serif'
    ctx.fillStyle = 'rgba(244, 238, 230, 0.45)'
    const steps = 4
    for (let i = 0; i <= steps; i += 1) {
      const y = h - tip.pad - (i / steps) * (h - tip.pad * 2)
      ctx.beginPath()
      ctx.moveTo(tip.pad, y)
      ctx.lineTo(w - tip.pad, y)
      ctx.stroke()
      ctx.fillText((1 + (i / steps) * (tip.topMult - 1)).toFixed(2) + 'x', 4 * dpr, y - 3 * dpr)
    }
    // curve
    if (f.phase !== 'idle' && f.phase !== 'launching' && f.phase !== 'countdown') {
      const crashed = f.phase === 'crashed'
      const ghosting = f.phase === 'cashed' && f.cashMult !== null && f.ghostT0 > 0
      const elapsed = msAt(mult)
      const toXY = (ms: number) => {
        const m = Math.exp((GROWTH * ms) / 1000)
        return { x: tip.pad + (ms / tip.spanMs) * (w - tip.pad * 2), y: h - tip.pad - ((m - 1) / (tip.topMult - 1)) * (h - tip.pad * 2) }
      }
      const trace = (fromMs: number, toMs: number, points: number) => {
        for (let i = 0; i <= points; i += 1) {
          const p = toXY(fromMs + ((toMs - fromMs) * i) / points)
          if (i === 0) ctx.moveTo(p.x, p.y)
          else ctx.lineTo(p.x, p.y)
        }
      }
      // solid curve up to the cash-out point (or the live tip)
      const solidMs = ghosting ? Math.min(elapsed, msAt(f.cashMult!)) : elapsed
      const solidEnd = toXY(solidMs)
      ctx.beginPath()
      trace(0, solidMs, 90)
      ctx.lineWidth = 4 * dpr
      ctx.strokeStyle = crashed ? '#ff4655' : f.phase === 'cashed' ? '#3dcc7a' : '#5cf0ff'
      ctx.shadowColor = ctx.strokeStyle
      ctx.shadowBlur = 18 * dpr
      ctx.stroke()
      ctx.lineTo(solidEnd.x, h - tip.pad)
      ctx.lineTo(tip.pad, h - tip.pad)
      ctx.closePath()
      ctx.shadowBlur = 0
      ctx.fillStyle = crashed ? 'rgba(255,70,85,0.10)' : f.phase === 'cashed' ? 'rgba(61,204,122,0.10)' : 'rgba(92,240,255,0.10)'
      ctx.fill()
      // ghost trail: dashed, translucent, after the cash-out point
      if (ghosting && elapsed > solidMs) {
        ctx.save()
        ctx.beginPath()
        trace(solidMs, elapsed, 60)
        ctx.setLineDash([10 * dpr, 8 * dpr])
        ctx.lineDashOffset = f.ghostDone ? 0 : -t * 0.03 * dpr
        ctx.lineWidth = 3 * dpr
        ctx.strokeStyle = f.ghostDone ? 'rgba(255,70,85,0.7)' : 'rgba(200,220,255,0.55)'
        ctx.stroke()
        ctx.restore()
      }
      const label = (text: string, x: number, y: number, color: string) => {
        const width = ctx.measureText(text).width
        const lx = x + 10 * dpr + width > w - 4 * dpr ? x - 10 * dpr - width : x + 10 * dpr
        const ly = Math.min(h - 4 * dpr, Math.max(12 * dpr, y + 16 * dpr))
        ctx.fillStyle = color
        ctx.fillText(text, lx, ly)
      }
      if (f.cashMult !== null) {
        const c = toXY(msAt(f.cashMult))
        ctx.save()
        ctx.shadowColor = '#3dcc7a'
        ctx.shadowBlur = 16 * dpr
        ctx.fillStyle = '#3dcc7a'
        ctx.beginPath()
        ctx.arc(c.x, c.y, 6 * dpr, 0, Math.PI * 2)
        ctx.fill()
        ctx.shadowBlur = 0
        ctx.strokeStyle = 'rgba(61,204,122,0.55)'
        ctx.lineWidth = 2 * dpr
        ctx.beginPath()
        ctx.arc(c.x, c.y, (10 + Math.sin(t / 220) * 2) * dpr, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
        label('YOU · ' + f.cashMult.toFixed(2) + 'x', c.x, c.y, '#3dcc7a')
      }
      if (ghosting && f.ghostDone && f.crashPoint !== null) {
        ctx.save()
        ctx.strokeStyle = '#ff4655'
        ctx.lineWidth = 2.5 * dpr
        const r = 6 * dpr
        ctx.beginPath()
        ctx.moveTo(tip.x - r, tip.y - r)
        ctx.lineTo(tip.x + r, tip.y + r)
        ctx.moveTo(tip.x + r, tip.y - r)
        ctx.lineTo(tip.x - r, tip.y + r)
        ctx.stroke()
        ctx.restore()
        label('BOOM · ' + f.crashPoint.toFixed(2) + 'x', tip.x, tip.y - 26 * dpr, '#ff8d98')
      }
      if (ghosting && !f.ghostDone) {
        ctx.save()
        ctx.globalAlpha = 0.45
        drawRocket(ctx, tip.x, tip.y, dpr, t)
        ctx.restore()
      } else if (!crashed && !ghosting) drawRocket(ctx, tip.x, tip.y, dpr, t)
    } else {
      drawRocket(ctx, tip.pad + 14 * dpr, h - tip.pad - 10 * dpr, dpr, t, f.phase === 'countdown' || f.phase === 'launching')
    }
    // explosion
    const parts = particlesRef.current
    if (parts.length) {
      for (const p of parts) {
        p.x += p.vx * dpr
        p.y += p.vy * dpr
        p.vy += 0.05
        p.life -= 0.012
        if (p.life <= 0) continue
        ctx.fillStyle = 'hsla(' + p.hue + ', 100%, 65%, ' + p.life + ')'
        ctx.fillRect(p.x, p.y, 3 * dpr, 3 * dpr)
      }
      particlesRef.current = parts.filter((p) => p.life > 0)
    }
    // big multiplier readout (DOM for crisp text)
    const el = multRef.current
    if (el) {
      let text = mult.toFixed(2) + 'x'
      let cls = 'nr-mult'
      if (f.phase === 'countdown') {
        const left = Math.max(0, (f.startMs - serverNow(f)) / 1000)
        text = 'T-' + left.toFixed(1)
        cls += ' wait'
      } else if (f.phase === 'launching') {
        text = 'FUELING…'
        cls += ' wait'
      } else if (f.phase === 'idle') {
        text = 'READY'
        cls += ' wait'
      } else if (f.phase === 'flying' && f.lockMult !== null) cls += ' locking'
      else if (f.phase === 'crashed') cls += ' crashed'
      else if (f.phase === 'cashed') {
        cls += ' cashed'
        if (f.cashMult !== null) text = f.cashMult.toFixed(2) + 'x'
      }
      if (el.textContent !== text) el.textContent = text
      if (el.className !== cls) el.className = cls
    }
    const gel = ghostRef.current
    if (gel) {
      let gtext = ''
      let gcls = 'nr-ghost-mult'
      if (f.phase === 'cashed' && f.ghostT0 > 0 && f.crashPoint !== null) {
        if (f.ghostDone) {
          gtext = "Would've crashed at " + f.crashPoint.toFixed(2) + 'x'
          gcls += ' done'
        } else gtext = 'Ghost ' + mult.toFixed(2) + 'x'
      }
      if (gel.textContent !== gtext) gel.textContent = gtext
      if (gel.className !== gcls) gel.className = gcls
    }
  }

  function drawRocket(ctx: CanvasRenderingContext2D, x: number, y: number, dpr: number, t: number, shaking = false) {
    ctx.save()
    const jitter = shaking ? Math.sin(t / 30) * 1.5 * dpr : 0
    ctx.translate(x + jitter, y)
    ctx.rotate(-Math.PI / 5)
    const s = 1.15 * dpr
    // flame
    const flick = 0.75 + Math.random() * 0.5
    const flame = ctx.createLinearGradient(-26 * s, 0, -4 * s, 0)
    flame.addColorStop(0, 'rgba(255,70,200,0)')
    flame.addColorStop(1, 'rgba(92,240,255,0.95)')
    ctx.fillStyle = flame
    ctx.beginPath()
    ctx.moveTo(-6 * s, -5 * s)
    ctx.lineTo(-6 * s - 22 * s * flick, 0)
    ctx.lineTo(-6 * s, 5 * s)
    ctx.closePath()
    ctx.fill()
    // body
    ctx.shadowColor = '#5cf0ff'
    ctx.shadowBlur = 16 * dpr
    ctx.fillStyle = '#e9fbff'
    ctx.beginPath()
    ctx.moveTo(16 * s, 0)
    ctx.quadraticCurveTo(6 * s, -8 * s, -8 * s, -6 * s)
    ctx.lineTo(-8 * s, 6 * s)
    ctx.quadraticCurveTo(6 * s, 8 * s, 16 * s, 0)
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.fillStyle = '#ff4fd8'
    ctx.beginPath()
    ctx.moveTo(-8 * s, -6 * s)
    ctx.lineTo(-13 * s, -11 * s)
    ctx.lineTo(-3 * s, -6 * s)
    ctx.moveTo(-8 * s, 6 * s)
    ctx.lineTo(-13 * s, 11 * s)
    ctx.lineTo(-3 * s, 6 * s)
    ctx.fill()
    const icon = iconRef.current
    if (icon) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(4 * s, 0, 4.2 * s, 0, Math.PI * 2)
      ctx.clip()
      ctx.translate(4 * s, 0)
      ctx.rotate(Math.PI / 5)
      ctx.drawImage(icon, -4.2 * s, -4.2 * s, 8.4 * s, 8.4 * s)
      ctx.restore()
    } else {
      ctx.fillStyle = '#3c78ff'
      ctx.beginPath()
      ctx.arc(4 * s, 0, 3.2 * s, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // keyboard: Space / Enter launches or cashes out (not while typing)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return
      // Embedded on Ian's profile: Space only controls the rocket while a flight is running or
      // after the player clicked/tapped inside the embedded game, so page scrolling stays free.
      if (embeddedRef.current && !armedRef.current) {
        const ph = flightRef.current.phase
        if (ph !== 'flying' && ph !== 'launching' && ph !== 'countdown') return
      }
      const target = event.target as HTMLElement | null
      // The Launch/Cash Out button itself acts on keydown (a focused button would otherwise
      // only fire on keyup, a beat late); other inputs/buttons keep their own Space behavior.
      const onAction = Boolean(target && target.closest('.neon-action'))
      if (!onAction && target && target.closest('input, textarea, select, button, [contenteditable="true"]')) return
      event.preventDefault()
      if (event.repeat) return
      const f = flightRef.current
      if (f.phase === 'flying') void cashOut(false)
      else if (f.phase === 'idle' || f.phase === 'cashed' || f.phase === 'crashed') void launch()
    }
    const onKeyUp = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.code === 'Space' && target && target.closest('.neon-action')) event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [cashOut, launch])

  const inFlight = phase === 'launching' || phase === 'countdown' || phase === 'flying'
  const shownBalance = live ? balance : practiceBank
  const pending = cashing

  const setStakeValue = (value: number) => {
    const clean = Math.max(MIN_STAKE, Math.min(MAX_STAKE, Math.floor(value)))
    setStake(clean)
    setStakeText(String(clean))
  }

  let actionLabel = live ? 'Launch · ' + formatCash(stake) : 'Practice launch · ' + stake
  if (phase === 'launching') actionLabel = 'Fueling…'
  else if (phase === 'countdown') actionLabel = 'Launching…'
  else if (phase === 'flying') actionLabel = pending ? lockLabel || 'Locking…' : 'Cash out'

  return (
    <div className="neon-page nr-page">
      <div className="flappy-hud">
        <div>
          <div className="kicker">Arcade · Crash game · StackCash</div>
          <h2>Neon Rocket</h2>
        </div>
        <div className="flappy-chips">
          <span className={live ? 'flappy-chip nr-mode live' : 'flappy-chip nr-mode'}>{live ? 'Real StackCash' : 'Practice · free play'}</span>
          <span className="flappy-chip" data-testid="nr-balance">
            {live ? 'Bank' : 'Practice'} <b>{shownBalance === null ? '—' : formatCash(shownBalance)}</b>
          </span>
          {!live && practiceBank < MIN_STAKE * 5 && !inFlight && (
            <button className="ghost" type="button" onClick={() => setPracticeBank(PRACTICE_START)}>Refill</button>
          )}
        </div>
      </div>

      <BankPanel
        name={playerName}
        unlocked={Boolean(session)}
        online={bankOnline}
        practiceMode={practiceMode}
        inFlight={inFlight}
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
        onToggleMode={() => setPracticeMode((value) => !value)}
      />

      <div className="neon-layout" onPointerDownCapture={() => { armedRef.current = true }} onFocusCapture={() => { armedRef.current = true }}>
        <div className="neon-stage panel nr-stage">
          <div className="nr-canvas-wrap">
            <canvas ref={canvasRef} className="neon-canvas" aria-label="Neon Rocket flight" />
            <div ref={multRef} className="nr-mult wait" aria-live="off">READY</div>
            <div ref={ghostRef} className="nr-ghost-mult" data-testid="nr-ghost-mult" aria-live="off" />
            {phase === 'cashed' && ghost && (
              <div className={ghost.done ? 'nr-ghost-pill done' : 'nr-ghost-pill'} data-testid="nr-ghost">
                {ghost.done ? 'Win locked in' : 'Watching · win locked in'}
              </div>
            )}
            {notice && <div className={phase === 'crashed' ? 'nr-notice bad' : phase === 'cashed' ? 'nr-notice good' : 'nr-notice'} role="status">{notice}</div>}
          </div>
          <div className="neon-history" aria-label="Recent crashes">
            {history.length === 0 && <span className="muted">No flights yet</span>}
            {history.map((value, index) => (
              <span key={index + '-' + value} className={multClass(value)}>{value.toFixed(2)}x</span>
            ))}
          </div>
        </div>

        <div className="neon-controls panel">
          <label>
            <span className="kicker">Bet (SC)</span>
            <input
              className="field"
              type="text"
              inputMode="numeric"
              value={stakeText}
              disabled={inFlight}
              aria-label="Bet amount"
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, '').slice(0, 5)
                setStakeText(digits)
                const value = Number(digits)
                if (digits) setStake(Math.min(MAX_STAKE, value))
              }}
              onBlur={() => setStakeValue(Number(stakeText) || MIN_STAKE)}
            />
          </label>
          <div className="nr-chips">
            {STAKE_CHIPS.map((value) => (
              <button key={value} type="button" className={stake === value ? 'chip on' : 'chip'} disabled={inFlight} onClick={() => setStakeValue(value)}>{value}</button>
            ))}
            <button type="button" className="chip" disabled={inFlight} onClick={() => setStakeValue(stake / 2)}>½</button>
            <button type="button" className="chip" disabled={inFlight} onClick={() => setStakeValue(stake * 2)}>2×</button>
          </div>
          <div className="nr-auto">
            <label className="nr-check">
              <input type="checkbox" checked={autoOn} disabled={inFlight} onChange={(event) => setAutoOn(event.target.checked)} />
              <span>Auto cash out</span>
            </label>
            <input
              className="field"
              type="text"
              inputMode="decimal"
              value={autoText}
              disabled={inFlight || !autoOn}
              aria-label="Auto cash out multiplier"
              onChange={(event) => setAutoText(event.target.value.replace(/[^\d.]/g, '').slice(0, 5))}
              onBlur={() => {
                const value = Number(autoText)
                const clean = Number.isFinite(value) ? Math.min(MAX_POINT, Math.max(1.01, value)) : 2
                setAutoText(clean.toFixed(2))
              }}
            />
            <span className="muted">x</span>
          </div>
          <button
            type="button"
            data-testid="nr-action"
            className={phase === 'flying' ? 'solid neon-action bail' : 'solid neon-action'}
            disabled={phase === 'launching' || phase === 'countdown' || (phase === 'flying' && pending)}
            onClick={() => (phase === 'flying' ? void cashOut(false) : void launch())}
          >
            {actionLabel}
          </button>
          <p className="muted nr-fine">
            Bet {MIN_STAKE}–{MAX_STAKE.toLocaleString()} SC · Cash out before Neon overloads. Crash point is locked on the server at launch and capped at {MAX_POINT}x. Space bar works too.
          </p>
          <div className="neon-flights">
            <span className="kicker">Your flights</span>
            {log.length === 0 && <span className="muted">Launch to start your log.</span>}
            {log.map((row) => (
              <div key={row.id} className="nr-log">
                <span>{row.practice ? 'Practice' : 'Live'} · {row.stake}</span>
                <span>{row.mult !== null ? row.mult.toFixed(2) + 'x' : 'Boom ' + row.crash.toFixed(2) + 'x'}</span>
                <b className={row.net >= 0 ? 'up' : 'down'}>{row.net >= 0 ? '+' : ''}{row.net}</b>
              </div>
            ))}
          </div>
        </div>
      </div>

      <ArcadeRoundScores game="neon" round={log.length && !inFlight ? {
        id: log[0].id,
        score: log[0].mult !== null ? Math.round(log[0].mult * 100) : 0,
        won: log[0].mult !== null,
        practice: log[0].practice,
      } : null} />
      <NeonLeaderboard players={neonLbPlayers} hits={neonLbHits} loaded={neonLbLoaded} />
    </div>
  )
}

function BankPanel({
  name, unlocked, online, practiceMode, inFlight, open, pickId, pin, error, busy,
  onOpen, onPick, onPin, onUnlock, onSignOut, onToggleMode,
}: {
  name: string
  unlocked: boolean
  online: boolean | null
  practiceMode: boolean
  inFlight: boolean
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
  onToggleMode: () => void
}) {
  if (unlocked) {
    return (
      <div className="flappy-picker flappy-bank">
        <div className="flappy-bank-row">
          <span className="kicker">{practiceMode ? 'Practice mode' : 'Live bank'}</span>
          <span>
            {online === false ? 'StackMarket bank offline — practice only for now' : practiceMode ? <>Signed in as <b>{name}</b> · flying with free practice cash</> : <>Flying as <b>{name}</b> · real StackCash</>}
          </span>
          <span className="nr-bank-actions">
            {online !== false && (
              <button className="ghost" type="button" disabled={inFlight} onClick={onToggleMode}>{practiceMode ? 'Use real StackCash' : 'Switch to practice'}</button>
            )}
            <SessionActions disabled={inFlight} onSignedOut={onSignOut} />
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="flappy-picker flappy-bank">
      <div className="flappy-bank-row">
        <span className="kicker">Practice · free play</span>
        <span className="muted">Unlock your StackMarket bank to fly for real StackCash.</span>
        {!open && <button className="ghost" type="button" disabled={inFlight} onClick={onOpen}>Unlock bank</button>}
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
