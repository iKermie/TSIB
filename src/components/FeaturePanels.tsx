import { useMemo, useState, type CSSProperties } from 'react'
import catalog from '../data/casesCatalog.json'
import { BANK_ROSTER } from '../stackmarketBank'
import { SkinArt } from './CaseUI'
import { InventorySortBar } from './InventorySortBar'
import { sortInventory, type InvSortPref } from '../lib/inventorySort'
import { InventoryFilterBar, InventoryFilterEmpty } from './InventoryFilterBar'
import { clearInvFilter, effectiveInvFilter, filterInventory, invFilterOptions, type InvFacet, type InvFilter } from '../lib/inventoryFilter'
import {
  CASES, rarityOf, skinById, variantOf,
  type BigPull, type CaseBattle, type InventoryItem, type MarketListing, type ShowcaseEntry,
} from '../lib/cases'

export function playerName(id: string) {
  return BANK_ROSTER.find((p) => p.id === id)?.name ?? id
}

export function quicksellOf(skinValue: number, stackTrak?: boolean) {
  return stackTrak ? skinValue * 2 : skinValue
}

export function StackTrakBadge({ on }: { on?: boolean }) {
  if (!on) return null
  return <span className="cs-stacktrak">STACKTRAK</span>
}

function ago(iso: string) {
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return 'just now'
  const min = Math.floor(ms / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return min + 'm ago'
  const hr = Math.floor(min / 60)
  if (hr < 48) return hr + 'h ago'
  return Math.floor(hr / 24) + 'd ago'
}

export function BigPullTicker({ pulls }: { pulls: BigPull[] }) {
  return (
    <div className="cs-ticker" data-testid="big-pull-ticker">
      <strong>Live Big Pulls</strong>
      {pulls.length === 0 ? <span className="cs-muted">No big pulls yet.</span> : (
        <div className="cs-ticker-row">
          {pulls.slice(0, 12).map((pull) => {
            const skin = skinById(pull.skinId)
            const variant = skin ? variantOf(skin, pull.variantId) : undefined
            const source = pull.source === 'trade-up' ? 'Trade-Up' : pull.source === 'battle' ? 'Battle' : 'Case'
            return (
              <span key={pull.id} className="cs-ticker-item" style={{ '--rarity': skin ? rarityOf(skin).color : '#b8bec8' } as CSSProperties}>
                <b>{playerName(pull.playerId)}</b>
                <span>{skin?.name ?? 'Skin'}{skin && variant && skin.variants.length > 1 ? ' · ' + variant.name : ''}</span>
                <StackTrakBadge on={pull.stackTrak} />
                <em>{source}</em>
                <small>{ago(pull.at)}</small>
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Rarity is chosen by the Trade-Up tier buttons, so only the other filters apply here.
const TRADEUP_FACETS: InvFacet[] = ['weapon', 'collection']

export function TradeUpView({
  inventory, listings, locked, onExecute, showcase = [], loadout = {}, sortPref, onSortChange, filter, onFilterChange,
}: {
  filter?: InvFilter
  onFilterChange?: (next: InvFilter) => void
  inventory: InventoryItem[]
  sortPref?: InvSortPref
  onSortChange?: (next: InvSortPref) => void
  listings: MarketListing[]
  locked: boolean
  onExecute: (itemIds: string[]) => void
  showcase?: ShowcaseEntry[]
  loadout?: Record<string, string>
}) {
  const [tier, setTier] = useState<'select' | 'deluxe' | 'premium' | 'ultra'>('select')
  const [picked, setPicked] = useState<string[]>([])
  const listed = new Set(listings.map((row) => row.itemId))
  const [showProtected, setShowProtected] = useState(false)
  const equipped = new Set(Object.values(loadout ?? {}).filter((id) => typeof id === 'string' && id))
  const shown = new Set((showcase ?? []).filter((e) => e.type === 'skin').map((e) => e.itemId))
  const protectedLabel = (id: string) => {
    const eq = equipped.has(id)
    const sh = shown.has(id)
    return eq && sh ? 'Equipped · Showcase' : eq ? 'Equipped' : sh ? 'Showcase' : null
  }
  const tierItems = inventory.filter((item) => {
    const skin = skinById(item.skinId)
    if (!skin || listed.has(item.id)) return false
    if (skin.weaponType === 'Melee' && skin.rarity === 'exclusive') return false
    return skin.rarity === tier
  })
  const hiddenCount = tierItems.filter((item) => protectedLabel(item.id)).length
  const tierVisible = showProtected ? tierItems : tierItems.filter((item) => !protectedLabel(item.id))
  const filterOptions = invFilterOptions(tierVisible)
  const appliedFilter = filter ? effectiveInvFilter(filter, filterOptions, TRADEUP_FACETS) : null
  const matching = appliedFilter ? filterInventory(tierVisible, appliedFilter) : tierVisible
  const eligible = sortPref ? sortInventory(matching, sortPref) : matching
  const clearFilters = () => { if (filter && appliedFilter && onFilterChange) onFilterChange(clearInvFilter(filter, appliedFilter)) }
  const selectable = new Set(tierItems.filter((item) => !protectedLabel(item.id)).map((item) => item.id))
  const selected = picked.filter((id) => selectable.has(id))
  const hiddenPicks = selected.filter((id) => !eligible.some((item) => item.id === id) && tierVisible.some((item) => item.id === id)).length
  const labels = {
    select: 'Select → Deluxe',
    deluxe: 'Deluxe → Premium',
    premium: 'Premium → Ultra / 5% Knife',
    ultra: 'Ultra → Gold Knife',
  } as const
  return (
    <section className="cs-section" data-testid="tradeup-view">
      <div className="cs-section-head"><h2>Trade-Up</h2><span className="cs-muted">{selected.length}/5 selected</span></div>
      <div className="cs-view-switch">
        {(Object.keys(labels) as Array<keyof typeof labels>).map((key) => (
          <button key={key} type="button" className={'cs-btn small' + (tier === key ? ' active' : '')} onClick={() => { setTier(key); setPicked([]) }}>{labels[key]}</button>
        ))}
      </div>
      {hiddenCount > 0 && (
        <div className="cs-tradeup-hidden" data-testid="tradeup-hidden-note">
          <span>{hiddenCount} {hiddenCount === 1 ? 'skin' : 'skins'} {showProtected ? 'shown greyed out' : 'hidden'} (equipped or in showcase)</span>
          <button type="button" className="cs-btn small" aria-pressed={showProtected} onClick={() => setShowProtected((v) => !v)} data-testid="tradeup-show-hidden">{showProtected ? 'Hide' : 'Show'}</button>
        </div>
      )}
      {tierVisible.length > 1 && (filter && appliedFilter && onFilterChange ? (
        <InventoryFilterBar idPrefix="tradeup" facets={TRADEUP_FACETS} filter={filter} applied={appliedFilter} options={filterOptions}
          onChange={onFilterChange} onClear={clearFilters} shown={eligible.length} total={tierVisible.length}
          sort={sortPref && onSortChange ? <InventorySortBar pref={sortPref} onChange={onSortChange} idPrefix="tradeup" /> : undefined} />
      ) : sortPref && onSortChange && <InventorySortBar pref={sortPref} onChange={onSortChange} idPrefix="tradeup" />)}
      {hiddenPicks > 0 && <p className="cs-if-note" data-testid="tradeup-hidden-picks">{hiddenPicks} picked {hiddenPicks === 1 ? 'skin is' : 'skins are'} hidden by your filters but still selected.</p>}
      {tierVisible.length > 0 && eligible.length === 0 ? <InventoryFilterEmpty idPrefix="tradeup" query={appliedFilter?.q ?? ''} onClear={clearFilters} /> :
      eligible.length === 0 ? <p className="cs-empty">{hiddenCount > 0 ? 'No eligible skins to trade up. All your skins of this rarity are equipped or in your showcase.' : 'No eligible skins in your inventory.'}</p> : (
        <div className="cs-skin-grid">
          {eligible.map((item) => {
            const skin = skinById(item.skinId)!
            const variant = variantOf(skin, item.variantId)
            const guard = protectedLabel(item.id)
            const on = !guard && selected.includes(item.id)
            return (
              <button type="button" key={item.id} data-item={item.id} aria-pressed={guard ? undefined : on} disabled={Boolean(guard)} aria-disabled={Boolean(guard)} data-protected={guard ?? undefined}
                title={guard ? guard + ' · cannot be used in a trade-up' : undefined}
                className={'cs-skin cs-pick-skin' + (on ? ' picked' : '') + (guard ? ' cs-pick-protected' : '')} style={{ '--rarity': rarityOf(skin).color } as CSSProperties}
                onClick={() => { if (guard) return; setPicked((prev) => { const cur = prev.filter((id) => selectable.has(id)); return cur.includes(item.id) ? cur.filter((id) => id !== item.id) : cur.length >= 5 ? cur : [...cur, item.id] }) }}>
                {guard && <span className="cs-protect-badge">{guard}</span>}
                {on && <span className="cs-pick-badge" data-testid="tradeup-picked-badge">✓ Picked {selected.indexOf(item.id) + 1}/5</span>}
                <SkinArt skin={skin} variant={variant} />
                <span className="cs-skin-copy">
                  <span className="cs-skin-meta">
                    <span className="cs-rarity">{rarityOf(skin).label}</span>
                    <StackTrakBadge on={item.stackTrak} />
                  </span>
                  <strong>{skin.name}</strong>
                </span>
              </button>
            )
          })}
        </div>
      )}
      <button type="button" className="cs-btn primary" data-testid="execute-tradeup" disabled={locked || selected.length !== 5} onClick={() => onExecute(selected)}>Execute Trade-Up</button>
    </section>
  )
}

function RollCard({ roll, label }: { roll?: CaseBattle['creatorRoll']; label: string }) {
  const skin = roll ? skinById(roll.skinId) : undefined
  if (!roll || !skin) return <div className="cs-battle-roll"><span>{label}</span></div>
  const variant = variantOf(skin, roll.variantId)
  return (
    <div className="cs-battle-roll" style={{ '--rarity': rarityOf(skin).color } as CSSProperties}>
      <span className="cs-muted">{label}</span>
      <SkinArt skin={skin} variant={variant} compact />
      <span className="cs-rarity">{rarityOf(skin).label}</span>
      <StackTrakBadge on={roll.stackTrak} />
      <strong>{skin.name}</strong>
      <span>Quicksell {quicksellOf(skin.value, roll.stackTrak).toLocaleString()} SC</span>
    </div>
  )
}

export function BattlesView({
  playerId, battles, locked, onCreate, onJoin, onCancel,
}: {
  playerId: string
  battles: CaseBattle[]
  locked: boolean
  onCreate: (caseId: string) => void
  onJoin: (battle: CaseBattle) => void
  onCancel: (battle: CaseBattle) => void
}) {
  const [caseId, setCaseId] = useState(CASES[0]?.id ?? '')
  const box = CASES.find((c) => c.id === caseId) ?? CASES[0]
  const open = battles.filter((b) => b.status === 'open')
  const recent = battles.filter((b) => b.status === 'completed').slice(0, 20)
  return (
    <section className="cs-section" data-testid="battles-view">
      <div className="cs-section-head"><h2>Case Battles</h2><span className="cs-muted">{open.length} open</span></div>
      <div className="sm-list-form">
        <strong>Create Battle</strong>
        <select aria-label="Battle case" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
          {CASES.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.price} SC</option>)}
        </select>
        <button type="button" className="cs-btn primary" disabled={locked || !box} onClick={() => onCreate(box.id)}>Create battle · {box?.price} SC</button>
      </div>
      <h3>Open battles</h3>
      {open.length === 0 ? <p className="cs-empty">No open battles.</p> : open.map((battle) => {
        const picked = CASES.find((c) => c.id === battle.caseId)
        const mine = battle.creatorId === playerId
        return (
          <article key={battle.id} className="sm-trade" data-testid="open-battle">
            <strong>{playerName(battle.creatorId)}</strong>
            <span>{picked?.name ?? battle.caseId} · {battle.price} SC</span>
            {mine
              ? <button type="button" className="cs-btn small" disabled={locked} onClick={() => onCancel(battle)}>Cancel</button>
              : <button type="button" className="cs-btn small primary" disabled={locked} onClick={() => onJoin(battle)}>Join & Battle</button>}
          </article>
        )
      })}
      <h3>Recent battles</h3>
      {recent.length === 0 ? <p className="cs-empty">No finished battles yet.</p> : recent.map((battle) => (
        <article key={battle.id} className="cs-battle-result" data-testid="recent-battle">
          <div className="cs-battle-side">
            <strong>{playerName(battle.creatorId)}{battle.winnerId === battle.creatorId ? ' 👑' : ''}</strong>
            <RollCard roll={battle.creatorRoll} label={(battle.creatorValue ?? 0).toLocaleString() + ' SC'} />
          </div>
          <div className="cs-battle-side">
            <strong>{playerName(battle.challengerId ?? '')}{battle.winnerId === battle.challengerId ? ' 👑' : ''}</strong>
            <RollCard roll={battle.challengerRoll} label={(battle.challengerValue ?? 0).toLocaleString() + ' SC'} />
          </div>
        </article>
      ))}
    </section>
  )
}

export function CollectionsView({ inventory }: { inventory: InventoryItem[] }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState('')
  const owned = useMemo(() => new Set(inventory.map((item) => skinById(item.skinId)?.id ?? item.skinId)), [inventory])
  const groups = useMemo(() => {
    const map = new Map<string, ReturnType<typeof skinById>[]>()
    return map
  }, [])
  void groups
  const collections = useMemo(() => {
    const map = new Map<string, NonNullable<ReturnType<typeof skinById>>[]>()
    // catalog skins via cases isn't imported as list; use inventory skin lookup is insufficient.
    return map
  }, [])
  void collections
  return <CollectionsInner inventory={inventory} owned={owned} query={query} setQuery={setQuery} open={open} setOpen={setOpen} />
}


function CollectionsInner({ inventory, owned, query, setQuery, open, setOpen }: {
  inventory: InventoryItem[]
  owned: Set<string>
  query: string
  setQuery: (v: string) => void
  open: string
  setOpen: (v: string) => void
}) {
  void inventory
  const rows = useMemo(() => {
    const map = new Map<string, typeof catalog.skins>()
    for (const skin of catalog.skins) {
      if (skin.id === 'joe-milton' || skin.rarity === 'standard') continue
      const list = map.get(skin.collection) ?? []
      list.push(skin)
      map.set(skin.collection, list)
    }
    const q = query.trim().toLowerCase()
    return [...map.entries()]
      .map(([name, skins]) => ({ name, skins, have: skins.filter((s) => owned.has(s.id)).length }))
      .filter((row) => !q || row.name.toLowerCase().includes(q))
      .sort((a, b) => (b.have / b.skins.length) - (a.have / a.skins.length) || b.have - a.have || a.name.localeCompare(b.name))
  }, [owned, query])
  return (
    <section className="cs-section" data-testid="collections-view">
      <div className="cs-section-head"><h2>Collections</h2><span className="cs-muted">{rows.length} bundles</span></div>
      <input className="cs-filter-input" type="search" placeholder="Search collections…" aria-label="Search collections" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="cs-collection-list">
        {rows.map((row) => (
          <article key={row.name} className="cs-collection">
            <button type="button" className="cs-collection-head" onClick={() => setOpen(open === row.name ? '' : row.name)}>
              <strong>{row.name}</strong>
              <span>{row.have}/{row.skins.length}{row.have === row.skins.length ? ' · SET COMPLETE' : ''}</span>
            </button>
            {open === row.name && (
              <div className="cs-skin-grid">
                {row.skins.map((skin) => (
                  <article key={skin.id} className={'cs-skin' + (owned.has(skin.id) ? '' : ' missing')} style={{ '--rarity': rarityOf(skin).color } as CSSProperties}>
                    <SkinArt skin={skin} />
                    <span className="cs-rarity">{owned.has(skin.id) ? 'Owned' : 'Missing'}</span>
                    <strong>{skin.name}</strong>
                  </article>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}

export function showcaseBadges(inventory: InventoryItem[]) {
  const badges: string[] = []
  const owned = new Set<string>()
  let knife = false
  let trak = false
  for (const item of inventory) {
    const skin = skinById(item.skinId)
    if (!skin) continue
    owned.add(skin.id)
    if (skin.weaponType === 'Melee' && skin.rarity === 'exclusive') knife = true
    if (item.stackTrak) trak = true
  }
  if (knife) badges.push('GOLD KNIFE')
  if (trak) badges.push('STACKTRAK')
  const groups = new Map<string, string[]>()
  for (const skin of catalog.skins) {
    if (skin.id === 'joe-milton' || skin.rarity === 'standard') continue
    const list = groups.get(skin.collection) ?? []
    list.push(skin.id)
    groups.set(skin.collection, list)
  }
  for (const [name, ids] of groups) {
    if (ids.length && ids.every((id) => owned.has(id))) badges.push('SET COMPLETE · ' + name)
  }
  return badges
}
