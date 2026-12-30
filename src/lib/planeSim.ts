// Deterministic Plane Landing Simulator physics & scoring engine (mirrors api_src/plane-sim.js).

export const DT = 0.05 // 20 Hz
export const MAX_TICKS = 1600
export const RUNWAY_START = 0
export const RUNWAY_END = 1200
export const RUNWAY_HALF_WIDTH = 22
export const IDEAL_TD_START = 140
export const IDEAL_TD_END = 320

export interface PlaneScenario {
  seed: number
  crosswind: number
  gustAmp: number
  gustFreq: number
  gustPhase: number
  startAlt: number
  startLateral: number
  startSpeed: number
}

export interface PlaneControl {
  throttle: number // 0..1
  pitch: number    // -14..18 deg
  bank: number     // -20..20 deg
  flaps: 0 | 1 | 2
  gear: boolean
}

export interface PlaneState {
  tick: number
  x: number
  alt: number
  lateral: number
  speed: number
  vz: number
  pitch: number
  bank: number
  throttle: number
  flaps: 0 | 1 | 2
  gear: boolean
  stalled: boolean
  landed: boolean
  crashed: boolean
  reason: string
}

export interface PlaneGrade {
  score: number
  grade: 'BUTTER' | 'SMOOTH' | 'FIRM' | 'ROUGH' | 'CRASH'
  sinkRate: number
  speedKts: number
  centerline: number
  touchdownX: number
  gearDown: boolean
  breakdown: { sink: number; center: number; zone: number; speed: number }
}

// [tick, throttlePct(0-100), pitchDeg(-14..18), bankDeg(-20..20), flaps(0-2), gear(0|1)]
export type PlaneEvent = [number, number, number, number, 0 | 1 | 2, 0 | 1]

function mulberry32(seed: number) {
  let a = (seed >>> 0) || 1
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v
}

function round2(v: number) {
  return Math.round(v * 100) / 100
}

export function scenarioFromSeed(seed: number): PlaneScenario {
  const rng = mulberry32(seed)
  const dir = rng() < 0.5 ? -1 : 1
  const crosswind = round2(dir * (1.2 + rng() * 6.3))
  const gustAmp = round2(0.4 + rng() * 1.6)
  const gustFreq = round2(0.35 + rng() * 0.45)
  const gustPhase = round2(rng() * Math.PI * 2)
  const startAlt = Math.round(165 + rng() * 35)
  const startLateral = round2((rng() - 0.5) * 26)
  const startSpeed = Math.round(66 + rng() * 6)
  return {
    seed: seed >>> 0,
    crosswind,
    gustAmp,
    gustFreq,
    gustPhase,
    startAlt,
    startLateral,
    startSpeed,
  }
}

export function initialState(scenario: PlaneScenario): PlaneState {
  return {
    tick: 0,
    x: -1750,
    alt: scenario.startAlt,
    lateral: scenario.startLateral,
    speed: scenario.startSpeed,
    vz: -3.2,
    pitch: -1.5,
    bank: 0,
    throttle: 0.48,
    flaps: 1,
    gear: false,
    stalled: false,
    landed: false,
    crashed: false,
    reason: '',
  }
}

