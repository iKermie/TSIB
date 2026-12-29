import { useEffect, useRef, useState } from 'react'
import { BANK_ROSTER, fetchSession } from '../stackmarketBank'
import { PendingScorePost } from './PendingScorePost'
import { ArcadeCashBar, ArcadePayout, useArcadeBank } from './ArcadeCash'

// Find Omen — "Wanted!"-style crowd-finding arcade game for Mattio's profile.
// Omen is always on the WANTED! poster; find his portrait hidden in a crowd of the other
// 26 Valorant agent portraits (the site's own /agents/ display icons, drawn as
// circular badges with a dark ring). Every sound is synthesized with the Web Audio API.

const BEST_KEY = 'stack-wanted-best-v1'
const MUTE_KEY = 'stack-wanted-muted-v1'
const NAME_KEY = 'stack-wanted-name-v1'
const NAME_PILLS = ['Kermie', 'Mattio', 'Chin', 'Coach Sully', 'Ryan', 'Norm', 'Ian', 'Kirsten', 'Doof', 'Izzi']

const START_TIME = 10
const BONUS_TIME = 5
const MAX_TIME = 50
const MISS_PENALTY = 10
const FOUND_FREEZE_MS = 1500
const REVEAL_MS = 2400

// Same rules as api_src/wanted-leaderboard.js cleanName.
function cleanName(value: string) {
  const trimmed = value.normalize('NFKC').replace(/\s+/g, ' ').trim()
  if (!trimmed || trimmed.length > 20) return ''
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(trimmed)) return ''
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return ''
  return NAME_PILLS.find((n) => n.toLowerCase() === trimmed.toLowerCase()) ?? trimmed
}

type Kind = string // agent id
type Phase = 'ready' | 'playing' | 'found' | 'reveal' | 'over'

interface BoardEntry { id: string; player: string; level: number; found: number; timeMs: number; updatedAt: string }

// ---------------------------------------------------------------- levels
function faceCount(level: number) {
  if (level <= 1) return 6
  if (level === 2) return 12
  if (level === 3) return 24
  if (level === 4) return 36
  if (level === 5) return 48
  if (level <= 9) return 55 + (level - 6) * 12 // 55, 67, 79, 91 -> capped below
  return Math.min(170, 104 + (level - 10) * 8)
}
function cappedCount(level: number) {
  const n = faceCount(level)
  return level >= 6 && level <= 9 ? Math.min(90, n) : n
}
const TARGET_AGENT = 'Omen'
// Decoys that read closest to Omen at a glance (dark, purple, blue, hooded or masked).
const OMEN_LOOKALIKES = ['Iso', 'Reyna', 'Astra', 'Clove', 'Viper', 'Cypher', 'Fade', 'Harbor', 'Vyse', 'Veto', 'Miks', 'KAYO']
// Colour-matched decoy bias: chance a decoy is picked from the agents whose portrait colours
// are closest to the target's (0 before level 6, subtle and growing from level 6, strongest 10+).
function matchBias(level: number) {
  if (level <= 5) return 0
  if (level <= 9) return 0.25 + (level - 6) * 0.08
  return Math.min(0.75, 0.6 + (level - 10) * 0.03)
}
function moving(level: number) { return level >= 6 }
function bands(level: number) { return level >= 10 }

// ---------------------------------------------------------------- 10-level difficulty tiers
// Every 10 levels the challenge steps up visibly and mechanically. Tier 1 (levels 1-9) is the
// classic warmup and keeps the original curves above unchanged.
type Motion = 'classic' | 'bands' | 'bob' | 'weave' | 'cross'
interface Tier {
  tier: number
  from: number
  name: string
  count0: number; count1: number // faces at the first and last level of the tier
  bias0: number; bias1: number // lookalike decoy bias
  speed: number // crowd speed multiplier (1x = the level-10 conveyor speed, 34 px/s)
  badge: number // badge size multiplier vs the classic level-14+ size
  bonus: number // seconds added per find
  maxTime: number // timer cap (seconds)
  miss: number // seconds lost on a wrong face
  motion: Motion
  smoke: number // 0..3 drifting Omen shadow-smoke strength
  vignette: number // 0..3 Paranoia darkness from the edges
  teleport: number // Omen Shrouded Step interval in seconds (0 = never)
  danger: boolean // crimson-violet danger border (level 100+)
}
const TIERS: Tier[] = [
  { tier: 2, from: 10, name: 'SHADOW BANDS', count0: 105, count1: 155, bias0: 0.55, bias1: 0.70, speed: 1.15, badge: 1.0, bonus: 4.5, maxTime: 48, miss: 10, motion: 'bands', smoke: 0, vignette: 0, teleport: 0, danger: false },
  { tier: 3, from: 20, name: 'TIGHTER CROWD', count0: 165, count1: 205, bias0: 0.75, bias1: 0.75, speed: 1.32, badge: 0.90, bonus: 4.0, maxTime: 44, miss: 10, motion: 'bob', smoke: 0, vignette: 0, teleport: 0, danger: false },
  { tier: 4, from: 30, name: 'SWIRLING CHAOS', count0: 210, count1: 235, bias0: 0.80, bias1: 0.80, speed: 1.5, badge: 0.84, bonus: 3.5, maxTime: 40, miss: 10, motion: 'weave', smoke: 0, vignette: 0, teleport: 0, danger: false },
  { tier: 5, from: 40, name: 'DARK COVER', count0: 240, count1: 265, bias0: 0.80, bias1: 0.82, speed: 1.8, badge: 0.78, bonus: 3.0, maxTime: 36, miss: 10, motion: 'weave', smoke: 1, vignette: 0, teleport: 0, danger: false },
  { tier: 6, from: 50, name: 'SHROUDED STEP', count0: 270, count1: 290, bias0: 0.84, bias1: 0.84, speed: 2.1, badge: 0.73, bonus: 2.6, maxTime: 32, miss: 10, motion: 'weave', smoke: 1, vignette: 0, teleport: 6.0, danger: false },
  { tier: 7, from: 60, name: 'PARANOIA', count0: 290, count1: 310, bias0: 0.88, bias1: 0.88, speed: 2.4, badge: 0.68, bonus: 2.2, maxTime: 28, miss: 10, motion: 'weave', smoke: 2, vignette: 1, teleport: 4.5, danger: false },
  { tier: 8, from: 70, name: 'PHANTOM SWARM', count0: 315, count1: 335, bias0: 0.92, bias1: 0.92, speed: 2.8, badge: 0.63, bonus: 1.8, maxTime: 24, miss: 12, motion: 'cross', smoke: 2, vignette: 1, teleport: 3.4, danger: false },
  { tier: 9, from: 80, name: 'BLINDSIDE', count0: 340, count1: 360, bias0: 0.95, bias1: 0.95, speed: 3.2, badge: 0.58, bonus: 1.5, maxTime: 20, miss: 13, motion: 'cross', smoke: 3, vignette: 2, teleport: 2.4, danger: false },
  { tier: 10, from: 90, name: 'NIGHTMARE', count0: 365, count1: 385, bias0: 0.95, bias1: 0.96, speed: 3.7, badge: 0.53, bonus: 1.2, maxTime: 16, miss: 14, motion: 'cross', smoke: 3, vignette: 3, teleport: 1.7, danger: false },
  { tier: 11, from: 100, name: 'FROM THE SHADOWS', count0: 400, count1: 440, bias0: 0.98, bias1: 0.98, speed: 4.3, badge: 0.48, bonus: 0.9, maxTime: 12, miss: 15, motion: 'cross', smoke: 3, vignette: 3, teleport: 1.15, danger: true },
]
const WARMUP: Tier = { tier: 1, from: 1, name: 'WARMUP', count0: 6, count1: 90, bias0: 0, bias1: 0.49, speed: 1, badge: 1, bonus: BONUS_TIME, maxTime: MAX_TIME, miss: MISS_PENALTY, motion: 'classic', smoke: 0, vignette: 0, teleport: 0, danger: false }
const SPEED_UNIT = 34
function tierFor(level: number): Tier {
  if (level < 10) return WARMUP
  const idx = Math.min(TIERS.length - 1, Math.floor(level / 10) - 1)
  return TIERS[idx]
}
// 0 at the tier's first level, 1 at its last (level 100+ ramps over 100..130, then holds).
function tierProgress(level: number, t: Tier) {
  if (t.tier === 1) return 0
  if (t.tier === 11) return Math.min(1, (level - 100) / 30)
  return Math.min(1, Math.max(0, (level - t.from) / 9))
}
const lerp = (a: number, b: number, p: number) => a + (b - a) * p
function levelCount(level: number) {
  if (level < 10) return cappedCount(level)
  const t = tierFor(level)
  let n = lerp(t.count0, t.count1, tierProgress(level, t))
  if (t.tier === 11) n = Math.min(460, t.count0 + (level - 100) * (40 / 30))
  return Math.round(n)
}
function levelBias(level: number) {
  if (level < 10) return matchBias(level)
  const t = tierFor(level)
  return lerp(t.bias0, t.bias1, tierProgress(level, t))
}
function levelSpeed(level: number) {
  if (level < 10) return 22 + (level - 6) * 4
  const t = tierFor(level)
  let mul = t.speed * (1 + 0.08 * tierProgress(level, t))
  if (t.tier === 11) mul = t.speed + Math.min(0.9, (level - 100) * 0.03)
  return SPEED_UNIT * mul
}
function teleportEvery(level: number) {
  const t = tierFor(level)
  if (!t.teleport) return 0
  if (t.tier === 11) return Math.max(0.85, 1.15 - Math.max(0, level - 100) * 0.015)
  return t.teleport
}
function tierLabel(level: number) {
  const t = tierFor(level)
  return 'LV ' + level + ' · ' + t.name
}

