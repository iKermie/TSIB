import { useState, type CSSProperties, type ReactNode } from 'react'
import {
  INV_FACETS, INV_FACET_LABELS, invFilterCount, isInvFilterActive, toggleInvFacet,
  type InvFacet, type InvFilter, type InvFilterOptions,
} from '../lib/inventoryFilter'

export function InventoryFilterBar({
  filter, applied, options, onChange, onClear, sort, shown, total, idPrefix, facets = INV_FACETS,
}: {
  /** The saved filter. */
  filter: InvFilter
  /** The part of it that applies to this view. */
  applied: InvFilter
  options: InvFilterOptions
  onChange: (next: InvFilter) => void
  onClear: () => void
  sort?: ReactNode
  shown: number
  total: number
  idPrefix: string
  facets?: InvFacet[]
}) {
  const [open, setOpen] = useState<InvFacet | null>(null)
  const active = isInvFilterActive(applied)
  const chips = facets.flatMap((f) => applied[f].map((value) => ({ facet: f, option: options[f].find((o) => o.value === value)! })))
  const toggle = (f: InvFacet, v: string) => onChange(toggleInvFacet(filter, f, v))
  const shownFacets = facets.filter((f) => options[f].length > 0)
  const n = invFilterCount(applied)
  return (
    <div className="cs-if" data-testid={idPrefix + '-filters'}>
      <div className="cs-if-top">
        <div className="cs-if-search">
          <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m13 13 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <input type="search" value={applied.q} maxLength={80} autoComplete="off" spellCheck={false} enterKeyHint="search"
            placeholder="Search skins…" aria-label="Search inventory skins" data-testid={idPrefix + '-search'}
            onChange={(e) => onChange({ ...filter, q: e.target.value })} />
          {applied.q && <button type="button" className="cs-if-x" aria-label="Clear search" onClick={() => onChange({ ...filter, q: '' })}>×</button>}
        </div>
        {sort}
      </div>
      {shownFacets.length > 0 && (
        <div className="cs-if-facets" role="group" aria-label="Filter by" style={{ '--n': shownFacets.length } as CSSProperties}>
          {shownFacets.map((f) => {
            const count = applied[f].length
            return (
              <button key={f} type="button" className={'cs-if-facet' + (open === f ? ' open' : '') + (count ? ' on' : '')}
                aria-expanded={open === f} aria-controls={open === f ? idPrefix + '-facet-panel' : undefined} data-testid={idPrefix + '-facet-' + f}
                onClick={() => setOpen(open === f ? null : f)}>
                <span className="cs-if-facet-label">{INV_FACET_LABELS[f]}</span>
                {count > 0 && <b>{count}</b>}
                <i aria-hidden="true" />
              </button>
            )
          })}
        </div>
      )}
      {open && options[open].length > 0 && (
        <div className="cs-if-panel" id={idPrefix + '-facet-panel'} role="group" aria-label={INV_FACET_LABELS[open] + ' options'} data-testid={idPrefix + '-facet-panel'}>
          <div className="cs-if-options">
            {options[open].map((o) => {
              const on = applied[open].includes(o.value)
              return (
                <button key={o.value} type="button" className={'cs-if-chip' + (on ? ' on' : '')} aria-pressed={on}
                  data-value={o.value} style={o.color ? { '--chip': o.color } as CSSProperties : undefined} onClick={() => toggle(open, o.value)}>
                  {o.color && <i aria-hidden="true" />}
                  <span>{o.label}</span>
                  <small>{o.count}</small>
                </button>
              )
            })}
          </div>
          <button type="button" className="cs-btn small cs-if-done" onClick={() => setOpen(null)}>Done</button>
        </div>
      )}
      <div className="cs-if-foot">
        <span className="cs-if-count" aria-live="polite" data-testid={idPrefix + '-filter-count'}>Showing <b>{shown}</b> of {total}</span>
        {chips.map(({ facet, option }) => (
          <button key={facet + ':' + option.value} type="button" className="cs-if-tag" aria-label={'Remove ' + INV_FACET_LABELS[facet] + ' filter ' + option.label}
            onClick={() => toggle(facet, option.value)}>
            <span>{option.label}</span><i aria-hidden="true">×</i>
          </button>
        ))}
        {active && <button type="button" className="cs-if-clear" data-testid={idPrefix + '-clear-filters'} onClick={onClear}>Clear filters{n > 1 ? ' (' + n + ')' : ''}</button>}
      </div>
    </div>
  )
}

export function InventoryFilterEmpty({ query, onClear, idPrefix }: { query: string; onClear: () => void; idPrefix: string }) {
  return (
    <div className="cs-if-empty" data-testid={idPrefix + '-filter-empty'}>
      <span className="cs-if-empty-mark" aria-hidden="true">◇</span>
      <strong>No skins match{query.trim() ? ' “' + query.trim() + '”' : ' these filters'}</strong>
      <span>Try fewer filters or a different search.</span>
      <button type="button" className="cs-btn small" onClick={onClear}>Clear filters</button>
    </div>
  )
}
