import { useMemo, useState, type CSSProperties } from 'react'
import { BANK_ROSTER } from '../stackmarketBank'
import { SkinArt } from './CaseUI'
import { StackTrakBadge, quicksellOf } from './FeaturePanels'
import {
  rarityOf, skinById, variantOf,
  type Collection, type InventoryItem, type MarketListing, type SkinSale, type SkinTrade,
} from '../lib/cases'

function playerName(id: string) {
  return BANK_ROSTER.find((p) => p.id === id)?.name ?? id
}

function SkinBits({ skinId, variantId, stackTrak }: { skinId: string; variantId?: string; stackTrak?: boolean }) {
  const skin = skinById(skinId)
  if (!skin) return <span>Unknown skin</span>
  const variant = variantOf(skin, variantId)
  return (
    <>
      <SkinArt skin={skin} variant={variant} compact />
      <div className="sm-copy">
        <span className="cs-rarity" style={{ color: rarityOf(skin).color }}>{rarityOf(skin).label}</span>
        <StackTrakBadge on={stackTrak} />
        <strong>{skin.name}</strong>
        {stackTrak && <span className="cs-stacktrak">Quicksell {quicksellOf(skin.value, true).toLocaleString()} SC</span>}
        <span className="cs-muted">{skin.weapon}{skin.variants.length > 1 ? ' · ' + variant.name : ''}</span>
      </div>
    </>
  )
}