// ---------------------------------------------------------------- Valorant agent portraits
// Official agent display icons already shipped with the site in /agents/<Name>_displayIcon.png
// (square, transparent). Each is pre-rendered once into a crisp circular badge (cover-cropped,
// dark backing, chunky dark ring) on a 192px offscreen canvas and cached.
const SPR = 32 // badge side in sprite units (square)
const BADGE = 192

interface AgentDef { id: string; name: string; file: string }
const AGENT_IDS = ['Astra', 'Breach', 'Brimstone', 'Chamber', 'Clove', 'Cypher', 'Deadlock', 'Fade', 'Gekko', 'Harbor', 'Hush', 'Iso', 'Jett', 'KAYO', 'Miks', 'Neon', 'Omen', 'Phoenix', 'Raze', 'Reyna', 'Sage', 'Skye', 'Sova', 'Veto', 'Viper', 'Vyse', 'Waylay']
const AGENTS: AgentDef[] = AGENT_IDS.map((id) => ({ id, name: id === 'KAYO' ? 'KAY/O' : id, file: '/agents/' + id + '_displayIcon.png' }))

interface AgentArt { img: HTMLImageElement; loaded: boolean; badge: HTMLCanvasElement | null; color: [number, number, number] | null }
const art = new Map<string, AgentArt>()
let artStarted = false
const artListeners = new Set<() => void>()

function preloadAgents() {
  if (artStarted || typeof document === 'undefined') return
  artStarted = true
  for (const a of AGENTS) {
    const img = new Image()
    const rec: AgentArt = { img, loaded: false, badge: null, color: null }
    art.set(a.id, rec)
    img.decoding = 'async'
    img.onload = () => { rec.loaded = true; artListeners.forEach((fn) => fn()) }
    img.src = a.file
  }
}

// Cover-crop window: zoom into the portrait so the head fills the circle.
const CROP = { x: 0.1, y: 0.02, s: 0.8 }

function makeBadge(rec: AgentArt): HTMLCanvasElement {
  const cv = document.createElement('canvas')
  cv.width = BADGE
  cv.height = BADGE
  const c = cv.getContext('2d')!
  c.imageSmoothingEnabled = true
  c.imageSmoothingQuality = 'high'
  const cx = BADGE / 2, cy = BADGE / 2
  const R = BADGE / 2 - 2
  const ring = BADGE * 0.045
  // outer dark ring
  c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2)
  c.fillStyle = '#07070a'
  c.fill()
  // inner disc with subtle radial backing
  const inner = R - ring
  c.save()
  c.beginPath(); c.arc(cx, cy, inner, 0, Math.PI * 2)
  c.clip()
  const bg = c.createRadialGradient(cx - inner * 0.3, cy - inner * 0.35, inner * 0.1, cx, cy, inner * 1.1)
  bg.addColorStop(0, '#3a3f4b')
  bg.addColorStop(0.6, '#23262f')
  bg.addColorStop(1, '#121319')
  c.fillStyle = bg
  c.fillRect(0, 0, BADGE, BADGE)
  const iw = rec.img.naturalWidth || 1024, ih = rec.img.naturalHeight || 1024
  c.drawImage(rec.img, CROP.x * iw, CROP.y * ih, CROP.s * iw, CROP.s * ih, cx - inner, cy - inner, inner * 2, inner * 2)
  // Omen-purple duotone: map luminance onto the deep indigo-violet shadow palette so every
  // agent shifts into Omen's shade while keeping facial features and silhouettes readable.
  try {
    const img = c.getImageData(0, 0, BADGE, BADGE)
    const d = img.data
    const stops: [number, [number, number, number]][] = [
      [0.0, [14, 9, 34]],
      [0.35, [58, 42, 150]],
      [0.62, [90, 66, 216]],
      [0.82, [136, 116, 244]],
      [1.0, [214, 206, 255]],
    ]
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue
      let l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255
      // gentle contrast so mid-tones don't turn to mud
      l = Math.min(1, Math.max(0, (l - 0.5) * 1.18 + 0.52))
      let k = 0
      while (k < stops.length - 2 && l > stops[k + 1][0]) k++
      const [p0, c0] = stops[k], [p1, c1] = stops[k + 1]
      const f = (l - p0) / (p1 - p0)
      d[i] = Math.round(c0[0] + (c1[0] - c0[0]) * f)
      d[i + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * f)
      d[i + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * f)
    }
    c.putImageData(img, 0, 0)
  } catch { /* keep original colours if pixels can't be read */ }
  // glossy top sheen
  const sheen = c.createLinearGradient(0, cy - inner, 0, cy)
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)')
  sheen.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = sheen
  c.fillRect(0, 0, BADGE, BADGE)
  // average colour of the visible portrait (for colour-matched decoy bias)
  try {
    const d = c.getImageData(0, 0, BADGE, BADGE).data
    let r = 0, g = 0, b = 0, n = 0
    for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++ }
    rec.color = n ? [r / n, g / n, b / n] : null
  } catch { rec.color = null }
  c.restore()
  // crisp rim highlight just inside the ring
  c.beginPath(); c.arc(cx, cy, inner + ring * 0.15, 0, Math.PI * 2)
  c.lineWidth = Math.max(1.5, ring * 0.22)
  c.strokeStyle = 'rgba(150,130,255,0.6)'
  c.stroke()
  return cv
}

function badge(id: string): HTMLCanvasElement | null {
  preloadAgents()
  const rec = art.get(id)
  if (!rec || !rec.loaded) return null
  if (!rec.badge) rec.badge = makeBadge(rec)
  return rec.badge
}

const tintCache = new Map<string, HTMLCanvasElement>()
// Subtle cool/purple shadow tint over a badge (keeps the dark ring untouched).
function tintedBadge(id: string, level: number): HTMLCanvasElement | null {
  const base = badge(id)
  if (!base || level <= 0) return base
  const key = id + ':' + level
  const hit = tintCache.get(key)
  if (hit) return hit
  const cv = document.createElement('canvas')
  cv.width = BADGE
  cv.height = BADGE
  const c = cv.getContext('2d')!
  c.drawImage(base, 0, 0)
  const a = (level / 4) * 0.34
  c.save()
  c.beginPath(); c.arc(BADGE / 2, BADGE / 2, BADGE / 2 - 2 - BADGE * 0.045, 0, Math.PI * 2); c.clip()
  c.globalCompositeOperation = 'multiply'
  c.fillStyle = 'rgba(' + Math.round(255 - 70 * a * 2) + ',' + Math.round(255 - 120 * a * 2) + ',255,' + Math.min(0.9, a * 2.2).toFixed(3) + ')'
  c.fillRect(0, 0, BADGE, BADGE)
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = 'rgba(70, 40, 140,' + (a * 0.55).toFixed(3) + ')'
  c.fillRect(0, 0, BADGE, BADGE)
  c.restore()
  tintCache.set(key, cv)
  return cv
}

function agentsReady() { return AGENTS.every((a) => art.get(a.id)?.loaded) }

function colorDist(a: string, b: string) {
  const ca = art.get(a)?.color, cb = art.get(b)?.color
  if (!ca || !cb) return 999
  return Math.hypot(ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2])
}

// ---------------------------------------------------------------- faces on the board
interface Face {
  kind: Kind
  x: number
  y: number
  vx: number
  vy: number
  size: number // sprite pixel scale
  tint: number // 0..1 subtle cool/purple shadow tint (level 10+ decoys)
  band: number // scrolling band direction (0 = none, ±1 = horizontal conveyor, ±2 = vertical conveyor)
  target: boolean
  bob: number
  lane: number // vertical conveyor base x
  ph: number // weave phase
}

function faceW(f: Face) { return SPR * f.size }
function faceH(f: Face) { return SPR * f.size }
function faceR(f: Face) { return (SPR * f.size) / 2 }

function agentName(id: string) { return AGENTS.find((a) => a.id === id)?.name ?? id }

// Is (px, py) inside this circular badge?
function inBadge(f: Face, px: number, py: number, grow = 1) {
  const r = faceR(f) * grow
  return (px - f.x) * (px - f.x) + (py - f.y) * (py - f.y) <= r * r
}

function rand(a: number, b: number) { return a + Math.random() * (b - a) }
function pick<T>(arr: T[]) { return arr[Math.floor(Math.random() * arr.length)] }

// Fraction of the target covered by faces drawn after it (sampled on a grid).
function coveredFraction(target: Face, above: Face[]) {
  const w = faceW(target), h = faceH(target)
  let total = 0, covered = 0
  const N = 12
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const px = target.x - w / 2 + ((i + 0.5) / N) * w
    const py = target.y - h / 2 + ((j + 0.5) / N) * h
    // only count inside the circular badge
    if (!inBadge(target, px, py, 0.92)) continue
    total++
    if (above.some((f) => inBadge(f, px, py))) covered++
  }
  return total ? covered / total : 0
}

