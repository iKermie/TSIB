import { INV_SORT_OPTIONS, type InvSortPref } from '../lib/inventorySort'

export function InventorySortBar({ pref, onChange, idPrefix }: { pref: InvSortPref; onChange: (next: InvSortPref) => void; idPrefix: string }) {
  const option = INV_SORT_OPTIONS.find((o) => o.key === pref.key) ?? INV_SORT_OPTIONS[2]
  const dirLabel = pref.reverse ? option.reversed : option.normal
  return (
    <div className="cs-inv-sort" data-testid={idPrefix + '-sort'}>
      <label className="cs-inv-sort-label" htmlFor={idPrefix + '-sort-select'}>Sort</label>
      <select
        id={idPrefix + '-sort-select'}
        className="cs-inv-sort-select"
        value={pref.key}
        onChange={(e) => onChange({ ...pref, key: e.target.value as InvSortPref['key'] })}
        data-testid={idPrefix + '-sort-select'}
      >
        {INV_SORT_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
      <button
        type="button"
        className={'cs-btn small cs-inv-sort-dir' + (pref.reverse ? ' reversed' : '')}
        aria-pressed={pref.reverse}
        aria-label={'Sort direction: ' + dirLabel + '. Tap to reverse.'}
        title="Reverse sort direction"
        onClick={() => onChange({ ...pref, reverse: !pref.reverse })}
        data-testid={idPrefix + '-sort-reverse'}
      >
        <span aria-hidden="true" className="cs-inv-sort-arrow">{pref.reverse ? '↑' : '↓'}</span>
        <span>{dirLabel}</span>
      </button>
    </div>
  )
}
