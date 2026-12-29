import { ProfileShowcase } from '../components/ProfileShowcase'
import { MAIN_ROSTER_ORDER, rosterByName, stack } from '../data'
import { ALTERNATE_ORDER } from '../data/alternateStackers'
import { AgentIcon, Shape, TierPill } from '../components/ui'
import { RyanRoulette } from '../components/RyanRoulette'
import { FlappyPhoenix } from './FlappyPhoenix'
import { NeonRocket } from './NeonRocket'
import { FindLuigi } from '../components/FindLuigi'
import { NormUmp } from '../components/NormUmp'
import { KirstenPool } from '../components/KirstenPool'
import { KermieBlackjack } from '../components/KermieBlackjack'
import { ChinConnect4 } from '../components/ChinConnect4'
import { agentIcon, isOvertime, meetCard, meetCardWebp, rankLabel } from '../lib/assets'
import { duoExtremes, mapExtremes, overallRank, weeklyHistory } from '../lib/players'
import { WEEKLY_DROPS } from '../data/weeklyRankings'

const WEEK_NUMBERS = WEEKLY_DROPS.map((drop) => drop.week)
const WEEK_RANGE_LABEL = WEEK_NUMBERS.length
  ? (Math.min(...WEEK_NUMBERS) === Math.max(...WEEK_NUMBERS) ? `Week ${Math.min(...WEEK_NUMBERS)}` : `Weeks ${Math.min(...WEEK_NUMBERS)}–${Math.max(...WEEK_NUMBERS)}`)
  : 'Weeks'
import { formatNum, formatPct, formatRecord, playerMatchLog } from '../lib/stats'
import type { Match, SquadType } from '../types'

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

