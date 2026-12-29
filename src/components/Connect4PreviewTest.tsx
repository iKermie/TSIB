import type { WheelState } from './Connect4Wheel'

// Preview builds only. Connect4Wheel's caller references this behind __C4_PREVIEW_TEST__.
export function Connect4PreviewTest({ onWheel }: { onWheel: (w: WheelState) => void }) {
  return (
    <button type="button" className="c4-btn" data-testid="c4-wheel-test" onClick={async () => {
      const res = await fetch('/api/stackmarket-bank', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'connect4_spin', test: true }) })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.wheel) onWheel(data.wheel)
    }}>Preview test: grant a spin</button>
  )
}
