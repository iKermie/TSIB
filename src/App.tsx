import { useEffect, useMemo, useRef, useState } from 'react'
import { stack } from './data'
import { ReportBugButton, ReportBugModal, tabLabel } from './components/ReportBugModal'
import { SocialLinks } from './components/SocialLinks'
import { scrubLegacySession } from './stackmarketBank'
import { FooterLiveControls } from './components/LiveSessionCard'
import { TwitchLiveProvider, TwitchPersistentPlayer } from './components/TwitchLiveSection'
import { MobileTabLoop } from './components/MobileTabLoop'
import { InstallAppBanner } from './components/InstallAppBanner'
import { MatchModal } from './components/ui'
import { Home } from './views/Home'
import { StatsHub } from './views/StatsHub'
import { Roster } from './views/Roster'
import { Rankings } from './views/Rankings'
import { Matches } from './views/Matches'
import { MapsDuos } from './views/MapsDuos'
import { Market } from './views/Market'
import { Cases } from './views/Cases'
import { PlayerPage } from './views/PlayerPage'
import { LoadoutView } from './views/LoadoutView'
import { GuestPlayerPage, isGuestPageName } from './views/GuestPlayerPage'
import { WeekendRecaps } from './views/WeekendRecaps'
import { nameForSlug, playerPath, slugForName } from './lib/players'
import type { Match } from './types'

function RefreshButton() {
  const [isRefreshing, setIsRefreshing] = useState(false)
  function refresh() {
    if (isRefreshing) return
    setIsRefreshing(true)
    try {
      navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {})
    } catch {
      // ignore: reload below still pulls the latest deploy
    }
    window.location.reload()
  }
  return (
    <button
      className={'refresh-btn' + (isRefreshing ? ' is-refreshing' : '')}
      type="button"
      onClick={refresh}
      aria-label="Refresh"
      title="Refresh"
      aria-busy={isRefreshing}
    >
      <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 12a8 8 0 1 1-2.34-5.66" />
        <path d="M20 4v5h-5" />
      </svg>
    </button>
  )
}

const TABS = [
  { id: 'home', label: 'Command' },
  { id: 'stats', label: 'Stats' },
  { id: 'roster', label: 'Roster' },
  { id: 'rankings', label: 'Power Rankings' },
  { id: 'matches', label: 'Matches' },
  { id: 'weekend-recaps', label: 'Recaps' },
  { id: 'maps', label: 'Maps & Duos' },
  { id: 'market', label: 'StackMarket' },
  { id: 'cases', label: 'Cases' },
] as const

// Standalone game pages are retired: games live only on player profiles.
// Old Flappy Phoenix links open Coach Sully's profile; old Neon Rocket links open Ian's profile.
const FLAPPY_OLD_PATHS = new Set(['/flappy', '/flappy-phoenix', '/coin-flip', '/games', '/games/flappy', '/games/coin-flip'])
const NEON_OLD_PATHS = new Set(['/neon', '/neon-rocket'])
const FLAPPY_OLD_HASHES = new Set(['flappy', 'flappy-phoenix', 'coin-flip', 'games'])
const NEON_OLD_HASHES = new Set(['neon', 'neon-rocket'])
// Views that live on their own clean path instead of a hash route.
const PATH_VIEWS = new Set(['/weekend-recaps'])

