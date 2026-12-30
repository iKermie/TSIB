import { useMemo, useState } from 'react'

const TABS = ['Home', 'Stats', 'Roster', 'Power Rankings', 'Matches', 'Recaps', 'Maps & Duos', 'StackMarket', 'Cases', 'StackJack', 'Stack 4', 'Player Profile'] as const
const NAMES = ['Kermie', 'Mattio', 'Chin', 'Coach Sully', 'Ryan', 'Norm', 'Ian', 'Kirsten', 'Doof', 'Izzi'] as const
const EMAIL = 'thestackpileandclump@gmail.com'

export function tabLabel(view: string) {
  if (view === 'stats') return 'Stats'
  if (view === 'roster') return 'Roster'
  if (view === 'rankings') return 'Power Rankings'
  if (view === 'matches') return 'Matches'
  if (view === 'weekend-recaps') return 'Recaps'
  if (view === 'maps') return 'Maps & Duos'
  if (view === 'market') return 'StackMarket'
  if (view === 'cases') return 'Cases'
  if (view === 'stackcade') return 'Stackcade'
  if (view === 'player') return 'Player Profile'
  return 'Home'
}

export function ReportBugButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="report-bug-btn" type="button" onClick={onClick}>
      <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
        <path fill="currentColor" d="M10 3.2c.7 0 1.3.4 1.6 1l.5 1h1.2c.4 0 .7.3.7.7v.6c1.3.4 2.2 1.5 2.4 2.9H18v1.4h-1.6c-.2 1.4-1.1 2.5-2.4 2.9v.6c0 .4-.3.7-.7.7h-1.2l-.5 1c-.3.6-.9 1-1.6 1s-1.3-.4-1.6-1l-.5-1H6.7c-.4 0-.7-.3-.7-.7v-.6C4.7 12.3 3.8 11.2 3.6 9.8H2V8.4h1.6C3.8 7 4.7 5.9 6 5.5v-.6c0-.4.3-.7.7-.7h1.2l.5-1c.3-.6.9-1 1.6-1Zm-2.2 5.2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm4.4 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />
      </svg>
      Report Bug
    </button>
  )
}

export function ReportBugModal({ currentTab, onClose }: { currentTab: string; onClose: () => void }) {
  const [tab, setTab] = useState(currentTab)
  const [reporter, setReporter] = useState('Anonymous')
  const [customName, setCustomName] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')
  const [sendFailed, setSendFailed] = useState(false)

  const mailto = useMemo(() => {
    const body = [
      `Reporter: ${reporter}`,
      `Tab: ${tab}`,
      `URL: ${window.location.href}`,
      `Viewport: ${window.innerWidth}x${window.innerHeight}`,
      '',
      description.trim() || '(no description)',
    ].join('\n')
    return `mailto:${EMAIL}?subject=${encodeURIComponent(`THE STACK bug · ${tab}`)}&body=${encodeURIComponent(body)}`
  }, [reporter, tab, description])

  async function sendReport() {
    const text = description.trim()
    if (!text) {
      setStatus('error')
      setSendFailed(false)
      setError('Tell us what broke before sending.')
      return
    }
    setStatus('sending')
    setSendFailed(false)
    setError('')
    try {
      const response = await fetch('/api/report-bug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reporter,
          tab,
          description: text,
          url: window.location.href,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          timestamp: new Date().toISOString(),
        }),
      })
      if (!response.ok) throw new Error('send failed')
      setStatus('sent')
    } catch {
      setStatus('error')
      setSendFailed(true)
      setError('Could not send the report. Email it instead and Kermie will still get it.')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal report-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Report a bug">
        <div className="modal-head">
          <div>
            <div className="kicker">THE STACK</div>
            <h2>Report Bug</h2>
          </div>
          <button className="ghost" type="button" onClick={onClose}>Close</button>
        </div>

        {status === 'sent' ? (
          <div className="report-success">
            <p>Bug report sent! Vibe Coder & Kermie got it.</p>
            <button className="solid" type="button" onClick={onClose}>Done</button>
          </div>
        ) : (
          <form
            className="report-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              void sendReport()
            }}
          >
            <label>
              Current tab
              <select className="field" value={tab} onChange={(event) => setTab(event.target.value)}>
                {TABS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>

            <div>
              <div className="kicker">Your name</div>
              <div className="player-toggles">
                <button type="button" className={`chip ${reporter === 'Anonymous' && !customName ? 'active' : ''}`} onClick={() => { setReporter('Anonymous'); setCustomName('') }}>
                  Anonymous
                </button>
                {NAMES.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`chip ${reporter === name && !customName ? 'active' : ''}`}
                    onClick={() => { setReporter(name); setCustomName('') }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <input
                className="field"
                type="text"
                maxLength={60}
                value={customName}
                placeholder="Or type a custom name"
                onChange={(event) => {
                  const value = event.target.value
                  setCustomName(value)
                  setReporter(value.trim() || 'Anonymous')
                }}
              />
            </div>

            <label>
              What broke?
              <textarea
                className="field"
                rows={5}
                maxLength={2000}
                required
                value={description}
                placeholder="e.g. Duo Chemistry sort arrow didn't flip on mobile"
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>

            {status === 'error' && (
              <p className="report-error" role="alert">
                {error}
                {sendFailed && (
                  <>
                    {' '}
                    <a href={mailto}>Email · {EMAIL}</a>
                  </>
                )}
              </p>
            )}

            <button className="solid" type="submit" disabled={status === 'sending'}>
              {status === 'sending' ? <span className="spinner" aria-label="Sending" /> : 'Send Report'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
