import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BANK_ROSTER, fetchSession, getRememberChoice, SIGNED_OUT_EVENT } from '../stackmarketBank'
import { FishingProShop, GearBadge, hasGear, loadGear, startGearedCast, type Boosted, type Gear } from './FishingProShop'
import { RankBadge, RankUpPopup, RodRankPanel, isRodRank, rosterIdForName, type RodRank, type RodRankMap } from './RodRank'
import { RememberBrowser, SessionActions } from './RememberBrowser'
import { SunkenCaseCard, drawSunkenCase, sunkenOf } from './SunkenCase'
import { SunkenCasePreviewTest, forcedCaseArmed, takeForcedCase } from './SunkenCasePreviewTest'
import type { CaseDef } from '../lib/cases'
import './StackFishingCatch.css'

// Stack Fishing — original arcade fishing mini-game for Doof's profile.
// Astra fishes from Doof's dock. Everything here (art, fish, sounds, code) is drawn/synthesized
// in this file; nothing is loaded from any third-party game.

const FISH_THE_WEB_URL = 'https://fishtheweb.com/NERP?ref=7MYBCB'
const BEST_KEY = 'stack-fishing-best-v1'
const LOG_KEY = 'stack-fishing-log-v1'
const DEX_KEY = 'stack-fishing-dex-v1'
const MUTE_KEY = 'stack-fishing-muted-v1'
const CASTS_KEY = 'stack-fishing-casts-v1'
const NAME_KEY = 'stack-fishing-name-v1'
const NAME_PILLS = BANK_ROSTER.map((r) => r.name)

// Same rules as api_src/fishing-leaderboard.js cleanName.
function cleanName(value: string) {
  const trimmed = value.normalize('NFKC').replace(/\s+/g, ' ').trim()
  if (!trimmed || trimmed.length > 20) return ''
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(trimmed)) return ''
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return ''
  return NAME_PILLS.find((n) => n.toLowerCase() === trimmed.toLowerCase()) ?? trimmed
}
const PREFETCH_MAX_AGE_MS = 10 * 60 * 1000

type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic'

interface Species {
  id: string
  name: string
  rarity: Rarity
  tier: number
  wMin: number
  wMax: number
  base: number
  body: string
  fin: string
  shape: 'small' | 'round' | 'long' | 'fat' | 'sword' | 'eel' | 'giant'
}

// Must match api_src/fishing-leaderboard.js exactly (ids, tiers, weight ranges, bases).
const SPECIES: Species[] = [
  { id: 'iron-sardine', name: 'Iron Sardine', rarity: 'Common', tier: 0, wMin: 0.4, wMax: 1.8, base: 10, body: '#9aa6b8', fin: '#6d7788', shape: 'small' },
  { id: 'bronze-perch', name: 'Bronze Perch', rarity: 'Common', tier: 0, wMin: 0.8, wMax: 2.6, base: 12, body: '#b07a45', fin: '#7d5230', shape: 'round' },
  { id: 'pile-minnow', name: 'Pile Minnow', rarity: 'Common', tier: 0, wMin: 0.2, wMax: 0.9, base: 8, body: '#c9b98a', fin: '#8f815c', shape: 'small' },
  { id: 'silver-bass', name: 'Silver Bass', rarity: 'Uncommon', tier: 1, wMin: 1.6, wMax: 5.2, base: 22, body: '#cfd6df', fin: '#8d97a5', shape: 'round' },
  { id: 'spike-catfish', name: 'Spike Catfish', rarity: 'Uncommon', tier: 1, wMin: 2.0, wMax: 7.5, base: 26, body: '#6f7f5a', fin: '#4a5639', shape: 'long' },
  { id: 'clump-bluegill', name: 'Clump Bluegill', rarity: 'Uncommon', tier: 1, wMin: 0.9, wMax: 3.1, base: 20, body: '#4f8fc9', fin: '#2f5f8f', shape: 'round' },
  { id: 'platinum-pike', name: 'Platinum Pike', rarity: 'Rare', tier: 2, wMin: 4.0, wMax: 12.0, base: 45, body: '#d8e6ee', fin: '#7fb7c9', shape: 'long' },
  { id: 'ascendant-trout', name: 'Ascendant Trout', rarity: 'Rare', tier: 2, wMin: 3.0, wMax: 9.5, base: 42, body: '#4fd1a5', fin: '#2a8f70', shape: 'long' },
  { id: 'immortal-tuna', name: 'Immortal Tuna', rarity: 'Epic', tier: 3, wMin: 18.0, wMax: 60.0, base: 90, body: '#b3425a', fin: '#6e2336', shape: 'fat' },
  { id: 'radiant-koi', name: 'Radiant Koi', rarity: 'Epic', tier: 3, wMin: 5.0, wMax: 16.0, base: 95, body: '#f6f1e6', fin: '#ff6a3c', shape: 'round' },
  { id: 'golden-doof-carp', name: 'Golden Doof Carp', rarity: 'Legendary', tier: 4, wMin: 12.0, wMax: 38.0, base: 180, body: '#ffd73c', fin: '#c79a12', shape: 'fat' },
  { id: 'kodak-swordfish', name: 'Kodak Swordfish', rarity: 'Legendary', tier: 4, wMin: 40.0, wMax: 120.0, base: 200, body: '#5b6fb8', fin: '#34427a', shape: 'sword' },
  { id: 'radiant-leviathan', name: 'Stack Leviathan', rarity: 'Mythic', tier: 5, wMin: 90.0, wMax: 260.0, base: 420, body: '#ff4655', fin: '#ffd73c', shape: 'giant' },
  { id: 'phoenix-eel', name: 'Phoenix Eel', rarity: 'Mythic', tier: 5, wMin: 25.0, wMax: 70.0, base: 400, body: '#ff8a3c', fin: '#ffe08a', shape: 'eel' },
]
const TIER_WEIGHTS = [46, 27, 16, 7.5, 2.8, 0.7]
const RARITY_COLOR: Record<Rarity, string> = {
  Common: '#a9b0bb',
  Uncommon: '#3dcc7a',
  Rare: '#4f9dff',
  Epic: '#b56cff',
  Legendary: '#ffd73c',
  Mythic: '#ff4655',
}

function createRng(seed: number) {
  let a = seed >>> 0
  return function nextRand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomSeed() {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0] >>> 0
}

function rollCatch(seed: number) {
  const rand = createRng(seed)
  const total = TIER_WEIGHTS.reduce((a, b) => a + b, 0)
  let pick = rand() * total
  let tier = 0
  for (let i = 0; i < TIER_WEIGHTS.length; i++) {
    pick -= TIER_WEIGHTS[i]
    if (pick < 0) { tier = i; break }
    tier = i
  }
  const pool = SPECIES.filter((s) => s.tier === tier)
  const species = pool[Math.floor(rand() * pool.length) % pool.length]
  const weight = Math.round((species.wMin + rand() * (species.wMax - species.wMin)) * 10) / 10
  return { species, weight }
}

function pointsFor(species: Species, weight: number, clean: boolean) {
  const base = species.base + Math.round(weight * 3)
  return clean ? base + Math.round(base * 0.25) : base
}

const CALHOUN_IMG = '/calhoun.webp'
const CALHOUN_SELL_VALUE = 6900
const CALHOUN_OWNER_ID = 'ian'
const CALHOUN_BUTTON_DELAY_MS = 3000

const FISH_SELL_RATE = 5
function fishSellValue(weight: number) {
  return Math.max(1, Math.round(weight * FISH_SELL_RATE))
}

type Phase = 'ready' | 'charging' | 'casting' | 'waiting' | 'bite' | 'reeling' | 'caught' | 'lost'

interface CatchRecord {
  fish: string
  rarity: Rarity
  weight: number
  points: number
  clean: boolean
  at: string
  soldPayout?: number
  posted?: boolean
  special?: 'calhoun' | 'sunken'
  sunkenNote?: string
}

interface BoardEntry {
  id: string
  player: string
  fish: string
  rarity: Rarity
  weight: number
  points: number
  clean: boolean
  updatedAt: string
}

interface Hud {
  phase: Phase
  muted: boolean
  casts: number
  best: CatchRecord | null
  log: CatchRecord[]
  dex: string[]
  last: CatchRecord | null
  lastLost: string
  newBest: boolean
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function writeJson(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* ignore */ }
}
function shortDate(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
function validBoardEntry(e: unknown): e is BoardEntry {
  if (!e || typeof e !== 'object') return false
  const x = e as BoardEntry
  return typeof x.id === 'string' && typeof x.player === 'string' && typeof x.fish === 'string'
    && typeof x.weight === 'number' && Number.isFinite(x.weight) && typeof x.rarity === 'string'
}

const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' }

async function loadBoard(): Promise<{ live: boolean; entries: BoardEntry[]; rodRanks: RodRankMap | null }> {
  try {
    const res = await fetch('/api/fishing-leaderboard', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; entries?: unknown; rodRanks?: RodRankMap }
      if (data && data.ok === true && Array.isArray(data.entries)) return { live: true, entries: data.entries.filter(validBoardEntry), rodRanks: data.rodRanks && typeof data.rodRanks === 'object' ? data.rodRanks : null }
    }
  } catch { /* offline */ }
  return { live: false, entries: [], rodRanks: null }
}

type CastStart = { castToken: string; seed: number; boosted?: Boosted | null }

async function timedPost(url: string, body: unknown, ms: number) {
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch(url, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: JSON_HEADERS, body: JSON.stringify(body), signal: ctrl.signal })
    const data = await res.json().catch(() => null)
    return { res, data }
  } finally {
    window.clearTimeout(timer)
  }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function startCast(player: string, extra?: Record<string, unknown>): Promise<CastStart | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const out = await timedPost('/api/fishing-leaderboard', { ...extra, action: 'start_cast', player }, 6000)
      const data = out.data as { ok?: boolean; castToken?: unknown; seed?: unknown } | null
      if (out.res.ok && data && data.ok === true && typeof data.castToken === 'string' && typeof data.seed === 'number') return { castToken: data.castToken, seed: data.seed }
      if (out.res.status !== 429 && out.res.status < 500) return null
    } catch { /* retry */ }
    if (attempt < 2) await wait(600 * (attempt + 1))
  }
  return null
}

const FINAL_POST_ERRORS = /expired|already sold|already submitted|Invalid cast|Calhoun/i

async function submitCatch(castToken: string, player: string, clean: boolean) {
  let error = 'Couldn’t reach the leaderboard. Check your connection and try again.'
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const out = await timedPost('/api/fishing-leaderboard', { action: 'submit_catch', castToken, player, caught: true, clean }, 25000)
      const data = out.data as { ok?: boolean; improved?: boolean; entries?: unknown; error?: unknown; final?: boolean } | null
      if (out.res.ok && data && data.ok === true && Array.isArray(data.entries)) {
        return { ok: true, improved: data.improved === true, entries: data.entries.filter(validBoardEntry), error: '', final: false }
      }
      error = data && typeof data.error === 'string' ? data.error : 'The leaderboard is unavailable right now (error ' + out.res.status + ').'
      const retryable = out.res.status >= 500 || out.res.status === 429 || out.res.ok || /too quickly/i.test(error)
      if (!retryable) return { ok: false, improved: false, entries: null, error, final: data?.final === true || FINAL_POST_ERRORS.test(error) }
    } catch {
      error = 'Couldn’t reach the leaderboard. Check your connection and try again.'
    }
    if (attempt < 2) await wait(attempt === 0 ? 1500 : 3000)
  }
  return { ok: false, improved: false, entries: null, error, final: false }
}

// Asks the server whether this landed catch is the one-time special catch.
async function checkLandedCatch(castToken: string, player: string): Promise<{ calhoun: boolean; rod: { counted?: boolean; rankedUp?: boolean; rank?: RodRank; playerId?: string } | null }> {
  try {
    const out = await timedPost('/api/fishing-leaderboard', { action: 'land_catch', castToken, player, caught: true }, 12000)
    if (!out.res.ok) return { calhoun: false, rod: null }
    const data = out.data as { ok?: boolean; celebration?: unknown; rod?: { counted?: boolean; rankedUp?: boolean; rank?: RodRank; playerId?: string } } | null
    return { calhoun: Boolean(data && data.ok === true && data.celebration === 'calhoun'), rod: data && data.ok === true && data.rod ? data.rod : null }
  } catch {
    return { calhoun: false, rod: null }
  }
}

