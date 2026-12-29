import { useEffect, useState } from 'react'
import catalog from '../data/casesCatalog.json'
import { BANK_ROSTER, fetchSession, getRememberChoice, SIGNED_OUT_EVENT, type BankAccount } from '../stackmarketBank'

export type Rarity = keyof typeof catalog.rarities
export type Skin = (typeof catalog.skins)[number]
export type SkinVariant = Skin['variants'][number]
export type CaseDef = (typeof catalog.cases)[number]
export interface InventoryItem { id: string; skinId: string; variantId?: string; caseId: string; at: string; pending?: boolean; stackTrak?: boolean }
export type ShowcaseEntry = { type: 'skin'; itemId: string } | { type: 'game'; gameId: string }
export interface Collection { inventory: InventoryItem[]; showcase: ShowcaseEntry[]; opened: number; loadout?: Record<string, string> }
export const CASES = catalog.cases
export const GAMES = catalog.games
export const MAX_SHOWCASE = catalog.maxShowcase
export const MAX_INVENTORY = catalog.maxInventory
export const RARITIES = catalog.rarities
export const RARITY_KEYS = Object.keys(catalog.rarities) as Rarity[]
export const EMPTY: Collection = { inventory: [], showcase: [], opened: 0, loadout: {} }

const LEGACY_IDS = (catalog.legacyIds ?? {}) as Record<string, string>
const SKIN_MAP = new Map<string, Skin>(catalog.skins.map((s) => [s.id, s]))
const CASE_SKINS_MAP = new Map<string, Skin[]>()
for (const box of catalog.cases) {
  const ids = Array.isArray(box.skins) ? box.skins : []
  const list = ids.map((id) => SKIN_MAP.get(id)).filter((s): s is Skin => Boolean(s))
  if (list.length) CASE_SKINS_MAP.set(box.id, list)
}
for (const s of catalog.skins) {
  if ([...CASE_SKINS_MAP.values()].some((list) => list.includes(s))) continue
  let list = CASE_SKINS_MAP.get(s.caseId)
  if (!list) {
    list = []
    CASE_SKINS_MAP.set(s.caseId, list)
  }
  list.push(s)
}

export function skinById(id: string): Skin | undefined {
  return SKIN_MAP.get(id) ?? SKIN_MAP.get(LEGACY_IDS[id] ?? '')
}
export function variantOf(skin: Skin, variantId?: string): SkinVariant {
  if (variantId) {
    const found = skin.variants.find((v) => v.id === variantId)
    if (found) return found
  }
  return skin.variants[0]
}
export function caseSkins(caseId: string): Skin[] {
  return CASE_SKINS_MAP.get(caseId) ?? []
}
export function caseOdds(box: CaseDef): Record<Rarity, number> {
  return box.odds as Record<Rarity, number>
}
export function rarityOf(skin: Skin) {
  return catalog.rarities[skin.rarity as Rarity]
}
export function playerIdFor(name: string): string | null {
  return BANK_ROSTER.find((p) => p.name === name)?.id ?? null
}
export function playerNameFor(id: string): string {
  return BANK_ROSTER.find((p) => p.id === id)?.name ?? id
}
export function entryKey(e: ShowcaseEntry) {
  return e.type === 'skin' ? 'skin:' + e.itemId : 'game:' + e.gameId
}
export function newRequestId() {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

interface Shared {
  loaded: boolean
  error: string
  accounts: Record<string, BankAccount>
  cases: Record<string, Collection>
  session: string | null
  skinMarket: MarketListing[]
  recentSkinSales: SkinSale[]
  skinTrades: SkinTrade[]
  bigPulls: BigPull[]
  caseBattles: CaseBattle[]
}
export interface BigPull { id: string; playerId: string; skinId: string; variantId?: string; rarity: string; stackTrak?: boolean; source: string; at: string }
export interface BattleRoll { id: string; skinId: string; variantId?: string; stackTrak?: boolean; caseId?: string }
export interface CaseBattle { id: string; caseId: string; price: number; creatorId: string; challengerId?: string; status: string; winnerId?: string; creatorRoll?: BattleRoll; challengerRoll?: BattleRoll; creatorValue?: number; challengerValue?: number; at: string; resolvedAt?: string }
export interface MarketListing { id: string; sellerId: string; itemId: string; skinId: string; variantId?: string; caseId?: string; price: number; at: string }
export interface SkinSale { id: string; listingId: string; sellerId: string; buyerId: string; itemId: string; skinId: string; variantId?: string; price: number; at: string }
export interface TradeSkin { itemId: string; skinId: string; variantId?: string }
export interface SkinTrade { id: string; fromId: string; toId: string; offeredItemIds: string[]; requestedItemIds: string[]; offeredCash: number; requestedCash: number; offeredSkins?: TradeSkin[]; requestedSkins?: TradeSkin[]; status: 'pending' | 'accepted' | 'declined' | 'canceled'; at: string; resolvedAt?: string }
let shared: Shared = { loaded: false, error: '', accounts: {}, cases: {}, session: null, skinMarket: [], recentSkinSales: [], skinTrades: [], bigPulls: [], caseBattles: [] }
const listeners = new Set<(s: Shared) => void>()
let loading: Promise<void> | null = null
let revision = 0

function emit(next: Partial<Shared>) {
  shared = { ...shared, ...next }
  listeners.forEach((l) => l(shared))
}

export async function bankPost(body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: Record<string, any> }> {
  try {
    const res = await fetch('/api/stackmarket-bank', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => null)
    if (!data || typeof data !== 'object') return { ok: false, status: res.status, data: { error: 'Cases are unavailable right now. Try again.' } }
    return { ok: res.ok && data.ok === true, status: res.status, data }
  } catch {
    return { ok: false, status: 0, data: { error: 'Connection lost. Refresh to check your inventory before trying again.' } }
  }
}

export function refreshCases(): Promise<void> {
  if (loading) return loading
  const started = revision
  loading = (async () => {
    try {
      const [res, session] = await Promise.all([
        fetch('/api/stackmarket-bank', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }),
        fetchSession(),
      ])
      const data = await res.json()
      if (!res.ok || !data?.ok || !data.accounts) throw new Error('unavailable')
      if (started === revision) {
        emit({ loaded: true, error: '', accounts: data.accounts, cases: data.cases ?? {}, session: session?.playerId ?? null, skinMarket: data.skinMarket ?? [], recentSkinSales: data.recentSkinSales ?? [], skinTrades: data.skinTrades ?? [], bigPulls: data.bigPulls ?? [], caseBattles: data.caseBattles ?? [] })
      }
    } catch {
      if (started === revision) emit({ loaded: true, error: 'Could not load Cases. Try refreshing.' })
    } finally {
      loading = null
    }
  })()
  return loading
}

