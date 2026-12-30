import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BANK_ROSTER } from '../stackmarketBank'
import { ArcadeCashBar, ArcadePayout } from './ArcadeCash'

const CMON_UMP_URL = 'https://cmonump.com/'
const NAME_KEY = 'stack-ump-name-v1'
const BEST_KEY = 'stack-ump-best-v1'
const MUTE_KEY = 'stack-ump-mute-v1'
const NAME_PILLS = [...BANK_ROSTER.map((r) => r.name), 'Doof', 'Izzi']
const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' }

// Logical canvas size (16:10-ish ballpark view behind home plate)
const CW = 960
const CH = 580
const PLATE_HALF_W = 8.5 // 17" plate width
const BALL_RADIUS = 1.45 // 2.9" baseball diameter
const CALL_WINDOW_MS = 5000

type Hand = 'L' | 'R'
type GameMode = 'daily' | 'practice'
type CallChoice = 'ball' | 'strike'
type PitchTypeName =
  | '4-Seam Fastball'
  | 'Sinker'
  | 'Slider'
  | 'Curveball'
  | 'Changeup'
  | 'Sweeper'
  | 'Splitter'
  | '105 MPH Heater'
  | 'Filthy Splitter'
  | 'Wipeout Sweeper'

interface PitchSpec {
  id: number
  isBoss: boolean
  batterIdx: number
  batterName: string
  batterHand: Hand
  batterHeightIn: number
  pitcherHand: Hand
  pitchType: PitchTypeName
  mph: number
  color: string
  releaseX: number
  releaseY: number
  plateX: number
  plateY: number
  hBreak: number
  vBreak: number
  zoneMinY: number
  zoneMaxY: number
  isStrike: boolean
  edgeDist: number // inches from zone edge (>= 0)
  countBallsBefore: number
  countStrikesBefore: number
  outsBefore: number
  countBallsAfter: number
  countStrikesAfter: number
  outsAfter: number
  atBatOutcome: '' | 'K' | 'BB'
}

interface PitchResult {
  pitch: PitchSpec
  userCall: CallChoice | 'timeout'
  correct: boolean
  speedMs: number
  points: number
  verdict: 'PAINTED!' | 'GOOD CALL' | 'WRONG CALL' | 'BLOWN STRIKE 3! -150' | 'TIMEOUT'
}

interface BoardEntry {
  id: string
  player: string
  score: number
  accuracy: number
  avgSpeedMs: number
  pitches: number
  correct: number
  mode: GameMode
  badge: '' | 'fire' | 'crown'
  dateKey: string
  updatedAt: string
}

type Phase = 'idle' | 'windup' | 'flight' | 'calling' | 'reveal' | 'boss_intro' | 'summary' | 'replay'

function cleanName(value: string) {
  const trimmed = value.normalize('NFKC').replace(/\s+/g, ' ').trim()
  if (!trimmed || trimmed.length > 20) return ''
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(trimmed)) return ''
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return ''
  const known = NAME_PILLS.find((n) => n.toLowerCase() === trimmed.toLowerCase())
  return known || trimmed
}

