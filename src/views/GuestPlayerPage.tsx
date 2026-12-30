import { ProfileShowcase } from '../components/ProfileShowcase'
import { PLAYER_GAME_SLUG } from './Stackcade'
import { MAIN_ROSTER_ORDER, rosterByName, stack } from '../data'
import { ALTERNATE_ORDER, GUEST_WEEKLY_ROWS, getGuestProfile, getGuestSummary, isGuestStacker } from '../data/alternateStackers'
import type { GuestGameEntry, GuestStackerName } from '../data/alternateStackers'
import { WEEKLY_DROPS } from '../data/weeklyRankings'

const WEEK_NUMBERS = WEEKLY_DROPS.map((drop) => drop.week)
const WEEK_RANGE_LABEL = WEEK_NUMBERS.length
  ? (Math.min(...WEEK_NUMBERS) === Math.max(...WEEK_NUMBERS) ? `Week ${Math.min(...WEEK_NUMBERS)}` : `Weeks ${Math.min(...WEEK_NUMBERS)}–${Math.max(...WEEK_NUMBERS)}`)
  : 'Weeks'
import { AgentIcon, Shape, TierPill } from '../components/ui'
import { agentIcon, isOvertime, meetCard, meetCardWebp } from '../lib/assets'
import { formatNum, formatPct, formatRecord } from '../lib/stats'
import type { Match, SquadType } from '../types'

interface GuestRow {
  g: GuestGameEntry
  match: Match
}

interface Split {
  key: string
  n: number
  w: number
  l: number
  d: number
  ss: number
  kills: number
  deaths: number
  kdaGames: number
}

function splitBy(rows: GuestRow[], keyOf: (row: GuestRow) => string): Split[] {
  const map = new Map<string, Split>()
  for (const row of rows) {
    const key = keyOf(row)
    const s = map.get(key) ?? { key, n: 0, w: 0, l: 0, d: 0, ss: 0, kills: 0, deaths: 0, kdaGames: 0 }
    s.n += 1
    if (row.g.result === 'W') s.w += 1
    else if (row.g.result === 'L') s.l += 1
    else s.d += 1
    s.ss += row.g.stackscore
    if (row.g.kills !== null && row.g.deaths !== null && row.g.assists !== null) {
      s.kills += row.g.kills
      s.deaths += row.g.deaths
      s.kdaGames += 1
    }
    map.set(key, s)
  }
  return [...map.values()]
}

function winPct(s: { w: number; l: number }) {
  return s.w + s.l === 0 ? null : Math.round((s.w / (s.w + s.l)) * 1000) / 10
}

function decided(s: { w: number; l: number; win_pct: number | null }) {
  return s.w + s.l === 0 ? -1 : (s.win_pct ?? -1)
}

function roleFor(agent: string) {
  for (const member of stack.roster) {
    const hit = member.agents.find((a) => a.agent === agent)
    if (hit?.role) return hit.role
  }
  return ''
}

function kdaText(g: GuestGameEntry) {
  return g.kills !== null && g.deaths !== null && g.assists !== null
    ? g.kills + '/' + g.deaths + '/' + g.assists
    : 'K/D/A not recorded'
}

