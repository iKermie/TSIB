import { useMemo, useState, type CSSProperties } from 'react'
import catalog from '../data/casesCatalog.json'
import { BANK_ROSTER } from '../stackmarketBank'
import { quicksellOf } from './FeaturePanels'
import {
  rarityOf, skinById, variantOf,
  type Collection, type Skin, type SkinVariant,
} from '../lib/cases'

export type CasesLeaderboardTab = 'value' | 'best' | 'knives' | 'stacktrak' | 'collection' | 'opened'

const TABS: readonly { id: CasesLeaderboardTab; label: string }[] = [
  { id: 'value', label: 'Inv Value' },
  { id: 'best', label: 'Best Skin' },
  { id: 'knives', label: 'Gold Knives' },
  { id: 'stacktrak', label: 'StackTrak' },
  { id: 'collection', label: 'Collection' },
  { id: 'opened', label: 'Opened' },
]

// Precompute bundle sets once (same logic as Collections / showcaseBadges).
const BUNDLE_SETS: string[][] = (() => {
  const groups = new Map<string, string[]>()
  for (const skin of catalog.skins) {
    if (skin.id === 'joe-milton' || skin.rarity === 'standard') continue
    const list = groups.get(skin.collection) ?? []
    list.push(skin.id)
    groups.set(skin.collection, list)
  }
  return [...groups.values()].filter((ids) => ids.length > 0)
})()

interface BestSkinEntry {
  skin: Skin
  variant: SkinVariant
  value: number
  stackTrak: boolean
  rarityColor: string
  rarityLabel: string
}

interface PlayerRow {
  id: string
  name: string
  rosterIdx: number
  invValue: number
  skinCount: number
  best: BestSkinEntry | null
  knifeCount: number
  knifeValue: number
  stackTrakCount: number
  stackTrakValue: number
  uniqueSkins: number
  completedSets: number
  opened: number
}

function primaryMetric(row: PlayerRow, tab: CasesLeaderboardTab): number {
  switch (tab) {
    case 'value': return row.invValue
    case 'best': return row.best?.value ?? 0
    case 'knives': return row.knifeCount
    case 'stacktrak': return row.stackTrakCount
    case 'collection': return row.uniqueSkins
    case 'opened': return row.opened
  }
}

