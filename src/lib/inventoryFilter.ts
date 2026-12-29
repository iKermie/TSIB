import { useEffect, useState } from 'react'
import { RARITIES, RARITY_KEYS, skinById, variantOf, type InventoryItem } from './cases'

export type InvFacet = 'rarity' | 'weapon' | 'collection'
export const INV_FACETS: InvFacet[] = ['rarity', 'weapon', 'collection']
export const INV_FACET_LABELS: Record<InvFacet, string> = { rarity: 'Rarity', weapon: 'Weapon', collection: 'Collection' }
export interface InvFilter { q: string; rarity: string[]; weapon: string[]; collection: string[] }
export interface InvFilterOption { value: string; label: string; count: number; color?: string }
export type InvFilterOptions = Record<InvFacet, InvFilterOption[]>

export const EMPTY_INV_FILTER: InvFilter = { q: '', rarity: [], weapon: [], collection: [] }
const MAX_QUERY = 80
const storageKey = (playerId: string) => 'tsib-cases-inv-filter:' + playerId

function list(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 120))].slice(0, 200)
}

export function parseInvFilter(raw: string | null): InvFilter {
  if (!raw) return EMPTY_INV_FILTER
  try {
    const p = JSON.parse(raw) as Partial<InvFilter> | null
    if (!p || typeof p !== 'object') return EMPTY_INV_FILTER
    return {
      q: typeof p.q === 'string' ? p.q.slice(0, MAX_QUERY) : '',
      rarity: list(p.rarity), weapon: list(p.weapon), collection: list(p.collection),
    }
  } catch {
    return EMPTY_INV_FILTER
  }
}

export function loadInvFilter(playerId: string): InvFilter {
  try { return parseInvFilter(localStorage.getItem(storageKey(playerId))) } catch { return EMPTY_INV_FILTER }
}

export function saveInvFilter(playerId: string, filter: InvFilter) {
  try {
    if (isInvFilterActive(filter)) localStorage.setItem(storageKey(playerId), JSON.stringify(filter))
    else localStorage.removeItem(storageKey(playerId))
  } catch { /* storage unavailable */ }
}

/** Per-player filter choices, remembered in localStorage. */
export function useInvFilter(playerId: string) {
  const [state, setState] = useState<{ playerId: string; filter: InvFilter }>(() => ({ playerId, filter: loadInvFilter(playerId) }))
  const filter = state.playerId === playerId ? state.filter : loadInvFilter(playerId)
  useEffect(() => {
    if (state.playerId !== playerId) setState({ playerId, filter: loadInvFilter(playerId) })
  }, [playerId, state.playerId])
  const update = (next: InvFilter) => {
    setState({ playerId, filter: next })
    saveInvFilter(playerId, next)
  }
  return [filter, update] as const
}

/** Only values present in the given inventory items become options. */
export function invFilterOptions(items: InventoryItem[]): InvFilterOptions {
  const counts: Record<InvFacet, Map<string, number>> = { rarity: new Map(), weapon: new Map(), collection: new Map() }
  for (const item of items) {
    const skin = skinById(item.skinId)
    if (!skin) continue
    for (const f of INV_FACETS) {
      const v = skin[f]
      if (v) counts[f].set(v, (counts[f].get(v) ?? 0) + 1)
    }
  }
  const named = (f: 'weapon' | 'collection') => [...counts[f].entries()]
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }))
  return {
    rarity: [...RARITY_KEYS].reverse().filter((k) => counts.rarity.has(k))
      .map((k) => ({ value: k, label: RARITIES[k].label, count: counts.rarity.get(k) ?? 0, color: RARITIES[k].color })),
    weapon: named('weapon'),
    collection: named('collection'),
  }
}

/**
 * The part of a saved filter that applies to a given set of items. Selections with no
 * matching option here (sold, or outside this Trade-Up tier) are left out.
 */
export function effectiveInvFilter(filter: InvFilter, options: InvFilterOptions, facets: InvFacet[] = INV_FACETS): InvFilter {
  const keep = (f: InvFacet) => facets.includes(f) ? filter[f].filter((v) => options[f].some((o) => o.value === v)) : []
  return { q: filter.q, rarity: keep('rarity'), weapon: keep('weapon'), collection: keep('collection') }
}

export function isInvFilterActive(filter: InvFilter): boolean {
  return filter.q.trim() !== '' || INV_FACETS.some((f) => filter[f].length > 0)
}

export function invFilterCount(filter: InvFilter): number {
  return INV_FACETS.reduce((n, f) => n + filter[f].length, 0) + (filter.q.trim() ? 1 : 0)
}

export function toggleInvFacet(filter: InvFilter, facet: InvFacet, value: string): InvFilter {
  const cur = filter[facet]
  return { ...filter, [facet]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] }
}

/** Drops the selections that apply to this view and keeps any that belong elsewhere. */
export function clearInvFilter(filter: InvFilter, applied: InvFilter): InvFilter {
  const drop = (f: InvFacet) => filter[f].filter((v) => !applied[f].includes(v))
  return { q: '', rarity: drop('rarity'), weapon: drop('weapon'), collection: drop('collection') }
}

/** Any selected value within a facet matches; every active facet and the search must match. */
export function filterInventory(items: InventoryItem[], filter: InvFilter): InventoryItem[] {
  if (!isInvFilterActive(filter)) return items
  const words = filter.q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((item) => {
    const skin = skinById(item.skinId)
    if (!skin) return false
    for (const f of INV_FACETS) if (filter[f].length && !filter[f].includes(skin[f])) return false
    if (!words.length) return true
    const variant = skin.variants.length > 1 ? variantOf(skin, item.variantId).name : ''
    const hay = [skin.name, skin.weapon, skin.weaponType, skin.collection, variant, item.stackTrak ? 'stacktrak' : ''].join(' ').toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}
