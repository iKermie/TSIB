import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { rosterByName, stack } from '../data'
import {
  GUEST_STACKER_NAMES,
  GUEST_WEEKLY_ROWS,
  getGuestProfile,
  getGuestSummary,
  isGuestStacker,
} from '../data/alternateStackers'
import { CHART_PLAYERS, WEEKLY_DROPS, type WeeklyDrop, type WeeklyRow } from '../data/weeklyRankings'
import { Shape, TierPill } from '../components/ui'
import { formatPct, formatRecord } from '../lib/stats'

const WEEK_NUMBERS = WEEKLY_DROPS.map((drop) => drop.week)
const WEEK_RANGE_LABEL = WEEK_NUMBERS.length
  ? (Math.min(...WEEK_NUMBERS) === Math.max(...WEEK_NUMBERS) ? `Week ${Math.min(...WEEK_NUMBERS)}` : `Weeks ${Math.min(...WEEK_NUMBERS)}–${Math.max(...WEEK_NUMBERS)}`)
  : 'Weeks'

type ChartMetric = 'score' | 'position'

interface OverallStanding {
  name: string
  avgStackScore: number
  games: number
  w: number
  l: number
  d: number
  winPct: number
  clickable: boolean
  tag?: string
}

function formatDelta(delta: number | null) {
  if (delta === null) return null
  return delta > 0 ? `+${delta}` : `${delta}`
}

const ACTIVE_CHART_PLAYERS = CHART_PLAYERS.filter((name) => name !== 'Kirsten')
const ALL_CHART_PLAYERS = [...CHART_PLAYERS, ...GUEST_STACKER_NAMES]

function rowsForDrop(drop: WeeklyDrop, includeAlternates: boolean): WeeklyRow[] {
  if (!includeAlternates) {
    return drop.rows.filter((row) => row.player !== 'Kirsten')
  }
  const extra = GUEST_WEEKLY_ROWS[drop.id] ?? []
  return [...drop.rows, ...extra].sort((a, b) => b.score - a.score || b.games - a.games)
}

function chartColor(name: string) {
  return rosterByName(name)?.shape_color ?? getGuestProfile(name)?.shapeColor ?? '#fff'
}

function RankingRow({ row, rank, dimmed, onOpen }: { row: WeeklyRow; rank: number; dimmed?: boolean; onOpen: (name: string) => void }) {
  const clickable = Boolean(rosterByName(row.player)) || isGuestStacker(row.player)
  const inner = (
    <>
      <div className={`pr-rank ${rank === 1 ? 'pr-rank-one' : ''}`}>{rank}</div>
      <div className="pr-move">
        {row.moveLabel ? <span className={`move move-${row.move}`}>{row.moveLabel}</span> : <span className="muted"> </span>}
      </div>
      <Shape name={row.player} size={22} />
      <div className="pr-who">
        <div className="pr-name">
          {row.player}
        </div>
        {row.highlight && <p className="muted">{row.highlight}</p>}
      </div>
      <div className="pr-score">
        <span className="big-num">{row.score}</span>
        <span className="muted">{row.games}g{formatDelta(row.delta) ? ` · ${formatDelta(row.delta)}` : ''}</span>
      </div>
    </>
  )
  const cls = `pr-row pr-broadcast ${rank === 1 ? 'pr-lead' : ''} ${rank <= 3 ? 'pr-podium' : ''} ${dimmed ? 'dimmed' : ''}`
  if (!clickable) {
    return <div className={cls} style={{ cursor: 'default' }}>{inner}</div>
  }
  return (
    <button type="button" className={cls} onClick={() => onOpen(row.player)}>
      {inner}
    </button>
  )
}