export function CasesLeaderboard({
  cases,
  loaded,
  activePlayerId,
  onOpenPlayer,
}: {
  cases: Record<string, Collection>
  loaded: boolean
  activePlayerId?: string
  onOpenPlayer: (name: string) => void
}) {
  const [tab, setTab] = useState<CasesLeaderboardTab>('value')
  const [mobileOpen, setMobileOpen] = useState(true)

  const rows = useMemo<PlayerRow[]>(() => {
    return BANK_ROSTER.map((player, rosterIdx) => {
      const col = cases[player.id]
      const inventory = col?.inventory ?? []
      const opened = col?.opened ?? 0
      let invValue = 0
      let skinCount = 0
      let best: BestSkinEntry | null = null
      let knifeCount = 0
      let knifeValue = 0
      let stackTrakCount = 0
      let stackTrakValue = 0
      const unique = new Set<string>()

      for (const item of inventory) {
        const skin = skinById(item.skinId)
        if (!skin) continue
        const val = quicksellOf(skin.value, item.stackTrak)
        invValue += val
        skinCount += 1
        unique.add(skin.id)

        if (!best || val > best.value || (val === best.value && Boolean(item.stackTrak) && !best.stackTrak)) {
          const r = rarityOf(skin)
          best = {
            skin,
            variant: variantOf(skin, item.variantId),
            value: val,
            stackTrak: Boolean(item.stackTrak),
            rarityColor: r.color,
            rarityLabel: r.label,
          }
        }

        if (skin.weaponType === 'Melee' && skin.rarity === 'exclusive') {
          knifeCount += 1
          knifeValue += val
        }
        if (item.stackTrak) {
          stackTrakCount += 1
          stackTrakValue += val
        }
      }

      let completedSets = 0
      if (unique.size > 0) {
        for (const ids of BUNDLE_SETS) {
          if (ids.every((id) => unique.has(id))) completedSets += 1
        }
      }

      return {
        id: player.id,
        name: player.name,
        rosterIdx,
        invValue,
        skinCount,
        best,
        knifeCount,
        knifeValue,
        stackTrakCount,
        stackTrakValue,
        uniqueSkins: unique.size,
        completedSets,
        opened,
      }
    })
  }, [cases])

  const sorted = useMemo(() => {
    const copy = [...rows]
    copy.sort((a, b) => {
      switch (tab) {
        case 'value':
          return b.invValue - a.invValue || b.skinCount - a.skinCount || b.opened - a.opened || a.rosterIdx - b.rosterIdx
        case 'best':
          return (b.best?.value ?? 0) - (a.best?.value ?? 0) || b.invValue - a.invValue || b.skinCount - a.skinCount || a.rosterIdx - b.rosterIdx
        case 'knives':
          return b.knifeCount - a.knifeCount || b.knifeValue - a.knifeValue || b.invValue - a.invValue || a.rosterIdx - b.rosterIdx
        case 'stacktrak':
          return b.stackTrakCount - a.stackTrakCount || b.stackTrakValue - a.stackTrakValue || b.invValue - a.invValue || a.rosterIdx - b.rosterIdx
        case 'collection':
          return b.uniqueSkins - a.uniqueSkins || b.completedSets - a.completedSets || b.invValue - a.invValue || a.rosterIdx - b.rosterIdx
        case 'opened':
          return b.opened - a.opened || b.invValue - a.invValue || b.skinCount - a.skinCount || a.rosterIdx - b.rosterIdx
      }
    })
    return copy
  }, [rows, tab])

  const activeCount = useMemo(() => rows.filter((r) => primaryMetric(r, tab) > 0).length, [rows, tab])

  return (
    <aside className={'cs-lb-rail' + (mobileOpen ? ' is-open' : '')} data-testid="cases-leaderboard" aria-label="Cases Leaderboard">
      <div className="cs-lb-head">
        <div>
          <div className="kicker">Stack Collectors</div>
          <h2>Leaderboard</h2>
        </div>
        <div className="cs-lb-head-right">
          <span className="cs-lb-count">{loaded ? activeCount + '/' + BANK_ROSTER.length : '…'}</span>
          <button
            type="button"
            className="cs-lb-toggle"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      <div className="cs-lb-body">
        <div className="cs-lb-tabs" role="tablist" aria-label="Leaderboard category" data-testid="cases-lb-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={'cs-lb-pill' + (tab === t.id ? ' active' : '')}
              data-testid={'lb-tab-' + t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <ol className="cs-lb-list" data-testid="cases-lb-list">
          {sorted.map((row, idx) => {
            const metric = primaryMetric(row, tab)
            const empty = metric <= 0
            const isLeader = idx === 0 && !empty
            const isPicked = activePlayerId === row.id

            return (
              <li key={row.id} className="cs-lb-item">
                <button
                  type="button"
                  className={
                    'cs-lb-row' +
                    (isLeader ? ' leader' : '') +
                    (empty ? ' empty' : '') +
                    (isPicked ? ' picked' : '')
                  }
                  data-testid={'lb-row-' + row.id}
                  style={tab === 'best' && row.best ? ({ '--rarity': row.best.rarityColor } as CSSProperties) : undefined}
                  onClick={() => onOpenPlayer(row.name)}
                >
                  <span className="cs-lb-rank" aria-label={'Rank ' + (idx + 1)}>
                    {isLeader ? '♛' : '#' + (idx + 1)}
                  </span>

                  <span className="cs-lb-info">
                    <span className="cs-lb-top">
                      <strong className="cs-lb-name">{row.name}</strong>
                      <span className="cs-lb-val">
                        {tab === 'value' && (empty ? '0 SC' : row.invValue.toLocaleString() + ' SC')}
                        {tab === 'best' && (row.best ? row.best.value.toLocaleString() + ' SC' : '0 SC')}
                        {tab === 'knives' && (empty ? '0' : row.knifeCount + (row.knifeCount === 1 ? ' knife' : ' knives'))}
                        {tab === 'stacktrak' && (empty ? '0' : row.stackTrakCount + ' ST')}
                        {tab === 'collection' && (empty ? '0' : row.uniqueSkins + ' unique')}
                        {tab === 'opened' && (empty ? '0' : row.opened.toLocaleString())}
                      </span>
                    </span>

                    {tab === 'best' && row.best ? (
                      <span className="cs-lb-skin-sub">
                        <img
                          className="cs-lb-thumb"
                          src={row.best.variant.image}
                          alt={row.best.skin.name}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                        />
                        <span className="cs-lb-skin-name" style={{ color: row.best.rarityColor }}>
                          {row.best.skin.name}
                        </span>
                        {row.best.stackTrak && <span className="cs-lb-st">ST</span>}
                      </span>
                    ) : (
                      <span className="cs-lb-sub">
                        {tab === 'value' && (empty ? 'No skins yet' : row.skinCount + (row.skinCount === 1 ? ' skin' : ' skins'))}
                        {tab === 'best' && 'No skins yet'}
                        {tab === 'knives' && (empty ? 'No gold knives yet' : row.knifeValue.toLocaleString() + ' SC total')}
                        {tab === 'stacktrak' && (empty ? 'No StackTrak yet' : row.stackTrakValue.toLocaleString() + ' SC total')}
                        {tab === 'collection' && (empty
                          ? 'No skins yet'
                          : row.completedSets > 0
                            ? row.completedSets + (row.completedSets === 1 ? ' set complete' : ' sets complete') + ' · ' + row.invValue.toLocaleString() + ' SC'
                            : row.invValue.toLocaleString() + ' SC inv')}
                        {tab === 'opened' && (empty
                          ? 'No cases opened'
                          : (row.opened === 1 ? 'case opened' : 'cases opened') + (row.skinCount > 0 ? ' · ' + row.skinCount + ' kept' : ''))}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </aside>
  )
}
