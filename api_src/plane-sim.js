'use strict'
// Deterministic Plane Landing Simulator physics & scoring engine.
// Shared logic mirrored in src/lib/planeSim.ts so server replays match client runs 1:1.

const DT = 0.05 // 20 Hz simulation step
const MAX_TICKS = 1600 // 80 seconds max approach
const RUNWAY_START = 0
const RUNWAY_END = 1200
const RUNWAY_HALF_WIDTH = 22
const IDEAL_TD_START = 140
const IDEAL_TD_END = 320
const MAX_EVENTS = 1600

// 12 Real Valorant Maps with fair, varied wind/weather/runway length
const VALORANT_MAPS = [
  { id: 'ascent', name: 'Ascent', region: 'Venice, Italy', runwayName: 'RWY 09 · PIAZZA STRIP', runwayLength: 1220, windScale: 1.0, weather: 'clear' },
  { id: 'bind', name: 'Bind', region: 'Rabat, Morocco', runwayName: 'RWY 27 · TELEPORTER APRON', runwayLength: 1180, windScale: 1.12, weather: 'dust' },
  { id: 'haven', name: 'Haven', region: 'Thimphu, Bhutan', runwayName: 'RWY 14 · MONASTERY RIDGE', runwayLength: 1150, windScale: 1.05, weather: 'mist' },
  { id: 'split', name: 'Split', region: 'Tokyo, Japan', runwayName: 'RWY 32 · NEON CORRIDOR', runwayLength: 1120, windScale: 0.95, weather: 'neon' },
  { id: 'icebox', name: 'Icebox', region: 'Bennett Island, Russia', runwayName: 'RWY 04 · KINGDOM DOCK', runwayLength: 1260, windScale: 1.18, weather: 'snow' },
  { id: 'breeze', name: 'Breeze', region: 'Bermuda Triangle', runwayName: 'RWY 18 · CORAL AIRSTRIP', runwayLength: 1300, windScale: 1.1, weather: 'clear' },
  { id: 'fracture', name: 'Fracture', region: 'Santa Fe, USA', runwayName: 'RWY 22 · COLLIDER DECK', runwayLength: 1160, windScale: 1.08, weather: 'dust' },
  { id: 'pearl', name: 'Pearl', region: 'Lisbon, Portugal', runwayName: 'RWY 11 · BIO-DOME PIER', runwayLength: 1200, windScale: 0.85, weather: 'rain' },
  { id: 'lotus', name: 'Lotus', region: 'Western Ghats, India', runwayName: 'RWY 07 · TEMPLE TERRACE', runwayLength: 1180, windScale: 0.92, weather: 'mist' },
  { id: 'sunset', name: 'Sunset', region: 'Los Angeles, USA', runwayName: 'RWY 25 · BOULEVARD STRIP', runwayLength: 1240, windScale: 0.9, weather: 'sunset' },
  { id: 'abyss', name: 'Abyss', region: 'Sør-Jan, Norway', runwayName: 'RWY 01 · VOID BRIDGE', runwayLength: 1080, windScale: 1.22, weather: 'void' },
  { id: 'corrode', name: 'Corrode', region: 'Mont-Saint-Michel, France', runwayName: 'RWY 19 · SALT CAUSEWAY', runwayLength: 1200, windScale: 1.15, weather: 'rain' },
]

function getMapById(mapId) {
  if (typeof mapId !== 'string') return null
  const clean = mapId.trim().toLowerCase()
  return VALORANT_MAPS.find((m) => m.id === clean) || null
}

