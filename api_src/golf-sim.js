'use strict'
// Deterministic Driving Range Simulator physics & scoring engine.
// 10 balls per round aimed at seeded target greens with wind, club selection, power & accuracy.

const BALLS_PER_ROUND = 10

const CLUBS = {
  driver: { id: 'driver', name: 'Driver', maxCarry: 262, rollFactor: 0.12, launchDeg: 11.5, dispersion: 22, windSens: 1.05 },
  wood3:  { id: 'wood3',  name: '3-Wood', maxCarry: 226, rollFactor: 0.10, launchDeg: 14.5, dispersion: 18, windSens: 1.00 },
  iron5:  { id: 'iron5',  name: '5-Iron', maxCarry: 188, rollFactor: 0.075, launchDeg: 19.0, dispersion: 14, windSens: 0.95 },
  iron8:  { id: 'iron8',  name: '8-Iron', maxCarry: 148, rollFactor: 0.05, launchDeg: 26.0, dispersion: 11, windSens: 0.85 },
  wedge:  { id: 'wedge',  name: 'Wedge',  maxCarry: 106, rollFactor: 0.025, launchDeg: 36.0, dispersion: 8,  windSens: 0.72 },
}

const CLUB_IDS = Object.keys(CLUBS)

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

function round1(v) {
  return Math.round(v * 10) / 10
}

function generateTargets(seed) {
  const rng = mulberry32(seed)
  // Mix of short, mid, and long targets so every club shines
  const bands = [
    [72, 102],
    [115, 148],
    [155, 188],
    [195, 230],
    [235, 276],
    [80, 112],
    [130, 165],
    [172, 208],
    [215, 255],
    [140, 265],
  ]
  const targets = []
  for (let i = 0; i < BALLS_PER_ROUND; i++) {
    const [lo, hi] = bands[i]
    const dist = Math.round(lo + rng() * (hi - lo))
    const offsetX = Math.round((rng() - 0.5) * 34) // -17..+17 yds left/right of range center
    const greenRadius = dist < 130 ? 12 : dist < 200 ? 15 : 18
    const windSpeed = round1(1 + rng() * 13) // 1..14 mph
    const windDirDeg = Math.round(rng() * 360) // 0 = tailwind, 90 = left-to-right, 180 = headwind, 270 = right-to-left
    targets.push({
      ball: i + 1,
      dist,
      offsetX,
      greenRadius,
      windSpeed,
      windDirDeg,
    })
  }
  return targets
}

