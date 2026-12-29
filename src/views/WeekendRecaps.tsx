import { useEffect, useState } from 'react'
import { RecapCarousel } from '../components/WeekendRecap'
import { Shape } from '../components/ui'
import { WEEKEND_RECAPS } from '../data/weekendRecaps'
import { NIGHTLY_RECAPS } from '../data/nightlyRecaps'

function tone(record: string) {
  const [w, l] = record.split('-').map(Number)
  return w > l ? 'win' : w < l ? 'loss' : 'draw'
}

function initialId() {
  const hash = window.location.hash.replace(/^#\/?/, '')
  const [, param] = hash.split('/')
  return WEEKEND_RECAPS.some((w) => w.id === param) ? param : WEEKEND_RECAPS[0].id
}

export function WeekendRecaps({ focus = null }: { focus?: string | null }) {
  const [id, setId] = useState(initialId)
  const recap = WEEKEND_RECAPS.find((w) => w.id === id) ?? WEEKEND_RECAPS[0]
  const index = WEEKEND_RECAPS.indexOf(recap)

  useEffect(() => {
    const sync = () => setId(initialId())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  function pick(next: string) {
    window.location.hash = `#/weekend-recaps/${next}`
    setId(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const squadTypes = ['STACK', 'PILE', 'CLUMP'] as const
  const nightly = NIGHTLY_RECAPS[0]
  // Ids end in MMDD (nightly-1226, 1225-1227 = weekend end date); both lists are newest first.
  const dayKey = (id: string) => { const m = id.match(/(\d{4})$/); return m ? Number(m[1]) : 0 }
  const latestWeekend = WEEKEND_RECAPS[0]
  const latestIsWeekend = Boolean(latestWeekend) && (!nightly || dayKey(latestWeekend.id) > dayKey(nightly.id))
  const latest = latestIsWeekend
    ? { record: latestWeekend.record, short: latestWeekend.short, games: latestWeekend.games }
    : { record: nightly.record, short: nightly.short, games: nightly.games }

  useEffect(() => {
    if (!focus) return
    const target = NIGHTLY_RECAPS.some((n) => n.id === focus)
      ? focus
      : WEEKEND_RECAPS.some((w) => w.id === focus) ? 'weekend-recap-detail' : null
    if (!target) return
    const timer = window.setTimeout(() => {
      document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [focus, nightly.id])

  return (
    <div className="weekend-recaps-page">
      <section className="panel wrk-hero">
        <div>
          <div className="kicker">Act 6 · Recap archive</div>
          <h1>Recaps</h1>
          <p className="muted">Nightly session wraps and every Act 6 weekend, newest first. {NIGHTLY_RECAPS.length} nightly decks · {WEEKEND_RECAPS.length} weekends.</p>
        </div>
        <div className="wrk-hero-stat">
          <span>Latest recap</span>
          <b>{latest.record}</b>
          <small>{latest.short} · {latest.games} games</small>
        </div>
      </section>

      {NIGHTLY_RECAPS.map((nightly, ni) => (
        <section className="panel weekend-recap nightly-recap" id={nightly.id} aria-labelledby={nightly.id + "-title"}>
          <div className="wr-head">
            <div>
              <div className="kicker">Nightly Recap · {ni === 0 && !latestIsWeekend ? 'Latest' : nightly.short} · {nightly.window}</div>
              <h2 id={nightly.id + "-title"}>{nightly.label} Nightly Recap</h2>
            </div>
            <div className="wr-record-pill"><span>Night</span><b>{nightly.record}</b></div>
          </div>
          <div className="wrk-grid">
            <div className="wrk-slides">
              <RecapCarousel slides={nightly.slides} base="" title={`${nightly.short} Nightly Recap`} />
              <p className="muted wrk-slide-count">{nightly.slides.length} slides · click a slide to expand · arrow keys to flip</p>
            </div>
            <div className="wr-summary wrk-summary">
              <div className="wr-stats">
                <div><span>Night record</span><b>{nightly.record}</b><small>{nightly.games} games</small></div>
                {nightly.squads ? nightly.squads.map((sq) => (
                  <div key={sq.type} className={`wrk-squad wrk-squad-${sq.type}`}><span>{sq.type === 'STACK' ? 'FULL STACK' : sq.type}</span><b>{sq.record}</b><small>{sq.games} game{sq.games === 1 ? '' : 's'}</small></div>
                )) : (
                  <div className={`wrk-squad wrk-squad-${nightly.squad}`}><span>{nightly.squad}</span><b>{nightly.record}</b><small>all {nightly.games} {nightly.squad === 'STACK' ? 'full STACK' : nightly.squad}</small></div>
                )}
                <div><span>STACK MVP</span><b>{nightly.mvp}</b><small>of the night</small></div>
              </div>
              <div className="wr-block">
                <div className="kicker">Highlights</div>
                <ul className="wrk-highlights">
                  {nightly.highlights.map((h) => <li key={h}>{h}</li>)}
                </ul>
              </div>
              <div className="wr-block">
                <div className="kicker">Game by game</div>
                <ul className="wrk-games">
                  {nightly.lines.map((g, i) => (
                    <li key={i}>
                      <span className={`wrk-type wrk-type-${g.type}`}>{g.type}</span>
                      <span className="wrk-map">{g.map}</span>
                      <span className={`wrk-score result-${g.result}`}>{g.score} {g.result}{g.ot || (nightly.id === 'nightly-1221' && g.map === 'Bind') ? ' OT' : ''}</span>
                      <span className="wrk-members muted">{g.time} · {g.members.join(' · ')}{g.mvp ? ` · MVP ${g.mvp}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="wr-block">
                <div className="kicker">Night avg StackScore · sorted</div>
                <ol className="wr-avg wrk-avg">
                  {nightly.avg.map((row) => (
                    <li key={row.name}>
                      <Shape name={row.name} />
                      <span className="wr-avg-name">{row.name}</span>
                      <span className="wr-avg-note">{row.record} · {row.games}g</span>
                      <b>{row.score}</b>
                    </li>
                  ))}
                  {nightly.inactive.map((name) => (
                    <li className="wr-inactive" key={name}>
                      <Shape name={name} />
                      <span className="wr-avg-name">{name}</span>
                      <span className="wr-avg-note">no games tonight</span>
                      <b>INACTIVE</b>
                    </li>
                  ))}
                </ol>
              </div>
              <details className="wrk-caption">
                <summary>Recap caption</summary>
                <p className="post-copy">{nightly.caption}</p>
              </details>
            </div>
          </div>
        </section>
      ))}

      <nav className="wrk-pills" aria-label="Choose a weekend">
        {WEEKEND_RECAPS.map((w) => (
          <button
            type="button"
            key={w.id}
            className={`wrk-pill wrk-${tone(w.record)} ${w.id === recap.id ? 'is-active' : ''}`}
            aria-pressed={w.id === recap.id}
            onClick={() => pick(w.id)}
          >
            <b>{w.short}</b>
            <span>{w.record} · {w.games}g{w.slides ? ' · slides' : ''}</span>
          </button>
        ))}
      </nav>

      <section className="panel weekend-recap wrk-detail" id="weekend-recap-detail" aria-labelledby="wrk-title">
        <div className="wr-head">
          <div>
            <div className="kicker">{index === 0 ? 'Latest weekend' : `Weekend recap · ${recap.short}`}</div>
            <h2 id="wrk-title">{recap.label} Weekend Recap</h2>
          </div>
          <div className="wrk-nav-arrows">
            <button type="button" className="ghost" disabled={index === 0} onClick={() => pick(WEEKEND_RECAPS[index - 1].id)}>‹ Newer</button>
            <div className="wr-record-pill"><span>Weekend</span><b>{recap.record}</b></div>
            <button type="button" className="ghost" disabled={index === WEEKEND_RECAPS.length - 1} onClick={() => pick(WEEKEND_RECAPS[index + 1].id)}>Older ›</button>
          </div>
        </div>

        <div className={`wrk-grid ${recap.slides ? '' : 'no-slides'}`}>
          {recap.slides && (
            <div className="wrk-slides">
              <RecapCarousel key={recap.id} slides={recap.slides} base="" title={`${recap.short} Weekend Recap`} />
              <p className="muted wrk-slide-count">{recap.slides.length} slides · click a slide to expand · arrow keys to flip</p>
            </div>
          )}

          <div className="wr-summary wrk-summary">
            <div className="wr-stats">
              <div><span>Weekend record</span><b>{recap.record}</b><small>{recap.games} games</small></div>
              {squadTypes.map((type) => {
                const row = recap.squads.find((s) => s.type === type)
                return (
                  <div key={type} className={`wrk-squad wrk-squad-${type}`}>
                    <span>{type}</span>
                    <b>{row ? row.record : '—'}</b>
                    <small>{row ? `${row.games} game${row.games === 1 ? '' : 's'}` : 'no games'}</small>
                  </div>
                )
              })}
            </div>

            <div className="wr-block">
              <div className="kicker">Highlights</div>
              <ul className="wrk-highlights">
                {recap.highlights.map((h) => <li key={h}>{h}</li>)}
              </ul>
            </div>

            <div className="wr-block">
              <div className="kicker">Day by day · by session</div>
              {recap.days.map((day) => (
                <div className={`wr-session wr-${tone(day.record)}`} key={day.day}>
                  <div className="wr-session-top">
                    <b>{day.day}</b>
                    <span className="wr-session-rec">{day.record}</span>
                  </div>
                  <div className="wr-session-meta">{day.games === 0 ? 'No group games' : <>{day.games} game{day.games === 1 ? '' : 's'} · {day.avg} session avg StackScore</>}</div>
                  <ul className="wrk-games">
                    {day.lines.map((g, i) => (
                      <li key={i}>
                        <span className={`wrk-type wrk-type-${g.type}`}>{g.type}</span>
                        <span className="wrk-map">{g.map}</span>
                        <span className={`wrk-score result-${g.result === 'Draw' ? 'D' : g.result}`}>{g.score} {g.result}</span>
                        <span className="wrk-members muted">{g.members.join(' · ')}{g.mvp ? ` · MVP ${g.mvp}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="wr-block">
              <div className="kicker">Weekend avg StackScore · sorted</div>
              <ol className="wr-avg wrk-avg">
                {recap.avg.map((row) => (
                  <li key={row.name}>
                    <Shape name={row.name} />
                    <span className="wr-avg-name">{row.name}</span>
                    <span className="wr-avg-note">{row.record} · {row.games}g</span>
                    <b>{row.score}</b>
                  </li>
                ))}
                {recap.inactive.map((name) => (
                  <li className="wr-inactive" key={name}>
                    <Shape name={name} />
                    <span className="wr-avg-name">{name}</span>
                    <span className="wr-avg-note">no weekend games</span>
                    <b>INACTIVE</b>
                  </li>
                ))}
              </ol>
            </div>

            {recap.caption && (
              <details className="wrk-caption">
                <summary>Recap caption</summary>
                <p className="post-copy">{recap.caption}</p>
              </details>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