function retiredGameTarget(): string | null {
  const path = cleanPath().toLowerCase()
  const hashView = window.location.hash.replace(/^#\/?/, '').split('/')[0].toLowerCase()
  if (FLAPPY_OLD_PATHS.has(path) || FLAPPY_OLD_HASHES.has(hashView)) return 'coach-sully'
  if (NEON_OLD_PATHS.has(path) || NEON_OLD_HASHES.has(hashView)) return 'ian'
  return null
}

function cleanPath() {
  return window.location.pathname.replace(/\/+$/, '')
}

function parseRoute() {
  if (window.location.pathname.replace(/\/+$/, '') === '/weekend-recaps') {
    const sub = window.location.hash.replace(/^#\/?/, '').split('/')[1]
    return { view: 'weekend-recaps', param: sub ?? null }
  }
  const retired = retiredGameTarget()
  if (retired) {
    return { view: 'player', param: retired }
  }
  const pathLoadout = window.location.pathname.match(/^\/player\/([^/]+)\/loadout\/?$/)
  if (pathLoadout) {
    const rawSlug = decodeURIComponent(pathLoadout[1])
    const name = nameForSlug(rawSlug)
    return { view: 'loadout', param: name ? slugForName(name) : rawSlug }
  }
  const pathPlayer = window.location.pathname.match(/^\/player\/([^/]+)\/?$/)
  if (pathPlayer) {
    const raw = decodeURIComponent(pathPlayer[1])
    const name = nameForSlug(raw)
    return { view: 'player', param: name ? slugForName(name) : raw }
  }
  const raw = window.location.hash.replace(/^#\/?/, '')
  const [view, param, sub] = raw.split('/')
  if ((view === 'player' || view === 'roster') && param) {
    const decoded = decodeURIComponent(param)
    const name = nameForSlug(decoded) ?? decoded
    if (sub && sub.toLowerCase() === 'loadout') {
      return { view: 'loadout', param: slugForName(name) }
    }
    return { view: 'player', param: slugForName(name) }
  }
  return { view: view || 'home', param: param ? decodeURIComponent(param) : null }
}

export default function App() {
  useEffect(() => { scrubLegacySession() }, [])
  const [{ view, param }, setRoute] = useState(parseRoute)
  const [match, setMatch] = useState<Match | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const shellRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = document.documentElement
    const placeSocials = () => {
      const slot = document.querySelector<HTMLElement>('.header-socials-slot')
      const strip = document.querySelector<HTMLElement>('.header-socials-strip')
      const shell = document.querySelector<HTMLElement>('.app-shell')
      if (!slot || !strip || !shell) return
      const scrolled = window.scrollY > 4
      if (!scrolled) {
        root.classList.remove('socials-scrolled')
        const links = strip.querySelector<HTMLElement>('.header-socials')
        slot.style.width = ''
        slot.style.height = ''
        strip.style.width = ''
        strip.style.height = ''
        if (links) {
          const mobile = window.matchMedia('(max-width: 680px)').matches
          if (mobile) {
            slot.style.width = '100%'
            const slotWidth = slot.getBoundingClientRect().width
            strip.style.width = `${slotWidth}px`
            slot.style.height = `${Math.ceil(links.getBoundingClientRect().height)}px`
          } else {
            const natural = links.getBoundingClientRect()
            slot.style.width = `${Math.ceil(natural.width)}px`
            slot.style.height = `${Math.ceil(natural.height)}px`
          }
        }
        const placed = slot.getBoundingClientRect()
        const shellBox = shell.getBoundingClientRect()
        strip.style.top = `${placed.top - shellBox.top}px`
        strip.style.left = `${placed.left - shellBox.left}px`
        strip.style.width = `${placed.width}px`
        strip.style.height = `${placed.height}px`
        strip.style.visibility = 'visible'
      }
      root.classList.toggle('socials-scrolled', scrolled)
    }
    placeSocials()
    const onScroll = () => placeSocials()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    const ro = new ResizeObserver(() => placeSocials())
    const slot = document.querySelector('.header-socials-slot')
    if (slot) ro.observe(slot)
    const later = window.setTimeout(placeSocials, 300)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      ro.disconnect()
      window.clearTimeout(later)
    }
  }, [])

  useEffect(() => {
    const sync = () => {
      const retired = retiredGameTarget()
      if (retired) window.history.replaceState({}, '', `/player/${retired}`)
      setRoute(parseRoute())
    }
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    const retired = retiredGameTarget()
    if (retired) {
      window.history.replaceState({}, '', `/player/${retired}`)
      setRoute(parseRoute())
    }
    if (!window.location.hash && !window.location.pathname.startsWith('/player/') && !PATH_VIEWS.has(cleanPath())) {
      window.location.hash = '#/home'
    }
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])

  const playerName = view === 'player' && param ? nameForSlug(param) : null
  const loadoutName = view === 'loadout' && param ? nameForSlug(param) : null
  const active = (playerName || loadoutName) ? 'roster' : TABS.some((tab) => tab.id === view) ? view : 'home'

  useEffect(() => {
    if (view === 'player' && param && window.location.pathname !== `/player/${param}`) {
      window.history.replaceState({}, '', `/player/${param}`)
    }
  }, [view, param])

  const focusedMatch = useMemo(() => {
    if (active === 'matches' && param) return stack.matches.find((row) => row.id === param) ?? null
    return null
  }, [active, param])

  useEffect(() => {
    if (focusedMatch) setMatch(focusedMatch)
    else setMatch(null)
  }, [view, param, focusedMatch])

  function go(next: string) {
    if (next.startsWith('player/')) {
      const slug = next.slice('player/'.length)
      const name = nameForSlug(slug)
      const canonical = name ? slugForName(name) : slug
      window.history.pushState({}, '', name ? playerPath(name) : `/player/${canonical}`)
      setRoute({ view: 'player', param: canonical })
      window.scrollTo(0, 0)
      return
    }
    if (next === 'weekend-recaps') {
      window.history.pushState({}, '', '/weekend-recaps')
      setRoute({ view: 'weekend-recaps', param: null })
      window.scrollTo(0, 0)
      return
    }
    if (FLAPPY_OLD_HASHES.has(next)) return go('player/coach-sully')
    if (NEON_OLD_HASHES.has(next)) return go('player/ian')
    const hash = `#/${next}`
    if (window.location.pathname.startsWith('/player/') || PATH_VIEWS.has(cleanPath())) {
      window.history.pushState({}, '', `/${hash}`)
    }
    else window.location.hash = hash
    setRoute(parseRoute())
    window.scrollTo(0, 0)
  }

  function openPlayer(name: string) {
    go(`player/${slugForName(name)}`)
  }

  function openLoadout(name: string) {
    const slug = slugForName(name)
    const hash = `#/player/${slug}/loadout`
    if (window.location.pathname.startsWith('/player/') || PATH_VIEWS.has(cleanPath())) {
      window.history.pushState({}, '', `/${hash}`)
    } else {
      window.location.hash = hash
    }
    setRoute({ view: 'loadout', param: slug })
    window.scrollTo(0, 0)
  }

  const isHome = !playerName && !loadoutName && view !== 'player' && view !== 'loadout' && active === 'home'

  return (
    <TwitchLiveProvider>
    <div className="side-gutters" aria-hidden="true">
      <div className="gutter gutter-left">
        <span className="gutter-tick gutter-tick-top" />
        <span className="gutter-tick gutter-tick-bottom" />
        <span className="gutter-rail" />
        <span className="gutter-slash" />
        <span className="gutter-tag">THE STACK // ACT 6</span>
      </div>
      <div className="gutter gutter-right">
        <span className="gutter-tick gutter-tick-top" />
        <span className="gutter-tick gutter-tick-bottom" />
        <span className="gutter-rail" />
        <span className="gutter-slash" />
        <span className="gutter-tag">01 // {stack.team.overall.n}G</span>
      </div>
    </div>
    <div className="app-shell" ref={shellRef}>
      {/* iOS 26+ standalone: fixed top-edge strip stops the system scroll-edge fade over the header */}
      <div className="ios-status-strip" aria-hidden="true" />
      <InstallAppBanner />

      <header className="topbar">
        <a className="brand" href="/#/home" onClick={(event) => { event.preventDefault(); go('home') }}>
          <img src="/icons/siren_1f6a8.png" alt="" />
          <strong>THE STACK</strong>
        </a>
        <nav className="nav" aria-label="Primary">
          {TABS.map((tab) => (
            <button key={tab.id} className={active === tab.id ? 'active' : ''} onClick={() => go(tab.id)}>
              {tab.label}
            </button>
          ))}
        </nav>
        {/* Invisible slot keeps the original socials layout inside the sticky header. */}
        <div className="social-links header-socials header-socials-slot" aria-hidden="true" />
        <div className="topbar-actions">
          <RefreshButton />
          <ReportBugButton onClick={() => setReportOpen(true)} />
        </div>
      </header>

      {/* Socials stay in place at the top, but scroll away with the page instead of sticking. */}
      <div className="header-socials-strip">
        <SocialLinks className="social-links header-socials" />
      </div>

      <main className="main">
        {playerName && isGuestPageName(playerName) && (
          <GuestPlayerPage
            name={playerName}
            onBack={() => go('roster')}
            onOpenPlayer={openPlayer}
            onOpenMatch={setMatch}
          />
        )}
        {playerName && !isGuestPageName(playerName) && (
          <PlayerPage
            name={playerName}
            onBack={() => go('roster')}
            onOpenPlayer={openPlayer}
            onOpenMatch={setMatch}
          />
        )}
        {loadoutName && (
          <LoadoutView
            name={loadoutName}
            onBack={() => openPlayer(loadoutName)}
            onSelectPlayer={openLoadout}
          />
        )}
        {view === 'player' && !playerName && (
          <PlayerPage name="" onBack={() => go('roster')} onOpenPlayer={openPlayer} onOpenMatch={setMatch} />
        )}
        {!playerName && !loadoutName && view !== 'player' && view !== 'loadout' && active === 'home' && <Home onOpenMatch={setMatch} onGo={go} onOpenPlayer={openPlayer} />}
        {!playerName && !loadoutName && view !== 'player' && view !== 'loadout' && active === 'stats' && <StatsHub onOpenPlayer={openPlayer} />}
        {!playerName && !loadoutName && view !== 'player' && view !== 'loadout' && active === 'roster' && (
          <Roster onOpenPlayer={openPlayer} />
        )}
        {!playerName && !loadoutName && view !== 'player' && view !== 'loadout' && active === 'rankings' && <Rankings onOpenPlayer={openPlayer} />}
        {active === 'matches' && <Matches onOpenMatch={setMatch} focusId={param} />}
        {active === 'maps' && <MapsDuos onOpenPlayer={openPlayer} />}
        {active === 'market' && <Market focus={param} />}
        {active === 'cases' && <Cases key={param ?? ''} initialPlayer={param} onOpenPlayer={openPlayer} />}
        {active === 'weekend-recaps' && <WeekendRecaps focus={param} />}
      </main>

      <footer className="footer">
        <SocialLinks />
        <ReportBugButton onClick={() => setReportOpen(true)} />
        <FooterLiveControls onGoCommand={() => go('home')} />
        <div className="siren-line">🚨 THE STACK IS BACK 🚨</div>
        <p className="muted">Act 6 group games through {stack.team.data_through} · Glitch · {stack.meta.season}</p>
      </footer>

      <MobileTabLoop tabs={TABS} active={active} onGo={go} />

      <TwitchPersistentPlayer isHome={isHome} onGoHome={() => go('home')} shellRef={shellRef} />

      {match && <MatchModal match={match} onClose={() => setMatch(null)} />}
      {reportOpen && <ReportBugModal currentTab={tabLabel(view === 'player' ? 'player' : active)} onClose={() => setReportOpen(false)} />}
    </div>
    </TwitchLiveProvider>
  )
}