// ---------------------------------------------------------------- audio
class Sfx {
  ctx: AudioContext | null = null
  muted = false
  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)() } catch { this.ctx = null }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume()
    return this.ctx
  }
  tone(freq: number, dur: number, type: OscillatorType, gain = 0.12, delay = 0, slide = 0) {
    if (this.muted) return
    const ctx = this.ensure()
    if (!ctx) return
    const t0 = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t0)
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(g).connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + dur + 0.02)
  }
  found() { [784, 988, 1319, 1568].forEach((f, i) => this.tone(f, 0.16, 'square', 0.09, i * 0.07)) }
  miss() { this.tone(160, 0.28, 'sawtooth', 0.14, 0, -90); this.tone(110, 0.3, 'square', 0.08, 0.02, -40) }
  tick() { this.tone(1200, 0.05, 'square', 0.05) }
  start() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.1, i * 0.08)) }
  over() { [659, 587, 494, 392, 330].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.11, i * 0.16)) }
}

// ---------------------------------------------------------------- leaderboard API
const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' }
function validBoardEntry(e: unknown): e is BoardEntry {
  const r = e as BoardEntry
  return !!r && typeof r === 'object' && typeof r.player === 'string' && Number.isInteger(r.level)
}
async function loadBoard(): Promise<{ live: boolean; entries: BoardEntry[] }> {
  try {
    const res = await fetch('/api/wanted-leaderboard', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    if (!res.ok) return { live: false, entries: [] }
    const data = await res.json()
    return { live: data && data.ok === true, entries: Array.isArray(data?.entries) ? data.entries.filter(validBoardEntry) : [] }
  } catch { return { live: false, entries: [] } }
}
async function startRun(player: string): Promise<string | null> {
  try {
    const res = await fetch('/api/wanted-leaderboard', { method: 'POST', credentials: 'same-origin', headers: JSON_HEADERS, body: JSON.stringify({ action: 'start_run', player }) })
    const data = await res.json().catch(() => null)
    return res.ok && data && typeof data.runToken === 'string' ? data.runToken : null
  } catch { return null }
}
async function submitScore(runToken: string, player: string, level: number, elapsedMs: number) {
  try {
    const res = await fetch('/api/wanted-leaderboard', {
      method: 'POST', credentials: 'same-origin', headers: JSON_HEADERS,
      body: JSON.stringify({ action: 'submit_score', runToken, player, level, elapsedMs: Math.round(elapsedMs), finished: true }),
    })
    const data = await res.json().catch(() => null)
    return { status: res.status, data }
  } catch { return { status: 0, data: null } }
}
function shortDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', timeZone: 'America/New_York' })
}
function fmtTime(ms: number) {
  const s = Math.max(0, ms) / 1000
  const m = Math.floor(s / 60)
  return m ? m + ':' + (s - m * 60).toFixed(0).padStart(2, '0') : s.toFixed(1) + 's'
}

interface Hud { phase: Phase; level: number; best: number; streak: number; bestStreak: number; muted: boolean; timeLeft: number; finalLevel: number; tierUp: string }

