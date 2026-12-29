import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { activeAnnouncements, type Announcement } from '../data/announcements'

function Lightbox({ item, onClose }: { item: Announcement; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    closeRef.current?.focus()
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  if (!item.image) return null
  return (
    createPortal(<div className="ann-lightbox" role="dialog" aria-modal="true" aria-label={item.image.alt} onClick={onClose}>
      <button ref={closeRef} type="button" className="ann-lightbox-close" aria-label="Close image" onClick={onClose}>✕</button>
      <picture onClick={(event) => event.stopPropagation()}>
        {item.image.full.endsWith('.webp') && <source srcSet={item.image.full} type="image/webp" />}
        <img src={item.image.fallback ?? item.image.full} alt={item.image.alt} width={item.image.width} height={item.image.height} />
      </picture>
    </div>, document.body)
  )
}

export function AnnouncementsPanel({ onGo }: { onGo: (view: string) => void }) {
  const items = activeAnnouncements()
  const [open, setOpen] = useState<Announcement | null>(null)
  if (items.length === 0) return null
  return (
    <section className="announcements panel" aria-labelledby="announcements-title">
      <div className="ann-head">
        <span className="ann-live" aria-hidden="true" />
        <h2 id="announcements-title">Announcements</h2>
      </div>
      <div className="ann-list">
        {items.map((item) => (
          <article className={`ann-card${item.image ? ' has-image' : ''}`} key={item.id} data-announcement={item.id}>
            {item.image && (
              <button type="button" className="ann-thumb" onClick={() => setOpen(item)} aria-label={`Expand image: ${item.image.alt}`}>
                <img
                  src={item.image.thumb}
                  alt={item.image.alt}
                  width={540}
                  onError={(event) => {
                    // If an optimized thumb is ever missing, fall back to the recap's own slide-1 cover.
                    const img = event.currentTarget
                    const fallback = item.image?.fallback
                    if (fallback && !img.src.endsWith(fallback)) img.src = fallback
                  }} height={Math.round((540 * item.image.height) / item.image.width)} decoding="async" />
                <span className="ann-zoom" aria-hidden="true">⤢ Tap to expand</span>
              </button>
            )}
            <div className="ann-body">
              <span className="ann-badge">{item.badge}</span>
              <h3 className="ann-headline">{item.headline}</h3>
              {item.quote && (
                <blockquote className="ann-quote">
                  <p>{item.quote.text}</p>
                  <cite>— {item.quote.by}</cite>
                </blockquote>
              )}
              {item.body && <p className="ann-text">{item.body}</p>}
              {item.cta && (
                <button type="button" className="solid ann-cta" onClick={() => onGo(item.cta!.go)}>
                  {item.cta.label}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {open && <Lightbox item={open} onClose={() => setOpen(null)} />}
    </section>
  )
}