export async function freshCases() {
  if (loading) await loading
  await refreshCases()
}

export function useCases() {
  const [state, setState] = useState(shared)
  useEffect(() => {
    listeners.add(setState)
    setState(shared)
    void refreshCases()
    const focus = () => { void refreshCases() }
    window.addEventListener('focus', focus)
    return () => {
      listeners.delete(setState)
      window.removeEventListener('focus', focus)
    }
  }, [])
  return state
}

// Uses the existing StackMarket claim and unlock actions unchanged.
export async function unlockPlayer(playerId: string, pin: string, claimCode = ''): Promise<string | null> {
  if (!/^\d{4}$/.test(pin)) return 'Enter your 4-digit PIN.'
  const account = shared.accounts[playerId]
  if (!account) return 'This profile does not have a StackMarket PIN account.'
  if (!account.claimed && !claimCode.trim()) return 'Enter the claim code Kermie gave you.'
  const remember = getRememberChoice()
  const r = await bankPost(account.claimed ? { action: 'unlock', playerId, pin, remember } : { action: 'claim', playerId, pin, claimCode, remember })
  if (!r.ok || r.data.authenticated !== true || r.data.playerId !== playerId) {
    if (r.status === 429) return typeof r.data?.error === 'string' ? r.data.error : 'Too many PIN attempts. Try again later.'
    if (r.status === 401) return 'Wrong PIN — try again.'
    return typeof r.data.error === 'string' ? r.data.error : 'Could not unlock this profile.'
  }
  revision++
  const state = r.data.state as { accounts?: Record<string, BankAccount>; cases?: Record<string, Collection> } | undefined
  emit({
    session: playerId,
    accounts: state?.accounts ?? shared.accounts,
    cases: state ? (state.cases ?? {}) : shared.cases,
    skinMarket: state && Array.isArray((state as { skinMarket?: MarketListing[] }).skinMarket) ? (state as { skinMarket: MarketListing[] }).skinMarket : shared.skinMarket,
  })
  return null
}

export function clearCasesSession() {
  revision++
  emit({ session: null })
}
if (typeof window !== 'undefined') window.addEventListener(SIGNED_OUT_EVENT, clearCasesSession)

export async function caseAction(playerId: string, body: Record<string, unknown>) {
  const r = await bankPost({ ...body, playerId })
  if (r.ok) {
    revision++
    const account = shared.accounts[playerId]
    const accounts = { ...shared.accounts }
    if (account && typeof r.data.balance === 'number') {
      accounts[playerId] = { ...account, cash: r.data.balance, balance: Math.round(r.data.balance) }
    }
    emit({ accounts, cases: r.data.cases ?? shared.cases, skinMarket: r.data.skinMarket ?? shared.skinMarket, recentSkinSales: r.data.recentSkinSales ?? shared.recentSkinSales, skinTrades: r.data.skinTrades ?? shared.skinTrades, bigPulls: r.data.bigPulls ?? shared.bigPulls, caseBattles: r.data.caseBattles ?? shared.caseBattles })
  } else if (r.status === 401) {
    const session = await fetchSession()
    emit({ session: session?.playerId ?? null })
  } else if (r.status === 0 || r.status === 409 || r.status >= 500) {
    void freshCases()
  }
  return r
}

export function errorText(r: { data: Record<string, any> }) {
  return typeof r.data.error === 'string' ? r.data.error : 'Something went wrong. Try again.'
}

