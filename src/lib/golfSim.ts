// Deterministic Driving Range Simulator physics & scoring engine (mirrors api_src/golf-sim.js).

export const BALLS_PER_ROUND = 10

export type ClubId = 'driver' | 'wood3' | 'iron5' | 'iron8' | 'wedge'

export interface ClubSpec {
  id: ClubId
  name: string
  short: string
  maxCarry: number
  rollFactor: number
  launchDeg: number
  dispersion: number
  windSens: number
}

export const CLUBS: Record<ClubId, ClubSpec> = {
  driver: { id: 'driver', name: 'Driver', short: 'DR', maxCarry: 262, rollFactor: 0.12, launchDeg: 11.5, dispersion: 22, windSens: 1.05 },
  wood3:  { id: 'wood3',  name: '3-Wood', short: '3W', maxCarry: 226, rollFactor: 0.10, launchDeg: 14.5, dispersion: 18, windSens: 1.00 },
  iron5:  { id: 'iron5',  name: '5-Iron', short: '5I', maxCarry: 188, rollFactor: 0.075, launchDeg: 19.0, dispersion: 14, windSens: 0.95 },
  iron8:  { id: 'iron8',  name: '8-Iron', short: '8I', maxCarry: 148, rollFactor: 0.05, launchDeg: 26.0, dispersion: 11, windSens: 0.85 },
  wedge:  { id: 'wedge',  name: 'Wedge',  short: 'PW', maxCarry: 106, rollFactor: 0.025, launchDeg: 36.0, dispersion: 8,  windSens: 0.72 },
}

export const CLUB_LIST: ClubSpec[] = [CLUBS.driver, CLUBS.wood3, CLUBS.iron5, CLUBS.iron8, CLUBS.wedge]

export interface GolfTarget {
  ball: number
  dist: number
  offsetX: number
  greenRadius: number
  windSpeed: number
  windDirDeg: number
}

export interface GolfShotInput {
  club: ClubId
  aimDeg: number
  power: number
  accuracy: number
}

export interface GolfBallResult {
  ball: number
  club: ClubId
  carry: number
  roll: number
  total: number
  landX: number
  landY: number
  proximity: number
  onGreen: boolean
  points: number
  label: string
}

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

function round1(v: number) {
  return Math.round(v * 10) / 10
}

export function generateTargets(seed: number): GolfTarget[] {
  const rng = mulberry32(seed)
  const bands: [number, number][] = [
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
  const targets: GolfTarget[] = []
  for (let i = 0; i < BALLS_PER_ROUND; i++) {
    const [lo, hi] = bands[i]
    const dist = Math.round(lo + rng() * (hi - lo))
    const offsetX = Math.round((rng() - 0.5) * 34)
    const greenRadius = dist < 130 ? 12 : dist < 200 ? 15 : 18
    const windSpeed = round1(1 + rng() * 13)
    const windDirDeg = Math.round(rng() * 360)
    targets.push({ ball: i + 1, dist, offsetX, greenRadius, windSpeed, windDirDeg })
  }
  return targets
}

export function simulateShot(target: GolfTarget, shot: GolfShotInput): GolfBallResult {
  const club = CLUBS[shot.club]
  const aimDeg = clamp(shot.aimDeg, -25, 25)
  const power = clamp(shot.power, 0.15, 1.05)
  const accuracy = clamp(shot.accuracy, -1, 1)

  const strikeQuality = 1 - Math.abs(accuracy) * 0.16
  const baseCarry = club.maxCarry * power * strikeQuality

  const windRad = (target.windDirDeg * Math.PI) / 180
  const windTail = Math.cos(windRad) * target.windSpeed
  const windCross = Math.sin(windRad) * target.windSpeed

  const carryDist = Math.max(12, baseCarry + windTail * 1.15 * club.windSens * (power * 0.8 + 0.2))
  const rollDist = Math.max(1, carryDist * club.rollFactor * clamp(1 + windTail * 0.015, 0.7, 1.3))
  const totalDist = carryDist + rollDist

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

  let points = 0
  let label = 'Miss'
  if (proximity <= 2.5) {
    points = 150
    label = 'PIN SEEKER!'
  } else if (onGreen) {
    const ratio = 1 - (proximity - 2.5) / Math.max(1, target.greenRadius - 2.5)
    points = Math.round(95 + ratio * 53)
    label = proximity <= 6 ? 'Tight!' : 'On Green'
  } else if (proximity <= 45) {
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

export function recommendClub(dist: number): ClubId {
  if (dist >= 232) return 'driver'
  if (dist >= 195) return 'wood3'
  if (dist >= 155) return 'iron5'
  if (dist >= 112) return 'iron8'
  return 'wedge'
}