function getNyDateKey(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date())
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026'
    const m = parts.find((p) => p.type === 'month')?.value ?? '01'
    const d = parts.find((p) => p.type === 'day')?.value ?? '01'
    return `${y}-${m}-${d}`
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function makeRng(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function formatHeight(inches: number): string {
  const ft = Math.floor(inches / 12)
  const rem = Math.round(inches % 12)
  return `${ft}'${rem}"`
}

function evaluateZone(px: number, py: number, minY: number, maxY: number) {
  const insideX = px >= -PLATE_HALF_W && px <= PLATE_HALF_W
  const insideY = py >= minY && py <= maxY
  let signedDist: number
  if (insideX && insideY) {
    const dx = Math.min(px - -PLATE_HALF_W, PLATE_HALF_W - px)
    const dy = Math.min(py - minY, maxY - py)
    signedDist = -Math.min(dx, dy)
  } else {
    const cx = Math.max(-PLATE_HALF_W, Math.min(px, PLATE_HALF_W))
    const cy = Math.max(minY, Math.min(py, maxY))
    signedDist = Math.hypot(px - cx, py - cy)
  }
  const isStrike = signedDist <= BALL_RADIUS
  const edgeDist = Math.abs(signedDist - BALL_RADIUS)
  return { isStrike, edgeDist }
}

const BATTER_NAMES = [
  'M. Trout', 'S. Ohtani', 'A. Judge', 'M. Betts', 'B. Harper',
  'J. Soto', 'R. Acuna', 'F. Freeman', 'G. Henderson', 'B. Witt',
  'J. Ramirez', 'Y. Alvarez', 'C. Seager', 'F. Lindor', 'E. De La Cruz',
]

interface PitchArchetype {
  name: PitchTypeName
  mphMin: number
  mphMax: number
  color: string
  hBreak: number // positive = breaks right (1B side) for RHP; flipped for LHP
  vBreak: number // negative = drops
}

const NORMAL_PITCHES: PitchArchetype[] = [
  { name: '4-Seam Fastball', mphMin: 94, mphMax: 99, color: '#ff4655', hBreak: -4, vBreak: 5 },
  { name: 'Sinker', mphMin: 93, mphMax: 96, color: '#ff7a3d', hBreak: -9, vBreak: -6 },
  { name: 'Slider', mphMin: 84, mphMax: 88, color: '#ffd73c', hBreak: 10, vBreak: -7 },
  { name: 'Curveball', mphMin: 77, mphMax: 82, color: '#38bdf8', hBreak: 7, vBreak: -15 },
  { name: 'Changeup', mphMin: 84, mphMax: 87, color: '#34d399', hBreak: -9, vBreak: -9 },
  { name: 'Sweeper', mphMin: 81, mphMax: 85, color: '#c084fc', hBreak: 16, vBreak: -5 },
  { name: 'Splitter', mphMin: 86, mphMax: 90, color: '#f472b6', hBreak: -3, vBreak: -13 },
]

const BOSS_PITCHES: PitchArchetype[] = [
  { name: '105 MPH Heater', mphMin: 104, mphMax: 106, color: '#ff2a3c', hBreak: -5, vBreak: 7 },
  { name: 'Filthy Splitter', mphMin: 92, mphMax: 95, color: '#ff9500', hBreak: -4, vBreak: -17 },
  { name: 'Wipeout Sweeper', mphMin: 86, mphMax: 89, color: '#ffd73c', hBreak: 21, vBreak: -6 },
]

function generateInning(seed: number, isBoss: boolean, startId = 1): PitchSpec[] {
  const rng = makeRng(seed)
  const pitcherHand: Hand = isBoss ? 'R' : rng() < 0.7 ? 'R' : 'L'
  const repertoire = isBoss ? BOSS_PITCHES : NORMAL_PITCHES
  const pitches: PitchSpec[] = []

  let outs = 0
  let batterIdx = 0
  let balls = 0
  let strikes = 0
  let walks = 0
  let id = startId

  const makeBatter = (idx: number) => {
    const height = Math.round(68 + rng() * 10) // 5'8" to 6'6"
    const hand: Hand = rng() < 0.58 ? 'R' : 'L'
    const name = BATTER_NAMES[Math.floor(rng() * BATTER_NAMES.length)]
    return { idx, height, hand, name, minY: height * 0.27, maxY: height * 0.535 }
  }

  let batter = makeBatter(1)
  let safety = 0

  while (outs < 3 && safety < 48) {
    safety++
    const arch = repertoire[Math.floor(rng() * repertoire.length)]
    const mph = Math.round((arch.mphMin + rng() * (arch.mphMax - arch.mphMin)) * 10) / 10
    const handSign = pitcherHand === 'R' ? 1 : -1

    // Pick a compelling target location (mix of painted, close, and clear; avoid runaway walks)
    const forceStrikeBias = walks >= 2 || (balls === 3 && rng() < 0.65)
    const roll = rng()
    let wantStrike: boolean
    let targetBand: 'painted' | 'close' | 'clear'
    if (forceStrikeBias) {
      wantStrike = rng() < 0.78
      targetBand = roll < 0.42 ? 'painted' : roll < 0.82 ? 'close' : 'clear'
    } else {
      wantStrike = rng() < 0.56
      targetBand = roll < 0.36 ? 'painted' : roll < 0.78 ? 'close' : 'clear'
    }

    const zMidY = (batter.minY + batter.maxY) / 2
    const zHalfH = (batter.maxY - batter.minY) / 2

    let plateX = 0
    let plateY = zMidY
    // Generate until location matches desired band (fast, <= 20 tries)
    for (let attempt = 0; attempt < 24; attempt++) {
      const edgeSide = Math.floor(rng() * 4) // 0=left, 1=right, 2=top, 3=bottom
      if (targetBand === 'painted') {
        const offset = wantStrike
          ? BALL_RADIUS - rng() * 0.95
          : BALL_RADIUS + 0.12 + rng() * 0.85
        if (edgeSide === 0) {
          plateX = -PLATE_HALF_W - offset
          plateY = batter.minY + rng() * (batter.maxY - batter.minY)
        } else if (edgeSide === 1) {
          plateX = PLATE_HALF_W + offset
          plateY = batter.minY + rng() * (batter.maxY - batter.minY)
        } else if (edgeSide === 2) {
          plateX = (rng() * 2 - 1) * (PLATE_HALF_W + 0.4)
          plateY = batter.maxY + offset
        } else {
          plateX = (rng() * 2 - 1) * (PLATE_HALF_W + 0.4)
          plateY = batter.minY - offset
        }
      } else if (targetBand === 'close') {
        const offset = wantStrike
          ? -(0.2 + rng() * 1.9)
          : BALL_RADIUS + 1.05 + rng() * 1.9
        if (wantStrike) {
          // inside zone within 1-3" of edge
          if (edgeSide === 0) {
            plateX = -PLATE_HALF_W - offset
            plateY = batter.minY + 1 + rng() * Math.max(2, batter.maxY - batter.minY - 2)
          } else if (edgeSide === 1) {
            plateX = PLATE_HALF_W + offset
            plateY = batter.minY + 1 + rng() * Math.max(2, batter.maxY - batter.minY - 2)
          } else if (edgeSide === 2) {
            plateX = (rng() * 2 - 1) * (PLATE_HALF_W - 1)
            plateY = batter.maxY + offset
          } else {
            plateX = (rng() * 2 - 1) * (PLATE_HALF_W - 1)
            plateY = batter.minY - offset
          }
        } else {
          if (edgeSide === 0) {
            plateX = -PLATE_HALF_W - offset
            plateY = batter.minY - 1 + rng() * (batter.maxY - batter.minY + 2)
          } else if (edgeSide === 1) {
            plateX = PLATE_HALF_W + offset
            plateY = batter.minY - 1 + rng() * (batter.maxY - batter.minY + 2)
          } else if (edgeSide === 2) {
            plateX = (rng() * 2 - 1) * (PLATE_HALF_W + 1.5)
            plateY = batter.maxY + offset
          } else {
            plateX = (rng() * 2 - 1) * (PLATE_HALF_W + 1.5)
            plateY = batter.minY - offset
          }
        }
      } else {
        // Clear ball or meatball strike
        if (wantStrike) {
          plateX = (rng() * 2 - 1) * (PLATE_HALF_W - 3.6)
          plateY = zMidY + (rng() * 2 - 1) * Math.max(1.5, zHalfH - 3.6)
        } else {
          const offset = BALL_RADIUS + 3.2 + rng() * 3.8
          if (edgeSide === 0) {
            plateX = -PLATE_HALF_W - offset
            plateY = batter.minY + rng() * (batter.maxY - batter.minY)
          } else if (edgeSide === 1) {
            plateX = PLATE_HALF_W + offset
            plateY = batter.minY + rng() * (batter.maxY - batter.minY)
          } else if (edgeSide === 2) {
            plateX = (rng() * 2 - 1) * (PLATE_HALF_W + 2)
            plateY = batter.maxY + offset
          } else {
            plateX = (rng() * 2 - 1) * (PLATE_HALF_W + 2)
            plateY = Math.max(6, batter.minY - offset)
          }
        }
      }

      const ev = evaluateZone(plateX, plateY, batter.minY, batter.maxY)
      if (ev.isStrike === wantStrike) break
    }

    const ev = evaluateZone(plateX, plateY, batter.minY, batter.maxY)
    const countBallsBefore = balls
    const countStrikesBefore = strikes
    const outsBefore = outs

    let atBatOutcome: '' | 'K' | 'BB' = ''
    if (ev.isStrike) {
      strikes += 1
      if (strikes >= 3) {
        outs += 1
        atBatOutcome = 'K'
      }
    } else {
      balls += 1
      if (balls >= 4) {
        walks += 1
        atBatOutcome = 'BB'
      }
    }

    const releaseX = (pitcherHand === 'R' ? -17 : 17) + (rng() * 4 - 2)
    const releaseY = 67 + rng() * 6

    pitches.push({
      id: id++,
      isBoss,
      batterIdx: batter.idx,
      batterName: batter.name,
      batterHand: batter.hand,
      batterHeightIn: batter.height,
      pitcherHand,
      pitchType: arch.name,
      mph,
      color: arch.color,
      releaseX,
      releaseY,
      plateX,
      plateY,
      hBreak: arch.hBreak * handSign * (0.85 + rng() * 0.3),
      vBreak: arch.vBreak * (0.85 + rng() * 0.3),
      zoneMinY: batter.minY,
      zoneMaxY: batter.maxY,
      isStrike: ev.isStrike,
      edgeDist: ev.edgeDist,
      countBallsBefore,
      countStrikesBefore,
      outsBefore,
      countBallsAfter: atBatOutcome ? 0 : balls,
      countStrikesAfter: atBatOutcome ? 0 : strikes,
      outsAfter: outs,
      atBatOutcome,
    })

    if (atBatOutcome) {
      balls = 0
      strikes = 0
      if (outs < 3) {
        batterIdx += 1
        batter = makeBatter(batterIdx + 1)
      }
    }
  }

  return pitches
}

// 3D perspective camera behind home plate
const CAM_Y = 40
const CAM_Z = -10.5
const HORIZON_Y = 198
const FOCAL_PX_PER_IN = 86

function project3D(xIn: number, yIn: number, zFt: number) {
  const dz = Math.max(2.5, zFt - CAM_Z)
  const scale = FOCAL_PX_PER_IN / dz
  return {
    x: CW / 2 + xIn * scale,
    y: HORIZON_Y + (CAM_Y - yIn) * scale,
    scale,
  }
}

function ballPosAt(p: PitchSpec, t: number) {
  // t = 0 at release (z=55ft), t = 1 at front of plate (z=0ft), t > 1 into mitt (z=-3ft)
  const z = 55 * (1 - t)
  const curve = t * (1 - t * t) // peaks late around t=0.58, hits exact plateX/Y at t=1
  const x = p.releaseX + (p.plateX - p.releaseX) * t - p.hBreak * 1.45 * curve
  const y = p.releaseY + (p.plateY - p.releaseY) * t - p.vBreak * 1.45 * curve
  return { x, y, z }
}

// Crisp WebAudio synthesizer (mitt pop, good call, painted chime, wrong buzzer, boss sting)

// Agent face portraits for the ballpark: Fade bats, Skye pitches.
const FADE_FACE_SRC = '/agents/Fade_displayIcon.png'
const SKYE_FACE_SRC = '/agents/Skye_displayIcon.png'

function drawFacePortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  radius: number,
  ring: string,
  flip: boolean,
) {
  if (!img || !img.complete || img.naturalWidth === 0 || radius < 4) return
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.closePath()
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (flip) {
    ctx.translate(cx, cy)
    ctx.scale(-1, 1)
    ctx.translate(-cx, -cy)
  }
  const size = radius * 2
  const iw = img.naturalWidth
  const ih = img.naturalHeight
  const scale = Math.max(size / iw, size / ih) * 1.08
  const dw = iw * scale
  const dh = ih * scale
  ctx.drawImage(img, cx - dw / 2, cy - dh / 2 - radius * 0.04, dw, dh)
  ctx.restore()

  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.strokeStyle = ring
  ctx.lineWidth = Math.max(1.6, radius * 0.09)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, radius + ctx.lineWidth * 0.7, 0, Math.PI * 2)
  ctx.strokeStyle = 'rgba(8, 10, 18, 0.85)'
  ctx.lineWidth = Math.max(1, radius * 0.045)
  ctx.stroke()
  ctx.restore()
}

function createSfx() {
  let ctx: AudioContext | null = null
  const getCtx = () => {
    if (typeof window === 'undefined') return null
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    if (!ctx) ctx = new AC()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    return ctx
  }

  const playMittPop = (mph: number) => {
    const c = getCtx()
    if (!c) return
    const now = c.currentTime
    // Leather pop noise burst
    const len = Math.floor(c.sampleRate * 0.065)
    const buf = c.createBuffer(1, len, c.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22))
    }
    const noise = c.createBufferSource()
    noise.buffer = buf
    const filter = c.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = mph >= 95 ? 950 : 720
    filter.Q.value = 1.4
    const gain = c.createGain()
    gain.gain.setValueAtTime(mph >= 100 ? 0.55 : 0.38, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065)
    noise.connect(filter).connect(gain).connect(c.destination)
    noise.start(now)

    // Low leather thump
    const osc = c.createOscillator()
    const g2 = c.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(145, now)
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.06)
    g2.gain.setValueAtTime(0.32, now)
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.065)
    osc.connect(g2).connect(c.destination)
    osc.start(now)
    osc.stop(now + 0.07)
  }

  const playGood = (painted: boolean) => {
    const c = getCtx()
    if (!c) return
    const now = c.currentTime
    const freqs = painted ? [587.33, 880, 1174.66] : [523.25, 659.25]
    freqs.forEach((f, i) => {
      const osc = c.createOscillator()
      const g = c.createGain()
      osc.type = painted ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(f, now + i * 0.055)
      g.gain.setValueAtTime(0.16, now + i * 0.055)
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.18)
      osc.connect(g).connect(c.destination)
      osc.start(now + i * 0.055)
      osc.stop(now + i * 0.055 + 0.2)
    })
  }

  const playWrong = (blownK: boolean) => {
    const c = getCtx()
    if (!c) return
    const now = c.currentTime
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(blownK ? 165 : 195, now)
    osc.frequency.linearRampToValueAtTime(blownK ? 95 : 130, now + (blownK ? 0.34 : 0.2))
    g.gain.setValueAtTime(0.18, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + (blownK ? 0.36 : 0.22))
    osc.connect(g).connect(c.destination)
    osc.start(now)
    osc.stop(now + (blownK ? 0.38 : 0.24))
  }

  const playBoss = () => {
    const c = getCtx()
    if (!c) return
    const now = c.currentTime
    ;[220, 277.18, 329.63, 440].forEach((f, i) => {
      const osc = c.createOscillator()
      const g = c.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(f, now + i * 0.08)
      g.gain.setValueAtTime(0.12, now + i * 0.08)
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.28)
      osc.connect(g).connect(c.destination)
      osc.start(now + i * 0.08)
      osc.stop(now + i * 0.08 + 0.3)
    })
  }

  return { playMittPop, playGood, playWrong, playBoss }
}

