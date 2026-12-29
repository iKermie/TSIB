import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { agentIcon } from '../lib/assets'
import { BANK_ROSTER, fetchSession, getRememberChoice } from '../stackmarketBank'
import { RememberBrowser, SessionActions } from './RememberBrowser'
import { Connect4Wheel, SPIN_LIMIT_TEXT } from './Connect4Wheel'
import { Connect4PreviewTest } from './Connect4PreviewTest'
import type { WheelState } from './Connect4Wheel'
import './ChinConnect4.css'

type Color = 0 | 1
type Game = {
  id: string
  color: Color
  moves: string
  result: 'win' | 'loss' | 'draw' | null
  resigned: boolean
  line: [number, number][]
  posted?: boolean
  spinCapped?: boolean
  token: string
}
type Entry = { player: string; wins: number; losses: number; draws: number; wheel?: number; winPct?: number }

// Mirrors rankBoard in api_src/connect4-rules.js.
const gamesOf = (e: Entry) => (Number(e.wins) || 0) + (Number(e.losses) || 0) + (Number(e.draws) || 0)
const winPct = (e: Entry) => { const n = gamesOf(e); return n > 0 ? Math.round(((Number(e.wins) || 0) * 100) / n) : 0 }
function rankBoard(list: Entry[]): Entry[] {
  return list
    .filter((e) => e && gamesOf(e) > 0)
    .map((e) => ({ ...e, winPct: winPct(e) }))
    .sort((a, b) => (b.winPct ?? 0) - (a.winPct ?? 0) || b.wins - a.wins || gamesOf(a) - gamesOf(b) || String(a.player).localeCompare(String(b.player)))
}
type Piece = { index: number; color: Color }

const API = '/api/connect4'
const SAVE = 'tsib-chin-connect4-v1'
const AGENTS = ['Chamber', 'Fade'] as const

type C4Error = Error & { status?: number; data?: { entries?: Entry[]; game?: Game | null; stale?: boolean } }

