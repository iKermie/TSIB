import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { BANK_ROSTER, fetchSession, getRememberChoice, loadBank, SIGNED_OUT_EVENT } from '../stackmarketBank'
import { RememberBrowser } from './RememberBrowser'
import './ArcadeCash.css'

export type CashGame = 'flappy' | 'pool' | 'solitaire' | 'ump' | 'wanted' | 'plane' | 'golf'

const RATES: Record<CashGame, string> = {
  flappy: '2 SC per pipe',
  pool: '75 SC Normal win · 40 Easy win · 5 per ball potted on a loss',
  solitaire: '50 SC per win + 1 per 20 points',
  ump: '1 SC per 20 points',
  wanted: '3 SC per level · up to 150 a run',
  plane: '1 SC per 15 pts on safe landings · up to 66 SC/landing',
  golf: '1 SC per 10 pts per 10-ball round · up to 150 SC/round',
}

type BankState = { ready: boolean; playerId: string | null; balance: number | null }
let state: BankState = { ready: false, playerId: null, balance: null }
const listeners = new Set<() => void>()
let loading: Promise<void> | null = null
let epoch = 0

function set(next: Partial<BankState>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

let fetchedAt = 0
let fetching: string | null = null
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

function loadBalance(playerId: string) {
  if (fetching === playerId) return
  fetching = playerId
  const mine = epoch
  void (async () => {
    for (let i = 0; i < 3; i++) {
      if (i) await pause(1500 * i)
      const { live, state: snap } = await loadBank()
      if (mine !== epoch || state.playerId !== playerId) return
      const acct = live ? snap.accounts[playerId] : null
      if (acct) { fetchedAt = Date.now(); set({ balance: Math.round(acct.balance ?? acct.cash) }); return }
    }
  })().finally(() => { fetching = null })
}

export function setArcadeSession(playerId: string | null) {
  if (!playerId) { epoch++; set({ ready: true, playerId: null, balance: null }); return }
  if (state.playerId !== playerId) { epoch++; fetching = null; fetchedAt = 0; set({ ready: true, playerId, balance: null }) }
  else set({ ready: true })
  if (state.balance === null || Date.now() - fetchedAt > 5000) loadBalance(playerId)
}

export function refreshArcadeSession() {
  if (!loading) {
    const before = epoch
    loading = fetchSession().then(async (s) => {
      // A failed session read looks like signed-out; confirm before dropping a known session.
      if (!s && state.playerId) { await pause(700); s = await fetchSession() }
      if (before !== epoch && state.ready) return
      setArcadeSession(s ? s.playerId : null)
    }).finally(() => { loading = null })
  }
  return loading
}

if (typeof window !== 'undefined') window.addEventListener(SIGNED_OUT_EVENT, () => setArcadeSession(null))

function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function useArcadeBank() {
  const snap = useSyncExternalStore(subscribe, () => state)
  useEffect(() => { void refreshArcadeSession() }, [])
  const player = BANK_ROSTER.find((p) => p.id === snap.playerId)?.name ?? ''
  return { ...snap, player }
}

const money = (n: number) => Math.round(n).toLocaleString('en-US')

export function ArcadeCashBar({ game, onSignIn, external = false }: { game: CashGame; onSignIn?: () => void; external?: boolean }) {
  const bank = useArcadeBank()
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState<string>(() => {
    try {
      const last = localStorage.getItem('bj-last-player') || ''
      return BANK_ROSTER.some((p) => p.id === last) ? last : BANK_ROSTER[0].id
    } catch { return BANK_ROSTER[0].id }
  })
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const signIn = async (e: { preventDefault(): void }) => {
    e.preventDefault()
    if (busy) return
    if (!/^\d{4}$/.test(pin)) { setError('Enter your 4-digit PIN.'); return }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/stackmarket-bank', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'unlock', playerId: pick, pin, remember: getRememberChoice(), compact: true }),
      })
      const data = await res.json().catch(() => null)
      setPin('')
      if (res.ok && data?.authenticated === true) {
        try { localStorage.setItem('bj-last-player', pick) } catch { /* optional */ }
        setOpen(false)
        setArcadeSession(pick)
      } else if (res.status === 409) setError('That bank is not claimed yet. Claim it in StackMarket with a code from Kermie.')
      else setError(typeof data?.error === 'string' ? data.error : 'Could not sign in. Try again.')
    } catch {
      setError('Could not sign in. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="asc-bar" data-testid={game + '-sc-bar'} onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <div className="asc-row">
        <span className="asc-coin" aria-hidden="true">SC</span>
        <div className="asc-copy">
          <b>{RATES[game]}</b>
          <small>+25 SC personal best · +100 SC first time at #1</small>
        </div>
        {!bank.ready ? <span className="asc-dim">Checking bank…</span> : bank.playerId ? (
          <div className="asc-wallet" data-testid={game + '-sc-balance'}>
            <small>{bank.player}</small>
            <b>{bank.balance === null ? '— SC' : money(bank.balance) + ' SC'}</b>
          </div>
        ) : (
          <button type="button" className="asc-btn" data-testid={game + '-sc-signin'}
            aria-expanded={external ? undefined : open}
            onClick={() => (onSignIn ? onSignIn() : setOpen((v) => !v))}>Sign in to earn SC</button>
        )}
      </div>
      {open && !external && bank.ready && !bank.playerId && (
        <form className="asc-login" onSubmit={(e) => void signIn(e)} data-testid={game + '-sc-login'}>
          <select value={pick} disabled={busy} aria-label="Stacker" onChange={(e) => setPick(e.target.value)} data-testid="sc-login-player">
            {BANK_ROSTER.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} value={pin} disabled={busy}
            placeholder="4-digit PIN" aria-label="StackMarket PIN" data-testid="sc-login-pin"
            onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setError('') }} />
          <button type="submit" className="asc-btn primary" disabled={busy || pin.length !== 4} data-testid="sc-login-submit">{busy ? 'Signing in…' : 'Sign in'}</button>
          <RememberBrowser disabled={busy} />
          {error && <p className="asc-error" role="alert">{error}</p>}
        </form>
      )}
    </div>
  )
}

