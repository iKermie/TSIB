import { useMemo, useState } from 'react'
import { ACTIVE_ROSTER, ROSTER_ORDER, stack } from '../data'
import { GUEST_STACKER_NAMES, isGuestStacker } from '../data/alternateStackers'
import { guestMapPlayers, guestPairRows } from '../lib/guestMapsDuos'
import { PlayerName, Shape } from '../components/ui'
import { compareValues, nextSort, SortHeader } from '../components/SortHeader'
import { bestMapPlayer, formatNum, formatPct, formatRecord, pairCombinedStackScore } from '../lib/stats'

type PairKey = 'pair' | 'n' | 'record' | 'win_pct' | 'combined' | 'stack' | 'pile' | 'clump'
type MapKey = 'map' | 'n' | 'record' | 'win_pct' | 'avg' | 'stack' | 'pile' | 'clump'

export function MapsDuos({ onOpenPlayer }: { onOpenPlayer: (name: string) => void }) {
  const [pairSort, setPairSort] = useState<{ key: PairKey; dir: 'asc' | 'desc' }>({ key: 'win_pct', dir: 'desc' })
  const [mapSort, setMapSort] = useState<{ key: MapKey; dir: 'asc' | 'desc' }>({ key: 'win_pct', dir: 'desc' })
  const [minGames, setMinGames] = useState(1)
  const [lineupSort, setLineupSort] = useState<'win_pct' | 'n'>('win_pct')
  const [lineupType, setLineupType] = useState<'ALL' | 'STACK' | 'PILE' | 'CLUMP'>('ALL')
  const [includeAlternates, setIncludeAlternates] = useState(false)

  const guestPairs = useMemo(() => guestPairRows(), [])
  const guestMaps = useMemo(() => guestMapPlayers(), [])

  function nameCell(name: string) {
    if (includeAlternates && isGuestStacker(name)) {
      return (
        <button type="button" className="guest-link" onClick={() => onOpenPlayer(name)} style={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Shape name={name} />
          <span style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>{name}</span>
        </button>
      )
    }
    return <PlayerName name={name} />
  }

  function bestFor(map: (typeof stack.maps)[number]) {
    const pool = includeAlternates ? [...map.players, ...(guestMaps.get(map.map) ?? [])] : map.players.filter((player) => player.player !== 'Kirsten')
    return bestMapPlayer(pool)
  }

  const pairs = useMemo(() => {
    const base = stack.pairs
      .filter((pair) => includeAlternates || !pair.players.includes('Kirsten'))
      .map((pair) => ({
        ...pair,
        combined: pairCombinedStackScore(pair.players[0], pair.players[1], stack.matches),
      }))
    return (includeAlternates ? [...base, ...guestPairs] : base)
      .sort((a, b) => {
        const value = (pair: typeof a, key: PairKey) => {
          if (key === 'pair') return pair.players.join(' + ')
          if (key === 'record') return pair.win_pct
          if (key === 'stack') return pair.by_type.STACK?.n ? pair.by_type.STACK.win_pct : null
          if (key === 'pile') return pair.by_type.PILE?.n ? pair.by_type.PILE.win_pct : null
          if (key === 'clump') return pair.by_type.CLUMP?.n ? pair.by_type.CLUMP.win_pct : null
          return pair[key]
        }
        return compareValues(value(a, pairSort.key), value(b, pairSort.key), pairSort.dir)
      })
  }, [pairSort, includeAlternates, guestPairs])

  const mapRows = useMemo(() => {
    return [...stack.maps].sort((a, b) => {
      const value = (map: typeof a, key: MapKey) => {
        if (key === 'map') return map.map
        if (key === 'record') return map.win_pct
        if (key === 'avg') return map.avg_stackscore_all_members
        if (key === 'stack') return map.by_type.STACK?.win_pct ?? null
        if (key === 'pile') return map.by_type.PILE?.win_pct ?? null
        if (key === 'clump') return map.by_type.CLUMP?.win_pct ?? null
        return map[key]
      }
      return compareValues(value(a, mapSort.key), value(b, mapSort.key), mapSort.dir)
    })
  }, [mapSort])

  const lineups = useMemo(() => {
    return stack.lineups
      .filter((lineup) => includeAlternates || (!lineup.members.includes('Kirsten') && lineup.guest_stackers.length === 0))
      .filter((lineup) => lineup.n >= minGames && (lineupType === 'ALL' || lineup.type === lineupType))
      .sort((a, b) => lineupSort === 'n' ? b.n - a.n : b.win_pct - a.win_pct || b.n - a.n)
  }, [minGames, lineupSort, lineupType, includeAlternates])

  const heatNames: readonly string[] = includeAlternates ? [...ROSTER_ORDER, ...GUEST_STACKER_NAMES] : ACTIVE_ROSTER
  function pairLookup(a: string, b: string) {
    if (a === b) return null
    return stack.pairs.find((pair) => pair.players.includes(a) && pair.players.includes(b))
      ?? (includeAlternates ? guestPairs.find((pair) => pair.players.includes(a) && pair.players.includes(b)) : undefined)
      ?? null
  }

  return (
    <div>
      <div className="section-head">
        <div>
          <div className="kicker">{stack.maps.length} {stack.maps.length === 1 ? 'map' : 'maps'} · {pairs.length} {pairs.length === 1 ? 'duo' : 'duos'} · {lineups.length} {lineups.length === 1 ? 'lineup' : 'lineups'}</div>
          <h2>Maps, Duos & Lineups</h2>
        </div>
        <label className="alt-toggle" htmlFor="maps-alt-stackers">
          <input
            id="maps-alt-stackers"
            type="checkbox"
            checked={includeAlternates}
            onChange={(event) => setIncludeAlternates(event.target.checked)}
          />
          <span>Alternate Stackers</span>
        </label>
      </div>

      <div className="grid-2">
        {stack.maps
          .slice()
          .sort((a, b) => b.win_pct - a.win_pct)
          .map((map) => {
            const best = bestFor(map)
            return (
              <article className={`map-card map-tile ${map.win_pct >= 50 ? 'map-hot' : 'map-cold'}`} key={map.map}>
                <div className="map-tile-top">
                  <div>
                    <div className="kicker">{map.n} games</div>
                    <h3>{map.map}</h3>
                    <div className="record-xl">{formatRecord(map.w, map.l, map.d)}</div>
                  </div>
                  <div className="map-wr">
                    <b>{formatPct(map.win_pct)}</b>
                    <span>Win rate</span>
                  </div>
                </div>
                <div className="map-meter" aria-hidden="true"><i style={{ width: `${map.win_pct}%` }} /></div>
                <p className="map-ss">avg StackScore {map.avg_stackscore_all_members.toFixed(1)}</p>
                <div className="map-splits">
                  {([
                    ['STACK', map.by_type.STACK?.win_pct ?? null, '#ffd73c'],
                    ['PILE', map.by_type.PILE?.win_pct ?? null, '#ff8c28'],
                    ['CLUMP', map.by_type.CLUMP?.win_pct ?? null, '#5ae1ff'],
                  ] as const).map(([label, pct, color]) => (
                    <div className="map-split" key={label}>
                      <span>{label}</span>
                      <div className="map-split-bar"><i style={{ width: `${pct ?? 0}%`, background: color }} /></div>
                      <b>{formatPct(pct)}</b>
                    </div>
                  ))}
                </div>
                {best && (
                  <p className="map-best">
                    Best player (min 5 games): {includeAlternates && isGuestStacker(best.player) ? nameCell(best.player) : <><Shape name={best.player} /> {best.player}</>} · {formatPct(best.win_pct)} · SS {best.avg_stackscore.toFixed(1)}
                  </p>
                )}
              </article>
            )
          })}
      </div>

      <section className="section">
        <div className="section-head">
          <h2>Map Stats</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <SortHeader label="Map" active={mapSort.key === 'map'} dir={mapSort.dir} onClick={() => setMapSort(nextSort(mapSort.key, mapSort.dir, 'map'))} />
                <SortHeader label="G" numeric active={mapSort.key === 'n'} dir={mapSort.dir} onClick={() => setMapSort(nextSort(mapSort.key, mapSort.dir, 'n'))} />
                <SortHeader label="Record" active={mapSort.key === 'record'} dir={mapSort.dir} onClick={() => setMapSort(nextSort(mapSort.key, mapSort.dir, 'record'))} />
                <SortHeader label="Win %" numeric active={mapSort.key === 'win_pct'} dir={mapSort.dir} onClick={() => setMapSort(nextSort(mapSort.key, mapSort.dir, 'win_pct'))} />
                <SortHeader label="Avg SS" numeric active={mapSort.key === 'avg'} dir={mapSort.dir} onClick={() => setMapSort(nextSort(mapSort.key, mapSort.dir, 'avg'))} />
                <SortHeader label="STACK" numeric active={mapSort.key === 'stack'} dir={mapSort.dir} onClick={() => setMapSort(nextSort(mapSort.key, mapSort.dir, 'stack'))} />
                <SortHeader label="PILE" numeric active={mapSort.key === 'pile'} dir={mapSort.dir} onClick={() => setMapSort(nextSort(mapSort.key, mapSort.dir, 'pile'))} />
                <SortHeader label="CLUMP" numeric active={mapSort.key === 'clump'} dir={mapSort.dir} onClick={() => setMapSort(nextSort(mapSort.key, mapSort.dir, 'clump'))} />
              </tr>
            </thead>
            <tbody>
              {mapRows.map((map) => (
                <tr key={map.map}>
                  <td>{map.map}</td>
                  <td className="num">{map.n}</td>
                  <td>{formatRecord(map.w, map.l, map.d)}</td>
                  <td className="num">{formatPct(map.win_pct)}</td>
                  <td className="num">{map.avg_stackscore_all_members.toFixed(1)}</td>
                  <td className="num">{formatPct(map.by_type.STACK?.win_pct ?? null)}</td>
                  <td className="num">{formatPct(map.by_type.PILE?.win_pct ?? null)}</td>
                  <td className="num">{formatPct(map.by_type.CLUMP?.win_pct ?? null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Duo Chemistry</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <SortHeader label="Pair" active={pairSort.key === 'pair'} dir={pairSort.dir} onClick={() => setPairSort(nextSort(pairSort.key, pairSort.dir, 'pair'))} />
                <SortHeader label="G" numeric active={pairSort.key === 'n'} dir={pairSort.dir} onClick={() => setPairSort(nextSort(pairSort.key, pairSort.dir, 'n'))} />
                <SortHeader label="Record" active={pairSort.key === 'record'} dir={pairSort.dir} onClick={() => setPairSort(nextSort(pairSort.key, pairSort.dir, 'record'))} />
                <SortHeader label="Win %" numeric active={pairSort.key === 'win_pct'} dir={pairSort.dir} onClick={() => setPairSort(nextSort(pairSort.key, pairSort.dir, 'win_pct'))} />
                <SortHeader label="Combined SS" numeric active={pairSort.key === 'combined'} dir={pairSort.dir} onClick={() => setPairSort(nextSort(pairSort.key, pairSort.dir, 'combined'))} />
                <SortHeader label="STACK" active={pairSort.key === 'stack'} dir={pairSort.dir} onClick={() => setPairSort(nextSort(pairSort.key, pairSort.dir, 'stack'))} />
                <SortHeader label="PILE" active={pairSort.key === 'pile'} dir={pairSort.dir} onClick={() => setPairSort(nextSort(pairSort.key, pairSort.dir, 'pile'))} />
                <SortHeader label="CLUMP" active={pairSort.key === 'clump'} dir={pairSort.dir} onClick={() => setPairSort(nextSort(pairSort.key, pairSort.dir, 'clump'))} />
              </tr>
            </thead>
            <tbody>
              {pairs.map((pair) => (
                <tr key={pair.players.join('-')}>
                  <td>{nameCell(pair.players[0])} + {nameCell(pair.players[1])}</td>
                  <td className="num">{pair.n}</td>
                  <td>{formatRecord(pair.w, pair.l, pair.d)}</td>
                  <td className="num">{formatPct(pair.win_pct)}</td>
                  <td className="num">{formatNum(pair.combined)}</td>
                  <td>{pair.by_type.STACK?.n ? formatPct(pair.by_type.STACK.win_pct) : '—'}</td>
                  <td>{pair.by_type.PILE?.n ? formatPct(pair.by_type.PILE.win_pct) : '—'}</td>
                  <td>{pair.by_type.CLUMP?.n ? formatPct(pair.by_type.CLUMP.win_pct) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 style={{ margin: '16px 0 8px' }}>Win % Heatmap</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th></th>
                {heatNames.map((name) => <th key={name}>{includeAlternates && isGuestStacker(name) ? <button type="button" onClick={() => onOpenPlayer(name)} style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline' }}>{name}</button> : name}</th>)}
              </tr>
            </thead>
            <tbody>
              {heatNames.map((rowName) => (
                <tr key={rowName}>
                  <th>{includeAlternates && isGuestStacker(rowName) ? <button type="button" onClick={() => onOpenPlayer(rowName)} style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline' }}>{rowName}</button> : rowName}</th>
                  {heatNames.map((colName) => {
                    const pair = pairLookup(rowName, colName)
                    const pct = pair?.win_pct ?? null
                    const bg = pct === null ? '#121218' : `rgba(255, 70, 85, ${0.12 + (pct / 100) * 0.7})`
                    return (
                      <td key={colName} className="heat-cell" style={{ background: bg }}>
                        {rowName === colName ? '—' : pct === null ? '·' : `${pct.toFixed(0)}%`}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Top Lineups</h2>
        </div>
        <div className="filters">
          <label>
            Min games
            <input className="field" type="number" min={1} max={21} value={minGames} onChange={(event) => setMinGames(Number(event.target.value) || 1)} />
          </label>
          <select value={lineupSort} onChange={(event) => setLineupSort(event.target.value as typeof lineupSort)} aria-label="Sort lineups">
            <option value="win_pct">Sort by Win %</option>
            <option value="n">Sort by games</option>
          </select>
          <select value={lineupType} onChange={(event) => setLineupType(event.target.value as typeof lineupType)} aria-label="Filter lineup type">
            <option value="ALL">All types</option>
            <option value="STACK">STACK</option>
            <option value="PILE">PILE</option>
            <option value="CLUMP">CLUMP</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Type</th><th>Lineup</th><th className="num">G</th><th>Record</th><th className="num">Win %</th></tr>
            </thead>
            <tbody>
              {lineups.map((lineup) => (
                <tr key={`${lineup.type}-${lineup.members.join('-')}-${lineup.guest_stackers.join('-')}`}>
                  <td>{lineup.type}</td>
                  <td>
                    {lineup.members.join(' · ')}
                    {lineup.guest_stackers.length ? ' + ' : ''}{includeAlternates ? lineup.guest_stackers.map((guest, i) => <span key={guest}>{i > 0 ? ', ' : ''}{isGuestStacker(guest) ? nameCell(guest) : guest}</span>) : lineup.guest_stackers.join(', ')}
                  </td>
                  <td className="num">{lineup.n}</td>
                  <td>{formatRecord(lineup.w, lineup.l, lineup.d)}</td>
                  <td className="num">{formatPct(lineup.win_pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