export function Rankings({ onOpenPlayer }: { onOpenPlayer: (name: string) => void }) {
  const [weekId, setWeekId] = useState(WEEKLY_DROPS[WEEKLY_DROPS.length - 1].id)
  const [metric, setMetric] = useState<ChartMetric>('score')
  const [focus, setFocus] = useState<string | null>(null)
  const [includeAlternates, setIncludeAlternates] = useState(false)
  const week = WEEKLY_DROPS.find((drop) => drop.id === weekId) ?? WEEKLY_DROPS[WEEKLY_DROPS.length - 1]

  const chartPlayers = includeAlternates ? ALL_CHART_PLAYERS : ACTIVE_CHART_PLAYERS

  const overall = useMemo<OverallStanding[]>(() => {
    const base: OverallStanding[] = stack.roster
      .filter((member) => includeAlternates || member.name !== 'Kirsten')
      .map((member) => ({
        name: member.name,
        avgStackScore: member.act6.avg_stackscore,
        games: member.act6.games,
        w: member.act6.w,
        l: member.act6.l,
        d: member.act6.d,
        winPct: member.act6.win_pct,
        clickable: true,
        tag: member.name === 'Kirsten' ? 'Hall of Fame' : undefined,
      }))

    if (includeAlternates) {
      for (const name of GUEST_STACKER_NAMES) {
        const s = getGuestSummary(name)
        base.push({
          name,
          avgStackScore: s.avgStackScore,
          games: s.n,
          w: s.w,
          l: s.l,
          d: s.d,
          winPct: s.winPct,
          clickable: true,
          tag: 'Guest Stacker',
        })
      }
    }

    return base.sort((a, b) => b.avgStackScore - a.avgStackScore || b.games - a.games)
  }, [includeAlternates])

  const chartData = useMemo(() => {
    return WEEKLY_DROPS.map((drop) => {
      const point: Record<string, string | number | null> = { label: drop.label }
      const rows = rowsForDrop(drop, includeAlternates)
      for (const name of chartPlayers) {
        const index = rows.findIndex((row) => row.player === name)
        if (index === -1) {
          point[name] = null
        } else {
          point[name] = metric === 'score' ? rows[index].score : index + 1
        }
      }
      return point
    })
  }, [metric, includeAlternates, chartPlayers])

  const weeklyFirsts = useMemo(() => {
    const counts = new Map<string, number[]>()
    for (const drop of WEEKLY_DROPS) {
      const leader = rowsForDrop(drop, includeAlternates)[0]
      if (!leader) continue
      counts.set(leader.player, [...(counts.get(leader.player) ?? []), drop.week])
    }
    return [...counts.entries()]
      .map(([player, weeks]) => ({ player, weeks, count: weeks.length }))
      .sort((a, b) => b.count - a.count || a.player.localeCompare(b.player))
  }, [includeAlternates])
  const topFirsts = weeklyFirsts[0]?.count ?? 0

  const maxRankSlots = includeAlternates ? 10 : 7
  const positionTicks = includeAlternates ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [1, 2, 3, 4, 5, 6, 7]

  return (
    <div className="rankings-page">
      <div className="section-head">
        <div>
          <div className="kicker">Overall Act 6 · {includeAlternates ? 'active + alternate stackers' : 'active roster'}</div>
          <h2>Power Rankings</h2>
        </div>
        <label className="alt-toggle" htmlFor="rankings-alt-stackers">
          <input
            id="rankings-alt-stackers"
            type="checkbox"
            checked={includeAlternates}
            onChange={(event) => {
              setIncludeAlternates(event.target.checked)
              setFocus(null)
            }}
          />
          <span>Alternate Stackers</span>
        </label>
      </div>

      <article className="panel pr-board pr-overall-board">
        <div className="kicker">{stack.team.overall.n} group games · through {stack.team.data_through}</div>
        <h3>Overall Act 6 Standings</h3>
        <p className="muted">Sorted by Act 6 average StackScore. Draws stay on the record and stay out of Win %.</p>
        <div className="pr-list">
          {overall.map((member, index) => {
            const cls = `pr-row pr-broadcast pr-overall ${index === 0 ? 'pr-lead' : ''} ${index < 3 ? 'pr-podium' : ''}`
            const body = (
              <>
                <div className={`pr-rank ${index === 0 ? 'pr-rank-one' : ''}`}>{index + 1}</div>
                <div className="pr-move"><TierPill score={member.avgStackScore} /></div>
                <Shape name={member.name} size={22} />
                <div className="pr-who">
                  <div className="pr-name">
                    {member.name}
                    {member.tag && <span className={`badge ${member.name === 'Kirsten' ? 'retired' : 'guest'}`} style={{ marginLeft: 8, fontSize: 11, padding: '2px 6px' }}>{member.tag}</span>}
                  </div>
                  <p className="muted">{formatRecord(member.w, member.l, member.d)} · {formatPct(member.winPct)} WR · {member.games}g</p>
                </div>
                <div className="pr-score">
                  <span className="big-num">{member.avgStackScore.toFixed(1)}</span>
                  <span className="muted">avg StackScore</span>
                </div>
              </>
            )
            if (!member.clickable) {
              return <div className={cls} key={member.name} style={{ cursor: 'default' }}>{body}</div>
            }
            return (
              <button
                type="button"
                className={cls}
                key={member.name}
                onClick={() => onOpenPlayer(member.name)}
              >
                {body}
              </button>
            )
          })}
        </div>
      </article>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">Glitch · weekly group games · avg StackScore</div>
            <h2>Weekly Power Rankings</h2>
          </div>
        </div>

        <div className="week-pills" role="tablist" aria-label="Official weekly drops">
          {WEEKLY_DROPS.map((drop) => (
            <button
              key={drop.id}
              className={`week-pill ${week.id === drop.id ? 'active' : ''}`}
              onClick={() => setWeekId(drop.id)}
            >
              <b>{drop.label}</b>
              <span>{drop.range}</span>
              <span>{drop.record ? drop.record : drop.drop}</span>
            </button>
          ))}
        </div>

        <article className="panel pr-board">
          <div className="kicker">{week.drop} drop · {week.range}</div>
          <h3>{week.label} · {week.range}</h3>
          <p className="muted">
            {week.record ? `${week.record} · ` : ''}
            {week.detail}
          </p>
          <div className="pr-list">
            {rowsForDrop(week, includeAlternates).map((row, index) => (
              <RankingRow key={row.player} row={row} rank={index + 1} dimmed={focus !== null && focus !== row.player} onOpen={onOpenPlayer} />
            ))}
          </div>
          {week.inactive.length > 0 && (
            <div className="inactive-block">
              <div className="kicker">Inactive this week</div>
              {week.inactive.map((row) => (
                <button type="button" className="inactive-row" key={row.player} onClick={() => onOpenPlayer(row.player)}>
                  <Shape name={row.player} />
                  <span>{row.player}</span>
                  <span className="muted">{row.note ?? '0 group games'}</span>
                </button>
              ))}
            </div>
          )}
        </article>

        <div className="weekly-firsts">
          <div className="section-head">
            <div>
              <div className="kicker">All-time weekly crowns · {WEEK_RANGE_LABEL}</div>
              <h3>Weekly #1s Leaderboard</h3>
            </div>
          </div>
          <div className="firsts-grid">
            {weeklyFirsts.map((row) => {
              const clickable = Boolean(rosterByName(row.player)) || isGuestStacker(row.player)
              const inner = (
                <>
                  <div className="firsts-head">
                    <Shape name={row.player} />
                    <span>{row.player}</span>
                    <span className="big-num">{row.count}</span>
                  </div>
                  <p className="muted">Week{row.weeks.length === 1 ? '' : 's'} {row.weeks.join(', ')}</p>
                </>
              )
              if (!clickable) {
                return (
                  <div className={`firsts-card card ${row.count === topFirsts ? 'firsts-lead' : ''}`} key={row.player}>
                    {inner}
                  </div>
                )
              }
              return (
                <button
                  type="button"
                  className={`firsts-card card ${row.count === topFirsts ? 'firsts-lead' : ''}`}
                  key={row.player}
                  onClick={() => onOpenPlayer(row.player)}
                >
                  {inner}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <div className="kicker">{WEEK_RANGE_LABEL}</div>
            <h2>Week-by-Week Trend</h2>
          </div>
          <div className="filters" style={{ marginBottom: 0 }}>
            <button className={`chip ${metric === 'score' ? 'active' : ''}`} onClick={() => setMetric('score')}>Avg StackScore</button>
            <button className={`chip ${metric === 'position' ? 'active' : ''}`} onClick={() => setMetric('position')}>Board Position</button>
          </div>
        </div>
        <div className="player-toggles">
          {chartPlayers.map((name) => (
            <button
              key={name}
              className={`chip ${focus === name ? 'active' : ''}`}
              onClick={() => setFocus((current) => (current === name ? null : name))}
            >
              <Shape name={name} /> {name}
            </button>
          ))}
        </div>
        <div className="chart-box" style={{ height: 360 }}>
          <ResponsiveContainer>
            <LineChart data={chartData} margin={{ top: 16, right: 28, left: 4, bottom: 8 }}>
              <CartesianGrid stroke="#2c2c36" />
              <XAxis dataKey="label" stroke="#a39a90" interval={0} minTickGap={0} tick={{ fontSize: 12 }} />
              <YAxis
                stroke="#a39a90"
                reversed={metric === 'position'}
                domain={metric === 'position' ? [0.5, maxRankSlots + 0.5] : [200, 900]}
                ticks={metric === 'position' ? positionTicks : [200, 400, 600, 800]}
                interval={0}
                allowDecimals={false}
                width={36}
              />
              <Tooltip
                contentStyle={{ background: '#16161c', border: '1px solid #2c2c36' }}
                formatter={(value, name) => [
                  metric === 'position' ? `Board slot ${value}` : value,
                  name,
                ]}
              />
              {chartPlayers.map((name) => (
                <Line
                  key={name}
                  type="monotone"
                  dataKey={name}
                  stroke={chartColor(name)}
                  strokeWidth={focus === null || focus === name ? 3 : 1}
                  strokeOpacity={focus === null || focus === name ? 1 : 0.18}
                  dot={{ r: 4 }}
                  connectNulls={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  )
}
