import { useMemo, useState, type CSSProperties } from 'react'
import { ACTIVE_ROSTER, rosterByName, stack } from '../data'
import { GUEST_STACKER_NAMES, getGuestProfile, getGuestSummary } from '../data/alternateStackers'
import { TwitchLiveSection } from '../components/TwitchLiveSection'
import { LiveSessionCard } from '../components/LiveSessionCard'
import { AnnouncementsPanel } from '../components/AnnouncementsPanel'
import { RecapCarousel } from '../components/WeekendRecap'
import { NIGHTLY_RECAPS } from '../data/nightlyRecaps'
import { WEEKEND_RECAPS } from '../data/weekendRecaps'
import { Shape, TierPill } from '../components/ui'
import { agentIcon, rankLabel } from '../lib/assets'
import { formatPct, formatRecord } from '../lib/stats'
import type { Match } from '../types'

const LATEST_WEEK_START = '2026-12-12'

function averageBeforeLatestWeek(name: string) {
  let sum = 0
  let games = 0
  const guest = getGuestProfile(name)
  for (const match of stack.matches) {
    if (match.date >= LATEST_WEEK_START) continue
    if (guest) {
      const g = guest.games.find((entry) => entry.matchId === match.id)
      if (!g) continue
      sum += g.stackscore
      games += 1
      continue
    }
    const row = match.players.find((player) => player.player === name)
    if (!row) continue
    sum += row.stackscore
    games += 1
  }
  return games ? { avg: sum / games, games } : null
}

function asOfEyebrow() {
  const latest = stack.matches.reduce((best, match) => (match.datetime_local > best.datetime_local ? match : best))
  const parts = latest.date_label.match(/^([A-Za-z]+)\s+(\d+)/)
  return parts ? `As of ${parts[1]} ${parts[2]}` : 'As of'
}

function overallMove(name: string, currentRank: number, previousRanks: Map<string, number>) {
  const previous = previousRanks.get(name)
  if (previous == null) return { kind: 'back', label: 'BACK' }
  const delta = previous - currentRank
  if (delta > 0) return { kind: 'up', label: `▲ +${delta}` }
  if (delta < 0) return { kind: 'down', label: `▼ ${delta}` }
  return { kind: 'flat', label: '—' }
}

const X_POST = 'https://x.com/TheStackisBack/status/2137250955041128518'
const X_PROFILE = 'https://x.com/TheStackisBack'
const IG_PROFILE = 'https://www.instagram.com/thestack.isback'
const IG_IMAGE = '/recaps/ig/saturday-1219-recap.png'

// Newest first in both lists.
const LATEST_WEEKEND = WEEKEND_RECAPS[0]

function recapDayKey(id: string) {
  const m = id.match(/(\d{4})$/)
  return m ? Number(m[1]) : 0
}
// The newest recap overall (nightly or weekend) that has a caption.
const LATEST_CAPTIONED_RECAP = (() => {
  const weekend = WEEKEND_RECAPS.find((w) => w.caption)
  const nightly = NIGHTLY_RECAPS.find((n) => n.caption)
  const fromWeekend = (w: NonNullable<typeof weekend>) => ({ kind: 'Weekend', short: w.short, label: w.label, caption: w.caption!, image: w.slides?.[0]?.file ?? IG_IMAGE })
  const fromNightly = (n: NonNullable<typeof nightly>) => ({ kind: 'Nightly', short: n.short, label: n.label, caption: n.caption, image: n.slides?.[0]?.file ?? IG_IMAGE })
  if (weekend && nightly) return recapDayKey(weekend.id) >= recapDayKey(nightly.id) ? fromWeekend(weekend) : fromNightly(nightly)
  if (weekend) return fromWeekend(weekend)
  if (nightly) return fromNightly(nightly)
  return null
})()

function cleanCaption(caption: string) {
  return caption.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '').replace(/[ \t]+\n/g, '\n').trim()
}

