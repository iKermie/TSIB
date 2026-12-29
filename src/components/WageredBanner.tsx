import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './WageredBanner.css'

const CATEGORIES = [
  { key: 'cases', label: 'Cases', color: '#ffd73c', hint: 'Case openings and case battles' },
  { key: 'markets', label: 'Markets', color: '#3c78ff', hint: 'StackMarket bets' },
  { key: 'blackjack', label: 'Blackjack', color: '#3dcc7a', hint: 'Every StackJack stake, including doubles, splits and insurance' },
  { key: 'roulette', label: 'Roulette', color: '#ff4655', hint: 'Roulette spins' },
  { key: 'other', label: 'Other', color: '#b77cff', hint: 'Neon Rocket flights' },
] as const

type Category = (typeof CATEGORIES)[number]['key']
type Totals = { total: number; categories: Record<Category, number> }

const REFRESH_MS = 30_000
const fmt = (v: number) => Math.round(v).toLocaleString('en-US')

function parse(raw: unknown): Totals | null {
  const body = raw as { ok?: boolean; total?: unknown; categories?: Record<string, unknown> } | null
  if (!body || body.ok !== true || typeof body.total !== 'number' || !Number.isFinite(body.total) || !body.categories) return null
  const categories = {} as Record<Category, number>
  for (const { key } of CATEGORIES) {
    const v = body.categories[key]
    categories[key] = typeof v === 'number' && Number.isFinite(v) ? v : 0
  }
  return { total: body.total, categories }
}

function useCountUp(target: number | null) {
  const [shown, setShown] = useState(0)
  const current = useRef(0)
  useEffect(() => {
    if (target == null) return
    const from = current.current
    if (from === target) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      current.current = target
      setShown(target)
      return
    }
    const duration = from === 0 ? 1600 : 700
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 4)
      current.current = t === 1 ? target : Math.round(from + (target - from) * eased)
      setShown(current.current)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target])
  return shown
}

export function WageredBanner() {
  const [totals, setTotals] = useState<Totals | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    let busy = false
    let last = 0
    const load = async () => {
      if (busy || document.hidden) return
      busy = true
      last = Date.now()
      try {
        const res = await fetch('/api/stackmarket-bank?action=wager_totals', { credentials: 'same-origin' })
        const next = res.ok ? parse(await res.json()) : null
        if (!alive) return
        if (next) { setTotals(next); setFailed(false) } else setFailed(true)
      } catch {
        if (alive) setFailed(true)
      } finally {
        busy = false
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    const onVisible = () => { if (!document.hidden && Date.now() - last >= REFRESH_MS) void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const shown = useCountUp(totals ? totals.total : null)
  const digits = totals ? fmt(totals.total).length : 7

  return (
    <section className="wg-banner" data-testid="wagered-banner" aria-label="Total StackCash wagered by everyone">
      <div className="wg-main">
        <div className="wg-label">
          <span className="wg-dot" aria-hidden="true" />
          TOTAL WAGERED
          <span className="wg-sub">All players · All games, markets &amp; cases</span>
        </div>
        <div className="wg-total" data-testid="wagered-total" style={{ '--wg-len': digits } as CSSProperties}>
          {totals ? (
            <>
              <span className="wg-sr">{fmt(totals.total)} SC</span>
              <span className="wg-num" aria-hidden="true">{fmt(shown)}</span>
              <small aria-hidden="true">SC</small>
            </>
          ) : (
            <span className="wg-wait">{failed ? 'Total unavailable right now' : 'Counting…'}</span>
          )}
        </div>
      </div>
      <div className="wg-side">
        <div className="wg-bar" aria-hidden="true">
          {totals && totals.total > 0 && CATEGORIES.map((c) => totals.categories[c.key] > 0 && (
            <i key={c.key} style={{ flexGrow: totals.categories[c.key], background: c.color }} />
          ))}
        </div>
        <ul className="wg-list">
          {CATEGORIES.map((c) => (
            <li key={c.key} title={c.hint} data-testid={'wagered-' + c.key} style={{ '--wg': c.color } as CSSProperties}>
              <span>{c.label}</span>
              <b>{totals ? fmt(totals.categories[c.key]) : '—'}</b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
