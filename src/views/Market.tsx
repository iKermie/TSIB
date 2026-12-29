import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { liveCall, MARKET_LIVE, slipBadge } from '../lib/liveBets'
import { FLASH_MARKETS, FLASH_SHOW_AFTER_CLOSE_MS, formatCountdown, isMarketClosed, MARKET_PAGES, MARKETS, marketsOnPage } from '../lib/markets'
import {
  findPlayer,
  implied,
  inAction,
  liveCash,
  lockedOdds,
  payoutOdds,
  type BoardBook,
} from '../lib/marketBoard'
import { formatBetLine, formatCash, parseImessageSlip } from '../lib/slipParse'
import {
  BANK_ROSTER,
  bookFromBank,
  fetchSession,
  getRememberChoice,
  SIGNED_OUT_EVENT,
  loadBank,
  postBank,
  type BankSnapshot,
} from '../stackmarketBank'
import { Leaderboard } from './Leaderboard'
import { RememberBrowser, SessionActions } from '../components/RememberBrowser'

type Side = string
type MarketDef = (typeof MARKETS)[number]

interface SlipPick {
  marketId: string
  title: string
  side: Side
  stake: number
}

const STAKE_CHIPS = [25, 50, 100, 250]
const DEFAULT_STAKE = 50

export function Market({ focus = null }: { focus?: string | null } = {}) {
  const [snapshot, setSnapshot] = useState<BankSnapshot | null>(null)
  const [live, setLive] = useState(false)
  const [activeId, setActiveId] = useState('the-stack')
  const [viewName] = useState('Kermie')
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(1)
  const [pickedId, setPickedId] = useState('kermie')
  const [pin, setPin] = useState('')
  const [claimCode, setClaimCode] = useState('')
  const [signedIn, setSignedIn] = useState('')
  const signedRef = useRef('')
  function markSignedIn(id: string) { signedRef.current = id; setSignedIn(id) }
  const [pinError, setPinError] = useState('')
  const [shake, setShake] = useState(false)
  const [busy, setBusy] = useState(false)
  const [slip, setSlip] = useState<SlipPick[]>([])
  const [slipOpen, setSlipOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const book: BoardBook | null = snapshot ? bookFromBank(snapshot, activeId, viewName) : null
  const named = book?.boards.find((row) => row.id === book.activeId) ?? book?.boards[0]
  const board = named
  const picked = BANK_ROSTER.find((player) => player.id === pickedId) ?? BANK_ROSTER[0]
  const pickedClaimed = Boolean(snapshot?.accounts[picked.id]?.claimed)
  const active = board ? findPlayer(board, viewName) ?? board.players[0] : undefined
  const balance = snapshot?.accounts[picked.id]?.balance ?? 0

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!slipOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSlipOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [slipOpen])

  const pickedByHand = useRef(false)
  useEffect(() => {
    let alive = true
    void fetchSession().then((session) => {
      if (!alive || !session || signedRef.current) return
      markSignedIn(session.playerId)
      if (!pickedByHand.current) setPickedId(session.playerId)
    })
    const out = () => markSignedIn('')
    window.addEventListener(SIGNED_OUT_EVENT, out)
    return () => { alive = false; window.removeEventListener(SIGNED_OUT_EVENT, out) }
  }, [])

  useEffect(() => {
    void loadBank().then((result) => {
      setSnapshot(result.state)
      setLive(result.live)
    })
  }, [])

  const showFlash = FLASH_MARKETS.some((market) => now < new Date(market.closesAt).getTime() + FLASH_SHOW_AFTER_CLOSE_MS)
  const flashScrolled = useRef(false)
  const ready = Boolean(snapshot && board)
  useEffect(() => {
    if (focus !== 'flash-bets' || !ready || flashScrolled.current) return
    flashScrolled.current = true
    const timer = window.setTimeout(() => {
      document.getElementById('flash-bets')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
    return () => window.clearTimeout(timer)
  }, [focus, ready])

  const slipLines = useMemo(() => {
    if (!board) return []
    return slip.map((pick) => {
      const pool = board.pools[pick.marketId] ?? {}
      const prior = (snapshot?.bets ?? []).filter((bet) => bet.status === 'open' && bet.playerId === pickedId && bet.boardId === activeId && bet.marketId === pick.marketId && bet.side === pick.side)
      const odds = lockedOdds(pool, pick.side, pick.stake, prior)
      return { ...pick, odds, payout: Math.round(pick.stake * odds) }
    })
  }, [board, slip, snapshot, pickedId, activeId])

  const totalStake = slipLines.reduce((sum, pick) => sum + pick.stake, 0)
  const totalPayout = slipLines.reduce((sum, pick) => sum + pick.payout, 0)
  const overBalance = totalStake > balance

  const slipText = useMemo(() => {
    if (!active || active.bets.length === 0) return 'THE STACK StackMarket slip · no active bets · FAKE MONEY'
    const lines = active.bets.map((bet) => formatBetLine(bet))
    return [`🚨 THE STACK STACKMARKET 🚨`, 'FAKE MONEY · STACKCASH ONLY', `Balance: ${Math.round(liveCash(active))} SC`, ...lines].join('\n')
  }, [active])

  function applyState(next: unknown) {
    if (next && typeof next === 'object' && (next as BankSnapshot).accounts) {
      setSnapshot(next as BankSnapshot)
    }
  }

  function pinReady() {
    if (signedRef.current === pickedId) { setPinError(''); return true }
    if (!pickedClaimed && claimCode.replace(/-/g, '').length < 10) {
      setPinError('Enter the claim code Kermie gave you.')
      setSlipOpen(true)
      return false
    }
    if (!/^\d{4}$/.test(pin)) {
      setPinError(pickedClaimed ? 'Enter your 4-digit PIN.' : 'Set a 4-digit PIN.')
      setSlipOpen(true)
      return false
    }
    setPinError('')
    return true
  }

  function authFailed(message: string) {
    markSignedIn('')
    setPin('')
    setPinError(message)
    setShake(true)
    window.setTimeout(() => setShake(false), 420)
    setSlipOpen(true)
  }

  async function signInOnly() {
    if (busy || !pinReady()) return
    const id = pickedId
    pickedByHand.current = true
    setBusy(true)
    const login = await postBank({ action: 'unlock', playerId: id, pin, remember: getRememberChoice() }, live)
    setBusy(false)
    setLive(login.live)
    if (!login.data.ok || login.data.authenticated !== true) {
      authFailed(login.status === 401 ? 'Wrong PIN — try again' : typeof login.data.error === 'string' ? login.data.error : 'Could not sign in. Try again.')
      return
    }
    if (login.data.state) applyState(login.data.state)
    markSignedIn(id)
    setPin('')
  }

  async function mutate(body: Record<string, unknown>) {
    if (!pinReady()) {
      setNotice('Enter ' + picked.name + "'s 4-digit PIN in the bet slip first.")
      return null
    }
    if (signedRef.current !== pickedId) {
      const remember = getRememberChoice()
      const login = await postBank(pickedClaimed ? { action: 'unlock', playerId: pickedId, pin, remember } : { action: 'claim', playerId: pickedId, pin, claimCode, remember }, live)
      setLive(login.live)
      if (!login.data.ok || login.data.authenticated !== true) {
        authFailed(login.status === 401 ? 'Wrong PIN — try again' : typeof login.data.error === 'string' ? login.data.error : 'Could not sign in. Try again.')
        return null
      }
      if (login.data.state) applyState(login.data.state)
      markSignedIn(pickedId)
      setPin('')
      setClaimCode('')
    }
    const result = await postBank({ ...body, playerId: pickedId, boardId: activeId }, live)
    setLive(result.live)
    if (result.status === 401 || result.status === 429) {
      authFailed(result.status === 401 ? 'Your session ended. Enter your PIN again.' : typeof result.data.error === 'string' ? result.data.error : 'Too many PIN attempts. Try again later.')
      return null
    }
    if (result.status === 403) {
      setNotice(typeof result.data.error === 'string' ? result.data.error : 'Only the organizer can do that.')
      return null
    }
    if (result.data.state) applyState(result.data.state)
    if (!result.data.ok) {
      setNotice(typeof result.data.error === 'string' ? result.data.error : 'Bank update failed.')
      return null
    }
    return result.data
  }

  function marketSettlement(marketId: string) {
    const bankBoard = snapshot?.boards.find((row) => row.id === activeId)
    const recorded = bankBoard?.settledMarkets?.[marketId]
    if (recorded) return recorded
    const settledBets = (snapshot?.bets ?? []).filter((bet) => bet.boardId === activeId && bet.marketId === marketId && bet.status !== 'open')
    const stillOpen = (snapshot?.bets ?? []).some((bet) => bet.boardId === activeId && bet.marketId === marketId && bet.status === 'open')
    if (settledBets.length === 0 || stillOpen) return null
    const winner = settledBets.find((bet) => bet.status === 'won')
    return winner ? { winningSide: winner.side, settledAt: winner.at, paidOutTotal: 0, winnersCount: 0 } : null
  }

  function propClosed(market: MarketDef) {
    return isMarketClosed(market, now) || Boolean(marketSettlement(market.id))
  }

  function togglePick(market: MarketDef, side: Side) {
    if (propClosed(market)) {
      setNotice('Betting is closed for this prop.')
      return
    }
    setSlip((current) => {
      const existing = current.find((pick) => pick.marketId === market.id)
      if (!existing) return [...current, { marketId: market.id, title: market.title, side, stake: DEFAULT_STAKE }]
      if (existing.side === side) return current.filter((pick) => pick.marketId !== market.id)
      return current.map((pick) => (pick.marketId === market.id ? { ...pick, side } : pick))
    })
    setNotice('')
  }

  function setPickStake(marketId: string, stake: number) {
    const next = Number.isFinite(stake) ? Math.max(0, Math.round(stake)) : 0
    setSlip((current) => current.map((pick) => (pick.marketId === marketId ? { ...pick, stake: next } : pick)))
  }

  async function confirmPicks(picks = slip) {
    if (picks.length === 0) return
    if (!pinReady()) return
    const closedPick = picks.find((pick) => {
      const market = MARKETS.find((row) => row.id === pick.marketId)
      return market ? propClosed(market) : true
    })
    if (closedPick) {
      setNotice('Betting is closed for this prop.')
      setSlip((current) => current.filter((pick) => {
        const market = MARKETS.find((row) => row.id === pick.marketId)
        return market ? !propClosed(market) : false
      }))
      return
    }
    const invalid = picks.some((pick) => !Number.isInteger(pick.stake) || pick.stake < 1)
    if (invalid) {
      setNotice('Each pick needs a stake of at least 1 SC.')
      return
    }
    const stakeTotal = picks.reduce((sum, pick) => sum + pick.stake, 0)
    const cash = snapshot?.accounts[pickedId]?.balance ?? 0
    if (stakeTotal > cash) {
      setNotice('Total stake is more than your StackCash.')
      setSlipOpen(true)
      return
    }

    setBusy(true)
    let placed = 0
    let wagered = 0
    const leftover: SlipPick[] = []
    let failed = false
    for (const pick of picks) {
      if (failed) {
        leftover.push(pick)
        continue
      }
      const result = await mutate({ action: 'place_bet', bet: { marketId: pick.marketId, side: pick.side, amount: pick.stake } })
      if (!result) {
        leftover.push(pick)
        failed = true
        continue
      }
      placed += 1
      wagered += pick.stake
    }
    setSlip(leftover)
    setBusy(false)
    if (placed > 0) {
      setSlipOpen(false)
      setNotice(`${placed} pick${placed === 1 ? '' : 's'} locked in · ${wagered} SC wagered`)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  async function removeBet(betId: string) {
    await mutate({ action: 'cancel_bet', betId })
  }

  async function copySlip() {
    await navigator.clipboard.writeText(slipText)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  if (!snapshot || !board) return <div className="empty">Loading StackMarket banks…</div>

  const renderMarketCard = (market: MarketDef) => {
    const pool = board.pools[market.id]
    const liveMarket = MARKET_LIVE.find((row) => row.id === market.id)
    const queued = slip.find((pick) => pick.marketId === market.id)
    const settled = marketSettlement(market.id)
    const closed = !settled && isMarketClosed(market, now)
    const countdown = formatCountdown(market.closesAt, now).replace(/ left$/, '')
    const pill = settled
      ? settled.winningSide === 'VOID' ? '↩️ VOIDED · STAKES REFUNDED' : `✅ PAID OUT · ${settled.winningSide}`
      : closed
        ? market.flash ? '🔒 LOCKED · PAYOUT AFTER SESSION' : '🔒 CLOSED · PAYOUT PENDING'
        : market.deadlineTier === 'flash'
          ? `⚡ ${market.deadlineLabel} · ${countdown}`
          : market.deadlineTier === 'weekly'
          ? `⏱ Closes Sun Jan 3 · ${countdown}`
          : `⏱ ${market.deadlineLabel.replace(/^Closes /, 'Closes ')} · ${countdown}`
    return (
      <article className={`market-card ${market.flash ? 'flash-card' : ''} ${settled ? 'paid' : closed ? 'closed' : ''}`} key={market.id} data-market-id={market.id}>
        {market.flash && <span className="flash-badge">⚡ {market.flash.badge}</span>}
        <div className="market-card-head">
          <h3>{market.title}</h3>
          <span className={`deadline-pill ${settled ? 'paid' : closed ? 'closed' : 'open'}`}>{pill}</span>
        </div>
        {market.flash ? (
          <>
            <p className="flash-context"><b>Context</b> {market.flash.context}</p>
            <p className="flash-rules"><b>Resolution</b> {market.flash.resolution}</p>
            <p className="flash-open muted">Opening odds · {market.sides.map((side) => `${side} ${market.openPct?.[side] ?? 0}%`).join(' / ')}</p>
          </>
        ) : (
          <p className="muted">{market.detail}</p>
        )}
        {liveMarket && !market.flash && <p className="live-market">Live: {liveMarket.line}</p>}
        <div className="odds">
          {market.sides.map((side) => {
            const selected = queued?.side === side
            const lockedOut = Boolean(settled) || closed
            return (
              <button
                key={side}
                type="button"
                className={`solid ${selected ? 'in-slip' : ''}`}
                aria-pressed={selected}
                disabled={lockedOut}
                onClick={() => togglePick(market, side)}
              >
                {side}
                <div className="odds-meta">
                  {lockedOut ? 'Betting Closed' : `${(implied(pool, side) * 100).toFixed(1)}% · ${payoutOdds(pool, side).toFixed(2)}x`}
                </div>
                {selected && !lockedOut && <span className="in-slip-tag">In slip</span>}
              </button>
            )
          })}
        </div>
      </article>
    )
  }

  const confirmLabel = slip.length === 1 ? 'Confirm Pick' : `Confirm Picks (${slip.length})`

  const renderSlipCard = (onClose?: () => void) => (
    <BetSlipCard
      lines={slipLines}
      totalStake={totalStake}
      totalPayout={totalPayout}
      balance={balance}
      auth={(
        <div className="neon-auth slip-auth">
          <label>
            Player
            <select className="field" value={pickedId} disabled={busy} onChange={(event) => { pickedByHand.current = true; setPickedId(event.target.value); setPin(''); setClaimCode(''); setPinError('') }}>
              {BANK_ROSTER.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.name} · {formatCash(snapshot.accounts[player.id]?.balance ?? 0)}{snapshot.accounts[player.id]?.claimed ? '' : ' · claim code'}
                </option>
              ))}
            </select>
          </label>
          {signedIn === pickedId ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span>Signed in as {picked.name}</span>
              <SessionActions playerId={pickedId} disabled={busy} onSignedOut={() => markSignedIn('')} />
            </div>
          ) : <>
          {!pickedClaimed && (
            <label>
              Claim code from Kermie
              <input className="field" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                maxLength={11} placeholder="XXXXX-XXXXX" value={claimCode} aria-label="Claim code from Kermie"
                onChange={(event) => { setClaimCode(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 11)); setPinError('') }} />
            </label>
          )}
          <label>
            {pickedClaimed ? 'Enter 4-digit PIN' : 'Set 4-digit PIN'}
            <input
              className={`field ${shake ? 'pin-shake' : ''} ${pinError ? 'pin-bad' : ''}`}
              type="password"
              inputMode="numeric"
              maxLength={4}
              autoComplete="off"
              placeholder={pickedClaimed ? 'Enter 4-digit PIN' : 'Set 4-digit PIN'}
              value={pin}
              aria-label={pickedClaimed ? 'Enter 4-digit PIN' : 'Set 4-digit PIN'}
              onChange={(event) => { setPin(event.target.value.replace(/\D/g, '').slice(0, 4)); setPinError('') }}
            />
          </label>
          <RememberBrowser disabled={busy} />
          {pickedClaimed && (
            <button type="button" className="ghost" data-testid="market-sign-in" disabled={busy || pin.length !== 4} onClick={() => void signInOnly()}>Sign in</button>
          )}
          </>}
          {pinError && <p className="report-error" role="alert">{pinError}</p>}
        </div>
      )}
      overBalance={overBalance}
      confirmLabel={confirmLabel}
      busy={busy}
      onStake={setPickStake}
      onRemove={(marketId) => setSlip((current) => current.filter((pick) => pick.marketId !== marketId))}
      onClear={() => setSlip([])}
      onConfirm={() => void confirmPicks()}
      onClose={onClose}
    />
  )

  return (
    <div className={`market-page ${slip.length > 0 ? 'has-slip' : ''}`}>
      <div className="market-banner">FAKE MONEY · STACKCASH ONLY · NO REAL MONEY</div>
      <div className="bank-bar open">
        <div className="bank-bar-status">
          <span className="bank-badge open">{picked.name.toUpperCase()} · {formatCash(balance)}</span>
          <span className={live ? 'flappy-live on' : 'flappy-live'}>{live ? 'Live' : 'Local'}</span>
        </div>
        {signedIn && (
          <div className="sb-signed" data-testid="market-signed-in">
            <span>Signed in as {BANK_ROSTER.find((p) => p.id === signedIn)?.name ?? signedIn}</span>
            <SessionActions playerId={signedIn} disabled={busy} onSignedOut={() => markSignedIn('')} />
          </div>
        )}
      </div>

      {notice && <p className="market-notice" role="status">{notice}</p>}

      <div className="market-layout">
        <div className="market-main">
          <div className="section-head">
            <div>
              <div className="kicker">Play-money prediction board</div>
              <h2>StackMarket</h2>
              <p className="deadline-note">Weekly props lock Sun 11:59 PM ET · Act 6 props lock Jan 5 · Winners pay out automatically</p>
            </div>
          </div>

          {showFlash && (
            <section className="flash-bets panel" id="flash-bets" aria-labelledby="flash-bets-title">
              <div className="flash-bets-head">
                <div>
                  <div className="kicker">Ian is stacking tonight · Mon Dec 21 session</div>
                  <h2 id="flash-bets-title">⚡ TONIGHT'S FLASH BETS</h2>
                </div>
                <span className="flash-count">{FLASH_MARKETS.some((market) => !propClosed(market)) ? `${FLASH_MARKETS.filter((market) => !propClosed(market)).length} live props · lock 9:55 PM ET` : 'Locked · payouts after the session'}</span>
              </div>
              <div className="market-grid flash-grid">
                {FLASH_MARKETS.map((market) => renderMarketCard(market))}
              </div>
            </section>
          )}

          <MarketPager page={page} onPage={setPage} />

          <div className="market-grid">
            {marketsOnPage(page).map((market) => renderMarketCard(market))}
          </div>

          <MarketPager page={page} onPage={setPage} />

          <section className="section">
            <div className="section-head">
              <h2>{active?.name ?? 'Player'} slips</h2>
              <button className="ghost" type="button" onClick={() => void copySlip()}>{copied ? 'Copied' : 'Copy slip for iMessage'}</button>
            </div>
            {(!active || active.bets.length === 0) && <div className="empty">No slips yet. Add picks to the bet slip, then confirm.</div>}
            {active && active.bets.length > 0 && active.bets.every((bet) => bet.status !== 'open') && (
              <div className="empty">No open slips right now.</div>
            )}
            {active && active.bets.some((bet) => bet.status === 'open') && (
              <h3 className="slips-subhead">Active / Open Slips · {active.bets.filter((bet) => bet.status === 'open').length}</h3>
            )}
            <div className="market-grid">
              {active?.bets.filter((bet) => bet.status === 'open').map((bet) => {
                const badge = slipBadge(bet.status, bet.title, bet.side, bet.marketId)
                return (
                  <article className="slip" key={bet.id} data-slip-status={bet.status}>
                    <b>{bet.title}</b>
                    <span>{bet.side} · {bet.amount} SC · locked {bet.odds.toFixed(2)}x</span>
                    <div className="live-line">
                      <span className={'pace ' + badge.tone}>{badge.label}</span>
                      <span className="muted">{badge.line}</span>
                    </div>
                    <button className="ghost" type="button" onClick={() => void removeBet(bet.id)}>Remove slip</button>
                  </article>
                )
              })}
            </div>
            {active && active.bets.some((bet) => bet.status !== 'open') && (
              <details className="settled-slips">
                <summary>Settled History · {active.bets.filter((bet) => bet.status !== 'open').length}</summary>
                <div className="market-grid">
                  {active.bets.filter((bet) => bet.status !== 'open').map((bet) => {
                    const badge = slipBadge(bet.status, bet.title, bet.side, bet.marketId)
                    return (
                      <article className={'slip slip-settled slip-' + bet.status} key={bet.id} data-slip-status={bet.status}>
                        <b>{bet.title}</b>
                        <span>{bet.side} · {bet.amount} SC · locked {bet.odds.toFixed(2)}x</span>
                        <div className="live-line">
                          <span className={'pace ' + badge.tone}>{badge.label}</span>
                          <span className="muted">{badge.line}</span>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </details>
            )}
            {active && <p className="muted">In action: {formatCash(inAction(active))}</p>}
          </section>

          <section className="perf-payouts panel" aria-labelledby="perf-payouts-title">
            <div className="perf-payouts-head">
              <div>
                <div className="kicker">Earn StackCash · Group Games</div>
                <h2 id="perf-payouts-title">Performance Payouts</h2>
              </div>
              <span className="perf-cap-badge">Cap: 200 SC / game</span>
            </div>
            <div className="perf-rules-grid">
              <div className="perf-rule">
                <div className="perf-rule-top"><b>Beat Your Average</b><span className="perf-sc">+25 / +50 SC</span></div>
                <p>+25 SC for +50 over your Act 6 StackScore avg, or +50 SC for +100 over.</p>
              </div>
              <div className="perf-rule">
                <div className="perf-rule-top"><b>Squad Win &amp; 5-Stack</b><span className="perf-sc">+20 to +55 SC</span></div>
                <p>+20 SC CLUMP/PILE win, +40 SC full 5-man STACK win, +15 SC close game (≤2 rds or OT).</p>
              </div>
              <div className="perf-rule">
                <div className="perf-rule-top"><b>Support / Utility King</b><span className="perf-sc">+25 / +40 SC</span></div>
                <p>+25 SC for 8+ assists, or +40 SC for 12+ assists / leading Stackers in assists in a win.</p>
              </div>
              <div className="perf-rule">
                <div className="perf-rule-top"><b>Top StackScore &amp; MVP</b><span className="perf-sc">+50 / +75 SC</span></div>
                <p>+50 SC for top StackScore among Stackers, plus +25 SC bonus for Match MVP.</p>
              </div>
              <div className="perf-rule">
                <div className="perf-rule-top"><b>Weekly &amp; Recap Awards</b><span className="perf-sc">+75 to +150 SC</span></div>
                <p>+100 SC biggest weekly Power Ranking climber · +75–150 SC nightly/weekend recap MVP.</p>
              </div>
              <div className="perf-rule">
                <div className="perf-rule-top"><b>Sell Fish (Stack Fishing)</b><span className="perf-sc">5 SC / lb</span></div>
                <p>Cash in your catch for 5 SC/lb instead of posting it to the fishing leaderboard.</p>
              </div>
            </div>
            <div className="perf-feed">
              <div className="perf-feed-head">
                <h3>Recent Performance Payouts</h3>
                {snapshot?.performancePayouts && snapshot.performancePayouts.recent.length > 0 && (
                  <span className="muted">{snapshot.performancePayouts.recent.length} latest</span>
                )}
              </div>
              {(!snapshot?.performancePayouts?.recent || snapshot.performancePayouts.recent.length === 0) ? (
                <div className="perf-empty">Active starting Game #250 — play group games to earn!</div>
              ) : (
                <div className="perf-feed-list">
                  {snapshot.performancePayouts.recent.slice(0, 12).map((row) => (
                    <article className="perf-feed-row" key={row.id}>
                      <div className="perf-feed-top">
                        <b>{row.player}</b>
                        <span className="perf-feed-meta">
                          {row.kind === 'award'
                            ? 'Award'
                            : [row.matchId?.toUpperCase(), row.map, row.matchType].filter(Boolean).join(' · ')}
                        </span>
                        <span className="perf-feed-amount">
                          +{row.amount} SC{row.capped ? ' (cap)' : ''}
                        </span>
                      </div>
                      {row.reasons.length > 0 && (
                        <div className="perf-feed-reasons">{row.reasons.join(' · ')}</div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="market-side">
          <div className="bet-slip-desktop">{renderSlipCard()}</div>
          <Leaderboard
            board={board}
            boards={book!.boards.map((row) => ({ id: row.id, name: row.name, protected: row.protected }))}
            activeBoardId={board.id}
            locked={false}
            onLockedAction={() => {}}
            onSwitchBoard={(id) => {
              setActiveId(id)
              setNotice('')
            }}
            onCreateBoard={(name, starter) => {
              void mutate({ action: 'create_board', board: { name, starter } }).then((result) => {
                if (!result) return
                const state = result.state as BankSnapshot | undefined
                const boardRow = state?.boards.find((row) => row.name.toLowerCase() === name.trim().toLowerCase())
                if (boardRow) setActiveId(boardRow.id)
                setNotice(`${name.trim()} is ready.`)
              })
              return ''
            }}
            onDeleteBoard={(id) => {
              void mutate({ action: 'delete_board', boardId: id }).then((result) => {
                if (result) {
                  setActiveId('the-stack')
                  setNotice('Custom board deleted.')
                }
              })
            }}
            onAddBettor={(name) => {
              void mutate({ action: 'add_bettor', name })
              return `${name.trim()} is on ${board.name}.`
            }}
            onGrade={(_playerId, betId, status) => {
              void mutate({ action: 'settle_bet', betId, outcome: status })
            }}
            onRemove={(playerId) => {
              if (BANK_ROSTER.some((player) => player.id === playerId)) {
                setNotice('Roster banks stay on the board.')
                return
              }
              setNotice('Custom bettors stay until the board is cleared.')
            }}
            onPaste={(name, text) => {
              if (name.trim().toLowerCase() !== picked.name.toLowerCase()) {
                return 'Paste slips only for ' + picked.name + ', the player selected in the bet slip.'
              }
              const parsed = parseImessageSlip(text)
              if (parsed.bets.length === 0) return 'No bets found. Paste a StackMarket slip with lines like Market → Side · 50 SC @ 2.00x.'
              void mutate({
                action: 'paste_slip',
                bets: parsed.bets.map((bet) => ({
                  title: bet.title,
                  marketId: liveCall(bet.title, bet.side).marketId,
                  side: bet.side,
                  amount: bet.amount,
                  odds: bet.odds,
                })),
              })
              return `Updated ${picked.name}'s entry from the pasted slip.`
            }}
            onClear={() => {
              void mutate({ action: 'clear_board' }).then((result) => {
                if (result) setNotice(board.protected ? 'THE STACK cleared. Everyone is back to 2,000 SC.' : `${board.name} cleared.`)
              })
            }}
            onSettleMarket={(marketId, winningSide) => {
              void mutate({ action: 'settle_market', marketId, winningSide }).then((result) => {
                if (result) setNotice(`${winningSide} settled across the board.`)
              })
            }}
            onResetBank={() => {
              void mutate({ action: 'reset_bank' }).then((result) => {
                if (result) setNotice(`${picked.name} reset to 2,000 SC.`)
              })
            }}
          />
        </div>
      </div>

      {slipOpen && (
        <div
          className="bet-slip-backdrop"
          aria-hidden="true"
          onClick={() => setSlipOpen(false)}
        />
      )}

      <div className={`bet-slip-mobile ${slipOpen ? 'open' : ''}`}>
        {slipOpen && (
          <div className="bet-slip-sheet" role="dialog" aria-modal="true" aria-label="Bet slip">
            {renderSlipCard(() => setSlipOpen(false))}
          </div>
        )}
        <button
          className="bet-slip-bar"
          type="button"
          aria-expanded={slipOpen}
          onClick={() => setSlipOpen((open) => !open)}
        >
          <span>Bet Slip ({slip.length}){slipOpen ? ' · Close ×' : ''}</span>
          <span>{Math.round(totalStake)} SC → {Math.round(totalPayout)} SC</span>
        </button>
      </div>

    </div>
  )
}

function BetSlipCard({
  lines,
  totalStake,
  totalPayout,
  balance,
  auth,
  overBalance,
  confirmLabel,
  busy,
  onStake,
  onRemove,
  onClear,
  onConfirm,
  onClose,
}: {
  lines: Array<SlipPick & { odds: number; payout: number }>
  totalStake: number
  totalPayout: number
  balance: number | null
  auth?: ReactNode
  overBalance: boolean
  confirmLabel: string
  busy: boolean
  onStake: (marketId: string, stake: number) => void
  onRemove: (marketId: string) => void
  onClear: () => void
  onConfirm: () => void
  onClose?: () => void
}) {
  return (
    <section className="bet-slip panel" aria-label="Bet slip">
      <div className="bet-slip-head">
        <div>
          <div className="kicker">Bet slip</div>
          <h2>{lines.length === 0 ? 'No picks yet' : `${lines.length} pick${lines.length === 1 ? '' : 's'}`}</h2>
        </div>
        <div className="bet-slip-head-actions">
          {lines.length > 0 && <button className="ghost subtle" type="button" onClick={onClear}>Clear slip</button>}
          {onClose && (
            <button
              className="ghost bet-slip-close"
              type="button"
              aria-label="Close bet slip"
              onClick={onClose}
            >
              ×
            </button>
          )}
        </div>
      </div>
      {lines.length === 0 && <p className="muted">Tap any outcome to add it here. Nothing is placed until you confirm.</p>}
      <div className="bet-slip-list">
        {lines.map((pick) => (
          <article className="bet-slip-pick" key={pick.marketId}>
            <div className="bet-slip-pick-top">
              <b>{pick.title}</b>
              <button className="ghost" type="button" aria-label={`Remove ${pick.title}`} onClick={() => onRemove(pick.marketId)}>×</button>
            </div>
            <div className="bet-slip-meta">
              <span className="side-pill">{pick.side}</span>
              <span>{pick.odds.toFixed(2)}x</span>
            </div>
            <label className="bet-slip-stake">
              Stake
              <input
                className="field"
                type="number"
                min={1}
                value={pick.stake || ''}
                aria-label={`Stake for ${pick.title}`}
                onChange={(event) => onStake(pick.marketId, Number(event.target.value))}
              />
            </label>
            <div className="stake-chips">
              {STAKE_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className={`chip ${pick.stake === chip ? 'active' : ''}`}
                  onClick={() => onStake(pick.marketId, chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
            <p className="bet-slip-payout">To win <b>{formatCash(pick.payout)}</b></p>
          </article>
        ))}
      </div>
      {auth}
      {lines.length > 0 && (
        <div className="bet-slip-footer">
          <div className="bet-slip-totals">
            <span>Total stake <b>{formatCash(totalStake)}</b></span>
            <span>Total payout <b>{formatCash(totalPayout)}</b></span>
          </div>
          {balance != null && <p className="muted">Balance left after picks: {formatCash(balance - totalStake)}</p>}
          {overBalance && <p className="report-error" role="alert">Total stake is more than your StackCash.</p>}
          <button className="solid bet-slip-confirm" type="button" disabled={busy || lines.length === 0 || overBalance} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      )}
    </section>
  )
}

function MarketPager({ page, onPage }: { page: number; onPage: (page: number) => void }) {
  const current = MARKET_PAGES.find((row) => row.page === page) ?? MARKET_PAGES[0]
  return (
    <div className="market-pager">
      <button className="ghost" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Prev</button>
      <div className="market-pager-pages">
        {MARKET_PAGES.map((row) => (
          <button
            key={row.page}
            type="button"
            className={`chip ${page === row.page ? 'active' : ''}`}
            aria-current={page === row.page ? 'page' : undefined}
            onClick={() => onPage(row.page)}
          >
            {row.page}
          </button>
        ))}
      </div>
      <button className="ghost" type="button" disabled={page >= MARKET_PAGES.length} onClick={() => onPage(page + 1)}>Next →</button>
      <div className="market-pager-label">Page {page} of {MARKET_PAGES.length} · {current.label}</div>
    </div>
  )
}