async function api(body?: Record<string, unknown>) {
  const res = await fetch(API, body ? {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  } : { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.ok) {
    const error = new Error(typeof data?.error === 'string' ? data.error : 'Could not reach the game. Try again.') as C4Error
    error.status = res.status
    error.data = data
    throw error
  }
  return data
}
const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const nameOf = (c: Color) => AGENTS[c]
const sideName = (c: Color) => c === 0 ? 'Chamber' : 'Fade'

function pieces(moves: string): (Piece | null)[][] {
  const board: (Piece | null)[][] = Array.from({ length: 7 }, () => [])
  for (let i = 0; i < moves.length; i++) {
    board[Number(moves[i]) - 1].push({ index: i, color: (i % 2) as Color })
  }
  return board
}

function Disc({ color, small = false }: { color: Color; small?: boolean }) {
  return (
    <span className={'c4-disc ' + (color === 0 ? 'yellow' : 'red') + (small ? ' small' : '')}>
      <img src={agentIcon(nameOf(color))} alt="" draggable={false} />
    </span>
  )
}

export function ChinConnect4() {
  const [game, setGame] = useState<Game | null>(null)
  const [visible, setVisible] = useState('')
  const [animated, setAnimated] = useState<number[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [boardStatus, setBoardStatus] = useState<'loading' | 'live' | 'error'>('loading')
  const [player, setPlayer] = useState('')
  const [loginId, setLoginId] = useState('kermie')
  const [pin, setPin] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [confirm, setConfirm] = useState<'new' | 'resign' | null>(null)
  const [wheel, setWheel] = useState<WheelState | null>(null)
  const takeWheel = useCallback((w: WheelState | undefined) => {
    if (w) setWheel(w)
  }, [])

  const gameRef = useRef<Game | null>(null)
  const lock = useRef(false)
  const initialized = useRef(false)
  const mounted = useRef(true)
  const boardRequest = useRef(0)

  const updateEntries = useCallback((next: Entry[]) => {
    boardRequest.current++
    setEntries(rankBoard(next))
    setBoardStatus('live')
  }, [])

  const refresh = useCallback(async () => {
    const request = ++boardRequest.current
    try {
      const data = await api()
      if (!Array.isArray(data.entries)) throw new Error('unavailable')
      if (mounted.current && request === boardRequest.current) {
        setEntries(rankBoard(data.entries))
        setBoardStatus('live')
      }
    } catch {
      if (mounted.current && request === boardRequest.current) setBoardStatus('error')
    }
  }, [])

  const commit = useCallback((g: Game | null) => {
    gameRef.current = g
    setGame(g)
  }, [])

  const adopt = useCallback((data: { game?: Game | null; entries?: Entry[]; player?: string; wheel?: WheelState }) => {
    if (typeof data.player === 'string') setPlayer(data.player)
    takeWheel(data.wheel)
    if (Array.isArray(data.entries)) updateEntries(data.entries)
    const g = data.game ?? null
    commit(g)
    setVisible(g ? g.moves : '')
    setAnimated([])
  }, [commit, updateEntries, takeWheel])

  const handleError = useCallback((e: unknown, fallback: string) => {
    const err = e as C4Error
    if (err.status === 401) {
      setPlayer('')
      setWheel(null)
      commit(null)
      setVisible('')
      setError('')
      setLoginError(err.message)
      return
    }
    if (err.data?.stale) adopt(err.data)
    setError(err.message || fallback)
  }, [adopt, commit])

  const start = useCallback(async () => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setConfirm(null)
    try {
      const data = await api({ action: 'start' })
      const g = data.game as Game
      adopt(data)
      setAnimated(g.moves ? [0] : [])
      if (g.moves) await sleep(420)
    } catch (e) {
      handleError(e, 'Could not start a game.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [adopt, handleError])

  const resume = useCallback(async (autoStart = false) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    let needStart = false
    try {
      const data = await api({ action: 'resume' })
      const live = data.game && !data.game.result ? data.game : null
      adopt({ ...data, game: live })
      needStart = !live && autoStart
    } catch (e) {
      handleError(e, 'Could not load your game.')
    } finally {
      lock.current = false
      setBusy(false)
    }
    if (needStart) void start()
  }, [adopt, handleError, start])

  useEffect(() => {
    mounted.current = true
    void refresh()
    if (!initialized.current) {
      initialized.current = true
      try {
        localStorage.removeItem(SAVE)
        const last = localStorage.getItem('bj-last-player')
        if (last && BANK_ROSTER.some((p) => p.id === last)) setLoginId(last)
      } catch { /* optional */ }
      void fetchSession().then((s) => {
        if (s) {
          setPlayer(BANK_ROSTER.find((p) => p.id === s.playerId)?.name ?? '')
          setLoginId(s.playerId)
          void resume()
        } else setBusy(false)
      })
    }
    return () => { mounted.current = false }
  }, [refresh, resume])

  const signIn = async (e: { preventDefault(): void }) => {
    e.preventDefault()
    if (loginBusy) return
    if (!/^\d{4}$/.test(pin)) { setLoginError('Enter your 4-digit PIN.'); return }
    setLoginBusy(true)
    setLoginError('')
    try {
      const res = await fetch('/api/stackmarket-bank', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'unlock', playerId: loginId, pin, remember: getRememberChoice(), compact: true }),
      })
      const data = await res.json().catch(() => null)
      setPin('')
      if (res.ok && data?.authenticated === true) {
        setPlayer(BANK_ROSTER.find((p) => p.id === loginId)?.name ?? '')
        setSwitching(false)
        try { localStorage.setItem('bj-last-player', loginId) } catch { /* optional */ }
        await resume(true)
      } else if (res.status === 409) setLoginError('That bank is not claimed yet. Claim it in StackMarket with a code from Kermie.')
      else setLoginError(typeof data?.error === 'string' ? data.error : 'Could not sign in. Try again.')
    } catch {
      setLoginError('Could not sign in. Check your connection and try again.')
    } finally {
      setLoginBusy(false)
    }
  }

  const [switching, setSwitching] = useState(false)

  const drop = async (column: number) => {
    const g = gameRef.current
    if (!g || g.result || lock.current || confirm) return
    if (pieces(g.moves)[column].length >= 6) return
    lock.current = true
    setBusy(true)
    setError('')
    const before = g.moves
    const mine = before + String(column + 1)
    setVisible(mine)
    setAnimated([before.length])
    const began = Date.now()
    try {
      const data = await api({ action: 'move', token: g.token, column })
      const next = data.game as Game
      gameRef.current = next
      const wait = Math.max(0, 400 - (Date.now() - began))
      if (wait) await sleep(wait)
      if (next.moves.length > mine.length) {
        setVisible(next.moves)
        setAnimated([before.length, mine.length])
        await sleep(440)
      }
      commit(next)
      if (Array.isArray(data.entries)) updateEntries(data.entries)
      takeWheel(data.wheel)
    } catch (e) {
      setVisible(before)
      setAnimated([])
      handleError(e, 'Could not make that move. Try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const resign = async () => {
    const g = gameRef.current
    if (!g || g.result || lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setConfirm(null)
    try {
      const data = await api({ action: 'resign', token: g.token })
      adopt(data)
    } catch (e) {
      handleError(e, 'Could not resign. Try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const playerHasMoved = (g: Game) => g.moves.length > (g.color === 0 ? 0 : 1)

  const requestNew = () => {
    if (lock.current || !player) return
    const g = gameRef.current
    if (g && !g.result && playerHasMoved(g)) {
      setConfirm('new')
      return
    }
    void start()
  }

  const board = pieces(visible)
  const color: Color = game?.color ?? 0
  const bot: Color = color === 0 ? 1 : 0
  const ended = !!game?.result && !busy
  const activeTurn = busy ? bot : color
  const canPlay = !!game && !game.result && !busy && !confirm
  const showWheelSc = entries.some((e) => (e.wheel ?? 0) > 0)
  const wins = new Set(ended && game ? game.line.map(([c, r]) => c + ',' + r) : [])

  let status = player ? (busy ? 'Picking your side…' : 'Ready to play the Bot, ' + player + '?') : 'Sign in with your StackMarket PIN to play the Bot.'
  if (game) {
    if (ended) {
      status = game.result === 'win' ? 'You win! Four in a row with ' + sideName(color) + '.'
        : game.result === 'draw' ? 'Draw! The board is full.'
        : game.resigned ? 'You resigned. The Bot wins this round.'
        : 'The Bot wins this round. Run it back?'
    } else if (busy) status = 'The Bot is thinking…'
    else if (visible.length === 0) status = 'You are Chamber. Yellow goes first — pick a column.'
    else if (visible.length === 1 && color === 1) status = 'You are Fade. The Bot opened as Chamber — your move.'
    else status = 'Your move. Tap a column to drop a disc.'
  }

  return (
    <div className="c4-page" data-testid="chin-connect4" data-game-id={game?.id ?? ''}
      data-color={game ? (game.color === 0 ? 'yellow' : 'red') : ''}
      data-moves={visible} data-busy={busy ? 'true' : 'false'}
      data-result={ended ? game?.result ?? '' : ''}>
      <div className="c4-header">
        <div>
          <div className="kicker">Chin's Profile Arcade · Chamber vs. Fade</div>
          <h2>STACK 4</h2>
          <p className="c4-sub">Connect four agents in a row. Your side is picked at random each game, and Chamber always goes first. Beat the Bot to spin the OG reward wheel for 1,000–10,000 SC and a shot at 1,000,000, up to 3 spins a day.</p>
        </div>
        <div className="c4-controls">
          {game && !game.result && playerHasMoved(game) && (
            <button type="button" className="c4-btn" disabled={busy}
              onClick={() => setConfirm('resign')} data-testid="c4-resign">Resign</button>
          )}
          <button type="button" className="c4-btn" disabled={busy || !player}
            onClick={requestNew} data-testid="c4-new">New game</button>
        </div>
      </div>

      <div className="c4-layout">
        <div className="c4-main">
          <div className="c4-matchup">
            <div className={'c4-side ' + (game && !ended && activeTurn === color ? 'active' : '') + (game && color === 1 ? ' c4-red' : ' c4-yellow')}>
              <Disc color={color} />
              <div><span>You</span><b>{game ? sideName(color) : '—'}</b><small>{game ? (color === 0 ? 'Yellow · first' : 'Red · second') : ''}</small></div>
            </div>
            <div className="c4-versus" aria-hidden="true">VS</div>
            <div className={'c4-side c4-bot ' + (game && !ended && activeTurn === bot ? 'active' : '') + (game && bot === 1 ? ' c4-red' : ' c4-yellow')}>
              <Disc color={bot} />
              <div><span>Bot</span><b>{game ? sideName(bot) : '—'}</b><small>{game ? (bot === 0 ? 'Yellow · first' : 'Red · second') : ''}</small></div>
            </div>
          </div>

          <div className={'c4-status' + (ended ? ' ended ' + game?.result : '')} role="status" aria-live="polite" data-testid="c4-status">
            <span>{status}</span>
            <small>{visible.length}/42 discs</small>
          </div>

          {confirm && (
            <div className="c4-confirm" role="group" aria-label={confirm === 'new' ? 'Confirm new game' : 'Confirm resign'} data-confirm={confirm}>
              <p>{confirm === 'new' ? 'Start a new game? This one counts as a loss against the Bot.' : 'Resign this game? It will count as a loss against the Bot.'}</p>
              <div>
                {confirm === 'new' ? (
                  <button type="button" className="c4-btn primary" disabled={busy} onClick={() => { setConfirm(null); void start() }} data-testid="c4-confirm-new">Start new game</button>
                ) : (
                  <button type="button" className="c4-btn primary" onClick={() => void resign()} data-testid="c4-confirm-resign">Resign</button>
                )}
                <button type="button" className="c4-btn" onClick={() => setConfirm(null)} data-testid="c4-confirm-cancel">{confirm === 'new' ? 'Keep playing' : 'Cancel'}</button>
              </div>
            </div>
          )}

          {(!player || switching) && (!busy || switching) && (
            <form className="c4-select c4-login" onSubmit={(e) => void signIn(e)} data-testid="c4-login">
              <label htmlFor="c4-login-player">Sign in to play</label>
              <select id="c4-login-player" value={loginId} disabled={loginBusy} onChange={(e) => setLoginId(e.target.value)} data-testid="c4-login-player">
                {BANK_ROSTER.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} value={pin} disabled={loginBusy}
                placeholder="4-digit PIN" aria-label="StackMarket PIN" data-testid="c4-login-pin"
                onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setLoginError('') }} />
              <RememberBrowser disabled={loginBusy} />
              {loginError && <p className="c4-login-error" role="alert">{loginError}</p>}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="submit" className="c4-btn primary" disabled={loginBusy || pin.length !== 4} data-testid="c4-login-submit">
                  {loginBusy ? 'Signing in…' : 'Sign in & play'}
                </button>
                {switching && <button type="button" className="c4-btn" disabled={loginBusy} onClick={() => { setSwitching(false); setPin(''); setLoginError('') }}>Cancel</button>}
              </div>
            </form>
          )}

          {player && !switching && wheel?.next && (
            <button type="button" className="c4-wheel-hint" data-testid="c4-wheel-cta"
              onClick={() => document.getElementById('c4-wheel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })}>
              <i aria-hidden="true" />{wheel.left > 1 ? wheel.left + ' spins waiting' : 'Spin waiting'}
            </button>
          )}

          {player && !switching && !game && !busy && !error && (
            <div className="c4-after">
              <button type="button" className="c4-btn primary" onClick={() => void start()} data-testid="c4-start">Play Stack 4</button>
            </div>
          )}

          <div className="c4-stage">
            <div className="c4-board-wrap">
              <div className="c4-board" aria-label="Stack 4 board">
                {board.map((column, c) => {
                  const full = column.length >= 6
                  return (
                    <button type="button" key={c}
                      className={'c4-column ' + (color === 0 ? 'as-yellow' : 'as-red')}
                      disabled={!canPlay || full}
                      onClick={() => void drop(c)}
                      aria-label={'Drop in column ' + (c + 1) + (full ? ', full' : '')}
                      data-testid={'c4-col-' + c}>
                      {[5, 4, 3, 2, 1, 0].map((r) => {
                        const p = column[r]
                        const win = wins.has(c + ',' + r)
                        const last = !!p && p.index === visible.length - 1
                        return (
                          <span key={r} className={'c4-cell' + (win ? ' win' : '') + (last ? ' last' : '') + (ended && wins.size > 0 && !win ? ' dim' : '')}
                            data-cell={c + '-' + r} data-piece={p ? (p.color === 0 ? 'Chamber' : 'Fade') : ''}>
                            {p ? (
                              <span key={game?.id + '-' + p.index}
                                className={'c4-disc ' + (p.color === 0 ? 'yellow' : 'red') + (animated.includes(p.index) ? ' drop' : '')}
                                style={{ '--c4-from': String(-(r + 1) * 112) + '%' } as CSSProperties}>
                                <img src={agentIcon(nameOf(p.color))} alt={nameOf(p.color)} draggable={false} />
                              </span>
                            ) : r === column.length && canPlay ? <span className="c4-ghost" /> : null}
                          </span>
                        )
                      })}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="c4-column-labels" aria-hidden="true">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => <span key={n}>{n}</span>)}
            </div>
          </div>

          {error && (
            <div className="c4-error" role="alert">
              <span>{error}</span>
              <button type="button" className="c4-btn" disabled={busy} onClick={() => {
                const g = gameRef.current
                if (!g || /expired|^Invalid game$/i.test(error)) void start()
                else setError('')
              }}>{!game || /expired|^Invalid game$/i.test(error) ? 'Start game' : 'Dismiss'}</button>
            </div>
          )}

          {ended && game && (
            <div className="c4-after">
              {game.posted && <span role="status" data-testid="c4-posted">✓ Recorded for {player}.</span>}
              {game.result === 'win' && game.spinCapped && <span className="c4-capped" role="status" data-testid="c4-capped">{SPIN_LIMIT_TEXT}</span>}
              <button type="button" className="c4-btn primary" disabled={busy}
                onClick={requestNew} data-testid="c4-again">Play again</button>
            </div>
          )}
        </div>

        <aside className="c4-aside">
          <div className="c4-select">
            <label>Playing as</label>
            <b data-testid="c4-player">{player || 'Not signed in'}</b>
            {player && !switching && <button type="button" className="c4-btn" disabled={busy} onClick={() => setSwitching(true)}>Switch player</button>}
            {player && !switching && <SessionActions disabled={busy} onSignedOut={() => { setPlayer(''); setWheel(null); commit(null); setVisible(''); setConfirm(null); setError(''); setLoginError(''); setBusy(false) }} />}
            <p>Every finished game is saved to your record automatically.</p>
          </div>
          <div className="arcade-board c4-leaderboard" data-testid="c4-leaderboard">
            <div className="arcade-board-head">
              <h3>STACK 4 LEADERBOARD</h3>
              <button type="button" onClick={() => void refresh()}>Refresh</button>
            </div>
            {entries.length > 0 ? (
              <table>
                <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">W</th><th scope="col">L</th><th scope="col" className="c4-pct-h" title="Wins out of all games played, draws included">Win %</th>{showWheelSc && <th scope="col" title="Reward wheel winnings in StackCash">Wheel SC</th>}</tr></thead>
                <tbody>
                  {entries.map((e, i) => (
                    <tr key={e.player} className={player === e.player ? 'c4-me' : ''} data-player={e.player}>
                      <td>{i + 1}</td><td>{e.player}</td>
                      <td className="c4-w">{e.wins}</td><td>{e.losses}</td><td className="c4-pct" data-testid="c4-winpct">{e.winPct ?? winPct(e)}%</td>{showWheelSc && <td className="c4-wheel-sc">{(e.wheel ?? 0).toLocaleString('en-US')}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>{boardStatus === 'loading' ? 'Loading leaderboard…' : boardStatus === 'error' ? 'Leaderboard unavailable right now.' : 'No games posted yet. Be the first to face the Bot!'}</p>
            )}
            {boardStatus === 'error' && entries.length > 0 && <p>Could not refresh the leaderboard. Try again.</p>}
            <p>Ranked by Win % against the Bot. Draws count as games played.</p>
          </div>
          <Connect4Wheel key={player || 'guest'} wheel={player ? wheel : null} signedIn={!!player} locked={switching}
            fresh={!!game && game.result === 'win' && game.id === wheel?.next}
            onSpun={(w, next) => {
              setWheel(w)
              if (Array.isArray(next)) updateEntries(next as Entry[])
            }}
            onSignedOut={(message) => { setWheel(null); setPlayer(''); commit(null); setVisible(''); setLoginError(message) }}>
            {__C4_PREVIEW_TEST__ && player && !switching && wheel?.previewTest && !wheel.next ? <Connect4PreviewTest onWheel={(w) => takeWheel(w)} /> : null}
          </Connect4Wheel>
        </aside>
      </div>
    </div>
  )
}
