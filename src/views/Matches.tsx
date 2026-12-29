import { useMemo, useState } from 'react'
import { ROSTER_ORDER, stack } from '../data'
import { TierPill } from '../components/ui'
import { isOvertime } from '../lib/assets'
import type { Match, Result, SquadFilter } from '../types'

const PAGE = 20

function roundTotals(matches: Match[]) {
  let won = 0
  let lost = 0
  for (const match of matches) {
    won += match.our_rounds
    lost += match.their_rounds
  }
  const played = won + lost
  return {
    won,
    lost,
    diff: won - lost,
    pct: played === 0 ? 0 : (won / played) * 100,
  }
}

function formatDiff(diff: number) {
  return `${diff > 0 ? '+' : ''}${diff}`
}

function MatchPlayers({ match }: { match: Match }) {
  const highs = new Set(match.top_stackscore_players)
  return (
    <div className="muted">
      {match.members.map((name, index) => {
        const high = highs.has(name)
        const score = match.players.find((row) => row.player === name)?.stackscore
        return (
          <span key={name}>
            {index > 0 ? ' · ' : ''}
            {high ? (
              <span className="ticker-high" title={score == null ? 'STACK HIGH' : `STACK HIGH — ${score}`}>{name}</span>
            ) : name}
          </span>
        )
      })}
      {match.guest_stackers.length ? ` + ${match.guest_stackers.join(', ')}` : ''}
      {match.close_game ? ' · close' : ''}
      {isOvertime(match.flags) ? ' · OT' : ''}
    </div>
  )
}

export function Matches({
  onOpenMatch,
  focusId,
}: {
  onOpenMatch: (match: Match) => void
  focusId?: string | null
}) {
  const [player, setPlayer] = useState('ALL')
  const [squad, setSquad] = useState<SquadFilter>('ALL')
  const [map, setMap] = useState('ALL')
  const [result, setResult] = useState<'ALL' | Result>('ALL')
  const [closeOnly, setCloseOnly] = useState(false)
  const [otOnly, setOtOnly] = useState(false)
  const [guest, setGuest] = useState('ALL')
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    return stack.matches.filter((match) => {
      if (player !== 'ALL' && !match.members.includes(player)) return false
      if (squad !== 'ALL' && match.type !== squad) return false
      if (map !== 'ALL' && match.map !== map) return false
      if (result !== 'ALL' && match.result !== result) return false
      if (closeOnly && !match.close_game) return false
      if (otOnly && !isOvertime(match.flags)) return false
      if (guest === 'ANY' && match.guest_stackers.length === 0) return false
      if (guest !== 'ALL' && guest !== 'ANY' && !match.guest_stackers.includes(guest)) return false
      return true
    })
  }, [player, squad, map, result, closeOnly, otOnly, guest])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE))
  const safePage = Math.min(page, pages - 1)
  const slice = filtered.slice(safePage * PAGE, safePage * PAGE + PAGE)
  const allRounds = useMemo(() => roundTotals(stack.matches), [])
  const filteredRounds = useMemo(() => roundTotals(filtered), [filtered])
  const filteredActive = filtered.length !== stack.matches.length

  return (
    <div>
      <div className="section-head match-log-head">
        <div>
          <div className="kicker">All {stack.matches.length} Act 6 group games</div>
          <h2>Match Log Explorer</h2>
        </div>
        <aside className="rounds-card" aria-label="All-time Act 6 rounds">
          <div className="kicker">ALL-TIME ACT 6 ROUNDS</div>
          <div className="rounds-score">
            <b>{allRounds.won.toLocaleString()}–{allRounds.lost.toLocaleString()}</b>
            <span className={`rounds-diff ${allRounds.diff < 0 ? 'neg' : allRounds.diff > 0 ? 'pos' : ''}`}>{formatDiff(allRounds.diff)}</span>
          </div>
          <div className="rounds-meta">{allRounds.pct.toFixed(1)}% round win · {stack.matches.length}g</div>
          {filteredActive && (
            <div className="rounds-filtered">
              Filtered {filtered.length}g · {filteredRounds.won.toLocaleString()}–{filteredRounds.lost.toLocaleString()} · {formatDiff(filteredRounds.diff)} · {filteredRounds.pct.toFixed(1)}%
            </div>
          )}
        </aside>
      </div>
      <div className="filters">
        <select value={player} onChange={(event) => { setPlayer(event.target.value); setPage(0) }} aria-label="Filter by player">
          <option value="ALL">All players</option>
          {ROSTER_ORDER.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <select value={squad} onChange={(event) => { setSquad(event.target.value as SquadFilter); setPage(0) }} aria-label="Filter by sub-squad">
          <option value="ALL">All sub-squads</option>
          <option value="STACK">THE STACK</option>
          <option value="PILE">THE PILE</option>
          <option value="CLUMP">THE CLUMP</option>
        </select>
        <select value={map} onChange={(event) => { setMap(event.target.value); setPage(0) }} aria-label="Filter by map">
          <option value="ALL">All maps</option>
          {stack.maps.map((row) => <option key={row.map} value={row.map}>{row.map}</option>)}
        </select>
        <select value={result} onChange={(event) => { setResult(event.target.value as 'ALL' | Result); setPage(0) }} aria-label="Filter by result">
          <option value="ALL">W / L / D</option>
          <option value="W">Wins</option>
          <option value="L">Losses</option>
          <option value="D">Draws</option>
        </select>
        <select value={guest} onChange={(event) => { setGuest(event.target.value); setPage(0) }} aria-label="Filter by guest fifth">
          <option value="ALL">Any fifth</option>
          <option value="ANY">Guest fifth</option>
          <option value="Izzi">Izzi</option>
          <option value="Doof">Doof</option>
        </select>
        <button className={`chip ${closeOnly ? 'active' : ''}`} onClick={() => { setCloseOnly((value) => !value); setPage(0) }}>Close games</button>
        <button className={`chip ${otOnly ? 'active' : ''}`} onClick={() => { setOtOnly((value) => !value); setPage(0) }}>Overtime</button>
      </div>
      <p className="muted">{filtered.length} games match · page {safePage + 1} of {pages}</p>
      <div className="ticker match-log" style={{ marginTop: 10 }}>
        {slice.map((match) => (
          <button
            className={`ticker-item match-card match-${match.result}`}
            key={match.id}
            onClick={() => onOpenMatch(match)}
            style={focusId === match.id ? { borderColor: 'var(--red)' } : undefined}
          >
            <span className="match-bug">
              <b className={`result-${match.result}`}>{match.result}</b>
              <em>{match.score}</em>
            </span>
            <span className="match-body">
              <span className="match-mapline">
                <b>{match.map}</b>
                <span className="match-squad">{match.type}</span>
              </span>
              <span className="muted match-date">{match.date_label}</span>
              <MatchPlayers match={match} />
            </span>
            <span className="match-high">
              <TierPill score={match.top_stackscore} />
              <b>{match.top_stackscore}</b>
            </span>
          </button>
        ))}
      </div>
      {filtered.length === 0 && <div className="empty">No games match those filters.</div>}
      <div className="pager">
        <button className="ghost" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Prev</button>
        <button className="ghost" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}>Next</button>
      </div>
    </div>
  )
}
