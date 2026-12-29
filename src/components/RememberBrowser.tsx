import { useEffect, useState } from 'react'
import { getRememberChoice, setRememberChoice, signOutSession, subscribeRememberChoice } from '../stackmarketBank'
import './RememberBrowser.css'

let mounted = 0

export function RememberBrowser({ disabled = false }: { disabled?: boolean }) {
  const [checked, setChecked] = useState(getRememberChoice)
  useEffect(() => {
    mounted++
    const off = subscribeRememberChoice(setChecked)
    setChecked(getRememberChoice())
    return () => {
      off()
      mounted--
      // Once no sign-in form is open, the next one starts checked again.
      window.setTimeout(() => { if (mounted === 0) setRememberChoice(true) }, 0)
    }
  }, [])
  return (
    <label className="sb-remember">
      <input type="checkbox" checked={checked} disabled={disabled} data-testid="remember-browser"
        onChange={(e) => setRememberChoice(e.target.checked)} />
      <span>
        <b>Remember this browser</b>
        <small>{checked ? 'Stay signed in for 30 days' : 'Sign out when the browser closes'}</small>
      </span>
    </label>
  )
}

export function SessionActions({ playerId, disabled = false, onSignedOut, before }: {
  playerId?: string
  disabled?: boolean
  onSignedOut: () => void
  before?: () => Promise<boolean> | boolean
}) {
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const run = async (everywhere: boolean) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (before && !(await before())) return
      const ok = await signOutSession(everywhere)
      if (ok) onSignedOut()
      else setError('Could not sign out. Try again.')
    } finally {
      setBusy(false)
      setConfirm(false)
    }
  }
  return (
    <span className="sb-session" data-testid="session-actions" data-player={playerId}>
      {confirm ? (
        <>
          <span className="sb-session-note">Sign out on every browser?</span>
          <button type="button" className="sb-session-btn danger" disabled={busy || disabled} data-testid="sign-out-everywhere-confirm" onClick={() => void run(true)}>{busy ? 'Signing out…' : 'Yes, sign out all'}</button>
          <button type="button" className="sb-session-btn" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
        </>
      ) : (
        <>
          <button type="button" className="sb-session-btn" disabled={busy || disabled} data-testid="sign-out" onClick={() => void run(false)}>{busy ? 'Signing out…' : 'Sign out'}</button>
          <button type="button" className="sb-session-btn quiet" disabled={busy || disabled} data-testid="sign-out-everywhere" onClick={() => { setError(''); setConfirm(true) }}>Sign out everywhere</button>
        </>
      )}
      {error && <span className="sb-session-error" role="alert">{error}</span>}
    </span>
  )
}
