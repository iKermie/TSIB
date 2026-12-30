// Deterministic Plane Landing Simulator physics & scoring engine (mirrors api_src/plane-sim.js).

export const DT = 0.05 // 20 Hz
export const MAX_TICKS = 1600
export const RUNWAY_START = 0
export const RUNWAY_END = 1200
export const RUNWAY_HALF_WIDTH = 22
export const IDEAL_TD_START = 140
export const IDEAL_TD_END = 320

export type ValorantMapId =
  | 'ascent'
  | 'bind'
  | 'haven'
  | 'split'
  | 'icebox'
  | 'breeze'
  | 'fracture'
  | 'pearl'
  | 'lotus'
  | 'sunset'
  | 'abyss'
  | 'corrode'

export type MapWeather = 'clear' | 'dust' | 'snow' | 'rain' | 'neon' | 'mist' | 'sunset' | 'void'

export interface ValorantMapConfig {
  id: ValorantMapId
  name: string
  region: string
  flavor: string
  runwayName: string
  runwayLength: number
  windScale: number
  weather: MapWeather
  palette: {
    skyTop: string
    skyMid: string
    skyHorizon: string
    groundNear: string
    groundFar: string
    runway: string
    runwayEdge: string
    accent: string
    accentAlt: string
  }
}

export const VALORANT_MAPS: ValorantMapConfig[] = [
  {
    id: 'ascent',
    name: 'Ascent',
    region: 'Venice, Italy',
    flavor: 'Floating Venetian piazzas & clocktower — watch the thermal gusts',
    runwayName: 'RWY 09 · PIAZZA STRIP',
    runwayLength: 1220,
    windScale: 1.0,
    weather: 'clear',
    palette: {
      skyTop: '#24589c',
      skyMid: '#5a94d4',
      skyHorizon: '#f2cfa0',
      groundNear: '#6d7a58',
      groundFar: '#8e8670',
      runway: '#3d3c42',
      runwayEdge: '#f8e6c8',
      accent: '#d96b43',
      accentAlt: '#3bb5c9',
    },
  },
  {
    id: 'bind',
    name: 'Bind',
    region: 'Rabat, Morocco',
    flavor: 'Scorching desert dunes & teleporter towers — dusty crosswinds ahead',
    runwayName: 'RWY 27 · TELEPORTER APRON',
    runwayLength: 1180,
    windScale: 1.12,
    weather: 'dust',
    palette: {
      skyTop: '#7a4b2a',
      skyMid: '#c87e42',
      skyHorizon: '#f6d298',
      groundNear: '#b98850',
      groundFar: '#c89b62',
      runway: '#473c35',
      runwayEdge: '#ffd89a',
      accent: '#2fd6c4',
      accentAlt: '#e85d35',
    },
  },
  {
    id: 'haven',
    name: 'Haven',
    region: 'Thimphu, Bhutan',
    flavor: 'Himalayan monastery cliffs & prayer flags — brisk mountain air',
    runwayName: 'RWY 14 · MONASTERY RIDGE',
    runwayLength: 1150,
    windScale: 1.05,
    weather: 'mist',
    palette: {
      skyTop: '#1e3c5c',
      skyMid: '#4c7596',
      skyHorizon: '#d9d3c3',
      groundNear: '#455c44',
      groundFar: '#606d62',
      runway: '#32363c',
      runwayEdge: '#f1c76b',
      accent: '#c83e37',
      accentAlt: '#eab308',
    },
  },
  {
    id: 'split',
    name: 'Split',
    region: 'Tokyo, Japan',
    flavor: 'Neon high-rises & monorail canyon — tight urban corridor',
    runwayName: 'RWY 32 · NEON CORRIDOR',
    runwayLength: 1120,
    windScale: 0.95,
    weather: 'neon',
    palette: {
      skyTop: '#0b1026',
      skyMid: '#1e2752',
      skyHorizon: '#5b3972',
      groundNear: '#1a1f30',
      groundFar: '#272c42',
      runway: '#1f2330',
      runwayEdge: '#38f0d4',
      accent: '#ff4678',
      accentAlt: '#38bdf8',
    },
  },
  {
    id: 'icebox',
    name: 'Icebox',
    region: 'Bennett Island, Russia',
    flavor: 'Arctic Kingdom port under aurora skies — icy gusts off the glacier',
    runwayName: 'RWY 04 · KINGDOM DOCK',
    runwayLength: 1260,
    windScale: 1.18,
    weather: 'snow',
    palette: {
      skyTop: '#0d2238',
      skyMid: '#244d6b',
      skyHorizon: '#9ad3e0',
      groundNear: '#7d98ab',
      groundFar: '#b5cedd',
      runway: '#33414e',
      runwayEdge: '#7dd3fc',
      accent: '#34d399',
      accentAlt: '#f97316',
    },
  },
  {
    id: 'breeze',
    name: 'Breeze',
    region: 'Bermuda Triangle',
    flavor: 'Turquoise cove, palm cliffs & stone fort — long tropical airstrip',
    runwayName: 'RWY 18 · CORAL AIRSTRIP',
    runwayLength: 1300,
    windScale: 1.1,
    weather: 'clear',
    palette: {
      skyTop: '#0f6ba8',
      skyMid: '#37a9dc',
      skyHorizon: '#b9f3f0',
      groundNear: '#2a8c98',
      groundFar: '#1e7688',
      runway: '#474c52',
      runwayEdge: '#fef08a',
      accent: '#f59e0b',
      accentAlt: '#22c55e',
    },
  },
  {
    id: 'fracture',
    name: 'Fracture',
    region: 'Santa Fe, USA',
    flavor: 'Desert canyon meets overgrown biodome — split-biome collider approach',
    runwayName: 'RWY 22 · COLLIDER DECK',
    runwayLength: 1160,
    windScale: 1.08,
    weather: 'dust',
    palette: {
      skyTop: '#2c3d4f',
      skyMid: '#68706e',
      skyHorizon: '#e5b07c',
      groundNear: '#8c5638',
      groundFar: '#3f6e49',
      runway: '#35383f',
      runwayEdge: '#4ade80',
      accent: '#22c55e',
      accentAlt: '#ea580c',
    },
  },
  {
    id: 'pearl',
    name: 'Pearl',
    region: 'Lisbon, Portugal',
    flavor: 'Underwater Lisbon beneath a Radianite dome — calm deep-sea approach',
    runwayName: 'RWY 11 · BIO-DOME PIER',
    runwayLength: 1200,
    windScale: 0.85,
    weather: 'rain',
    palette: {
      skyTop: '#062038',
      skyMid: '#0d4a6e',
      skyHorizon: '#38a3b8',
      groundNear: '#233b52',
      groundFar: '#1a2f44',
      runway: '#2a3442',
      runwayEdge: '#67e8f9',
      accent: '#f472b6',
      accentAlt: '#38bdf8',
    },
  },
  {
    id: 'lotus',
    name: 'Lotus',
    region: 'Western Ghats, India',
    flavor: 'Misty jungle waterfalls & ancient lotus temples — serene valley final',
    runwayName: 'RWY 07 · TEMPLE TERRACE',
    runwayLength: 1180,
    windScale: 0.92,
    weather: 'mist',
    palette: {
      skyTop: '#1c4248',
      skyMid: '#4c807c',
      skyHorizon: '#e2d7b5',
      groundNear: '#2e5941',
      groundFar: '#3f6e52',
      runway: '#3d3c39',
      runwayEdge: '#f9a8d4',
      accent: '#ec4899',
      accentAlt: '#facc15',
    },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    region: 'Los Angeles, USA',
    flavor: 'Golden-hour LA palms & downtown skyline — smooth twilight glideslope',
    runwayName: 'RWY 25 · BOULEVARD STRIP',
    runwayLength: 1240,
    windScale: 0.9,
    weather: 'sunset',
    palette: {
      skyTop: '#2a1848',
      skyMid: '#9c3663',
      skyHorizon: '#ffb36b',
      groundNear: '#3b2c3d',
      groundFar: '#4c3547',
      runway: '#2a2932',
      runwayEdge: '#fdba74',
      accent: '#fb923c',
      accentAlt: '#f43f5e',
    },
  },
  {
    id: 'abyss',
    name: 'Abyss',
    region: 'Sør-Jan, Norway',
    flavor: 'Suspended stone bridge over a bottomless void — short deck, fierce wind',
    runwayName: 'RWY 01 · VOID BRIDGE',
    runwayLength: 1080,
    windScale: 1.22,
    weather: 'void',
    palette: {
      skyTop: '#070914',
      skyMid: '#181c36',
      skyHorizon: '#3c3b64',
      groundNear: '#0b0e1c',
      groundFar: '#12152a',
      runway: '#2b2d3b',
      runwayEdge: '#a78bfa',
      accent: '#8b5cf6',
      accentAlt: '#38bdf8',
    },
  },
  {
    id: 'corrode',
    name: 'Corrode',
    region: 'Mont-Saint-Michel, France',
    flavor: 'Salt flats, medieval abbey spire & weathered towers — gusty coastal strip',
    runwayName: 'RWY 19 · SALT CAUSEWAY',
    runwayLength: 1200,
    windScale: 1.15,
    weather: 'rain',
    palette: {
      skyTop: '#1e2c3a',
      skyMid: '#4f6473',
      skyHorizon: '#c5ccd1',
      groundNear: '#586266',
      groundFar: '#70787b',
      runway: '#34383d',
      runwayEdge: '#5eead4',
      accent: '#14b8a6',
      accentAlt: '#f59e0b',
    },
  },
]