export function FindLuigi() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef('')
  const [playerName, setPlayerName] = useState('')
  const [nameDraft, setNameDraft] = useState('')
  const [nameEditing, setNameEditing] = useState(false)
  const [nameError, setNameError] = useState('')
  const [autoNamed, setAutoNamed] = useState(false)
  const [board, setBoard] = useState<BoardEntry[]>([])
  const [boardLive, setBoardLive] = useState(false)
  const [boardBusy, setBoardBusy] = useState(false)
  const [postNote, setPostNote] = useState('')
  const [pendingPost, setPendingPost] = useState<{ id: number; level: number; elapsed: number; token: Promise<string | null> | null; initialName: string } | null>(null)
  const [hud, setHud] = useState<Hud>({ phase: 'ready', level: 1, best: 0, streak: 0, bestStreak: 0, muted: false, timeLeft: START_TIME, finalLevel: 0, tierUp: '' })
  const hudRef = useRef(hud)
  hudRef.current = hud
  const setHudSafe = (patch: Partial<Hud>) => setHud((cur) => { const next = { ...cur, ...patch }; hudRef.current = next; return next })

  const cash = useArcadeBank()
  const refreshBoard = async () => {
    setBoardBusy(true)
    const r = await loadBoard()
    setBoard(r.entries)
    setBoardLive(r.live)
    setBoardBusy(false)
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
    return true
  }

  useEffect(() => {
    let best = 0, bestStreak = 0
    try { best = Number(localStorage.getItem(BEST_KEY) ?? '0') || 0 } catch { /* ignore */ }
    try { bestStreak = Number(localStorage.getItem(BEST_KEY + '-streak') ?? '0') || 0 } catch { /* ignore */ }
    let muted = false
    try { muted = localStorage.getItem(MUTE_KEY) === '1' } catch { /* ignore */ }
    setHudSafe({ best, bestStreak, muted })
    let saved = ''
    try { saved = cleanName(localStorage.getItem(NAME_KEY) ?? '') } catch { saved = '' }
    if (saved) { nameRef.current = saved; setPlayerName(saved) }
    let active = true
    void fetchSession().then((sess) => {
      if (!active || !sess) return
      const rosterPlayer = BANK_ROSTER.find((row) => row.id === sess.playerId)
      if (rosterPlayer) chooseName(rosterPlayer.name, true)
    })
    void refreshBoard()
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ------------------------------------------------------------ game engine
  const engineRef = useRef<{ start: () => void; tap: (cx: number, cy: number) => void; sfx: Sfx } | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const stage = stageRef.current
    if (!canvas || !stage) return
    const ctx = canvas.getContext('2d')!
    const sfx = new Sfx()
    sfx.muted = hudRef.current.muted

    let W = 900, H = 600, dpr = 1
    let posterH = 96
    const game = {
      phase: 'ready' as Phase,
      level: 1,
      faces: [] as Face[],
      target: null as Face | null,
      timeLeft: START_TIME,
      streak: 0,
      phaseAt: 0,
      missFlashAt: -1e9,
      lastTickSec: 99,
      runStart: 0,
      runToken: null as Promise<string | null> | null,
      runPlayer: '',
      foundBonus: 0,
      finalLevel: 0,
      scroll: 0,
      targetAgent: '' as string,
      // tier effects
      tpTimer: 0,
      teleports: 0,
      tierBannerAt: -1e9,
      tierBannerText: '',
      missPenaltyShown: MISS_PENALTY,
      bonusShown: BONUS_TIME,
    }

    // Fixed-size effect pools (no allocations inside the frame loop).
    const SMOKE_N = 6
    const smoke = Array.from({ length: SMOKE_N }, (_, i) => ({ x: 0, y: 0, r: 0, vx: 0, vy: 0, ph: i * 1.7, active: false }))
    const PUFF_N = 6
    const puffs = Array.from({ length: PUFF_N }, () => ({ x: 0, y: 0, at: -1e9, r: 0 }))
    let smokeSprite: HTMLCanvasElement | null = null
    let vignetteSprite: HTMLCanvasElement | null = null
    let vignetteKey = ''

    const getSmokeSprite = () => {
      if (smokeSprite) return smokeSprite
      const cv = document.createElement('canvas')
      cv.width = 128; cv.height = 128
      const c = cv.getContext('2d')!
      const g = c.createRadialGradient(64, 64, 4, 64, 64, 64)
      g.addColorStop(0, 'rgba(38, 18, 78, 0.92)')
      g.addColorStop(0.45, 'rgba(30, 14, 64, 0.7)')
      g.addColorStop(0.8, 'rgba(18, 8, 40, 0.3)')
      g.addColorStop(1, 'rgba(10, 4, 24, 0)')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
      smokeSprite = cv
      return cv
    }
    // Paranoia vignette: transparent centre, dark-purple closing in from the edges. "tight" pulls it inward.
    const getVignette = (tight: number) => {
      const key = W + 'x' + H + ':' + posterH + ':' + tight
      if (vignetteSprite && vignetteKey === key) return vignetteSprite
      const cv = vignetteSprite ?? document.createElement('canvas')
      cv.width = Math.max(1, Math.round(W)); cv.height = Math.max(1, Math.round(H))
      const c = cv.getContext('2d')!
      c.clearRect(0, 0, cv.width, cv.height)
      const cx = W / 2, cy = posterH + (H - posterH) / 2
      const outer = Math.hypot(W / 2, (H - posterH) / 2)
      const inner = outer * (tight >= 3 ? 0.2 : tight >= 2 ? 0.3 : 0.42)
      const g = c.createRadialGradient(cx, cy, inner, cx, cy, outer * 1.02)
      g.addColorStop(0, 'rgba(12, 4, 28, 0)')
      g.addColorStop(0.55, 'rgba(16, 5, 36, ' + (tight >= 3 ? 0.62 : tight >= 2 ? 0.55 : 0.45) + ')')
      g.addColorStop(1, 'rgba(6, 2, 16, ' + (tight >= 3 ? 0.97 : tight >= 2 ? 0.94 : 0.86) + ')')
      c.fillStyle = g
      c.fillRect(0, posterH, W, H - posterH)
      vignetteSprite = cv
      vignetteKey = key
      return cv
    }
    const spawnPuff = (x: number, y: number, r: number, now: number) => {
      let slot = puffs[0]
      for (const p of puffs) if (p.at < slot.at) slot = p
      slot.x = x; slot.y = y; slot.at = now; slot.r = r
    }
    const resetSmoke = () => {
      const t = tierFor(game.level)
      const count = t.smoke === 0 ? 0 : t.smoke === 1 ? 4 : SMOKE_N
      for (let i = 0; i < SMOKE_N; i++) {
        const p = smoke[i]
        p.active = i < count
        if (!p.active) continue
        p.r = Math.max(70, Math.min(W, H) * (t.smoke >= 3 ? 0.34 : t.smoke === 2 ? 0.3 : 0.26)) * rand(0.85, 1.15)
        p.x = rand(-p.r * 0.5, W + p.r * 0.5)
        p.y = rand(posterH, H)
        const dir = i % 2 ? -1 : 1
        const sp = (18 + t.smoke * 10) * rand(0.8, 1.25)
        p.vx = dir * sp
        p.vy = rand(-6, 6)
      }
    }

    const syncDataset = () => {
      stage.dataset.phase = game.phase
      stage.dataset.level = String(game.level)
      stage.dataset.time = game.timeLeft.toFixed(1)
    }

    const resize = () => {
      const rect = stage.getBoundingClientRect()
      const cssW = Math.max(280, Math.floor(rect.width))
      const mobile = cssW < 620
      const cssH = mobile ? Math.round(Math.min(Math.max(cssW * 1.25, 420), 620)) : Math.round(Math.min(Math.max(cssW * 0.64, 460), 640))
      dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      W = cssW; H = cssH
      canvas.style.width = cssW + 'px'
      canvas.style.height = cssH + 'px'
      canvas.width = Math.round(cssW * dpr)
      canvas.height = Math.round(cssH * dpr)
      posterH = mobile ? 78 : 92
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = true
    }

    const baseScale = () => {
      const mobile = W < 620
      const lvl = game.level
      let s = mobile ? 2.4 : 3.2
      if (lvl >= 3) s *= 0.92
      if (lvl >= 6) s *= 0.9
      if (lvl >= 10) s *= 0.86
      if (lvl >= 14) s *= 0.92
      if (lvl < 10) return Math.max(1.6, s)
      // Tier badge shrink (0.90x at 20 ... 0.48x at 100+). The floor drops with the tier so the
      // shrink is real on phones too; tap forgiveness in tap() keeps small badges easy to hit.
      const t = tierFor(lvl)
      const floor = t.badge >= 1 ? 1.6 : Math.max(0.62, 1.6 * t.badge * 0.8)
      return Math.max(floor, s * t.badge)
    }

    const buildLevel = () => {
      const lvl = game.level
      const n = levelCount(lvl)
      const tier = tierFor(lvl)
      const top = posterH + 6
      const areaH = H - top - 6
      const scale = baseScale()
      const faces: Face[] = []
      // The target is always Omen, hidden among the other 26 agents.
      const targetAgent = TARGET_AGENT
      game.targetAgent = targetAgent
      const others = AGENTS.map((a) => a.id).filter((id) => id !== targetAgent)
      // Make sure portrait colours are known before biasing (badges are built lazily).
      for (const a of AGENTS) badge(a.id)
      const bias = levelBias(lvl)
      // Dark / purple / blue / hooded lookalikes first, then whoever is closest to Omen's colours.
      const lookalikes = OMEN_LOOKALIKES.filter((id) => others.includes(id))
      const byColor = [...others].filter((id) => !lookalikes.includes(id)).sort((a, b) => colorDist(a, targetAgent) - colorDist(b, targetAgent))
      const similar = [...lookalikes, ...byColor].slice(0, Math.max(lookalikes.length, Math.ceil(others.length * 0.35)))
      const decoyAgent = () => (bias > 0 && Math.random() < bias ? pick(similar) : pick(others))
      const speed = levelSpeed(lvl)
      const mk = (kind: Kind, target: boolean): Face => {
        const size = scale * rand(0.92, 1.08)
        const w = SPR * size, h = SPR * size
        const ang = rand(0, Math.PI * 2)
        const sp = moving(lvl) ? speed * rand(0.6, 1.3) : 0
        let band = bands(lvl) && Math.random() < 0.5 ? (Math.random() < 0.5 ? -1 : 1) : 0
        // Tier 3+: more of the crowd rides the conveyor bands.
        if (band === 0 && tier.tier >= 3 && Math.random() < 0.25) band = Math.random() < 0.5 ? -1 : 1
        // Phantom Swarm (70+): cross-bands, some conveyors run vertically.
        if (band !== 0 && tier.motion === 'cross' && Math.random() < 0.4) band *= 2
        const vertical = Math.abs(band) === 2
        const x = rand(w / 2 + 2, W - w / 2 - 2)
        return {
          kind, target,
          tint: 0, // every badge is already Omen-purple duotone on every level
          x,
          y: rand(top + h / 2 + 2, H - h / 2 - 2),
          vx: vertical ? 0 : band ? band * speed * rand(0.8, 1.2) : Math.cos(ang) * sp,
          vy: vertical ? Math.sign(band) * speed * rand(0.7, 1.1) : band ? 0 : Math.sin(ang) * sp,
          size, band, bob: rand(0, Math.PI * 2), lane: x, ph: rand(0, Math.PI * 2),
        }
      }
      if (lvl <= 2) {
        // tidy grid
        const cols = lvl === 1 ? 3 : 4
        const rows = Math.ceil(n / cols)
        const cw = W / cols, ch = areaH / rows
        const slots = Array.from({ length: cols * rows }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, n)
        const targetSlot = Math.floor(Math.random() * n)
        slots.forEach((slot, i) => {
          const isTarget = i === targetSlot
          const f = mk(isTarget ? targetAgent : decoyAgent(), isTarget)
          f.size = Math.min(scale * 1.15, (Math.min(cw, ch) * 0.8) / SPR)
          f.x = (slot % cols) * cw + cw / 2
          f.y = top + Math.floor(slot / cols) * ch + ch / 2
          faces.push(f)
        })
      } else {
        for (let i = 0; i < n - 1; i++) faces.push(mk(decoyAgent(), false))
        // shuffle draw order a bit so overlaps feel organic
        faces.sort(() => Math.random() - 0.5)
        const t = mk(targetAgent, true)
        // Mix the target into the crowd's depth on level 3+: pick a random slot in the draw order,
        // then nudge him until at least ~62% of his head is unobstructed by faces drawn above him.
        const slot = lvl <= 2 ? faces.length : Math.floor(rand(Math.floor(faces.length * 0.25), faces.length + 0.999))
        const aboveAt = (idx: number) => faces.slice(idx)
        let bestF: Face | null = null, bestCov = 2
        for (let tries = 0; tries < 80; tries++) {
          const cand = { ...t }
          const w = faceW(cand), h = faceH(cand)
          cand.x = rand(w / 2 + 2, W - w / 2 - 2)
          cand.y = rand(top + h / 2 + 2, H - h / 2 - 2)
          const cov = coveredFraction(cand, aboveAt(slot))
          if (cov < bestCov) { bestCov = cov; bestF = cand }
          if (cov <= 0.3) break
        }
        const chosen = bestF ?? t
        // still too buried: slide him toward the nearest gap
        if (bestCov > 0.38) {
          const w = faceW(chosen), h = faceH(chosen)
          let bc = coveredFraction(chosen, aboveAt(slot))
          for (let k = 0; k < 60 && bc > 0.38; k++) {
            const tx = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, chosen.x + rand(-w * 0.5, w * 0.5)))
            const ty = Math.max(top + h / 2 + 2, Math.min(H - h / 2 - 2, chosen.y + rand(-h * 0.5, h * 0.5)))
            const c = coveredFraction({ ...chosen, x: tx, y: ty }, aboveAt(slot))
            if (c < bc) { chosen.x = tx; chosen.y = ty; bc = c }
          }
        }
        faces.splice(Math.min(slot, faces.length), 0, chosen)
      }
      game.faces = faces
      game.target = faces.find((f) => f.target) ?? null
      // New tier boundary (10, 20, ... 100): flash the tier name and reset the Shrouded Step clock.
      if (lvl >= 10 && lvl % 10 === 0 && game.phase !== 'ready') {
        game.tierBannerAt = performance.now()
        game.tierBannerText = tierLabel(lvl)
      }
      game.tpTimer = teleportEvery(lvl)
      resetSmoke()
      // Entering a tier with a lower timer cap trims any banked time down to the new cap.
      if (game.timeLeft > tier.maxTime) game.timeLeft = tier.maxTime
      stage.dataset.tier = String(tier.tier)
      stage.classList.toggle('wl-danger', tier.danger && game.phase !== 'ready')
    }

    // Shrouded Step: Omen jumps to a new spot that is inside the board and at least ~60% visible,
    // reasonably far from where he was. Leaves a violet shadow-step ring at both ends.
    const shroudedStep = (now: number) => {
      const tg = game.target
      if (!tg) return
      const idx = game.faces.indexOf(tg)
      const above = idx >= 0 ? game.faces.slice(idx + 1) : []
      const top = posterH + 6
      const w = faceW(tg), h = faceH(tg)
      const ox = tg.x, oy = tg.y
      const minDist = Math.max(w * 2.2, Math.min(W, H - top) * 0.22)
      let best: { x: number; y: number } | null = null, bestCov = 2
      for (let tries = 0; tries < 70; tries++) {
        const x = rand(w / 2 + 2, W - w / 2 - 2)
        const y = rand(top + h / 2 + 2, H - h / 2 - 2)
        if (Math.hypot(x - ox, y - oy) < minDist && tries < 50) continue
        const cov = coveredFraction({ ...tg, x, y }, above)
        if (cov < bestCov) { bestCov = cov; best = { x, y } }
        if (cov <= 0.3) break
      }
      if (!best) return
      spawnPuff(ox, oy, Math.max(w, 22), now)
      tg.x = best.x; tg.y = best.y; tg.lane = best.x
      // keep him readable at the new spot: lift him over faces that bury him
      if (idx >= 0 && idx < game.faces.length - 1 && coveredFraction(tg, game.faces.slice(idx + 1)) > 0.4) {
        const ab = game.faces.slice(idx + 1)
        const covering = ab.filter((f) => coveredFraction(tg, [f]) > 0)
        const rest = ab.filter((f) => !covering.includes(f))
        game.faces = [...game.faces.slice(0, idx), ...covering, tg, ...rest]
      }
      spawnPuff(tg.x, tg.y, Math.max(w, 22), now)
      game.teleports++
    }

    const setPhase = (p: Phase) => {
      game.phase = p
      game.phaseAt = performance.now()
      syncDataset()
      setHudSafe({ phase: p })
    }

    const start = () => {
      sfx.ensure()
      game.level = 1
      game.streak = 0
      game.timeLeft = START_TIME
      game.lastTickSec = 99
      game.targetAgent = ''
      game.teleports = 0
      game.tierBannerAt = -1e9
      game.runStart = performance.now()
      game.runPlayer = nameRef.current
      game.runToken = startRun(game.runPlayer || 'Guest')
      buildLevel()
      sfx.start()
      setPostNote('')
      setPendingPost(null)
      setPhase('playing')
      setHudSafe({ level: 1, streak: 0, timeLeft: START_TIME, tierUp: '' })
    }

    const finishRun = (level: number) => {
      const elapsed = performance.now() - game.runStart
      const best = Math.max(hudRef.current.best, level)
      const bestStreak = Math.max(hudRef.current.bestStreak, game.streak)
      try { localStorage.setItem(BEST_KEY, String(best)); localStorage.setItem(BEST_KEY + '-streak', String(bestStreak)) } catch { /* ignore */ }
      setHudSafe({ best, bestStreak, finalLevel: level })
      setPostNote('')
      setPendingPost({ id: Date.now(), level, elapsed, token: game.runToken, initialName: nameRef.current })
    }

    const gameOver = () => {
      game.finalLevel = game.level
      sfx.over()
      setPhase('reveal')
      void finishRun(game.level)
    }

    const tap = (cx: number, cy: number) => {
      sfx.ensure()
      if (game.phase === 'ready' || game.phase === 'over') { start(); return }
      if (game.phase !== 'playing') return
      const t = game.target
      if (t) {
        const w = faceW(t), h = faceH(t)
        const idx = game.faces.indexOf(t)
        const hiddenHere = game.faces.slice(idx + 1).some((f) => inBadge(f, cx, cy))
        const tr = Math.hypot(cx - t.x, cy - t.y)
        // Small tier badges get extra tap forgiveness (up to +12px) so a near-miss on a tiny
        // Omen still counts, as long as the tap isn't on a decoy drawn above him.
        const forgive = Math.max(4, Math.min(12, 22 - Math.max(w, h) * 0.5))
        if (!hiddenHere && tr <= Math.max(w, h) * 0.5 + forgive) {
          const tier = tierFor(game.level)
          game.streak += 1
          const before = game.timeLeft
          game.timeLeft = Math.min(tier.maxTime, game.timeLeft + tier.bonus)
          game.foundBonus = game.timeLeft - before
          game.bonusShown = tier.bonus
          sfx.found()
          setPhase('found')
          setHudSafe({ streak: game.streak, timeLeft: game.timeLeft })
          return
        }
      }
      // wrong click on a decoy (empty space is free)
      const hitDecoy = game.faces.some((f) => !f.target && inBadge(f, cx, cy, 1.02))
      if (!hitDecoy) return
      const missTier = tierFor(game.level)
      game.missFlashAt = performance.now()
      game.missPenaltyShown = missTier.miss
      game.timeLeft -= missTier.miss
      sfx.miss()
      syncDataset()
      setHudSafe({ timeLeft: Math.max(0, game.timeLeft) })
      if (game.timeLeft <= 0) { game.timeLeft = 0; gameOver() }
    }

    const step = (dt: number, now: number) => {
      if (game.phase === 'playing') {
        game.timeLeft -= dt
        const sec = Math.ceil(game.timeLeft)
        if (game.timeLeft < 5 && sec !== game.lastTickSec && game.timeLeft > 0) { game.lastTickSec = sec; sfx.tick() }
        if (game.timeLeft <= 0) { game.timeLeft = 0; gameOver(); return }
        const top = posterH + 6
        const motion = tierFor(game.level).motion
        const bobAmp = motion === 'bob' ? 16 : motion === 'cross' ? 12 : 8
        const tt = now / 1000
        for (const f of game.faces) {
          if (!moving(game.level)) continue
          f.x += f.vx * dt
          f.y += f.vy * dt
          const w = faceW(f), h = faceH(f)
          if (Math.abs(f.band) === 2) {
            // vertical conveyor (Phantom Swarm+): wraps top/bottom, weaves sideways
            if (f.target) {
              // Omen never leaves the board: he bounces instead of wrapping off an edge.
              if (f.y - h / 2 < top) { f.y = top + h / 2; f.vy = Math.abs(f.vy) }
              if (f.y + h / 2 > H) { f.y = H - h / 2; f.vy = -Math.abs(f.vy) }
            } else {
              if (f.vy > 0 && f.y - h / 2 > H) f.y = top - h / 2
              if (f.vy < 0 && f.y + h / 2 < top) f.y = H + h / 2
            }
            f.x = f.lane + Math.sin(tt * 1.6 + f.ph) * 14
            if (f.x < w / 2 + 2) f.x = w / 2 + 2
            if (f.x > W - w / 2 - 2) f.x = W - w / 2 - 2
            continue
          }
          if (f.band) {
            if (f.target) {
              // Omen never leaves the board: he bounces instead of wrapping off an edge.
              if (f.x - w / 2 < 0) { f.x = w / 2; f.vx = Math.abs(f.vx) }
              if (f.x + w / 2 > W) { f.x = W - w / 2; f.vx = -Math.abs(f.vx) }
            } else {
              if (f.vx > 0 && f.x - w / 2 > W) f.x = -w / 2
              if (f.vx < 0 && f.x + w / 2 < 0) f.x = W + w / 2
            }
            f.y += Math.sin(now / 500 + f.bob) * bobAmp * dt
          } else {
            if (f.x - w / 2 < 0) { f.x = w / 2; f.vx = Math.abs(f.vx) }
            if (f.x + w / 2 > W) { f.x = W - w / 2; f.vx = -Math.abs(f.vx) }
            if (f.y - h / 2 < top) { f.y = top + h / 2; f.vy = Math.abs(f.vy) }
            if (f.y + h / 2 > H) { f.y = H - h / 2; f.vy = -Math.abs(f.vy) }
          }
          if (motion === 'weave' || motion === 'cross') {
            // smooth wave/weave: gentle sideways and vertical sway layered on the drift
            const amp = motion === 'cross' ? 26 : 18
            f.x += Math.cos(tt * 1.3 + f.ph) * amp * dt
            f.y += Math.sin(tt * 1.7 + f.bob) * amp * dt
            if (!f.band) {
              if (f.x < w / 2) f.x = w / 2
              if (f.x > W - w / 2) f.x = W - w / 2
            }
          }
          f.y = Math.max(top + h / 2, Math.min(H - h / 2, f.y))
        }
        // drifting Omen shadow smoke
        for (let i = 0; i < SMOKE_N; i++) {
          const p = smoke[i]
          if (!p.active) continue
          p.x += p.vx * dt
          p.y += (p.vy + Math.sin(tt * 0.7 + p.ph) * 10) * dt
          if (p.vx > 0 && p.x - p.r > W) { p.x = -p.r; p.y = rand(posterH, H) }
          if (p.vx < 0 && p.x + p.r < 0) { p.x = W + p.r; p.y = rand(posterH, H) }
          if (p.y < posterH - p.r * 0.3) p.y = posterH - p.r * 0.3
          if (p.y > H + p.r * 0.3) p.y = H + p.r * 0.3
        }
        // Shrouded Step
        const every = teleportEvery(game.level)
        if (every > 0) {
          game.tpTimer -= dt
          if (game.tpTimer <= 0) {
            shroudedStep(now)
            game.tpTimer += every
            if (game.tpTimer <= 0) game.tpTimer = every
          }
        }
        if (Math.round(now / 100) !== Math.round((now - dt * 1000) / 100)) { syncDataset(); setHudSafe({ timeLeft: game.timeLeft }) }
        const tg = game.target
        if (tg && moving(game.level)) {
          const idx = game.faces.indexOf(tg)
          if (idx >= 0 && idx < game.faces.length - 1 && coveredFraction(tg, game.faces.slice(idx + 1)) > 0.4) {
            const above = game.faces.slice(idx + 1)
            const covering = above.filter((f) => coveredFraction(tg, [f]) > 0)
            const rest = above.filter((f) => !covering.includes(f))
            game.faces = [...game.faces.slice(0, idx), ...covering, tg, ...rest]
          }
        }
      } else if (game.phase === 'found') {
        if (now - game.phaseAt > FOUND_FREEZE_MS) {
          game.level += 1
          buildLevel()
          setPhase('playing')
          setHudSafe({ level: game.level })
        }
      } else if (game.phase === 'reveal') {
        if (now - game.phaseAt > REVEAL_MS) setPhase('over')
      }
    }

    const drawBadge = (id: string, x: number, y: number, w: number, h: number, alpha = 1, tint = 0) => {
      const img = tint > 0 ? tintedBadge(id, Math.max(1, Math.min(4, Math.round(tint * 4)))) : badge(id)
      ctx.save()
      ctx.globalAlpha = alpha
      if (img) {
        ctx.drawImage(img, x - w / 2, y - h / 2, w, h)
      } else {
        // portrait still loading: dark placeholder disc with the agent's initial
        ctx.beginPath(); ctx.arc(x, y, w / 2 - 1, 0, Math.PI * 2)
        ctx.fillStyle = '#1b1d24'; ctx.fill()
        ctx.lineWidth = Math.max(2, w * 0.045); ctx.strokeStyle = '#07070a'; ctx.stroke()
        ctx.fillStyle = '#c9c9cf'
        ctx.font = 'bold ' + Math.round(w * 0.4) + 'px "Bebas Neue", Impact, sans-serif'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(agentName(id).slice(0, 1), x, y)
        ctx.textAlign = 'left'
      }
      ctx.restore()
    }

    const drawFace = (f: Face, alpha = 1) => {
      drawBadge(f.kind, Math.round(f.x), Math.round(f.y), faceW(f), faceH(f), alpha, f.tint)
    }

    const drawPoster = (now: number) => {
      // WANTED poster strip
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, posterH)
      const pad = 8
      const cardW = Math.min(W * 0.56, 360)
      ctx.fillStyle = '#f3e3b8'
      ctx.fillRect(pad, pad, cardW, posterH - pad * 2)
      ctx.strokeStyle = '#8a6a2a'
      ctx.lineWidth = 3
      ctx.strokeRect(pad + 2, pad + 2, cardW - 4, posterH - pad * 2 - 4)
      const portrait = posterH - pad * 2 - 12
      const posterAgent = TARGET_AGENT
      drawBadge(posterAgent, pad + 8 + portrait / 2, pad + 6 + portrait / 2, portrait, portrait)
      ctx.fillStyle = '#7a1d12'
      ctx.font = 'bold ' + Math.round(posterH * 0.34) + 'px "Bebas Neue", Impact, sans-serif'
      ctx.textBaseline = 'middle'
      ctx.fillText('WANTED!', pad + portrait + 14, pad + (posterH - pad * 2) * 0.36)
      ctx.fillStyle = '#3a2a12'
      ctx.font = 'bold ' + Math.round(posterH * 0.17) + 'px "Bebas Neue", Impact, sans-serif'
      const findText = 'FIND ' + agentName(posterAgent).toUpperCase()
      let fs = Math.round(posterH * 0.2)
      const maxTextW = cardW - portrait - 26
      ctx.font = 'bold ' + fs + 'px "Bebas Neue", Impact, sans-serif'
      while (fs > 9 && ctx.measureText(findText).width > maxTextW) { fs--; ctx.font = 'bold ' + fs + 'px "Bebas Neue", Impact, sans-serif' }
      ctx.fillText(findText, pad + portrait + 14, pad + (posterH - pad * 2) * 0.74)

      // level + timer on the right
      const rx = cardW + pad * 2
      const rw = W - rx - pad
      ctx.fillStyle = '#f7d24a'
      ctx.textAlign = 'left'
      const secs = Math.max(0, game.timeLeft)
      // Keep "LEVEL 100+" from running into the timer on narrow phones: shrink the level text to fit.
      ctx.font = 'bold ' + Math.round(posterH * 0.34) + 'px "Bebas Neue", Impact, sans-serif'
      const timerW = ctx.measureText(secs.toFixed(1)).width
      let lf = Math.round(posterH * 0.22)
      const lvlText = 'LEVEL ' + game.level
      ctx.font = 'bold ' + lf + 'px "Bebas Neue", Impact, sans-serif'
      while (lf > 9 && ctx.measureText(lvlText).width > rw - timerW - 14) { lf--; ctx.font = 'bold ' + lf + 'px "Bebas Neue", Impact, sans-serif' }
      ctx.fillText(lvlText, rx, pad + 12)
      const danger = secs < 5 && game.phase === 'playing'
      ctx.fillStyle = danger ? (Math.floor(now / 250) % 2 ? '#ff4655' : '#ff8a94') : '#ffffff'
      ctx.font = 'bold ' + Math.round(posterH * 0.34) + 'px "Bebas Neue", Impact, sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(secs.toFixed(1), W - pad, pad + 14)
      ctx.textAlign = 'left'
      // timer bar
      const barY = posterH - pad - 16
      ctx.fillStyle = '#2a2a30'
      ctx.fillRect(rx, barY, rw, 12)
      const frac = Math.max(0, Math.min(1, secs / tierFor(game.level).maxTime))
      ctx.fillStyle = danger ? '#ff4655' : secs < 10 ? '#f7d24a' : '#3ddc63'
      ctx.fillRect(rx, barY, rw * frac, 12)
      ctx.strokeStyle = '#555'
      ctx.lineWidth = 1
      ctx.strokeRect(rx + 0.5, barY + 0.5, rw - 1, 11)

      // tier pill (poster): "LV 50 · SHROUDED STEP", plus "IMPOSSIBLE TIER" at level 100+.
      // Narrow phones stack it on two lines ("LV 50" / "SHROUDED STEP") so it always fits.
      if (game.phase !== 'ready') {
        const tier = tierFor(game.level)
        const impossible = tier.tier === 11
        const oneLine = 'LV ' + game.level + ' · ' + tier.name
        const top0 = pad + 26
        const avail = barY - 3 - top0
        if (avail >= 12 && rw >= 40) {
          const font = (px: number) => 'bold ' + px + 'px "Bebas Neue", Impact, sans-serif'
          let pf = Math.min(15, Math.max(9, Math.round(avail * (impossible ? 0.5 : 0.72))))
          ctx.font = font(pf)
          while (pf > 8 && ctx.measureText(oneLine).width > rw - 12) { pf--; ctx.font = font(pf) }
          const stacked = ctx.measureText(oneLine).width > rw - 12
          let lines: string[]
          if (stacked) {
            lines = ['LV ' + game.level, tier.name]
            pf = Math.min(pf, Math.floor((avail - (impossible ? 9 : 4)) / 2))
            pf = Math.max(6, pf)
            ctx.font = font(pf)
            while (pf > 5 && Math.max(ctx.measureText(lines[0]).width, ctx.measureText(lines[1]).width) > rw - 8) { pf--; ctx.font = font(pf) }
          } else lines = [oneLine]
          ctx.font = font(pf)
          const textW = Math.max(...lines.map((l) => ctx.measureText(l).width))
          const pw = Math.min(rw, textW + (stacked ? 8 : 12))
          const lineH = pf + 1
          const want = lines.length * lineH + (impossible ? 8 : 0) + 4
          const ph = Math.min(avail, want)
          const py = top0 + (avail - ph) / 2
          ctx.fillStyle = tier.danger ? 'rgba(120, 16, 60, 0.85)' : tier.tier >= 7 ? 'rgba(70, 24, 120, 0.85)' : 'rgba(48, 30, 96, 0.8)'
          ctx.beginPath()
          ctx.roundRect ? ctx.roundRect(rx, py, pw, ph, Math.min(ph / 2, 9)) : ctx.rect(rx, py, pw, ph)
          ctx.fill()
          ctx.lineWidth = 1
          ctx.strokeStyle = tier.danger ? '#ff3f7a' : '#9d86ff'
          ctx.stroke()
          ctx.save()
          ctx.beginPath(); ctx.rect(rx, py, pw, ph); ctx.clip()
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          const block = lines.length * lineH + (impossible ? 7 : 0)
          let ly = py + (ph - block) / 2 + lineH / 2
          ctx.fillStyle = tier.danger ? '#ffd0e0' : '#e6dcff'
          ctx.font = font(pf)
          for (const l of lines) { ctx.fillText(l, rx + pw / 2, ly + 0.5); ly += lineH }
          if (impossible) {
            ctx.font = font(Math.max(5, pf - 3))
            ctx.fillStyle = '#ff7aa8'
            ctx.fillText('IMPOSSIBLE TIER', rx + pw / 2, ly - lineH / 2 + 3.5)
          }
          ctx.restore()
          ctx.textAlign = 'left'
        }
      }
    }

    const drawTierEffects = (now: number) => {
      const tier = tierFor(game.level)
      if (tier.smoke > 0) {
        const sprite = getSmokeSprite()
        const alpha = tier.smoke === 1 ? 0.72 : tier.smoke === 2 ? 0.84 : 0.92
        ctx.save()
        ctx.globalAlpha = alpha
        for (let i = 0; i < SMOKE_N; i++) {
          const p = smoke[i]
          if (!p.active) continue
          const rr = p.r * (1 + 0.06 * Math.sin(now / 900 + p.ph))
          ctx.drawImage(sprite, p.x - rr, p.y - rr, rr * 2, rr * 2)
        }
        ctx.restore()
      }
      if (tier.vignette > 0) {
        const pulse = tier.vignette >= 2 ? 0.86 + 0.14 * Math.sin(now / 420) : 1
        ctx.save()
        ctx.globalAlpha = pulse
        ctx.drawImage(getVignette(tier.vignette), 0, 0, W, H)
        ctx.restore()
      }
      // Shrouded Step rings (departure + arrival)
      for (let i = 0; i < PUFF_N; i++) {
        const p = puffs[i]
        const age = now - p.at
        if (age < 0 || age > 650) continue
        const k = age / 650
        ctx.save()
        ctx.globalAlpha = (1 - k) * 0.95
        ctx.strokeStyle = '#b79cff'
        ctx.lineWidth = 3
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.45 + 1.1 * k), 0, Math.PI * 2); ctx.stroke()
        ctx.strokeStyle = '#6d4bd8'
        ctx.lineWidth = 6 * (1 - k)
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.3 + 0.7 * k), 0, Math.PI * 2); ctx.stroke()
        ctx.restore()
      }
    }

    const drawTierBanner = (now: number) => {
      const age = now - game.tierBannerAt
      if (age < 0 || age > 1900 || game.phase !== 'playing') return
      const fade = age < 150 ? age / 150 : age > 1400 ? Math.max(0, 1 - (age - 1400) / 500) : 1
      const tier = tierFor(game.level)
      ctx.save()
      ctx.globalAlpha = fade
      const size = Math.min(40, W / 11)
      const y = posterH + (H - posterH) * 0.2
      ctx.fillStyle = tier.danger ? 'rgba(90, 8, 40, 0.82)' : 'rgba(26, 12, 56, 0.82)'
      ctx.fillRect(0, y - size * 0.95, W, size * (tier.tier === 11 ? 2.3 : 1.8))
      ctx.fillStyle = tier.danger ? '#ff3f7a' : '#9d86ff'
      ctx.fillRect(0, y - size * 0.95, W, 2)
      ctx.fillRect(0, y + size * (tier.tier === 11 ? 1.35 : 0.85) - 2, W, 2)
      const lines = [
        { text: 'TIER ' + tier.tier + ' · LEVEL ' + game.level, size: Math.round(size * 0.5), color: '#d9ccff' },
        { text: tier.name, size, color: tier.danger ? '#ff7aa8' : '#f7d24a' },
      ]
      if (tier.tier === 11) lines.push({ text: 'IMPOSSIBLE TIER', size: Math.round(size * 0.45), color: '#ff7aa8' })
      centerText(lines, y - size * 0.45)
      ctx.restore()
    }

    const spotlight = (f: Face, color: string, now: number) => {
      const r = Math.max(faceW(f), faceH(f)) * 0.95
      const g = ctx.createRadialGradient(f.x, f.y, r * 0.2, f.x, f.y, r * 1.6)
      g.addColorStop(0, color)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(f.x, f.y, r * 1.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#ffd23c'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(f.x, f.y, r * (1 + 0.06 * Math.sin(now / 120)), 0, Math.PI * 2)
      ctx.stroke()
    }

    const centerText = (lines: { text: string; size: number; color: string }[], y: number) => {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      let yy = y
      for (const l of lines) {
        ctx.font = 'bold ' + l.size + 'px "Bebas Neue", Impact, sans-serif'
        ctx.lineWidth = 5
        ctx.strokeStyle = 'rgba(0,0,0,0.85)'
        ctx.strokeText(l.text, W / 2, yy)
        ctx.fillStyle = l.color
        ctx.fillText(l.text, W / 2, yy)
        yy += l.size * 1.05
      }
      ctx.textAlign = 'left'
    }

    const drawReadyCrowd = () => {
      // idle decorative crowd behind the title
    }

    const render = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
      const t = game.target
      if (game.phase === 'ready') {
        drawPoster(now)
        drawReadyCrowd()
        // preview row: the wanted agent in the middle, flanked by other agents
        const want = TARGET_AGENT
        const flank = AGENTS.map((ag) => ag.id).filter((id) => id !== want)
        const seed = AGENTS.findIndex((ag) => ag.id === want)
        const row = [flank[seed % flank.length], flank[(seed + 7) % flank.length], want, flank[(seed + 13) % flank.length], flank[(seed + 19) % flank.length]]
        const d = Math.max(52, Math.min(96, W / 7))
        const gap = d + 12
        row.forEach((id, i) => {
          const x = W / 2 + (i - 2) * gap
          const dd = id === want ? d * 1.12 : d * 0.9
          drawBadge(id, x, posterH + 26 + d * 0.56, dd, dd, id === want ? 1 : 0.8)
        })
        centerText([
          { text: 'FIND OMEN IN THE CROWD', size: Math.min(40, W / 13), color: '#f7d24a' },
          { text: 'Tap the agent on the WANTED! poster. Wrong face = -10s.', size: Math.min(20, W / 22), color: '#f4efe4' },
          { text: agentsReady() ? (Math.floor(now / 600) % 2 ? 'TAP TO START' : ' ') : 'LOADING AGENTS…', size: Math.min(30, W / 16), color: '#3ddc63' },
        ], posterH + 26 + d * 1.12 + 40)
        return
      }
      drawPoster(now)
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, posterH, W, H - posterH)
      ctx.clip()
      if (game.phase === 'found') {
        for (const f of game.faces) if (!f.target) drawFace(f, 0.08)
        if (t) { spotlight(t, 'rgba(255, 210, 60, 0.55)', now); drawFace(t, 1) }
        centerText([{ text: 'FOUND! +' + (Math.round(game.bonusShown * 10) / 10) + 's', size: Math.min(52, W / 9), color: '#ffd23c' }], posterH + 40)
      } else if (game.phase === 'reveal' || game.phase === 'over') {
        for (const f of game.faces) if (!f.target) drawFace(f, 0.18)
        if (t) { spotlight(t, 'rgba(255, 70, 85, 0.5)', now); drawFace(t, 1) }
        if (game.phase === 'reveal') {
          const size = Math.min(46, W / 10)
          let ty = posterH + 40
          if (t) {
            const clear = Math.max(faceW(t), faceH(t)) * 0.95 * 1.15 + size * 0.7
            const above = t.y - clear
            const below = t.y + clear
            if (above - size * 0.6 >= posterH + 6) ty = above
            else if (below + size * 0.6 <= H - 6) ty = below
            else ty = t.y < H / 2 ? Math.min(H - size, below) : Math.max(posterH + size, above)
          }
          centerText([{ text: 'HE WAS RIGHT THERE!', size, color: '#ff6b78' }], ty)
        }
      } else {
        for (const f of game.faces) drawFace(f, 1)
        drawTierEffects(now)
      }
      ctx.restore()
      drawTierBanner(now)
      const flash = now - game.missFlashAt
      if (flash < 350) {
        ctx.fillStyle = 'rgba(255, 40, 60, ' + (0.38 * (1 - flash / 350)).toFixed(3) + ')'
        ctx.fillRect(0, 0, W, H)
        ctx.fillStyle = '#ff4655'
        ctx.font = 'bold 30px "Bebas Neue", Impact, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('-' + game.missPenaltyShown + 's', W / 2, posterH + 34)
        ctx.textAlign = 'left'
      }
    }

    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      step(dt, now)
      render(now)
      raf = requestAnimationFrame(loop)
    }

    const toLocal = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
    }
    const onPointer = (e: PointerEvent) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return
      e.preventDefault()
      const p = toLocal(e)
      tap(p.x, p.y)
    }
    canvas.addEventListener('pointerdown', onPointer)
    const ro = new ResizeObserver(() => resize())
    ro.observe(stage)
    resize()
    buildLevel()
    syncDataset()
    raf = requestAnimationFrame(loop)
    engineRef.current = {
      start, tap, sfx,
    }
    // QA hook: expose target position in CSS pixels for automated play-testing.
    ;(stage as unknown as { __wanted?: unknown }).__wanted = {
      state: () => ({ targetAgent: game.targetAgent, poster: 'FIND ' + agentName(game.targetAgent).toUpperCase(), loaded: agentsReady(), kinds: [...new Set(game.faces.map((f) => f.kind))], phase: game.phase, level: game.level, timeLeft: game.timeLeft, streak: game.streak, faces: game.faces.length, target: game.target ? { x: game.target.x, y: game.target.y, w: faceW(game.target), h: faceH(game.target) } : null, decoy: (() => { const d = game.faces.find((f) => !f.target); return d ? { x: d.x, y: d.y } : null })(), covered: game.target ? Math.round(coveredFraction(game.target, game.faces.slice(game.faces.indexOf(game.target) + 1)) * 100) / 100 : 0, depth: game.target ? game.faces.indexOf(game.target) : -1, tier: tierFor(game.level).tier, tierName: tierFor(game.level).name, teleports: game.teleports, tpTimer: game.tpTimer, bands: game.faces.map((f) => f.band).join(''), scale: game.target ? game.target.size : 0 }),
      // QA only: jump straight to a level (testing tier behaviour without playing 100 rounds).
      jump: (lvl: number) => { game.level = Math.max(1, Math.floor(lvl)); game.timeLeft = Math.min(tierFor(game.level).maxTime, 10 + tierFor(game.level).bonus * 4); buildLevel(); setPhase('playing'); setHudSafe({ level: game.level, timeLeft: game.timeLeft }) },
      freeze: (on: boolean) => { game.timeLeft = on ? 1e9 : game.timeLeft },
    }
    return () => {
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', onPointer)
      ro.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleMute = () => {
    const muted = !hudRef.current.muted
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0') } catch { /* ignore */ }
    if (engineRef.current) engineRef.current.sfx.muted = muted
    setHudSafe({ muted })
  }

  const phase = hud.phase
  const mine = playerName.toLowerCase()

  return (
    <div className="wl-page" data-testid="find-luigi">
      <div className="flappy-hud wl-hud">
        <div>
          <div className="kicker">Arcade · Mattio's Wanted</div>
          <h2>Find Omen</h2>
        </div>
        <div className="flappy-chips">
          <span className="flappy-chip">Level <b data-testid="wanted-level">{hud.level}</b></span>
          <span className={'flappy-chip wl-tier-chip' + (tierFor(hud.level).danger ? ' danger' : '')} data-testid="wanted-tier" data-tier={tierFor(hud.level).tier}>
            {tierLabel(hud.level)}{tierFor(hud.level).tier === 11 && <small className="wl-tier-impossible">IMPOSSIBLE TIER</small>}
          </span>
          <span className="flappy-chip">Best <b>{hud.best ? hud.best : '—'}</b></span>
          <span className="flappy-chip">Streak <b>{hud.streak}</b></span>
          <button className="ghost" type="button" onClick={toggleMute} aria-pressed={hud.muted}>{hud.muted ? 'Sound Off' : 'Sound On'}</button>
        </div>
      </div>

      <div className="flappy-picker flappy-bank wl-name" data-testid="wanted-name">
        {playerName && !nameEditing ? (
          <div className="flappy-bank-row">
            <span className="kicker">Live board</span>
            <span>Playing as <b data-testid="wanted-player">{playerName}</b>{autoNamed ? ' · from your StackMarket sign-in' : ''} · scores post to Highest Level</span>
            <button className="ghost" type="button" onClick={() => { setNameDraft(playerName); setNameEditing(true); setNameError('') }}>Change</button>
          </div>
        ) : (
          <form className="sf-name-form" onSubmit={(e) => { e.preventDefault(); chooseName(nameDraft) }}>
            <div className="flappy-bank-row">
              <span className="kicker">{playerName ? 'Change name' : "Who's playing?"}</span>
              <span className="muted">Pick your name to post scores to the live Highest Level board. No PIN needed.</span>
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
                aria-label="Your player name"
                onChange={(e) => { setNameDraft(e.target.value.slice(0, 20)); setNameError('') }}
              />
              <button className="solid" type="submit" disabled={!nameDraft.trim()}>Save name</button>
              {playerName && <button className="ghost" type="button" onClick={() => { setNameEditing(false); setNameError('') }}>Cancel</button>}
              {nameError && <span className="flappy-bank-error">{nameError}</span>}
            </div>
          </form>
        )}
      </div>

      <ArcadeCashBar game="wanted" />

      <div className="wl-layout">
        <div className="wl-stage" ref={stageRef} data-phase="ready" data-testid="wanted-stage">
          <canvas ref={canvasRef} aria-label="Find Omen game: tap Omen hidden in the crowd of agents" />
          {phase === 'over' && (
            <div className="wl-result" data-testid="wanted-result">
              <div className="kicker">Time's up</div>
              <h3>Reached Level {hud.finalLevel}</h3>
              <div className="flappy-result">
                <span>Found <b>{Math.max(0, hud.finalLevel - 1)}</b></span>
                <span>Best <b>{hud.best}</b></span>
              </div>
              {postNote && <div className="flappy-postnote" data-testid="wanted-postnote">{postNote}</div>}
              {pendingPost && !(cash.playerId && postNote) && <div className="flappy-postnote">{cash.playerId ? 'Your SC payout is below.' : 'Sign in to earn SC, or pick your name below to post your score.'}</div>}
              <button className="solid" type="button" data-testid="wanted-again" onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.start() }}>Play Again</button>
            </div>
          )}
        </div>
        <aside className="wl-side">
          {pendingPost && (
            <ArcadePayout key={pendingPost.id} game="wanted" getToken={() => pendingPost.token ?? Promise.resolve(null)}
              run={{ level: pendingPost.level, elapsedMs: Math.round(pendingPost.elapsed), finished: true }}
              onPaid={(paid) => {
                if (Array.isArray(paid.entries)) { setBoard(paid.entries.filter(validBoardEntry)); setBoardLive(true) }
                setPostNote('+' + (paid.payout || 0).toLocaleString('en-US') + ' SC' + (paid.pbBonus ? ' · PB bonus' : '') + (paid.topBonus ? ' · #1 bonus' : ''))
              }}
              fallback={<PendingScorePost key={pendingPost.id} title="Post to the live Find Omen leaderboard"
              initialName={pendingPost.initialName} testId="wanted-end-picker"
              onPost={async (player) => {
                const token = pendingPost.token ? await pendingPost.token : null
                if (!token) return { ok: false, message: 'Leaderboard offline — score not posted.' }
                const r = await submitScore(token, player, pendingPost.level, pendingPost.elapsed)
                if (r.data && Array.isArray(r.data.entries)) {
                  setBoard(r.data.entries.filter(validBoardEntry))
                  setBoardLive(true)
                }
                if (r.status === 200 && r.data?.ok) return { ok: true, message: r.data.improved ? 'New leaderboard best posted for ' + player + '!' : 'Posted for ' + player + '. Your leaderboard best still stands.' }
                return { ok: false, final: r.status === 409, message: r.data && typeof r.data.error === 'string' ? r.data.error : 'Score not posted. Try again.' }
              }} />} />
          )}
          <section className="panel flappy-board" data-testid="wanted-leaderboard">
            <div className="flappy-board-head">
              <div>
                <div className="kicker">Live · highest level reached</div>
                <h3>Wanted Leaderboard</h3>
              </div>
              <div className="flappy-board-tools">
                <span className={boardLive ? 'flappy-live on' : 'flappy-live'}>{boardLive ? 'Live' : 'Offline'}</span>
                <button className="ghost" type="button" onClick={() => void refreshBoard()} disabled={boardBusy}>Refresh</button>
              </div>
            </div>
            {board.length === 0 ? (
              <p className="muted">{boardLive ? 'No runs posted yet — be the first to find Omen.' : 'Leaderboard unavailable right now.'}</p>
            ) : (
              <ol className="flappy-board-list wl-board-list">
                {board.map((entry, i) => {
                  const place = i + 1
                  const isMine = !!mine && entry.player.toLowerCase() === mine
                  return (
                    <li key={entry.id} className={'place-' + Math.min(place, 4) + (isMine ? ' mine' : '')}>
                      <span className="flappy-place">{place === 1 ? '♛' : ''}#{place}</span>
                      <span className="flappy-board-name">{entry.player}</span>
                      <span className="flappy-tier">Lvl {entry.level}</span>
                      <span className="muted">{fmtTime(entry.timeMs)}</span>
                      <span className="muted">{shortDate(entry.updatedAt)}</span>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
          <section className="panel wl-howto">
            <div className="kicker">How to play</div>
            <ul>
              <li>Find <b>Omen</b> hidden in the crowd of other Valorant agents.</li>
              <li>Each find adds bonus time. Wrong face loses time.</li>
              <li><b>Every 10 levels</b> a new tier hits: bigger crowds, smaller badges, faster motion, less bonus time and a tighter timer.</li>
              <li>Level 40+: Omen's shadow smoke drifts over the crowd. Level 50+: Omen <b>Shrouded Steps</b> to a new spot. Watch for the violet rings.</li>
              <li>Level 60+: Paranoia darkness closes in from the edges. Level 100+: <b>From the Shadows</b>, the impossible tier.</li>
              <li>Levels 3+ the crowd gets dense and the target can be partly tucked behind decoys.</li>
              <li>Levels 6+ the crowd starts moving; level 10+ brings scrolling Shadow Bands and dark look-alike agents.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
