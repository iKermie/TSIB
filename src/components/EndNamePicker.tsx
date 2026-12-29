import './EndNamePicker.css'

export const STACKER_NAMES = ['Kirsten', 'Kermie', 'Mattio', 'Chin', 'Coach Sully', 'Ryan', 'Norm', 'Ian', 'Doof', 'Izzi']

export function EndNamePicker({ title, selected, onSelect, onPost, busy = false, posted = false, message = '', disabled = false, names = STACKER_NAMES, testId = 'end-name-picker' }: {
  title: string
  selected: string
  onSelect: (name: string) => void
  onPost: () => void
  busy?: boolean
  posted?: boolean
  message?: string
  disabled?: boolean
  names?: string[]
  testId?: string
}) {
  return (
    <div className="end-picker" data-testid={testId}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}>
      <h3>{title}</h3>
      <div className="end-picker-pills" role="group" aria-label="Choose your Stacker name">
        {names.map((name) => (
          <button type="button" key={name} className={selected === name ? 'active' : ''}
            aria-pressed={selected === name} disabled={busy || posted || disabled}
            onClick={() => onSelect(name)}>{name}</button>
        ))}
      </div>
      <button type="button" className="end-picker-post" disabled={busy || posted || disabled || !selected}
        onClick={onPost} data-testid={testId + '-post'}>
        {busy ? 'Posting…' : posted ? 'Posted ✓' : selected ? 'Post score as ' + selected : 'Pick your name to post'}
      </button>
      {message && <p className="end-picker-message" role="status">{message}</p>}
    </div>
  )
}