export interface PayoutResult {
  ok: boolean
  player?: string
  improved?: boolean
  entries?: unknown[]
  duplicate?: boolean
  payout?: number
  base?: number
  pbBonus?: number
  topBonus?: number
  balance?: number
  error?: string
  needsBank?: boolean
  practice?: boolean
  dailyPractice?: boolean
  message?: string
}

async function postPayout(game: CashGame, runToken: string, run: Record<string, unknown>) {
  try {
    const res = await fetch('/api/stackmarket-bank', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ action: 'arcade_payout', arcade: game, runToken, run }),
    })
    const data = (await res.json().catch(() => null)) as PayoutResult | null
    return { status: res.status, data }
  } catch {
    return { status: 0, data: null }
  }
}

type Claim = { status: number; data: PayoutResult | null }
const claims = new Map<string, Promise<Claim>>()

// One in-flight claim per run token; a dropped connection retries the same single-use token.
function claim(game: CashGame, token: string, run: Record<string, unknown>) {
  const existing = claims.get(token)
  if (existing) return existing
  const job = (async () => {
    let r = await postPayout(game, token, run)
    for (let i = 1; i <= 2 && (r.status === 0 || r.status >= 500); i++) {
      await pause(1500 * i)
      r = await postPayout(game, token, run)
    }
    if (r.status === 200 && r.data?.ok && typeof r.data.balance === 'number') {
      epoch++
      fetchedAt = Date.now()
      set({ balance: r.data.balance })
    }
    if (r.status === 401 && r.data?.needsBank) setArcadeSession(null)
    if (r.status === 0 || r.status >= 500 || r.status === 429 || r.status === 401) claims.delete(token)
    return r
  })()
  claims.set(token, job)
  return job
}

