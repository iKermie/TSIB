import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { BANK_ROSTER } from '../stackmarketBank'
import { CaseArt, PinDialog, SkinArt } from '../components/CaseUI'
import { clearCasesSession } from '../lib/cases'
import { SessionActions } from '../components/RememberBrowser'
import { CasesLeaderboard } from '../components/CasesLeaderboard'
import { WageredBanner } from '../components/WageredBanner'
import { SkinMarketView, TradesView } from '../components/SkinMarket'
import { InventorySortBar } from '../components/InventorySortBar'
import { sortInventory, useInvSort } from '../lib/inventorySort'
import { EMPTY_INV_FILTER, effectiveInvFilter, filterInventory, invFilterOptions, useInvFilter } from '../lib/inventoryFilter'
import { InventoryFilterBar, InventoryFilterEmpty } from '../components/InventoryFilterBar'
import { BattlesView, BigPullTicker, CollectionsView, StackTrakBadge, TradeUpView, quicksellOf } from '../components/FeaturePanels'
import {
  CASES, EMPTY, MAX_INVENTORY, MAX_SHOWCASE, RARITIES, RARITY_KEYS,
  caseAction, caseOdds, caseSkins, errorText, newRequestId, playerNameFor,
  rarityOf, rollVisual, skinById, useCases, variantOf,
  type InventoryItem, type MarketListing, type Rarity, type Skin, type VisualRoll,
} from '../lib/cases'


function displayOdds(odds: Record<string, number>) {
  const shown: Record<string, number> = {}
  for (const key of ['standard', 'select', 'deluxe', 'premium', 'ultra', 'exclusive', 'knife']) {
    let pct = odds[key] ?? 0
    if (key === 'select') pct += odds.bpSelect ?? 0
    if (key === 'deluxe') pct += odds.bpDeluxe ?? 0
    if (pct > 0) shown[key] = Math.round(pct)
  }
  const keys = Object.keys(shown)
  const sum = keys.reduce((total, key) => total + shown[key], 0)
  if (keys.length && sum !== 100) {
    const biggest = keys.reduce((best, key) => shown[key] > shown[best] ? key : best, keys[0])
    shown[biggest] += 100 - sum
  }
  return shown
}

const WIN_INDEX = 42
const REEL_LENGTH = 50
const PAGE_SIZE = 48

type Spin = { playerId: string; item: InventoryItem; reel: VisualRoll[]; done: boolean }
type PendingAuth = { playerId: string; reason: string; run: () => void }

function shortVariantLabel(name: string, idx: number) {
  if (idx === 0) return 'Default'
  const cleaned = name.replace(/^Variant\s+\d+\s+/i, '').trim()
  return cleaned || name
}

