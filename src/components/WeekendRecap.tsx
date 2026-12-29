import { webpVariant } from '../lib/assets'
import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { Shape } from './ui'

const BASE = '/recaps/weekend-1218-1220/'

export interface Slide { file: string; label: string }

const SLIDES: Slide[] = [
  { file: '01-cover.png', label: 'Weekend Recap cover · 8-4-1' },
  { file: '02-days.png', label: 'Day by day · Fri, Sat, Sun' },
  { file: '03-games_fri.png', label: 'Friday games · 7-1' },
  { file: '04-games_satsun.png', label: 'Saturday & Sunday games' },
  { file: '05-mattio.png', label: 'Mattio · 850 avg StackScore' },
  { file: '06-kermie.png', label: 'Kermie · 736 avg StackScore' },
  { file: '07-kirsten.png', label: 'Kirsten · 660 avg StackScore' },
  { file: '08-chin.png', label: 'Chin · 561 avg StackScore' },
  { file: '09-norm.png', label: 'Norm · 420 avg StackScore' },
  { file: '10-ryan.png', label: 'Ryan · 376 avg StackScore' },
  { file: '11-sully.png', label: 'Coach Sully · 322 avg StackScore' },
  { file: '12-rankings.png', label: 'Weekend Power Rankings' },
]

const SESSIONS = [
  {
    day: 'Fri Dec 18',
    record: '7-1',
    tone: 'win',
    meta: '8 games · 630 session avg',
    detail: 'Kermie dropped 974 on Summit and grabbed 3 Match MVPs on the weekend. Guest Doof took Match MVP on Sunset.',
  },
  {
    day: 'Sat Dec 19',
    record: '0-3',
    tone: 'loss',
    meta: '3 games · 339 session avg',
    detail: 'Sunset 1-13 L · Abyss 12-14 OT L · Abyss 10-13 L',
  },
  {
    day: 'Sun Dec 20 Night Session',
    record: '1-0-1',
    tone: 'draw',
    meta: '2 PILE games · 718 session avg',
    detail: 'Haven 16-16 OT Draw · Mon 12:04 AM Lotus 13-5 W with Mattio 905 Neon Match MVP & Kermie 897 Sage',
  },
]

const WEEKEND_AVG = [
  { name: 'Mattio', score: '850', note: '1-0-1 · 2g' },
  { name: 'Kermie', score: '736', note: '8-4-1 · all 13g' },
  { name: 'Kirsten', score: '660', note: '7-1 · 8g' },
  { name: 'Chin', score: '561', note: '2-0 · 2g' },
  { name: 'Norm', score: '420', note: '4-1-1 · 6g' },
  { name: 'Ryan', score: '376', note: '3-3 · 6g' },
  { name: 'Coach Sully', score: '322', note: '0-3 · 3g' },
]