// Settles a finished run for the signed-in player and shows what it paid.
export function ArcadePayout({ game, getToken, run, onPaid, fallback = null }: {
  game: CashGame
  getToken: () => Promise<string | null>
  run: Record<string, unknown>
  onPaid?: (result: PayoutResult) => void
  fallback?: ReactNode
}) {
  const bank = useArcadeBank()
  const [phase, setPhase] = useState<'wait' | 'done' | 'retry' | 'fail'>('wait')
  const [result, setResult] = useState<PayoutResult | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const runRef = useRef(run)
  const tokenRef = useRef<Promise<string | null> | null>(null)
  const onPaidRef = useRef(onPaid)
  onPaidRef.current = onPaid
  const playerId = bank.playerId

  useEffect(() => {
    if (!playerId) return
    let active = true
    setPhase('wait')
    if (!tokenRef.current) tokenRef.current = getToken().catch(() => null)
    const holder = tokenRef.current
    void holder.then(async (token) => {
      if (!token) {
        if (active) { setPhase('fail'); setError('No run token, so this run could not pay SC.') }
        return
      }
      const r = await claim(game, token, runRef.current)
      if (r.status === 200 && r.data?.ok) onPaidRef.current?.(r.data)
      if (!active) return
      if (r.status === 200 && r.data?.ok) {
        setResult(r.data)
        setPhase('done')
      } else if (r.status === 0 || r.status >= 500 || r.status === 429) {
        setError(r.data?.error || 'Could not reach the bank.')
        setPhase('retry')
      } else if (r.status !== 401) {
        setError(r.data?.error || 'This run could not pay SC.')
        setPhase('fail')
      }
    })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId, attempt, game])

  if (!bank.ready) return <div className="asc-payout" role="status"><span className="asc-dim">Checking bank…</span></div>
  if (!bank.playerId) {
    return (
      <>
        <div className="asc-payout asc-out" data-testid={game + '-sc-signedout'}>
          <span className="asc-coin" aria-hidden="true">SC</span>
          <span><b>Sign in to earn SC</b><small>{RATES[game]}</small></span>
        </div>
        {fallback}
      </>
    )
  }
  return (
    <div className={'asc-payout ' + phase} data-testid={game + '-sc-payout'} data-phase={phase} role="status" aria-live="polite"
      onPointerDown={(e) => e.stopPropagation()}>
      {phase === 'wait' && <span className="asc-dim">Banking your SC…</span>}
      {phase === 'done' && result && (
        <>
          <div className="asc-line">
            <strong data-testid="sc-amount">+{money(result.payout || 0)} SC</strong>
            {result.pbBonus ? <span className="asc-bonus pb" data-testid="sc-pb">PB +{result.pbBonus}</span> : null}
            {result.topBonus ? <span className="asc-bonus top" data-testid="sc-top">#1 BONUS +{result.topBonus}</span> : null}
          </div>
          <div className="asc-meta">
            <span>{money(result.base || 0)} run{result.pbBonus ? ' · ' + result.pbBonus + ' PB' : ''}{result.topBonus ? ' · ' + result.topBonus + ' #1' : ''}</span>
            <span>Balance <b data-testid="sc-new-balance">{money(result.balance || 0)} SC</b></span>
          </div>
          {result.dailyPractice
            ? <span className="asc-posted" data-testid="sc-daily-practice">Daily already played, practice run, no SC. Not posted to the leaderboard.</span>
            : <span className="asc-posted">{result.improved ? 'New best posted for ' : 'Posted for '}{result.player}</span>}
        </>
      )}
      {phase === 'retry' && (
        <>
          <span className="asc-error">{error}</span>
          <button type="button" className="asc-btn" onClick={() => setAttempt((n) => n + 1)}>Retry payout</button>
        </>
      )}
      {phase === 'fail' && <span className="asc-error">{error}</span>}
    </div>
  )
}
