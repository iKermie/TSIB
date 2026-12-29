import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { PinDialog, RarityLabel } from '../components/CaseUI'
import { SessionActions } from '../components/RememberBrowser'
import { StackTrakBadge } from '../components/FeaturePanels'
import '../components/Loadout.css'
import {
  EMPTY,
  caseAction,
  errorText,
  playerIdFor,
  rarityOf,
  skinById,
  useCases,
  variantOf,
  type InventoryItem,
} from '../lib/cases'
import {
  ALL_LOADOUT_SLOTS,
  LOADOUT_COLUMNS,
  loadoutSlotForSkin,
  rarityPipCounts,
  standardSkinForSlot,
  type LoadoutSlotDef,
  type LoadoutSlotKey,
} from '../lib/loadout'
import { BANK_ROSTER } from '../stackmarketBank'

export function LoadoutView({
  name,
  onBack,
  onSelectPlayer,
}: {
  name: string
  onBack: () => void
  onSelectPlayer: (name: string) => void
}) {
  const data = useCases()
  const playerId = playerIdFor(name)
  const collection = (playerId && data.cases[playerId]) || EMPTY
  const loadoutMap = collection.loadout ?? (playerId ? data.accounts[playerId]?.loadout : undefined) ?? {}
  const canEdit = Boolean(playerId && data.session === playerId)

  const [activeSlot, setActiveSlot] = useState<LoadoutSlotDef | null>(null)
  const [pinOpen, setPinOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setActiveSlot(null)
    setError('')
  }, [name])

  useEffect(() => {
    if (!activeSlot) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveSlot(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeSlot])

  const invById = useMemo(() => {
    const map = new Map<string, InventoryItem>()
    for (const item of collection.inventory) map.set(item.id, item)
    return map
  }, [collection.inventory])

  const listedIds = useMemo(
    () => new Set(data.skinMarket.map((l) => l.itemId)),
    [data.skinMarket],
  )

  const ownedBySlot = useMemo(() => {
    const map = new Map<LoadoutSlotKey, InventoryItem[]>()
    for (const slot of ALL_LOADOUT_SLOTS) map.set(slot.key, [])
    for (const item of collection.inventory) {
      const skin = skinById(item.skinId)
      const slot = loadoutSlotForSkin(skin)
      if (!slot) continue
      map.get(slot)?.push(item)
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        const sa = skinById(a.skinId)
        const sb = skinById(b.skinId)
        const va = (sa?.value ?? 0) * (a.stackTrak ? 2 : 1)
        const vb = (sb?.value ?? 0) * (b.stackTrak ? 2 : 1)
        if (vb !== va) return vb - va
        return (sa?.name ?? '').localeCompare(sb?.name ?? '')
      })
    }
    return map
  }, [collection.inventory])

  const equippedBySlot = useMemo(() => {
    const map = new Map<LoadoutSlotKey, InventoryItem>()
    for (const slot of ALL_LOADOUT_SLOTS) {
      const itemId = loadoutMap[slot.key]
      if (!itemId) continue
      const item = invById.get(itemId)
      if (!item) continue
      const skin = skinById(item.skinId)
      if (!skin || loadoutSlotForSkin(skin) !== slot.key) continue
      map.set(slot.key, item)
    }
    return map
  }, [loadoutMap, invById])

  const equippedCount = equippedBySlot.size
  const loadoutValue = useMemo(() => {
    let total = 0
    for (const item of equippedBySlot.values()) {
      const skin = skinById(item.skinId)
      if (!skin) continue
      total += item.stackTrak ? skin.value * 2 : skin.value
    }
    return total
  }, [equippedBySlot])

  async function equipSlot(slot: LoadoutSlotKey, itemId: string | null) {
    if (!playerId) return
    if (!canEdit) {
      setPinOpen(true)
      return
    }
    setBusy(true)
    setError('')
    const r = await caseAction(playerId, { action: 'save_loadout', slot, itemId })
    setBusy(false)
    if (!r.ok) {
      if (r.status === 401) {
        setPinOpen(true)
      } else {
        setError(errorText(r))
      }
    }
  }

  const modalEquipped = activeSlot ? equippedBySlot.get(activeSlot.key) : undefined
  const modalEquippedSkin = modalEquipped ? skinById(modalEquipped.skinId) : undefined
  const modalEquippedVariant = modalEquippedSkin ? variantOf(modalEquippedSkin, modalEquipped?.variantId) : undefined
  const modalStandardSkin = activeSlot ? standardSkinForSlot(activeSlot.key) : undefined
  const modalOwned = activeSlot ? (ownedBySlot.get(activeSlot.key) ?? []) : []

  return (
    <section className="lo-page" aria-label={name + ' Loadout'}>
      <div className="lo-top-bar">
        <button type="button" className="lo-back-btn" onClick={onBack}>
          ← Back to {name}
        </button>
        <div className="lo-roster-strip" role="navigation" aria-label="Switch Stacker Loadout">
          {BANK_ROSTER.map((p) => (
            <button
              key={p.id}
              type="button"
              className={'lo-roster-pill' + (p.name === name ? ' is-active' : '')}
              onClick={() => onSelectPlayer(p.name)}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div className="lo-canvas">
        <header className="lo-header">
          <div className="lo-title-wrap">
            <span className="lo-kicker">Valorant Collection</span>
            <h1 className="lo-title">{name}&rsquo;s Loadout</h1>
          </div>
          <div className="lo-stats">
            <span className="lo-stat-pill">
              Equipped <strong>{equippedCount} / {ALL_LOADOUT_SLOTS.length}</strong>
            </span>
            <span className="lo-stat-pill is-value">
              Loadout Value <strong>{loadoutValue.toLocaleString()} SC</strong>
            </span>
            {canEdit ? (
              <span className="sb-signed">
                <span className="lo-auth-badge">Unlocked · Click any slot to equip</span>
                <SessionActions playerId={playerId ?? undefined} onSignedOut={() => undefined} />
              </span>
            ) : (
              playerId && (
                <button type="button" className="lo-auth-btn" onClick={() => setPinOpen(true)}>
                  Edit Loadout (PIN)
                </button>
              )
            )}
          </div>
        </header>

        {data.error && <div className="lo-banner-err" role="alert">{data.error}</div>}
        {error && <div className="lo-banner-err" role="alert">{error}</div>}

        <div className="lo-grid">
          {LOADOUT_COLUMNS.map((col) => (
            <div className="lo-col" key={col.id}>
              {col.categories.map((cat) => (
                <div className="lo-cat" key={cat.title}>
                  <h2 className="lo-cat-title">{cat.title}</h2>
                  <div className="lo-slots">
                    {cat.slots.map((slot) => {
                      const equipped = equippedBySlot.get(slot.key)
                      const eqSkin = equipped ? skinById(equipped.skinId) : undefined
                      const eqVariant = eqSkin ? variantOf(eqSkin, equipped?.variantId) : undefined
                      const stdSkin = standardSkinForSlot(slot.key)
                      const artSrc = eqVariant?.image ?? eqSkin?.image ?? stdSkin?.image ?? ''
                      const rarity = eqSkin ? rarityOf(eqSkin) : null
                      const pips = rarityPipCounts(eqSkin)
                      const ownedCount = ownedBySlot.get(slot.key)?.length ?? 0

                      return (
                        <button
                          key={slot.key}
                          type="button"
                          className={'lo-slot' + (eqSkin ? ' is-equipped' : ' is-default')}
                          style={rarity ? ({ '--slot-rarity': rarity.color } as CSSProperties) : undefined}
                          onClick={() => { setError(''); setActiveSlot(slot) }}
                          aria-label={slot.label + (eqSkin ? ' — ' + eqSkin.name : ' — Default')}
                        >
                          <div className="lo-slot-top">
                            {ownedCount > 0 && (
                              <span className={'lo-owned-chip' + (canEdit ? ' has-skins' : '')}>
                                {ownedCount} owned
                              </span>
                            )}
                            {equipped?.stackTrak && <span className="lo-st-tag">ST</span>}
                          </div>

                          <div className="lo-art-wrap">
                            {artSrc && (
                              <img
                                className="lo-art-img"
                                src={artSrc}
                                alt={eqSkin ? eqSkin.name : 'Standard ' + slot.weapon}
                                loading="lazy"
                              />
                            )}
                          </div>

                          <div className="lo-pips" aria-hidden="true">
                            {Array.from({ length: pips.total }, (_, i) => (
                              <span key={i} className={'lo-pip' + (i < pips.filled ? ' is-filled' : '')} />
                            ))}
                          </div>

                          <div className="lo-slot-foot">
                            <span className="lo-weapon-label">{slot.label}</span>
                            {eqSkin ? (
                              <span className="lo-skin-name">
                                <span className="lo-rarity-dot" />
                                {eqSkin.name}
                              </span>
                            ) : (
                              <span className="lo-skin-name is-muted">DEFAULT</span>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {activeSlot && createPortal(
        <div
          className="lo-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lo-modal-title"
          onClick={(e) => { if (e.target === e.currentTarget) setActiveSlot(null) }}
        >
          <div className="lo-modal">
            <div className="lo-modal-head">
              <h2 id="lo-modal-title">{activeSlot.label} Loadout</h2>
              <button
                type="button"
                className="lo-modal-close"
                aria-label="Close"
                onClick={() => setActiveSlot(null)}
              >
                ×
              </button>
            </div>

            <div className="lo-modal-body">
              {error && <div className="lo-banner-err" role="alert">{error}</div>}

              <div
                className="lo-hero"
                style={
                  modalEquippedSkin
                    ? ({ '--hero-rarity': rarityOf(modalEquippedSkin).color } as CSSProperties)
                    : undefined
                }
              >
                <div className="lo-hero-art">
                  {(modalEquippedVariant?.image ?? modalEquippedSkin?.image ?? modalStandardSkin?.image) && (
                    <img
                      src={modalEquippedVariant?.image ?? modalEquippedSkin?.image ?? modalStandardSkin?.image}
                      alt={modalEquippedSkin ? modalEquippedSkin.name : 'Standard ' + activeSlot.weapon}
                    />
                  )}
                </div>
                <div className="lo-hero-meta">
                  <span className="lo-hero-tag">
                    {modalEquippedSkin ? 'Currently Equipped' : 'Default Weapon'}
                  </span>
                  <h3 className="lo-hero-name">
                    {modalEquippedSkin ? modalEquippedSkin.name : 'Standard ' + activeSlot.weapon}
                    {modalEquipped?.stackTrak && <StackTrakBadge on />}
                  </h3>
                  <div className="lo-hero-sub">
                    {modalEquippedSkin ? (
                      <>
                        <RarityLabel rarity={modalEquippedSkin.rarity} label={rarityOf(modalEquippedSkin).label} />
                        {modalEquippedSkin.variants.length > 1 && modalEquippedVariant && (
                          <span>· {modalEquippedVariant.name}</span>
                        )}
                      </>
                    ) : (
                      <span>No custom skin equipped in this slot</span>
                    )}
                  </div>
                  {modalEquippedSkin && (
                    <div className="lo-hero-val">
                      Quicksell Value: {((modalEquipped?.stackTrak ? modalEquippedSkin.value * 2 : modalEquippedSkin.value)).toLocaleString()} SC
                    </div>
                  )}
                  <div className="lo-hero-actions">
                    {canEdit && modalEquipped && (
                      <button
                        type="button"
                        className="cs-btn small"
                        disabled={busy}
                        onClick={() => void equipSlot(activeSlot.key, null)}
                      >
                        {busy ? 'Saving…' : 'Reset to Default'}
                      </button>
                    )}
                    {!canEdit && playerId && (
                      <button
                        type="button"
                        className="lo-auth-btn"
                        onClick={() => setPinOpen(true)}
                      >
                        Unlock {name} (PIN) to Edit
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="lo-picker-head">
                <h3>{name}&rsquo;s {activeSlot.label} Skins ({modalOwned.length})</h3>
                {playerId && (
                  <a className="cs-btn small" href={'/#/cases/' + playerId}>
                    Open Cases
                  </a>
                )}
              </div>

              {modalOwned.length === 0 ? (
                <div className="lo-empty-box">
                  <span>{name} doesn&rsquo;t own any {activeSlot.weapon} skins yet.</span>
                  {playerId && (
                    <a className="cs-btn small primary" href={'/#/cases/' + playerId}>
                      Open Cases to Pull Skins
                    </a>
                  )}
                </div>
              ) : (
                <div className="lo-picker-grid">
                  {modalOwned.map((item) => {
                    const skin = skinById(item.skinId)
                    if (!skin) return null
                    const variant = variantOf(skin, item.variantId)
                    const rarity = rarityOf(skin)
                    const isEquipped = modalEquipped?.id === item.id
                    const isListed = listedIds.has(item.id)
                    const value = item.stackTrak ? skin.value * 2 : skin.value
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={'lo-pick-card' + (isEquipped ? ' is-equipped' : '')}
                        style={{ '--pick-rarity': rarity.color } as CSSProperties}
                        disabled={busy || isListed || (canEdit && isEquipped)}
                        onClick={() => {
                          if (!canEdit) {
                            setPinOpen(true)
                            return
                          }
                          void equipSlot(activeSlot.key, item.id)
                        }}
                      >
                        {isEquipped && <span className="lo-pick-badge">Equipped</span>}
                        {!isEquipped && isListed && <span className="lo-pick-badge is-listed">Listed</span>}
                        <div className="lo-pick-art">
                          <img src={variant.image || skin.image} alt={skin.name} loading="lazy" />
                        </div>
                        <div className="lo-pick-name">
                          <span className="lo-rarity-dot" style={{ '--slot-rarity': rarity.color } as CSSProperties} />
                          <span>{skin.name}</span>
                          {item.stackTrak && <StackTrakBadge on />}
                        </div>
                        <div className="lo-pick-sub">
                          <span>{rarity.label}{skin.variants.length > 1 ? ' · ' + variant.name : ''}</span>
                          <strong>{value.toLocaleString()} SC</strong>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}

      {pinOpen && playerId && (
        <PinDialog
          playerId={playerId}
          claimed={Boolean(data.accounts[playerId]?.claimed)}
          reason={'Only ' + name + ' can edit this Loadout.'}
          onClose={() => setPinOpen(false)}
          onSuccess={() => setPinOpen(false)}
        />
      )}
    </section>
  )
}
