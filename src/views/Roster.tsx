import { useState } from 'react'
import { MAIN_ROSTER_ORDER, rosterByName, stack } from '../data'
import { ALTERNATE_ORDER, getGuestProfile, getGuestSummary } from '../data/alternateStackers'
import { AgentIcon, Shape } from '../components/ui'
import { meetCard, meetCardWebp, rankLabel } from '../lib/assets'
import { formatPct, formatRecord } from '../lib/stats'

export function Roster({ onOpenPlayer }: { onOpenPlayer: (name: string) => void }) {
  const [preview, setPreview] = useState<string | null>(null)

  return (
    <div>
      <div className="section-head">
        <div>
          <div className="kicker">MEET THE STACK</div>
          <h2>Roster</h2>
        </div>
      </div>
      <div className="roster-grid">
        {MAIN_ROSTER_ORDER.map((name) => {
          const row = rosterByName(name)!
          return (
            <article className="player-card" key={name}>
              <button onClick={() => onOpenPlayer(name)} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }}>
                <picture><source srcSet={meetCardWebp(name)} type="image/webp" /><img className="card-art" src={meetCard(name)} alt={`${name} Meet the Stack card`}  loading="lazy" decoding="async" /></picture>
                <div className="body">
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: 'var(--display)', fontSize: 26 }}>
                    <Shape name={name} /> {name}
                  </div>
                  <span className="badge">{rankLabel(name, row.stack_rank)}</span>
                  <div className="agent-row">
                    {row.usual_agents.slice(0, 3).map((agent) => (
                      <span key={agent.agent} title={`${agent.agent} · ${agent.games} games`}>
                        <AgentIcon agent={agent.agent} />
                      </span>
                    ))}
                  </div>
                  <div className="mini-stats">
                    <div><span className="muted">Avg SS</span><b>{row.act6.avg_stackscore.toFixed(1)}</b></div>
                    <div><span className="muted">Win %</span><b>{row.act6.win_pct.toFixed(1)}%</b></div>
                  </div>
                </div>
              </button>
              <div className="body" style={{ paddingTop: 0 }}>
                <button className="solid player-page-cta" onClick={() => onOpenPlayer(name)}>View full page →</button>
                <button className="ghost" onClick={() => setPreview(preview === name ? null : name)}>
                  {preview === name ? 'Hide note' : 'Meet the Stack card'}
                </button>
                {preview === name && (
                  <p className="muted">Card art is the 12.22.26 Meet the Stack snapshot. Live numbers on this site use the {stack.team.overall.n}-game Act 6 log through {stack.team.data_through}.</p>
                )}
              </div>
            </article>
          )
        })}
      </div>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">Guest Stackers &amp; Hall of Fame</div>
            <h2>Alternate Stackers</h2>
          </div>
        </div>
        <div className="roster-grid">
          {ALTERNATE_ORDER.map((name) => {
            if (name === 'Kirsten') {
              const row = rosterByName('Kirsten')!
              return (
                <article className="player-card" key={name}>
                  <button onClick={() => onOpenPlayer(name)} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }}>
                    <picture><source srcSet={meetCardWebp(name)} type="image/webp" /><img className="card-art" src={meetCard(name)} alt={`${name} Meet the Stack card`}  loading="lazy" decoding="async" /></picture>
                    <div className="body">
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: 'var(--display)', fontSize: 26 }}>
                        <Shape name={name} /> {name}
                      </div>
                      <span className="badge retired">Hall of Fame</span>
                      <div className="agent-row">
                        {row.usual_agents.slice(0, 3).map((agent) => (
                          <span key={agent.agent} title={`${agent.agent} · ${agent.games} games`}>
                            <AgentIcon agent={agent.agent} />
                          </span>
                        ))}
                      </div>
                      <div className="mini-stats">
                        <div><span className="muted">Avg SS</span><b>{row.act6.avg_stackscore.toFixed(1)}</b></div>
                        <div><span className="muted">Win %</span><b>{row.act6.win_pct.toFixed(1)}%</b></div>
                        <div><span className="muted">Record</span><b>{formatRecord(row.act6.w, row.act6.l, row.act6.d)}</b></div>
                        <div><span className="muted">Games</span><b>{row.act6.games}</b></div>
                      </div>
                    </div>
                  </button>
                  <div className="body" style={{ paddingTop: 0 }}>
                    <button className="solid player-page-cta" onClick={() => onOpenPlayer(name)}>View full page →</button>
                    <button className="ghost" onClick={() => setPreview(preview === name ? null : name)}>
                      {preview === name ? 'Hide note' : 'Meet the Stack card'}
                    </button>
                    {preview === name && (
                      <p className="muted">Card art is the 12.22.26 Meet the Stack snapshot. Live numbers on this site use the {stack.team.overall.n}-game Act 6 log through {stack.team.data_through}.</p>
                    )}
                  </div>
                </article>
              )
            }

            const profile = getGuestProfile(name)!
            const summary = getGuestSummary(profile.name)
            return (
              <article className="player-card" key={name}>
                <button onClick={() => onOpenPlayer(name)} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }}>
                <picture><source srcSet={meetCardWebp(name)} type="image/webp" /><img className="card-art" src={meetCard(name)} alt={`${name} Meet the Stack card`}  loading="lazy" decoding="async" /></picture>
                <div className="body">
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: 'var(--display)', fontSize: 26 }}>
                    <Shape name={name} /> {name}
                  </div>
                  <span className="badge guest">{profile.badgeLabel}</span>
                  <div className="agent-row">
                    {profile.agents.slice(0, 3).map((agent) => (
                      <span key={agent.agent} title={`${agent.agent} · ${agent.games} games`}>
                        <AgentIcon agent={agent.agent} />
                      </span>
                    ))}
                  </div>
                  <div className="mini-stats">
                    <div><span className="muted">Avg SS</span><b>{summary.avgStackScore.toFixed(1)}</b></div>
                    <div><span className="muted">Win %</span><b>{formatPct(summary.winPct)}</b></div>
                    <div><span className="muted">Record</span><b>{formatRecord(summary.w, summary.l, summary.d)}</b></div>
                    <div><span className="muted">Games</span><b>{summary.n}</b></div>
                  </div>
                </div>
                </button>
                <div className="body" style={{ paddingTop: 0 }}>
                  <button className="solid player-page-cta" onClick={() => onOpenPlayer(name)}>View full page →</button>
                  <button className="ghost" onClick={() => setPreview(preview === name ? null : name)}>
                    {preview === name ? 'Hide note' : 'Meet the Stack card'}
                  </button>
                  {preview === name && (
                    <p className="muted">Card art is the 12.22.26 Meet the Stack snapshot. Live numbers reflect {summary.n} recorded Act 6 group games ({summary.stackGames} full STACK).</p>
                  )}
                </div>
              </article>
            )
          })}
        </div>

        <article className="cta alt-cta">
          <div>
            <div className="kicker">Queue up</div>
            <h3>Want to guest stack?</h3>
            <p className="muted">Counts as a fifth for a full STACK.</p>
          </div>
          <a className="solid" href={`mailto:${stack.branding.socials.guest_email}`} style={{ textDecoration: 'none', textAlign: 'center' }}>
            Email · {stack.branding.socials.guest_email}
          </a>
        </article>
      </section>
    </div>
  )
}
