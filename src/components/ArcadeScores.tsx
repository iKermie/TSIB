import { useCallback, useEffect, useRef, useState } from 'react'
import { EndNamePicker } from './EndNamePicker'
import { ArcadePayout } from './ArcadeCash'

export type ArcadeGame = 'pool' | 'solitaire' | 'neon' | 'roulette' | 'flappy'
type Entry = {
  player: string
  score: number
  wins: number
  losses: number
  timeSec?: number
  difficulty?: string
}
type SortKey = 'rank' | 'player' | 'score' | 'wins' | 'losses'

const API = '/api/pool-leaderboard'
const GAME_NAMES: Record<ArcadeGame, string> = { pool: '8 Ball Stack', solitaire: 'Stack Solitaire', neon: 'Neon Rocket arcade', roulette: 'roulette arcade', flappy: 'Flappy Phoenix arcade' }

async function post(body: Record<string, unknown>) {
  const res = await fetch(API, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  return { ok: res.ok && data?.ok === true, status: res.status, data }
}

export async function startArcadeRun(game: ArcadeGame): Promise<string | null> {
  try {
    const r = await post({ action: 'start_run', game })
    return r.ok && typeof r.data.runToken === 'string' ? r.data.runToken : null
  } catch {
    return null
  }
}

export function useArcadeBoard(game: ArcadeGame) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [status, setStatus] = useState<'loading' | 'live' | 'error'>('loading')
  const alive = useRef(true)
  const refresh = useCallback(async () => {
    try {
      const res = await fetch(API + (game !== 'pool' ? '?game=' + game : ''), {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
      })
      const data = await res.json()
      if (!res.ok || !data?.ok || !Array.isArray(data.entries)) throw new Error('unavailable')
      if (alive.current) { setEntries(data.entries); setStatus('live') }
    } catch {
      if (alive.current) setStatus('error')
    }
  }, [game])
  useEffect(() => {
    alive.current = true
    void refresh()
    return () => { alive.current = false }
  }, [refresh])
  const update = useCallback((next: Entry[]) => { setEntries(next); setStatus('live') }, [])
  return { entries, status, refresh, update }
}

export type ArcadeBoardState = ReturnType<typeof useArcadeBoard>

