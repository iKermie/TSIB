import { useEffect, useRef, useState, type FormEvent } from 'react'
import { BANK_ROSTER, fetchSession, getRememberChoice } from '../stackmarketBank'
import { RememberBrowser } from './RememberBrowser'
import { RodRankLadder, RodRankPanel, isRodRank, type RodRank } from './RodRank'
import './FishingProShop.css'

// Stack Pro Shop. Prices and boosts here are labels only; the bank charges and rolls on the server.

export type LureId = 'spinner' | 'glow' | 'golden'
export type LineId = 'braided' | 'titanium'
type ItemId = LureId | LineId

export interface Gear {
  lures: Record<LureId, number>
  lines: LineId[]
  lure: LureId | null
  line: LineId | null
}
export interface Boosted { fishId: string; weight: number; lure: LureId | null; line: LineId | null; rod?: number; reelLoss?: number; noSnapRare?: boolean }
interface ShopReply {
  ok?: boolean
  error?: string
  gear?: Gear
  balance?: number
  duplicate?: boolean
  seed?: number
  castToken?: string
  boosted?: Boosted | null
  rod?: RodRank
  preview?: boolean
}

interface Item { id: ItemId; slot: 'lure' | 'line'; name: string; price: number; casts?: number; color: string; effect: string; detail: string }

export const SHOP_ITEMS: Item[] = [
  { id: 'spinner', slot: 'lure', name: 'Spinner', price: 500, casts: 25, color: '#cfd6df', effect: '+15% fish weight', detail: 'Reliable bump on every catch.' },
  { id: 'glow', slot: 'lure', name: 'Glow Jig', price: 1500, casts: 25, color: '#4fd1a5', effect: 'Better rare odds', detail: 'Rare+ chance 27% → 37%. Mythic odds double. Sunken Cases 1.5×.' },
  { id: 'golden', slot: 'lure', name: 'Golden Lure', price: 5000, casts: 10, color: '#ffd73c', effect: '+50% weight + rarity', detail: 'Rare+ chance 55%. Mythic odds about 6×. Sunken Cases 2.5×.' },
]
const byId = (id: string | null | undefined) => SHOP_ITEMS.find((i) => i.id === id) ?? null
const money = (n: number) => Math.round(n).toLocaleString('en-US')

export const EMPTY_GEAR: Gear = { lures: { spinner: 0, glow: 0, golden: 0 }, lines: [], lure: null, line: null }
export const hasGear = (g: Gear | null) => Boolean(g && g.lure)

function requestId() {
  const b = new Uint8Array(16)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

async function post(body: Record<string, unknown>, ms = 12000): Promise<{ status: number; data: ShopReply | null }> {
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch('/api/stackmarket-bank', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    })
    const data = (await res.json().catch(() => null)) as ShopReply | null
    return { status: res.status, data }
  } catch {
    return { status: 0, data: null }
  } finally {
    window.clearTimeout(timer)
  }
}

async function retrying(body: Record<string, unknown>, ms: number) {
  let r = await post(body, ms)
  for (let i = 0; i < 2 && (r.status === 0 || r.status >= 500); i++) {
    await new Promise((ok) => setTimeout(ok, 700 * (i + 1)))
    r = await post(body, ms)
  }
  return r
}

export function loadGear(playerId: string) {
  return retrying({ action: 'proshop_status', playerId }, 12000)
}

export function startGearedCast(playerId: string, player: string, extra?: Record<string, unknown>) {
  return retrying({ ...extra, action: 'proshop_cast', playerId, player, requestId: requestId() }, 7000)
}