export function PlayerPage({
  name,
  onBack,
  onOpenPlayer,
  onOpenMatch,
}: {
  name: string
  onBack: () => void
  onOpenPlayer: (name: string) => void
  onOpenMatch: (match: Match) => void
}) {
  const member = rosterByName(name)
  if (!member) {
    return (
      <div className="player-missing">
        <h2>Stacker not found</h2>
        <button className="ghost" onClick={onBack}>← Back to roster</button>
      </div>
    )
  }

  const retired = member.name === 'Kirsten'
  const rank = overallRank(member.name)
  const maps = [...member.maps].sort((a, b) => b.win_pct - a.win_pct || b.n - a.n)
  const extremes = mapExtremes(member.maps)
  const duos = duoExtremes(member.name)
  const agents = [...member.agents].sort((a, b) => b.n - a.n || b.avg_stackscore - a.avg_stackscore)
  const agentPeak = Math.max(...agents.map((agent) => agent.n), 1)
  const history = weeklyHistory(member.name)
  const recent = playerMatchLog(member.name, stack.matches).slice(0, 8)
  const peak = member.act6.peak_games[0]

  return (
    <div className="player-page cs-profile" style={{ ['--player' as string]: member.shape_color, ['--player-accent' as string]: member.accent }}>
      <div className="player-toolbar">
        <button className="ghost" onClick={onBack}>← Back to roster</button>
        <div className="player-switcher" role="navigation" aria-label="Stacker pages">
          {[...MAIN_ROSTER_ORDER, ...ALTERNATE_ORDER].map((player) => (
            <button
              key={player}
              className={`player-pill ${player === member.name ? 'active' : ''}`}
              onClick={() => onOpenPlayer(player)}
              aria-current={player === member.name ? 'page' : undefined}
            >
              <Shape name={player} size={14} />
              {player}
            </button>
          ))}
        </div>
      </div>

      <ProfileShowcase key={member.name} name={member.name} />
      <div className="cs-profile-content">
      <section className="player-hero">
        <div className="player-hero-copy">
          <div className="kicker">{retired ? 'Hall of Fame' : 'Active roster'} · Act 6 dossier</div>
          <div className="player-hero-name">
            <Shape name={member.name} size={28} />
            <h2>{member.name}</h2>
          </div>
          <div className="player-tags">
            <span className={`badge ${retired ? 'retired' : ''}`}>{retired ? 'HALL OF FAME' : rankLabel(member.name, member.stack_rank)}</span>
            {!retired && <span className="badge">ACTIVE ROSTER</span>}
            {rank && <span className="badge">Overall #{rank}</span>}
          </div>
          <div className="player-scorebug">
            <div>
              <span>Avg StackScore</span>
              <b>{member.act6.avg_stackscore.toFixed(1)}</b>
            </div>
            <div>
              <span>Grade</span>
              <b><TierPill score={member.act6.avg_stackscore} /></b>
            </div>
            <div>
              <span>Act 6 record</span>
              <b>{formatRecord(member.act6.w, member.act6.l, member.act6.d)}</b>
            </div>
            <div>
              <span>Win rate</span>
              <b>{formatPct(member.act6.win_pct)}</b>
            </div>
          </div>
          <p className="muted">{member.act6.games} group games · {member.act6.first_game} to {member.act6.last_game}</p>
        </div>
        <div className="player-hero-art">
          <picture><source srcSet={meetCardWebp(member.name)} type="image/webp" /><img className="player-meet" src={meetCard(member.name)} alt={`${member.name} Meet the Stack card`} /></picture>
          <div className="player-agent-chip">
            <img src={agentIcon(member.card_art_agent)} alt="" />
            <span>{member.card_art_agent}</span>
          </div>
        </div>
      </section>

      {member.name === 'Chin' && (
        <section className="section profile-arcade" data-testid="profile-connect4">
          <ChinConnect4 />
        </section>
      )}
      {member.name === 'Ryan' && <RyanRoulette />}
      {member.name === 'Kermie' && (
        <section className="section profile-arcade" data-testid="profile-blackjack">
          <KermieBlackjack />
        </section>
      )}
      {member.name === 'Coach Sully' && (
        <section className="section profile-arcade" data-testid="profile-flappy">
          <FlappyPhoenix embedded />
        </section>
      )}
      {member.name === 'Ian' && (
        <section className="section profile-arcade" data-testid="profile-neon">
          <NeonRocket embedded />
        </section>
      )}
      {member.name === 'Mattio' && (
        <section className="section profile-arcade" data-testid="profile-wanted">
          <FindLuigi />
        </section>
      )}
      {member.name === 'Kirsten' && (
        <section className="section profile-arcade" data-testid="profile-pool">
          <KirstenPool />
        </section>
      )}
      {member.name === 'Norm' && (
        <section className="section profile-arcade" data-testid="profile-ump">
          <NormUmp />
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">Recorded Act 6 fields only</div>
            <h2>Stat dossier</h2>
          </div>
        </div>
        <div className="player-metrics">
          <div><span>Avg StackScore</span><b>{member.act6.avg_stackscore.toFixed(1)}</b></div>
          <div><span>K/D</span><b>{formatNum(member.act6.kd, 2)}</b></div>
          <div><span>Kills</span><b>{member.act6.kills.toLocaleString()}</b></div>
          <div><span>Deaths</span><b>{member.act6.deaths.toLocaleString()}</b></div>
          <div><span>Assists</span><b>{member.act6.assists.toLocaleString()}</b></div>
          <div><span>Avg K / D / A</span><b>{formatNum(member.act6.avg_kills)} / {formatNum(member.act6.avg_deaths)} / {formatNum(member.act6.avg_assists)}</b></div>
          <div><span>Team-High</span><b>{formatPct(member.act6.team_high_stackscore_rate)}</b></div>
          <div><span>900+ games</span><b>{member.act6.stackscore_900_plus}</b></div>
          <div><span>Peak StackScore</span><b>{member.act6.peak_stackscore}</b></div>
          <div><span>Match MVPs</span><b>{member.act6.recorded_match_mvps}</b></div>
        </div>
        {peak && (
          <p className="player-peak">
            Best match: {peak.stackscore} StackScore on {peak.agent} · {peak.map} · {peak.date}
          </p>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">{agents.length} agents in the Act 6 log</div>
            <h2>Agent pool</h2>
          </div>
        </div>
        <div className="player-agents">
          {agents.map((agent) => (
            <article className="player-agent-row" key={agent.agent}>
              <AgentIcon agent={agent.agent} size={36} />
              <div>
                <b>{agent.agent}</b>
                <span className="muted">{agent.role} · {agent.n}g · {formatRecord(agent.w, agent.l, agent.d)} · {formatPct(agent.win_pct)} WR</span>
                <div className="player-meter" aria-hidden="true"><i style={{ width: `${Math.max(6, Math.round((agent.n / agentPeak) * 100))}%` }} /></div>
              </div>
              <div className="player-agent-score">
                <b>{agent.avg_stackscore.toFixed(1)}</b>
                <span className="muted">SS · {formatNum(agent.kd, 2)} K/D</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">{extremes.minGames >= 5 ? 'Best and worst maps use a 5-game minimum' : 'Sample is under 5 games on every map'}</div>
            <h2>Map pool</h2>
          </div>
        </div>
        {extremes.best && extremes.worst && (
          <p className="player-callouts">
            Best map: <b>{extremes.best.map}</b> {formatRecord(extremes.best.w, extremes.best.l, extremes.best.d)} · {formatPct(extremes.best.win_pct)}
            {' · '}
            Worst map: <b>{extremes.worst.map}</b> {formatRecord(extremes.worst.w, extremes.worst.l, extremes.worst.d)} · {formatPct(extremes.worst.win_pct)}
          </p>
        )}
        <div className="player-maps">
          {maps.map((map) => (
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
              <p className="map-ss">avg StackScore {map.avg_stackscore.toFixed(1)}</p>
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
          {(['STACK', 'PILE', 'CLUMP'] as SquadType[]).map((type) => {
            const row = member.act6.by_type[type]
            return (
              <article className={`squad-card card ${type}`} key={type}>
                <div className="kicker">{type}</div>
                <div className="record-xl">{row.n ? formatRecord(row.w, row.l, row.d) : '—'}</div>
                <p className="muted">{row.n} games · {formatPct(row.n ? row.win_pct : null)} WR · SS {row.n ? row.avg_stackscore.toFixed(1) : '—'}</p>
              </article>
            )
          })}
        </div>
        <div className="player-duos">
          {duos.best && (
            <article className="panel player-duo">
              <div className="kicker">Best duo{duos.minGames >= 5 ? ' · min 5 games' : ''}</div>
              <button className="player-duo-name" onClick={() => onOpenPlayer(duos.best!.partner)}>
                <Shape name={duos.best.partner} /> {duos.best.partner}
              </button>
              <p>{formatRecord(duos.best.pair.w, duos.best.pair.l, duos.best.pair.d)} · {formatPct(duos.best.pair.win_pct)} WR · {duos.best.pair.n}g</p>
            </article>
          )}
          {duos.toughest && (
            <article className="panel player-duo">
              <div className="kicker">Toughest duo{duos.minGames >= 5 ? ' · min 5 games' : ''}</div>
              <button className="player-duo-name" onClick={() => onOpenPlayer(duos.toughest!.partner)}>
                <Shape name={duos.toughest.partner} /> {duos.toughest.partner}
              </button>
              <p>{formatRecord(duos.toughest.pair.w, duos.toughest.pair.l, duos.toughest.pair.d)} · {formatPct(duos.toughest.pair.win_pct)} WR · {duos.toughest.pair.n}g</p>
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
        {retired ? (
          <p className="player-royalty">Royalty · Retired. Weekly Power Rankings include Kirsten when the Alternate Stackers checkbox on the Power Rankings tab is checked. Kirsten’s 15 Act 6 games stay on this dossier and on the Roster tab.</p>
        ) : (
          <div className="player-weeks">
            {history.map((week) => (
              <article className="player-week" key={week.week}>
                <div className="kicker">{week.label}</div>
                <b>{week.rank ? `#${week.rank}` : '—'}</b>
                <span>{week.score != null ? `${week.score} SS` : 'Inactive'}</span>
                <span className="muted">{week.games ? `${week.games}g` : week.note ?? '0 group games'}{week.moveLabel ? ` · ${week.moveLabel}` : ''}</span>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">{member.act6.games} group games · newest first</div>
            <h2>Personal match log</h2>
          </div>
        </div>
        <div className="ticker match-log">
          {recent.map(({ match, row }) => (
            <button className={`ticker-item match-card match-${match.result}`} key={match.id} onClick={() => onOpenMatch(match)}>
              <span className="match-bug">
                <b className={`result-${match.result}`}>{match.result}</b>
                <em>{match.score}</em>
              </span>
              <span className="match-body">
                <span className="match-mapline">
                  <b>{match.map}</b>
                  <span className="match-squad">{match.type}</span>
                </span>
                <span className="muted match-date">{match.date_label} · {row.agent} · {row.kills}/{row.deaths}/{row.assists}</span>
                <MatchPlayers match={match} />
              </span>
              <span className="match-high">
                <TierPill score={row.stackscore} />
                <b>{row.stackscore}</b>
              </span>
            </button>
          ))}
        </div>
      </section>
      </div>
    </div>
  )
}
