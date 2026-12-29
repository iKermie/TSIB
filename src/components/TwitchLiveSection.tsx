import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { Shape } from './ui'

// Live status comes from /api/twitch-live (roster config: api_backup/twitch-channels.json).
// Shared at the App root so one Twitch iframe stays alive when popping out into the mini player
// and while scrolling or moving between routes (no stream restart, no double audio).

export type LiveStream = {
  stacker: string
  channel: string
  title: string
  game: string
  viewers: number | null
  startedAt: string | null
}

const REFRESH_MS = 60 * 1000
const CHANNEL_RE = /^[a-z0-9_]{1,25}$/
const STACKERS = ['THE STACK', 'Kermie', 'Coach Sully', 'Ian', 'Ryan', 'Chin', 'Norm', 'Mattio', 'Kirsten']
const PROD_PARENTS = ['thestackisback.com', 'www.thestackisback.com']
const DESKTOP_MIN = 1024

function cleanLive(raw: unknown): LiveStream[] {
  if (!raw || typeof raw !== 'object') return []
  const list = (raw as { live?: unknown }).live
  if (!Array.isArray(list)) return []
  const out: LiveStream[] = []
  const seen = new Set<string>()
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const channel = typeof row.channel === 'string' ? row.channel.trim().toLowerCase() : ''
    const stacker = STACKERS.find((name) => typeof row.stacker === 'string' && name.toLowerCase() === row.stacker.trim().toLowerCase())
    if (!stacker || !CHANNEL_RE.test(channel) || seen.has(channel)) continue
    seen.add(channel)
    const viewers = typeof row.viewers === 'number' && Number.isFinite(row.viewers) && row.viewers >= 0 ? Math.floor(row.viewers) : null
    out.push({
      stacker,
      channel,
      title: typeof row.title === 'string' ? row.title.slice(0, 140) : '',
      game: typeof row.game === 'string' ? row.game.slice(0, 60) : '',
      viewers,
      startedAt: typeof row.startedAt === 'string' && Number.isFinite(Date.parse(row.startedAt)) ? row.startedAt : null,
    })
  }
  return out
}

function parentParams() {
  const parents = [...PROD_PARENTS]
  const host = typeof window !== 'undefined' ? window.location.hostname : ''
  if ((host === 'localhost' || host === '127.0.0.1') && !parents.includes(host)) parents.push(host)
  return parents.map((parent) => 'parent=' + encodeURIComponent(parent)).join('&')
}

function playerSrc(channel: string) {
  return 'https://player.twitch.tv/?channel=' + channel + '&' + parentParams() + '&muted=true'
}

function chatSrc(channel: string) {
  return 'https://www.twitch.tv/embed/' + channel + '/chat?' + parentParams() + '&darkpopout'
}

function viewersLabel(viewers: number | null) {
  if (viewers == null) return ''
  return viewers.toLocaleString() + (viewers === 1 ? ' viewer' : ' viewers')
}

function uptimeLabel(startedAt: string | null, now: number) {
  if (!startedAt) return ''
  const mins = Math.floor((now - Date.parse(startedAt)) / 60000)
  if (!Number.isFinite(mins) || mins < 0) return ''
  const h = Math.floor(mins / 60)
  return 'Live ' + (h ? h + 'h ' : '') + (mins % 60) + 'm'
}

function isDesktop() {
  return typeof window !== 'undefined' && window.innerWidth >= DESKTOP_MIN
}

function MiniPlayerIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="14" rx="2" />
      <rect x="12" y="10" width="7" height="6" rx="1" fill="currentColor" />
    </svg>
  )
}

type TwitchLiveContextValue = {
  live: LiveStream[]
  active: LiveStream | null
  activeChannel: string | null
  setActiveChannel: (channel: string) => void
  now: number
  miniOpen: boolean
  openMini: () => void
  closeMini: () => void
  toggleMini: () => void
  slotEl: HTMLDivElement | null
  setSlotEl: (el: HTMLDivElement | null) => void
}

const TwitchLiveContext = createContext<TwitchLiveContextValue | null>(null)