async function fetchBankBalance(playerId: string): Promise<number | null> {
  try {
    const res = await fetch('/api/stackmarket-bank', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    const data = (await res.json().catch(() => null)) as { ok?: boolean; accounts?: Record<string, { cash?: number; balance?: number }> } | null
    const acct = data && data.ok === true && data.accounts ? data.accounts[playerId] : null
    if (!acct) return null
    const val = typeof acct.cash === 'number' ? acct.cash : acct.balance
    return typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : null
  } catch {
    return null
  }
}

async function sellCatch(castToken: string, playerId: string, pin?: string) {
  try {
    if (pin) {
      const auth = await fetch('/api/stackmarket-bank', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: JSON_HEADERS,
        body: JSON.stringify({ action: 'unlock', playerId, pin, remember: getRememberChoice(), compact: true }),
      })
      const signed = (await auth.json().catch(() => null)) as { authenticated?: boolean; error?: unknown } | null
      if (!auth.ok || signed?.authenticated !== true) {
        return {
          ok: false,
          payout: 0,
          balance: null,
          error: auth.status === 409 ? 'This bank is unclaimed. Claim it in StackMarket with a code from Kermie.'
            : signed && typeof signed.error === 'string' ? signed.error : 'Could not sign in right now',
          needPin: auth.status === 401,
        }
      }
    }
    const body: Record<string, unknown> = { action: 'sell_fish', playerId, castToken }
    const res = await fetch('/api/stackmarket-bank', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: JSON_HEADERS,
      body: JSON.stringify(body),
    })
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean; payout?: number; balance?: number; fish?: string; weight?: number; error?: unknown
    } | null
    if (res.ok && data && data.ok === true && typeof data.payout === 'number') {
      return {
        ok: true,
        payout: data.payout,
        balance: typeof data.balance === 'number' ? Math.round(data.balance) : null,
        error: '',
        needPin: false,
      }
    }
    return {
      ok: false,
      payout: 0,
      balance: null,
      error: data && typeof data.error === 'string' ? data.error : 'Could not sell fish right now',
      needPin: res.status === 401,
    }
  } catch {
    return { ok: false, payout: 0, balance: null, error: 'StackMarket bank unreachable', needPin: false }
  }
}

// ---------- drawing helpers ----------
function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

function drawFishShape(ctx: CanvasRenderingContext2D, s: Species, x: number, y: number, len: number, dir: number, t: number, alpha = 1) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(x, y)
  ctx.scale(dir, 1)
  const L = len
  const wig = Math.sin(t * 9) * L * 0.06
  if (s.shape === 'eel') {
    ctx.strokeStyle = s.body
    ctx.lineWidth = L * 0.16
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let i = 0; i <= 12; i++) {
      const fx = -L * 0.5 + (i / 12) * L
      const fy = Math.sin(t * 8 + i * 0.7) * L * 0.12
      if (i === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy)
    }
    ctx.stroke()
    ctx.fillStyle = s.fin
    ctx.fillRect(L * 0.36, -L * 0.04, L * 0.06, L * 0.05)
    ctx.restore()
    return
  }
  const hgt = s.shape === 'small' ? 0.3 : s.shape === 'long' ? 0.3 : s.shape === 'fat' ? 0.5 : s.shape === 'giant' ? 0.46 : 0.42
  const H = L * hgt
  // tail
  ctx.fillStyle = s.fin
  ctx.beginPath()
  ctx.moveTo(-L * 0.38, 0)
  ctx.lineTo(-L * 0.58, -H * 0.7 + wig)
  ctx.lineTo(-L * 0.5, wig)
  ctx.lineTo(-L * 0.58, H * 0.7 + wig)
  ctx.closePath()
  ctx.fill()
  // body
  ctx.fillStyle = s.body
  ctx.beginPath()
  ctx.ellipse(0, 0, L * 0.45, H * 0.5, 0, 0, Math.PI * 2)
  ctx.fill()
  // belly highlight
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.beginPath()
  ctx.ellipse(L * 0.02, H * 0.18, L * 0.32, H * 0.2, 0, 0, Math.PI * 2)
  ctx.fill()
  // dorsal fin
  ctx.fillStyle = s.fin
  ctx.beginPath()
  ctx.moveTo(-L * 0.15, -H * 0.42)
  ctx.lineTo(L * 0.02, -H * (s.shape === 'giant' ? 1.05 : 0.85))
  ctx.lineTo(L * 0.18, -H * 0.38)
  ctx.closePath()
  ctx.fill()
  if (s.shape === 'sword') {
    ctx.strokeStyle = s.body
    ctx.lineWidth = Math.max(2, L * 0.04)
    ctx.beginPath()
    ctx.moveTo(L * 0.42, 0)
    ctx.lineTo(L * 0.78, -L * 0.04)
    ctx.stroke()
  }
  if (s.shape === 'long' && s.id === 'spike-catfish') {
    ctx.strokeStyle = s.fin
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(L * 0.4, H * 0.05); ctx.lineTo(L * 0.62, H * 0.35)
    ctx.moveTo(L * 0.4, -H * 0.05); ctx.lineTo(L * 0.62, -H * 0.3)
    ctx.stroke()
  }
  if (s.id === 'radiant-koi') {
    ctx.fillStyle = s.fin
    ctx.beginPath(); ctx.ellipse(-L * 0.05, -H * 0.1, L * 0.1, H * 0.16, 0, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.ellipse(L * 0.2, H * 0.05, L * 0.07, H * 0.12, 0, 0, Math.PI * 2); ctx.fill()
  }
  // eye
  ctx.fillStyle = '#0b0b10'
  ctx.beginPath()
  ctx.arc(L * 0.3, -H * 0.1, Math.max(1.5, L * 0.035), 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

// Astra's portrait (/agents/Astra_displayIcon.png, transparent) used as her head on the dock.
let astraImg: HTMLImageElement | null = null
function getAstraImg() {
  if (!astraImg && typeof Image !== 'undefined') {
    astraImg = new Image()
    astraImg.decoding = 'async'
    astraImg.src = '/agents/Astra_displayIcon.png'
  }
  return astraImg
}

// Astra: fisher on the dock in a purple-and-gold outfit, with her portrait as the head.
// pose: 'idle' | 'charge' | 'cast' | 'reel' | 'cheer'. Returns the rod tip for the line.
function drawAstra(ctx: CanvasRenderingContext2D, x: number, feetY: number, u: number, pose: string, t: number, bend: number, skinRod?: { color: string; accent: string; glow: boolean } | null) {
  const skin = '#6e4636'
  const skinLo = '#52311f'
  const purple = '#6d3fc4'
  const purpleLo = '#4b2889'
  const purpleHi = '#8d5fe0'
  const gold = '#e8c15a'
  const goldLo = '#b08a2e'
  const bob = pose === 'idle' || pose === 'waiting' ? Math.sin(t * 2) * u * 0.4 : 0
  const top = feetY - 46 * u + bob
  const P = (gx: number, gy: number, gw: number, gh: number, c: string) => px(ctx, x + gx * u, top + gy * u, gw * u, gh * u, c)

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(x + 6 * u, feetY + u, 11 * u, 2.2 * u, 0, 0, Math.PI * 2)
  ctx.fill()

  // legs + boots
  P(1, 32, 4, 10, '#2a2140')
  P(7, 32, 4, 10, '#221b36')
  P(0, 42, 5, 4, '#3b2d22')
  P(7, 42, 6, 4, '#3b2d22')
  P(0, 45, 5, 1, goldLo)
  P(7, 45, 6, 1, goldLo)

  // torso: deep purple coat with gold trim and a gold sash
  P(0, 17, 12, 16, purple)
  P(0, 17, 2, 16, purpleLo)
  P(9, 17, 3, 16, purpleHi)
  P(0, 25, 12, 2, gold)
  P(2, 17, 8, 2, goldLo) // collar
  P(5, 19, 2, 6, gold) // centre trim
  P(2, 29, 8, 3, purpleLo)

  // arms
  const armUp = pose === 'charge' ? -3 : pose === 'cheer' ? -10 : pose === 'cast' ? -6 : 0
  const reelJiggle = pose === 'reel' ? Math.round(Math.sin(t * 14) * 0.8) : 0
  P(-2, 19 + armUp * 0.3, 3, 9, purpleLo)
  P(-2, 27 + armUp * 0.3, 3, 3, skin)
  P(10, 19 + armUp + reelJiggle, 5, 4, purpleHi)
  P(14, 18 + armUp + reelJiggle, 3, 4, skin)
  if (pose === 'cheer') {
    P(10, 8, 4, 11, purpleHi)
    P(10, 5, 4, 3, skin)
  }

  // neck
  P(4, 14, 4, 3, skinLo)

  // head: Astra's portrait, clipped to a circle with a gold ring
  const img = getAstraImg()
  const hr = 9.2 * u
  const hx = x + 6 * u
  const hy = top + 7.2 * u
  ctx.save()
  ctx.beginPath()
  ctx.arc(hx, hy, hr, 0, Math.PI * 2)
  ctx.fillStyle = '#241a3a'
  ctx.fill()
  ctx.clip()
  if (img && img.complete && img.naturalWidth > 0) {
    // crop the portrait onto the face (the icon is a head-and-shoulders bust)
    const iw = img.naturalWidth, ih = img.naturalHeight
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, iw * 0.08, ih * 0.0, iw * 0.84, ih * 0.84, hx - hr, hy - hr, hr * 2, hr * 2)
  } else {
    ctx.fillStyle = skin
    ctx.fillRect(hx - hr, hy - hr, hr * 2, hr * 2)
  }
  ctx.restore()
  ctx.beginPath()
  ctx.arc(hx, hy, hr, 0, Math.PI * 2)
  ctx.lineWidth = Math.max(1.5, u * 0.9)
  ctx.strokeStyle = gold
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(hx, hy, hr + ctx.lineWidth * 0.8, 0, Math.PI * 2)
  ctx.lineWidth = Math.max(1, u * 0.5)
  ctx.strokeStyle = '#0b0b10'
  ctx.stroke()

  // rod
  const handX = x + 16 * u
  const handY = top + (20 + armUp + reelJiggle) * u
  let tipX: number
  let tipY: number
  if (pose === 'charge') { tipX = x - 10 * u; tipY = top - 22 * u }
  else if (pose === 'cast') { tipX = x + 34 * u; tipY = top - 16 * u }
  else if (pose === 'cheer') { tipX = x + 30 * u; tipY = top - 30 * u }
  else { tipX = x + 36 * u; tipY = top - 24 * u + bend * 10 * u }
  ctx.strokeStyle = '#1a120e'
  ctx.lineWidth = Math.max(2, u * 2.2)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(handX - 5 * u, handY + 5 * u)
  ctx.lineTo(handX, handY)
  ctx.stroke()
  ctx.strokeStyle = skinRod ? skinRod.color : '#c8a46a'
  if (skinRod && skinRod.glow) {
    ctx.save()
    ctx.shadowColor = skinRod.accent
    ctx.shadowBlur = 10 * u * (0.8 + 0.2 * Math.sin(t * 3))
    ctx.strokeStyle = skinRod.accent
    ctx.lineWidth = Math.max(2.5, u * 2.2)
    ctx.beginPath()
    ctx.moveTo(handX, handY)
    ctx.quadraticCurveTo((handX + tipX) / 2 + bend * 4 * u, (handY + tipY) / 2 + bend * 12 * u, tipX, tipY)
    ctx.stroke()
    ctx.restore()
  }
  ctx.lineWidth = Math.max(1.5, u * 1.3)
  ctx.beginPath()
  ctx.moveTo(handX, handY)
  ctx.quadraticCurveTo((handX + tipX) / 2 + bend * 4 * u, (handY + tipY) / 2 + bend * 12 * u, tipX, tipY)
  ctx.stroke()
  // reel
  ctx.fillStyle = '#9aa0aa'
  ctx.beginPath()
  ctx.arc(handX - u, handY + 3 * u, u * 1.8, 0, Math.PI * 2)
  ctx.fill()
  return { tipX, tipY, handX, handY }
}

function HoldToCast({ onHold }: { onHold: (down: boolean) => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const block = (e: TouchEvent) => { if (e.cancelable) e.preventDefault() }
    el.addEventListener('touchstart', block, { passive: false })
    el.addEventListener('touchmove', block, { passive: false })
    return () => {
      el.removeEventListener('touchstart', block)
      el.removeEventListener('touchmove', block)
    }
  }, [])
  return (
    <button
      ref={ref}
      type="button"
      className="sc-btn sc-cast"
      data-testid="fishing-cast-again"
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); onHold(true) }}
      onPointerUp={(e) => { e.preventDefault(); onHold(false) }}
      onPointerCancel={() => onHold(false)}
      onContextMenu={(e) => e.preventDefault()}
    >Hold to cast</button>
  )
}