function Reel({ spin, onDone }: { spin: Spin; onDone: () => void }) {
  const viewport = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const animation = useRef<Animation | null>(null)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useLayoutEffect(() => {
    const v = viewport.current, t = track.current
    if (!v || !t) return
    let finished = false
    const position = (index: number) => {
      const el = t.children[index] as HTMLElement | undefined
      if (!el) return 0
      return v.clientWidth / 2 - (el.offsetLeft + el.offsetWidth / 2)
    }
    const settle = () => {
      t.style.transform = 'translate3d(' + position(WIN_INDEX) + 'px,0,0)'
    }
    const finish = () => {
      if (finished) return
      finished = true
      settle()
      if (animation.current) {
        animation.current.onfinish = null
        animation.current.cancel()
        animation.current = null
      }
      doneRef.current()
    }
    if (spin.done) {
      settle()
    } else {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const start = position(2)
      const end = position(WIN_INDEX)
      t.style.transform = 'translate3d(' + start + 'px,0,0)'
      const a = t.animate(
        [{ transform: 'translate3d(' + start + 'px,0,0)' }, { transform: 'translate3d(' + end + 'px,0,0)' }],
        { duration: reduced ? 1200 : 5800, easing: 'cubic-bezier(.12,.72,.16,1)', fill: 'forwards' },
      )
      animation.current = a
      a.onfinish = finish
    }
    const resize = () => {
      if (finished || spin.done) settle()
      else finish()
    }
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      if (animation.current) {
        animation.current.onfinish = null
        animation.current.cancel()
        animation.current = null
      }
    }
    // A reel is created for one specific drop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin.item.id])

  return (
    <div className="cs-reel-wrap">
      <div className="cs-reel" ref={viewport} data-testid="case-reel" data-state={spin.done ? 'done' : 'spinning'} aria-label="Case opening reel">
        <div className="cs-reel-marker" aria-hidden="true" />
        <div className="cs-reel-track" ref={track}>
          {spin.reel.map((slot, i) => (
            <div key={i} className={'cs-reel-item' + (spin.done && i === WIN_INDEX ? ' winner' : '')}
              data-index={i} data-skin={slot.skin.id} data-variant={slot.variant.id}
              style={{ '--rarity': rarityOf(slot.skin).color } as CSSProperties}>
              <SkinArt skin={slot.skin} variant={slot.variant} compact eager />
              <strong>{slot.skin.name}</strong>
              <span>{slot.skin.variants.length > 1 ? slot.variant.name : slot.skin.weapon}</span>
            </div>
          ))}
        </div>
      </div>
      {!spin.done && (
        <div className="cs-reel-status">
          <span role="status">Opening…</span>
          <button type="button" className="cs-btn small" onClick={() => animation.current?.finish()}>Skip animation</button>
        </div>
      )}
    </div>
  )
}

function CatalogSkinCard({ skin }: { skin: Skin }) {
  const [vIdx, setVIdx] = useState(0)
  const active = skin.variants[vIdx] ?? skin.variants[0]
  const rarity = rarityOf(skin)
  const multi = skin.variants.length > 1

  return (
    <article className="cs-skin" data-skin-id={skin.id} data-variant-id={active.id} style={{ '--rarity': rarity.color } as CSSProperties}>
      <SkinArt skin={skin} variant={active} />
      <div className="cs-skin-copy">
        <div className="cs-skin-meta">
          <span className="cs-rarity">{rarity.label}</span>
          {skin.battlePass && <span className="cs-bp-badge">BP</span>}
          {multi && <span className="cs-variant-count">{skin.variants.length} variants</span>}
        </div>
        <strong>{skin.name}</strong>
        <span className="cs-muted">{skin.weapon}{multi ? ' · ' + active.name : ''}</span>
        {multi && (
          <div className="cs-variants" role="group" aria-label={skin.name + ' variants'}>
            {skin.variants.map((v, idx) => (
              <button
                key={v.id}
                type="button"
                className={'cs-variant-pill' + (idx === vIdx ? ' active' : '')}
                aria-pressed={idx === vIdx}
                title={v.name}
                onClick={() => setVIdx(idx)}
              >
                {shortVariantLabel(v.name, idx)}
              </button>
            ))}
          </div>
        )}
        <span className="cs-value">Quicksell {skin.value.toLocaleString()} SC</span>
      </div>
    </article>
  )
}

export function Cases({ initialPlayer, onOpenPlayer }: { initialPlayer?: string | null; onOpenPlayer: (name: string) => void }) {
  const data = useCases()
  const [picked, setPicked] = useState<string>(() =>
    initialPlayer && BANK_ROSTER.some((p) => p.id === initialPlayer) ? initialPlayer : 'kermie')
  const [manual, setManual] = useState(Boolean(initialPlayer && BANK_ROSTER.some((p) => p.id === initialPlayer)))
  const [caseId, setCaseId] = useState(CASES[0].id)
  const [caseQuery, setCaseQuery] = useState('')
  const [caseShelf, setCaseShelf] = useState<'all' | 'featured' | 'low' | 'deluxe' | 'premium' | 'high'>('all')
  const [spin, setSpin] = useState<Spin | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [auth, setAuth] = useState<PendingAuth | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [rarityFilter, setRarityFilter] = useState<string>('all')
  const [weaponFilter, setWeaponFilter] = useState<string>('all')
  const [variantsOnly, setVariantsOnly] = useState(false)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [casesView, setCasesView] = useState<'cases' | 'market' | 'trades' | 'inventory' | 'battles' | 'tradeup' | 'collections'>('cases')
  const [listPrices, setListPrices] = useState<Record<string, string>>({})
  const stage = useRef<HTMLElement>(null)
  const [invSort, setInvSort] = useInvSort(picked)
  const [invFilter, setInvFilter] = useInvFilter(picked)

  useEffect(() => {
    if (!manual && data.session) setPicked(data.session)
  }, [data.session, manual])

  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [caseId, search, rarityFilter, weaponFilter, variantsOnly])

  const box = CASES.find((c) => c.id === caseId) ?? CASES[0]
  const odds = caseOdds(box)
  const account = data.accounts[picked]
  const collection = data.cases[picked] ?? EMPTY
  const spinning = Boolean(spin && !spin.done)
  const locked = busy || spinning
  const drop = spin?.done ? collection.inventory.find((i) => i.id === spin.item.id) : undefined
  const dropSkin = drop ? skinById(drop.skinId) : undefined
  const dropVariant = drop && dropSkin ? variantOf(dropSkin, drop.variantId) : undefined
  const name = playerNameFor(picked)

  const poolSkins = useMemo(() => [...caseSkins(box.id)].reverse().filter((skin) => skin.id !== 'joe-milton' && skin.rarity !== 'standard'), [box.id])
  const weapons = useMemo(() => [...new Set(poolSkins.map((s) => s.weapon))].sort(), [poolSkins])
  const filteredSkins = useMemo(() => {
    const q = search.trim().toLowerCase()
    return poolSkins.filter((s) => {
      if (rarityFilter !== 'all' && s.rarity !== rarityFilter) return false
      if (weaponFilter !== 'all' && s.weapon !== weaponFilter) return false
      if (variantsOnly && s.variants.length <= 1) return false
      if (!q) return true
      return (
        s.name.toLowerCase().includes(q) ||
        s.collection.toLowerCase().includes(q) ||
        s.weapon.toLowerCase().includes(q) ||
        s.variants.some((v) => v.name.toLowerCase().includes(q))
      )
    })
  }, [poolSkins, search, rarityFilter, weaponFilter, variantsOnly])

  function authorized(run: () => void, reason: string, requirePin = false) {
    setError('')
    if (!requirePin && data.session === picked) run()
    else setAuth({ playerId: picked, reason, run })
  }

  async function mutate(playerId: string, body: Record<string, unknown>, success: (d: Record<string, any>) => void) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    setNotice('')
    const r = await caseAction(playerId, body)
    busyRef.current = false
    setBusy(false)
    if (!r.ok) {
      setError(r.status === 401 ? 'Unlock ' + playerNameFor(playerId) + ' with your PIN and try again.' : errorText(r))
      return
    }
    success(r.data)
  }

  function openCase() {
    const playerId = picked
    const selected = box
    authorized(() => {
      void mutate(playerId, { action: 'case_open', caseId: selected.id, requestId: newRequestId() }, (d) => {
        const item = d.item as InventoryItem | null
        const skin = item ? skinById(item.skinId) : undefined
        if (!item || !skin) {
          setError('This opening was already processed. Check your inventory.')
          return
        }
        const winVariant = variantOf(skin, item.variantId)
        const reel = Array.from({ length: REEL_LENGTH }, (_, i) => {
          if (i === WIN_INDEX) return { skin, variant: winVariant }
          let visual = rollVisual(selected.id)
          for (let n = 0; n < 8 && ((visual.skin.id === 'joe-milton' && skin.id !== 'joe-milton') || visual.skin.rarity === 'standard'); n++) visual = rollVisual(selected.id)
          return visual
        })
        setSpin({ playerId, item, reel, done: false })
        stage.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    }, 'Enter ' + name + '’s PIN to open ' + box.name + ' for ' + box.price + ' SC.')
  }

  function sell(item: InventoryItem) {
    const playerId = picked
    const skin = skinById(item.skinId)
    if (!skin) return
    const variant = variantOf(skin, item.variantId)
    const label = skin.variants.length > 1 && variant.name !== 'Default' ? skin.name + ' (' + variant.name + ')' : skin.name
    authorized(() => {
      void mutate(playerId, { action: 'case_sell', itemId: item.id }, (d) => {
        setNotice('Sold ' + label + ' for ' + Number(d.payout).toLocaleString() + ' SC.')
        setSpin((s) => s?.item.id === item.id ? null : s)
      })
    }, 'Enter ' + name + '’s PIN to quicksell ' + label + '.')
  }

  function showcase(item: InventoryItem) {
    const playerId = picked
    const skin = skinById(item.skinId)
    if (!skin) return
    const variant = variantOf(skin, item.variantId)
    const label = skin.variants.length > 1 && variant.name !== 'Default' ? skin.name + ' (' + variant.name + ')' : skin.name
    // Only the signed-in profile owner can place a skin on that Showcase.
    authorized(() => {
      void mutate(playerId, { action: 'showcase_add', type: 'skin', itemId: item.id }, () => {
        setNotice(label + ' is now on ' + playerNameFor(playerId) + '’s Showcase.')
        setSpin((s) => s?.item.id === item.id ? null : s)
      })
    }, 'Enter ' + name + '’s PIN to put ' + label + ' on ' + name + '’s Showcase.')
  }

  function keep(item: InventoryItem) {
    const playerId = picked
    authorized(() => {
      void mutate(playerId, { action: 'case_keep', itemId: item.id }, () => {
        setSpin(null)
        setNotice('Skin saved to ' + playerNameFor(playerId) + '’s inventory.')
      })
    }, 'Enter ' + name + '’s PIN to keep this skin.')
  }

  const ownedInventory = collection.inventory.filter((i) => !(spinning && spin?.item.id === i.id))
  const filterOptions = invFilterOptions(ownedInventory)
  const appliedFilter = effectiveInvFilter(invFilter, filterOptions)
  const visibleInventory = sortInventory(filterInventory(ownedInventory, appliedFilter), invSort)
  const clearInvFilters = () => setInvFilter(EMPTY_INV_FILTER)
  const isShown = (id: string) => collection.showcase.some((e) => e.type === 'skin' && e.itemId === id)
  const totalSkinsAllCases = new Set(CASES.flatMap((c) => c.skins).filter((id) => id !== 'joe-milton' && skinById(id)?.rarity !== 'standard')).size
  const isGoldKnife = (skin: Skin) => skin.weaponType === 'Melee' && skin.rarity === 'exclusive'
  const knifeOdds = Number((odds as Record<string, number>).knife ?? 0)
  const shownOdds = displayOdds(odds as Record<string, number>)
  const shelfCases = CASES.filter((c) => {
    if (caseShelf === 'featured' && !c.featured) return false
    if (caseShelf !== 'all' && caseShelf !== 'featured' && c.tier !== caseShelf) return false
    const q = caseQuery.trim().toLowerCase()
    if (!q) return true
    return c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q) || (c.bundles ?? []).some((b) => b.toLowerCase().includes(q))
  })
  const knifeSkins = poolSkins.filter(isGoldKnife)
  const gunSkins = filteredSkins.filter((skin) => !isGoldKnife(skin) && skin.id !== 'joe-milton')

  return (
    <div className="cs-page" data-testid="cases-page">
      <WageredBanner />
      <section className="cs-hero">
        <div>
          <div className="kicker">All {totalSkinsAllCases.toLocaleString()} VALORANT skins · Real variants · Play money only</div>
          <h1>Cases</h1>
          <p className="cs-muted">Open cases with StackCash. Every real Valorant skin and chroma variant is in the pool. Quicksell drops or pin them to your profile Showcase.</p>
        </div>
        <div className="cs-wallet">
          <label className="cs-label" htmlFor="cs-player">Opening as</label>
          <select id="cs-player" value={picked} disabled={locked}
            onChange={(e) => { setManual(true); setPicked(e.target.value); setSpin(null); setError(''); setNotice('') }}>
            {BANK_ROSTER.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <div className="cs-balance" data-testid="cases-balance">{account ? account.cash.toLocaleString() : '—'} <small>SC</small></div>
          {data.session === picked && (
            <div className="sb-signed" data-testid="cases-signed-in">
              <span className="cs-muted">Signed in</span>
              <SessionActions playerId={picked} disabled={locked} onSignedOut={clearCasesSession} />
            </div>
          )}
          <button type="button" className="cs-link" disabled={locked} onClick={() => onOpenPlayer(name)}>View {name}’s Showcase →</button>
        </div>
      </section>

      <BigPullTicker pulls={data.bigPulls ?? []} />

      <div className="cs-layout">
        <CasesLeaderboard
          cases={data.cases}
          loaded={data.loaded}
          activePlayerId={picked}
          onOpenPlayer={onOpenPlayer}
        />
        <div className="cs-main">
      <div className="cs-view-switch" role="tablist" aria-label="Cases views" data-testid="cases-view-switch">
        {([
          ['cases', 'Cases'],
          ['battles', 'Battles'],
          ['tradeup', 'Trade-Up'],
          ['market', 'Market (' + data.skinMarket.length + ')'],
          ['trades', 'Trades (' + data.skinTrades.filter((t) => t.status === 'pending' && t.toId === picked).length + ')'],
          ['inventory', 'Inventory'],
          ['collections', 'Collections'],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={casesView === id} className={'cs-btn' + (casesView === id ? ' active' : '')} data-testid={'view-' + id} onClick={() => setCasesView(id)}>{label}</button>
        ))}
      </div>

      {data.error && <p className="cs-error" role="alert">{data.error}</p>}
      {error && <p className="cs-error" role="alert">{error}</p>}
      {notice && <div className="cs-notice" role="status"><span>{notice}</span><button type="button" className="cs-link" onClick={() => onOpenPlayer(name)}>View Showcase →</button></div>}

      <section className="cs-section cs-picker" data-testid="case-picker" hidden={casesView !== 'cases'}>
        <div className="cs-section-head">
          <h2>Choose a case</h2>
          <span className="cs-muted">{CASES.length} themed cases · {totalSkinsAllCases.toLocaleString()} skins</span>
        </div>
        <div className="cs-picker-tools">
          <input
            type="search"
            className="cs-filter-input"
            placeholder="Search cases or bundles…"
            aria-label="Search cases"
            value={caseQuery}
            onChange={(e) => setCaseQuery(e.target.value)}
          />
          <div className="cs-shelf-filters" role="group" aria-label="Filter cases">
            {([
              ['all', 'All'],
              ['featured', 'Featured'],
              ['low', 'Select'],
              ['deluxe', 'Deluxe'],
              ['premium', 'Premium'],
              ['high', 'High roller'],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" className={'cs-btn small' + (caseShelf === id ? ' active' : '')} aria-pressed={caseShelf === id} onClick={() => setCaseShelf(id)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="cs-case-shelf" data-testid="case-shelf">
          {shelfCases.map((c) => {
            const cover = skinById(c.knifeSkinId) ?? skinById(c.coverSkinId)
            const inspect = () => {
              setCaseId(c.id)
              setSpin(null)
              requestAnimationFrame(() => document.querySelector('[data-testid="case-contents"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
            }
            return (
              <div key={c.id} className={'cs-case cs-case-tile' + (c.id === caseId ? ' selected' : '')}
                style={{ '--case': c.color } as CSSProperties} data-testid={'case-' + c.id}>
                <button type="button" className="cs-case-pick" aria-pressed={c.id === caseId}
                  disabled={locked || Boolean(drop)} onClick={inspect}>
                  {c.featured && <span className="cs-featured">Featured</span>}
                  {cover ? <SkinArt skin={cover} compact /> : <CaseArt color={c.color} />}
                  <strong>{c.name}</strong>
                  <span className="cs-muted cs-bundles">{(c.bundles ?? []).slice(0, 3).join(' · ')}</span>
                  <span className="cs-case-meta">{c.gunCount} skins · {c.knifeCount} knives</span>
                  <b className="cs-price">{c.price} SC</b>
                </button>
                <button type="button" className="cs-view-contents" data-testid={'view-contents-' + c.id}
                  disabled={locked || Boolean(drop)} onClick={inspect}>
                  View contents
                </button>
              </div>
            )
          })}
          {shelfCases.length === 0 && <p className="cs-empty">No cases match that search.</p>}
        </div>
      </section>

      <section className="cs-stage" ref={stage} hidden={casesView !== 'cases'} style={{ '--case': box.color } as CSSProperties}>
        <div className="cs-stage-head">
          <div><div className="kicker">Selected case</div><h2>{box.name}</h2></div>
          <span className="cs-price">{box.price} SC</span>
        </div>

        {spin ? (
          <Reel key={spin.item.id} spin={spin} onDone={() => setSpin((s) => s ? { ...s, done: true } : s)} />
        ) : (
          <div className="cs-idle">
            <CaseArt color={box.color} />
            <div><h3>{box.skins.filter((id) => id !== 'joe-milton' && skinById(id)?.rarity !== 'standard').length.toLocaleString()} possible skins</h3><p className="cs-muted">{box.description}</p></div>
          </div>
        )}

        {drop && dropSkin && dropVariant && (
          <div className="cs-drop" data-testid="case-drop" style={{ '--rarity': rarityOf(dropSkin).color } as CSSProperties} aria-live="polite">
            <SkinArt skin={dropSkin} variant={dropVariant} eager />
            <div className="cs-drop-copy">
              <div className="cs-rarity">{rarityOf(dropSkin).label}</div>
              <StackTrakBadge on={drop?.stackTrak} />
              <h2>{dropSkin.name}</h2>
              <p className="cs-muted">
                {dropSkin.weapon}
                {dropSkin.variants.length > 1 ? ' · ' + dropVariant.name : ''}
                {' · ' + name}
              </p>
              <div className="cs-actions">
                <button type="button" className="cs-btn gold" disabled={locked} onClick={() => sell(drop)}>Quicksell · {quicksellOf(dropSkin.value, drop?.stackTrak).toLocaleString()} SC</button>
                <button type="button" className="cs-btn primary" disabled={locked || collection.showcase.length >= MAX_SHOWCASE} onClick={() => showcase(drop)}>Put on Showcase</button>
                <button type="button" className="cs-btn" disabled={locked} onClick={() => keep(drop)}>Keep in inventory</button>
              </div>
            </div>
          </div>
        )}

        <div className="cs-open-row">
          <button type="button" className="cs-btn primary cs-open" data-testid="open-case"
            disabled={locked || Boolean(drop) || !data.loaded || !account || Boolean(data.error) || account.cash < box.price || collection.inventory.length >= MAX_INVENTORY}
            onClick={openCase}>
            {busy && !spin ? 'Please wait…' : spinning ? 'Opening…' : 'Open case · ' + box.price + ' SC'}
          </button>
          {account && account.cash < box.price && <span className="cs-muted">Not enough StackCash for this case.</span>}
          {collection.inventory.length >= MAX_INVENTORY && <span className="cs-muted">Inventory full. Quicksell a skin to make room.</span>}
          {drop && <span className="cs-muted">Choose what to do with your drop.</span>}
        </div>
      </section>



      {casesView === 'market' && (
        <SkinMarketView
          playerId={picked}
          listings={data.skinMarket}
          sales={data.recentSkinSales}
          inventory={collection.inventory}
          collections={data.cases}
          locked={locked}
          onBuy={(listing: MarketListing) => authorized(() => {
            void mutate(picked, { action: 'buy_skin_listing', listingId: listing.id }, () => setNotice('Bought a skin from the Skin Market.'))
          }, 'Enter ' + name + '’s PIN to buy this skin.')}
          onCancel={(listing: MarketListing) => authorized(() => {
            void mutate(picked, { action: 'cancel_skin_listing', listingId: listing.id }, () => setNotice('Listing canceled.'))
          }, 'Enter ' + name + '’s PIN to cancel this listing.')}
          onList={(item, price) => authorized(() => {
            void mutate(picked, { action: 'list_skin', itemId: item.id, price }, () => setNotice('Skin listed on the Skin Market.'))
          }, 'Enter ' + name + '’s PIN to list this skin.')}
        />
      )}
      {casesView === 'trades' && (
        <TradesView
          playerId={picked}
          trades={data.skinTrades}
          collections={data.cases}
          listings={data.skinMarket}
          locked={locked}
          onPropose={(payload) => authorized(() => {
            void mutate(picked, { action: 'propose_skin_trade', ...payload }, () => setNotice('Trade offer sent.'))
          }, 'Enter ' + name + '’s PIN to propose this trade.')}
          onAccept={(trade) => authorized(() => {
            void mutate(picked, { action: 'accept_skin_trade', tradeId: trade.id }, () => setNotice('Trade accepted.'))
          }, 'Enter ' + name + '’s PIN to accept this trade.')}
          onDecline={(trade) => authorized(() => {
            void mutate(picked, { action: 'decline_skin_trade', tradeId: trade.id }, () => setNotice('Trade declined.'))
          }, 'Enter ' + name + '’s PIN to decline this trade.')}
          onCancel={(trade) => authorized(() => {
            void mutate(picked, { action: 'cancel_skin_trade', tradeId: trade.id }, () => setNotice('Trade canceled.'))
          }, 'Enter ' + name + '’s PIN to cancel this trade.')}
        />
      )}


      {casesView === 'battles' && (
        <BattlesView
          playerId={picked}
          battles={data.caseBattles ?? []}
          locked={locked}
          onCreate={(caseId) => authorized(() => { void mutate(picked, { action: 'battle_create', caseId }, () => setNotice('Battle created.')) }, 'Enter ' + name + '’s PIN to create a battle.')}
          onJoin={(battle) => authorized(() => { void mutate(picked, { action: 'battle_join', battleId: battle.id }, () => setNotice('Battle finished.')) }, 'Enter ' + name + '’s PIN to join this battle.')}
          onCancel={(battle) => authorized(() => { void mutate(picked, { action: 'battle_cancel', battleId: battle.id }, () => setNotice('Battle canceled.')) }, 'Enter ' + name + '’s PIN to cancel this battle.')}
        />
      )}
      {casesView === 'tradeup' && (
        <TradeUpView
          inventory={collection.inventory}
          sortPref={invSort}
          onSortChange={setInvSort}
          filter={invFilter}
          onFilterChange={setInvFilter}
          showcase={collection.showcase}
          loadout={collection.loadout}
          listings={data.skinMarket}
          locked={locked}
          onExecute={(itemIds) => authorized(() => {
            void mutate(picked, { action: 'trade_up', itemIds }, (d) => {
              const item = d.item as InventoryItem | null
              const skin = item ? skinById(item.skinId) : undefined
              if (!item || !skin) { setNotice('Trade-up finished. Check your inventory.'); return }
              const winVariant = variantOf(skin, item.variantId)
              const reel = Array.from({ length: REEL_LENGTH }, (_, i) => i === WIN_INDEX ? { skin, variant: winVariant } : rollVisual(box.id))
              setSpin({ playerId: picked, item, reel, done: true })
              setCasesView('cases')
              setNotice('Trade-up complete.')
            })
          }, 'Enter ' + name + '’s PIN to trade up.')}
        />
      )}
      {casesView === 'collections' && <CollectionsView inventory={collection.inventory} />}

      <section className="cs-section" data-testid="cases-inventory" hidden={casesView !== 'inventory'}>
        <div className="cs-section-head">
          <h2>{name}’s inventory</h2>
          <span className="cs-muted">{ownedInventory.length} / {MAX_INVENTORY} skins</span>
        </div>
        {ownedInventory.length > 1 && <InventoryFilterBar idPrefix="inventory" filter={invFilter} applied={appliedFilter} options={filterOptions}
          onChange={setInvFilter} onClear={clearInvFilters} shown={visibleInventory.length} total={ownedInventory.length}
          sort={<InventorySortBar pref={invSort} onChange={setInvSort} idPrefix="inventory" />} />}
        {ownedInventory.length > 0 && visibleInventory.length === 0 ? <InventoryFilterEmpty idPrefix="inventory" query={appliedFilter.q} onClear={clearInvFilters} /> :
        visibleInventory.length === 0 ? <p className="cs-empty">{data.loaded ? 'No skins yet. Open a case to get your first one.' : 'Loading inventory…'}</p> : (
          <div className="cs-skin-grid">
            {visibleInventory.map((item) => {
              const skin = skinById(item.skinId)
              if (!skin) return null
              const variant = variantOf(skin, item.variantId)
              const shown = isShown(item.id)
              const listedHere = data.skinMarket.find((row) => row.itemId === item.id && row.sellerId === picked)
              return (
                <article className="cs-skin" key={item.id} data-testid="inventory-item" data-item={item.id} style={{ '--rarity': rarityOf(skin).color } as CSSProperties}>
                  <SkinArt skin={skin} variant={variant} />
                  <div className="cs-skin-copy">
                    <span className="cs-rarity">{rarityOf(skin).label}</span>
                    <StackTrakBadge on={item.stackTrak} />
                    <strong>{skin.name}</strong>
                    <span className="cs-muted">{skin.weapon}{skin.variants.length > 1 ? ' · ' + variant.name : ''}</span>
                    {listedHere && <span className="sm-listed">LISTED · {listedHere.price.toLocaleString()} SC</span>}
                    <div className="cs-card-actions">
                      <button type="button" className="cs-btn small gold" disabled={locked || Boolean(listedHere)} onClick={() => sell(item)}>Quicksell · {quicksellOf(skin.value, item.stackTrak).toLocaleString()} SC</button>
                      <button type="button" className="cs-btn small" disabled={locked || Boolean(listedHere) || shown || collection.showcase.length >= MAX_SHOWCASE} onClick={() => showcase(item)}>{shown ? 'On Showcase' : 'Put on Showcase'}</button>
                      {listedHere ? (
                        <button type="button" className="cs-btn small" disabled={locked} onClick={() => authorized(() => { void mutate(picked, { action: 'cancel_skin_listing', listingId: listedHere.id }, () => setNotice('Listing canceled.')) }, 'Enter ' + name + '’s PIN to cancel this listing.')}>Cancel listing</button>
                      ) : (
                        <>
                          <input className="sm-price-input" aria-label={'Asking price for ' + skin.name} inputMode="numeric" placeholder="Price SC" value={listPrices[item.id] ?? ''} onChange={(e) => setListPrices((prev) => ({ ...prev, [item.id]: e.target.value.replace(/[^0-9]/g, '') }))} />
                          <button type="button" className="cs-btn small" disabled={locked || !listPrices[item.id]} onClick={() => authorized(() => { void mutate(picked, { action: 'list_skin', itemId: item.id, price: Number(listPrices[item.id]) }, () => setNotice('Skin listed on the Skin Market.')) }, 'Enter ' + name + '’s PIN to list this skin.')}>List</button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section className="cs-section" data-testid="case-contents" hidden={casesView !== 'cases'}>
        <div className="cs-section-head">
          <h2>{box.name} contents</h2>
          <span className="cs-muted">Showing {Math.min(visibleCount, gunSkins.length).toLocaleString()} of {gunSkins.length.toLocaleString()} skins · {knifeSkins.length} gold knives</span>
        </div>
        <div className="cs-odds">
          {RARITY_KEYS.map((key) => {
            if (key === 'mythic') return null
            const r = RARITIES[key]
            const pct = shownOdds[key] ?? 0
            if (!pct) return null
            const label = key === 'exclusive' ? 'Exclusive skins' : r.label
            return <span key={key} style={{ '--rarity': r.color } as CSSProperties}><i />{label} {pct}%</span>
          })}
          {knifeOdds > 0 && <span className="cs-gold-odds" style={{ '--rarity': '#e4ae39' } as CSSProperties}><i />Gold knives {shownOdds.knife ?? knifeOdds}%</span>}
        </div>
        {knifeSkins.length > 0 && (
          <div className="cs-knife-strip" data-testid="knife-strip">
            <div className="cs-knife-head">
              <strong>Rare Special Items (Knives)</strong>
              <span>{knifeOdds}% · {knifeSkins.length} gold {knifeSkins.length === 1 ? 'knife' : 'knives'}</span>
            </div>
            <div className="cs-knife-row">
              {knifeSkins.map((skin) => (
                <article key={skin.id} className="cs-knife-card" data-skin-id={skin.id}>
                  <SkinArt skin={skin} compact />
                  <strong>{skin.name}</strong>
                  <span>Quicksell {skin.value.toLocaleString()} SC</span>
                </article>
              ))}
            </div>
          </div>
        )}
        <div className="cs-contents-open">
          <button type="button" className="cs-btn primary cs-open" data-testid="open-case-contents"
            disabled={locked || Boolean(drop) || !data.loaded || !account || Boolean(data.error) || account.cash < box.price || collection.inventory.length >= MAX_INVENTORY}
            onClick={openCase}>
            {busy && !spin ? 'Please wait…' : spinning ? 'Opening…' : 'Open case · ' + box.price + ' SC'}
          </button>
        </div>
        <div className="cs-filters">
          <input
            type="search"
            className="cs-filter-input"
            placeholder="Search skin, collection, weapon, or variant…"
            aria-label="Search case contents"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="cs-filter-select" aria-label="Filter by rarity" value={rarityFilter} onChange={(e) => setRarityFilter(e.target.value)}>
            <option value="all">All rarities ({poolSkins.length})</option>
            {[...RARITY_KEYS].reverse().filter((key) => key !== 'mythic' && key !== 'standard').map((key: Rarity) => (
              <option key={key} value={key}>{RARITIES[key].label}</option>
            ))}
          </select>
          <select className="cs-filter-select" aria-label="Filter by weapon" value={weaponFilter} onChange={(e) => setWeaponFilter(e.target.value)}>
            <option value="all">All weapons ({weapons.length})</option>
            {weapons.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
          <button
            type="button"
            className={'cs-btn small cs-filter-toggle' + (variantsOnly ? ' active' : '')}
            aria-pressed={variantsOnly}
            onClick={() => setVariantsOnly((v) => !v)}
          >
            Multi-variant only
          </button>
        </div>
        {gunSkins.length === 0 && knifeSkins.length === 0 ? (
          <p className="cs-empty">No skins match those filters.</p>
        ) : (
          <>
            {(['ultra', 'premium', 'deluxe', 'select'] as const).map((tier) => {
              const group = gunSkins.filter((skin) => skin.rarity === tier)
              if (!group.length) return null
              const extra = odds as Record<string, number>
              let pct = extra[tier] ?? 0
              if (tier === 'select') pct += extra.bpSelect ?? 0
              if (tier === 'deluxe') pct += extra.bpDeluxe ?? 0
              pct = shownOdds[tier] ?? Math.round(pct)
              return (
                <div className="cs-rarity-group" key={tier} data-testid={'group-' + tier}>
                  <div className="cs-rarity-group-head" style={{ '--rarity': RARITIES[tier].color } as CSSProperties}>
                    <strong>{RARITIES[tier].label}</strong>
                    <span>{group.length} {group.length === 1 ? 'skin' : 'skins'}{pct ? ' · ' + pct + '%' : ''}</span>
                  </div>
                  <div className="cs-skin-grid">
                    {group.map((skin) => <CatalogSkinCard key={skin.id} skin={skin} />)}
                  </div>
                </div>
              )
            })}
            {gunSkins.some((skin) => !['ultra', 'premium', 'deluxe', 'select', 'standard'].includes(skin.rarity)) && (
              <div className="cs-skin-grid">
                {gunSkins.filter((skin) => !['ultra', 'premium', 'deluxe', 'select', 'standard'].includes(skin.rarity)).map((skin) => (
                  <CatalogSkinCard key={skin.id} skin={skin} />
                ))}
              </div>
            )}
          </>
        )}
      </section>

        </div>
      </div>

      {auth && (
        <PinDialog playerId={auth.playerId} claimed={Boolean(data.accounts[auth.playerId]?.claimed)} reason={auth.reason}
          onClose={() => setAuth(null)}
          onSuccess={() => { const run = auth.run; setAuth(null); run() }} />
      )}
    </div>
  )
}
