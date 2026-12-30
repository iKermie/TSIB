import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'

export type LoopTab = { id: string; label: string }

// Mobile-only "pull up at the bottom to jump to the next tab" loop.
// A jump only happens from a deliberate gesture: a single finger that STARTS at the very bottom of the
// page and keeps dragging up. Passive scroll events (momentum bounce, content shrinking, the iOS keyboard
// opening/closing, a route change while scrolled down) can never switch tabs on their own.
const MOBILE_QUERY = '(max-width: 768px), (pointer: coarse) and (max-width: 1024px)'
const BOTTOM_SLOP = 8 // px from the very bottom that still counts as "at the bottom"
const PULL_THRESHOLD = 80 // px of pull-up (finger lifted) needed to advance
const PULL_INSTANT = 110 // px: advance immediately while still holding
const RUBBER_BAND = 60 // px of iOS rubber-band overscroll, only counted during an armed pull
const COOLDOWN_MS = 650 // after a jump, ignore further pulls so one swipe never skips two tabs
const ROUTE_GUARD_MS = 900 // after any tab/route change, nothing can trigger a jump
const LAYOUT_GUARD_MS = 600 // after the page height or viewport changes, nothing can trigger a jump
const CARD_PRESS_MS = 1500 // a card tap must come from a press that started on the card itself

function docHeight() {
  const el = document.documentElement
  return Math.max(el.scrollHeight, document.body ? document.body.scrollHeight : 0)
}

function viewBottom() {
  const vv = window.visualViewport
  // Use the visual viewport so pages that are slightly wider than the screen (layout viewport grows) still count as "at the bottom".
  const bottom = vv ? vv.pageTop + vv.height : window.scrollY + window.innerHeight
  return Math.max(bottom, window.scrollY + window.innerHeight)
}

function atBottom() {
  return viewBottom() >= docHeight() - BOTTOM_SLOP
}

function isScrollableX(node: Element) {
  if (node.scrollWidth <= node.clientWidth + 4) return false
  const ox = getComputedStyle(node).overflowX
  return ox === 'auto' || ox === 'scroll'
}

function inFixedOverlay(node: Element | null) {
  let el: Element | null = node
  while (el && el !== document.body && el !== document.documentElement) {
    const pos = getComputedStyle(el).position
    if (pos === 'fixed' || pos === 'sticky') return true
    el = el.parentElement
  }
  return false
}

function overlayOpen() {
  return !!document.querySelector('.modal-backdrop, .wr-lightbox, .drawer-backdrop, [aria-modal="true"], .bet-slip-mobile.open')
}

function editableFocused() {
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || el.matches('input, textarea, select')
}

function zoomedOrKeyboard() {
  const vv = window.visualViewport
  if (!vv) return false
  if (vv.scale > 1.05) return true // pinch-zoomed: page edges are not real "bottoms"
  return vv.height < window.innerHeight * 0.8 // on-screen keyboard is up
}

const INTERACTIVE = [
  'a[href]', 'button:not(.tab-loop)', 'input', 'textarea', 'select', 'label', 'summary', 'option',
  '[role="button"]', '[role="link"]', '[role="tab"]', '[role="dialog"]', '[contenteditable="true"]', '[tabindex]:not(.tab-loop)',
  'canvas', '.plane-shell.is-flying .plane-cockpit', '.plane-shell.is-flying .plane-sys-strip', '.flappy-stage', '.wr-carousel', '.wr-thumbs', '.overflow-x-auto', '.bet-slip', '.bet-slip-mobile',
  '.market-card', '.market-pager', '.modal-backdrop', '.wr-lightbox', '.nav', '.topbar',
].join(', ')

function shouldIgnoreStart(target: EventTarget | null) {
  if (!(target instanceof Element)) return true
  if (target.closest(INTERACTIVE)) return true
  if (inFixedOverlay(target)) return true
  let el: Element | null = target
  while (el && el !== document.body) {
    if (isScrollableX(el)) return true
    el = el.parentElement
  }
  return false
}