export function ArcadePost({ game, result, getToken, onUpdate }: {
  game: ArcadeGame
  result: Record<string, unknown>
  getToken: () => Promise<string | null>
  onUpdate: (entries: Entry[]) => void
}) {
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [posted, setPosted] = useState(false)
  const [message, setMessage] = useState('')
  const lock = useRef(false)

  const submit = async () => {
    if (lock.current || posted || !selected) return
    lock.current = true
    setBusy(true)
    setMessage('')
    try {
      let token = await getToken()
      if (!token) token = await startArcadeRun(game)
      if (!token) throw new Error('Leaderboard unavailable. Try again.')
      let r = await post({ action: 'submit', game, player: selected, runToken: token, finished: true, ...result })
      if (!r.ok && r.status === 400 && r.data?.error === 'Run expired') {
        const fresh = await startArcadeRun(game)
        if (fresh) r = await post({ action: 'submit', game, player: selected, runToken: fresh, finished: true, ...result })
      }
      if (Array.isArray(r.data?.entries)) onUpdate(r.data.entries)
      if (r.ok) {
        setPosted(true)
        setMessage(r.data.improved ? 'New best posted for ' + selected + '!' : 'Posted for ' + selected + '. Your previous best still stands.')
      } else if (r.status === 409) {
        setPosted(true)
        setMessage('This game was already posted.')
      } else {
        setMessage(typeof r.data?.error === 'string' ? r.data.error : 'Could not post score. Try again.')
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not post score. Try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const picker = (
    <EndNamePicker
      title={'Post to the live ' + GAME_NAMES[game] + ' leaderboard'}
      selected={selected} onSelect={setSelected} onPost={() => void submit()}
      busy={busy} posted={posted} message={message}
      testId={game + '-end-picker'} />
  )
  if (game !== 'pool' && game !== 'solitaire') return picker
  return (
    <ArcadePayout game={game}
      getToken={async () => (await getToken()) || startArcadeRun(game)}
      run={{ finished: true, ...result }}
      onPaid={(paid) => { if (Array.isArray(paid.entries)) onUpdate(paid.entries as Entry[]) }}
      fallback={picker} />
  )
}

export function ArcadeBoard({ game, board }: { game: ArcadeGame; board: ArcadeBoardState }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'rank', desc: false })
  const rows = board.entries.map((e, i) => ({ ...e, rank: i + 1 }))
  rows.sort((a, b) => {
    const k = sort.key
    const cmp = k === 'player' ? a.player.localeCompare(b.player) : a[k] - b[k]
    return (sort.desc ? -cmp : cmp) || a.rank - b.rank
  })
  const cols: { key: SortKey; label: string }[] = [
    { key: 'rank', label: 'Rank' },
    { key: 'player', label: 'Player' },
    { key: 'score', label: 'Best' },
    { key: 'wins', label: 'Wins' },
    ...(game === 'pool' ? [{ key: 'losses' as SortKey, label: 'Losses' }] : []),
  ]
  return (
    <div className="arcade-board" data-testid={game + '-leaderboard'}>
      <div className="arcade-board-head">
        <h3>{game === 'pool' ? '8 BALL STACK LEADERBOARD' : game === 'solitaire' ? 'STACK SOLITAIRE LEADERBOARD' : game === 'neon' ? 'NEON ROCKET ARCADE LEADERBOARD' : game === 'flappy' ? 'FLAPPY PHOENIX ARCADE LEADERBOARD' : 'ROULETTE ARCADE LEADERBOARD'}</h3>
        <button type="button" onClick={() => void board.refresh()}>Refresh</button>
      </div>
      {rows.length > 0 ? (
        <table>
          <thead><tr>
            {cols.map((c) => (
              <th key={c.key} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                <button type="button" style={{ all: 'unset', cursor: 'pointer' }}
                  onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : c.key !== 'rank' && c.key !== 'player' }))}>
                  {c.label}{sort.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}
                </button>
              </th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.player}>
                <td>{e.rank}</td><td>{e.player}</td><td className="arcade-score">{e.score.toLocaleString()}</td>
                <td>{e.wins}</td>{game === 'pool' && <td>{e.losses}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>{board.status === 'loading' ? 'Loading leaderboard…' : board.status === 'error' ? 'Leaderboard unavailable right now.' : 'No scores posted yet. Be the first!'}</p>
      )}
      {game === 'pool' && <p>100 points per object ball you sink, plus 1,000 for a Normal win or 500 for an Easy win.</p>}
    </div>
  )
}

export function ArcadeRoundScores({ game, round, getToken }: {
  game: ArcadeGame
  getToken?: () => Promise<string | null>
  round: { id: string; score: number; won: boolean; practice: boolean; timeSec?: number; moves?: number } | null
}) {
  const board = useArcadeBoard(game)
  return (
    <div className="arcade-shared arcade-round">
      {round && (
        <ArcadePost key={round.id} game={game}
          result={game === 'solitaire'
            ? { score: Math.max(0, Math.min(1000000, Math.round(round.score))), timeSec: Math.max(0, Math.round(round.timeSec ?? 0)), moves: Math.max(1, Math.round(round.moves ?? 1)) }
            : { score: Math.max(0, Math.min(10000000, Math.round(round.score))), won: round.won, practice: round.practice }}
          getToken={getToken ?? (async () => null)} onUpdate={board.update} />
      )}
      <ArcadeBoard game={game} board={board} />
    </div>
  )
}

export async function postArcadeFlappy(player: string, score: number): Promise<{ ok: boolean; message: string }> {
  try {
    const token = await startArcadeRun('flappy')
    if (!token) return { ok: false, message: 'Leaderboard unavailable. Try again.' }
    const r = await post({ action: 'submit', game: 'flappy', player, runToken: token, finished: true, score })
    if (r.ok) return { ok: true, message: r.data.improved ? 'New best posted for ' + player + '!' : 'Posted for ' + player + '. Your previous best still stands.' }
    return { ok: false, message: typeof r.data?.error === 'string' ? r.data.error : 'Could not post score. Try again.' }
  } catch {
    return { ok: false, message: 'Could not post score. Try again.' }
  }
}