const GAME_LOCATIONS = [
  { emoji: '♠', game: 'StackJack', host: 'Kermie', slug: 'kermie', lb: 'Net & Biggest Payout leaderboards' },
  { emoji: '🔴', game: 'Stack 4', host: 'Chin', slug: 'chin', lb: 'W-L-D leaderboard' },
  { emoji: '🎰', game: 'Stack Cash Roulette', host: 'Ryan', slug: 'ryan', lb: 'Biggest Payout leaderboard' },
  { emoji: '🐦', game: 'Flappy Phoenix', host: 'Coach Sully', slug: 'coach-sully', lb: 'Full leaderboard' },
  { emoji: '🚀', game: 'Neon Rocket', host: 'Ian', slug: 'ian', lb: 'Biggest Payout leaderboard' },
  { emoji: '🎣', game: 'Stack Fishing', host: 'Doof', slug: 'doof', lb: 'Biggest Catch leaderboard' },
  { emoji: '🔍', game: 'Find Omen', host: 'Mattio', slug: 'mattio', lb: 'Highest Level leaderboard' },
  { emoji: '🃏', game: 'Stack Solitaire', host: 'Izzi', slug: 'izzi', lb: 'Valorant Klondike' },
  { emoji: '⚾', game: "C'mon Clump!", host: 'Norm', slug: 'norm', lb: 'High Score leaderboard' },
  { emoji: '🎱', game: '8 Ball Stack', host: 'Kirsten', slug: 'kirsten', lb: '8 Ball Stack leaderboard' },
]

