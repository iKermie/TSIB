import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import './RodRank.css'

// Rod ranks for Stack Fishing. The server owns the counts and perks; this file only draws them.

export interface RodPerks { weightMul: number; ceiling: number; rareShift: number; reelLoss: number; noSnapRare: boolean }
export interface RodRank {
  catches: number
  index: number
  tier: string
  division: number
  name: string
  color: string
  accent: string
  rankStart: number
  next: string | null
  nextAt: number | null
  progress: number | null
  needed: number | null
  toNext: number
  maxed: boolean
  perks: RodPerks
}

export const ROD_TIERS: { tier: string; name: string; per: number; start: number; color: string; accent: string }[] = [
  { tier: 'iron', name: 'Iron', per: 10, start: 0, color: '#7d8471', accent: '#b9bfae' },
  { tier: 'bronze', name: 'Bronze', per: 20, start: 30, color: '#a9713f', accent: '#e0a86a' },
  { tier: 'silver', name: 'Silver', per: 35, start: 90, color: '#a9b4bf', accent: '#e6edf3' },
  { tier: 'gold', name: 'Gold', per: 50, start: 195, color: '#d9a928', accent: '#ffe08a' },
  { tier: 'platinum', name: 'Platinum', per: 75, start: 345, color: '#3fb6c4', accent: '#9ff0f7' },
  { tier: 'diamond', name: 'Diamond', per: 100, start: 570, color: '#b388ff', accent: '#e0ccff' },
  { tier: 'ascendant', name: 'Ascendant', per: 150, start: 870, color: '#2fbf71', accent: '#8ff0b8' },
  { tier: 'immortal', name: 'Immortal', per: 200, start: 1320, color: '#c9364f', accent: '#ff8aa0' },
  { tier: 'radiant', name: 'Radiant', per: 0, start: 2220, color: '#fff1b8', accent: '#fffbe6' },
]

export function rankFromCatches(catches: number): RodRank {
  const n = Math.max(0, Math.floor(catches || 0))
  const mins: { min: number; tier: typeof ROD_TIERS[number]; division: number }[] = []
  for (const t of ROD_TIERS) {
    if (t.tier === 'radiant') { mins.push({ min: t.start, tier: t, division: 0 }); continue }
    for (let d = 1; d <= 3; d++) mins.push({ min: t.start + (d - 1) * t.per, tier: t, division: d })
  }
  let i = 0
  mins.forEach((m, k) => { if (n >= m.min) i = k })
  const cur = mins[i]
  const next = mins[i + 1] ?? null
  const radiant = i === 24
  const steps = Math.min(i, 23)
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  return {
    catches: n, index: i, tier: cur.tier.tier, division: cur.division,
    name: cur.tier.name + (cur.division ? ' ' + cur.division : ''),
    color: cur.tier.color, accent: cur.tier.accent, rankStart: cur.min,
    next: next ? next.tier.name + (next.division ? ' ' + next.division : '') : null,
    nextAt: next ? next.min : null,
    progress: next ? n - cur.min : null,
    needed: next ? next.min - cur.min : null,
    toNext: next ? next.min - n : 0,
    maxed: !next,
    perks: {
      weightMul: r3(1 + steps * 0.004 + (radiant ? 0.028 : 0)),
      ceiling: r3(steps * 0.01 + (radiant ? 0.07 : 0)),
      rareShift: r3(steps * 0.002 + (radiant ? 0.014 : 0)),
      reelLoss: r3(1 - (steps * 0.015 + (radiant ? 0.155 : 0))),
      noSnapRare: radiant,
    },
  }
}

export function progressText(r: RodRank): string {
  if (r.maxed || r.progress === null || r.needed === null) return 'Radiant · top rod rank'
  return r.progress + ' / ' + r.needed + ' fish to ' + r.next
}

export function isRodRank(x: unknown): x is RodRank {
  const r = x as RodRank | null
  return Boolean(r && typeof r === 'object' && typeof r.name === 'string' && typeof r.index === 'number' && typeof r.catches === 'number' && r.perks)
}

export type RodRankMap = Record<string, RodRank & { player: string }>