export function GuestPlayerPage({
  name,
  onBack,
  onOpenPlayer,
  onOpenMatch,
  onGo,
}: {
  name: GuestStackerName
  onBack: () => void
  onOpenPlayer: (name: string) => void
  onOpenMatch: (match: Match) => void
  onGo?: (next: string) => void
}) {
  const profile = getGuestProfile(name)!
  const summary = getGuestSummary(name)
  const byId = new Map(stack.matches.map((m) => [m.id, m]))
  const rows: GuestRow[] = profile.games
    .map((g) => ({ g, match: byId.get(g.matchId)! }))
    .filter((row) => Boolean(row.match))
    .sort((a, b) => (a.match.datetime_local < b.match.datetime_local ? -1 : 1))

  const recorded = rows.filter((r) => r.g.kills !== null && r.g.deaths !== null && r.g.assists !== null)
  const kills = recorded.reduce((s, r) => s + (r.g.kills ?? 0), 0)
  const deaths = recorded.reduce((s, r) => s + (r.g.deaths ?? 0), 0)
  const assists = recorded.reduce((s, r) => s + (r.g.assists ?? 0), 0)
  const kdaN = recorded.length
  const kd = kdaN === 0 ? null : deaths === 0 ? kills : Math.round((kills / deaths) * 100) / 100
  const avg = (total: number) => (kdaN === 0 ? null : Math.round((total / kdaN) * 10) / 10)
  const partialKda = kdaN < rows.length

  const teamHigh = rows.filter((r) => {
    const top = Math.max(r.g.stackscore, ...r.match.players.map((p) => p.stackscore))
    return r.g.stackscore === top
  }).length
  const n900 = rows.filter((r) => r.g.stackscore >= 900).length
  const mvps = rows.filter((r) => r.match.match_mvp === name).length
  const peakRow = [...rows].sort((a, b) => b.g.stackscore - a.g.stackscore)[0]

  const agents = splitBy(rows, (r) => r.g.agent).sort((a, b) => b.n - a.n || b.ss / b.n - a.ss / a.n)
  const agentPeak = Math.max(...agents.map((a) => a.n), 1)
  const maps = splitBy(rows, (r) => r.g.map)
    .map((m) => ({ ...m, win_pct: winPct(m) }))
    .sort((a, b) => (b.win_pct ?? -1) - (a.win_pct ?? -1) || b.n - a.n)
  const eligibleMaps = maps.filter((m) => m.n >= 5)
  const mapPool = eligibleMaps.length > 0 ? eligibleMaps : maps
  const rankedMaps = [...mapPool].sort((a, b) => decided(b) - decided(a) || b.n - a.n || b.ss / b.n - a.ss / a.n)
  const bestMap = rankedMaps[0] ?? null
  const worstMap = rankedMaps[rankedMaps.length - 1] ?? null

  const squads = (['STACK', 'PILE', 'CLUMP'] as SquadType[]).map((type) => {
    const list = rows.filter((r) => r.g.type === type)
    const w = list.filter((r) => r.g.result === 'W').length
    const l = list.filter((r) => r.g.result === 'L').length
    const d = list.filter((r) => r.g.result === 'D').length
    return { type, n: list.length, w, l, d, win_pct: winPct({ w, l }), ss: list.length ? list.reduce((s, r) => s + r.g.stackscore, 0) / list.length : 0 }
  })

  const duoMap = new Map<string, { partner: string; n: number; w: number; l: number; d: number }>()
  for (const r of rows) {
    for (const partner of r.match.members) {
      const e = duoMap.get(partner) ?? { partner, n: 0, w: 0, l: 0, d: 0 }
      e.n += 1
      if (r.g.result === 'W') e.w += 1
      else if (r.g.result === 'L') e.l += 1
      else e.d += 1
      duoMap.set(partner, e)
    }
  }
  const duosAll = [...duoMap.values()].map((e) => ({ ...e, win_pct: winPct(e) }))
  const eligibleDuos = duosAll.filter((e) => e.n >= 5)
  const duoPool = (eligibleDuos.length > 0 ? eligibleDuos : duosAll).filter((e) => e.w + e.l > 0)
    .sort((a, b) => (b.win_pct ?? -1) - (a.win_pct ?? -1) || b.n - a.n)
  const bestDuo = duoPool[0] ?? null
  const toughDuo = duoPool[duoPool.length - 1] ?? null
  const duoMin = eligibleDuos.length > 0 ? 5 : 1

  const weeks = WEEKLY_DROPS.map((drop) => ({
    drop,
    row: (GUEST_WEEKLY_ROWS[drop.id] ?? []).find((r) => r.player === name) ?? null,
  }))

  const recent = [...rows].reverse()
  const featuredAgent = profile.agents[0]?.agent ?? rows[0]?.g.agent ?? ''
  const first = rows[0]?.g.dateLabel
  const last = rows[rows.length - 1]?.g.dateLabel
  const switcher = [...MAIN_ROSTER_ORDER, ...ALTERNATE_ORDER]

  return (
    <div className="player-page cs-profile" style={{ ['--player' as string]: profile.shapeColor, ['--player-accent' as string]: profile.accent }}>
      <div className="player-toolbar">
        <button className="ghost" onClick={onBack}>← Back to roster</button>
        <div className="player-switcher" role="navigation" aria-label="Stacker pages">
          {switcher.map((player) => (
            <button
              key={player}
              className={'player-pill ' + (player === name ? 'active' : '')}
              onClick={() => onOpenPlayer(player)}
              aria-current={player === name ? 'page' : undefined}
            >
              <Shape name={player} size={14} />
              {player}
            </button>
          ))}
        </div>
      </div>

      <ProfileShowcase key={name} name={name} />
      <div className="cs-profile-content">
      <section className="player-hero">
        <div className="player-hero-copy">
          <div className="kicker">Alternate Stackers · Act 6 dossier</div>
          <div className="player-hero-name">
            <Shape name={name} size={28} />
            <h2>{name}</h2>
          </div>
          <div className="player-tags">
            <span className="badge guest">GUEST STACKER</span>
          </div>
          <div className="player-scorebug">
            <div>
              <span>Avg StackScore</span>
              <b>{summary.avgStackScore.toFixed(1)}</b>
            </div>
            <div>
              <span>Grade</span>
              <b><TierPill score={summary.avgStackScore} /></b>
            </div>
            <div>
              <span>Act 6 record</span>
              <b>{formatRecord(summary.w, summary.l, summary.d)}</b>
            </div>
            <div>
              <span>Win rate</span>
              <b>{formatPct(summary.winPct)}</b>
            </div>
          </div>
          <p className="muted">{summary.n} group games · {first} to {last}</p>
        </div>
        <div className="player-hero-art">
          <picture><source srcSet={meetCardWebp(name)} type="image/webp" /><img className="player-meet" src={meetCard(name)} alt={name + ' Meet the Stack card'} /></picture>
          {featuredAgent && (
            <div className="player-agent-chip">
              <img src={agentIcon(featuredAgent)} alt="" />
              <span>{featuredAgent}</span>
            </div>
          )}
        </div>
      </section>

      {(() => {
        const sig = PLAYER_GAME_SLUG[name]
        const target = sig ? `stackcade/${sig.slug}` : 'stackcade'
        return (
          <section className="profile-stackcade-bar" data-testid="profile-stackcade-link">
            <span>
              {sig ? <>Games moved to <b>Stackcade</b> — play {name}&apos;s <b>{sig.label}</b> &amp; leaderboard there.</> : <>Games moved to <b>Stackcade</b>.</>}
            </span>
            <a
              className="ghost profile-stackcade-btn"
              href={`#/${target}`}
              onClick={(e) => {
                if (onGo) { e.preventDefault(); onGo(target) }
              }}
            >
              Play in Stackcade →
            </a>
          </section>
        )
      })()}

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">Recorded Act 6 fields only</div>
            <h2>Stat dossier</h2>
          </div>
        </div>
        <div className="player-metrics">
          <div><span>Avg StackScore</span><b>{summary.avgStackScore.toFixed(1)}</b></div>
          <div><span>K/D</span><b>{formatNum(kd, 2)}</b></div>
          <div><span>Kills</span><b>{kdaN ? kills.toLocaleString() : '—'}</b></div>
          <div><span>Deaths</span><b>{kdaN ? deaths.toLocaleString() : '—'}</b></div>
          <div><span>Assists</span><b>{kdaN ? assists.toLocaleString() : '—'}</b></div>
          <div><span>Avg K / D / A</span><b>{formatNum(avg(kills))} / {formatNum(avg(deaths))} / {formatNum(avg(assists))}</b></div>
          <div><span>Team-High</span><b>{formatPct(Math.round((teamHigh / rows.length) * 1000) / 10)}</b></div>
          <div><span>900+ games</span><b>{n900}</b></div>
          <div><span>Peak StackScore</span><b>{summary.peakStackScore}</b></div>
          <div><span>Match MVPs</span><b>{mvps}</b></div>
        </div>
        {partialKda && (
          <p className="muted">K/D/A is recorded for {kdaN} of {rows.length} games. Kills, deaths, assists, K/D and averages use only those {kdaN} games.</p>
        )}
        {peakRow && (
          <p className="player-peak">
            Best match: {peakRow.g.stackscore} StackScore on {peakRow.g.agent} · {peakRow.g.map} · {peakRow.g.dateLabel.split(',')[0]}
          </p>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">{agents.length} agent{agents.length === 1 ? '' : 's'} in the Act 6 log</div>
            <h2>Agent pool</h2>
          </div>
        </div>
        <div className="player-agents">
          {agents.map((agent) => {
            const agentKd = agent.kdaGames === 0 ? null : agent.deaths === 0 ? agent.kills : Math.round((agent.kills / agent.deaths) * 100) / 100
            const role = roleFor(agent.key)
            return (
              <article className="player-agent-row" key={agent.key}>
                <AgentIcon agent={agent.key} size={36} />
                <div>
                  <b>{agent.key}</b>
                  <span className="muted">{role ? role + ' · ' : ''}{agent.n}g · {formatRecord(agent.w, agent.l, agent.d)} · {formatPct(winPct(agent))} WR</span>
                  <div className="player-meter" aria-hidden="true"><i style={{ width: Math.max(6, Math.round((agent.n / agentPeak) * 100)) + '%' }} /></div>
                </div>
                <div className="player-agent-score">
                  <b>{(agent.ss / agent.n).toFixed(1)}</b>
                  <span className="muted">SS · {formatNum(agentKd, 2)} K/D{agent.kdaGames < agent.n ? ' (' + agent.kdaGames + '/' + agent.n + 'g)' : ''}</span>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">{eligibleMaps.length > 0 ? 'Best and worst maps use a 5-game minimum' : 'Sample is under 5 games on every map'}</div>
            <h2>Map pool</h2>
          </div>
        </div>
        {bestMap && worstMap && (
          <p className="player-callouts">
            Best map: <b>{bestMap.key}</b> {formatRecord(bestMap.w, bestMap.l, bestMap.d)} · {formatPct(bestMap.win_pct)}
            {' · '}
            Worst map: <b>{worstMap.key}</b> {formatRecord(worstMap.w, worstMap.l, worstMap.d)} · {formatPct(worstMap.win_pct)}
          </p>
        )}
        <div className="player-maps">
          {maps.map((map) => (
            <article className={'map-card map-tile ' + ((map.win_pct ?? 0) >= 50 ? 'map-hot' : 'map-cold')} key={map.key}>
              <div className="map-tile-top">
                <div>
                  <div className="kicker">{map.n} game{map.n === 1 ? '' : 's'}</div>
                  <h3>{map.key}</h3>
                  <div className="record-xl">{formatRecord(map.w, map.l, map.d)}</div>
                </div>
                <div className="map-wr">
                  <b>{formatPct(map.win_pct)}</b>
                  <span>Win rate</span>
                </div>
              </div>
              <div className="map-meter" aria-hidden="true"><i style={{ width: (map.win_pct ?? 0) + '%' }} /></div>
              <p className="map-ss">avg StackScore {(map.ss / map.n).toFixed(1)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">STACK, PILE, and CLUMP from the same Act 6 log</div>
            <h2>Squad and duo chemistry</h2>
          </div>
        </div>
        <div className="grid-3">
          {squads.map((row) => (
            <article className={'squad-card card ' + row.type} key={row.type}>
              <div className="kicker">{row.type}</div>
              <div className="record-xl">{row.n ? formatRecord(row.w, row.l, row.d) : '—'}</div>
              <p className="muted">{row.n} games · {formatPct(row.n ? row.win_pct : null)} WR · SS {row.n ? row.ss.toFixed(1) : '—'}</p>
            </article>
          ))}
        </div>
        <div className="player-duos">
          {bestDuo && (
            <article className="panel player-duo">
              <div className="kicker">Best duo{duoMin >= 5 ? ' · min 5 games' : ''}</div>
              <button className="player-duo-name" onClick={() => onOpenPlayer(bestDuo.partner)}>
                <Shape name={bestDuo.partner} /> {bestDuo.partner}
              </button>
              <p>{formatRecord(bestDuo.w, bestDuo.l, bestDuo.d)} · {formatPct(bestDuo.win_pct)} WR · {bestDuo.n}g</p>
            </article>
          )}
          {toughDuo && toughDuo !== bestDuo && (
            <article className="panel player-duo">
              <div className="kicker">Toughest duo{duoMin >= 5 ? ' · min 5 games' : ''}</div>
              <button className="player-duo-name" onClick={() => onOpenPlayer(toughDuo.partner)}>
                <Shape name={toughDuo.partner} /> {toughDuo.partner}
              </button>
              <p>{formatRecord(toughDuo.w, toughDuo.l, toughDuo.d)} · {formatPct(toughDuo.win_pct)} WR · {toughDuo.n}g</p>
            </article>
          )}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">{WEEK_RANGE_LABEL}</div>
            <h2>Power Rankings trajectory</h2>
          </div>
        </div>
        <div className="player-weeks">
          {weeks.map(({ drop, row }) => (
            <article className="player-week" key={drop.id}>
              <div className="kicker">{drop.label}</div>
              <b>{row ? 'GUEST' : '—'}</b>
              <span>{row ? row.score + ' SS' : 'No guest games'}</span>
              <span className="muted">{row ? row.games + 'g' : '0 group games'}</span>
            </article>
          ))}
        </div>
        <p className="muted">Weekly guest rows show up on Power Rankings only when Alternate Stackers is checked.</p>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">{rows.length} group games · newest first</div>
            <h2>Personal match log</h2>
          </div>
        </div>
        <div className="ticker match-log">
          {recent.map(({ match, g }) => (
            <button className={'ticker-item match-card match-' + match.result} key={match.id} onClick={() => onOpenMatch(match)}>
              <span className="match-bug">
                <b className={'result-' + match.result}>{match.result}</b>
                <em>{match.score}</em>
              </span>
              <span className="match-body">
                <span className="match-mapline">
                  <b>{match.map}</b>
                  <span className="match-squad">{match.type}</span>
                </span>
                <span className="muted match-date">{match.date_label} · {g.agent} · {kdaText(g)}{isOvertime(match.flags) ? ' · OT' : ''}</span>
                <span className="muted">
                  {match.members.join(' · ')}
                  {match.guest_stackers.filter((gst) => gst !== name).length ? ' + ' + match.guest_stackers.filter((gst) => gst !== name).join(', ') : ''}
                  {match.close_game ? ' · close' : ''}
                </span>
              </span>
              <span className="match-high">
                <TierPill score={g.stackscore} />
                <b>{g.stackscore}</b>
              </span>
            </button>
          ))}
        </div>
      </section>
      </div>
    </div>
  )
}

export function isGuestPageName(name: string): name is GuestStackerName {
  return isGuestStacker(name) && !rosterByName(name)
}
