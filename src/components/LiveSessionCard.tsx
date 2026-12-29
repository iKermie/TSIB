import { useCallback, useEffect, useRef, useState } from 'react'
import { LIVE_SESSION, LIVE_CARD_ROSTER, liveSessionCopy } from '../data/liveSession'
import { Shape } from './ui'
import { RememberBrowser } from './RememberBrowser'
import { getRememberChoice } from '../stackmarketBank'

function playerSlug(name: string) {
  return name.toLowerCase().replace(/\s+/g, '-')
}

interface LiveState {
  active: boolean
  players: string[]
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

const API = '/api/live-session'

// Footer "Kermie Live" link <-> card coordination (offline visitors see no card at all).
const LIVE_CONTROLS_EVENT = 'stack-live-controls'
const LIVE_UNLOCK_REQUEST_EVENT = 'stack-live-unlock-request'
const LIVE_UNLOCKED_EVENT = 'stack-live-unlocked'

function announceControls(detail: { canEdit: boolean; offline: boolean }) {
  window.dispatchEvent(new CustomEvent(LIVE_CONTROLS_EVENT, { detail }))
}

function cleanPlayers(list: unknown): string[] | null {
  if (!Array.isArray(list)) return null
  const set = new Set<string>()
  for (const raw of list) {
    if (typeof raw !== 'string') return null
    const name = LIVE_CARD_ROSTER.find((n) => n.toLowerCase() === raw.trim().toLowerCase())
    if (!name) return null
    set.add(name)
  }
  return LIVE_CARD_ROSTER.filter((n) => set.has(n))
}

export function LiveSessionCard({ onOpenPlayer }: { onOpenPlayer: (name: string) => void }) {
  const [state, setState] = useState<LiveState>({ active: LIVE_SESSION.active, players: cleanPlayers(LIVE_SESSION.players) ?? [] })
  const [canEdit, setCanEdit] = useState(false)
  const [kermieBankSession, setKermieBankSession] = useState(false)
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [unlockPin, setUnlockPin] = useState('')
  const [unlockBusy, setUnlockBusy] = useState(false)
  const [unlockError, setUnlockError] = useState('')
  const [editing, setEditing] = useState(false)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const stateRef = useRef(state)
  const savingRef = useRef(false)
  const pendingRef = useRef<LiveState | null>(null)
  const confirmedRef = useRef<LiveState>(state)
  const statusTimer = useRef<number | null>(null)
  const cardRef = useRef<HTMLElement | null>(null)

  const apply = (next: LiveState) => {
    stateRef.current = next
    setState(next)
  }

  const refresh = useCallback(async () => {
    if (savingRef.current || pendingRef.current) return
    try {
      const res = await fetch(API, { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } })
      if (!res.ok) return
      const data = await res.json()
      if (!data || data.ok !== true || typeof data.active !== 'boolean') return
      const players = cleanPlayers(data.players)
      if (!players) return
      if (savingRef.current || pendingRef.current) return
      const next = { active: data.active, players }
      confirmedRef.current = next
      apply(next)
      const edit = data.canEdit === true
      setCanEdit(edit)
      if (!edit) setEditing(false)
      // Is this browser signed in to StackMarket as Kermie? (read-only session check)
      if (!edit) {
        try {
          const sres = await fetch('/api/stackmarket-bank', {
            method: 'POST',
            credentials: 'include',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ action: 'session' }),
          })
          const sdata = await sres.json().catch(() => null)
          setKermieBankSession(Boolean(sdata && sdata.ok === true && sdata.authenticated === true && sdata.playerId === 'kermie'))
        } catch {
          setKermieBankSession(false)
        }
      } else {
        setKermieBankSession(false)
      }
    } catch {
      // Keep the current (default or last known) state.
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onFocus = () => { if (!document.hidden) void refresh() }
    window.addEventListener('focus', onFocus)
    window.addEventListener('hashchange', onFocus)
    window.addEventListener('popstate', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    const timer = window.setInterval(onFocus, 60 * 1000)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('hashchange', onFocus)
      window.removeEventListener('popstate', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
      window.clearInterval(timer)
      if (statusTimer.current) window.clearTimeout(statusTimer.current)
    }
  }, [refresh])