function Icon({ item }: { item: Item }) {
  if (item.slot === 'line') {
    return (
      <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        <circle cx="22" cy="24" r="15" fill="none" stroke={item.color} strokeWidth="5" />
        <circle cx="22" cy="24" r="8" fill="none" stroke={item.color} strokeWidth="3" opacity=".7" />
        <circle cx="22" cy="24" r="3" fill={item.color} />
        <path d="M34 15 C42 20 40 34 44 40" fill="none" stroke={item.color} strokeWidth="2.5" strokeDasharray={item.id === 'braided' ? '3 2' : undefined} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
      <path d="M24 3 V10" stroke="#cfc6bb" strokeWidth="2" />
      <ellipse cx="24" cy="21" rx={item.id === 'spinner' ? 6 : 9} ry="11" fill={item.color} />
      {item.id === 'spinner' && <ellipse cx="34" cy="17" rx="3.5" ry="7" fill={item.color} opacity=".65" transform="rotate(25 34 17)" />}
      {item.id === 'glow' && <circle cx="24" cy="21" r="15" fill={item.color} opacity=".18" />}
      {item.id === 'golden' && <path d="M38 6 l2 4 4 2 -4 2 -2 4 -2 -4 -4 -2 4 -2z" fill="#fff3b0" />}
      <circle cx="22" cy="16" r="2.2" fill="#0b1016" />
      <path d="M24 32 V39 a5 5 0 0 1 -10 0 V37" fill="none" stroke="#cfc6bb" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}

export function GearBadge({ gear }: { gear: Gear | null }) {
  if (!gear || !hasGear(gear)) return null
  const lure = byId(gear.lure)
  return (
    <div className="fps-badge" data-testid="proshop-badge">
      {lure && (
        <span style={{ ['--fps-c' as string]: lure.color }} data-testid="proshop-badge-lure" data-left={gear.lures[gear.lure as LureId]}>
          <i aria-hidden="true" />{lure.name} <b>{gear.lures[gear.lure as LureId]} left</b>
        </span>
      )}

    </div>
  )
}

interface Props {
  session: { playerId: string; name: string } | null
  gear: Gear | null
  gearError: string
  balance: number | null
  onGear: (playerId: string, gear: Gear, balance?: number) => void
  onReload: () => void
  onSession: (playerId: string | null) => void
}

export function FishingProShop({ session, gear, gearError, balance, onGear, onReload, onSession }: Props) {
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState<{ id: ItemId; rid: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [pick, setPick] = useState<string>(() => {
    try { const last = localStorage.getItem('bj-last-player') || ''; return BANK_ROSTER.some((p) => p.id === last) ? last : BANK_ROSTER[0].id } catch { return BANK_ROSTER[0].id }
  })
  const [pin, setPin] = useState('')
  const lock = useRef(false)
  const pid = session?.playerId ?? null
  const [rod, setRod] = useState<RodRank | null>(null)
  useEffect(() => { setRod(null) }, [pid])

  useEffect(() => { setConfirm(null); setError(''); setNote('') }, [pid])

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && !pid) {
      void fetchSession().then((s) => { if (s) onSession(s.playerId) })
    }
    if (next && pid) {
      void loadGear(pid).then((r) => { if (isRodRank(r.data?.rod)) setRod(r.data.rod) })
    }
  }

  const signIn = async (e: FormEvent) => {
    e.preventDefault()
    if (lock.current) return
    if (!/^\d{4}$/.test(pin)) { setError('Enter your 4-digit PIN.'); return }
    lock.current = true; setBusy('login'); setError('')
    const r = await post({ action: 'unlock', playerId: pick, pin, remember: getRememberChoice(), compact: true }, 15000) as { status: number; data: { authenticated?: boolean; error?: string } | null }
    lock.current = false; setBusy(null); setPin('')
    if (r.status === 200 && r.data?.authenticated === true) {
      try { localStorage.setItem('bj-last-player', pick) } catch { /* optional */ }
      onSession(pick)
    } else if (r.status === 409) setError('That bank isn’t claimed yet. Claim it in StackMarket with a code from Kermie.')
    else setError(typeof r.data?.error === 'string' ? r.data.error : 'Could not sign in. Try again.')
  }

  const run = async (key: string, body: Record<string, unknown>, done: string) => {
    if (!pid || lock.current) return false
    lock.current = true; setBusy(key); setError(''); setNote('')
    const r = await retrying({ ...body, playerId: pid }, 12000)
    lock.current = false; setBusy(null)
    if (r.status === 401) { onSession(null); return false }
    if (r.data?.gear) onGear(pid, r.data.gear, r.data.balance)
    if (isRodRank(r.data?.rod)) setRod(r.data.rod)
    if (r.status === 200 && r.data?.ok) { setNote(done); return true }
    const dropped = r.status === 0 || r.status >= 500
    setError(dropped ? 'Couldn’t reach the bank. Try again.' : r.data?.error || 'That didn’t work. Try again.')
    return !dropped
  }

  const buy = async () => {
    if (!confirm) return
    const item = byId(confirm.id)!
    const settled = await run('buy', { action: 'proshop_buy', itemId: item.id, requestId: confirm.rid }, item.name + ' bought and equipped.')
    if (settled) setConfirm(null)
  }

  const equip = (item: Item, on: boolean) => {
    void run('equip-' + item.id, { action: 'proshop_equip', slot: item.slot, itemId: on ? item.id : null }, on ? item.name + ' equipped.' : item.name + ' put away.')
  }

  const lure = gear ? byId(gear.lure) : null

  const summary = [lure && gear ? lure.name + ' · ' + gear.lures[gear.lure as LureId] + ' casts left' : '', ''].filter(Boolean).join('  /  ')

  const card = (item: Item) => {
    const g = gear ?? EMPTY_GEAR
    const left = item.slot === 'lure' ? g.lures[item.id as LureId] || 0 : 0
    const owned = item.slot === 'lure' ? left > 0 : g.lines.includes(item.id as LineId)
    const on = (item.slot === 'lure' ? g.lure : g.line) === item.id
    const confirming = confirm?.id === item.id
    const canBuy = !(item.slot === 'line' && owned)
    const short = balance !== null && balance < item.price
    return (
      <article key={item.id} className={'fps-card' + (on ? ' is-on' : '')} style={{ ['--fps-c' as string]: item.color }} data-testid={'proshop-item-' + item.id}>
        <div className="fps-card-head">
          <span className="fps-icon"><Icon item={item} /></span>
          <div className="fps-title">
            <h4>{item.name}</h4>
            <span className="fps-price">{money(item.price)} SC <small>· {item.casts ? item.casts + ' casts' : 'forever'}</small></span>
          </div>
          {pid && gear && (on ? <span className="fps-tag on">Equipped</span> : owned ? <span className="fps-tag">Owned</span> : null)}
        </div>
        <p className="fps-effect"><b>{item.effect}</b><span>{item.detail}</span></p>
        {pid && gear && item.slot === 'lure' && (
          <div className="fps-meter" data-testid={'proshop-left-' + item.id}>
            <span>{left > 0 ? left + (left === 1 ? ' cast left' : ' casts left') : 'None in your tackle box'}</span>
            {left > 0 && <span className="fps-track"><span style={{ width: Math.min(100, (left / (item.casts || 1)) * 100) + '%' }} /></span>}
          </div>
        )}
        {pid && gear && (confirming ? (
          <div className="fps-confirm" role="group" aria-label={'Confirm buying ' + item.name} data-testid="proshop-confirm">
            <span>Spend <b>{money(item.price)} SC</b> on {item.name}?{balance !== null ? <small> Balance after: {money(balance - item.price)} SC</small> : null}</span>
            <div className="fps-actions">
              <button type="button" className="fps-btn primary" disabled={busy !== null} onClick={() => void buy()} data-testid="proshop-confirm-buy">{busy === 'buy' ? 'Buying…' : 'Confirm'}</button>
              <button type="button" className="fps-btn" disabled={busy !== null} onClick={() => { setConfirm(null); setError('') }} data-testid="proshop-cancel">Cancel</button>
            </div>
          </div>
        ) : (
          <div className="fps-actions">
            {canBuy && (
              <button type="button" className={'fps-btn' + (owned ? '' : ' primary')} disabled={busy !== null || short}
                onClick={() => { setConfirm({ id: item.id, rid: requestId() }); setError(''); setNote('') }} data-testid={'proshop-buy-' + item.id}>
                {short ? 'Need ' + money(item.price) + ' SC' : owned && item.casts ? 'Buy +' + item.casts : 'Buy'}
              </button>
            )}
            {owned && !on && <button type="button" className="fps-btn primary" disabled={busy !== null} onClick={() => equip(item, true)} data-testid={'proshop-equip-' + item.id}>{busy === 'equip-' + item.id ? 'Equipping…' : 'Equip'}</button>}
            {on && <button type="button" className="fps-btn" disabled={busy !== null} onClick={() => equip(item, false)} data-testid={'proshop-unequip-' + item.id}>{busy === 'equip-' + item.id ? 'Saving…' : 'Unequip'}</button>}
          </div>
        ))}
      </article>
    )
  }

  return (
    <section className={'fps' + (open ? ' is-open' : '')} data-testid="proshop" aria-label="Stack Pro Shop">
      <button type="button" className="fps-bar" aria-expanded={open} aria-controls="fps-panel" onClick={toggle} data-testid="proshop-toggle">
        <span className="fps-logo" aria-hidden="true"><Icon item={SHOP_ITEMS[2]} /></span>
        <span className="fps-bar-copy">
          <b>Pro Shop</b>
          <small data-testid="proshop-summary">{summary || 'Lures plus rod ranks for bigger catches'}</small>
        </span>
        <span className="fps-chev">{open ? 'Close' : 'Open shop'}</span>
      </button>
      {open && (
        <div className="fps-panel" id="fps-panel" data-testid="proshop-panel">
          <div className="fps-top">
            <h3>Stack Pro Shop</h3>
            {session && <span className="fps-wallet" data-testid="proshop-balance">{session.name} · <b>{balance === null ? '—' : money(balance)} SC</b></span>}
          </div>
          {!session && (
            <form className="fps-login" onSubmit={(e) => void signIn(e)} data-testid="proshop-login">
              <span className="fps-login-copy">Sign in to your bank to buy and equip gear. You can still fish without signing in.</span>
              <select value={pick} disabled={busy !== null} aria-label="Stacker" onChange={(e) => setPick(e.target.value)} data-testid="proshop-login-player">
                {BANK_ROSTER.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} value={pin} disabled={busy !== null}
                placeholder="4-digit PIN" aria-label="StackMarket PIN" data-testid="proshop-login-pin"
                onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setError('') }} />
              <button type="submit" className="fps-btn primary" disabled={busy !== null || pin.length !== 4} data-testid="proshop-login-submit">{busy === 'login' ? 'Signing in…' : 'Sign in'}</button>
              <RememberBrowser disabled={busy !== null} />
            </form>
          )}
          {session && !gear && (gearError
            ? <div className="fps-msg bad" role="alert">{gearError} <button type="button" className="fps-btn" onClick={onReload}>Retry</button></div>
            : <div className="fps-msg">Loading your tackle box…</div>)}
          {error && <div className="fps-msg bad" role="alert" data-testid="proshop-error">{error}</div>}
          {note && <div className="fps-msg good" role="status" data-testid="proshop-note">{note}</div>}
          <div className="fps-group"><h4 className="fps-label">Lures <small>One at a time · each cast uses one</small></h4>
            <div className="fps-grid lures">{SHOP_ITEMS.filter((i) => i.slot === 'lure').map(card)}</div>
          </div>
          <div className="fps-group rr-shop" data-testid="proshop-rod-ranks">
            <h4 className="fps-label">Rod Ranks <small>Every fish you land counts · rank up automatically</small></h4>
            {pid && rod
              ? <RodRankPanel rank={rod} who={session?.name} />
              : <p className="fps-rod-note">{pid ? 'Loading your rod rank…' : 'Sign in to see your rod rank and progress.'} Rod ranks replaced the Braided and Titanium lines. Anyone who bought a line gets their StackCash back.</p>}
            <RodRankLadder current={pid ? rod : null} />
          </div>
        </div>
      )}
    </section>
  )
}
