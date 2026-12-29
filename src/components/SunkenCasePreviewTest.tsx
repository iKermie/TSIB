import { useState } from 'react'

// Preview builds only. StackFishing references this behind __C4_PREVIEW_TEST__.
let armed = false
let notify: ((v: boolean) => void) | null = null

export function takeForcedCase(): Record<string, unknown> | undefined {
  if (!armed) return undefined
  armed = false
  notify?.(false)
  return { forceCase: true }
}
export const forcedCaseArmed = () => armed

export function SunkenCasePreviewTest() {
  const [on, setOn] = useState(armed)
  notify = setOn
  return (
    <div style={{ margin: '0 0 10px' }}>
      <button type="button" className={on ? 'solid' : 'ghost'} data-testid="sunken-force" aria-pressed={on}
        onClick={() => { armed = !armed; setOn(armed) }}>
        {on ? 'Preview test: next cast is a case (tap to cancel)' : 'Preview test: force a case on next cast'}
      </button>
    </div>
  )
}
