import { useRef, useState } from 'react'
import { EndNamePicker, STACKER_NAMES } from './EndNamePicker'

export type PostOutcome = { ok: boolean; message: string; final?: boolean }

export function PendingScorePost({ title, initialName = '', onPost, testId }: {
  title: string
  initialName?: string
  onPost: (name: string) => Promise<PostOutcome>
  testId: string
}) {
  const [selected, setSelected] = useState(initialName)
  const [busy, setBusy] = useState(false)
  const [posted, setPosted] = useState(false)
  const [message, setMessage] = useState('')
  const lock = useRef(false)
  const names = initialName && !STACKER_NAMES.includes(initialName) ? [...STACKER_NAMES, initialName] : STACKER_NAMES
  const submit = async () => {
    if (lock.current || posted || !selected) return
    lock.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await onPost(selected)
      setMessage(result.message)
      if (result.ok || result.final) setPosted(true)
    } catch {
      setMessage('Could not post score. Try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return <EndNamePicker title={title} selected={selected} onSelect={setSelected} onPost={() => void submit()}
    busy={busy} posted={posted} message={message} names={names} testId={testId} />
}
