import { useMemo, useState } from 'react'
import { ACTIVE_ROSTER, rosterByName, stack } from '../data'
import { ALTERNATE_ORDER, getGuestProfile, isGuestStacker } from '../data/alternateStackers'
import { compareValues, nextSort, SortHeader } from '../components/SortHeader'
import { Explainer, PlayerName, Shape, TierPill } from '../components/ui'
import {
  allPlayerSliceStats,
  filterMatches,
  formatNum,
  formatPct,
  formatRecord,
  teamRecord,
} from '../lib/stats'
import type { MapFilter, PlayerSliceStats, SquadFilter } from '../types'

type SortKey = 'name' | 'record' | 'tier' | keyof Pick<PlayerSliceStats, 'avgStackScore' | 'kd' | 'winPct' | 'teamHighPct' | 'rate900' | 'closeWinPct' | 'peakStackScore' | 'kills' | 'killsPerGame' | 'assists' | 'games'>

const LEADERS: { key: Exclude<SortKey, 'name' | 'record' | 'tier'>; label: string; pct?: boolean; digits?: number }[] = [
  { key: 'avgStackScore', label: 'Avg StackScore' },
  { key: 'kd', label: 'K/D', digits: 2 },
  { key: 'winPct', label: 'Win %', pct: true },
  { key: 'teamHighPct', label: 'Team-High %', pct: true },
  { key: 'rate900', label: '900+ Rate', pct: true },
  { key: 'closeWinPct', label: 'Close-Game Win %', pct: true },
  { key: 'peakStackScore', label: 'Peak StackScore', digits: 0 },
  { key: 'kills', label: 'Total Kills', digits: 0 },
  { key: 'killsPerGame', label: 'Kills/Game' },
  { key: 'assists', label: 'Total Assists', digits: 0 },
]

function metricValue(row: PlayerSliceStats, key: Exclude<SortKey, 'name' | 'record' | 'tier'>) {
  return row[key]
}

function canOpenPlayer(name: string) {
  return Boolean(rosterByName(name)) || isGuestStacker(name)
}

function badgeForStatsPlayer(name: string) {
  if (name === 'Kirsten') return 'Hall of Fame'
  const member = rosterByName(name)
  if (member) return member.stack_rank
  return getGuestProfile(name)?.badgeLabel ?? 'Alternate'
}