function validBoardEntry(x: unknown): x is BoardEntry {
  if (!x || typeof x !== 'object') return false
  const e = x as Partial<BoardEntry>
  return typeof e.player === 'string' && typeof e.score === 'number' && typeof e.accuracy === 'number' && typeof e.avgSpeedMs === 'number'
}

async function fetchLeaderboard(): Promise<{ live: boolean; entries: BoardEntry[] }> {
  try {
    const res = await fetch('/api/ump-leaderboard', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; entries?: unknown }
      if (data && data.ok === true && Array.isArray(data.entries)) {
        return { live: true, entries: data.entries.filter(validBoardEntry) }
      }
    }
  } catch {}
  return { live: false, entries: [] }
}

interface StartedRun { token: string | null; dailyPractice: boolean }

const DAILY_PRACTICE_TEXT = 'Daily already played, practice run, no SC'

async function startServerRun(player: string, mode: GameMode): Promise<StartedRun> {
  try {
    const res = await fetch('/api/ump-leaderboard', {
      method: 'POST',
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify({ action: 'start_run', player, mode }),
    })
    if (!res.ok) return { token: null, dailyPractice: false }
    const data = (await res.json()) as { ok?: boolean; runToken?: unknown; dailyPractice?: unknown }
    const token = data && data.ok === true && typeof data.runToken === 'string' ? data.runToken : null
    return { token, dailyPractice: Boolean(token) && data.dailyPractice === true }
  } catch {
    return { token: null, dailyPractice: false }
  }
}

