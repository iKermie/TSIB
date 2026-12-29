import type { Match, Tier } from '../types'
import { agentIcon, isOvertime } from '../lib/assets'
import { resultLabel, tierFor } from '../lib/stats'
import { rosterByName } from '../data'
import { getGuestProfile } from '../data/alternateStackers'

export function Shape({ name, size = 18 }: { name: string; size?: number }) {
  const member = rosterByName(name)
  const guest = member ? null : getGuestProfile(name)
  const color = member?.shape_color ?? guest?.shapeColor ?? '#f4eee6'
  const shape = member?.shape ?? guest?.shape ?? 'circle'
  const common = { width: size, height: size, viewBox: '0 0 20 20', 'aria-hidden': true as const }
  if (shape === 'star') {
    return (
      <svg {...common}>
        <polygon fill={color} points="10,1.5 12.4,7.2 18.5,7.4 13.8,11.2 15.4,17.2 10,13.8 4.6,17.2 6.2,11.2 1.5,7.4 7.6,7.2" />
      </svg>
    )
  }
  if (shape === 'square') {
    return <svg {...common}><rect x="3" y="3" width="14" height="14" fill={color} /></svg>
  }
  if (shape === 'diamond') {
    return <svg {...common}><polygon fill={color} points="10,1.5 18.5,10 10,18.5 1.5,10" /></svg>
  }
  if (shape === 'triangle') {
    return <svg {...common}><polygon fill={color} points="10,2 18.5,17.5 1.5,17.5" /></svg>
  }
  if (shape === 'bolt') {
    return <svg {...common}><polygon fill={color} points="11,1 4,11 9,11 8,19 16,8 11,8" /></svg>
  }
  if (shape === 'wave') {
    return (
      <svg {...common}>
        <path d="M2 11c2-4 4-4 6 0s4 4 6 0 4-4 4 0" fill="none" stroke={color} strokeWidth="2.4" />
      </svg>
    )
  }
  if (shape === 'flame') {
    return <svg {...common}><path fill={color} d="M10 1.5c2 3 5 4.2 5 8.2A5 5 0 0 1 5 9.8C5 6.8 7.2 5 10 1.5Z" /></svg>
  }
  return <svg {...common}><circle cx="10" cy="10" r="7" fill={color} /></svg>
}

export function TierPill({ score }: { score: number }) {
  const tier: Tier = tierFor(score)
  return <span className={`tier tier-${tier}`}>{tier}</span>
}

export function AgentIcon({ agent, size = 28 }: { agent: string; size?: number }) {
  return <img className="agent-icon" src={agentIcon(agent)} alt={agent} width={size} height={size} style={{ width: size, height: size }} />
}

export function PlayerName({ name }: { name: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <Shape name={name} />
      {name}
    </span>
  )
}

export function MatchModal({ match, onClose }: { match: Match; onClose: () => void }) {
  const mvp = match.match_mvp
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Match scoreboard">
        <div className="modal-head">
          <div>
            <div className="kicker">{match.type} · {match.date_label}</div>
            <h2>{match.map} · {match.score}</h2>
            <p className="muted">
              {match.first_half ? <>First half {match.first_half}</> : <>First half n/a</>}{match.duration ? <> · {match.duration}</> : null}
              {match.close_game ? ' · Close game' : ''}
              {isOvertime(match.flags) ? ' · Overtime' : ''}
              {match.guest_stackers.length > 0 ? ` · Guest fifth: ${match.guest_stackers.join(', ')}` : ''}
            </p>
          </div>
          <button className="ghost" onClick={onClose}>Close</button>
        </div>
        <p className={`result-${match.result}`} style={{ fontFamily: 'var(--display)', fontSize: 28, marginBottom: 10 }}>
          {resultLabel(match.result)}
        </p>
        <div className="scoreboard">
          {match.players.map((row) => (
            <div className="score-player" key={row.player}>
              <span className="score-who">
                <AgentIcon agent={row.agent} size={32} />
                <PlayerName name={row.player} />
                {mvp === row.player ? (
                  <span className="mvp-tag">MATCH MVP</span>
                ) : match.top_stackscore_players.includes(row.player) ? (
                  <span className="mvp-tag">STACK HIGH</span>
                ) : null}
              </span>
              <span className="score-agent muted">{row.agent}</span>
              <span className="score-kda">{row.kills}/{row.deaths}/{row.assists}</span>
              <span className="score-ss big-num">{row.stackscore}</span>
              <span className="score-grade"><TierPill score={row.stackscore} /></span>
            </div>
          ))}
        </div>
        {match.other_teammates.length > 0 && (
          <p className="muted" style={{ marginTop: 12 }}>
            Fill: {match.other_teammates.map((mate) => mate.guest_stacker ? `${mate.guest_stacker} (${mate.agent})` : mate.agent).join(' · ')}
          </p>
        )}
        {match.mvp_note && <p className="muted" style={{ marginTop: 8 }}>{match.mvp_note}</p>}
      </div>
    </div>
  )
}

export function Explainer({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="StackScore explainer">
        <div className="modal-head">
          <div>
            <div className="kicker">Glitch's board</div>
            <h2>StackScore Explainer</h2>
          </div>
          <button className="ghost" onClick={onClose}>Close</button>
        </div>
        <p>
          StackScore is a personal performance rating out of 1,000. It blends Win %, KAST, ACS, and damage delta against similar-skill players.
          Older boards called the same idea TRS. ACS, HS%, and ADR are not stored per group game, so this hub leads with StackScore, Win %, Team-High %, and 900+ Rate.
        </p>
        <div className="grid-2" style={{ marginTop: 14 }}>
          <div className="panel" style={{ padding: 12 }}>
            <h3>Tiers</h3>
            <p><TierPill score={900} /> S · 850+</p>
            <p><TierPill score={740} /> A · 700–849</p>
            <p><TierPill score={600} /> B · 500–699</p>
            <p><TierPill score={400} /> C · 350–499</p>
            <p><TierPill score={200} /> D · under 350</p>
          </div>
          <div className="panel" style={{ padding: 12 }}>
            <h3>How to read the board</h3>
            <p>Team-High % is the share of a stacker's games where they posted the top StackScore on THE STACK's side, ties included.</p>
            <p>900+ Rate is how often a game lands in rare air.</p>
            <p>Win % uses wins divided by wins plus losses. Draws stay on the record line and stay out of the percentage.</p>
            <p>Close games finish within 2 rounds.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