export function StatsHub({ onOpenPlayer }: { onOpenPlayer: (name: string) => void }) {
  const [squad, setSquad] = useState<SquadFilter>('ALL')
  const [map, setMap] = useState<MapFilter>('ALL')
  const [includeAlternates, setIncludeAlternates] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('avgStackScore')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')
  const [explain, setExplain] = useState(false)

  const matches = useMemo(() => filterMatches(stack.matches, squad, map), [squad, map])
  const playerPool = useMemo(
    () => (includeAlternates ? [...ACTIVE_ROSTER, ...ALTERNATE_ORDER] : [...ACTIVE_ROSTER]),
    [includeAlternates],
  )
  const rows = useMemo(() => allPlayerSliceStats(playerPool, matches), [playerPool, matches])
  const record = teamRecord(matches)

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => {
      if (sortKey === 'name') return compareValues(a.name, b.name, sortDir)
      if (sortKey === 'record' || sortKey === 'tier') return compareValues(a.winPct ?? a.avgStackScore, b.winPct ?? b.avgStackScore, sortDir)
      return compareValues(metricValue(a, sortKey), metricValue(b, sortKey), sortDir)
    })
  }, [rows, sortKey, sortDir])

  const mvpPool = [...rows]
    .filter((row) => row.games > 0)
    .sort((a, b) => (b.avgStackScore ?? 0) - (a.avgStackScore ?? 0) || (b.teamHighPct ?? 0) - (a.teamHighPct ?? 0))
    .slice(0, 4)

  function toggleSort(key: SortKey) {
    const next = nextSort(sortKey, sortDir, key)
    setSortKey(next.key)
    setSortDir(next.dir)
  }

  return (
    <div>
      <div className="section-head">
        <div>
          <div className="kicker">Stats hub · recomputed from the filtered match log</div>
          <h2>Act 6 Leaderboards</h2>
        </div>
        <button className="solid" onClick={() => setExplain(true)}>StackScore Explainer</button>
      </div>

      <div className="filters">
        {(['ALL', 'STACK', 'PILE', 'CLUMP'] as SquadFilter[]).map((value) => (
          <button key={value} className={`chip ${squad === value ? 'active' : ''}`} onClick={() => setSquad(value)}>
            {value === 'ALL' ? 'All squads' : `THE ${value}`}
          </button>
        ))}
        <select value={map} onChange={(event) => setMap(event.target.value)} aria-label="Filter by map">
          <option value="ALL">All Maps</option>
          {stack.maps.map((row) => <option key={row.map} value={row.map}>{row.map}</option>)}
        </select>
        <label className="alt-toggle" htmlFor="stats-alt-stackers">
          <input
            id="stats-alt-stackers"
            type="checkbox"
            checked={includeAlternates}
            onChange={(event) => setIncludeAlternates(event.target.checked)}
          />
          <span>Alternate Stackers</span>
        </label>
      </div>

      <p className="muted" style={{ marginBottom: 12 }}>
        Slice: {squad === 'ALL' ? 'All squads' : `THE ${squad}`} · {map === 'ALL' ? 'All maps' : map} · {record.n} games · {formatRecord(record.w, record.l, record.d)} · {formatPct(record.winPct)} WR{includeAlternates ? ' · Including Alternate Stackers (Kirsten, Doof, Izzi)' : ''}
      </p>

      <div className="leader-grid">
        {LEADERS.map((leader) => {
          const ranked = [...rows]
            .filter((row) => row.games > 0 && metricValue(row, leader.key) !== null)
            .sort((a, b) => Number(metricValue(b, leader.key)) - Number(metricValue(a, leader.key)))
          const peak = Math.max(...ranked.map((entry) => Number(metricValue(entry, leader.key)) || 0), 1)
          return (
            <article className="leader-card card" key={leader.key}>
              <h3>{leader.label}</h3>
              {ranked.length === 0 && <p className="muted">No games in this slice.</p>}
              {ranked.map((row, index) => {
                const value = metricValue(row, leader.key)
                const shown = leader.pct ? formatPct(value as number | null) : leader.digits === 0 ? String(value) : formatNum(value as number | null, leader.digits ?? 1)
                const meter = Number(value) <= 0 ? 0 : Math.max(6, Math.round((Number(value) / peak) * 100))
                const clickable = canOpenPlayer(row.name)
                if (!clickable) {
                  return (
                    <div
                      className={`leader-row ${index === 0 ? 'lead' : ''}`}
                      key={row.name}
                      style={{ ['--meter' as string]: `${meter}%`, cursor: 'default' }}
                    >
                      <i className="leader-meter" aria-hidden="true" />
                      <b className={index === 0 ? 'rank-one' : ''}>{index === 0 ? '#1' : index + 1}</b>
                      <Shape name={row.name} />
                      <span>{row.name}</span>
                      <span className="big-num">{shown}</span>
                    </div>
                  )
                }
                return (
                  <button
                    className={`leader-row ${index === 0 ? 'lead' : ''}`}
                    key={row.name}
                    onClick={() => onOpenPlayer(row.name)}
                    style={{ ['--meter' as string]: `${meter}%` }}
                  >
                    <i className="leader-meter" aria-hidden="true" />
                    <b className={index === 0 ? 'rank-one' : ''}>{index === 0 ? '#1' : index + 1}</b>
                    <Shape name={row.name} />
                    <span>{row.name}</span>
                    <span className="big-num">{shown}</span>
                  </button>
                )
              })}
            </article>
          )
        })}
      </div>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">Act MVP race</div>
            <h2>Top Contenders</h2>
          </div>
        </div>
        <div className="mvp-grid">
          {mvpPool.map((row, index) => {
            const clickable = canOpenPlayer(row.name)
            const badge = badgeForStatsPlayer(row.name)
            const content = (
              <>
                <div className="kicker">#{index + 1} contender</div>
                <div className="who"><Shape name={row.name} /> {row.name}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <TierPill score={row.avgStackScore ?? 0} />
                  <span className="big-num">{formatNum(row.avgStackScore)}</span>
                </div>
                <p className="muted">{formatRecord(row.w, row.l, row.d)} · {formatPct(row.winPct)} WR</p>
                <p>900+ {formatPct(row.rate900)} · Team-High {formatPct(row.teamHighPct)}</p>
                <span className={`badge ${row.name === 'Kirsten' ? 'retired' : !clickable ? 'guest' : ''}`}>{badge}</span>
              </>
            )
            if (!clickable) {
              return (
                <article className="mvp-card card" key={row.name} style={{ textAlign: 'left', color: 'inherit' }}>
                  {content}
                </article>
              )
            }
            return (
              <button className="mvp-card card" key={row.name} onClick={() => onOpenPlayer(row.name)} style={{ textAlign: 'left', color: 'inherit' }}>
                {content}
              </button>
            )
          })}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Full Stats Table</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <SortHeader label="Player" active={sortKey === 'name'} dir={sortDir} onClick={() => toggleSort('name')} />
                <SortHeader label="G" numeric active={sortKey === 'games'} dir={sortDir} onClick={() => toggleSort('games')} />
                <SortHeader label="Record" active={sortKey === 'record'} dir={sortDir} onClick={() => toggleSort('record')} />
                <SortHeader label="Avg SS" numeric active={sortKey === 'avgStackScore'} dir={sortDir} onClick={() => toggleSort('avgStackScore')} />
                <SortHeader label="Tier" active={sortKey === 'tier'} dir={sortDir} onClick={() => toggleSort('tier')} />
                <SortHeader label="Win %" numeric active={sortKey === 'winPct'} dir={sortDir} onClick={() => toggleSort('winPct')} />
                <SortHeader label="Team-High %" numeric active={sortKey === 'teamHighPct'} dir={sortDir} onClick={() => toggleSort('teamHighPct')} />
                <SortHeader label="900+" numeric active={sortKey === 'rate900'} dir={sortDir} onClick={() => toggleSort('rate900')} />
                <SortHeader label="Close WR" numeric active={sortKey === 'closeWinPct'} dir={sortDir} onClick={() => toggleSort('closeWinPct')} />
                <SortHeader label="Peak" numeric active={sortKey === 'peakStackScore'} dir={sortDir} onClick={() => toggleSort('peakStackScore')} />
                <SortHeader label="K/D" numeric active={sortKey === 'kd'} dir={sortDir} onClick={() => toggleSort('kd')} />
                <SortHeader label="K" numeric active={sortKey === 'kills'} dir={sortDir} onClick={() => toggleSort('kills')} />
                <SortHeader label="K/G" numeric active={sortKey === 'killsPerGame'} dir={sortDir} onClick={() => toggleSort('killsPerGame')} />
                <SortHeader label="A" numeric active={sortKey === 'assists'} dir={sortDir} onClick={() => toggleSort('assists')} />
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => {
                const clickable = canOpenPlayer(row.name)
                return (
                  <tr
                    className={clickable ? 'clickable' : undefined}
                    key={row.name}
                    onClick={clickable ? () => onOpenPlayer(row.name) : undefined}
                  >
                    <td><PlayerName name={row.name} /></td>
                    <td className="num">{row.games}</td>
                    <td>{formatRecord(row.w, row.l, row.d)}</td>
                    <td className="num">{formatNum(row.avgStackScore)}</td>
                    <td>{row.avgStackScore !== null ? <TierPill score={row.avgStackScore} /> : '—'}</td>
                    <td className="num">{formatPct(row.winPct)}</td>
                    <td className="num">{formatPct(row.teamHighPct)}</td>
                    <td className="num">{formatPct(row.rate900)}</td>
                    <td className="num">{formatPct(row.closeWinPct)}</td>
                    <td className="num">{row.peakStackScore ?? '—'}</td>
                    <td className="num">{formatNum(row.kd, 2)}</td>
                    <td className="num">{row.kills}</td>
                    <td className="num">{formatNum(row.killsPerGame)}</td>
                    <td className="num">{row.assists}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      {explain && <Explainer onClose={() => setExplain(false)} />}
    </div>
  )
}