export function stepPlane(state: PlaneState, ctrl: PlaneControl, scenario: PlaneScenario): PlaneState {
  if (state.landed || state.crashed) return state
  const t = state.tick * DT
  const throttle = clamp(ctrl.throttle, 0, 1)
  const targetPitch = clamp(ctrl.pitch, -14, 18)
  const targetBank = clamp(ctrl.bank, -20, 20)
  const flaps: 0 | 1 | 2 = ctrl.flaps === 2 ? 2 : ctrl.flaps === 1 ? 1 : 0
  const gear = Boolean(ctrl.gear)

  const pitch = state.pitch + (targetPitch - state.pitch) * 0.22
  const bank = state.bank + (targetBank - state.bank) * 0.22

  const stallSpeed = 44 - flaps * 5.5
  const stalled = state.speed < stallSpeed
  const groundEffect = state.alt < 10 ? ((10 - state.alt) / 10) * 0.65 : 0

  const thrust = throttle * 7.8
  const baseDrag = 0.00052 * state.speed * state.speed
  const flapDrag = flaps * 0.55
  const gearDrag = gear ? 0.65 : 0
  const pitchGravity = -9.81 * Math.sin((pitch * Math.PI) / 180) * 0.55
  const accel = thrust - baseDrag - flapDrag - gearDrag + pitchGravity
  const speed = clamp(state.speed + accel * DT, 22, 105)

  const liftFactor = clamp((speed - stallSpeed + 8) / 28, 0.15, 1.55)
  const climbTarget = stalled
    ? -8.8
    : (pitch * 0.52 + flaps * 0.55 - 3.1) * liftFactor + groundEffect - (gear ? 0.55 : 0)
  const vz = state.vz + (climbTarget - state.vz) * 0.18

  const windNow = scenario.crosswind + Math.sin(t * scenario.gustFreq + scenario.gustPhase) * scenario.gustAmp
  const bankSlip = Math.sin((bank * Math.PI) / 180) * speed * 0.38
  const windFactor = state.alt < 6 ? 0.55 : 0.82
  const vLat = bankSlip + windNow * windFactor

  const nextX = state.x + speed * DT
  const nextAlt = state.alt + vz * DT
  const nextLat = state.lateral + vLat * DT

  const next: PlaneState = {
    tick: state.tick + 1,
    x: nextX,
    alt: nextAlt,
    lateral: nextLat,
    speed,
    vz,
    pitch,
    bank,
    throttle,
    flaps,
    gear,
    stalled,
    landed: false,
    crashed: false,
    reason: '',
  }

  if (next.x > RUNWAY_END + 250) {
    next.crashed = true
    next.reason = 'Missed approach (flew past runway)'
    return next
  }

  if (next.alt <= 0) {
    next.alt = 0
    const sinkRate = Math.max(0, -next.vz)
    if (!next.gear) {
      next.crashed = true
      next.reason = 'Gear-up belly landing!'
    } else if (next.x < RUNWAY_START - 10) {
      next.crashed = true
      next.reason = 'Touched down short of runway'
    } else if (next.x > RUNWAY_END - 20) {
      next.crashed = true
      next.reason = 'Runway overrun'
    } else if (Math.abs(next.lateral) > RUNWAY_HALF_WIDTH) {
      next.crashed = true
      next.reason = 'Off-runway touchdown'
    } else if (sinkRate > 5.8) {
      next.crashed = true
      next.reason = 'Hard crash landing (' + sinkRate.toFixed(1) + ' m/s sink)'
    } else if (next.speed > 86) {
      next.crashed = true
      next.reason = 'Touchdown too fast (' + Math.round(next.speed * 1.944) + ' kts)'
    } else if (next.speed < 30) {
      next.crashed = true
      next.reason = 'Stalled on touchdown'
    } else if (next.pitch < -4.5) {
      next.crashed = true
      next.reason = 'Nose-gear first impact'
    } else if (Math.abs(next.bank) > 12) {
      next.crashed = true
      next.reason = 'Wing strike (banked ' + Math.round(Math.abs(next.bank)) + '°)'
    } else {
      next.landed = true
      next.reason = 'Safe touchdown'
    }
  }

  return next
}

export function gradeTouchdown(state: PlaneState): PlaneGrade {
  if (!state.landed || state.crashed) {
    return {
      score: 0,
      grade: 'CRASH',
      sinkRate: round2(Math.max(0, -state.vz)),
      speedKts: Math.round(state.speed * 1.944),
      centerline: round2(Math.abs(state.lateral)),
      touchdownX: Math.round(state.x),
      gearDown: Boolean(state.gear),
      breakdown: { sink: 0, center: 0, zone: 0, speed: 0 },
    }
  }
  const sinkRate = Math.max(0, -state.vz)
  const sinkScore = Math.round(320 * clamp(1 - Math.max(0, sinkRate - 0.9) / 4.9, 0, 1))
  const absLat = Math.abs(state.lateral)
  const centerScore = Math.round(260 * clamp(1 - Math.max(0, absLat - 1.2) / 20.8, 0, 1))
  let zoneDist = 0
  if (state.x < IDEAL_TD_START) zoneDist = IDEAL_TD_START - state.x
  else if (state.x > IDEAL_TD_END) zoneDist = state.x - IDEAL_TD_END
  const zoneScore = Math.round(240 * clamp(1 - zoneDist / 380, 0, 1))
  let speedPenalty = 0
  if (state.speed < 48) speedPenalty = (48 - state.speed) / 18
  else if (state.speed > 62) speedPenalty = (state.speed - 62) / 24
  let flarePenalty = 0
  if (state.pitch < 1.5) flarePenalty = (1.5 - state.pitch) / 8
  else if (state.pitch > 8.5) flarePenalty = (state.pitch - 8.5) / 10
  const speedScore = Math.round(180 * clamp(1 - speedPenalty * 0.65 - flarePenalty * 0.35, 0, 1))

  const score = clamp(sinkScore + centerScore + zoneScore + speedScore, 100, 1000)
  const grade: PlaneGrade['grade'] =
    score >= 900 ? 'BUTTER' :
    score >= 760 ? 'SMOOTH' :
    score >= 580 ? 'FIRM' :
    'ROUGH'

  return {
    score,
    grade,
    sinkRate: round2(sinkRate),
    speedKts: Math.round(state.speed * 1.944),
    centerline: round2(absLat),
    touchdownX: Math.round(state.x),
    gearDown: true,
    breakdown: { sink: sinkScore, center: centerScore, zone: zoneScore, speed: speedScore },
  }
}