export interface GameRank {
  status: 'loading' | 'ok' | 'error'
  place: number | null
  total: number
  detail: string
}
type BoardRow = Record<string, unknown>
const boardCache = new Map<string, { at: number; promise: Promise<Record<string, unknown>> }>()

function loadBoard(url: string): Promise<Record<string, unknown>> {
  const cached = boardCache.get(url)
  if (cached && Date.now() - cached.at < 15000) return cached.promise
  const promise = fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
    .then(async (res) => {
      const data = await res.json()
      if (!res.ok || !data?.ok) throw new Error('unavailable')
      return data as Record<string, unknown>
    })
  boardCache.set(url, { at: Date.now(), promise })
  promise.catch(() => boardCache.delete(url))
  return promise
}

function n(v: unknown) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

export async function getGameRank(gameId: string, name: string): Promise<GameRank> {
  const game = GAMES.find((g) => g.id === gameId) as (typeof GAMES[number] & { bank?: string }) | undefined
  if (!game) return { status: 'error', place: null, total: 0, detail: '' }
  try {
    const data = await loadBoard(game.url)
    const blackjackBoard = data.blackjackLeaderboard as Record<string, unknown> | undefined
    const rows = gameId === 'blackjack' ? blackjackBoard?.leaderboard : data[game.bank ?? 'entries']
    if (!Array.isArray(rows)) throw new Error('unavailable')
    const id = playerIdFor(name)
    const index = (rows as BoardRow[]).findIndex((row) =>
      game.bank ? row.playerId === id && id !== null : String(row.player ?? '').toLowerCase() === name.toLowerCase(),
    )
    if (index < 0) return { status: 'ok', place: null, total: rows.length, detail: 'No score posted yet' }
    const row = rows[index] as BoardRow
    let detail = n(row.score).toLocaleString() + ' points'
    if (gameId === 'fishing') detail = n(row.weight) + ' lb · ' + String(row.fish ?? 'Catch')
    else if (gameId === 'omen') detail = 'Level ' + n(row.level) + ' · ' + n(row.found) + ' found'
    else if (gameId === 'neon' || gameId === 'roulette') detail = 'Biggest win ' + n(row.biggestWin).toLocaleString() + ' SC'
    else if (gameId === 'pool') detail += ' · ' + n(row.wins) + ' wins'
    else if (gameId === 'blackjack') detail = (n(row.net) > 0 ? '+' : '') + n(row.net).toLocaleString() + ' SC net · ' + n(row.rounds).toLocaleString() + ' rounds'
    else if (gameId === 'connect4') detail = n(row.wins) + 'W · ' + n(row.losses) + 'L · ' + n(row.draws) + 'D vs Bot'
    return { status: 'ok', place: index + 1, total: rows.length, detail }
  } catch {
    return { status: 'error', place: null, total: 0, detail: 'Leaderboard unavailable' }
  }
}

export function useGameRanks(name: string, ids: string[]) {
  const key = [...new Set(ids)].sort().join(',')
  const [ranks, setRanks] = useState<Record<string, GameRank>>({})
  const [owner, setOwner] = useState(name)
  useEffect(() => {
    let alive = true
    const list = key ? key.split(',') : []
    void Promise.all(list.map(async (id) => [id, await getGameRank(id, name)] as const)).then((pairs) => {
      if (alive) {
        setOwner(name)
        setRanks(Object.fromEntries(pairs))
      }
    })
    return () => { alive = false }
  }, [key, name])
  return owner === name ? ranks : {}
}

export interface VisualRoll { skin: Skin; variant: SkinVariant }

export function rollVisual(caseId: string): VisualRoll {
  const box = CASES.find((c) => c.id === caseId) ?? CASES[0]
  const list = caseSkins(box.id)
  const odds = caseOdds(box)
  const entries = (Object.entries(odds) as [string, number][])
    .map(([k, w]) => [k, Math.round(w * 100)] as [string, number])
    .filter(([, w]) => w > 0)
  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0)
  const bytes = new Uint32Array(3)
  crypto.getRandomValues(bytes)
  let roll = bytes[0] % totalWeight
  let rarity: string = entries[0][0]
  for (const [key, weight] of entries) {
    if (roll < weight) { rarity = key; break }
    roll -= weight
  }
  const isGoldKnife = (s: Skin) => s.weaponType === 'Melee' && s.rarity === 'exclusive'
  const bucket = (box as CaseDef & { pools?: Record<string, string[]> }).pools?.[rarity]
  const pool = bucket && bucket.length
    ? bucket.map((id) => skinById(id)).filter((s): s is Skin => Boolean(s))
    : rarity === 'knife'
      ? list.filter(isGoldKnife)
      : rarity === 'mythic'
        ? list.filter((s) => s.id === 'joe-milton')
        : list.filter((s) => s.rarity === rarity && !isGoldKnife(s))
  const pickPool = pool.length ? pool : list.filter((s) => s.id !== 'joe-milton')
  const skin = pickPool[bytes[1] % pickPool.length]
  const variant = skin.variants[bytes[2] % skin.variants.length]
  return { skin, variant }
}
