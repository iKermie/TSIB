import { useEffect, useState } from 'react'
import { RARITY_KEYS, skinById, type InventoryItem } from './cases'

export type InvSortKey = 'rarity' | 'value' | 'newest' | 'name'
export interface InvSortPref { key: InvSortKey; reverse: boolean }

export const INV_SORT_OPTIONS: Array<{ key: InvSortKey; label: string; normal: string; reversed: string }> = [
  { key: 'rarity', label: 'Rarity', normal: 'Highest first', reversed: 'Lowest first' },
  { key: 'value', label: 'Value', normal: 'Highest first', reversed: 'Lowest first' },
  { key: 'newest', label: 'Newest', normal: 'Newest first', reversed: 'Oldest first' },
  { key: 'name', label: 'Name', normal: 'A–Z', reversed: 'Z–A' },
]

const DEFAULT_PREF: InvSortPref = { key: 'newest', reverse: false }
const storageKey = (playerId: string) => 'tsib-cases-inv-sort:' + playerId

function isKey(v: unknown): v is InvSortKey {
  return v === 'rarity' || v === 'value' || v === 'newest' || v === 'name'
}

export function loadInvSort(playerId: string): InvSortPref {
  try {
    const raw = localStorage.getItem(storageKey(playerId))
    if (!raw) return DEFAULT_PREF
    const parsed = JSON.parse(raw) as Partial<InvSortPref>
    return { key: isKey(parsed.key) ? parsed.key : DEFAULT_PREF.key, reverse: parsed.reverse === true }
  } catch {
    return DEFAULT_PREF
  }
}

function saveInvSort(playerId: string, pref: InvSortPref) {
  try { localStorage.setItem(storageKey(playerId), JSON.stringify(pref)) } catch { /* storage unavailable */ }
}

/** Per-player sort choice, remembered in localStorage. */
export function useInvSort(playerId: string) {
  const [state, setState] = useState<{ playerId: string; pref: InvSortPref }>(() => ({ playerId, pref: loadInvSort(playerId) }))
  const pref = state.playerId === playerId ? state.pref : loadInvSort(playerId)
  useEffect(() => {
    if (state.playerId !== playerId) setState({ playerId, pref: loadInvSort(playerId) })
  }, [playerId, state.playerId])
  const update = (next: InvSortPref) => {
    setState({ playerId, pref: next })
    saveInvSort(playerId, next)
  }
  return [pref, update] as const
}

function acquiredAt(item: InventoryItem): number | null {
  if (typeof item.at !== 'string' || !item.at) return null
  const t = Date.parse(item.at)
  return Number.isFinite(t) ? t : null
}

/**
 * Returns a new sorted array. Ties keep the current inventory order, which is
 * newest-acquired first (new skins are added to the front). "Newest" uses each
 * item's acquired timestamp `at`; items without one fall back to inventory order.
 */
export function sortInventory(items: InventoryItem[], pref: InvSortPref): InventoryItem[] {
  const rows = items.map((item, index) => {
    const skin = skinById(item.skinId)
    return {
      item,
      index,
      rarity: skin ? (RARITY_KEYS as readonly string[]).indexOf(skin.rarity) : -1,
      value: skin ? (item.stackTrak ? skin.value * 2 : skin.value) : 0,
      name: skin ? skin.name : '',
      at: acquiredAt(item),
    }
  })
  const sign = pref.reverse ? -1 : 1
  rows.sort((a, b) => {
    let cmp = 0
    if (pref.key === 'rarity') cmp = b.rarity - a.rarity
    else if (pref.key === 'value') cmp = b.value - a.value || b.rarity - a.rarity
    else if (pref.key === 'name') cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
    else {
      if (a.at !== null && b.at !== null) cmp = b.at - a.at
      else if (a.at === null && b.at !== null) cmp = 1
      else if (a.at !== null && b.at === null) cmp = -1
    }
    if (cmp !== 0) return cmp * sign
    return a.index - b.index
  })
  return rows.map((r) => r.item)
}