export function TwitchLiveProvider({ children }: { children: ReactNode }) {
  const [live, setLive] = useState<LiveStream[]>([])
  const [activeChannel, setActiveChannel] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [miniOpen, setMiniOpen] = useState(false)
  const [slotEl, setSlotEl] = useState<HTMLDivElement | null>(null)
  const lastFetch = useRef(0)

  const refresh = useCallback(async () => {
    lastFetch.current = Date.now()
    try {
      const response = await fetch('/api/twitch-live', { headers: { Accept: 'application/json' } })
      if (!response.ok) return
      const next = cleanLive(await response.json())
      setLive(next)
      setNow(Date.now())
    } catch {
      // Keep whatever we had; the section simply stays as-is (or hidden).
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, REFRESH_MS)
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastFetch.current >= REFRESH_MS) void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  // Keep the chosen POV while it's still live; otherwise fall back to the first (priority) stream.
  useEffect(() => {
    setActiveChannel((current) => (current && live.some((stream) => stream.channel === current) ? current : live[0]?.channel ?? null))
    if (!live.length) setMiniOpen(false)
  }, [live])

  const activeRaw = live.length ? (live.find((stream) => stream.channel === activeChannel) ?? live[0]) : null
  const active = activeRaw && CHANNEL_RE.test(activeRaw.channel) ? activeRaw : null

  const openMini = useCallback(() => {
    if (active) setMiniOpen(true)
  }, [active])

  const closeMini = useCallback(() => {
    setMiniOpen(false)
  }, [])

  const toggleMini = useCallback(() => {
    setMiniOpen((open) => (active ? !open : false))
  }, [active])

  return (
    <TwitchLiveContext.Provider
      value={{
        live,
        active,
        activeChannel,
        setActiveChannel,
        now,
        miniOpen,
        openMini,
        closeMini,
        toggleMini,
        slotEl,
        setSlotEl,
      }}
    >
      {children}
    </TwitchLiveContext.Provider>
  )
}

function useTwitchLive() {
  const ctx = useContext(TwitchLiveContext)
  if (!ctx) throw new Error('useTwitchLive must be used inside TwitchLiveProvider')
  return ctx
}

export function TwitchLiveSection() {
  const { live, active, setActiveChannel, now, miniOpen, toggleMini, closeMini, setSlotEl } = useTwitchLive()
  const [chatOpen, setChatOpen] = useState<boolean>(() => isDesktop())

  useEffect(() => {
    return () => setSlotEl(null)
  }, [setSlotEl])

  if (!active) return null
  const meta = [active.game, viewersLabel(active.viewers), uptimeLabel(active.startedAt, now)].filter(Boolean)

  return (
    <section className="twitch-live panel" aria-label="Live now on Twitch" data-testid="twitch-live">
      <header className="tl-head">
        <div className="tl-title">
          <span className="tl-badge"><span className="tl-dot" aria-hidden="true">🔴</span>LIVE NOW</span>
          {live.length > 1 && <span className="tl-count" data-testid="tl-count">{live.length} live</span>}
        </div>
        <div className="tl-actions">
          <button
            type="button"
            className={'tl-mini-btn' + (miniOpen ? ' active' : '')}
            aria-pressed={miniOpen}
            data-testid="tl-mini-toggle"
            onClick={toggleMini}
          >
            <MiniPlayerIcon />
            <span>{miniOpen ? 'Dock player' : 'Mini player'}</span>
          </button>
          <button
            type="button"
            className="tl-chat-toggle"
            aria-expanded={chatOpen}
            aria-controls="tl-chat"
            data-testid="tl-chat-toggle"
            onClick={() => setChatOpen((open) => !open)}
          >
            {chatOpen ? 'Hide chat' : 'Show chat'}
          </button>
          <a className="tl-watch" href={'https://www.twitch.tv/' + active.channel} target="_blank" rel="noopener noreferrer" data-testid="tl-watch">
            Watch on Twitch ↗
          </a>
        </div>
      </header>

      <div className="tl-now">
        <Shape name={active.stacker} size={20} />
        <b className="tl-stacker" data-testid="tl-stacker">{active.stacker}</b>
        {active.title && <span className="tl-stream-title" title={active.title}>{active.title}</span>}
        {meta.length > 0 && <span className="tl-meta">{meta.join(' · ')}</span>}
      </div>

      {live.length > 1 && (
        <div className="tl-pov" role="group" aria-label="Switch POV" data-testid="tl-pov">
          {live.map((stream) => (
            <button
              key={stream.channel}
              type="button"
              className={'tl-pov-btn' + (stream.channel === active.channel ? ' active' : '')}
              aria-pressed={stream.channel === active.channel}
              data-channel={stream.channel}
              onClick={() => setActiveChannel(stream.channel)}
            >
              <Shape name={stream.stacker} size={16} />
              <b>{stream.stacker}</b>
              <small>{[stream.game, viewersLabel(stream.viewers)].filter(Boolean).join(' · ') || 'Live'}</small>
            </button>
          ))}
        </div>
      )}

      <div className={'tl-stage' + (chatOpen ? ' with-chat' : '')}>
        <div
          ref={setSlotEl}
          className={'tl-player tl-player-slot' + (miniOpen ? ' is-popped' : '')}
          data-testid="tl-player-slot"
        >
          {miniOpen && (
            <div className="tl-slot-placeholder">
              <span className="tl-slot-status">
                <span className="tl-dot" aria-hidden="true">🔴</span>
                Playing in mini player
              </span>
              <button type="button" className="tl-slot-dock" onClick={closeMini} data-testid="tl-slot-dock">
                Dock back here
              </button>
            </div>
          )}
        </div>
        {chatOpen && (
          <div className="tl-chat" id="tl-chat">
            <iframe src={chatSrc(active.channel)} title={active.stacker + ' Twitch chat'} data-testid="tl-chat" />
          </div>
        )}
      </div>
    </section>
  )
}

type BoxRect = { top: number; left: number; width: number; height: number }

export function TwitchPersistentPlayer({
  isHome,
  onGoHome,
  shellRef,
}: {
  isHome: boolean
  onGoHome: () => void
  shellRef: RefObject<HTMLDivElement | null>
}) {
  const { active, miniOpen, closeMini, slotEl } = useTwitchLive()
  const [dockedBox, setDockedBox] = useState<BoxRect | null>(null)
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const playerShellRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    width: number
    height: number
  } | null>(null)

  const shouldRender = Boolean(active && (miniOpen || isHome))

  const measureSlot = useCallback(() => {
    if (!slotEl || !shellRef.current) return
    const s = slotEl.getBoundingClientRect()
    const p = shellRef.current.getBoundingClientRect()
    if (s.width <= 0 || s.height <= 0) return
    const next: BoxRect = {
      top: Math.round((s.top - p.top) * 10) / 10,
      left: Math.round((s.left - p.left) * 10) / 10,
      width: Math.round(s.width * 10) / 10,
      height: Math.round(s.height * 10) / 10,
    }
    setDockedBox((prev) =>
      prev && prev.top === next.top && prev.left === next.left && prev.width === next.width && prev.height === next.height
        ? prev
        : next,
    )
  }, [slotEl, shellRef])

  useLayoutEffect(() => {
    if (miniOpen || !isHome || !slotEl || !shellRef.current) {
      if (!isHome) setDockedBox(null)
      return
    }
    measureSlot()
    let rafId = 0
    const schedule = () => {
      if (rafId) return
      rafId = window.requestAnimationFrame(() => {
        rafId = 0
        measureSlot()
      })
    }

    const ro = new ResizeObserver(schedule)
    ro.observe(slotEl)
    ro.observe(shellRef.current)
    const mainEl = slotEl.closest('.main')
    if (mainEl) ro.observe(mainEl)

    const mo = new MutationObserver((records) => {
      const host = playerShellRef.current
      for (const r of records) {
        if (host && (r.target === host || host.contains(r.target))) continue
        schedule()
        break
      }
    })
    mo.observe(shellRef.current, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })

    window.addEventListener('resize', schedule)
    const t1 = window.setTimeout(measureSlot, 120)
    const t2 = window.setTimeout(measureSlot, 450)

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', schedule)
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [miniOpen, isHome, slotEl, shellRef, measureSlot])

  // Reset custom drag coordinates when mini player closes so reopening always starts cleanly pinned.
  useEffect(() => {
    if (!miniOpen) {
      setDragPos(null)
      setDragging(false)
      dragStateRef.current = null
    }
  }, [miniOpen])

  // Re-clamp dragged mini player if the viewport resizes or rotates.
  useEffect(() => {
    if (!miniOpen || !dragPos) return
    const clampToViewport = () => {
      const el = playerShellRef.current
      if (!el) return
      const w = el.offsetWidth
      const h = el.offsetHeight
      const maxX = Math.max(8, window.innerWidth - w - 8)
      const maxY = Math.max(8, window.innerHeight - h - 8)
      setDragPos((prev) =>
        prev
          ? {
              x: Math.min(Math.max(8, prev.x), maxX),
              y: Math.min(Math.max(8, prev.y), maxY),
            }
          : null,
      )
    }
    window.addEventListener('resize', clampToViewport)
    return () => window.removeEventListener('resize', clampToViewport)
  }, [miniOpen, dragPos])

  if (!shouldRender || !active) return null

  const onBarPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!miniOpen) return
    if (event.button !== 0) return
    if ((event.target as Element).closest('button, a')) return
    const shell = playerShellRef.current
    if (!shell) return
    const rect = shell.getBoundingClientRect()
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
      height: rect.height,
    }
    setDragging(true)
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // ignore if capture is unavailable
    }
  }

  const onBarPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== event.pointerId) return
    const dx = event.clientX - state.startX
    const dy = event.clientY - state.startY
    const maxX = Math.max(8, window.innerWidth - state.width - 8)
    const maxY = Math.max(8, window.innerHeight - state.height - 8)
    const x = Math.min(Math.max(8, state.originX + dx), maxX)
    const y = Math.min(Math.max(8, state.originY + dy), maxY)
    setDragPos({ x: Math.round(x), y: Math.round(y) })
  }

  const onBarPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== event.pointerId) return
    dragStateRef.current = null
    setDragging(false)
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // ignore
    }
  }

  const handleDock = () => {
    closeMini()
    if (!isHome) onGoHome()
  }

  const shellStyle: CSSProperties = miniOpen
    ? dragPos
      ? { left: dragPos.x, top: dragPos.y, right: 'auto', bottom: 'auto' }
      : {}
    : dockedBox
      ? { top: dockedBox.top, left: dockedBox.left, width: dockedBox.width, height: dockedBox.height }
      : { visibility: 'hidden', pointerEvents: 'none', top: 0, left: 0, width: 1, height: 1 }

  return (
    <div
      ref={playerShellRef}
      className={'tl-player-shell ' + (miniOpen ? 'is-mini' : 'is-docked') + (dragging ? ' is-dragging' : '')}
      style={shellStyle}
      role={miniOpen ? 'region' : undefined}
      aria-label={miniOpen ? 'Live stream mini player' : undefined}
      data-testid={miniOpen ? 'tl-mini-player' : 'tl-docked-player'}
    >
      <div
        className="tl-mini-bar"
        onPointerDown={onBarPointerDown}
        onPointerMove={onBarPointerMove}
        onPointerUp={onBarPointerEnd}
        onPointerCancel={onBarPointerEnd}
      >
        <div className="tl-mini-label">
          <span className="tl-mini-grip" aria-hidden="true">⋮⋮</span>
          <span className="tl-dot" aria-hidden="true">🔴</span>
          <strong className="tl-mini-name">{active.stacker}</strong>
          <span className="tl-mini-tag">LIVE</span>
        </div>
        <div className="tl-mini-controls">
          <button
            type="button"
            className="tl-mini-ctrl"
            onClick={handleDock}
            aria-label="Return to full player"
            title="Return to full player"
            data-testid="tl-mini-dock"
          >
            Dock
          </button>
          <button
            type="button"
            className="tl-mini-ctrl tl-mini-close"
            onClick={closeMini}
            aria-label="Close mini player"
            title="Close mini player"
            data-testid="tl-mini-close"
          >
            ✕
          </button>
        </div>
      </div>
      <div className="tl-video-wrap">
        <iframe
          src={playerSrc(active.channel)}
          title={active.stacker + ' live on Twitch'}
          allow="autoplay; fullscreen"
          allowFullScreen
          data-testid="tl-player"
        />
      </div>
    </div>
  )
}