async function fetchDailyStatus(player: string): Promise<boolean | null> {
  try {
    const res = await fetch('/api/ump-leaderboard', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: JSON_HEADERS,
      body: JSON.stringify({ action: 'daily_status', player }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { ok?: boolean; played?: unknown }
    return data && data.ok === true ? data.played === true : null
  } catch {
    return null
  }
}

export function NormUmp() {
  const dateKey = useMemo(() => getNyDateKey(), [])
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sfxRef = useRef<ReturnType<typeof createSfx> | null>(null)
  if (!sfxRef.current) sfxRef.current = createSfx()
  const fadeFaceRef = useRef<HTMLImageElement | null>(null)
  const skyeFaceRef = useRef<HTMLImageElement | null>(null)

  const [mode, setMode] = useState<GameMode>('daily')
  const [phase, setPhase] = useState<Phase>('idle')
  const [pitches, setPitches] = useState<PitchSpec[]>(() => generateInning(hashSeed('stack-ump-daily-' + dateKey), false))
  const [pitchIndex, setPitchIndex] = useState(0)
  const [results, setResults] = useState<PitchResult[]>([])
  const [lastResult, setLastResult] = useState<PitchResult | null>(null)
  const [callRemainingMs, setCallRemainingMs] = useState(CALL_WINDOW_MS)
  const [inBoss, setInBoss] = useState(false)
  const [facedBoss, setFacedBoss] = useState(false)
  const [replayIdx, setReplayIdx] = useState<number | null>(null)

  const [muted, setMuted] = useState<boolean>(() => {
    try { return localStorage.getItem(MUTE_KEY) === '1' } catch { return false }
  })
  const [playerName, setPlayerName] = useState<string>(() => {
    try { return cleanName(localStorage.getItem(NAME_KEY) || '') || 'Norm' } catch { return 'Norm' }
  })
  const [nameInput, setNameInput] = useState<string>(() => {
    try { return cleanName(localStorage.getItem(NAME_KEY) || '') || 'Norm' } catch { return 'Norm' }
  })
  const [personalBest, setPersonalBest] = useState<number>(() => {
    try { return Number(localStorage.getItem(BEST_KEY) || '0') || 0 } catch { return 0 }
  })

  const [board, setBoard] = useState<BoardEntry[]>([])
  const [boardLive, setBoardLive] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [submitStatus, setSubmitStatus] = useState<string>('')
  const runTokenRef = useRef<string | null>(null)
  const runTokenJobRef = useRef<Promise<string | null> | null>(null)
  // Daily lock: true once today's official daily has been started by this player.
  const [dailyPlayed, setDailyPlayed] = useState(false)
  const [runDailyPractice, setRunDailyPractice] = useState(false)
  const [inningId, setInningId] = useState(0)

  // Animation refs for 60fps loop
  const phaseRef = useRef<Phase>(phase)
  phaseRef.current = phase
  const animStartRef = useRef<number>(0)
  const callStartRef = useRef<number>(0)
  const mittPopAtRef = useRef<number>(0)
  const currentPitchRef = useRef<PitchSpec | null>(null)
  const lastResultRef = useRef<PitchResult | null>(null)
  lastResultRef.current = lastResult
  const mutedRef = useRef<boolean>(muted)
  mutedRef.current = muted
  const replayPitchRef = useRef<PitchSpec | null>(null)

  const currentPitch = pitches[pitchIndex] ?? null
  currentPitchRef.current = currentPitch


  // Preload Fade (batter) + Skye (pitcher) portraits once so the canvas never flickers.
  useEffect(() => {
    const load = (src: string, slot: { current: HTMLImageElement | null }) => {
      const img = new Image()
      img.decoding = 'async'
      img.src = src
      slot.current = img
      if (img.decode) img.decode().catch(() => {})
    }
    load(FADE_FACE_SRC, fadeFaceRef)
    load(SKYE_FACE_SRC, skyeFaceRef)
  }, [])

  // Ask the server whether today's daily is already used (before starting).
  useEffect(() => {
    let active = true
    fetchDailyStatus(playerName).then((played) => {
      if (active && played !== null) setDailyPlayed(played)
    })
    return () => { active = false }
  }, [playerName, phase === 'idle' || phase === 'summary'])

  // Load live leaderboard on mount
  useEffect(() => {
    let active = true
    fetchLeaderboard().then((res) => {
      if (!active) return
      setBoardLive(res.live)
      if (res.entries.length) setBoard(res.entries)
    })
    return () => { active = false }
  }, [])

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev
      try { localStorage.setItem(MUTE_KEY, next ? '1' : '0') } catch {}
      return next
    })
  }

  const applyName = (raw: string) => {
    const cleaned = cleanName(raw)
    if (!cleaned) return
    setPlayerName(cleaned)
    setNameInput(cleaned)
    try { localStorage.setItem(NAME_KEY, cleaned) } catch {}
  }

  const totalScore = useMemo(() => results.reduce((s, r) => s + r.points, 0), [results])
  const correctCount = useMemo(() => results.filter((r) => r.correct).length, [results])
  const accuracy = results.length ? Math.round((correctCount / results.length) * 1000) / 10 : 0
  const avgSpeedMs = results.length ? Math.round(results.reduce((s, r) => s + r.speedMs, 0) / results.length) : 0

  const badge: '' | 'fire' | 'crown' = useMemo(() => {
    if (!facedBoss) return ''
    return results.length > 0 && correctCount === results.length ? 'crown' : 'fire'
  }, [facedBoss, results.length, correctCount])

  const beginInning = useCallback((nextMode: GameMode) => {
    const seed =
      nextMode === 'daily'
        ? hashSeed('stack-ump-daily-' + dateKey)
        : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
    const inning = generateInning(seed, false, 1)
    setMode(nextMode)
    setPitches(inning)
    setPitchIndex(0)
    setResults([])
    setLastResult(null)
    setInBoss(false)
    setFacedBoss(false)
    setReplayIdx(null)
    setSubmitStatus('')
    setCallRemainingMs(CALL_WINDOW_MS)
    runTokenRef.current = null
    setRunDailyPractice(nextMode === 'daily' && dailyPlayed)
    const started = startServerRun(playerName, nextMode)
    const job = started.then((r) => r.token)
    runTokenJobRef.current = job
    setInningId((n) => n + 1)
    started.then((r) => {
      if (runTokenJobRef.current === job && r.token) runTokenRef.current = r.token
      if (nextMode === 'daily') {
        setRunDailyPractice(r.dailyPractice)
        if (r.token) setDailyPlayed(true)
      }
    })
    animStartRef.current = performance.now()
    setPhase('windup')
  }, [dateKey, playerName, dailyPlayed])

  const startBossInning = useCallback(() => {
    const bossSeed = hashSeed('el-canon-' + (mode === 'daily' ? dateKey : String(Date.now())))
    const bossPitches = generateInning(bossSeed, true, results.length + 1)
    setPitches(bossPitches)
    setPitchIndex(0)
    setLastResult(null)
    setInBoss(true)
    setFacedBoss(true)
    setCallRemainingMs(CALL_WINDOW_MS)
    if (!mutedRef.current) sfxRef.current?.playBoss()
    animStartRef.current = performance.now()
    setPhase('windup')
  }, [mode, dateKey, results.length])

  const resolveCall = useCallback((choice: CallChoice | 'timeout') => {
    if (phaseRef.current !== 'calling') return
    const p = currentPitchRef.current
    if (!p) return
    const elapsed = choice === 'timeout' ? CALL_WINDOW_MS : Math.max(50, Math.min(CALL_WINDOW_MS, Math.round(performance.now() - callStartRef.current)))
    const isCorrect = choice !== 'timeout' && ((choice === 'strike') === p.isStrike)

    let points = 0
    let verdict: PitchResult['verdict'] = 'WRONG CALL'

    if (choice === 'timeout') {
      verdict = p.countStrikesBefore === 2 && p.isStrike ? 'BLOWN STRIKE 3! -150' : 'TIMEOUT'
      points = p.countStrikesBefore === 2 && p.isStrike ? -150 : 0
      if (!mutedRef.current) sfxRef.current?.playWrong(points < 0)
    } else if (isCorrect) {
      const base = p.edgeDist <= 1.0 ? 200 : p.edgeDist <= 3.0 ? 150 : 100
      const speedSec = elapsed / 1000
      const mult = speedSec <= 0.5 ? 1.0 : Math.max(0.4, 1.0 - ((speedSec - 0.5) / 4.5) * 0.6)
      points = Math.round(base * mult)
      verdict = p.edgeDist <= 1.0 ? 'PAINTED!' : 'GOOD CALL'
      if (!mutedRef.current) sfxRef.current?.playGood(p.edgeDist <= 1.0)
    } else {
      const blownK3 = p.countStrikesBefore === 2 && (p.isStrike || choice === 'strike')
      verdict = blownK3 ? 'BLOWN STRIKE 3! -150' : 'WRONG CALL'
      points = blownK3 ? -150 : 0
      if (!mutedRef.current) sfxRef.current?.playWrong(blownK3)
    }

    const res: PitchResult = {
      pitch: p,
      userCall: choice,
      correct: isCorrect,
      speedMs: elapsed,
      points,
      verdict,
    }
    setLastResult(res)
    setResults((prev) => [...prev, res])
    setPhase('reveal')
  }, [])

  const advanceNext = useCallback(() => {
    if (phaseRef.current !== 'reveal') return
    if (pitchIndex + 1 < pitches.length) {
      setPitchIndex((idx) => idx + 1)
      setLastResult(null)
      setCallRemainingMs(CALL_WINDOW_MS)
      animStartRef.current = performance.now()
      setPhase('windup')
    } else {
      // End of inning! Check if perfect regular inning -> unlock El Cañón!
      const allRight = results.length > 0 && results.every((r) => r.correct)
      if (!inBoss && allRight) {
        if (!mutedRef.current) sfxRef.current?.playBoss()
        setPhase('boss_intro')
      } else {
        setPhase('summary')
      }
    }
  }, [pitchIndex, pitches.length, results, inBoss])

  // Save personal best when summary opens
  useEffect(() => {
    if (phase !== 'summary') return
    if (totalScore > personalBest) {
      setPersonalBest(totalScore)
      try { localStorage.setItem(BEST_KEY, String(totalScore)) } catch {}
    }
  }, [phase, totalScore, personalBest])

  // Keyboard shortcuts: 1 = Ball, 2 = Strike, Space/Enter = Next Pitch / Start
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (phaseRef.current === 'calling') {
        if (e.key === '1' || e.key.toLowerCase() === 'b') {
          e.preventDefault()
          resolveCall('ball')
        } else if (e.key === '2' || e.key.toLowerCase() === 's') {
          e.preventDefault()
          resolveCall('strike')
        }
      } else if (phaseRef.current === 'reveal') {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          advanceNext()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [resolveCall, advanceNext])

  const startReplay = (idx: number) => {
    const item = results[idx]
    if (!item) return
    setReplayIdx(idx)
    replayPitchRef.current = item.pitch
    animStartRef.current = performance.now()
    setPhase('replay')
  }

  const submitScore = async () => {
    if (submitting || results.length < 9) return
    const cleaned = cleanName(nameInput)
    if (!cleaned) {
      setSubmitStatus('Enter a valid name (1-20 chars)')
      return
    }
    applyName(cleaned)
    setSubmitting(true)
    setSubmitStatus('')
    try {
      let token = runTokenRef.current
      if (!token && runTokenJobRef.current) token = await runTokenJobRef.current
      if (!token) {
        const started = await startServerRun(cleaned, mode)
        token = started.token
        runTokenRef.current = token
        if (mode === 'daily' && started.dailyPractice) setRunDailyPractice(true)
      }
      if (!token) {
        setSubmitStatus('Leaderboard offline — try again in a moment')
        setSubmitting(false)
        return
      }
      const res = await fetch('/api/ump-leaderboard', {
        method: 'POST',
        credentials: 'same-origin',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          action: 'submit_score',
          player: cleaned,
          runToken: token,
          finished: true,
          score: totalScore,
          pitches: results.length,
          correct: correctCount,
          avgSpeedMs,
          mode,
          badge,
          dateKey: mode === 'daily' ? dateKey : 'practice',
        }),
      })
      const data = (await res.json()) as { ok?: boolean; improved?: boolean; error?: string; entries?: unknown; dailyPractice?: boolean }
      if (res.ok && data.ok) {
        if (Array.isArray(data.entries)) setBoard(data.entries.filter(validBoardEntry))
        setSubmitStatus(data.dailyPractice ? DAILY_PRACTICE_TEXT + '. Not posted to the leaderboard.' : data.improved ? 'New personal best posted!' : 'Score logged (your higher PB stays #1)')
      } else {
        setSubmitStatus(data.error || 'Could not post score')
      }
    } catch {
      setSubmitStatus('Network error posting score')
    }
    setSubmitting(false)
  }

  // ---- 60 FPS Ballpark Canvas Renderer ----
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0

    const drawBallpark = (
      p: PitchSpec | null,
      windupProg: number,
      flightT: number | null,
      showZone: boolean,
      showBallSpot: boolean,
      isSlowMo: boolean,
      now: number,
    ) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (canvas.width !== CW * dpr || canvas.height !== CH * dpr) {
        canvas.width = CW * dpr
        canvas.height = CH * dpr
      }
      ctx.save()
      ctx.scale(dpr, dpr)

      const bossGlow = p?.isBoss || inBoss

      // 1. Twilight Night Sky
      const sky = ctx.createLinearGradient(0, 0, 0, HORIZON_Y + 20)
      sky.addColorStop(0, bossGlow ? '#16080d' : '#080a12')
      sky.addColorStop(0.55, bossGlow ? '#280d16' : '#111728')
      sky.addColorStop(1, bossGlow ? '#3a141c' : '#1c2338')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, CW, HORIZON_Y + 20)

      // Subtle stars
      ctx.fillStyle = 'rgba(255,255,255,0.28)'
      for (let i = 0; i < 24; i++) {
        const sx = ((i * 197 + 41) % (CW - 40)) + 20
        const sy = ((i * 83 + 17) % 95) + 10
        ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1.3, i % 3 === 0 ? 2 : 1.3)
      }

      // 2. Stadium Floodlight Towers + Glow Halos
      const towers = [145, 315, 645, 815]
      for (const tx of towers) {
        // Pole
        ctx.strokeStyle = '#1f2536'
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.moveTo(tx, 165)
        ctx.lineTo(tx, 58)
        ctx.stroke()
        // Light bank
        ctx.fillStyle = '#e5ebf7'
        ctx.fillRect(tx - 18, 48, 36, 13)
        // Radial halo
        const halo = ctx.createRadialGradient(tx, 54, 4, tx, 54, 96)
        halo.addColorStop(0, bossGlow ? 'rgba(255, 195, 110, 0.34)' : 'rgba(230, 240, 255, 0.3)')
        halo.addColorStop(0.5, bossGlow ? 'rgba(255, 70, 85, 0.08)' : 'rgba(180, 205, 255, 0.08)')
        halo.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = halo
        ctx.fillRect(tx - 96, 0, 192, 160)
      }

      // 3. Outfield Stands & Dark Crimson/Gold Scoreboard Wall
      ctx.fillStyle = '#0e111b'
      ctx.fillRect(0, 128, CW, 72)
      // Outfield fence
      ctx.fillStyle = '#131823'
      ctx.fillRect(0, 166, CW, 34)
      ctx.fillStyle = bossGlow ? '#ff4655' : '#c89b3c'
      ctx.fillRect(0, 166, CW, 3)

      // Centerfield scoreboard
      ctx.fillStyle = '#090b10'
      ctx.strokeStyle = bossGlow ? 'rgba(255, 70, 85, 0.7)' : 'rgba(255, 215, 60, 0.45)'
      ctx.lineWidth = 2
      ctx.fillRect(CW / 2 - 125, 92, 250, 62)
      ctx.strokeRect(CW / 2 - 125, 92, 250, 62)
      ctx.fillStyle = bossGlow ? '#ff4655' : '#ffd73c'
      ctx.font = '700 13px "Barlow Condensed", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(bossGlow ? '🔥 EL CAÑÓN BOSS INNING 🔥' : 'THE STACK FIELD · HOME PLATE', CW / 2, 114)
      ctx.fillStyle = '#cbd5e1'
      ctx.font = '600 12px "Barlow Condensed", sans-serif'
      ctx.fillText(
        p ? `BATTER: ${p.batterName.toUpperCase()} (${p.batterHand}HB · ${formatHeight(p.batterHeightIn)})` : 'ABS BALL-STRIKE CHALLENGE',
        CW / 2,
        136,
      )

      // 4. Turf & Mowed Grass Stripes
      const fieldGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, CH)
      fieldGrad.addColorStop(0, '#123121')
      fieldGrad.addColorStop(0.5, '#173e29')
      fieldGrad.addColorStop(1, '#10291c')
      ctx.fillStyle = fieldGrad
      ctx.fillRect(0, HORIZON_Y, CW, CH - HORIZON_Y)

      // Perspective grass stripes
      ctx.fillStyle = 'rgba(255,255,255,0.032)'
      for (let i = -5; i <= 5; i += 2) {
        const topX1 = CW / 2 + i * 68
        const topX2 = CW / 2 + (i + 1) * 68
        const botX1 = CW / 2 + i * 195
        const botX2 = CW / 2 + (i + 1) * 195
        ctx.beginPath()
        ctx.moveTo(topX1, HORIZON_Y)
        ctx.lineTo(topX2, HORIZON_Y)
        ctx.lineTo(botX2, CH)
        ctx.lineTo(botX1, CH)
        ctx.closePath()
        ctx.fill()
      }

      // 5. Infield Dirt Arc & Home Plate Dirt Circle
      const dirtMound = project3D(0, 0, 60.5)
      // Mound dirt oval
      ctx.fillStyle = '#6c4d35'
      ctx.beginPath()
      ctx.ellipse(dirtMound.x, dirtMound.y + 4, 58, 12, 0, 0, Math.PI * 2)
      ctx.fill()
      // Pitcher's rubber
      ctx.fillStyle = '#f8fafc'
      ctx.fillRect(dirtMound.x - 11, dirtMound.y + 1, 22, 3)

      // Home plate dirt circle (foreground)
      const plateCenter = project3D(0, 0, 0)
      const homeDirt = ctx.createRadialGradient(plateCenter.x, plateCenter.y + 10, 40, plateCenter.x, plateCenter.y + 20, 340)
      homeDirt.addColorStop(0, '#6a4b34')
      homeDirt.addColorStop(0.7, '#513726')
      homeDirt.addColorStop(1, 'rgba(81, 55, 38, 0)')
      ctx.fillStyle = homeDirt
      ctx.beginPath()
      ctx.ellipse(plateCenter.x, plateCenter.y + 14, 340, 120, 0, 0, Math.PI * 2)
      ctx.fill()

      // Foul lines
      const flLeftNear = project3D(-14, 0, -2)
      const flLeftFar = project3D(-380, 0, 180)
      const flRightNear = project3D(14, 0, -2)
      const flRightFar = project3D(380, 0, 180)
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(flLeftNear.x, flLeftNear.y)
      ctx.lineTo(flLeftFar.x, flLeftFar.y)
      ctx.moveTo(flRightNear.x, flRightNear.y)
      ctx.lineTo(flRightFar.x, flRightFar.y)
      ctx.stroke()

      // Batter's boxes (subtle chalk lines)
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.28)'
      ctx.lineWidth = 2
      for (const side of [-1, 1]) {
        const b1 = project3D(side * 14.5, 0, 3)
        const b2 = project3D(side * 46, 0, 3)
        const b3 = project3D(side * 46, 0, -3.5)
        const b4 = project3D(side * 14.5, 0, -3.5)
        ctx.beginPath()
        ctx.moveTo(b1.x, b1.y)
        ctx.lineTo(b2.x, b2.y)
        ctx.lineTo(b3.x, b3.y)
        ctx.lineTo(b4.x, b4.y)
        ctx.closePath()
        ctx.stroke()
      }

      // 6. Home Plate Pentagon
      const hpFL = project3D(-8.5, 0, 0.3)
      const hpFR = project3D(8.5, 0, 0.3)
      const hpMR = project3D(8.5, 0, -0.5)
      const hpTip = project3D(0, 0, -1.25)
      const hpML = project3D(-8.5, 0, -0.5)
      ctx.fillStyle = '#f8fafc'
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(hpFL.x, hpFL.y)
      ctx.lineTo(hpFR.x, hpFR.y)
      ctx.lineTo(hpMR.x, hpMR.y)
      ctx.lineTo(hpTip.x, hpTip.y)
      ctx.lineTo(hpML.x, hpML.y)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // 7. Pitcher Silhouette on Mound (with windup & release)
      const pHand: Hand = p?.pitcherHand ?? 'R'
      const pFoot = project3D(0, 2, 60.5)
      const pScale = pFoot.scale
      const armSide = pHand === 'R' ? -1 : 1
      ctx.save()
      ctx.translate(pFoot.x, pFoot.y)
      const stride = windupProg > 0.5 ? (windupProg - 0.5) * 2 : 0
      const legKick = windupProg > 0.1 && windupProg < 0.7 ? Math.sin(((windupProg - 0.1) / 0.6) * Math.PI) : 0
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      ctx.beginPath()
      ctx.ellipse(0, 2, 22, 5, 0, 0, Math.PI * 2)
      ctx.fill()
      // Jersey & pants
      ctx.fillStyle = bossGlow ? '#2b090f' : '#161d2e'
      ctx.strokeStyle = bossGlow ? '#ff4655' : '#94a3b8'
      ctx.lineWidth = 1.6
      // Legs
      ctx.beginPath()
      ctx.moveTo(-6, -34 * pScale)
      ctx.lineTo(-10 - stride * 8, 0)
      ctx.moveTo(6, -34 * pScale)
      ctx.lineTo(10 + stride * 4, -legKick * 16)
      ctx.stroke()
      // Torso
      ctx.beginPath()
      ctx.roundRect(-11, -60 * pScale, 22, 28 * pScale, 5)
      ctx.fill()
      ctx.stroke()
      // Head + Cap (Skye portrait sits on the head, enlarged so she reads on the mound)
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.arc(0, -68 * pScale, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = bossGlow ? '#ff4655' : '#c89b3c'
      ctx.fillRect(-8, -74 * pScale, 16, 4)
      {
        const skyeR = 22
        const skyeY = -68 * pScale - 2
        if (bossGlow) {
          const aura = ctx.createRadialGradient(0, skyeY, skyeR * 0.4, 0, skyeY, skyeR * 1.85)
          aura.addColorStop(0, 'rgba(255, 120, 40, 0.55)')
          aura.addColorStop(0.55, 'rgba(255, 70, 85, 0.28)')
          aura.addColorStop(1, 'rgba(255, 70, 85, 0)')
          ctx.fillStyle = aura
          ctx.beginPath()
          ctx.arc(0, skyeY, skyeR * 1.85, 0, Math.PI * 2)
          ctx.fill()
        }
        drawFacePortrait(ctx, skyeFaceRef.current, 0, skyeY, skyeR, bossGlow ? '#ff7a3d' : '#ffd73c', false)
      }
      // Throwing arm
      const armAngle = windupProg > 0 ? -0.6 + windupProg * 2.2 : 0.4
      ctx.strokeStyle = bossGlow ? '#ff4655' : '#e2e8f0'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(armSide * 10, -54 * pScale)
      ctx.lineTo(armSide * (14 + Math.cos(armAngle) * 14), -54 * pScale - Math.sin(armAngle) * 16)
      ctx.stroke()
      ctx.restore()

      // 8. Batter Silhouette (lefty/righty + accurate height for ABS zone)
      if (p) {
        const bSide = p.batterHand === 'R' ? -1 : 1 // RHB stands on umpire's left (-x)
        const bBase = project3D(bSide * 28, 0, 0.2)
        const bHead = project3D(bSide * 28, p.batterHeightIn, 0.2)
        const bH = bBase.y - bHead.y
        const breathe = Math.sin(now / 520) * 2.2
        ctx.save()
        ctx.fillStyle = 'rgba(10, 13, 22, 0.88)'
        ctx.strokeStyle = 'rgba(255, 215, 60, 0.22)'
        ctx.lineWidth = 2
        // Shadow
        ctx.beginPath()
        ctx.ellipse(bBase.x, bBase.y + 4, 48, 11, 0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(0,0,0,0.4)'
        ctx.fill()
        ctx.fillStyle = 'rgba(12, 16, 26, 0.92)'
        // Legs
        ctx.beginPath()
        ctx.moveTo(bBase.x - 16, bBase.y)
        ctx.lineTo(bBase.x - 10, bBase.y - bH * 0.46)
        ctx.lineTo(bBase.x + 12, bBase.y - bH * 0.46)
        ctx.lineTo(bBase.x + 22, bBase.y)
        ctx.lineTo(bBase.x + 8, bBase.y)
        ctx.lineTo(bBase.x + 1, bBase.y - bH * 0.34)
        ctx.lineTo(bBase.x - 6, bBase.y)
        ctx.closePath()
        ctx.fill()
        // Torso
        ctx.beginPath()
        ctx.roundRect(bBase.x - 24, bHead.y + bH * 0.16 + breathe, 48, bH * 0.38, 14)
        ctx.fill()
        ctx.stroke()
        // Helmet
        ctx.beginPath()
        ctx.arc(bBase.x, bHead.y + bH * 0.09 + breathe, bH * 0.082, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        // Bat held over shoulder
        const batStartX = bBase.x - bSide * 18
        const batStartY = bHead.y + bH * 0.24 + breathe
        ctx.strokeStyle = '#d4a359'
        ctx.lineWidth = 6
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(batStartX, batStartY)
        ctx.lineTo(batStartX + bSide * 34, batStartY - bH * 0.22)
        ctx.stroke()
        // Fade's face on the batter. The geometric helmet sits above the canvas,
        // so the portrait is pinned to the visible top of the batter and mirrored
        // so she looks in toward the plate from either box.
        {
          const faceR = 40
          const rawY = bHead.y + bH * 0.09 + breathe
          const faceY = Math.max(214, Math.min(CH - faceR - 10, rawY))
          const flipFade = bSide > 0
          drawFacePortrait(ctx, fadeFaceRef.current, bBase.x, faceY, faceR, '#c4b5fd', flipFade)
        }
        ctx.restore()
      }

      // 9. Catcher Silhouette & Mitt (tracks pitch into catch spot)
      const mittWorldX = p && flightT !== null ? p.plateX * Math.min(1, flightT * 1.15) : p && showBallSpot ? p.plateX : 0
      const mittWorldY = p && flightT !== null ? 24 + (p.plateY - 24) * Math.min(1, flightT * 1.15) : p && showBallSpot ? p.plateY : 26
      const mittScreen = project3D(mittWorldX, mittWorldY, -2.5)

      ctx.save()
      // Catcher crouched shoulders behind plate (subtle translucent foreground so zone stays clear)
      const cCenter = project3D(mittWorldX * 0.35, 16, -3.5)
      ctx.fillStyle = 'rgba(14, 18, 28, 0.52)'
      ctx.beginPath()
      ctx.ellipse(cCenter.x, CH - 12, 118, 84, 0, Math.PI, Math.PI * 2)
      ctx.fill()
      // Catcher's mitt
      ctx.fillStyle = '#3b2416'
      ctx.strokeStyle = '#8b5a34'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(mittScreen.x, mittScreen.y, 26, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.strokeStyle = 'rgba(212, 163, 89, 0.55)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(mittScreen.x, mittScreen.y, 16, 0.2, Math.PI * 1.8)
      ctx.stroke()
      // Mitt pop ring
      if (mittPopAtRef.current > 0) {
        const dt = now - mittPopAtRef.current
        if (dt >= 0 && dt < 320) {
          const prog = dt / 320
          ctx.strokeStyle = `rgba(255, 215, 60, ${(1 - prog) * 0.85})`
          ctx.lineWidth = 3
          ctx.beginPath()
          ctx.arc(mittScreen.x, mittScreen.y, 24 + prog * 34, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
      ctx.restore()

      // 10. ABS Strike Zone Overlay (only shown during reveal / replay / idle preview)
      if (p && showZone) {
        const zTL = project3D(-PLATE_HALF_W, p.zoneMaxY, 0)
        const zBR = project3D(PLATE_HALF_W, p.zoneMinY, 0)
        const zw = zBR.x - zTL.x
        const zh = zBR.y - zTL.y

        ctx.save()
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)'
        ctx.fillRect(zTL.x, zTL.y, zw, zh)

        // Inner 3x3 grid lines
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.22)'
        ctx.lineWidth = 1
        for (let k = 1; k <= 2; k++) {
          ctx.beginPath()
          ctx.moveTo(zTL.x + (zw * k) / 3, zTL.y)
          ctx.lineTo(zTL.x + (zw * k) / 3, zBR.y)
          ctx.moveTo(zTL.x, zTL.y + (zh * k) / 3)
          ctx.lineTo(zBR.x, zTL.y + (zh * k) / 3)
          ctx.stroke()
        }

        // Crisp ABS outer border
        ctx.strokeStyle = '#f8fafc'
        ctx.lineWidth = 2.6
        ctx.strokeRect(zTL.x, zTL.y, zw, zh)

        // Corner ticks
        ctx.fillStyle = '#ffd73c'
        ctx.font = '700 11px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'left'
        ctx.fillText('ABS ZONE · 17"', zTL.x + 2, zTL.y - 6)
        ctx.restore()
      }

      // 11. Pitch Flight + Colored Tracer
      if (p && flightT !== null && flightT >= 0 && flightT <= 1.08) {
        const steps = 16
        const trailSpan = 0.26
        ctx.save()
        for (let i = 0; i < steps; i++) {
          const t0 = Math.max(0, flightT - trailSpan * (1 - i / steps))
          const t1 = Math.max(0, flightT - trailSpan * (1 - (i + 1) / steps))
          if (t1 <= t0) continue
          const p0 = ballPosAt(p, t0)
          const p1 = ballPosAt(p, t1)
          const s0 = project3D(p0.x, p0.y, p0.z)
          const s1 = project3D(p1.x, p1.y, p1.z)
          const alpha = ((i + 1) / steps) * 0.62
          ctx.strokeStyle = p.color
          ctx.globalAlpha = alpha
          ctx.lineWidth = Math.max(1.5, BALL_RADIUS * s1.scale * 1.15 * ((i + 1) / steps))
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(s0.x, s0.y)
          ctx.lineTo(s1.x, s1.y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1

        // Baseball itself
        const cur = ballPosAt(p, flightT)
        const sp = project3D(cur.x, cur.y, cur.z)
        const r = Math.max(2.6, BALL_RADIUS * sp.scale)
        const bGrad = ctx.createRadialGradient(sp.x - r * 0.3, sp.y - r * 0.3, r * 0.1, sp.x, sp.y, r)
        bGrad.addColorStop(0, '#ffffff')
        bGrad.addColorStop(0.75, '#e2e8f0')
        bGrad.addColorStop(1, '#94a3b8')
        ctx.fillStyle = bGrad
        ctx.beginPath()
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2)
        ctx.fill()

        // Spinning red seams
        if (r > 4.5) {
          ctx.strokeStyle = '#e11d48'
          ctx.lineWidth = Math.max(1, r * 0.13)
          const rot = flightT * 14
          ctx.beginPath()
          ctx.arc(sp.x - r * 0.45 * Math.cos(rot), sp.y, r * 0.65, -0.7, 0.7)
          ctx.stroke()
          ctx.beginPath()
          ctx.arc(sp.x + r * 0.45 * Math.cos(rot), sp.y, r * 0.65, Math.PI - 0.7, Math.PI + 0.7)
          ctx.stroke()
        }
        ctx.restore()
      }

      // 12. Exact Ball Cross-Section at Plate on Reveal / Replay
      if (p && showBallSpot) {
        const sp = project3D(p.plateX, p.plateY, 0)
        const r = BALL_RADIUS * sp.scale
        ctx.save()
        // Outer glow matching true call
        ctx.shadowColor = p.isStrike ? '#ff4655' : '#38bdf8'
        ctx.shadowBlur = 14
        ctx.fillStyle = p.isStrike ? 'rgba(255, 70, 85, 0.92)' : 'rgba(56, 189, 248, 0.92)'
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.shadowBlur = 0
        // Center dot
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(sp.x, sp.y, 2.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      if (isSlowMo) {
        ctx.save()
        ctx.fillStyle = 'rgba(9, 11, 16, 0.78)'
        ctx.strokeStyle = '#ffd73c'
        ctx.lineWidth = 1.5
        ctx.fillRect(16, 16, 152, 30)
        ctx.strokeRect(16, 16, 152, 30)
        ctx.fillStyle = '#ffd73c'
        ctx.font = '700 14px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'left'
        ctx.fillText('▶ SLOW-MO REPLAY (0.35×)', 26, 36)
        ctx.restore()
      }

      ctx.restore()
    }

    const tick = (now: number) => {
      const ph = phaseRef.current
      const p = ph === 'replay' ? replayPitchRef.current : currentPitchRef.current

      if (ph === 'windup' && p) {
        const dt = now - animStartRef.current
        const windupDur = 680
        if (dt >= windupDur) {
          animStartRef.current = now
          setPhase('flight')
          drawBallpark(p, 1, 0, false, false, false, now)
        } else {
          drawBallpark(p, dt / windupDur, null, false, false, false, now)
        }
      } else if (ph === 'flight' && p) {
        // ~0.42s for 96 mph fastball, slightly slower for offspeed
        const flightDur = Math.round((40.3 / p.mph) * 1000)
        const dt = now - animStartRef.current
        const t = dt / flightDur
        if (t >= 1.06) {
          mittPopAtRef.current = now
          if (!mutedRef.current) sfxRef.current?.playMittPop(p.mph)
          callStartRef.current = now
          setCallRemainingMs(CALL_WINDOW_MS)
          setPhase('calling')
          drawBallpark(p, 1, null, false, false, false, now)
        } else {
          drawBallpark(p, 1, t, false, false, false, now)
        }
      } else if (ph === 'calling' && p) {
        const elapsed = now - callStartRef.current
        const rem = Math.max(0, CALL_WINDOW_MS - elapsed)
        setCallRemainingMs(rem)
        drawBallpark(p, 1, null, false, false, false, now)
        if (rem <= 0) {
          resolveCall('timeout')
        }
      } else if (ph === 'reveal' && p) {
        drawBallpark(p, 1, null, true, true, false, now)
      } else if (ph === 'replay' && p) {
        const slowDur = Math.round(((40.3 / p.mph) * 1000) / 0.35)
        const dt = now - animStartRef.current
        const t = dt / slowDur
        if (t <= 1.06) {
          drawBallpark(p, 1, t, true, t >= 0.98, true, now)
        } else if (t <= 2.3) {
          drawBallpark(p, 1, null, true, true, true, now)
        } else {
          setPhase('summary')
          drawBallpark(p, 1, null, true, true, false, now)
        }
      } else {
        drawBallpark(p, 0, null, ph === 'idle', false, false, now)
      }

      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [inBoss, resolveCall])

  // Active count display
  const activeBalls =
    phase === 'reveal' && currentPitch ? currentPitch.countBallsAfter : currentPitch ? currentPitch.countBallsBefore : 0
  const activeStrikes =
    phase === 'reveal' && currentPitch ? currentPitch.countStrikesAfter : currentPitch ? currentPitch.countStrikesBefore : 0
  const activeOuts =
    phase === 'reveal' && currentPitch ? currentPitch.outsAfter : currentPitch ? currentPitch.outsBefore : 0

  return (
    <div className="ump-page" data-testid="norm-ump">
      <div className="ump-hud">
        <div>
          <div className="kicker">Norm&apos;s Profile Arcade · Behind Home Plate</div>
          <h2>C&apos;MON CLUMP! {inBoss ? '🔥' : '⚾'}</h2>
        </div>
        <div className="ump-hud-right">
          <div className="ump-chips">
            <div className="ump-chip ump-chip-gold">
              <span>SCORE</span>
              <b data-testid="ump-score">{totalScore.toLocaleString()}</b>
            </div>
            <div className="ump-chip">
              <span>ACC</span>
              <b>{results.length ? `${accuracy.toFixed(0)}%` : '—'}</b>
            </div>
            <div className="ump-chip">
              <span>BEST</span>
              <b>{personalBest.toLocaleString()}</b>
            </div>
          </div>
          <div className="ump-header-actions">
            <button type="button" className="ghost ump-sfx-btn" onClick={toggleMute} aria-label={muted ? 'Unmute sound' : 'Mute sound'}>
              {muted ? '🔇 Muted' : '🔊 SFX'}
            </button>
            <a
              className="ghost sf-ftw"
              href={CMON_UMP_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="ump-external-link"
            >
              Play cmonump.com ↗
            </a>
          </div>
        </div>
      </div>

      <ArcadeCashBar game="ump" />

      {runDailyPractice && mode === 'daily' && phase !== 'idle' && phase !== 'summary' && phase !== 'replay' && (
        <div className="ump-daily-practice" data-testid="ump-daily-practice-live" role="status">Daily already played, practice run, no SC</div>
      )}

      {/* Mode bar + live count bug */}
      <div className="ump-topbar">
        <div className="ump-mode-btns">
          <button
            type="button"
            className={`ump-mode-btn ${mode === 'daily' ? 'active' : ''}`}
            onClick={() => beginInning('daily')}
            data-testid="ump-start-daily"
          >
            📅 Daily Inning ({dateKey}){dailyPlayed ? ' · Practice' : ''}
          </button>
          <button
            type="button"
            className={`ump-mode-btn ${mode === 'practice' ? 'active' : ''}`}
            onClick={() => beginInning('practice')}
            data-testid="ump-start-practice"
          >
            ⚾ Practice Inning
          </button>
        </div>

        <div className="ump-scorebug" aria-label="Inning count">
          <div className="ump-bug-group">
            <span>B</span>
            {[0, 1, 2, 3].map((i) => (
              <i key={i} className={`ump-dot ball ${i < activeBalls ? 'on' : ''}`} />
            ))}
          </div>
          <div className="ump-bug-group">
            <span>S</span>
            {[0, 1, 2].map((i) => (
              <i key={i} className={`ump-dot strike ${i < activeStrikes ? 'on' : ''}`} />
            ))}
          </div>
          <div className="ump-bug-group">
            <span>O</span>
            {[0, 1, 2].map((i) => (
              <i key={i} className={`ump-dot out ${i < activeOuts ? 'on' : ''}`} />
            ))}
          </div>
          <div className="ump-bug-pitch">
            Pitch <b>{Math.min(pitchIndex + 1, pitches.length)}</b>/{pitches.length}
          </div>
        </div>
      </div>

      <div className="ump-layout">
        {/* Main Ballpark Stage */}
        <div className="ump-main">
          <div className="ump-stage">
            <canvas ref={canvasRef} className="ump-canvas" data-testid="ump-canvas" />

            {/* Start Overlay */}
            {phase === 'idle' && (
              <div className="ump-overlay" data-testid="ump-idle-overlay">
                <div className="ump-card">
                  <span className="ann-badge">{dailyPlayed ? 'DAILY PRACTICE' : mode === 'daily' ? `DAILY SEED · ${dateKey}` : 'PRACTICE MODE'}</span>
                  {dailyPlayed && (
                    <p className="ump-daily-practice" data-testid="ump-daily-practice-note" role="status">{DAILY_PRACTICE_TEXT}. Replays of today&apos;s daily are practice only until midnight ET.</p>
                  )}
                  <h3>STEP BEHIND THE PLATE</h3>
                  <p>
                    Read the pitch break from mound to mitt, then call <strong>BALL (1)</strong> or <strong>STRIKE (2)</strong> before the 5.0s clock expires.
                    Call 100% right to unlock <strong>EL CAÑÓN 🔥</strong>.
                  </p>
                  <div className="ump-scoring-legend">
                    <span>Painted ≤1&quot; = <b>200</b></span>
                    <span>Close ≤3&quot; = <b>150</b></span>
                    <span>Clear &gt;3&quot; = <b>100</b></span>
                    <span className="danger">Blown K3 = <b>-150</b></span>
                  </div>
                  <div className="ump-card-actions">
                    <button type="button" className="ump-btn ump-btn-primary" onClick={() => beginInning('daily')} data-testid="ump-play-btn">
                      {dailyPlayed ? 'Practice Daily Inning' : 'Start Daily Inning'}
                    </button>
                    <button type="button" className="ump-btn" onClick={() => beginInning('practice')}>
                      Practice Inning
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Boss Intro Overlay */}
            {phase === 'boss_intro' && (
              <div className="ump-overlay" data-testid="ump-boss-overlay">
                <div className="ump-card ump-card-boss">
                  <span className="ann-badge">100% PERFECT INNING · BOSS UNLOCKED</span>
                  <h3>🔥 EL CAÑÓN ENTERS 🔥</h3>
                  <p>
                    You didn&apos;t miss a single call! Step back in against <strong>El Cañón</strong> — 105 mph heaters, nasty splitters, and wipeout sweepers.
                    His points stack onto your total!
                  </p>
                  <div className="ump-card-actions">
                    <button type="button" className="ump-btn ump-btn-primary" onClick={startBossInning}>
                      Face El Cañón 🔥
                    </button>
                    <button type="button" className="ump-btn" onClick={() => setPhase('summary')}>
                      Bank Score Now
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Call Reveal Banner */}
            {phase === 'reveal' && lastResult && (
              <div className={`ump-reveal ${lastResult.correct ? 'ok' : 'bad'}`} data-testid="ump-reveal">
                <div className="ump-reveal-top">
                  <strong>{lastResult.verdict}</strong>
                  <span className={`ump-pts ${lastResult.points > 0 ? 'pos' : lastResult.points < 0 ? 'neg' : ''}`}>
                    {lastResult.points > 0 ? `+${lastResult.points}` : lastResult.points}
                  </span>
                </div>
                <div className="ump-reveal-meta">
                  <span>{lastResult.pitch.pitchType} · <b>{lastResult.pitch.mph.toFixed(1)} mph</b></span>
                  <span>
                    True: <b>{lastResult.pitch.isStrike ? 'STRIKE' : 'BALL'}</b> ({lastResult.pitch.edgeDist.toFixed(2)}&quot; {lastResult.pitch.isStrike ? 'inside' : 'outside'})
                  </span>
                  <span>Speed: <b>{(lastResult.speedMs / 1000).toFixed(2)}s</b></span>
                  {lastResult.pitch.atBatOutcome && (
                    <span className="ump-ab-tag">
                      {lastResult.pitch.atBatOutcome === 'K' ? 'STRIKEOUT (OUT!)' : 'WALK (BB)'}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Call Controls below canvas */}
          <div className="ump-controls">
            {phase === 'calling' && (
              <div className="ump-timer-wrap">
                <div className="ump-timer-bar" style={{ width: `${(callRemainingMs / CALL_WINDOW_MS) * 100}%` }} />
                <span className="ump-timer-label">{(callRemainingMs / 1000).toFixed(1)}s</span>
              </div>
            )}

            <div className="ump-call-row">
              <button
                type="button"
                className="ump-call-btn ump-call-ball"
                disabled={phase !== 'calling'}
                onClick={() => resolveCall('ball')}
                data-testid="ump-call-ball"
              >
                <kbd>1</kbd> BALL
              </button>
              <button
                type="button"
                className="ump-call-btn ump-call-strike"
                disabled={phase !== 'calling'}
                onClick={() => resolveCall('strike')}
                data-testid="ump-call-strike"
              >
                <kbd>2</kbd> STRIKE
              </button>
              {phase === 'reveal' && (
                <button
                  type="button"
                  className="ump-call-btn ump-call-next"
                  onClick={advanceNext}
                  data-testid="ump-next-pitch"
                >
                  {pitchIndex + 1 < pitches.length ? 'NEXT PITCH →' : 'FINISH INNING →'}
                </button>
              )}
            </div>
          </div>

          {/* Post-Inning Zone Summary Card */}
          {(phase === 'summary' || phase === 'replay') && results.length > 0 && (
            <section className="ump-summary" data-testid="ump-summary">
              <div className="ump-summary-head">
                <div>
                  <div className="kicker">
                    {runDailyPractice ? `Daily Practice · ${dateKey}` : mode === 'daily' ? `Daily Inning · ${dateKey}` : 'Practice Inning'} {badge === 'crown' ? '· 👑 PERFECT BOTH' : badge === 'fire' ? '· 🔥 FACED EL CAÑÓN' : ''}
                  </div>
                  <h3>INNING SCORECARD</h3>
                </div>
                <div className="ump-summary-stats">
                  <div><span>TOTAL</span><b>{totalScore.toLocaleString()}</b></div>
                  <div><span>ACCURACY</span><b>{accuracy.toFixed(1)}% ({correctCount}/{results.length})</b></div>
                  <div><span>AVG SPEED</span><b>{(avgSpeedMs / 1000).toFixed(2)}s</b></div>
                </div>
              </div>

              <div className="ump-summary-grid">
                {/* Plotted Strike Zone SVG (click any pitch to slow-mo replay!) */}
                <div className="ump-zone-plot">
                  <div className="ump-plot-caption">Click any pitch to watch 0.35× Slow-Mo Replay</div>
                  <svg viewBox="-17 -15 34 34" className="ump-zone-svg" role="img" aria-label="Inning pitch zone plot">
                    {/* Outer shadow box */}
                    <rect x="-17" y="-15" width="34" height="34" fill="#0b101b" />
                    {/* Normalized ABS Strike Zone (-8.5 to +8.5 X, -9.5 to +9.5 Y) */}
                    <rect x="-8.5" y="-9.5" width="17" height="19" fill="rgba(255,255,255,0.04)" stroke="#f8fafc" strokeWidth="0.45" />
                    <line x1="-2.83" y1="-9.5" x2="-2.83" y2="9.5" stroke="rgba(255,255,255,0.16)" strokeWidth="0.2" />
                    <line x1="2.83" y1="-9.5" x2="2.83" y2="9.5" stroke="rgba(255,255,255,0.16)" strokeWidth="0.2" />
                    <line x1="-8.5" y1="-3.16" x2="8.5" y2="-3.16" stroke="rgba(255,255,255,0.16)" strokeWidth="0.2" />
                    <line x1="-8.5" y1="3.16" x2="8.5" y2="3.16" stroke="rgba(255,255,255,0.16)" strokeWidth="0.2" />
                    {/* Home plate icon at bottom */}
                    <polygon points="-8.5,14.5 8.5,14.5 8.5,16 0,18 -8.5,16" fill="rgba(248,250,252,0.35)" />
                    {results.map((r, i) => {
                      const zMid = (r.pitch.zoneMinY + r.pitch.zoneMaxY) / 2
                      const zHalf = (r.pitch.zoneMaxY - r.pitch.zoneMinY) / 2
                      const normY = -((r.pitch.plateY - zMid) / zHalf) * 9.5
                      const cx = Math.max(-15.5, Math.min(15.5, r.pitch.plateX))
                      const cy = Math.max(-13.5, Math.min(13.5, normY))
                      const active = replayIdx === i && phase === 'replay'
                      return (
                        <g
                          key={r.pitch.id}
                          className="ump-plot-dot"
                          onClick={() => startReplay(i)}
                        >
                          <circle
                            cx={cx}
                            cy={cy}
                            r={active ? 1.85 : 1.45}
                            fill={r.correct ? '#22c55e' : '#ff4655'}
                            stroke={active ? '#ffd73c' : '#ffffff'}
                            strokeWidth={active ? 0.55 : 0.28}
                          />
                          <text x={cx} y={cy + 0.52} textAnchor="middle" fontSize="1.45" fontWeight="700" fill="#090b10">
                            {i + 1}
                          </text>
                        </g>
                      )
                    })}
                  </svg>
                </div>

                {/* Submit to Leaderboard + Pitch Log */}
                <div className="ump-summary-side">
                  {runDailyPractice && (
                    <div className="ump-daily-practice" data-testid="ump-daily-practice-result" role="status">{DAILY_PRACTICE_TEXT}. This replay is not posted to the leaderboard.</div>
                  )}
                  <ArcadePayout key={inningId} game="ump" getToken={() => runTokenJobRef.current ?? Promise.resolve(null)}
                    run={{ finished: true, score: totalScore, pitches: results.length, correct: correctCount, avgSpeedMs, mode, badge, dateKey: mode === 'daily' ? dateKey : 'practice' }}
                    onPaid={(paid) => { if (Array.isArray(paid.entries)) { setBoard(paid.entries.filter(validBoardEntry)); setBoardLive(true) } }}
                    fallback={<div className="ump-submit-box">
                    <div className="ump-submit-title">Post to Norm&apos;s Live Leaderboard</div>
                    <div className="ump-pills">
                      {NAME_PILLS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`ump-name-pill ${nameInput === n ? 'active' : ''}`}
                          onClick={() => applyName(n)}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <div className="ump-submit-row">
                      <input
                        type="text"
                        maxLength={20}
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        placeholder="Your name"
                        aria-label="Player name for leaderboard"
                      />
                      <button
                        type="button"
                        className="ump-btn ump-btn-primary"
                        disabled={submitting}
                        onClick={submitScore}
                        data-testid="ump-submit-score"
                      >
                        {submitting ? 'Posting…' : 'Post Score'}
                      </button>
                    </div>
                    {submitStatus && <div className="ump-submit-msg">{submitStatus}</div>}
                  </div>} />

                  <div className="ump-pitch-list">
                    {results.map((r, i) => (
                      <button
                        key={r.pitch.id}
                        type="button"
                        className={`ump-pitch-row ${r.correct ? 'ok' : 'bad'} ${replayIdx === i && phase === 'replay' ? 'active' : ''}`}
                        onClick={() => startReplay(i)}
                      >
                        <span className="ump-pr-num">#{i + 1}</span>
                        <span className="ump-pr-type">{r.pitch.pitchType} ({r.pitch.mph.toFixed(0)})</span>
                        <span className="ump-pr-call">{r.pitch.isStrike ? 'STR' : 'BALL'}</span>
                        <span className="ump-pr-pts">{r.points > 0 ? `+${r.points}` : r.points}</span>
                      </button>
                    ))}
                  </div>

                  <div className="ump-card-actions">
                    <button type="button" className="ump-btn ump-btn-primary" onClick={() => beginInning('practice')}>
                      Play Practice Inning
                    </button>
                    <button type="button" className="ump-btn" onClick={() => beginInning('daily')}>
                      {dailyPlayed ? 'Practice Daily' : 'Replay Daily'}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Live Leaderboard Sidebar */}
        <aside className="ump-side" data-testid="ump-leaderboard">
          <div className="ump-board-card">
            <div className="ump-board-head">
              <div>
                <div className="kicker">Live High Scores</div>
                <h3>C&apos;MON CLUMP LEADERBOARD</h3>
              </div>
              <span className={`ump-live-dot ${boardLive ? 'on' : ''}`}>{boardLive ? 'LIVE' : 'OFFLINE'}</span>
            </div>

            {board.length === 0 ? (
              <p className="muted ump-board-empty">No innings posted yet — step behind the plate and set the #1 mark!</p>
            ) : (
              <ol className="ump-board-list">
                {board.slice(0, 15).map((entry, idx) => (
                  <li key={entry.id} className={idx === 0 ? 'top' : ''}>
                    <span className="ump-rank">#{idx + 1}</span>
                    <span className="ump-player">
                      {entry.player}
                      {entry.badge === 'crown' ? ' 👑' : entry.badge === 'fire' ? ' 🔥' : ''}
                    </span>
                    <span className="ump-acc">{entry.accuracy.toFixed(0)}%</span>
                    <span className="ump-spd">{(entry.avgSpeedMs / 1000).toFixed(2)}s</span>
                    <b className="ump-sc">{entry.score.toLocaleString()}</b>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="ump-rules-card">
            <div className="kicker">ABS Rules</div>
            <ul>
              <li>Any part of the 2.9&quot; ball touching the 17&quot; zone = <b>STRIKE</b>.</li>
              <li>Zone height shifts per batter (27%–53.5% height).</li>
              <li>Call within 0.5s for 100% pts (slides to 40% at 5.0s).</li>
              <li>Go <b>100%</b> to face <b>El Cañón 🔥</b> for bonus points &amp; 👑.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  )
}