export async function loadRodRanks(): Promise<RodRankMap | null> {
  try {
    const res = await fetch('/api/fishing-leaderboard', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    const data = (await res.json()) as { ok?: boolean; rodRanks?: RodRankMap }
    return data && data.ok === true && data.rodRanks && typeof data.rodRanks === 'object' ? data.rodRanks : null
  } catch {
    return null
  }
}

export function rosterIdForName(name: string | null | undefined): string | null {
  const k = (name || '').trim().toLowerCase()
  const ids: Record<string, string> = { kermie: 'kermie', mattio: 'mattio', chin: 'chin', ian: 'ian', 'coach sully': 'coach-sully', ryan: 'ryan', norm: 'norm', kirsten: 'kirsten', doof: 'doof', izzi: 'izzi' }
  return ids[k] ?? null
}

// Valorant-style rank badge: tier-colored shield with chevrons for the division.
export function RankBadge({ rank, size = 40 }: { rank: Pick<RodRank, 'tier' | 'division' | 'color' | 'accent' | 'name'>; size?: number }) {
  const radiant = rank.tier === 'radiant'
  const chevrons = radiant ? 0 : Math.max(1, rank.division)
  const id = 'rb-' + rank.tier + '-' + rank.division
  return (
    <svg className={'rr-badge' + (radiant ? ' radiant' : '')} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={rank.name + ' rod rank'} data-tier={rank.tier}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={rank.accent} />
          <stop offset="1" stopColor={rank.color} />
        </linearGradient>
      </defs>
      <path d="M32 3 L57 14 V34 C57 47 46 57 32 61 C18 57 7 47 7 34 V14 Z" fill="#0d1117" stroke={`url(#${id})`} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M32 8 L52 17 V34 C52 44.5 43.5 52.5 32 56 C20.5 52.5 12 44.5 12 34 V17 Z" fill={rank.color} opacity="0.22" />
      {radiant ? (
        <g fill={`url(#${id})`}>
          <path d="M32 15 L36.5 27 L49 27 L39 34.5 L43 47 L32 39.5 L21 47 L25 34.5 L15 27 L27.5 27 Z" />
        </g>
      ) : (
        <g fill="none" stroke={`url(#${id})`} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
          {Array.from({ length: chevrons }, (_, i) => {
            const y = 40 - (chevrons - 1) * 5 + i * 10 - 6
            return <path key={i} d={`M20 ${y + 8} L32 ${y} L44 ${y + 8}`} />
          })}
        </g>
      )}
    </svg>
  )
}

export function RodRankPanel({ rank, who, compact = false }: { rank: RodRank; who?: string; compact?: boolean }) {
  const pct = rank.maxed || !rank.needed ? 100 : Math.max(0, Math.min(100, ((rank.progress ?? 0) / rank.needed) * 100))
  const p = rank.perks
  return (
    <div className={'rr-panel tier-' + rank.tier + (compact ? ' compact' : '')} style={{ ['--rr-c' as string]: rank.color, ['--rr-a' as string]: rank.accent }} data-testid="rod-rank-panel">
      <RankBadge rank={rank} size={compact ? 38 : 56} />
      <div className="rr-panel-copy">
        <div className="rr-kicker">{who ? who + ' · ' : ''}ROD RANK</div>
        <div className="rr-name" data-testid="rod-rank-name">{rank.name}</div>
        <div className="rr-track" aria-hidden="true"><span style={{ width: pct + '%' }} /></div>
        <div className="rr-progress" data-testid="rod-rank-progress">{progressText(rank)} <small>· {rank.catches.toLocaleString('en-US')} fish caught</small></div>
        {!compact && (
          <div className="rr-perks">
            <span>+{Math.round((p.weightMul - 1) * 1000) / 10}% weight</span>
            <span>+{Math.round(p.ceiling * 100)}% big-fish ceiling</span>
            <span>{p.reelLoss < 1 ? Math.round((1 - p.reelLoss) * 100) + '% less reel loss' : 'Base line strength'}</span>
            {p.noSnapRare && <span>Rare+ never snap</span>}
          </div>
        )}
      </div>
    </div>
  )
}

export function RodRankLadder({ current }: { current: RodRank | null }) {
  return (
    <div className="rr-ladder" data-testid="rod-rank-ladder">
      {ROD_TIERS.map((t) => {
        const idx = t.tier === 'radiant' ? 24 : ROD_TIERS.indexOf(t) * 3
        const sample = rankFromCatches(t.start)
        const active = current ? current.tier === t.tier : false
        const reached = current ? current.index >= idx : false
        const perk = sample.perks
        return (
          <div key={t.tier} className={'rr-step tier-' + t.tier + (active ? ' active' : '') + (reached ? ' reached' : '')} style={{ ['--rr-c' as string]: t.color, ['--rr-a' as string]: t.accent }} data-testid={'rod-tier-' + t.tier}>
            <RankBadge rank={{ tier: t.tier, division: t.tier === 'radiant' ? 0 : 1, color: t.color, accent: t.accent, name: t.name }} size={38} />
            <b>{t.name}{t.tier === 'radiant' ? '' : ' 1–3'}</b>
            <small>{t.tier === 'radiant' ? '500 fish from Immortal 3' : t.per + ' fish / rank'}</small>
            <em>{t.start.toLocaleString('en-US')} fish</em>
            <span className="rr-step-perk">+{Math.round((perk.weightMul - 1) * 1000) / 10}% wt</span>
          </div>
        )
      })}
    </div>
  )
}

export function RankUpPopup({ rank, onClose }: { rank: RodRank; onClose: () => void }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 600)
    return () => window.clearTimeout(id)
  }, [])
  return createPortal(
    <div className={'rr-overlay tier-' + rank.tier} role="dialog" aria-modal="true" aria-label={'Rod rank up: ' + rank.name} data-testid="rod-rankup" style={{ ['--rr-c' as string]: rank.color, ['--rr-a' as string]: rank.accent }}>
      <div className="rr-card">
        <div className="rr-burst" aria-hidden="true" />
        <div className="rr-up-kicker">ROD RANK UP</div>
        <div className="rr-up-badge"><RankBadge rank={rank} size={128} /></div>
        <div className="rr-up-name">{rank.name}</div>
        <div className="rr-progress">{progressText(rank)}</div>
        <button type="button" className="rr-btn" disabled={!ready} onClick={onClose} data-testid="rod-rankup-close">Nice!</button>
      </div>
    </div>,
    document.body,
  )
}
