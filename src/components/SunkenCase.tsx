import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { BANK_ROSTER, fetchSession, getRememberChoice } from '../stackmarketBank'
import { CASES, bankPost, caseAction, errorText, rarityOf, rollVisual, skinById, variantOf, type CaseDef, type InventoryItem } from '../lib/cases'
import { CaseArt, SkinArt } from './CaseUI'
import { Reel, REEL_LENGTH, WIN_INDEX, type Spin } from './CaseReel'
import { RememberBrowser } from './RememberBrowser'
import './SunkenCase.css'

// Sunken Cases. The server decides the drop and signs it into the cast token; the bank rolls
// the skin. Whoever is signed into a bank account when it is opened gets the skin, once.
// Releasing it loses the case.

// Reads the server-signed drop from the cast token for display only.
export function sunkenOf(castToken: string): CaseDef | null {
  try {
    const part = castToken.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
    const bytes = Uint8Array.from(atob(part), (ch) => ch.charCodeAt(0))
    const data = JSON.parse(new TextDecoder().decode(bytes)) as { sunken?: unknown }
    return typeof data.sunken === 'string' ? CASES.find((c) => c.id === data.sunken) ?? null : null
  } catch {
    return null
  }
}

export function drawSunkenCase(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, t: number, alpha = 1) {
  const w = size, h = size * 0.68
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(x, y)
  ctx.rotate(Math.sin(t * 3) * 0.08)
  ctx.fillStyle = color
  ctx.fillRect(-w * 0.16, -h * 0.68, w * 0.32, h * 0.2)
  ctx.fillStyle = '#20202a'
  ctx.fillRect(-w / 2, -h / 2, w, h)
  ctx.fillStyle = color
  ctx.fillRect(-w / 2, -h / 2, w, h * 0.36)
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(2, size * 0.05)
  ctx.strokeRect(-w / 2, -h / 2, w, h)
  ctx.fillStyle = '#111118'
  ctx.fillRect(-w * 0.36, -h / 2, w * 0.08, h)
  ctx.fillRect(w * 0.28, -h / 2, w * 0.08, h)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, -h * 0.22); ctx.lineTo(w * 0.12, 0); ctx.lineTo(0, h * 0.24); ctx.lineTo(-w * 0.12, 0); ctx.closePath()
  ctx.fill()
  ctx.restore()
}

async function releaseCase(castToken: string, player: string) {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch('/api/fishing-leaderboard', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'release_case', castToken, player }),
      })
      if (res.ok) return true
      if (res.status < 500 && res.status !== 429) return false
    } catch { /* retry */ }
    await new Promise((ok) => setTimeout(ok, 800))
  }
  return false
}

type Session = { playerId: string; name: string }