// Evaluate one shot.
// shot = { club: string, aimDeg: number (-25..25), power: number (0.15..1.05), accuracy: number (-1..1, 0 = dead center sweet spot) }
function simulateShot(target, shot) {
  const club = CLUBS[shot.club]
  if (!club) throw new Error('Unknown club')
  const aimDeg = clamp(shot.aimDeg, -25, 25)
  const power = clamp(shot.power, 0.15, 1.05)
  const accuracy = clamp(shot.accuracy, -1, 1) // negative = pull/hook left, positive = push/slice right

  // Mishit penalty: far from sweet spot loses carry
  const strikeQuality = 1 - Math.abs(accuracy) * 0.16
  const baseCarry = club.maxCarry * power * strikeQuality

  // Wind components (0 deg = pure tailwind, 180 deg = pure headwind, 90 = pushes right)
  const windRad = (target.windDirDeg * Math.PI) / 180
  const windTail = Math.cos(windRad) * target.windSpeed
  const windCross = Math.sin(windRad) * target.windSpeed

  // Carry adjusted by wind along flight path
  const carryDist = Math.max(12, baseCarry + windTail * 1.15 * club.windSens * (power * 0.8 + 0.2))
  // Roll distance (slightly reduced by headwind / increased by tailwind)
  const rollDist = Math.max(1, carryDist * club.rollFactor * clamp(1 + windTail * 0.015, 0.7, 1.3))
  const totalDist = carryDist + rollDist

  // Lateral position: aim angle + accuracy curve + crosswind drift
  const aimRad = (aimDeg * Math.PI) / 180
  const lateralAim = Math.sin(aimRad) * totalDist
  const forwardDist = Math.cos(aimRad) * totalDist
  const curveDrift = accuracy * club.dispersion * (0.45 + 0.55 * power)
  const windDrift = windCross * 1.25 * club.windSens * (carryDist / 160)

  const landX = round1(lateralAim + curveDrift + windDrift)
  const landY = round1(forwardDist)

  const dx = landX - target.offsetX
  const dy = landY - target.dist
  const proximity = round1(Math.hypot(dx, dy))
  const onGreen = proximity <= target.greenRadius

  // Score per ball: 0..150 pts
  let points = 0
  let label = 'Miss'
  if (proximity <= 2.5) {
    points = 150
    label = 'PIN SEEKER!'
  } else if (onGreen) {
    // 95..148 pts on the green
    const ratio = 1 - (proximity - 2.5) / Math.max(1, target.greenRadius - 2.5)
    points = Math.round(95 + ratio * 53)
    label = proximity <= 6 ? 'Tight!' : 'On Green'
  } else if (proximity <= 45) {
    // 10..90 pts near the green
    const ratio = 1 - (proximity - target.greenRadius) / Math.max(1, 45 - target.greenRadius)
    points = Math.round(10 + ratio * 80)
    label = proximity <= 24 ? 'Fringe' : 'Rough'
  } else {
    points = Math.max(0, Math.round(8 * clamp(1 - (proximity - 45) / 60, 0, 1)))
    label = 'Way Off'
  }

  return {
    ball: target.ball,
    club: club.id,
    carry: round1(carryDist),
    roll: round1(rollDist),
    total: round1(totalDist),
    landX,
    landY,
    proximity,
    onGreen,
    points,
    label,
  }
}

function replayGolfRound(seed, shots) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return { ok: false, error: 'Invalid seed' }
  if (!Array.isArray(shots) || shots.length !== BALLS_PER_ROUND) return { ok: false, error: 'Round must have 10 shots' }

  const targets = generateTargets(seed)
  const balls = []
  let score = 0
  let greensHit = 0
  let bestShot = 0
  let proxSum = 0
  let totalCarry = 0

  for (let i = 0; i < BALLS_PER_ROUND; i++) {
    const s = shots[i]
    if (!s || typeof s !== 'object') return { ok: false, error: 'Invalid shot ' + (i + 1) }
    if (typeof s.club !== 'string' || !Object.prototype.hasOwnProperty.call(CLUBS, s.club)) return { ok: false, error: 'Invalid club' }
    if (typeof s.aimDeg !== 'number' || !Number.isFinite(s.aimDeg) || s.aimDeg < -25 || s.aimDeg > 25) return { ok: false, error: 'Invalid aim' }
    if (typeof s.power !== 'number' || !Number.isFinite(s.power) || s.power < 0.15 || s.power > 1.05) return { ok: false, error: 'Invalid power' }
    if (typeof s.accuracy !== 'number' || !Number.isFinite(s.accuracy) || s.accuracy < -1 || s.accuracy > 1) return { ok: false, error: 'Invalid accuracy' }

    const res = simulateShot(targets[i], s)
    balls.push(res)
    score += res.points
    if (res.onGreen) greensHit++
    if (res.points > bestShot) bestShot = res.points
    proxSum += res.proximity
    totalCarry += res.carry
  }

  return {
    ok: true,
    score,
    greensHit,
    bestShot,
    avgProximity: round1(proxSum / BALLS_PER_ROUND),
    totalCarry: Math.round(totalCarry),
    balls,
  }
}

module.exports = {
  BALLS_PER_ROUND,
  CLUBS,
  CLUB_IDS,
  generateTargets,
  simulateShot,
  replayGolfRound,
}