function GamesMovedAnnouncement({ onOpenPlayer }: { onOpenPlayer: (name: string) => void }) {
  return (
    <section className="announcements panel games-moved" aria-labelledby="games-moved-title" data-testid="games-moved">
      <div className="ann-head">
        <span className="ann-live" aria-hidden="true" />
        <h2 id="games-moved-title">Arcade Update</h2>
      </div>
      <article className="ann-card">
        <div className="ann-body">
          <span className="ann-badge">New · Games Moved</span>
          <h3 className="ann-headline">THE GAMES NOW LIVE ON PLAYER PROFILES</h3>
          <p className="ann-text">Every arcade game now has a home on a Stacker's profile. Tap a card to jump straight there.</p>
        </div>
      </article>
      <div className="gm-grid">
        {GAME_LOCATIONS.map((g) => (
          <a
            key={g.slug}
            className={g.slug === 'kermie' || g.slug === 'chin' ? 'gm-card gm-card-featured' : 'gm-card'}
            href={`/player/${g.slug}`}
            data-testid={`games-moved-${g.slug}`}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
              event.preventDefault()
              onOpenPlayer(g.host)
            }}
          >
            <span className="gm-emoji" aria-hidden="true">{g.emoji}</span>
            <span className="gm-copy">
              <b>{g.game}</b>
              <small>{g.lb}</small>
              <span className="gm-where">Now on <strong>{g.host}'s profile</strong> →</span>
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}

export function Home({
  onOpenMatch,
  onGo,
  onOpenPlayer,
}: {
  onOpenMatch: (match: Match) => void
  onGo: (view: string) => void
  onOpenPlayer: (name: string) => void
}) {
  const team = stack.team
  const kills = stack.roster.reduce((sum, member) => sum + member.act6.kills, 0)
  const deaths = stack.roster.reduce((sum, member) => sum + member.act6.deaths, 0)
  const mattio = stack.roster.find((member) => member.name === 'Mattio')!
  const sully = stack.roster.find((member) => member.name === 'Coach Sully')!
  const [includeAlternates, setIncludeAlternates] = useState(false)
  const overallRows = useMemo(() => {
    const rows = stack.roster
      .filter((member) => includeAlternates || member.name !== 'Kirsten')
      .map((member) => ({
        name: member.name,
        avg: member.act6.avg_stackscore,
        games: member.act6.games,
        w: member.act6.w,
        l: member.act6.l,
        d: member.act6.d,
        winPct: member.act6.win_pct,
        badge: rankLabel(member.name, member.stack_rank),
        retired: member.name === 'Kirsten',
        guest: false,
      }))
    if (includeAlternates) {
      for (const name of GUEST_STACKER_NAMES) {
        const g = getGuestSummary(name)
        rows.push({ name, avg: g.avgStackScore, games: g.n, w: g.w, l: g.l, d: g.d, winPct: g.winPct, badge: 'Guest Stacker', retired: false, guest: true })
      }
    }
    return rows.sort((a, b) => b.avg - a.avg || b.games - a.games)
  }, [includeAlternates])
  const previewRows = overallRows
  const previousRanks = new Map(
    overallRows
      .map((member) => ({ name: member.name, prior: averageBeforeLatestWeek(member.name) }))
      .filter((row) => row.prior)
      .sort((a, b) => b.prior!.avg - a.prior!.avg || b.prior!.games - a.prior!.games)
      .map((row, index) => [row.name, index + 1] as const),
  )
  const pulseRows = useMemo(() => {
    const order = includeAlternates
      ? [...stack.roster.map((m) => m.name), ...GUEST_STACKER_NAMES]
      : stack.roster.map((m) => m.name).filter((name) => name !== 'Kirsten')
    return order.map((name) => overallRows.find((row) => row.name === name)!).filter(Boolean)
  }, [includeAlternates, overallRows])
  const last5 = stack.matches.slice(0, 5)
  const activeLead = overallRows[0]
  const bestMap = [...stack.maps].sort((a, b) => b.win_pct - a.win_pct)[0]
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const [igFailed, setIgFailed] = useState(false)

  const directory = [
    { id: 'stats', label: 'Stats', teaser: `${activeLead.name} leads Avg StackScore at ${activeLead.avg.toFixed(1)}` },
    { id: 'roster', label: 'Roster', teaser: '7 active stackers · Player cards & trends' },
    { id: 'rankings', label: 'Power Rankings', teaser: `Act 6 overall · ${previewRows[0].name} ${previewRows[0].avg.toFixed(1)}` },
    { id: 'matches', label: 'Matches', teaser: `${team.overall.n} group games · ${formatRecord(team.overall.w, team.overall.l, team.overall.d)}` },
    { id: 'weekend-recaps', label: 'Recaps', teaser: 'All 10 Act 6 weekends · slide decks' },
    { id: 'maps', label: 'Maps & Duos', teaser: `${bestMap.map} leads maps at ${formatPct(bestMap.win_pct)} WR` },
    { id: 'market', label: 'StackMarket', teaser: '2,000 starting · +1,000/day StackCash' },
    { id: 'player/coach-sully', label: 'Flappy Phoenix', teaser: "On Coach Sully's profile · fly the gap" },
    { id: 'player/ian', label: 'Neon Rocket', teaser: "On Ian's profile · cash out before Neon overloads" },
  ]

  return (
    <div>
      <LiveSessionCard onOpenPlayer={onOpenPlayer} />
      <TwitchLiveSection />
      <AnnouncementsPanel onGo={onGo} />
      <GamesMovedAnnouncement onOpenPlayer={onOpenPlayer} />
      <section className="stack-hero">
        <div className="stack-hero-top">
        <div className="stack-hero-brand">
          <img src="/icons/siren_1f6a8.png" alt="" />
          <div>
            <div className="kicker">TheStackIsBack.com · Act 6</div>
            <h1>THE STACK</h1>
            <p className="hero-slogan">THE STACK IS BACK</p>
          </div>
        </div>
          <div className="kills-tracker" aria-label="Coach Sully vs Mattio Act kills tracker">
            <div className="kt-title"><span className="kt-live" aria-hidden="true" />Coach Sully vs Mattio · Act Kills Tracker</div>
            <div className="kt-sides">
              <button type="button" className="kt-side kt-sully" onClick={() => onOpenPlayer('Coach Sully')} aria-label={`View Coach Sully's profile`}>
                <Shape name="Coach Sully" size={22} />
                <span className="kt-name">Coach Sully</span>
                <b>{sully.act6.kills.toLocaleString()}</b>
                <small>kills · {sully.act6.games}g</small>
              </button>
              <span className="kt-vs">VS</span>
              <button type="button" className="kt-side kt-mattio" onClick={() => onOpenPlayer('Mattio')} aria-label={`View Mattio's profile`}>
                <Shape name="Mattio" size={22} />
                <span className="kt-name">Mattio</span>
                <b>{mattio.act6.kills.toLocaleString()}</b>
                <small>kills · {mattio.act6.games}g</small>
              </button>
            </div>
            <div className="kt-bar" aria-hidden="true">
              <span className="kt-bar-sully" style={{ width: `${(sully.act6.kills / (mattio.act6.kills + sully.act6.kills)) * 100}%` }} />
              <span className="kt-bar-mattio" style={{ width: `${(mattio.act6.kills / (mattio.act6.kills + sully.act6.kills)) * 100}%` }} />
            </div>
            <div className="kt-lead">
              {mattio.act6.kills === sully.act6.kills
                ? 'TIED'
                : `${mattio.act6.kills > sully.act6.kills ? 'MATTIO' : 'COACH SULLY'} LEADS BY ${Math.abs(mattio.act6.kills - sully.act6.kills)}`}
            </div>
          </div>
        </div>
        <div className="hero-metrics">
          <div><span>Group games</span><b>{team.overall.n}</b></div>
          <div><span>Record</span><b>{formatRecord(team.overall.w, team.overall.l, team.overall.d)}</b></div>
          <div><span>Kill diff</span><b>+{kills - deaths}</b></div>
          <div><span>STACK WR</span><b>{formatPct(team.by_type.STACK.win_pct)}</b></div>
        </div>
        <div className="hero-showcase">
        <article className="social-card panel hero-wing hero-wing-x">
          <div className="social-card-head">
            <div>
              <div className="kicker">Latest on X</div>
              <h2>@TheStackisBack</h2>
            </div>
            <a className="social-logo" href={X_PROFILE} target="_blank" rel="noopener noreferrer" aria-label="Open @TheStackisBack on X">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
          </div>
          <p className="muted">Dec 27, 2026 · 1:15 PM ET</p>
          <p className="post-copy">{'STACK 55.4%. PILE 47.0%. CLUMP 42.9%.\n\nRyan is up 11.9 points when all five load in. Mattio is the same guy no matter who shows up.\n\nThe math says queue five.'}</p>
          <div className="social-card-links">
            <a href={X_POST} target="_blank" rel="noopener noreferrer">Open post on X</a>
            <a href={X_PROFILE} target="_blank" rel="noopener noreferrer">X · @TheStackisBack</a>
          </div>
        </article>

        <div className="hero-lineup-wrap">
        <a
          className="hero-weekend-card"
          href="/weekend-recaps"
          onClick={(event) => { event.preventDefault(); onGo('weekend-recaps') }}
          aria-label={`Open the ${LATEST_WEEKEND.short} Weekend Recap in Recaps`}
        >
          <span className="hwc-kicker"><span className="kt-live" aria-hidden="true" />Weekend Recap · {LATEST_WEEKEND.short}</span>
          <span className="hwc-main"><b>{LATEST_WEEKEND.record}</b><span>across {LATEST_WEEKEND.games} games</span></span>
          <span className="hwc-days">{LATEST_WEEKEND.days.map((day) => <span key={day.day}>{day.day.split(' ')[0]} <b>{day.games ? day.record : '—'}</b></span>)}</span>
          <span className="hwc-avg">{LATEST_WEEKEND.avg.slice(0, 3).map((row, i) => <span key={row.name}>{i > 0 ? ' / ' : ''}{row.name} <b>{row.score}</b></span>)}</span>
          <span className="hwc-cta">See all Recaps →</span>
        </a>
        <div
            className="hero-lineup"
            aria-label="Active STACK agent lineup"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {ACTIVE_ROSTER.map((name, index) => {
              const member = rosterByName(name)!
              const agent = member.card_art_agent
              const distance = hoveredIdx === null ? 0 : index - hoveredIdx
              const shift = distance === 0 ? 0 : Math.sign(distance) * Math.max(8, 18 - Math.abs(distance) * 4)
              const state = hoveredIdx === index ? ' is-hovered' : distance < 0 ? ' is-left' : distance > 0 ? ' is-right' : ''
              return (
                <button
                  type="button"
                  className={`hero-agent hero-agent-${index}${state}`}
                  key={name}
                  style={{ '--hero-shift': `${shift}px` } as CSSProperties}
                  aria-label={`View ${name}'s profile`}
                  onMouseEnter={() => setHoveredIdx(index)}
                  onFocus={() => setHoveredIdx(index)}
                  onBlur={(event) => {
                    if (!event.currentTarget.parentElement?.contains(event.relatedTarget as Node | null)) setHoveredIdx(null)
                  }}
                  onClick={() => onOpenPlayer(name)}
                >
                  <img src={agentIcon(agent)} alt="" />
                  <span className="hero-agent-name">{name}</span>
                </button>
              )
            })}
          </div>
        </div>
        <article className="social-card panel hero-wing hero-wing-ig">
          <div className="social-card-head">
            <div>
              <div className="kicker">Featured on Instagram</div>
              <h2>@thestack.isback</h2>
            </div>
            <a className="social-logo" href={IG_PROFILE} target="_blank" rel="noopener noreferrer" aria-label="Open @thestack.isback on Instagram">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="12" cy="12" r="4.15" fill="none" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="17.15" cy="6.85" r="1.15" fill="currentColor" />
              </svg>
            </a>
          </div>
          {LATEST_CAPTIONED_RECAP ? (
            <>
              <p className="muted">{LATEST_CAPTIONED_RECAP.kind === 'Weekend' ? `${LATEST_CAPTIONED_RECAP.short} Weekend Recap` : LATEST_CAPTIONED_RECAP.label}</p>
              {igFailed ? (
                <div className="ig-fallback">Recap image unavailable. Open Instagram for the latest posts.</div>
              ) : (
                <img className="ig-shot" src={LATEST_CAPTIONED_RECAP.image} alt={`THE STACK ${LATEST_CAPTIONED_RECAP.short} ${LATEST_CAPTIONED_RECAP.kind} Recap`} onError={() => setIgFailed(true)} />
              )}
              <p className="post-copy">{cleanCaption(LATEST_CAPTIONED_RECAP.caption)}</p>
            </>
          ) : (
            <>
              <p className="muted">Saturday 12/19 recap · Dec 20, 2026</p>
              {igFailed ? (
                <div className="ig-fallback">Saturday recap image unavailable. Open Instagram for the full post.</div>
              ) : (
                <img className="ig-shot" src={IG_IMAGE} alt="THE STACK Saturday 12/19 recap" onError={() => setIgFailed(true)} />
              )}
              <p className="post-copy">Saturday night hit different — 0-3 across two PILE games and a late-night CLUMP, with Abyss breaking hearts twice (12-14 OT, then 10-13). Kermie dropped 734 StackScore on Reyna, Coach Sully led Game 3 with 586. 🚨 THE PILE IS VILE 🚨</p>
            </>
          )}
          <div className="social-card-links">
            <a href={IG_PROFILE} target="_blank" rel="noopener noreferrer">Instagram · @thestack.isback</a>
          </div>
        </article>
        </div>
      </section>

      {NIGHTLY_RECAPS.length > 0 && (() => {
        const nightly = NIGHTLY_RECAPS[0]
        return (
          <section className="panel weekend-recap nightly-recap home-nightly" aria-labelledby="home-nightly-title">
            <div className="wr-head">
              <div>
                <div className="kicker">Nightly Recap · Latest · {nightly.window}</div>
                <h2 id="home-nightly-title">{nightly.label} Nightly Recap</h2>
              </div>
              <div className="wr-record-pill"><span>Night</span><b>{nightly.record}</b></div>
            </div>
            <div className="wrk-grid">
              <div className="wrk-slides">
                <RecapCarousel compact slides={nightly.slides} base="" title={`${nightly.short} Nightly Recap`} />
                <p className="muted wrk-slide-count">{nightly.slides.length} slides · {nightly.mvp ? `STACK MVP of the night: ${nightly.mvp} · ` : ''}click a slide to expand</p>
              </div>
              <div className="wr-summary wrk-summary">
                <p className="post-copy wr-lede">{nightly.caption.split('\n\n')[0]}</p>
                <div className="wr-block">
                  <div className="kicker">Night avg StackScore</div>
                  <ol className="wr-avg wrk-avg">
                    {nightly.avg.map((row) => (
                      <li key={row.name}>
                        <Shape name={row.name} />
                        <span className="wr-avg-name">{row.name}</span>
                        <span className="wr-avg-note">{row.record} · {row.games}g</span>
                        <b>{row.score}</b>
                      </li>
                    ))}
                  </ol>
                </div>
                <button type="button" className="ghost" onClick={() => onGo(`weekend-recaps/${nightly.id}`)}>
                  Open the full {nightly.short} Nightly Recap →
                </button>
              </div>
            </div>
          </section>
        )
      })()}

      <nav className="directory-strip panel" aria-label="Tab Directory">
        <div className="directory-strip-label">
          <div className="kicker">Jump anywhere</div>
          <b>Tab Directory</b>
        </div>
        <div className="directory-strip-items">
          {directory.map((item) => (
            <button key={item.id} className="directory-item" onClick={() => onGo(item.id)}>
              <b>{item.label}</b>
              <span>{item.teaser}</span>
            </button>
          ))}
        </div>
      </nav>

      <section className="grid-3">
        {(['STACK', 'PILE', 'CLUMP'] as const).map((type) => {
          const row = team.by_type[type]
          const brand = stack.branding.sub_squads[type]
          const filled = type === 'STACK' ? 5 : type === 'PILE' ? 3 : 2
          const color = type === 'STACK' ? '#ffd73c' : type === 'PILE' ? '#ff8c28' : '#5ae1ff'
          return (
            <article className={`squad-card card ${type}`} key={type} style={{ color }}>
              <div className="kicker">{brand.definition}</div>
              <h3>THE {type}</h3>
              <div className="dots">
                {Array.from({ length: 5 }).map((_, index) => (
                  <span key={index} className={`dot ${index < filled ? 'on' : ''}`} />
                ))}
              </div>
              <div className="record-xl" style={{ color: 'var(--cream)' }}>{formatRecord(row.w, row.l, row.d)}</div>
              <p className="muted">{row.n} games · {formatPct(row.win_pct)} WR</p>
              <div className="phrase">{brand.tagline}</div>
            </article>
          )
        })}
      </section>

      <section className="section grid-2">
        <article className="race card">
          <div className="kicker">Live Act 6 storyline</div>
          <h2>Act 6 Kill Race</h2>
          <div className="race-meta">
            <span className="race-side race-side-mattio">
              <Shape name="Mattio" />
              <span>Mattio {mattio.act6.kills.toLocaleString()}&nbsp;K</span>
            </span>
            <span className="race-side race-side-sully">
              <Shape name="Coach Sully" />
              <span>Coach Sully {sully.act6.kills.toLocaleString()}&nbsp;K</span>
            </span>
          </div>
          <div className="race-bar" aria-label="Kill race bar">
            <span className="race-mattio" style={{ width: `${(mattio.act6.kills / (mattio.act6.kills + sully.act6.kills)) * 100}%` }} />
            <span className="race-sully" style={{ width: `${(sully.act6.kills / (mattio.act6.kills + sully.act6.kills)) * 100}%` }} />
          </div>
          <p className="muted">{(() => { const gap = Math.abs(mattio.act6.kills - sully.act6.kills); return `${mattio.act6.kills >= sully.act6.kills ? 'Mattio' : 'Coach Sully'} leads by ${gap} ${gap === 1 ? 'kill' : 'kills'}.` })()}</p>
        </article>

        <article className="rank-preview">
          <div className="section-head">
            <div>
              <div className="kicker">{asOfEyebrow()}</div>
              <h2>Power Rankings</h2>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <label className="alt-toggle" htmlFor="home-alt-stackers">
                <input
                  id="home-alt-stackers"
                  type="checkbox"
                  checked={includeAlternates}
                  onChange={(event) => setIncludeAlternates(event.target.checked)}
                />
                <span>Alternate Stackers</span>
              </label>
              <button className="ghost" onClick={() => onGo('rankings')}>Full board</button>
            </div>
          </div>
          {previewRows.map((member, index) => {
            const move = overallMove(member.name, index + 1, previousRanks)
            return (
            <button type="button" className="rank-line home-rank-line" key={member.name} onClick={() => onOpenPlayer(member.name)}>
              <span className={index === 0 ? 'home-rank home-rank-one' : 'home-rank'}>{index + 1}</span>
              <Shape name={member.name} />
              <span>
                {member.name}
                {member.retired && <span className="badge retired" style={{ marginLeft: 8, fontSize: 11, padding: '2px 6px' }}>Hall of Fame</span>}
                {member.guest && <span className="badge guest" style={{ marginLeft: 8, fontSize: 11, padding: '2px 6px' }}>Guest Stacker</span>}
                <div className="muted" style={{ fontSize: 14 }}>{member.games}g · {formatRecord(member.w, member.l, member.d)} · {formatPct(member.winPct)} WR</div>
              </span>
              <span className={`move move-${move.kind}`}>{move.label}</span>
            </button>
            )
          })}
          <p className="muted">Overall Act 6 · {includeAlternates ? 'active + alternate stackers' : 'active roster'}.</p>
        </article>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">Last 5 group games</div>
            <h2>Recent Match Ticker</h2>
          </div>
          <button className="ghost" onClick={() => onGo('matches')}>All {team.overall.n} games</button>
        </div>
        <div className="ticker">
          {last5.map((match) => (
            <button className="ticker-item" key={match.id} onClick={() => onOpenMatch(match)}>
              <span className={`result-${match.result}`}>{match.result} · {match.score}</span>
              <span>
                <b>{match.map}</b> · {match.type} · {match.date_label}
                <div className="muted">{match.members.join(' · ')}{match.guest_stackers.length ? ` + ${match.guest_stackers.join(', ')}` : ''}</div>
              </span>
              <span>
                <TierPill score={match.top_stackscore} /> {match.top_stackscore}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Roster pulse</h2>
          <button className="ghost" onClick={() => onGo('roster')}>Open roster</button>
        </div>
        <div className="grid-4">
          {pulseRows.map((member) => (
            <button className="player-card" key={member.name} onClick={() => onOpenPlayer(member.name)}>
              <div className="body">
                <div className="who" style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: 'var(--display)', fontSize: 24 }}>
                  <Shape name={member.name} /> {member.name}
                </div>
                <span className={`badge ${member.retired ? 'retired' : member.guest ? 'guest' : ''}`}>{member.badge}</span>
                <div className="mini-stats">
                  <div><span className="muted">Avg SS</span><b>{member.avg.toFixed(1)}</b></div>
                  <div><span className="muted">Win %</span><b>{member.winPct.toFixed(1)}%</b></div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