export function getMapById(mapId?: string | null): ValorantMapConfig | null {
  if (typeof mapId !== 'string') return null
  const clean = mapId.trim().toLowerCase()
  return VALORANT_MAPS.find((m) => m.id === clean) || null
}

export function resolveMap(seed: number, mapId?: string | null): ValorantMapConfig {
  const chosen = getMapById(mapId)
  if (chosen) return chosen
  const idx = (seed >>> 0) % VALORANT_MAPS.length
  return VALORANT_MAPS[idx]
}

export interface PlaneScenario {
  seed: number
  mapId: ValorantMapId
  mapName: string
  mapRegion: string
  runwayName: string
  runwayEnd: number
  weather: MapWeather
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
  brake?: number   // 0..1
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
  brake: number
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

// [tick, lever(-2..100), pitchDeg(-14..18), bankDeg(-20..20), flaps(0-2), legacy gear (ignored)]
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

export function quantizeAnalogControl(
  sx: number,
  sy: number,
  lever: number,
  flaps: 0 | 1 | 2
): { lever: number; pitch: number; bank: number; flaps: 0 | 1 | 2; gear: 0 | 1 } {
  const qx = clamp(Math.round(clamp(sx, -1, 1) * 40) / 2, -20, 20)
  const rawPitch = sy >= 0 ? -1.5 + sy * 16 : -1.5 + sy * 11
  const qPitch = clamp(Math.round(rawPitch * 2) / 2, -14, 18)
  const qLever = clamp(Math.round(lever), -2, 100)
  const qFlaps: 0 | 1 | 2 = flaps === 2 ? 2 : flaps === 1 ? 1 : 0
  const qGear: 0 | 1 = 1
  return { lever: qLever, pitch: qPitch, bank: qx, flaps: qFlaps, gear: qGear }
}

export function scenarioFromSeed(seed: number, mapId?: string | null): PlaneScenario {
  const rng = mulberry32(seed)
  const map = resolveMap(seed, mapId)
  const dir = rng() < 0.5 ? -1 : 1
  const baseCrosswind = dir * (1.2 + rng() * 6.0)
  const crosswind = round2(clamp(baseCrosswind * map.windScale, -8.2, 8.2))
  const gustAmp = round2(clamp((0.4 + rng() * 1.5) * map.windScale, 0.3, 2.3))
  const gustFreq = round2(0.35 + rng() * 0.45)
  const gustPhase = round2(rng() * Math.PI * 2)
  const startAlt = Math.round(165 + rng() * 35)
  const startLateral = round2((rng() - 0.5) * 26)
  const startSpeed = Math.round(66 + rng() * 6)
  return {
    seed: seed >>> 0,
    mapId: map.id,
    mapName: map.name,
    mapRegion: map.region,
    runwayName: map.runwayName,
    runwayEnd: map.runwayLength,
    weather: map.weather,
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
    brake: 0,
    flaps: 1,
    gear: true,
    stalled: false,
    landed: false,
    crashed: false,
    reason: '',
  }
}

export function stepPlane(state: PlaneState, ctrl: PlaneControl, scenario: PlaneScenario): PlaneState {
  if (state.landed || state.crashed) return state
  const t = state.tick * DT
  const runwayEnd = Number.isFinite(scenario.runwayEnd) ? scenario.runwayEnd : RUNWAY_END
  const throttle = clamp(ctrl.throttle, 0, 1)
  const brake = clamp(ctrl.brake || 0, 0, 1)
  const targetPitch = clamp(ctrl.pitch, -14, 18)
  const targetBank = clamp(ctrl.bank, -20, 20)
  const flaps: 0 | 1 | 2 = ctrl.flaps === 2 ? 2 : ctrl.flaps === 1 ? 1 : 0
  const gear = true // Gear is down and locked for the entire approach.

  const pitch = state.pitch + (targetPitch - state.pitch) * 0.22
  const bank = state.bank + (targetBank - state.bank) * 0.26

  const stallSpeed = 44 - flaps * 5.5
  const stalled = state.speed < stallSpeed
  const groundEffect = state.alt < 10 ? ((10 - state.alt) / 10) * 0.65 : 0

  const thrust = throttle * 7.8
  const baseDrag = 0.00052 * state.speed * state.speed
  const flapDrag = flaps * 0.55
  const gearDrag = gear ? 0.65 : 0
  const brakeDrag = brake * 2.4
  const pitchGravity = -9.81 * Math.sin((pitch * Math.PI) / 180) * 0.55
  const accel = thrust - baseDrag - flapDrag - gearDrag - brakeDrag + pitchGravity
  const speed = clamp(state.speed + accel * DT, 22, 105)

  const liftFactor = clamp((speed - stallSpeed + 8) / 28, 0.15, 1.55)
  const climbTarget = stalled
    ? -8.8
    : (pitch * 0.52 + flaps * 0.55 - 3.1) * liftFactor + groundEffect - (gear ? 0.55 : 0) - brake * 0.4
  const vz = state.vz + (climbTarget - state.vz) * 0.18

  const windNow = scenario.crosswind + Math.sin(t * scenario.gustFreq + scenario.gustPhase) * scenario.gustAmp
  // Full bank gives ~2.5x the strongest crosswind + gust drift on every map.
  // A mild curve keeps small corrections smooth without reducing full-stick authority.
  const bankNorm = bank / 20
  const bankResponse = 0.75 * bankNorm + 0.25 * bankNorm * bankNorm * bankNorm
  const bankSlip = bankResponse * (19.5 + clamp(speed, 30, 90) * 0.04)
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
    brake,
    flaps,
    gear,
    stalled,
    landed: false,
    crashed: false,
    reason: '',
  }

  if (next.x > runwayEnd + 250) {
    next.crashed = true
    next.reason = 'Missed approach (flew past runway)'
    return next
  }

  if (next.alt <= 0) {
    next.alt = 0
    const sinkRate = Math.max(0, -next.vz)
    if (next.x < RUNWAY_START - 10) {
      next.crashed = true
      next.reason = 'Touched down short of runway'
    } else if (next.x > runwayEnd - 20) {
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
      gearDown: true,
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