export function SkinMarketView({
  playerId, listings, sales, inventory, collections, locked, onBuy, onCancel, onList,
}: {
  playerId: string
  listings: MarketListing[]
  sales: SkinSale[]
  inventory: InventoryItem[]
  collections: Record<string, Collection>
  locked: boolean
  onBuy: (listing: MarketListing) => void
  onCancel: (listing: MarketListing) => void
  onList: (item: InventoryItem, price: number) => void
}) {
  const [query, setQuery] = useState('')
  const [rarity, setRarity] = useState('all')
  const [listingItem, setListingItem] = useState('')
  const [price, setPrice] = useState('')
  const listedIds = new Set(listings.map((row) => row.itemId))
  const visible = listings.filter((row) => {
    const skin = skinById(row.skinId)
    if (!skin || skin.id === 'joe-milton') return true
    if (rarity !== 'all' && skin.rarity !== rarity) return false
    const q = query.trim().toLowerCase()
    if (!q) return true
    return skin.name.toLowerCase().includes(q) || skin.weapon.toLowerCase().includes(q) || playerName(row.sellerId).toLowerCase().includes(q)
  })
  const choices = inventory.filter((item) => !listedIds.has(item.id))
  const chosen = choices.find((item) => item.id === listingItem)
  const chosenSkin = chosen ? skinById(chosen.skinId) : undefined

  return (
    <section className="cs-section" data-testid="skin-market">
      <div className="cs-section-head">
        <h2>Skin Market</h2>
        <span className="cs-muted">{listings.length} active {listings.length === 1 ? 'listing' : 'listings'}</span>
      </div>
      <div className="sm-list-form" data-testid="list-skin-form">
        <strong>List a skin</strong>
        <select aria-label="Skin to list" value={listingItem} onChange={(e) => setListingItem(e.target.value)}>
          <option value="">Choose a skin from your inventory</option>
          {choices.map((item) => {
            const skin = skinById(item.skinId)
            const variant = skin ? variantOf(skin, item.variantId) : undefined
            return <option key={item.id} value={item.id}>{skin?.name ?? 'Skin'}{variant && skin && skin.variants.length > 1 ? ' · ' + variant.name : ''}</option>
          })}
        </select>
        <input aria-label="Asking price" inputMode="numeric" placeholder="Asking price SC" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))} />
        <button type="button" className="cs-btn primary" disabled={locked || !chosen || !price} onClick={() => {
          const n = Number(price)
          if (!chosen || !Number.isInteger(n)) return
          onList(chosen, n)
          setPrice('')
          setListingItem('')
        }}>List for sale</button>
        {chosenSkin && <span className="cs-muted">Quicksell floor {quicksellOf(chosenSkin.value, chosen?.stackTrak).toLocaleString()} SC</span>}
      </div>
      <div className="cs-filters">
        <input className="cs-filter-input" type="search" placeholder="Search listings…" aria-label="Search skin market" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="cs-filter-select" aria-label="Filter listings by rarity" value={rarity} onChange={(e) => setRarity(e.target.value)}>
          <option value="all">All rarities</option>
          <option value="select">Select</option>
          <option value="deluxe">Deluxe</option>
          <option value="premium">Premium</option>
          <option value="ultra">Ultra</option>
          <option value="exclusive">Exclusive</option>
        </select>
      </div>
      {visible.length === 0 ? <p className="cs-empty">No listings match.</p> : (
        <div className="sm-grid">
          {visible.map((row) => {
            const skin = skinById(row.skinId)
            const mine = row.sellerId === playerId
            return (
              <article key={row.id} className="sm-card" data-testid="market-listing" style={{ '--rarity': skin ? rarityOf(skin).color : '#b8bec8' } as CSSProperties}>
                <SkinBits skinId={row.skinId} variantId={row.variantId} stackTrak={Boolean(collections[row.sellerId]?.inventory.find((item) => item.id === row.itemId)?.stackTrak)} />
                <div className="sm-meta">
                  <span>Seller · {playerName(row.sellerId)}</span>
                  <b>{row.price.toLocaleString()} SC</b>
                </div>
                {mine ? (
                  <button type="button" className="cs-btn small" disabled={locked} onClick={() => onCancel(row)}>Cancel listing</button>
                ) : (
                  <button type="button" className="cs-btn small primary" disabled={locked} onClick={() => onBuy(row)}>Buy · {row.price.toLocaleString()} SC</button>
                )}
              </article>
            )
          })}
        </div>
      )}
      {sales.length > 0 && (
        <div className="sm-sales" data-testid="recent-sales">
          <h3>Recent sales</h3>
          <ul>
            {sales.slice(0, 8).map((sale) => (
              <li key={sale.id}>{skinById(sale.skinId)?.name ?? 'Skin'} · {playerName(sale.sellerId)} → {playerName(sale.buyerId)} · {sale.price.toLocaleString()} SC</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function TradeSkins({ skins, ownerId, collections }: { skins?: { itemId: string; skinId: string; variantId?: string }[]; ownerId?: string; collections?: Record<string, Collection> }) {
  if (!skins || skins.length === 0) return <span className="cs-muted">No skins</span>
  return (
    <div className="sm-trade-skins">
      {skins.map((row) => {
        const skin = skinById(row.skinId)
        const trak = Boolean(ownerId && collections?.[ownerId]?.inventory.find((item) => item.id === row.itemId)?.stackTrak)
        return <span key={row.itemId}>{skin?.name ?? 'Skin'}{trak ? ' · STACKTRAK' : ''}</span>
      })}
    </div>
  )
}

export function TradesView({
  playerId, trades, collections, listings, locked, onPropose, onAccept, onDecline, onCancel,
}: {
  playerId: string
  trades: SkinTrade[]
  collections: Record<string, Collection>
  listings: MarketListing[]
  locked: boolean
  onPropose: (payload: { targetId: string; offeredItemIds: string[]; requestedItemIds: string[]; offeredCash: number; requestedCash: number }) => void
  onAccept: (trade: SkinTrade) => void
  onDecline: (trade: SkinTrade) => void
  onCancel: (trade: SkinTrade) => void
}) {
  const [targetId, setTargetId] = useState(BANK_ROSTER.find((p) => p.id !== playerId)?.id ?? '')
  const [offered, setOffered] = useState<string[]>([])
  const [requested, setRequested] = useState<string[]>([])
  const [offeredCash, setOfferedCash] = useState('0')
  const [requestedCash, setRequestedCash] = useState('0')
  const listed = useMemo(() => new Set(listings.map((row) => row.itemId)), [listings])
  const mine = (collections[playerId]?.inventory ?? []).filter((item) => !listed.has(item.id))
  const theirs = (collections[targetId]?.inventory ?? []).filter((item) => !listed.has(item.id))
  const incoming = trades.filter((t) => t.status === 'pending' && t.toId === playerId)
  const outgoing = trades.filter((t) => t.status === 'pending' && t.fromId === playerId)
  const history = trades.filter((t) => t.status !== 'pending' && (t.fromId === playerId || t.toId === playerId))

  const toggle = (list: string[], id: string, set: (next: string[]) => void) => {
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  }

  const renderOffer = (trade: SkinTrade, kind: 'in' | 'out' | 'history') => (
    <article key={trade.id} className="sm-trade" data-testid={'trade-' + trade.status}>
      <strong>{playerName(trade.fromId)} → {playerName(trade.toId)}</strong>
      <span className="cs-muted">{trade.status}</span>
      <div>Offers: <TradeSkins skins={trade.offeredSkins} ownerId={trade.fromId} collections={collections} />{trade.offeredCash ? ' + ' + trade.offeredCash.toLocaleString() + ' SC' : ''}</div>
      <div>Wants: <TradeSkins skins={trade.requestedSkins} ownerId={trade.toId} collections={collections} />{trade.requestedCash ? ' + ' + trade.requestedCash.toLocaleString() + ' SC' : ''}</div>
      {kind === 'in' && (
        <div className="cs-card-actions">
          <button type="button" className="cs-btn small primary" disabled={locked} onClick={() => onAccept(trade)}>Accept</button>
          <button type="button" className="cs-btn small" disabled={locked} onClick={() => onDecline(trade)}>Decline</button>
        </div>
      )}
      {kind === 'out' && <button type="button" className="cs-btn small" disabled={locked} onClick={() => onCancel(trade)}>Cancel</button>}
    </article>
  )

  return (
    <section className="cs-section" data-testid="trades-view">
      <div className="cs-section-head">
        <h2>Trades</h2>
        <span className="cs-muted">{incoming.length} incoming</span>
      </div>
      <div className="sm-propose" data-testid="propose-trade">
        <strong>Propose trade</strong>
        <label>Trade with
          <select aria-label="Trade partner" value={targetId} onChange={(e) => { setTargetId(e.target.value); setRequested([]) }}>
            {BANK_ROSTER.filter((p) => p.id !== playerId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="sm-pick-grid">
          <div>
            <span>Your skins to offer</span>
            {mine.length === 0 ? <p className="cs-empty">No skins available.</p> : mine.map((item) => (
              <label key={item.id} className="sm-check">
                <input type="checkbox" checked={offered.includes(item.id)} onChange={() => toggle(offered, item.id, setOffered)} />
                {skinById(item.skinId)?.name ?? 'Skin'}{item.stackTrak ? ' · STACKTRAK' : ''}
              </label>
            ))}
          </div>
          <div>
            <span>Their skins to request</span>
            {theirs.length === 0 ? <p className="cs-empty">They have no skins available.</p> : theirs.map((item) => (
              <label key={item.id} className="sm-check">
                <input type="checkbox" checked={requested.includes(item.id)} onChange={() => toggle(requested, item.id, setRequested)} />
                {skinById(item.skinId)?.name ?? 'Skin'}{item.stackTrak ? ' · STACKTRAK' : ''}
              </label>
            ))}
          </div>
        </div>
        <div className="sm-cash-row">
          <label>You add SC <input aria-label="StackCash you add" inputMode="numeric" value={offeredCash} onChange={(e) => setOfferedCash(e.target.value.replace(/[^0-9]/g, ''))} /></label>
          <label>You ask SC <input aria-label="StackCash you ask" inputMode="numeric" value={requestedCash} onChange={(e) => setRequestedCash(e.target.value.replace(/[^0-9]/g, ''))} /></label>
        </div>
        <button type="button" className="cs-btn primary" disabled={locked || !targetId} onClick={() => onPropose({
          targetId,
          offeredItemIds: offered,
          requestedItemIds: requested,
          offeredCash: Number(offeredCash || 0),
          requestedCash: Number(requestedCash || 0),
        })}>Send trade offer</button>
      </div>
      <h3>Incoming offers</h3>
      {incoming.length === 0 ? <p className="cs-empty">No incoming offers.</p> : incoming.map((t) => renderOffer(t, 'in'))}
      <h3>Outgoing offers</h3>
      {outgoing.length === 0 ? <p className="cs-empty">No outgoing offers.</p> : outgoing.map((t) => renderOffer(t, 'out'))}
      <h3>Recent trade history</h3>
      {history.length === 0 ? <p className="cs-empty">No finished trades yet.</p> : history.map((t) => renderOffer(t, 'history'))}
    </section>
  )
}