function FishThumb({ name }: { name: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const s = SPECIES.find((row) => row.name === name)
    const ctx = canvas?.getContext('2d')
    if (!canvas || !s || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawFishShape(ctx, s, canvas.width / 2, canvas.height / 2, s.shape === 'sword' || s.shape === 'eel' || s.shape === 'long' || s.shape === 'giant' ? 150 : 130, 1, 0)
  }, [name])
  return <canvas ref={ref} className="sc-thumb" width={220} height={120} aria-hidden="true" />
}

export function StackFishing() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const armedRef = useRef(false)
  const pressRef = useRef<(down: boolean) => void>(() => {})
  const castCacheRef = useRef<(CastStart & { fetchedAt: number; player: string }) | null>(null)
  const castFetchRef = useRef(false)
  // The official cast for the line currently in the water (token arrives before the fish is rolled).
  const activeCastRef = useRef<{ player: string; promise: Promise<CastStart | null> } | null>(null)
  const nameRef = useRef('')
  const [playerName, setPlayerName] = useState('')
  const [rodRanks, setRodRanks] = useState<RodRankMap | null>(null)
  const [rankUp, setRankUp] = useState<RodRank | null>(null)
  const rodSkinRef = useRef<{ color: string; accent: string; glow: boolean } | null>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [nameEditing, setNameEditing] = useState(false)
  const [nameError, setNameError] = useState('')
  const [autoNamed, setAutoNamed] = useState(false)
  const [board, setBoard] = useState<BoardEntry[]>([])
  const [boardLive, setBoardLive] = useState(false)
  const [boardBusy, setBoardBusy] = useState(false)
  const [postBusy, setPostBusy] = useState(false)
  const [postError, setPostError] = useState('')
  const [postFinal, setPostFinal] = useState(false)
  const [cardMode, setCardMode] = useState<'choose' | 'sell' | 'name'>('choose')
  const [cardName, setCardName] = useState('')
  const [newName, setNewName] = useState('')
  const actionLockRef = useRef(false)
  const castLockRef = useRef(false)
  const castUnlockAtRef = useRef(0)
  const cardRef = useRef<HTMLDivElement>(null)
  const [bankSession, setBankSession] = useState<{ playerId: string; name: string } | null>(null)
  const [bankBalance, setBankBalance] = useState<number | null>(null)
  const [gear, setGear] = useState<Gear | null>(null)
  const [gearError, setGearError] = useState('')
  const gearRef = useRef<{ playerId: string; gear: Gear | null; loading: Promise<void> | null }>({ playerId: '', gear: null, loading: null })
  const sessionId = bankSession?.playerId ?? ''
  const [sellBusyId, setSellBusyId] = useState<number | null>(null)
  const [sellPickerId, setSellPickerId] = useState<string>('')
  const [sellPin, setSellPin] = useState('')
  const [sellSwitch, setSellSwitch] = useState(false)
  const [sellError, setSellError] = useState('')
  const [pendingCatches, setPendingCatches] = useState<{
    id: number
    rec: CatchRecord
    cast: Promise<CastStart | null>
    initialName: string
    checking?: boolean
    sunken?: { box: CaseDef; castToken: string; player: string }
    resolution?: 'posted' | 'sold' | 'released' | 'opened'
    resolutionNote?: string
  }[]>([])
  const catchIdRef = useRef(0)
  const [calhounPopup, setCalhounPopup] = useState(false)
  const [calhounReady, setCalhounReady] = useState(false)
  const calhounBtnRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!calhounPopup) return
    setCalhounReady(false)
    const body = document.body
    const html = document.documentElement
    const prevBody = body.style.overflow
    const prevHtml = html.style.overflow
    body.style.overflow = 'hidden'
    html.style.overflow = 'hidden'
    const block = (e: Event) => {
      const t = e.target as Node | null
      const overlay = document.querySelector('[data-testid="calhoun-popup"]')
      if (overlay && t && overlay.contains(t) && (e.target as HTMLElement).closest?.('button')) return
      e.preventDefault()
      e.stopPropagation()
    }
    const blockKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter' || e.key === 'Tab') {
        const btn = calhounBtnRef.current
        if ((e.key === 'Enter' || e.key === ' ') && btn && document.activeElement === btn && !btn.disabled) return
        e.preventDefault()
        e.stopPropagation()
      }
    }
    const opts = { capture: true, passive: false } as AddEventListenerOptions
    window.addEventListener('wheel', block, opts)
    window.addEventListener('touchmove', block, opts)
    window.addEventListener('keydown', blockKey, { capture: true })
    const timer = window.setTimeout(() => { setCalhounReady(true); window.setTimeout(() => calhounBtnRef.current?.focus(), 30) }, CALHOUN_BUTTON_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      body.style.overflow = prevBody
      html.style.overflow = prevHtml
      window.removeEventListener('wheel', block, opts)
      window.removeEventListener('touchmove', block, opts)
      window.removeEventListener('keydown', blockKey, { capture: true })
    }
  }, [calhounPopup])
  const [hud, setHud] = useState<Hud>({ phase: 'ready', muted: false, casts: 0, best: null, log: [], dex: [], last: null, lastLost: '', newBest: false })
  const hudRef = useRef(hud)
  hudRef.current = hud


  const refreshBoard = async () => {
    setBoardBusy(true)
    const r = await loadBoard()
    setBoard(r.entries)
    if (r.rodRanks) setRodRanks(r.rodRanks)
    setBoardLive(r.live)
    setBoardBusy(false)
  }

  const prefetchCast = () => {
    const player = nameRef.current
    if (!player || castFetchRef.current) return
    if (hasGear(gearRef.current.gear)) return
    const c = castCacheRef.current
    if (c && c.player === player && Date.now() - c.fetchedAt < PREFETCH_MAX_AGE_MS) return
    castFetchRef.current = true
    void startCast(player).then((r) => {
      castFetchRef.current = false
      if (nameRef.current !== player) return
      if (r) castCacheRef.current = { ...r, player, fetchedAt: Date.now() }
    })
  }

  const chooseName = (raw: string, auto = false) => {
    const clean = cleanName(raw)
    if (!clean) { setNameError('Use 1–20 letters, numbers or spaces.'); return false }
    nameRef.current = clean
    setPlayerName(clean)
    setAutoNamed(auto)
    setNameEditing(false)
    setNameError('')
    setNameDraft('')
    try { localStorage.setItem(NAME_KEY, clean) } catch { /* ignore */ }
    castCacheRef.current = null
    prefetchCast()
    return true
  }

  useEffect(() => {
    setHud((cur) => {
      const next = {
        ...cur,
        muted: localStorage.getItem(MUTE_KEY) === '1',
        casts: Number(localStorage.getItem(CASTS_KEY) ?? '0') || 0,
        best: readJson<CatchRecord | null>(BEST_KEY, null),
        log: readJson<CatchRecord[]>(LOG_KEY, []).slice(0, 6),
        dex: readJson<string[]>(DEX_KEY, []).filter((id) => SPECIES.some((s) => s.id === id)),
      }
      hudRef.current = next
      return next
    })
    let saved = ''
    try { saved = cleanName(localStorage.getItem(NAME_KEY) ?? '') } catch { saved = '' }
    if (saved) {
      nameRef.current = saved
      setPlayerName(saved)
      prefetchCast()
    }
    let active = true
    // Already signed into StackMarket? Use that Stacker name + balance automatically.
    void fetchSession().then((sess) => {
      if (!active || !sess) return
      const rosterPlayer = BANK_ROSTER.find((row) => row.id === sess.playerId)
      if (rosterPlayer) {
        chooseName(rosterPlayer.name, true)
        setBankSession({ playerId: rosterPlayer.id, name: rosterPlayer.name })
        setSellPickerId(rosterPlayer.id)
        void fetchBankBalance(rosterPlayer.id).then((bal) => {
          if (active && bal !== null) setBankBalance(bal)
        })
      }
    })
    void refreshBoard()
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applyGear = (playerId: string, next: Gear, balance?: number) => {
    if (gearRef.current.playerId !== playerId) return
    gearRef.current.gear = next
    setGear(next)
    setGearError('')
    if (typeof balance === 'number') setBankBalance(Math.round(balance))
  }
  const refreshGear = (playerId: string) => {
    if (!playerId) return
    const loading: Promise<void> = loadGear(playerId).then((r) => {
      if (gearRef.current.playerId !== playerId) return
      if (gearRef.current.loading === loading) gearRef.current.loading = null
      if (r.status === 200 && r.data?.ok && r.data.gear) applyGear(playerId, r.data.gear, r.data.balance)
      else if (r.status === 401) { setBankSession(null); setBankBalance(null) }
      else setGearError('Couldn’t load your tackle box.')
    })
    gearRef.current.loading = loading
  }
  useEffect(() => {
    gearRef.current = { playerId: sessionId, gear: null, loading: null }
    setGear(null)
    setGearError('')
    if (sessionId) refreshGear(sessionId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])
  useEffect(() => {
    const out = () => { setBankSession(null); setBankBalance(null) }
    window.addEventListener(SIGNED_OUT_EVENT, out)
    return () => window.removeEventListener(SIGNED_OUT_EVENT, out)
  }, [])
  const onShopSession = (playerId: string | null) => {
    const who = playerId ? BANK_ROSTER.find((r) => r.id === playerId) : undefined
    if (!who) { setBankSession(null); setBankBalance(null); return }
    setBankSession({ playerId: who.id, name: who.name })
    setSellPickerId(who.id)
    setSellSwitch(false)
    if (castLockRef.current) return
    if (nameRef.current !== who.name) chooseName(who.name, true)
    else setAutoNamed(true)
  }

  const gearedCast = async (playerId: string, player: string, extra?: Record<string, unknown>): Promise<CastStart | null> => {
    const r = await startGearedCast(playerId, player, extra)
    const d = r.data
    if (r.status === 200 && d?.ok && typeof d.castToken === 'string' && typeof d.seed === 'number') {
      if (d.gear) applyGear(playerId, d.gear)
      return { castToken: d.castToken, seed: d.seed, boosted: d.boosted ?? null }
    }
    if (r.status === 401) {
      if (gearRef.current.playerId === playerId) { setBankSession(null); setBankBalance(null) }
      return startCast(player, extra)
    }
    if (r.status >= 400 && r.status < 500) return startCast(player, extra)
    return null
  }

  // Called by the game when a new cast begins: returns the seed to use for this cast.
  const beginCastRef = useRef<() => Promise<CastStart | null> | null>(() => null)
  beginCastRef.current = () => {
    const player = nameRef.current || 'Guest'
    const shop = gearRef.current
    if (__C4_PREVIEW_TEST__ && forcedCaseArmed()) {
      const extra = takeForcedCase()
      const promise = shop.playerId ? gearedCast(shop.playerId, player, extra) : startCast(player, extra)
      activeCastRef.current = { player, promise }
      return promise
    }
    if (shop.playerId) {
      // Every signed-in cast goes through the shop so the server stamps the rod rank into it.
      const owner = shop.playerId
      const promise = (async () => {
        if (shop.loading) await shop.loading
        return gearedCast(owner, player)
      })()
      activeCastRef.current = { player, promise }
      return promise
    }
    const c = castCacheRef.current
    let promise: Promise<CastStart | null>
    if (c && c.player === player && Date.now() - c.fetchedAt < PREFETCH_MAX_AGE_MS) {
      castCacheRef.current = null
      promise = Promise.resolve({ castToken: c.castToken, seed: c.seed })
    } else {
      promise = startCast(player)
    }
    activeCastRef.current = { player, promise }
    prefetchCast()
    return promise
  }

  const onCatchRef = useRef<(rec: CatchRecord, sunken?: { box: CaseDef; castToken: string }) => void>(() => {})
  onCatchRef.current = (rec, sunken) => {
    const cast = activeCastRef.current
    activeCastRef.current = null
    const id = ++catchIdRef.current
    castLockRef.current = true
    setSellError('')
    setPostError(cast ? '' : 'This catch wasn’t registered with the live server, so it can’t be sold or posted. Release it and cast again.')
    setPostFinal(!cast)
    setCardMode('choose')
    setCardName(nameRef.current)
    setNewName('')
    setSellSwitch(false)
    setSellPin('')
    const promise = cast ? cast.promise : Promise.resolve(null)
    const castPlayer = cast ? cast.player : ''
    setPendingCatches([{ id, rec, cast: promise, initialName: nameRef.current, checking: true, ...(sunken ? { sunken: { ...sunken, player: castPlayer } } : {}) }])
    const before = hudBeforeCatchRef.current
    void promise.then(async (started) => {
      if (!started) {
        setPostError('This catch wasn’t registered with the live server, so it can’t be sold or posted. Release it and cast again.')
        setPostFinal(true)
      }
      const landed = started ? await checkLandedCatch(started.castToken, castPlayer || nameRef.current || 'Guest') : { calhoun: false, rod: null }
      const special = landed.calhoun
      if (landed.rod && isRodRank(landed.rod.rank) && landed.rod.playerId) {
        const pid = landed.rod.playerId
        const rk = landed.rod.rank
        setRodRanks((prev) => ({ ...(prev ?? {}), [pid]: { ...rk, player: prev?.[pid]?.player ?? '' } }))
        if (landed.rod.rankedUp) setRankUp(rk)
      }
      if (!special) {
        setPendingCatches((prev) => prev.map((p) => (p.id === id ? { ...p, checking: false } : p)))
        return
      }
      const makeSpecial = (c: CatchRecord): CatchRecord => ({ ...c, fish: 'Calhoun', rarity: 'Mythic', weight: 0, points: 0, special: 'calhoun' })
      setHud((cur) => {
        const isThis = (c: CatchRecord | null) => Boolean(c && c.at === rec.at && c.fish === rec.fish)
        const log = cur.log.map((c) => (isThis(c) ? makeSpecial(c) : c))
        // The special catch has no weight, so it never counts toward the personal best.
        const best = before ? before.best : (isThis(cur.best) ? null : cur.best)
        const dex = before ? before.dex : cur.dex
        const last = isThis(cur.last) ? makeSpecial(cur.last as CatchRecord) : cur.last
        const next = { ...cur, log, best, dex, last, newBest: false }
        hudRef.current = next
        writeJson(LOG_KEY, log)
        writeJson(BEST_KEY, best)
        writeJson(DEX_KEY, dex)
        return next
      })
      setPendingCatches((prev) => prev.map((p) => (p.id === id ? { ...p, rec: makeSpecial(p.rec), sunken: undefined, checking: false } : p)))
      setCalhounPopup(true)
    })
  }

  const hudBeforeCatchRef = useRef<{ best: CatchRecord | null; dex: string[] } | null>(null)

  const recordCatch = (species: Species, weight: number, clean: boolean) => {
    hudBeforeCatchRef.current = { best: hudRef.current.best, dex: hudRef.current.dex }
    const points = pointsFor(species, weight, clean)
    const rec: CatchRecord = { fish: species.name, rarity: species.rarity, weight, points, clean, at: new Date().toISOString() }
    setHud((cur) => {
      const best = !cur.best || rec.weight > cur.best.weight ? rec : cur.best
      const log = [rec, ...cur.log].slice(0, 6)
      const dex = cur.dex.includes(species.id) ? cur.dex : [...cur.dex, species.id]
      const next = { ...cur, best, log, dex, last: rec, newBest: best === rec && cur.best !== null ? true : best === rec }
      hudRef.current = next
      writeJson(BEST_KEY, best)
      writeJson(LOG_KEY, log)
      writeJson(DEX_KEY, dex)
      return next
    })
    onCatchRef.current(rec)
  }
  const recordCatchRef = useRef(recordCatch)
  recordCatchRef.current = recordCatch

  // A Sunken Case goes in the log but never into the personal best or the species dex.
  const recordSunkenRef = useRef<(box: CaseDef, castToken: string) => void>(() => {})
  recordSunkenRef.current = (box, castToken) => {
    hudBeforeCatchRef.current = { best: hudRef.current.best, dex: hudRef.current.dex }
    const rec: CatchRecord = { fish: 'Sunken ' + box.name, rarity: 'Legendary', weight: 0, points: 0, clean: false, at: new Date().toISOString(), special: 'sunken' }
    setHud((cur) => {
      const log = [rec, ...cur.log].slice(0, 6)
      const next = { ...cur, log, last: rec, newBest: false }
      hudRef.current = next
      writeJson(LOG_KEY, log)
      return next
    })
    onCatchRef.current(rec, { box, castToken })
  }

  // ---------- game loop ----------
  useEffect(() => {
    const canvas = canvasRef.current
    const stage = stageRef.current
    if (!canvas || !stage) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let audio: AudioContext | null = null
    const tone = (type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) => {
      if (!audio) return
      const now = audio.currentTime + delay
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(f0, now)
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur)
      gain.gain.setValueAtTime(vol, now)
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur)
      osc.connect(gain); gain.connect(audio.destination)
      osc.start(now); osc.stop(now + dur + 0.02)
    }
    const noise = (dur: number, vol: number, freq: number) => {
      if (!audio) return
      const len = Math.floor(audio.sampleRate * dur)
      const buf = audio.createBuffer(1, len, audio.sampleRate)
      const d = buf.getChannelData(0)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
      const src = audio.createBufferSource()
      src.buffer = buf
      const filter = audio.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = freq
      const gain = audio.createGain()
      gain.gain.value = vol
      src.connect(filter); filter.connect(gain); gain.connect(audio.destination)
      src.start()
    }
    const sound = (kind: 'whoosh' | 'plop' | 'bite' | 'reel' | 'catch' | 'rare' | 'lost' | 'charge') => {
      if (hudRef.current.muted) return
      try {
        audio ??= new AudioContext()
        if (audio.state === 'suspended') void audio.resume()
      } catch { return }
      if (kind === 'whoosh') noise(0.28, 0.18, 1400)
      else if (kind === 'plop') { tone('sine', 420, 120, 0.18, 0.12); noise(0.12, 0.08, 600) }
      else if (kind === 'bite') { tone('triangle', 880, 880, 0.12, 0.12); tone('triangle', 1320, 1320, 0.18, 0.12, 0.1) }
      else if (kind === 'reel') tone('square', 520, 480, 0.035, 0.025)
      else if (kind === 'charge') tone('sine', 300, 320, 0.03, 0.015)
      else if (kind === 'catch') { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.22, 0.1, i * 0.09)) }
      else if (kind === 'rare') { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone('triangle', f, f, 0.26, 0.1, i * 0.08)) }
      else if (kind === 'lost') { tone('sawtooth', 300, 90, 0.4, 0.07) }
    }

    const setPhase = (phase: Phase) => {
      stage.dataset.phase = phase
      setHud((cur) => { const next = { ...cur, phase }; hudRef.current = next; return next })
    }

    const g = {
      phase: 'ready' as Phase,
      t: 0,
      power: 0,
      powerDir: 1,
      castDist: 0.6,
      phaseT: 0,
      waitFor: 2,
      biteWindow: 1.4,
      seed: 0,
      fish: SPECIES[0],
      weight: 0,
      bobberX: 0,
      bobberY: 0,
      castFromX: 0,
      castFromY: 0,
      holding: false,
      // reel minigame (0 = bottom, 1 = top)
      zone: 0.3,
      zoneV: 0,
      fishPos: 0.5,
      fishTarget: 0.5,
      fishTimer: 0,
      progress: 0.35,
      minProgress: 0.35,
      reelTick: 0,
      clean: false,
      particles: [] as { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number }[],
      shadows: [] as { x: number; y: number; dir: number; speed: number; len: number; s: Species }[],
      resultT: 0,
      flash: 0,
      castPromise: null as Promise<CastStart | null> | null,
      castResolved: true,
      official: false,
      boosted: null as Boosted | null,
      sunken: null as { box: CaseDef; castToken: string } | null,
    }
    stage.dataset.phase = 'ready'
    for (let i = 0; i < 5; i++) {
      g.shadows.push({ x: Math.random(), y: Math.random(), dir: Math.random() < 0.5 ? 1 : -1, speed: 0.02 + Math.random() * 0.04, len: 0.05 + Math.random() * 0.05, s: SPECIES[Math.floor(Math.random() * 6)] })
    }

    let W = 900
    let Hh = 560
    const resize = () => {
      const rect = stage.getBoundingClientRect()
      const cssW = Math.max(280, Math.floor(rect.width))
      const portrait = cssW < 620
      W = portrait ? 600 : 960
      Hh = portrait ? 780 : 560
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(Hh * dpr)
      canvas.style.width = cssW + 'px'
      canvas.style.height = Math.round((cssW * Hh) / W) + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = false
    }

    const layout = () => {
      const portrait = W < 700
      const waterY = portrait ? Hh * 0.36 : Hh * 0.4
      const dockTop = portrait ? Hh * 0.56 : Hh * 0.62
      const dockRight = portrait ? W * 0.5 : W * 0.36
      return { portrait, waterY, dockTop, dockRight }
    }

    const burst = (x: number, y: number, n: number, color: string, spread = 160) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2
        const sp = spread * (0.3 + Math.random() * 0.7)
        g.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5 + Math.random() * 0.4, max: 0.9, color, size: 2 + Math.random() * 3 })
      }
    }

    const startCharge = () => {
      if (g.phase !== 'ready' && g.phase !== 'caught' && g.phase !== 'lost') return
      // A landed catch has to be sold, posted or released before the next cast.
      if (g.phase === 'caught' && (castLockRef.current || Date.now() < castUnlockAtRef.current)) return
      g.castPromise = beginCastRef.current()
      g.castResolved = !g.castPromise
      g.official = false
      g.boosted = null
      g.sunken = null
      if (g.castPromise) {
        const pending = g.castPromise
        void pending.then((started) => {
          if (g.castPromise !== pending || g.castResolved) return
          g.castResolved = true
          if (started) {
            g.seed = started.seed; g.official = true; g.boosted = started.boosted ?? null
            const box = sunkenOf(started.castToken)
            g.sunken = box ? { box, castToken: started.castToken } : null
          }
        })
      }
      g.seed = randomSeed()
      g.power = 0.15
      g.powerDir = 1
      g.phase = 'charging'
      g.phaseT = 0
      setPhase('charging')
      setPendingCatches([])
    }

    const releaseCast = () => {
      if (g.phase !== 'charging') return
      g.castDist = 0.35 + g.power * 0.65
      g.phase = 'casting'
      g.phaseT = 0
      setPhase('casting')
      sound('whoosh')
      const casts = (Number(localStorage.getItem(CASTS_KEY) ?? '0') || 0) + 1
      try { localStorage.setItem(CASTS_KEY, String(casts)) } catch { /* ignore */ }
      setHud((cur) => { const next = { ...cur, casts }; hudRef.current = next; return next })
    }

    const lose = (reason: string) => {
      g.phase = 'lost'
      g.resultT = 0
      activeCastRef.current = null
      setPhase('lost')
      setHud((cur) => { const next = { ...cur, lastLost: reason }; hudRef.current = next; return next })
      sound('lost')
    }

    const hook = () => {
      if (g.phase !== 'bite') return
      g.phase = 'reeling'
      g.phaseT = 0
      g.zone = 0.25
      g.zoneV = 0
      g.fishPos = 0.55
      g.fishTarget = 0.5
      g.fishTimer = 0
      g.progress = 0.35
      g.minProgress = 0.35
      setPhase('reeling')
      burst(g.bobberX, g.bobberY, 14, '#bfe9ff')
    }

    let needRelease = false
    const press = (down: boolean) => {
      g.holding = down
      if (!down) needRelease = false
      else if (needRelease) return
      if (down) {
        if (g.phase === 'ready' || g.phase === 'caught' || g.phase === 'lost') startCharge()
        else if (g.phase === 'bite') hook()
      } else {
        if (g.phase === 'charging') releaseCast()
      }
    }
    pressRef.current = press

    const update = (dt: number) => {
      g.t += dt
      g.phaseT += dt
      const L = layout()
      for (const sh of g.shadows) {
        sh.x += sh.dir * sh.speed * dt
        if (sh.x > 1.15) sh.dir = -1
        if (sh.x < -0.15) sh.dir = 1
      }
      for (const p of g.particles) {
        p.life -= dt
        p.vy += 380 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }
      g.particles = g.particles.filter((p) => p.life > 0)
      if (g.flash > 0) g.flash -= dt

      if (g.phase === 'charging') {
        g.power += g.powerDir * dt * 1.1
        if (g.power >= 1) { g.power = 1; g.powerDir = -1 }
        if (g.power <= 0.05) { g.power = 0.05; g.powerDir = 1 }
      }
      const targetX = L.dockRight + (W - L.dockRight) * (0.25 + g.castDist * 0.6)
      const targetY = L.waterY + (L.dockTop - L.waterY) * 0.45 + (1 - g.castDist) * 20
      if (g.phase === 'casting') {
        const k = Math.min(1, g.phaseT / 0.7)
        g.bobberX = g.castFromX + (targetX - g.castFromX) * k
        g.bobberY = g.castFromY + (targetY - g.castFromY) * k - Math.sin(k * Math.PI) * 120
        if (k >= 1) {
          g.phase = 'waiting'
          g.phaseT = 0
          g.waitFor = 1.2 + Math.random() * 2.6
          setPhase('waiting')
          sound('plop')
          burst(g.bobberX, g.bobberY, 10, '#bfe9ff', 90)
        }
      }
      if (g.phase === 'waiting') {
        g.bobberX = targetX
        g.bobberY = targetY + Math.sin(g.t * 3) * 2.5
        if (g.phaseT >= g.waitFor && (g.castResolved || g.phaseT >= g.waitFor + 20)) {
          if (!g.castResolved) {
            // Token never arrived: play this cast locally and don't post a mismatched fish.
            g.castResolved = true
            g.castPromise = null
            activeCastRef.current = null
          }
          const served = g.boosted ? SPECIES.find((s) => s.id === g.boosted?.fishId) : undefined
          const roll = served && g.boosted ? { species: served, weight: g.boosted.weight } : rollCatch(g.seed)
          g.fish = g.sunken ? SPECIES[0] : roll.species
          g.weight = roll.weight
          g.phase = 'bite'
          g.phaseT = 0
          g.biteWindow = Math.max(0.85, 1.6 - g.fish.tier * 0.14)
          setPhase('bite')
          sound('bite')
          burst(g.bobberX, g.bobberY, 16, '#dff4ff', 120)
        }
      }
      if (g.phase === 'bite') {
        g.bobberX = targetX + Math.sin(g.t * 30) * 2
        g.bobberY = targetY + 10 + Math.sin(g.t * 22) * 3
        if (Math.random() < dt * 12) burst(g.bobberX, g.bobberY, 1, '#dff4ff', 70)
        if (g.phaseT > g.biteWindow) lose(g.sunken ? 'Too slow — the Sunken Case slipped off the hook.' : 'Too slow — the fish got away with the bait.')
      }
      if (g.phase === 'reeling') {
        const tier = g.fish.tier
        const zoneH = 0.34 - tier * 0.035
        // zone physics
        if (g.holding) g.zoneV += 2.6 * dt
        else g.zoneV -= 2.1 * dt
        g.zoneV *= Math.pow(0.2, dt)
        g.zone += g.zoneV * dt
        if (g.zone < 0) { g.zone = 0; g.zoneV = 0 }
        if (g.zone + zoneH > 1) { g.zone = 1 - zoneH; g.zoneV = 0 }
        // fish movement
        g.fishTimer -= dt
        if (g.fishTimer <= 0) {
          g.fishTimer = Math.max(0.35, 1.1 - tier * 0.13) * (0.6 + Math.random() * 0.8)
          g.fishTarget = Math.random()
        }
        const speed = 1.6 + tier * 0.45
        g.fishPos += (g.fishTarget - g.fishPos) * Math.min(1, speed * dt)
        g.fishPos += Math.sin(g.t * (3 + tier)) * 0.002 * (1 + tier)
        g.fishPos = Math.max(0.02, Math.min(0.98, g.fishPos))
        stage.dataset.fish = g.fishPos.toFixed(3)
        stage.dataset.zone = g.zone.toFixed(3)
        stage.dataset.zoneh = zoneH.toFixed(3)
        const inside = g.fishPos >= g.zone && g.fishPos <= g.zone + zoneH
        const line = g.boosted?.line ?? null
        const rodLoss = typeof g.boosted?.reelLoss === 'number' ? g.boosted.reelLoss : 1
        const tough = (line === 'braided' ? (tier >= 2 ? 0.5 : 1) : line === 'titanium' ? 0.5 : 1) * rodLoss
        g.progress += (inside ? 0.32 : -(0.2 + tier * 0.025) * tough) * dt
        g.progress = Math.max((line === 'titanium' || g.boosted?.noSnapRare) && tier >= 2 ? 0.02 : 0, Math.min(1, g.progress))
        g.minProgress = Math.min(g.minProgress, g.progress)
        g.reelTick -= dt
        if (g.holding && g.reelTick <= 0) { sound('reel'); g.reelTick = 0.11 }
        g.bobberX = targetX - 20 + Math.sin(g.t * 18) * 4
        g.bobberY = targetY + 6
        if (g.progress >= 1) {
          g.clean = g.minProgress >= 0.2
          g.phase = 'caught'
          g.resultT = 0
          needRelease = g.holding
          g.flash = 0.4
          setPhase('caught')
          if (g.sunken) {
            sound('rare')
            burst(g.bobberX, g.bobberY - 40, 40, g.sunken.box.color, 220)
            recordSunkenRef.current(g.sunken.box, g.sunken.castToken)
          } else {
            sound(tier >= 3 ? 'rare' : 'catch')
            burst(g.bobberX, g.bobberY - 40, 30, RARITY_COLOR[g.fish.rarity], 220)
            recordCatchRef.current(g.fish, g.weight, g.clean)
          }
        } else if (g.progress <= 0) {
          lose(g.sunken ? 'The line snapped — the Sunken Case sank back down.' : 'The line snapped — ' + g.fish.name + ' escaped.')
        }
      }
      if (g.phase === 'caught' || g.phase === 'lost') g.resultT += dt
    }

    const draw = () => {
      const L = layout()
      const { portrait, waterY, dockTop, dockRight } = L
      // sky
      const sky = ctx.createLinearGradient(0, 0, 0, waterY)
      sky.addColorStop(0, '#0b0b14')
      sky.addColorStop(0.6, '#1a1426')
      sky.addColorStop(1, '#3a2233')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, W, waterY)
      // stars
      ctx.fillStyle = 'rgba(244,238,230,0.7)'
      for (let i = 0; i < 40; i++) {
        const sx = (i * 97) % W
        const sy = (i * 53) % Math.max(1, waterY - 60)
        const tw = 0.5 + 0.5 * Math.sin(g.t * 2 + i)
        ctx.globalAlpha = 0.25 + tw * 0.5
        ctx.fillRect(sx, sy, 2, 2)
      }
      ctx.globalAlpha = 1
      // moon
      ctx.fillStyle = '#f4eee6'
      ctx.beginPath(); ctx.arc(W * 0.82, waterY * 0.32, portrait ? 26 : 30, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#1a1426'
      ctx.beginPath(); ctx.arc(W * 0.82 + 12, waterY * 0.32 - 6, portrait ? 22 : 26, 0, Math.PI * 2); ctx.fill()
      // distant skyline
      ctx.fillStyle = '#120f1a'
      for (let i = 0; i < 14; i++) {
        const bw = W / 12
        const bh = 20 + ((i * 37) % 50)
        ctx.fillRect(i * bw - 10, waterY - bh, bw - 6, bh)
      }
      ctx.fillStyle = 'rgba(255,215,60,0.55)'
      for (let i = 0; i < 30; i++) {
        const lx = (i * 61) % W
        const ly = waterY - 8 - ((i * 29) % 40)
        ctx.fillRect(lx, ly, 3, 4)
      }

      // water
      const water = ctx.createLinearGradient(0, waterY, 0, Hh)
      water.addColorStop(0, '#0f3b4a')
      water.addColorStop(0.5, '#0b2a3a')
      water.addColorStop(1, '#061722')
      ctx.fillStyle = water
      ctx.fillRect(0, waterY, W, Hh - waterY)
      // moon reflection
      for (let i = 0; i < 10; i++) {
        const ry = waterY + 8 + i * 12
        const rw = 40 - i * 2 + Math.sin(g.t * 2 + i) * 6
        ctx.fillStyle = 'rgba(244,238,230,' + (0.16 - i * 0.012) + ')'
        ctx.fillRect(W * 0.82 - rw / 2 + Math.sin(g.t + i) * 4, ry, rw, 3)
      }
      // ripples
      ctx.strokeStyle = 'rgba(120, 210, 220, 0.18)'
      ctx.lineWidth = 2
      for (let r = 0; r < 9; r++) {
        const ry = waterY + 14 + r * ((Hh - waterY) / 9)
        ctx.beginPath()
        for (let x = 0; x <= W; x += 12) {
          const yy = ry + Math.sin(x * 0.02 + g.t * 1.6 + r) * 3
          if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy)
        }
        ctx.stroke()
      }
      // fish shadows
      for (const sh of g.shadows) {
        const sx = L.dockRight * 0.4 + sh.x * (W - L.dockRight * 0.4)
        const sy = waterY + 30 + sh.y * (Hh - waterY - 60)
        drawFishShape(ctx, sh.s, sx, sy, sh.len * W * 1.3, sh.dir, g.t + sh.x * 10, 0.16)
      }

      // dock
      const dockGrad = ctx.createLinearGradient(0, dockTop, 0, Hh)
      dockGrad.addColorStop(0, '#5a3a26')
      dockGrad.addColorStop(1, '#2e1d13')
      ctx.fillStyle = dockGrad
      ctx.beginPath()
      ctx.moveTo(0, dockTop)
      ctx.lineTo(dockRight, dockTop)
      ctx.lineTo(dockRight - 18, Hh)
      ctx.lineTo(0, Hh)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'
      ctx.lineWidth = 2
      for (let y = dockTop + 18; y < Hh; y += 22) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(dockRight - ((y - dockTop) / (Hh - dockTop)) * 18, y); ctx.stroke()
      }
      // dock edge highlight
      ctx.strokeStyle = '#7a5236'
      ctx.lineWidth = 4
      ctx.beginPath(); ctx.moveTo(dockRight, dockTop); ctx.lineTo(dockRight - 18, Hh); ctx.stroke()
      // posts
      px(ctx, dockRight - 16, dockTop - 34, 14, 44, '#3e2819')
      px(ctx, dockRight - 16, dockTop - 36, 14, 5, '#5a3a26')
      // lantern on post
      const glow = ctx.createRadialGradient(dockRight - 9, dockTop - 50, 2, dockRight - 9, dockTop - 50, 70)
      glow.addColorStop(0, 'rgba(255, 200, 90, 0.55)')
      glow.addColorStop(1, 'rgba(255, 200, 90, 0)')
      ctx.fillStyle = glow
      ctx.fillRect(dockRight - 90, dockTop - 130, 170, 170)
      px(ctx, dockRight - 17, dockTop - 60, 16, 22, '#ffd27a')
      px(ctx, dockRight - 19, dockTop - 64, 20, 5, '#2a1a10')

      // Astra
      const u = portrait ? 5.2 : 4.6
      const kx = portrait ? W * 0.2 : W * 0.15
      const feetY = dockTop + (portrait ? 150 : 120)
      let pose = 'idle'
      if (g.phase === 'charging') pose = 'charge'
      else if (g.phase === 'casting') pose = 'cast'
      else if (g.phase === 'reeling' || g.phase === 'bite') pose = 'reel'
      else if (g.phase === 'caught') pose = 'cheer'
      const bend = g.phase === 'reeling' ? 0.4 + (1 - g.progress) * 0.6 : g.phase === 'bite' ? 0.8 : 0
      const rod = drawAstra(ctx, kx, feetY, u, pose, g.t, bend, rodSkinRef.current)
      g.castFromX = rod.tipX
      g.castFromY = rod.tipY

      // ASTRA nameplate on the dock
      ctx.font = '700 ' + Math.round(u * 4.2) + 'px "Oswald", "Barlow Condensed", sans-serif'
      const label = 'ASTRA'
      const tw = ctx.measureText(label).width
      const plateW = tw + u * 5
      const plateH = u * 6
      const plateX = kx + 6 * u - plateW / 2
      const plateY = feetY - 46 * u - plateH - u * 8
      ctx.fillStyle = 'rgba(9,9,11,0.88)'
      ctx.fillRect(plateX, plateY, plateW, plateH)
      ctx.strokeStyle = '#ffd73c'
      ctx.lineWidth = 2
      ctx.strokeRect(plateX, plateY, plateW, plateH)
      ctx.fillStyle = '#ffd73c'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, plateX + plateW / 2, plateY + plateH / 2 + 1)

      // line + bobber
      const showBobber = g.phase === 'casting' || g.phase === 'waiting' || g.phase === 'bite' || g.phase === 'reeling'
      if (g.phase === 'ready' || g.phase === 'charging' || g.phase === 'caught' || g.phase === 'lost') {
        // bobber hanging from rod tip
        const hx = rod.tipX
        const hy = rod.tipY + (pose === 'charge' ? 30 : 46)
        ctx.strokeStyle = 'rgba(244,238,230,0.75)'
        ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.moveTo(rod.tipX, rod.tipY); ctx.lineTo(hx, hy); ctx.stroke()
        drawBobber(hx, hy, false)
      }
      if (showBobber) {
        ctx.strokeStyle = 'rgba(244,238,230,0.75)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(rod.tipX, rod.tipY)
        const sag = g.phase === 'casting' ? 10 : 40 + bend * 20
        ctx.quadraticCurveTo((rod.tipX + g.bobberX) / 2, Math.max(rod.tipY, g.bobberY) + sag, g.bobberX, g.bobberY - 8)
        ctx.stroke()
        drawBobber(g.bobberX, g.bobberY, true)
      }
      if (g.phase === 'bite') {
        // "!" alert
        const ax = g.bobberX
        const ay = g.bobberY - 58 - Math.abs(Math.sin(g.t * 10)) * 8
        ctx.fillStyle = '#ff4655'
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 3
        ctx.beginPath(); ctx.arc(ax, ay, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
        ctx.fillStyle = '#fff'
        ctx.font = '700 32px "Oswald", sans-serif'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText('!', ax, ay + 2)
        // bite timer ring
        ctx.strokeStyle = '#ffd73c'
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.arc(ax, ay, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - g.phaseT / g.biteWindow))
        ctx.stroke()
      }
      if (g.phase === 'reeling') {
        if (g.sunken) drawSunkenCase(ctx, g.bobberX + 10, g.bobberY + 34 + Math.sin(g.t * 6) * 4, 48, g.sunken.box.color, g.t, 0.7)
        else drawFishShape(ctx, g.fish, g.bobberX + 10, g.bobberY + 34 + Math.sin(g.t * 6) * 4, 54 + g.fish.tier * 8, -1, g.t, 0.55)
      }
      if (g.phase === 'caught') {
        const k = Math.min(1, g.resultT / 0.6)
        const fx = g.bobberX + (kx + 40 * u - g.bobberX) * k
        const fy = g.bobberY - 20 - Math.sin(k * Math.PI) * 160 - k * 60
        if (g.sunken) drawSunkenCase(ctx, g.bobberX, g.bobberY - 30 - Math.sin(k * Math.PI) * 60, 72, g.sunken.box.color, g.t)
        else drawFishShape(ctx, g.fish, fx, fy, 70 + g.fish.tier * 12, -1, g.t, 1)
      }

      // particles
      for (const p of g.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.max)
        ctx.fillStyle = p.color
        ctx.fillRect(p.x, p.y, p.size, p.size)
      }
      ctx.globalAlpha = 1

      if (g.flash > 0) {
        ctx.fillStyle = 'rgba(255,255,255,' + g.flash * 0.5 + ')'
        ctx.fillRect(0, 0, W, Hh)
      }

      // cast power bar
      if (g.phase === 'charging') {
        const bw = portrait ? 34 : 30
        const bh = Hh * 0.34
        const bx = W - bw - 26
        const by = Hh * 0.3
        ctx.fillStyle = 'rgba(9,9,11,0.8)'
        ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 8)
        const grad = ctx.createLinearGradient(0, by + bh, 0, by)
        grad.addColorStop(0, '#3dcc7a')
        grad.addColorStop(0.6, '#ffd73c')
        grad.addColorStop(1, '#ff4655')
        ctx.fillStyle = grad
        ctx.fillRect(bx, by + bh * (1 - g.power), bw, bh * g.power)
        ctx.strokeStyle = '#f4eee6'
        ctx.lineWidth = 2
        ctx.strokeRect(bx, by, bw, bh)
        ctx.fillStyle = '#f4eee6'
        ctx.font = '700 18px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('POWER', bx + bw / 2, by - 12)
      }

      // reel minigame
      if (g.phase === 'reeling') {
        const tier = g.fish.tier
        const zoneH = 0.34 - tier * 0.035
        const trackH = Hh * (portrait ? 0.5 : 0.66)
        const trackW = portrait ? 54 : 50
        const tx = W - trackW - (portrait ? 70 : 80)
        const ty = (Hh - trackH) / 2
        ctx.fillStyle = 'rgba(6, 12, 20, 0.86)'
        ctx.fillRect(tx - 10, ty - 34, trackW + 20 + 34, trackH + 50)
        ctx.strokeStyle = 'rgba(255,215,60,0.6)'
        ctx.lineWidth = 2
        ctx.strokeRect(tx - 10, ty - 34, trackW + 20 + 34, trackH + 50)
        ctx.fillStyle = '#0d2230'
        ctx.fillRect(tx, ty, trackW, trackH)
        // catch zone
        const zy = ty + trackH * (1 - (g.zone + zoneH))
        const zh = trackH * zoneH
        const inside = g.fishPos >= g.zone && g.fishPos <= g.zone + zoneH
        ctx.fillStyle = inside ? 'rgba(61, 204, 122, 0.75)' : 'rgba(61, 204, 122, 0.38)'
        ctx.fillRect(tx + 2, zy, trackW - 4, zh)
        ctx.strokeStyle = '#9dffc6'
        ctx.lineWidth = 2
        ctx.strokeRect(tx + 2, zy, trackW - 4, zh)
        // fish
        const fy = ty + trackH * (1 - g.fishPos)
        if (g.sunken) drawSunkenCase(ctx, tx + trackW / 2, fy, trackW * 0.7, g.sunken.box.color, g.t)
        else drawFishShape(ctx, g.fish, tx + trackW / 2, fy, trackW * 0.8, 1, g.t, 1)
        // progress bar
        const pbX = tx + trackW + 14
        const pbW = 18
        ctx.fillStyle = '#0d2230'
        ctx.fillRect(pbX, ty, pbW, trackH)
        const pg = ctx.createLinearGradient(0, ty + trackH, 0, ty)
        pg.addColorStop(0, '#ff4655')
        pg.addColorStop(0.5, '#ffd73c')
        pg.addColorStop(1, '#3dcc7a')
        ctx.fillStyle = pg
        ctx.fillRect(pbX, ty + trackH * (1 - g.progress), pbW, trackH * g.progress)
        ctx.strokeStyle = '#f4eee6'
        ctx.lineWidth = 2
        ctx.strokeRect(pbX, ty, pbW, trackH)
        ctx.fillStyle = '#f4eee6'
        ctx.font = '700 18px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('REEL', tx + trackW / 2 + 16, ty - 14)
      }

      // hint text
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '700 ' + (portrait ? 26 : 24) + 'px "Barlow Condensed", sans-serif'
      let hint = ''
      if (g.phase === 'ready') hint = 'HOLD to charge · RELEASE to cast'
      else if (g.phase === 'charging') hint = 'Release to cast'
      else if (g.phase === 'waiting') hint = 'Waiting for a bite…'
      else if (g.phase === 'bite') hint = 'BITE! Tap / Space to hook!'
      else if (g.phase === 'reeling') hint = 'HOLD to lift the bar · keep it on the fish'
      if (hint) {
        const hw = ctx.measureText(hint).width + 28
        const hy = Hh - 30
        ctx.fillStyle = 'rgba(9,9,11,0.72)'
        ctx.fillRect(W / 2 - hw / 2 - (g.phase === 'reeling' ? 40 : 0), hy - 18, hw, 36)
        ctx.fillStyle = g.phase === 'bite' ? '#ffd73c' : '#f4eee6'
        ctx.fillText(hint, W / 2 - (g.phase === 'reeling' ? 40 : 0), hy + 1)
      }
    }

    function drawBobber(x: number, y: number, glowOn: boolean) {
      if (glowOn) {
        const rg = ctx!.createRadialGradient(x, y, 2, x, y, 26)
        rg.addColorStop(0, 'rgba(255, 90, 90, 0.55)')
        rg.addColorStop(1, 'rgba(255, 90, 90, 0)')
        ctx!.fillStyle = rg
        ctx!.fillRect(x - 26, y - 26, 52, 52)
      }
      ctx!.fillStyle = '#ff4655'
      ctx!.beginPath(); ctx!.arc(x, y - 3, 8, Math.PI, 0); ctx!.fill()
      ctx!.fillStyle = '#f4eee6'
      ctx!.beginPath(); ctx!.arc(x, y - 3, 8, 0, Math.PI); ctx!.fill()
      ctx!.strokeStyle = '#1a120e'
      ctx!.lineWidth = 1.5
      ctx!.beginPath(); ctx!.arc(x, y - 3, 8, 0, Math.PI * 2); ctx!.stroke()
    }

    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      update(dt)
      draw()
      frame = requestAnimationFrame(tick)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!armedRef.current) return
      if ((e.target as HTMLElement).closest('input, textarea, select, a, .fps')) return
      if (e.code !== 'Space') return
      if (g.phase === 'caught' && castLockRef.current) return
      if ((e.target as HTMLElement).closest('.sc-card button:not(.sc-cast)')) return
      e.preventDefault()
      if (e.repeat) return
      press(true)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      if (!armedRef.current) return
      const t = e.target as HTMLElement
      if (!t.closest('input, textarea, select, .fps, .sc-card button:not(.sc-cast)')) e.preventDefault()
      press(false)
    }
    const onDown = (e: PointerEvent) => {
      armedRef.current = true
      if ((e.target as HTMLElement).closest('button, input, a')) return
      const focused = document.activeElement as HTMLElement | null
      if (focused?.closest?.('.fps')) focused.blur()
      e.preventDefault()
      try { stage.setPointerCapture(e.pointerId) } catch { /* ignore */ }
      press(true)
    }
    const onUp = () => press(false)
    // Long presses must never start a text selection or the iOS callout on the game.
    const page = stage.closest('.sf-page') as HTMLElement | null
    const isField = (t: EventTarget | null) => Boolean((t as HTMLElement | null)?.closest?.('input, textarea, select'))
    const blockHold = (e: Event) => { if (e.cancelable) e.preventDefault() }
    const onSelectStart = (e: Event) => { if (!isField(e.target)) e.preventDefault() }
    canvas.addEventListener('touchstart', blockHold, { passive: false })
    canvas.addEventListener('touchmove', blockHold, { passive: false })
    page?.addEventListener('selectstart', onSelectStart)
    const play = stage.closest('.sc-play') as HTMLElement | null
    play?.addEventListener('contextmenu', onSelectStart)

    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(stage)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    stage.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      stage.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('touchstart', blockHold)
      canvas.removeEventListener('touchmove', blockHold)
      page?.removeEventListener('selectstart', onSelectStart)
      play?.removeEventListener('contextmenu', onSelectStart)
      void audio?.close()
    }
  }, [])

  const toggleMute = () => {
    setHud((cur) => {
      const muted = !cur.muted
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0') } catch { /* ignore */ }
      const next = { ...cur, muted }
      hudRef.current = next
      return next
    })
  }

  const phase = hud.phase
  const hudRodId = bankSession?.playerId ?? rosterIdForName(playerName)
  const hudRodRank = hudRodId && rodRanks ? rodRanks[hudRodId] ?? null : null
  const hudRodWho = bankSession?.name ?? (hudRodId ? playerName : undefined)
  rodSkinRef.current = hudRodRank ? { color: hudRodRank.color, accent: hudRodRank.accent, glow: hudRodRank.tier === 'radiant' } : null
  const pending = phase === 'caught' ? pendingCatches[0] ?? null : null
  const cardId = pending?.id ?? 0
  useEffect(() => {
    if (!cardId) return
    const el = cardRef.current
    if (!el) return
    const timer = window.setTimeout(() => {
      const box = el.getBoundingClientRect()
      const top = 130
      if (box.bottom > window.innerHeight - 12 || box.top < top) {
        const delta = box.height > window.innerHeight - top - 16 || box.top < top ? box.top - top : box.bottom - (window.innerHeight - 16)
        window.scrollBy({ top: delta, behavior: 'smooth' })
      }
    }, 80)
    return () => window.clearTimeout(timer)
  }, [cardId, cardMode, postError, sellError, pending?.checking, pending?.resolution])

  const holdCast = (down: boolean) => {
    armedRef.current = true
    const focused = document.activeElement as HTMLElement | null
    if (down && focused?.closest?.('.fps')) focused.blur()
    pressRef.current(down)
  }

  const finishCatch = (p: NonNullable<typeof pending>, resolution: 'posted' | 'sold' | 'released' | 'opened', note: string) => {
    setPendingCatches((prev) => prev.map((row) => (row.id === p.id ? { ...row, resolution, resolutionNote: note } : row)))
    setCardMode('choose')
    setPostError('')
    setSellError('')
    castUnlockAtRef.current = Date.now() + 450
    castLockRef.current = false
    prefetchCast()
  }

  const markLog = (rec: CatchRecord, patch: Partial<CatchRecord>) => {
    setHud((cur) => {
      const log = cur.log.map((c) => (c.at === rec.at && c.fish === rec.fish ? { ...c, ...patch } : c))
      const next = { ...cur, log }
      hudRef.current = next
      writeJson(LOG_KEY, log)
      return next
    })
  }

  const renderCatchCard = (p: NonNullable<typeof pending>) => {
    const rec = p.rec
    if (p.sunken) {
      return (
        <SunkenCaseCard key={p.id} cardRef={cardRef} box={p.sunken.box} castToken={p.sunken.castToken} castPlayer={p.sunken.player}
          checking={Boolean(p.checking)} session={bankSession} resolved={Boolean(p.resolution)} onSession={onShopSession}
          onDone={(kind, note) => { markLog(rec, { sunkenNote: kind === 'opened' ? 'Opened' : 'Released' }); finishCatch(p, kind, note) }}
          castAgain={<HoldToCast onHold={holdCast} />} />
      )
    }
    const isCalhoun = rec.special === 'calhoun'
    const sellValue = isCalhoun ? CALHOUN_SELL_VALUE : fishSellValue(rec.weight)
    const isSelling = sellBusyId === p.id
    const busy = isSelling || postBusy
    const color = RARITY_COLOR[rec.rarity]
    const fisherName = cardName || p.initialName || playerName
    // The Calhoun can only ever be sold into its owner's bank (Ian). If Ian's browser is
    // signed in, sell directly; otherwise ask for Ian's PIN right here in the card.
    const fisherRoster = BANK_ROSTER.find((r) => r.name.toLowerCase() === fisherName.toLowerCase())
    const sessionMatchesFisher = Boolean(bankSession && (!fisherRoster || fisherRoster.id === bankSession.playerId))
    const activeSellId = isCalhoun
      ? CALHOUN_OWNER_ID
      : (!sellSwitch && sessionMatchesFisher && bankSession?.playerId) || (sellSwitch && sellPickerId) || fisherRoster?.id || sellPickerId || ''
    const activeSellPlayer = BANK_ROSTER.find((r) => r.id === activeSellId) ?? null
    const canOneClickSell = isCalhoun
      ? Boolean(bankSession && bankSession.playerId === CALHOUN_OWNER_ID && !sellSwitch)
      : Boolean(!sellSwitch && sessionMatchesFisher && bankSession && bankSession.playerId === activeSellId)
    const myBest = fisherName ? board.find((e) => e.player.toLowerCase() === fisherName.toLowerCase()) : undefined
    const beatsBest = !isCalhoun && boardLive && fisherName && (!myBest || rec.weight > myBest.weight || (rec.weight === myBest.weight && rec.points > myBest.points))

    const doSell = async (playerId: string, pin?: string) => {
      const seller = BANK_ROSTER.find((r) => r.id === playerId)
      if (!seller || p.resolution || actionLockRef.current) return
      actionLockRef.current = true
      setSellBusyId(p.id)
      setSellError('')
      try {
        const started = await p.cast
        if (!started) {
          setSellError('This catch wasn’t registered with the live server.')
          return
        }
        const r = await sellCatch(started.castToken, seller.id, pin)
        if (!r.ok) {
          if (r.needPin) {
            if (!pin) { setBankSession(null); setBankBalance(null) }
            setSellSwitch(true)
            setSellPickerId(seller.id)
            setCardMode('sell')
            setSellPin('')
          }
          setSellError(r.needPin && !pin ? 'Sign in again with your PIN to sell.' : r.error)
          return
        }
        setBankSession({ playerId: seller.id, name: seller.name })
        setSellPickerId(seller.id)
        setSellSwitch(false)
        setSellPin('')
        if (r.balance !== null) setBankBalance(r.balance)
        markLog(rec, { soldPayout: r.payout })
        finishCatch(p, 'sold', 'Sold for +' + r.payout.toLocaleString() + ' SC to ' + seller.name + '’s bank')
      } catch {
        setSellError('Couldn’t sell this catch. Try again.')
      } finally {
        actionLockRef.current = false
        setSellBusyId(null)
      }
    }

    const onSell = async () => {
      if (busy) return
      setSellError('')
      setPostError('')
      if (canOneClickSell && activeSellPlayer) { void doSell(activeSellPlayer.id); return }
      const target = activeSellPlayer?.id ?? ''
      if (target && !sellSwitch) {
        // Pick up a sign-in made elsewhere on the site after this page opened.
        setSellBusyId(p.id)
        const sess = await fetchSession().catch(() => null)
        setSellBusyId(null)
        const who = sess ? BANK_ROSTER.find((r) => r.id === sess.playerId) : undefined
        if (who) {
          setBankSession({ playerId: who.id, name: who.name })
          if (who.id === target) { setSellPickerId(who.id); void doSell(who.id); return }
        }
      }
      if (!isCalhoun) setSellPickerId(target)
      setSellSwitch(true)
      setCardMode('sell')
    }

    const doPost = async (name: string) => {
      if (p.resolution || actionLockRef.current || isCalhoun) return
      actionLockRef.current = true
      setPostBusy(true)
      setPostError('')
      setSellError('')
      try {
        const started = await p.cast
        if (!started) {
          setPostFinal(true)
          setPostError('This catch wasn’t registered with the live server.')
          return
        }
        const r = await submitCatch(started.castToken, name, rec.clean)
        if (!r.ok) {
          setPostFinal(r.final)
          setPostError(r.error || 'Couldn’t post this catch. Try again.')
          return
        }
        if (r.entries) { setBoard(r.entries); setBoardLive(true) }
        const place = (r.entries ?? []).findIndex((e) => e.player.toLowerCase() === name.toLowerCase()) + 1
        const best = (r.entries ?? []).find((e) => e.player.toLowerCase() === name.toLowerCase())
        const note = r.improved && place === 1 ? 'New biggest catch · ' + name + ' takes #1!'
          : r.improved ? 'Posted! New best for ' + name + (place > 0 ? ' · #' + place : '')
          : best ? 'Posted. ' + name + '’s best stays ' + best.weight.toFixed(1) + ' lb (#' + place + ')'
          : 'Posted, but the top 50 is full of heavier catches'
        markLog(rec, { posted: true })
        finishCatch(p, 'posted', note)
      } catch {
        setPostError('Couldn’t post this catch. Try again.')
      } finally {
        actionLockRef.current = false
        setPostBusy(false)
      }
    }

    const onPost = () => {
      if (busy) return
      if (!fisherName) { setCardMode('name'); return }
      void doPost(fisherName)
    }

    const pickName = (raw: string, thenPost: boolean) => {
      const clean = cleanName(raw)
      if (!clean) { setPostError('Use 1–20 letters, numbers or spaces for your name.'); return }
      chooseName(clean)
      setCardName(clean)
      setPostError('')
      setCardMode('choose')
      const roster = BANK_ROSTER.find((r) => r.name === clean)
      if (roster && !bankSession) setSellPickerId(roster.id)
      if (thenPost) void doPost(clean)
    }

    const names: string[] = fisherName && !(NAME_PILLS as string[]).includes(fisherName) ? [...NAME_PILLS, fisherName] : NAME_PILLS
    const openSellForm = () => {
      setSellError('')
      setSellSwitch(true)
      if (activeSellId) setSellPickerId(activeSellId)
      setCardMode('sell')
    }

    return (
      <div
        key={p.id}
        ref={cardRef}
        className={'sc-card' + (isCalhoun ? ' is-calhoun' : '')}
        style={{ ['--sc-accent' as string]: color }}
        role="dialog"
        aria-label={'Caught ' + rec.fish}
        data-testid="fishing-result"
      >
        <div className="sc-head">
          {isCalhoun ? <img className="sc-thumb sc-calhoun-img" src={CALHOUN_IMG} alt="Calhoun" draggable={false} /> : <FishThumb name={rec.fish} />}
          <div className="sc-title">
            <div className="sc-kicker">{rec.clean && !isCalhoun ? 'Clean catch!' : 'Landed it!'}</div>
            <h3>{rec.fish}</h3>
            <div className="sc-tags">
              <span className="sc-rarity">{rec.rarity}</span>
              {hud.newBest && !isCalhoun && (!myBest || beatsBest) && <span className="sc-best">Personal best</span>}
            </div>
          </div>
        </div>

        <div className="sc-stats">
          <div><span>Weight</span><b>{isCalhoun ? '—' : rec.weight.toFixed(1) + ' lb'}</b></div>
          <div><span>{isCalhoun ? 'Board' : 'Points'}</span><b>{isCalhoun ? 'Off' : rec.points}</b></div>
          <div><span>Value</span><b className="sc-gold">+{sellValue.toLocaleString()} SC</b></div>
        </div>

        {p.resolution ? (
          <div className="sc-done" data-testid={'fishing-locked-' + p.resolution} role="status">
            <div className={'sc-outcome ' + p.resolution}>
              <b>{p.resolutionNote}</b>
              {p.resolution === 'sold' && bankBalance !== null && <small>Balance {bankBalance.toLocaleString()} SC</small>}
            </div>
            <HoldToCast onHold={holdCast} />
          </div>
        ) : p.checking ? (
          <div className="sc-wait" data-testid="fishing-catch-checking">Checking your catch…</div>
        ) : cardMode === 'sell' ? (
          <form
            className="sc-form"
            data-testid="fishing-sell-box"
            onSubmit={(e) => {
              e.preventDefault()
              if (!activeSellPlayer) { setSellError('Pick your Stacker name first.'); return }
              if (!/^\d{4}$/.test(sellPin)) { setSellError('Enter your 4-digit StackMarket PIN.'); return }
              void doSell(activeSellPlayer.id, sellPin)
            }}
          >
            {isCalhoun ? (
              <div className="sc-copy" data-testid="calhoun-sell-owner">Sign in as <b>{activeSellPlayer?.name ?? 'Ian'}</b> with his StackMarket PIN. It goes to his bank only.</div>
            ) : (
              <label className="sc-field">
                <span>Sell into</span>
                <select value={activeSellId} disabled={isSelling} onChange={(e) => { setSellPickerId(e.target.value); setSellError('') }}>
                  <option value="" disabled>Pick your name</option>
                  {BANK_ROSTER.map((r) => <option key={r.id} value={r.id}>{r.name}’s bank</option>)}
                </select>
              </label>
            )}
            {!isCalhoun && bankSession && bankSession.playerId === activeSellId ? (
              <button type="button" className="sc-btn sc-sell" data-testid="fishing-sell-confirm" disabled={isSelling} onClick={() => void doSell(bankSession.playerId)}>
                {isSelling ? 'Selling…' : 'Sell +' + sellValue.toLocaleString() + ' SC'}
              </button>
            ) : (
              <>
                <input
                  className="sc-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={sellPin}
                  placeholder="4-digit StackMarket PIN"
                  aria-label="StackMarket 4-digit PIN"
                  disabled={isSelling}
                  autoFocus={Boolean(activeSellId)}
                  onChange={(e) => { setSellPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setSellError('') }}
                />
                <RememberBrowser disabled={isSelling} />
                <button type="submit" className="sc-btn sc-sell" data-testid="fishing-sell-confirm" disabled={isSelling || !activeSellPlayer || sellPin.length !== 4}>
                  {isSelling ? 'Selling…' : 'Sell +' + sellValue.toLocaleString() + ' SC'}
                </button>
              </>
            )}
            {!isCalhoun && bankSession && (
              <div className="sc-session">
                <span>Signed in as {bankSession.name}</span>
                <SessionActions playerId={bankSession.playerId} disabled={isSelling} onSignedOut={() => { setBankSession(null); setBankBalance(null) }} />
              </div>
            )}
            {sellError && <div className="sc-error" role="alert" data-testid="fishing-sell-error">{sellError}</div>}
            <button type="button" className="sc-link" disabled={isSelling} onClick={() => { setCardMode('choose'); setSellSwitch(false); setSellPin(''); setSellError('') }}>Back</button>
          </form>
        ) : cardMode === 'name' ? (
          <div className="sc-form" data-testid="fishing-end-picker">
            <div className="sc-copy">{fisherName ? 'Post as' : 'Who caught it? Tap your name to post.'}</div>
            <div className="sc-names">
              {names.map((n) => (
                <button key={n} type="button" className={n === fisherName ? 'on' : ''} onClick={() => pickName(n, !fisherName)}>{n}</button>
              ))}
            </div>
            <form className="sc-row" onSubmit={(e) => { e.preventDefault(); pickName(newName, !fisherName) }}>
              <input value={newName} maxLength={20} autoComplete="off" placeholder="Or type a name" aria-label="Leaderboard name" onChange={(e) => setNewName(e.target.value.slice(0, 20))} />
              <button type="submit" disabled={!newName.trim()}>{fisherName ? 'Use' : 'Post'}</button>
            </form>
            {postError && <div className="sc-error" role="alert">{postError}</div>}
            <button type="button" className="sc-link" onClick={() => { setCardMode('choose'); setPostError('') }}>Back</button>
          </div>
        ) : (
          <div className="sc-actions" data-testid="fishing-catch-choice">
            <div className={'sc-choices' + (isCalhoun ? ' single' : '')}>
              <button type="button" className="sc-btn sc-sell" data-testid="fishing-sell-btn" disabled={busy || postFinal} onClick={() => void onSell()}>
                <span>{isSelling ? 'Selling…' : 'Sell +' + sellValue.toLocaleString() + ' SC'}</span>
                <small>{activeSellPlayer ? activeSellPlayer.name + '’s bank' : 'StackCash'}</small>
              </button>
              {!isCalhoun && (
                <button type="button" className="sc-btn sc-post" data-testid="fishing-post-btn" disabled={busy || postFinal} onClick={onPost}>
                  <span>{postBusy ? 'Posting…' : postError ? 'Retry post' : 'Post to leaderboard'}</span>
                  <small>{!fisherName ? 'Pick your name' : beatsBest ? 'New best for ' + fisherName : myBest ? 'Your best: ' + myBest.weight.toFixed(1) + ' lb' : 'As ' + fisherName}</small>
                </button>
              )}
            </div>
            {postError && <div className="sc-error" role="alert" data-testid="fishing-post-error"><b>Not posted.</b> {postError}</div>}
            {sellError && <div className="sc-error" role="alert" data-testid="fishing-sell-error"><b>Not sold.</b> {sellError}</div>}
            <div className="sc-foot">
              <span className="sc-rule">{isCalhoun ? 'Stays off the leaderboard' : 'Sell or post · can’t do both'}</span>
              <span className="sc-links">
                {!isCalhoun && !postFinal && fisherName && <button type="button" className="sc-link" disabled={busy} onClick={() => setCardMode('name')}>Name</button>}
                {!isCalhoun && !postFinal && <button type="button" className="sc-link" disabled={busy} onClick={openSellForm}>Bank</button>}
                <button type="button" className="sc-link sc-release" data-testid="fishing-release-btn" disabled={busy} onClick={() => finishCatch(p, 'released', 'Released ' + rec.fish)}>Release / Skip</button>
              </span>
            </div>
          </div>
        )}
      </div>
    )
  }


  return (
    <div className="sf-page" data-testid="stack-fishing">
      <div className="flappy-hud sf-hud">
        <div>
          <div className="kicker">Arcade · Doof's Dock</div>
          <h2>Stack Fishing</h2>
        </div>
        <div className="flappy-chips">
          <span className="flappy-chip">Casts <b>{hud.casts}</b></span>
          <span className="flappy-chip">Best <b>{hud.best ? hud.best.weight.toFixed(1) + ' lb' : '—'}</b></span>
          <span className="flappy-chip">Dex <b>{hud.dex.length}/{SPECIES.length}</b></span>
          {bankSession && bankBalance !== null && (
            <span className="flappy-chip sf-sc-chip" data-testid="fishing-bank-balance">StackCash <b>{bankBalance.toLocaleString()} SC</b></span>
          )}
          <button className="ghost" type="button" onClick={toggleMute} aria-pressed={hud.muted}>{hud.muted ? 'Sound Off' : 'Sound On'}</button>
          <a className="solid sf-ftw" href={FISH_THE_WEB_URL} target="_blank" rel="noopener noreferrer" data-testid="play-fish-the-web">Play Fish the Web ↗</a>
        </div>
      </div>

      <div className="flappy-picker flappy-bank sf-name" data-testid="fishing-name">
        {playerName && !nameEditing ? (
          <div className="flappy-bank-row">
            <span className="kicker">Live board</span>
            <span>Fishing as <b data-testid="fishing-player">{playerName}</b>{autoNamed ? ' · from your StackMarket sign-in' : ''} · post to Biggest Catch or sell for 5 SC/lb</span>
            <button className="ghost" type="button" onClick={() => { setNameDraft(playerName); setNameEditing(true); setNameError('') }}>Change</button>
          </div>
        ) : (
          <form
            className="sf-name-form"
            onSubmit={(e) => { e.preventDefault(); chooseName(nameDraft) }}
          >
            <div className="flappy-bank-row">
              <span className="kicker">{playerName ? 'Change name' : "Who's fishing?"}</span>
              <span className="muted">Pick your name to post catches to the live Biggest Catch board. No PIN needed.</span>
            </div>
            <div className="flappy-picks">
              {NAME_PILLS.map((n) => (
                <button key={n} className={nameDraft === n ? 'chip on' : 'chip'} type="button" onClick={() => chooseName(n)}>{n}</button>
              ))}
            </div>
            <div className="flappy-picks sf-name-inputs">
              <input
                type="text"
                autoComplete="off"
                maxLength={20}
                value={nameDraft}
                placeholder="Or type any name"
                aria-label="Your fishing name"
                onChange={(e) => { setNameDraft(e.target.value.slice(0, 20)); setNameError('') }}
              />
              <button className="solid" type="submit" disabled={!nameDraft.trim()}>Save name</button>
              {playerName && <button className="ghost" type="button" onClick={() => { setNameEditing(false); setNameError('') }}>Cancel</button>}
              {nameError && <span className="flappy-bank-error">{nameError}</span>}
            </div>
          </form>
        )}
      </div>

      <FishingProShop session={bankSession} gear={gear} gearError={gearError} balance={bankBalance}
        onGear={applyGear} onReload={() => { setGearError(''); refreshGear(sessionId) }} onSession={onShopSession} />

      {__C4_PREVIEW_TEST__ ? <SunkenCasePreviewTest /> : null}

      <div className="sf-layout">
        <div className={'sc-play' + (pending ? ' has-catch' : '')}>
          <div className="sf-stage" ref={stageRef} data-phase="ready" data-testid="fishing-stage">
            <canvas ref={canvasRef} aria-label="Stack Fishing game: Astra fishing from Doof's dock" />
            <GearBadge gear={gear} />
            {hudRodRank && <RodRankPanel rank={hudRodRank} who={hudRodWho} compact />}
            {phase === 'lost' && (
              <div className="sc-card sc-lost" data-testid="fishing-result">
                <div className="sc-kicker">Got away</div>
                <h3>No catch</h3>
                <p>{hud.lastLost}</p>
                <HoldToCast onHold={holdCast} />
              </div>
            )}
          </div>
          {pending && renderCatchCard(pending)}
        </div>

        <aside className="sf-side">
          <section className="panel flappy-board" data-testid="fishing-leaderboard">
            <div className="flappy-board-head">
              <div>
                <div className="kicker">Live · biggest catch by weight</div>
                <h3>Biggest Catch Leaderboard</h3>
              </div>
              <div className="flappy-board-tools">
                <span className={boardLive ? 'flappy-live on' : 'flappy-live'}>{boardLive ? 'Live' : 'Offline'}</span>
                <button className="ghost" type="button" onClick={() => void refreshBoard()} disabled={boardBusy}>Refresh</button>
              </div>
            </div>
            {board.length === 0 ? (
              <p className="muted">No catches posted yet — land the first one.</p>
            ) : (
              <ol className="flappy-board-list sf-board-list">
                {board.map((entry, i) => {
                  const place = i + 1
                  const mine = playerName && entry.player.toLowerCase() === playerName.toLowerCase()
                  return (
                    <li key={entry.id} className={'place-' + Math.min(place, 4) + (mine ? ' mine' : '')}>
                      <span className="flappy-place">{place === 1 ? '♛' : ''}#{place}</span>
                      <b className="sf-board-name">{entry.player}
                      {(() => { const id = rosterIdForName(entry.player); const rk = id && rodRanks ? rodRanks[id] : null; return rk ? (
                        <span className="rr-board-badge" style={{ ['--rr-a' as string]: rk.accent }} data-testid="fishing-board-rank" title={rk.name + ' rod · ' + rk.catches + ' fish'}>
                          <RankBadge rank={rk} size={20} />{rk.name}
                        </span>
                      ) : null })()}
                      </b>
                      <strong>{entry.weight.toFixed(1)} lb</strong>
                      <span className="flappy-tier" style={{ color: RARITY_COLOR[entry.rarity] }}>{entry.fish}</span>
                      <span className="muted">{shortDate(entry.updatedAt)}</span>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>

          <section className="panel sf-log" data-testid="fishing-catch-log">
            <div className="kicker">Species discovered · {hud.dex.length} / {SPECIES.length}</div>
            <h3>Catch Log</h3>
            <div className="sf-dex">
              {SPECIES.map((s) => {
                const got = hud.dex.includes(s.id)
                return (
                  <span key={s.id} className={'sf-dex-item' + (got ? ' got' : '')} style={got ? { borderColor: RARITY_COLOR[s.rarity] } : undefined} title={got ? s.name + ' · ' + s.rarity : 'Not caught yet'}>
                    {got ? s.name : '???'}
                  </span>
                )
              })}
            </div>
            {hud.log.length === 0 ? <p className="muted">No catches yet. Astra's waiting on you.</p> : (
              <ul className="flappy-recent sf-recent">
                {hud.log.map((c, i) => (
                  <li key={c.at + '-' + i}>
                    <b style={{ color: RARITY_COLOR[c.rarity] }}>{c.fish}</b>
                    <span>{c.special === 'calhoun' || c.special === 'sunken' ? '—' : c.weight.toFixed(1) + ' lb'}</span>
                    <span>{c.special === 'sunken' ? c.sunkenNote ?? 'Sunken Case' : c.soldPayout ? 'Sold · +' + c.soldPayout + ' SC' : c.posted ? 'Posted' : c.points + ' pts' + (c.clean ? ' · clean' : '')}</span>
                    <span className="muted">{shortDate(c.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
      {rankUp && <RankUpPopup rank={rankUp} onClose={() => setRankUp(null)} />}
      {calhounPopup && createPortal(
        <div className="calhoun-overlay" role="dialog" aria-modal="true" aria-labelledby="calhoun-title" data-testid="calhoun-popup">
          <div className="calhoun-card">
            <div className="calhoun-frame">
              <img src={CALHOUN_IMG} alt="Calhoun" draggable={false} />
            </div>
            <div className="calhoun-title" id="calhoun-title" data-testid="calhoun-title">Calhoun'd!</div>
            <div className="calhoun-sub">You caught the <b>Calhoun</b> · sell it for <b>+{CALHOUN_SELL_VALUE.toLocaleString()} SC</b></div>
            <button
              ref={calhounBtnRef}
              type="button"
              className={'solid calhoun-btn' + (calhounReady ? ' ready' : '')}
              data-testid="calhoun-dismiss"
              disabled={!calhounReady}
              aria-hidden={!calhounReady}
              onClick={() => { if (calhounReady) setCalhounPopup(false) }}
            >I was Calhoun'd!</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