  useEffect(() => {
    const onRequest = () => {
      setUnlockOpen(true)
      window.setTimeout(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
    }
    const onUnlocked = () => { void refresh() }
    window.addEventListener(LIVE_UNLOCK_REQUEST_EVENT, onRequest)
    window.addEventListener(LIVE_UNLOCKED_EVENT, onUnlocked)
    return () => {
      window.removeEventListener(LIVE_UNLOCK_REQUEST_EVENT, onRequest)
      window.removeEventListener(LIVE_UNLOCKED_EVENT, onUnlocked)
    }
  }, [refresh])

  // Optimistic update + queued save: rapid clicks collapse into the latest state.
  const save = (next: LiveState) => {
    apply(next)
    pendingRef.current = next
    setStatus('saving')
    if (statusTimer.current) window.clearTimeout(statusTimer.current)
    if (!savingRef.current) void flush()
  }

  const flush = async () => {
    savingRef.current = true
    let failed = false
    while (pendingRef.current) {
      const target = pendingRef.current
      pendingRef.current = null
      try {
        const res = await fetch(API, {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ active: target.active, players: target.players }),
        })
        const data = await res.json().catch(() => null)
        if (!res.ok || !data || data.ok !== true) {
          failed = true
          if (res.status === 401 || res.status === 403) setCanEdit(false)
          break
        }
        const players = cleanPlayers(data.players) ?? target.players
        confirmedRef.current = { active: data.active === true, players }
      } catch {
        failed = true
        break
      }
    }
    savingRef.current = false
    if (failed) {
      pendingRef.current = null
      apply(confirmedRef.current)
      setStatus('error')
    } else {
      apply(confirmedRef.current)
      setStatus('saved')
    }
    statusTimer.current = window.setTimeout(() => setStatus('idle'), failed ? 4000 : 1800)
  }

  const editMode = canEdit && editing
  const playing = state.players
  const lit = playing.filter((n, i) => playing.indexOf(n) === i)
  const offline = !state.active || lit.length === 0
  const unlit = LIVE_CARD_ROSTER.filter((n) => !playing.includes(n))
  // While editing, keep a fixed roster order so chips don't jump around as they're toggled.
  const roster = editMode
    ? LIVE_CARD_ROSTER.map((name) => ({ name, lit: !offline && playing.includes(name) }))
    : offline
      ? LIVE_CARD_ROSTER.map((name) => ({ name, lit: false }))
      : [...lit.map((name) => ({ name, lit: true })), ...unlit.map((name) => ({ name, lit: false }))]
  const copy = liveSessionCopy(lit.length)

  useEffect(() => {
    announceControls({ canEdit, offline })
  }, [canEdit, offline])

  const togglePlayer = (name: string) => {
    const turningOn = !playing.includes(name)
    const nextPlayers = turningOn ? LIVE_CARD_ROSTER.filter((n) => n === name || playing.includes(n)) : playing.filter((n) => n !== name)
    // Lighting a Stacker while offline brings the card back live.
    save({ active: turningOn && offline ? true : state.active, players: nextPlayers })
  }

  const unlockControls = async (e: { preventDefault: () => void }) => {
    e.preventDefault()
    if (!/^\d{4}$/.test(unlockPin)) {
      setUnlockError('Enter your 4-digit StackMarket PIN.')
      return
    }
    setUnlockBusy(true)
    setUnlockError('')
    try {
      // Uses the existing StackMarket unlock (sets the HttpOnly session cookie). PIN logic untouched.
      const res = await fetch('/api/stackmarket-bank', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'unlock', playerId: 'kermie', pin: unlockPin, remember: getRememberChoice() }),
      })
      const data = await res.json().catch(() => null)
      setUnlockPin('')
      if (!res.ok || !data || data.ok !== true) {
        setUnlockError(res.status === 429 ? (typeof data?.error === 'string' ? data.error : 'Too many PIN attempts. Try again later.') : 'Wrong PIN — try again.')
        return
      }
      setUnlockOpen(false)
      await refresh()
      const check = await fetch(API, { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } }).then((r) => r.json()).catch(() => null)
      if (check && check.canEdit === true) {
        setCanEdit(true)
        setEditing(true)
      } else {
        setUnlockOpen(true)
        setUnlockError('Signed in, but controls could not be unlocked. Try again.')
      }
    } catch {
      setUnlockError('Could not reach the server. Try again.')
    } finally {
      setUnlockBusy(false)
    }
  }
  const setActive = (active: boolean) => save({ active, players: state.players })

  const showUnlock = !canEdit
  const unlockUi = !showUnlock ? null : unlockOpen ? (
    <form className="ls-unlock" onSubmit={unlockControls} data-testid="ls-unlock-form">
      <label className="ls-unlock-label" htmlFor="ls-unlock-pin">Kermie's StackMarket PIN</label>
      <input
        id="ls-unlock-pin"
        className="ls-unlock-input"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        value={unlockPin}
        onChange={(e) => setUnlockPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
        data-testid="ls-unlock-pin"
      />
      <RememberBrowser disabled={unlockBusy} />
      <button type="submit" className="ls-ctrl" disabled={unlockBusy} data-testid="ls-unlock-submit">{unlockBusy ? 'Checking…' : 'Unlock'}</button>
      <button type="button" className="ls-unlock-cancel" onClick={() => { setUnlockOpen(false); setUnlockPin(''); setUnlockError('') }}>Cancel</button>
      {unlockError && <span className="ls-save ls-save-error" role="alert">{unlockError}</span>}
    </form>
  ) : (
    <button
      type="button"
      className={'ls-kermie-unlock' + (kermieBankSession ? ' attention' : '')}
      onClick={() => setUnlockOpen(true)}
      data-testid="ls-kermie-unlock"
      title="Kermie: unlock LIVE card controls"
    >
      Kermie controls
    </button>
  )

  const saveNote = status === 'idle' ? null : (
    <span className={'ls-save ls-save-' + status} role="status" data-testid="ls-save">
      {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved ✓' : 'Not saved — try again'}
    </span>
  )

  // Offline: visitors see nothing; Kermie sees a slim hidden-card bar.
  if (offline && !canEdit) {
    if (!unlockOpen) return null
    return (
      <section ref={cardRef} className="live-session ls-offbar panel" aria-label="Kermie live controls unlock" data-testid="live-unlock-panel">
        <div className="ls-offbar-text">
          <span className="ls-offbar-dot" aria-hidden="true" />
          <b>KERMIE LIVE CONTROLS</b>
        </div>
        <div className="ls-offbar-actions">{unlockUi}</div>
      </section>
    )
  }
  if (offline && canEdit) {
    return (
      <section className="live-session ls-offbar panel" aria-label="Live card hidden" data-testid="live-session-hidden">
        <div className="ls-offbar-text">
          <span className="ls-offbar-dot" aria-hidden="true" />
          <b>LIVE CARD HIDDEN</b>
          <span className="ls-offbar-note">· Only visible to you</span>
        </div>
        <div className="ls-offbar-actions">
          {saveNote}
          <button type="button" className="ls-ctrl" aria-expanded={editing} onClick={() => setEditing((v) => !v)} data-testid="ls-edit">
            {editing ? 'Done' : 'Pick Stackers'}
          </button>
          <button type="button" className="ls-golive" onClick={() => setActive(true)} data-testid="ls-golive">GO LIVE</button>
        </div>
        {editing && (
          <div className="ls-players ls-edit-players" role="group" aria-label="Pick who is lit up" data-testid="ls-players">
            {LIVE_CARD_ROSTER.map((name) => (
              <button
                key={name}
                type="button"
                className="ls-player ls-toggle ls-off"
                aria-pressed={false}
                data-live="off"
                data-testid={'ls-player-' + playerSlug(name)}
                aria-label={name + ' · dimmed, click to illuminate and go live'}
                onClick={() => togglePlayer(name)}
              >
                <span className="ls-p-dot" aria-hidden="true" />
                <Shape name={name} size={20} />
                <b>{name}</b>
                <span className="ls-p-tag">OFF</span>
              </button>
            ))}
          </div>
        )}
      </section>
    )
  }

  return (
    <section className={'live-session panel' + (editMode ? ' ls-editing' : '')} aria-label="Currently playing live" data-testid="live-session">
      <header className="ls-head">
        <div className="tl-title">
          <span className="tl-badge">
            <span className="ls-dot" aria-hidden="true" />
            LIVE NOW
          </span>
          <span className="tl-count" data-testid="ls-status">IN GAME · PLAYING NOW</span>
        </div>
        <div className="ls-head-right">
          <span className="ls-mode" data-testid="ls-mode">{copy.game}</span>
          <a className="ls-twitch" href="https://www.twitch.tv/thestackisback" target="_blank" rel="noopener noreferrer" data-testid="ls-twitch">
            Watch on Twitch ↗
          </a>
          {canEdit && (
            <button type="button" className={'ls-ctrl' + (editing ? ' active' : '')} aria-expanded={editing} onClick={() => setEditing((v) => !v)} data-testid="ls-edit">
              {editing ? 'Done' : 'Edit Live'}
            </button>
          )}
          {unlockUi}
        </div>
      </header>

      <div className="ls-body">
        <div className="ls-headline" data-testid="ls-headline">{copy.label}</div>
        <p className="ls-sub">{editMode ? 'Click a Stacker to light them up or dim them. Changes save for everyone.' : 'Squad is live in queue right now — tap a stacker to open their profile.'}</p>
      </div>

      {editMode && (
        <div className="ls-editbar" data-testid="ls-editbar">
          <button type="button" className="ls-master" onClick={() => setActive(false)} data-testid="ls-turnoff">
            <span className="ls-master-dot" aria-hidden="true" /> LIVE: ON · TURN OFF
          </button>
          <span className="ls-edit-hint">Click Stackers to illuminate / dim</span>
          {saveNote}
        </div>
      )}

      <div className="ls-players" role={editMode ? 'group' : 'list'} aria-label="Stackers: lit up players are in game" data-testid="ls-players">
        {roster.map(({ name, lit: on }) => editMode ? (
          <button
            key={name}
            type="button"
            className={'ls-player ls-toggle' + (on ? '' : ' ls-off')}
            aria-pressed={on}
            data-live={on ? 'on' : 'off'}
            data-testid={'ls-player-' + playerSlug(name)}
            aria-label={name + (on ? ' · lit, click to dim' : ' · dimmed, click to illuminate')}
            onClick={() => togglePlayer(name)}
          >
            <span className="ls-p-dot" aria-hidden="true" />
            <Shape name={name} size={20} />
            <b>{name}</b>
            <span className="ls-p-tag">{on ? 'LIT ✓' : 'OFF'}</span>
          </button>
        ) : (
          <a
            key={name}
            role="listitem"
            className={'ls-player' + (on ? '' : ' ls-off')}
            href={'#/player/' + playerSlug(name)}
            data-testid={'ls-player-' + playerSlug(name)}
            data-live={on ? 'on' : 'off'}
            aria-label={name + (on ? ' · live in game' : ' · not in this game')}
            onClick={(e) => {
              e.preventDefault()
              onOpenPlayer(name)
            }}
          >
            <span className="ls-p-dot" aria-hidden="true" />
            <Shape name={name} size={20} />
            <b>{name}</b>
            <span className="ls-p-tag">{on ? 'LIVE →' : 'OFF'}</span>
          </a>
        ))}
      </div>
    </section>
  )
}

// Subtle footer entry so Kermie can unlock LIVE controls from any device while the card is hidden.
export function FooterLiveControls({ onGoCommand }: { onGoCommand: () => void }) {
  const [info, setInfo] = useState<{ canEdit: boolean; offline: boolean }>({ canEdit: false, offline: !LIVE_SESSION.active || LIVE_SESSION.players.length === 0 })
  const [open, setOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onControls = (e: Event) => {
      const detail = (e as CustomEvent).detail
      if (detail && typeof detail.canEdit === 'boolean') setInfo({ canEdit: detail.canEdit, offline: Boolean(detail.offline) })
    }
    window.addEventListener(LIVE_CONTROLS_EVENT, onControls)
    // Initial state when the card is not mounted (other tabs).
    void fetch(API, { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } })
      .then((r) => r.json())
      .then((d) => {
        if (d && d.ok === true && typeof d.active === 'boolean') {
          const players = cleanPlayers(d.players) ?? []
          setInfo({ canEdit: d.canEdit === true, offline: !d.active || players.length === 0 })
        }
      })
      .catch(() => {})
    return () => window.removeEventListener(LIVE_CONTROLS_EVENT, onControls)
  }, [])

  if (info.canEdit || !info.offline) return null

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault()
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter your 4-digit StackMarket PIN.')
      return
    }
    setBusy(true)
    setError('')
    try {
      // Existing StackMarket unlock (sets the HttpOnly session cookie). PIN logic untouched.
      const res = await fetch('/api/stackmarket-bank', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'unlock', playerId: 'kermie', pin, remember: getRememberChoice() }),
      })
      const data = await res.json().catch(() => null)
      setPin('')
      if (!res.ok || !data || data.ok !== true) {
        setError(res.status === 429 ? (typeof data?.error === 'string' ? data.error : 'Too many PIN attempts. Try again later.') : 'Wrong PIN — try again.')
        return
      }
      const check = await fetch(API, { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } }).then((r) => r.json()).catch(() => null)
      if (check && check.canEdit === true) {
        setOpen(false)
        setInfo((prev) => ({ ...prev, canEdit: true }))
        onGoCommand()
        window.setTimeout(() => window.dispatchEvent(new CustomEvent(LIVE_UNLOCKED_EVENT)), 60)
      } else {
        setError('Signed in, but controls could not be unlocked. Try again.')
      }
    } catch {
      setError('Could not reach the server. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="footer-live" data-testid="footer-live">
      {open ? (
        <form className="ls-unlock" onSubmit={submit} data-testid="footer-live-form">
          <label className="ls-unlock-label" htmlFor="footer-live-pin">Kermie's StackMarket PIN</label>
          <input
            id="footer-live-pin"
            className="ls-unlock-input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            data-testid="footer-live-pin"
          />
          <RememberBrowser disabled={busy} />
          <button type="submit" className="ls-ctrl" disabled={busy}>{busy ? 'Checking…' : 'Unlock'}</button>
          <button type="button" className="ls-unlock-cancel" onClick={() => { setOpen(false); setPin(''); setError('') }}>Cancel</button>
          {error && <span className="ls-save ls-save-error" role="alert">{error}</span>}
        </form>
      ) : (
        <button type="button" className="footer-live-link" onClick={() => setOpen(true)} data-testid="footer-live-link">Kermie Live</button>
      )}
    </div>
  )
}