export function RecapCarousel({ compact = false, slides = SLIDES, base = BASE, title = 'Weekend Recap' }: { compact?: boolean; slides?: Slide[]; base?: string; title?: string }) {
  const [index, setIndex] = useState(0)
  const [lightbox, setLightbox] = useState(false)
  const touchX = useRef<number | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const thumbsRef = useRef<HTMLDivElement>(null)
  const lightboxRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const total = slides.length

  const go = useCallback((next: number) => setIndex(((next % total) + total) % total), [total])
  const prev = useCallback(() => setIndex((i) => (i - 1 + total) % total), [total])
  const next = useCallback(() => setIndex((i) => (i + 1) % total), [total])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && lightbox) {
        setLightbox(false)
        return
      }
      if (event.key === 'Tab' && lightbox && lightboxRef.current) {
        const items = Array.from(lightboxRef.current.querySelectorAll<HTMLElement>('button, a[href]'))
        if (items.length) {
          const first = items[0]
          const last = items[items.length - 1]
          const active = document.activeElement
          if (!lightboxRef.current.contains(active)) {
            event.preventDefault()
            first.focus()
          } else if (event.shiftKey && active === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            first.focus()
          }
        }
        return
      }
      const target = event.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (typing) return
      const inCarousel = lightbox || (stageRef.current !== null && stageRef.current.contains(document.activeElement))
      if (!inCarousel) return
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        prev()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox, prev, next])

  useEffect(() => {
    if (!lightbox) return
    const previous = document.body.style.overflow
    const previousFocus = document.activeElement as HTMLElement | null
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus({ preventScroll: true })
    return () => {
      document.body.style.overflow = previous
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }, [lightbox])

  useEffect(() => {
    const strip = thumbsRef.current
    const active = strip?.querySelector<HTMLElement>('.wr-thumb.is-active')
    if (!strip || !active) return
    const left = active.offsetLeft - strip.clientWidth / 2 + active.clientWidth / 2
    strip.scrollTo({ left, behavior: 'smooth' })
  }, [index])

  const onTouchStart = (event: TouchEvent) => {
    touchX.current = event.touches[0]?.clientX ?? null
  }
  const onTouchEnd = (event: TouchEvent) => {
    if (touchX.current == null) return
    const end = event.changedTouches[0]?.clientX ?? touchX.current
    const delta = end - touchX.current
    touchX.current = null
    if (Math.abs(delta) < 40) return
    if (delta < 0) next()
    else prev()
  }

  const slide = slides[index]

  return (
    <>
        <div className={`wr-carousel ${compact ? 'is-compact' : ''}`.trim()} ref={stageRef} tabIndex={0} aria-roledescription="carousel" aria-label={`${title} slides`}>
          <div className="wr-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <button type="button" className="wr-arrow wr-arrow-prev" onClick={prev} aria-label="Previous slide">‹</button>
            <button type="button" className="wr-slide-btn" onClick={() => setLightbox(true)} aria-label={`Expand slide ${index + 1} of ${total}: ${slide.label}`}>
              <picture><source srcSet={webpVariant(base + slide.file)} type="image/webp" /><img src={base + slide.file} alt={`${title} slide ${index + 1}: ${slide.label}`} draggable={false} /></picture>
              <span className="wr-expand">⤢ Expand</span>
            </button>
            <button type="button" className="wr-arrow wr-arrow-next" onClick={next} aria-label="Next slide">›</button>
          </div>
          <div className="wr-controls">
            <button type="button" className="ghost" onClick={prev} aria-label="Previous slide">‹ Prev</button>
            <span className="wr-counter" aria-live="polite">{index + 1} / {total}</span>
            <button type="button" className="ghost" onClick={next} aria-label="Next slide">Next ›</button>
          </div>
          <div className="wr-caption muted">{slide.label}</div>
          {compact ? (
          <div className="wr-dots" role="tablist" aria-label="Slide dots">
            {slides.map((item, i) => (
              <button
                type="button"
                role="tab"
                key={item.file}
                className={`wr-dot ${i === index ? 'is-active' : ''}`}
                aria-selected={i === index}
                aria-label={`Go to slide ${i + 1}: ${item.label}`}
                onClick={() => go(i)}
              />
            ))}
          </div>
          ) : (
          <div className="wr-thumbs" ref={thumbsRef} role="tablist" aria-label="Slide thumbnails">
            {slides.map((item, i) => (
              <button
                type="button"
                role="tab"
                key={item.file}
                className={`wr-thumb ${i === index ? 'is-active' : ''}`}
                aria-selected={i === index}
                aria-label={`Go to slide ${i + 1}: ${item.label}`}
                onClick={() => go(i)}
              >
                <picture><source srcSet={webpVariant(base + item.file)} type="image/webp" /><img src={base + item.file} alt="" loading="lazy" draggable={false} /></picture>
                <span>{i + 1}</span>
              </button>
            ))}
          </div>
          )}
        </div>
      {lightbox && createPortal(
        <div ref={lightboxRef} className="wr-lightbox" role="dialog" aria-modal="true" aria-label={`${title} slide ${index + 1} of ${total}`} onClick={() => setLightbox(false)}>
          <button ref={closeRef} type="button" className="wr-lb-close" onClick={(e) => { e.stopPropagation(); setLightbox(false) }} aria-label="Close full-size view">✕</button>
          <button type="button" className="wr-arrow wr-lb-prev" onClick={(e) => { e.stopPropagation(); prev() }} aria-label="Previous slide">‹</button>
          <div className="wr-lb-body" onClick={(e) => { if (e.target !== e.currentTarget) e.stopPropagation() }} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <picture><source srcSet={webpVariant(base + slide.file)} type="image/webp" /><img src={base + slide.file} alt={`${title} slide ${index + 1}: ${slide.label}`} /></picture>
            <div className="wr-lb-foot">
              <span className="wr-counter">{index + 1} / {total}</span>
              <span className="muted">{slide.label}</span>
              <a href={base + slide.file} target="_blank" rel="noopener noreferrer">Open full size</a>
            </div>
          </div>
          <button type="button" className="wr-arrow wr-lb-next" onClick={(e) => { e.stopPropagation(); next() }} aria-label="Next slide">›</button>
        </div>,
        document.body,
      )}
    </>
  )
}

