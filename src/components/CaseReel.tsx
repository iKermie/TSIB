import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { SkinArt } from './CaseUI'
import { rarityOf, type InventoryItem, type VisualRoll } from '../lib/cases'

// The case-opening reel, shared by Cases and Stack Fishing's Sunken Cases.
export const WIN_INDEX = 42
export const REEL_LENGTH = 50
export type Spin = { playerId: string; item: InventoryItem; reel: VisualRoll[]; done: boolean }

export function Reel({ spin, onDone }: { spin: Spin; onDone: () => void }) {
  const viewport = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const animation = useRef<Animation | null>(null)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useLayoutEffect(() => {
    const v = viewport.current, t = track.current
    if (!v || !t) return
    let finished = false
    const position = (index: number) => {
      const el = t.children[index] as HTMLElement | undefined
      if (!el) return 0
      return v.clientWidth / 2 - (el.offsetLeft + el.offsetWidth / 2)
    }
    const settle = () => {
      t.style.transform = 'translate3d(' + position(WIN_INDEX) + 'px,0,0)'
    }
    const finish = () => {
      if (finished) return
      finished = true
      settle()
      if (animation.current) {
        animation.current.onfinish = null
        animation.current.cancel()
        animation.current = null
      }
      doneRef.current()
    }
    if (spin.done) {
      settle()
    } else {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const start = position(2)
      const end = position(WIN_INDEX)
      t.style.transform = 'translate3d(' + start + 'px,0,0)'
      const a = t.animate(
        [{ transform: 'translate3d(' + start + 'px,0,0)' }, { transform: 'translate3d(' + end + 'px,0,0)' }],
        { duration: reduced ? 1200 : 5800, easing: 'cubic-bezier(.12,.72,.16,1)', fill: 'forwards' },
      )
      animation.current = a
      a.onfinish = finish
    }
    const resize = () => {
      if (finished || spin.done) settle()
      else finish()
    }
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      if (animation.current) {
        animation.current.onfinish = null
        animation.current.cancel()
        animation.current = null
      }
    }
    // A reel is created for one specific drop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin.item.id])

  return (
    <div className="cs-reel-wrap">
      <div className="cs-reel" ref={viewport} data-testid="case-reel" data-state={spin.done ? 'done' : 'spinning'} aria-label="Case opening reel">
        <div className="cs-reel-marker" aria-hidden="true" />
        <div className="cs-reel-track" ref={track}>
          {spin.reel.map((slot, i) => (
            <div key={i} className={'cs-reel-item' + (spin.done && i === WIN_INDEX ? ' winner' : '')}
              data-index={i} data-skin={slot.skin.id} data-variant={slot.variant.id}
              style={{ '--rarity': rarityOf(slot.skin).color } as CSSProperties}>
              <SkinArt skin={slot.skin} variant={slot.variant} compact eager />
              <strong>{slot.skin.name}</strong>
              <span>{slot.skin.variants.length > 1 ? slot.variant.name : slot.skin.weapon}</span>
            </div>
          ))}
        </div>
      </div>
      {!spin.done && (
        <div className="cs-reel-status">
          <span role="status">Opening…</span>
          <button type="button" className="cs-btn small" onClick={() => animation.current?.finish()}>Skip animation</button>
        </div>
      )}
    </div>
  )
}