export function MobileTabLoop({ tabs, active, onGo }: { tabs: readonly LoopTab[]; active: string; onGo: (id: string) => void }) {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches)
  const fillRef = useRef<HTMLSpanElement>(null)
  const cardRef = useRef<HTMLButtonElement>(null)
  const index = Math.max(0, tabs.findIndex((tab) => tab.id === active))
  const next = tabs[(index + 1) % tabs.length]
  const nextRef = useRef(next.id)
  nextRef.current = next.id
  const goRef = useRef(onGo)
  goRef.current = onGo
  // Shared guard state (read by both the gesture listeners and the card tap).
  const guardUntilRef = useRef(0)
  const routeGuardRef = useRef(0) // card taps only respect route changes; press-origin blocks ghost clicks
  const resetRef = useRef<() => void>(() => {})
  const cardPressRef = useRef(0)
  const lastPressRef = useRef(0)

  const guard = (ms: number) => {
    guardUntilRef.current = Math.max(guardUntilRef.current, Date.now() + ms)
    resetRef.current()
  }

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const sync = () => setMobile(mq.matches)
    mq.addEventListener('change', sync)
    sync()
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Any tab / route change: cancel any gesture in progress and block triggers while the new tab settles.
  useEffect(() => {
    guard(ROUTE_GUARD_MS)
    routeGuardRef.current = Date.now() + ROUTE_GUARD_MS
    cardPressRef.current = 0
  }, [active])

  useEffect(() => {
    if (!mobile) return
    let armed = false // a deliberate pull: one finger that started at the bottom, outside any control
    let startY = 0
    let startX = 0
    let startDocH = 0
    let pull = 0
    let fired = false
    let cooldownUntil = 0
    let lockTopUntil = 0
    let fingerDown = false
    let holdLock = false // stays locked until the finger that triggered the jump lifts
    let lastDocH = docHeight()
    const topLocked = () => holdLock || Date.now() < lockTopUntil

    const setProgress = (p: number, ready: boolean) => {
      if (fillRef.current) fillRef.current.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(1) + '%'
      cardRef.current?.classList.toggle('is-ready', ready)
      cardRef.current?.classList.toggle('is-pulling', p > 0)
    }

    const disarm = () => {
      armed = false
      pull = 0
      setProgress(0, false)
    }
    resetRef.current = disarm

    const blocked = () =>
      Date.now() < guardUntilRef.current || Date.now() < cooldownUntil || overlayOpen() || editableFocused() || zoomedOrKeyboard()

    const toTop = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })

    const advance = () => {
      if (fired || !armed || blocked()) return
      fired = true
      armed = false
      cooldownUntil = Date.now() + COOLDOWN_MS
      lockTopUntil = Date.now() + COOLDOWN_MS
      holdLock = fingerDown // only hold the lock while the triggering finger is still on screen
      setProgress(1, true)
      cardRef.current?.classList.add('is-going')
      const target = nextRef.current
      window.setTimeout(() => {
        goRef.current(target)
        toTop()
        window.requestAnimationFrame(toTop)
        window.setTimeout(toTop, 60)
        setProgress(0, false)
        cardRef.current?.classList.remove('is-going')
      }, 120)
    }

    const onStart = (event: TouchEvent) => {
      fingerDown = true
      fired = false
      disarm()
      if (event.touches.length !== 1) return
      const t = event.touches[0]
      startX = t.screenX
      startY = t.screenY
      startDocH = docHeight()
      armed = !blocked() && !shouldIgnoreStart(event.target) && atBottom()
    }

    const onMove = (event: TouchEvent) => {
      if (topLocked()) {
        if (event.cancelable) event.preventDefault()
        if (window.scrollY > 0) toTop()
        return
      }
      if (!armed || fired) return
      if (event.touches.length !== 1 || blocked() || Math.abs(docHeight() - startDocH) > 4) {
        disarm()
        return
      }
      const t = event.touches[0]
      const dx = t.screenX - startX
      const dy = startY - t.screenY // positive = finger moving up (pulling up)
      if (Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy)) {
        disarm() // sideways swipe, not a pull
        return
      }
      if (!atBottom() || dy < -6) {
        disarm() // user scrolled back up instead of pulling
        return
      }
      pull = Math.max(0, dy)
      setProgress(pull / PULL_THRESHOLD, pull >= PULL_THRESHOLD)
      if (pull >= PULL_INSTANT) advance()
    }

    const onEnd = (event: TouchEvent) => {
      fingerDown = event.touches.length > 0
      if (holdLock && !fingerDown) {
        holdLock = false
        lockTopUntil = Date.now() + 350 // catch release momentum
        toTop()
        window.setTimeout(() => { if (topLocked()) toTop() }, 120)
      }
      if (armed && !fired && pull >= PULL_THRESHOLD && atBottom() && Math.abs(docHeight() - startDocH) <= 4) {
        advance()
      }
      disarm()
    }

    // iOS can swallow touchmove during rubber-band overscroll, so an ARMED pull with the finger still down
    // may also complete through the bounce. Passive scrolls (momentum, layout shrink, keyboard) never count.
    const onScroll = () => {
      if (topLocked() && window.scrollY > 0) {
        toTop()
        return
      }
      if (!armed || !fingerDown || fired) return
      if (blocked() || Math.abs(docHeight() - startDocH) > 4) {
        disarm()
        return
      }
      if (viewBottom() - docHeight() > RUBBER_BAND) advance()
    }

    // Page height changes (data loading, filters, pager, bet slip) and viewport changes (keyboard, rotation)
    // cancel any pull in progress and pause triggers briefly.
    const onLayout = () => {
      const h = docHeight()
      if (Math.abs(h - lastDocH) > 2) {
        lastDocH = h
        guard(LAYOUT_GUARD_MS)
      }
    }
    const onViewport = () => guard(LAYOUT_GUARD_MS)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onLayout) : null
    if (document.body) ro?.observe(document.body)
    const root = document.getElementById('root')
    if (root) ro?.observe(root)
    if (root?.firstElementChild) ro?.observe(root.firstElementChild)
    const vv = window.visualViewport

    // Remember where each press started so a card tap only counts when the press began on the card.
    const onPress = (event: Event) => {
      lastPressRef.current = Date.now()
      const card = cardRef.current
      cardPressRef.current = card && event.target instanceof Node && card.contains(event.target) ? Date.now() : 0
    }

    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: false })
    window.addEventListener('touchend', onEnd, { passive: true })
    window.addEventListener('touchcancel', onEnd, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onViewport)
    window.addEventListener('focusin', onViewport)
    window.addEventListener('focusout', onViewport)
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('touchstart', onPress, { capture: true, passive: true })
    vv?.addEventListener('resize', onViewport)
    return () => {
      resetRef.current = () => {}
      ro?.disconnect()
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onViewport)
      window.removeEventListener('focusin', onViewport)
      window.removeEventListener('focusout', onViewport)
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('touchstart', onPress, true)
      vv?.removeEventListener('resize', onViewport)
    }
  }, [mobile])

  if (!mobile) return null

  const tap = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const now = Date.now()
    // Keyboard activation (Enter/Space) has detail 0 and no press; pointer taps must have started on the card.
    const keyboard = event.detail === 0 && now - lastPressRef.current > CARD_PRESS_MS
    const pressedHere = now - cardPressRef.current < CARD_PRESS_MS
    if (now < routeGuardRef.current || overlayOpen() || (!keyboard && !pressedHere)) {
      event.preventDefault()
      return
    }
    cardPressRef.current = 0
    goRef.current(next.id)
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
  }

  return (
    <div className="tab-loop-wrap">
      <button ref={cardRef} type="button" className="tab-loop" onClick={tap} aria-label={'Next tab: ' + next.label}>
        <span className="tab-loop-row">
          <span className="tab-loop-kicker">Next tab</span>
          <span className="tab-loop-name">{next.label} <span aria-hidden="true">→</span></span>
        </span>
        <span className="tab-loop-hint">Pull up at the bottom or tap to continue</span>
        <span className="tab-loop-track" aria-hidden="true">
          <span ref={fillRef} className="tab-loop-fill" />
        </span>
      </button>
    </div>
  )
}