export function SunkenCaseCard({ cardRef, box, castToken, castPlayer, checking, session, resolved, onSession, onDone, castAgain }: {
  cardRef: RefObject<HTMLDivElement | null>
  box: CaseDef
  castToken: string
  castPlayer: string
  checking: boolean
  session: Session | null
  resolved: boolean
  onSession: (playerId: string | null) => void
  onDone: (kind: 'opened' | 'released', note: string) => void
  castAgain: ReactNode
}) {
  const roster = BANK_ROSTER.find((r) => r.name.toLowerCase() === castPlayer.toLowerCase())
  const [picker, setPicker] = useState<string>(roster?.id ?? '')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState<'' | 'login' | 'open' | 'release'>('')
  const [error, setError] = useState('')
  const [gone, setGone] = useState(false)
  const [spin, setSpin] = useState<Spin | null>(null)
  const [owner, setOwner] = useState<Session | null>(null)
  const [note, setNote] = useState('')
  const lock = useRef(false)

  useEffect(() => {
    if (checking || session) return
    let live = true
    void fetchSession().then((s) => { if (live && s?.playerId) onSession(s.playerId) }).catch(() => {})
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checking])

  const run = async (kind: 'login' | 'open' | 'release', fn: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setBusy(kind)
    setError('')
    try { await fn() } finally { lock.current = false; setBusy('') }
  }

  const login = () => run('login', async () => {
    if (!picker || pin.length !== 4) { setError('Pick your name and enter your 4-digit PIN.'); return }
    const r = await bankPost({ action: 'unlock', playerId: picker, pin, remember: getRememberChoice(), compact: true })
    setPin('')
    if (r.status !== 200 || r.data.authenticated !== true) {
      setError(r.status === 409 ? 'This bank is unclaimed. Claim it in StackMarket with a code from Kermie.' : errorText(r))
      return
    }
    onSession(picker)
  })

  const open = () => run('open', async () => {
    if (!session) return
    const who = session
    let r = await caseAction(who.playerId, { action: 'fish_case_open', castToken })
    for (let i = 0; i < 2 && !r.ok && (r.status === 0 || r.status >= 500 || /too quickly/i.test(errorText(r))); i++) {
      await new Promise((ok) => setTimeout(ok, 1200))
      r = await caseAction(who.playerId, { action: 'fish_case_open', castToken })
    }
    if (!r.ok) {
      if (r.status === 401) { onSession(null); setPicker(who.playerId); setError('Sign in again to claim your case.'); return }
      const msg = errorText(r)
      if (r.status === 409 || /expired|not a Sunken/i.test(msg)) setGone(true)
      setError(msg)
      return
    }
    const item = r.data.item as InventoryItem | null
    const skin = item ? skinById(item.skinId) : undefined
    setOwner(who)
    if (!item || !skin) {
      setNote('This Sunken Case was already opened.')
      onDone('opened', 'Opened')
      return
    }
    const win = variantOf(skin, item.variantId)
    const reel = Array.from({ length: REEL_LENGTH }, (_, i) => {
      if (i === WIN_INDEX) return { skin, variant: win }
      let visual = rollVisual(box.id)
      for (let n = 0; n < 8 && ((visual.skin.id === 'joe-milton' && skin.id !== 'joe-milton') || visual.skin.rarity === 'standard'); n++) visual = rollVisual(box.id)
      return visual
    })
    setSpin({ playerId: who.playerId, item, reel, done: r.data.duplicate === true })
    if (r.data.duplicate === true) onDone('opened', 'Opened · ' + skin.name)
  })

  const release = () => run('release', async () => {
    if (!gone && !(await releaseCase(castToken, castPlayer || 'Guest'))) {
      setError('Couldn’t release the case. Try again.')
      return
    }
    setNote(gone ? 'Sunken Case gone' : 'Released the ' + box.name)
    onDone('released', 'Released')
  })

  const cover = skinById(box.knifeSkinId) ?? skinById(box.coverSkinId)
  const dropSkin = spin?.done ? skinById(spin.item.skinId) : undefined
  const dropVariant = dropSkin && spin ? variantOf(dropSkin, spin.item.variantId) : undefined
  const dropRarity = dropSkin ? rarityOf(dropSkin) : undefined
  const accent = dropRarity?.color ?? box.color

  return (
    <div ref={cardRef} className={'sc-card sk-card' + (spin ? ' is-opening' : '')} style={{ '--sc-accent': accent, '--case': box.color } as CSSProperties}
      role="dialog" aria-label={'Caught a Sunken ' + box.name} data-testid="fishing-result" data-sunken={box.id}>
      <div className="sk-head">
        <div className="sc-kicker">Sunken Case!</div>
        <h3 data-testid="sunken-case-name">{box.name}</h3>
      </div>

      {spin ? (
        <Reel key={spin.item.id} spin={spin} onDone={() => {
          setSpin((s) => (s ? { ...s, done: true } : s))
          onDone('opened', 'Opened · ' + (skinById(spin.item.skinId)?.name ?? box.name))
        }} />
      ) : (
        <div className="sk-art" data-testid="sunken-case-art">
          <CaseArt color={box.color} />
          {cover && <div className="sk-cover"><SkinArt skin={cover} compact eager /></div>}
          <div className="sk-price"><s>{box.price} SC</s> <b>FREE</b></div>
        </div>
      )}

      {dropSkin && dropVariant && dropRarity && spin && (
        <div className="sk-drop" data-testid="sunken-drop" data-item={spin.item.id} style={{ '--rarity': dropRarity.color } as CSSProperties} aria-live="polite">
          <SkinArt skin={dropSkin} variant={dropVariant} eager />
          <div className="sk-drop-copy">
            <div className="sk-rarity">{dropRarity.label}{spin.item.stackTrak ? <span className="cs-stacktrak">STACKTRAK</span> : null}</div>
            <strong>{dropSkin.name}</strong>
            <span>{dropSkin.weapon}{dropSkin.variants.length > 1 ? ' · ' + dropVariant.name : ''} · {(spin.item.stackTrak ? dropSkin.value * 2 : dropSkin.value).toLocaleString()} SC</span>
            <span className="sk-saved">Saved to {owner?.name}’s Cases inventory. <a href={'/#/cases/' + owner?.playerId} data-testid="sunken-inventory-link">View in Cases</a></span>
          </div>
        </div>
      )}

      {resolved ? (
        <div className="sc-done" data-testid="sunken-done" role="status">
          {note && <div className="sc-outcome released"><b>{note}</b></div>}
          {castAgain}
        </div>
      ) : spin ? null : checking ? (
        <div className="sc-wait" data-testid="fishing-catch-checking">Checking your catch…</div>
      ) : (
        <div className="sc-actions">
          {gone ? null : session ? (
            <button type="button" className="sc-btn sc-sell" data-testid="sunken-open" disabled={Boolean(busy)} onClick={() => void open()}>
              {busy === 'open' ? 'Opening…' : 'Open it free'}
              <small>Into {session.name}’s Cases inventory</small>
            </button>
          ) : (
            <form className="sc-form" data-testid="sunken-login" onSubmit={(e) => { e.preventDefault(); void login() }}>
              <div className="sc-copy"><b>Sign in to claim your case</b></div>
              <select value={picker} disabled={Boolean(busy)} aria-label="Your Stacker name" data-testid="sunken-login-player" onChange={(e) => { setPicker(e.target.value); setError('') }}>
                <option value="" disabled>Pick your name</option>
                {BANK_ROSTER.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <input className="sc-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin}
                placeholder="4-digit StackMarket PIN" aria-label="StackMarket 4-digit PIN" data-testid="sunken-login-pin" disabled={Boolean(busy)}
                onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setError('') }} />
              <RememberBrowser disabled={Boolean(busy)} />
              <button type="submit" className="sc-btn sc-sell" data-testid="sunken-login-submit" disabled={Boolean(busy) || !picker || pin.length !== 4}>
                {busy === 'login' ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          )}
          {error && <div className="sc-error" role="alert" data-testid="sunken-error">{error}</div>}
          <div className="sc-foot">
            <span className="sc-rule">{gone ? 'This drop can’t be opened' : 'Release it and the case is gone'}</span>
            <button type="button" className="sc-link sc-release sk-release" data-testid="sunken-release" disabled={Boolean(busy)} onClick={() => void release()}>
              {busy === 'release' ? 'Releasing…' : gone ? 'Done' : 'Release / Skip'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
