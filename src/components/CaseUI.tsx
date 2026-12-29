
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { RememberBrowser } from './RememberBrowser'
import { playerNameFor, rarityOf, unlockPlayer, variantOf, type GameRank, type Skin, type SkinVariant } from '../lib/cases'
import '../components/Cases.css'

export function SkinArt({ skin, variant, variantId, compact = false, eager = false }: {
  skin: Skin
  variant?: SkinVariant
  variantId?: string
  compact?: boolean
  eager?: boolean
}) {
  const rarity = rarityOf(skin)
  const active = variant ?? variantOf(skin, variantId)
  const alt = skin.variants.length > 1 && active.name !== 'Default' ? skin.name + ' (' + active.name + ')' : skin.name
  return (
    <div className={'cs-art' + (compact ? ' compact' : '') + (skin.id === 'joe-milton' ? ' joe' : '')} style={{ '--rarity': rarity.color, '--skin': rarity.color } as CSSProperties}>
      <img className="cs-skin-img" src={active.image} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} />
    </div>
  )
}

export function CaseArt({ color }: { color: string }) {
  return (
    <svg className="cs-case-art" viewBox="0 0 180 130" aria-hidden="true" style={{ '--case': color } as CSSProperties}>
      <ellipse cx="90" cy="119" rx="65" ry="7" fill="#000" opacity=".4"/>
      <path d="M67 29 V17 H113 V29" fill="none" stroke={color} strokeWidth="8"/>
      <path d="M23 35 H157 L166 48 V111 H14 V48 Z" fill="#20202a" stroke={color} strokeWidth="3"/>
      <path d="M23 35 H157 L166 48 V65 H14 V48 Z" fill={color} opacity=".9"/>
      <path d="M36 36 V111 M144 36 V111" stroke="#111118" strokeWidth="10"/>
      <path d="M14 66 H166" stroke="#0c0c11" strokeWidth="5"/>
      <path d="M90 52 L108 72 L90 94 L72 72 Z" fill="#111118" stroke={color} strokeWidth="3"/>
      <path d="M90 62 L98 72 L90 83 L82 72 Z" fill={color}/>
      <path d="M22 103 H158" stroke={color} strokeWidth="2" opacity=".5"/>
    </svg>
  )
}

export function RankCard({ name, rank }: { name: string; rank?: GameRank }) {
  return (
    <div className="cs-rank">
      <div className="cs-rank-place">{!rank || rank.status === 'loading' ? '…' : rank.place ? '#' + rank.place : '—'}</div>
      <div className="cs-rank-copy">
        <strong>{name}</strong>
        <span>{!rank || rank.status === 'loading' ? 'Loading rank…' : rank.place ? rank.detail : rank.detail}</span>
      </div>
    </div>
  )
}

export function PinDialog({ playerId, claimed, reason, onClose, onSuccess }: {
  playerId: string
  claimed: boolean
  reason: string
  onClose: () => void
  onSuccess: () => void
}) {
  const [pin, setPin] = useState('')
  const [claimCode, setClaimCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const lock = useRef(false)
  const name = playerNameFor(playerId)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    input.current?.focus()
    return () => { previous?.focus?.() }
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    const err = await unlockPlayer(playerId, pin, claimCode)
    setPin('')
    lock.current = false
    setBusy(false)
    if (err) {
      setError(err)
      input.current?.focus()
    } else onSuccess()
  }

  return createPortal(
    <div className="cs-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="cs-modal" role="dialog" aria-modal="true" aria-labelledby="cs-pin-title"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) onClose()
          if (e.key === 'Tab') {
            const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'))
            if (!els.length) return
            const first = els[0], last = els[els.length - 1]
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
          }
        }}>
        <div className="kicker">StackMarket PIN</div>
        <h2 id="cs-pin-title">{claimed ? 'Unlock ' + name : 'Set ' + name + '’s PIN'}</h2>
        <p className="cs-muted">{reason}</p>
        <form onSubmit={(e) => void submit(e)}>
          {!claimed && <>
            <label className="cs-label" htmlFor="cs-claim">Claim code from Kermie</label>
            <input id="cs-claim" className="cs-pin" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
              maxLength={11} value={claimCode} disabled={busy} placeholder="XXXXX-XXXXX"
              onChange={(e) => { setClaimCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 11)); setError('') }} />
          </>}
          <label className="cs-label" htmlFor="cs-pin">{claimed ? 'Enter 4-digit PIN' : 'Set 4-digit PIN'}</label>
          <input ref={input} id="cs-pin" className="cs-pin" type="password" inputMode="numeric" autoComplete="off"
            pattern="[0-9]{4}" maxLength={4} value={pin} disabled={busy}
            onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setError('') }} />
          <RememberBrowser disabled={busy} />
          {!claimed && <p className="cs-muted">This profile hasn’t been claimed yet. Ask Kermie for a one-time claim code.</p>}
          {error && <p className="cs-error" role="alert">{error}</p>}
          <div className="cs-actions">
            <button type="button" className="cs-btn" disabled={busy} onClick={onClose}>Cancel</button>
            <button type="submit" className="cs-btn primary" disabled={busy || pin.length !== 4 || (!claimed && claimCode.replace(/-/g, '').length < 10)}>{busy ? 'Checking…' : claimed ? 'Unlock' : 'Set PIN'}</button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}

const TIER_ICON: Record<string, string> = {
  select: '/skins/tiers/select.webp',
  deluxe: '/skins/tiers/deluxe.webp',
  premium: '/skins/tiers/premium.webp',
  ultra: '/skins/tiers/ultra.webp',
  exclusive: '/skins/tiers/exclusive.webp',
}

export function RarityLabel({ rarity, label }: { rarity: string; label: string }) {
  const icon = TIER_ICON[rarity]
  return (
    <span className="cs-rarity">
      {icon && <img className="cs-tier-icon" src={icon} alt="" />}
      {label}
    </span>
  )
}