export function RecapBreakdown() {
  return (
    <section className="weekend-recap wr-breakdown panel" aria-labelledby="weekend-recap-title">
      <div className="wr-head">
        <div>
          <div className="kicker">Featured post · Dec 18–20, 2026</div>
          <h2 id="weekend-recap-title">Dec 18–20 Weekend Recap</h2>
        </div>
        <div className="wr-record-pill">
          <span>Weekend</span>
          <b>8-4-1</b>
        </div>
      </div>
        <div className="wr-summary">
          <p className="post-copy wr-lede">Weekend recap: <b>8-4-1</b> over 13 games. Friday went 7-1 with Kermie hitting 974 on Summit. Saturday was a rough 0-3, then Sunday night Mattio logged on for a 16-16 OT draw on Haven and a 905 Match MVP in a 13-5 Lotus win.</p>

          <div className="wr-stats">
            <div><span>Weekend record</span><b>8-4-1</b><small>13 games</small></div>
            <div><span>STACK</span><b>3-1</b><small>4 games</small></div>
            <div><span>PILE</span><b>3-2-1</b><small>6 games</small></div>
            <div><span>CLUMP</span><b>2-1</b><small>3 games</small></div>
          </div>

          <div className="wr-block">
            <div className="kicker">Session breakdown</div>
            {SESSIONS.map((session) => (
              <div className={`wr-session wr-${session.tone}`} key={session.day}>
                <div className="wr-session-top">
                  <b>{session.day}</b>
                  <span className="wr-session-rec">{session.record}</span>
                </div>
                <div className="wr-session-meta">{session.meta}</div>
                <p>{session.detail}</p>
              </div>
            ))}
          </div>

          <div className="wr-block">
            <div className="kicker">Weekend avg StackScore · sorted</div>
            <ol className="wr-avg">
              {WEEKEND_AVG.map((row) => (
                <li key={row.name}>
                  <Shape name={row.name} />
                  <span className="wr-avg-name">{row.name}</span>
                  <span className="wr-avg-note">{row.note}</span>
                  <b>{row.score}</b>
                </li>
              ))}
              <li className="wr-inactive">
                <Shape name="Ian" />
                <span className="wr-avg-name">Ian</span>
                <span className="wr-avg-note">no weekend games</span>
                <b>INACTIVE</b>
              </li>
            </ol>
          </div>

          <div className="wr-season">
            <div className="kicker">Act 6 season line</div>
            <p><b>225</b> games · <b>107-115-3</b> (48.2%) · STACK <b>38-29</b> · PILE <b>39-48-2</b> · CLUMP <b>30-38-1</b></p>
            <small className="muted">Through Mon Dec 21, 12:04 AM ET</small>
          </div>
        </div>
    </section>
  )
}