function resolveMap(seed, mapId) {
  const chosen = getMapById(mapId)
  if (chosen) return chosen
  const idx = (seed >>> 0) % VALORANT_MAPS.length
  return VALORANT_MAPS[idx]
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 1
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

function round2(v) {
  return Math.round(v * 100) / 100
}

// Quantize Landle-style analog stick (sx, sy in -1..1) and lever (-2..100) into deterministic sim values
function quantizeAnalogControl(sx, sy, lever, flaps) {
  const qx = clamp(Math.round(clamp(sx, -1, 1) * 40) / 2, -20, 20) // 0.5 deg steps, -20..20
  // Neutral stick (sy = 0) holds natural -1.5 deg glideslope; up flares smoothly to +14.5 deg; down dives to -12.5 deg
  const rawPitch = sy >= 0 ? -1.5 + sy * 16 : -1.5 + sy * 11
  const qPitch = clamp(Math.round(rawPitch * 2) / 2, -14, 18) // 0.5 deg steps
  const qLever = clamp(Math.round(lever), -2, 100)
  const qFlaps = flaps === 2 ? 2 : flaps === 1 ? 1 : 0
  const qGear = 1
  return { lever: qLever, pitch: qPitch, bank: qx, flaps: qFlaps, gear: qGear }
}

function scenarioFromSeed(seed, mapId) {
  const rng = mulberry32(seed)
  const map = resolveMap(seed, mapId)
  // Crosswind scaled by map windScale, capped to keep all maps fair
  const dir = rng() < 0.5 ? -1 : 1
  const baseCrosswind = dir * (1.2 + rng() * 6.0)
  const crosswind = round2(clamp(baseCrosswind * map.windScale, -8.2, 8.2))
  const gustAmp = round2(clamp((0.4 + rng() * 1.5) * map.windScale, 0.3, 2.3))
  const gustFreq = round2(0.35 + rng() * 0.45)
  const gustPhase = round2(rng() * Math.PI * 2)
  const startAlt = Math.round(165 + rng() * 35) // 165..200m
  const startLateral = round2((rng() - 0.5) * 26) // -13..+13m offset
  const startSpeed = Math.round(66 + rng() * 6) // 66..72 m/s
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

function initialState(scenario) {
  return {
    tick: 0,
    x: -1750, // meters from threshold
    alt: scenario.startAlt,
    lateral: scenario.startLateral,
    speed: scenario.startSpeed,
    vz: -3.2, // m/s vertical velocity (negative = descending)
    pitch: -1.5, // degrees (-14..+18)
    bank: 0, // degrees (-20..+20)
    throttle: 0.48, // 0..1
    brake: 0, // 0..1 (speedbrake/spoiler drag when lever < 0)
    flaps: 1, // 0, 1, 2
    gear: true,
    stalled: false,
    landed: false,
    crashed: false,
    reason: '',
  }
}

function stepPlane(state, ctrl, scenario) {
  if (state.landed || state.crashed) return state
  const t = state.tick * DT
  const runwayEnd = (scenario && Number.isFinite(scenario.runwayEnd)) ? scenario.runwayEnd : RUNWAY_END
  const throttle = clamp(ctrl.throttle, 0, 1)
  const brake = clamp(ctrl.brake || 0, 0, 1)
  const targetPitch = clamp(ctrl.pitch, -14, 18)
  const targetBank = clamp(ctrl.bank, -20, 20)
  const flaps = ctrl.flaps === 2 ? 2 : ctrl.flaps === 1 ? 1 : 0
  const gear = true // Gear is down and locked for the entire approach.

  // Smooth control surface response
  const pitch = state.pitch + (targetPitch - state.pitch) * 0.22
  const bank = state.bank + (targetBank - state.bank) * 0.26

  // Aerodynamics
  const stallSpeed = 44 - flaps * 5.5 // flaps 0: 44, flaps 1: 38.5, flaps 2: 33 m/s
  const stalled = state.speed < stallSpeed
  const groundEffect = state.alt < 10 ? ((10 - state.alt) / 10) * 0.65 : 0

  // Thrust vs Drag (speedbrake/brake adds smooth deceleration when lever is pulled below IDLE)
  const thrust = throttle * 7.8
  const baseDrag = 0.00052 * state.speed * state.speed
  const flapDrag = flaps * 0.55
  const gearDrag = gear ? 0.65 : 0
  const brakeDrag = brake * 2.4
  const pitchGravity = -9.81 * Math.sin((pitch * Math.PI) / 180) * 0.55
  const accel = thrust - baseDrag - flapDrag - gearDrag - brakeDrag + pitchGravity
  const speed = clamp(state.speed + accel * DT, 22, 105)

  // Lift & vertical speed
  const liftFactor = clamp((speed - stallSpeed + 8) / 28, 0.15, 1.55)
  const climbTarget = stalled
    ? -8.8
    : (pitch * 0.52 + flaps * 0.55 - 3.1) * liftFactor + groundEffect - (gear ? 0.55 : 0) - brake * 0.4
  const vz = state.vz + (climbTarget - state.vz) * 0.18

  // Crosswind + bank turn lateral drift
  const windNow = scenario.crosswind + Math.sin(t * scenario.gustFreq + scenario.gustPhase) * scenario.gustAmp
  // Full bank gives ~2.5x the strongest crosswind + gust drift on every map.
  // A mild curve keeps small corrections smooth without reducing full-stick authority.
  const bankNorm = bank / 20
  const bankResponse = 0.75 * bankNorm + 0.25 * bankNorm * bankNorm * bankNorm
  const bankSlip = bankResponse * (19.5 + clamp(speed, 30, 90) * 0.04)
  // Crosswind affects plane less right on touchdown flare
  const windFactor = state.alt < 6 ? 0.55 : 0.82
  const vLat = bankSlip + windNow * windFactor

  const nextX = state.x + speed * DT
  const nextAlt = state.alt + vz * DT
  const nextLat = state.lateral + vLat * DT

  const next = {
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

  // Flew past runway without touching down
  if (next.x > runwayEnd + 250) {
    next.crashed = true
    next.reason = 'Missed approach (flew past runway)'
    return next
  }

  // Ground contact check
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

function gradeTouchdown(state) {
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
  // 1) Sink rate (0..320 pts): <= 0.9 m/s = full 320, linearly down to 0 at 5.8 m/s
  const sinkScore = Math.round(320 * clamp(1 - Math.max(0, sinkRate - 0.9) / 4.9, 0, 1))
  // 2) Centerline (0..260 pts): <= 1.2m = full 260, linearly down to 0 at 22m
  const absLat = Math.abs(state.lateral)
  const centerScore = Math.round(260 * clamp(1 - Math.max(0, absLat - 1.2) / 20.8, 0, 1))
  // 3) Touchdown zone (0..240 pts): ideal 140..320m = full 240
  let zoneDist = 0
  if (state.x < IDEAL_TD_START) zoneDist = IDEAL_TD_START - state.x
  else if (state.x > IDEAL_TD_END) zoneDist = state.x - IDEAL_TD_END
  const zoneScore = Math.round(240 * clamp(1 - zoneDist / 380, 0, 1))
  // 4) Speed & flare (0..180 pts): ideal speed 48..62 m/s and flare pitch 1.5..8.5 deg
  let speedPenalty = 0
  if (state.speed < 48) speedPenalty = (48 - state.speed) / 18
  else if (state.speed > 62) speedPenalty = (state.speed - 62) / 24
  let flarePenalty = 0
  if (state.pitch < 1.5) flarePenalty = (1.5 - state.pitch) / 8
  else if (state.pitch > 8.5) flarePenalty = (state.pitch - 8.5) / 10
  const speedScore = Math.round(180 * clamp(1 - speedPenalty * 0.65 - flarePenalty * 0.35, 0, 1))

  const score = clamp(sinkScore + centerScore + zoneScore + speedScore, 100, 1000)
  const grade =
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

// Replay an input event log: each event is [tick, lever(-2..100), pitchDeg(-14..18), bankDeg(-20..20), flaps(0-2), legacy gear (ignored)]
function replayPlane(seed, events, mapId) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return { ok: false, error: 'Invalid seed' }
  if (!Array.isArray(events) || events.length > MAX_EVENTS) return { ok: false, error: 'Invalid input log' }

  // Validate events monotonically increasing by tick
  let lastTick = -1
  for (const ev of events) {
    if (!Array.isArray(ev) || ev.length !== 6) return { ok: false, error: 'Malformed input event' }
    const [tick, thr, pitch, bank, flaps] = ev
    if (!Number.isInteger(tick) || tick < 0 || tick >= MAX_TICKS || tick < lastTick) return { ok: false, error: 'Invalid event tick' }
    if (typeof thr !== 'number' || !Number.isFinite(thr) || thr < -2 || thr > 100) return { ok: false, error: 'Invalid throttle' }
    if (typeof pitch !== 'number' || !Number.isFinite(pitch) || pitch < -14 || pitch > 18) return { ok: false, error: 'Invalid pitch' }
    if (typeof bank !== 'number' || !Number.isFinite(bank) || bank < -20 || bank > 20) return { ok: false, error: 'Invalid bank' }
    if (flaps !== 0 && flaps !== 1 && flaps !== 2) return { ok: false, error: 'Invalid flaps' }
    lastTick = tick
  }

  const scenario = scenarioFromSeed(seed, mapId)
  let state = initialState(scenario)
  const ctrl = { throttle: state.throttle, brake: 0, pitch: state.pitch, bank: state.bank, flaps: state.flaps, gear: state.gear }
  let evIdx = 0

  while (!state.landed && !state.crashed && state.tick < MAX_TICKS) {
    while (evIdx < events.length && events[evIdx][0] === state.tick) {
      const ev = events[evIdx]
      const lever = ev[1]
      ctrl.throttle = lever > 0 ? lever / 100 : 0
      ctrl.brake = lever < 0 ? Math.min(1, -lever / 2) : 0
      ctrl.pitch = ev[2]
      ctrl.bank = ev[3]
      ctrl.flaps = ev[4]
      // Legacy gear field is ignored; gear remains down and locked.
      evIdx++
    }
    state = stepPlane(state, ctrl, scenario)
  }

  if (!state.landed && !state.crashed) {
    state.crashed = true
    state.reason = 'Approach timed out'
  }

  const result = gradeTouchdown(state)
  return {
    ok: true,
    landed: state.landed,
    crashed: state.crashed,
    reason: state.reason,
    durationSec: round2(state.tick * DT),
    crosswind: scenario.crosswind,
    mapId: scenario.mapId,
    mapName: scenario.mapName,
    ...result,
  }
}

module.exports = {
  DT,
  MAX_TICKS,
  RUNWAY_START,
  RUNWAY_END,
  RUNWAY_HALF_WIDTH,
  IDEAL_TD_START,
  IDEAL_TD_END,
  VALORANT_MAPS,
  getMapById,
  resolveMap,
  quantizeAnalogControl,
  scenarioFromSeed,
  initialState,
  stepPlane,
  gradeTouchdown,
  replayPlane,
}
