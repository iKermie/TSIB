export const TW = 1000
export const TH = 500
export const R = 11.5
export const MARGIN = 42
export const HEAD = 250
const STEP = 1 / 360
const FRICTION = 85
const DRAG = 0.55
const MAX_SPEED = 2000

export type Player = 0 | 1
export type Group = 'solids' | 'stripes'
export type Difficulty = 'easy' | 'normal'
export type Ball = { id: number; x: number; y: number; vx: number; vy: number; pocketed: boolean }
export type Pocket = { x: number; y: number; name: string }
export const POCKETS: Pocket[] = [
  { x: -5, y: -5, name: 'Top left' },
  { x: TW / 2, y: -12, name: 'Top middle' },
  { x: TW + 5, y: -5, name: 'Top right' },
  { x: -5, y: TH + 5, name: 'Bottom left' },
  { x: TW / 2, y: TH + 12, name: 'Bottom middle' },
  { x: TW + 5, y: TH + 5, name: 'Bottom right' },
]

type Shot = {
  firstHit: number | null
  potted: { id: number; pocket: number }[]
  rail: boolean
  breakShot: boolean
  legal: number[]
  called: number | null
  time: number
}

export type PoolGame = {
  balls: Ball[]
  turn: Player
  groups: [Group | null, Group | null]
  ballInHand: boolean
  breaking: boolean
  winner: Player | null
  message: string
  shots: [number, number]
  called: number | null
  shot: Shot | null
  difficulty: Difficulty
  soundEvents: number[]
  pottedBy?: [number, number]
  runToken?: string
}

export const COLORS = ['#f4eee6', '#f5c542', '#3b82f6', '#ef4444', '#a855f7', '#f97316', '#22c55e', '#b91c3b', '#15151a', '#f5c542', '#3b82f6', '#ef4444', '#a855f7', '#f97316', '#22c55e', '#b91c3b']

export function groupOf(id: number): Group | null {
  if (id >= 1 && id <= 7) return 'solids'
  if (id >= 9 && id <= 15) return 'stripes'
  return null
}
export const other = (p: Player): Player => (p === 0 ? 1 : 0)
export const opposite = (g: Group): Group => (g === 'solids' ? 'stripes' : 'solids')
export const playerName = (p: Player) => (p === 0 ? 'You' : 'Computer')

export function remaining(g: PoolGame, group: Group): number[] {
  return g.balls.filter((b) => !b.pocketed && groupOf(b.id) === group).map((b) => b.id)
}

export function legalTargets(g: PoolGame, p: Player = g.turn): number[] {
  const group = g.groups[p]
  if (!group) return g.balls.filter((b) => !b.pocketed && b.id !== 0 && b.id !== 8).map((b) => b.id)
  const left = remaining(g, group)
  if (left.length) return left
  return g.balls[8].pocketed ? [] : [8]
}

export function onEight(g: PoolGame, p: Player = g.turn): boolean {
  const t = legalTargets(g, p)
  return t.length === 1 && t[0] === 8
}

export function newPoolGame(difficulty: Difficulty = 'normal', rng: () => number = Math.random): PoolGame {
  const shuffle = (a: number[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const solids = shuffle([1, 2, 3, 4, 5, 6, 7])
  const stripes = shuffle([9, 10, 11, 12, 13, 14, 15])
  const slots: number[] = new Array(15).fill(0)
  slots[0] = solids.pop()!
  slots[4] = 8
  if (rng() < 0.5) {
    slots[10] = solids.pop()!
    slots[14] = stripes.pop()!
  } else {
    slots[10] = stripes.pop()!
    slots[14] = solids.pop()!
  }
  const rest = shuffle([...solids, ...stripes])
  for (let i = 0; i < 15; i++) if (!slots[i]) slots[i] = rest.pop()!

  const balls: Ball[] = new Array(16)
  balls[0] = { id: 0, x: HEAD, y: TH / 2, vx: 0, vy: 0, pocketed: false }
  let k = 0
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const id = slots[k++]
      balls[id] = {
        id,
        x: 720 + row * (2 * R * 0.8660254 + 0.08),
        y: TH / 2 + (col - row / 2) * (2 * R + 0.08),
        vx: 0, vy: 0, pocketed: false,
      }
    }
  }
  return {
    balls, turn: 0, groups: [null, null], ballInHand: true, breaking: true,
    winner: null, message: 'Your break. Aim at the rack and shoot.',
    shots: [0, 0], called: null, shot: null, difficulty, soundEvents: [],
  }
}

export function canPlace(g: PoolGame, x: number, y: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  if (x < R || x > TW - R || y < R || y > TH - R) return false
  if (g.breaking && x > HEAD) return false
  for (const p of POCKETS) if (Math.hypot(x - p.x, y - p.y) < 38) return false
  return g.balls.every((b) => b.id === 0 || b.pocketed || Math.hypot(b.x - x, b.y - y) >= 2 * R + 0.5)
}

export function placeCue(g: PoolGame, x: number, y: number): boolean {
  if (!g.ballInHand || g.shot || g.winner !== null || !canPlace(g, x, y)) return false
  const c = g.balls[0]
  c.x = x; c.y = y; c.vx = 0; c.vy = 0; c.pocketed = false
  return true
}

function findSpot(g: PoolGame, id: number, preferredX: number, preferredY: number): { x: number; y: number } {
  const free = (x: number, y: number) =>
    x >= R && x <= TW - R && y >= R && y <= TH - R &&
    POCKETS.every((p) => Math.hypot(x - p.x, y - p.y) >= 38) &&
    g.balls.every((b) => b.id === id || b.pocketed || Math.hypot(b.x - x, b.y - y) >= 2 * R + 1)
  if (free(preferredX, preferredY)) return { x: preferredX, y: preferredY }
  for (let radius = 8; radius <= 1100; radius += 8) {
    const n = Math.max(12, Math.ceil((2 * Math.PI * radius) / 10))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const x = preferredX + Math.cos(a) * radius
      const y = preferredY + Math.sin(a) * radius
      if (free(x, y)) return { x, y }
    }
  }
  return { x: preferredX, y: preferredY }
}

export function speedForPower(power: number): number {
  const p = Math.max(0.02, Math.min(1, power))
  return 100 + (MAX_SPEED - 100) * p
}

export function travelDistance(speed: number): number {
  return speed / DRAG - (FRICTION / (DRAG * DRAG)) * Math.log((FRICTION + DRAG * speed) / FRICTION)
}

export function speedForDistance(distance: number): number {
  let lo = 0, hi = MAX_SPEED
  if (distance <= 0) return 0
  if (travelDistance(hi) <= distance) return hi
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2
    if (travelDistance(mid) < distance) lo = mid
    else hi = mid
  }
  return hi
}

export function powerForSpeed(speed: number): number {
  return Math.max(0.04, Math.min(1, (speed - 100) / (MAX_SPEED - 100)))
}

export function shoot(g: PoolGame, angle: number, power: number): boolean {
  if (g.shot || g.winner !== null || !Number.isFinite(angle) || !Number.isFinite(power)) return false
  const c = g.balls[0]
  if (c.pocketed) return false
  const speed = speedForPower(power)
  c.vx = Math.cos(angle) * speed
  c.vy = Math.sin(angle) * speed
  g.shot = {
    firstHit: null, potted: [], rail: false, breakShot: g.breaking,
    legal: legalTargets(g), called: g.called, time: 0,
  }
  g.shots[g.turn]++
  g.ballInHand = false
  g.message = g.turn === 0 ? 'Balls rolling…' : 'Computer is shooting…'
  g.soundEvents.push(Math.min(1, power))
  return true
}

function pocketIndex(b: Ball): number {
  for (let i = 0; i < POCKETS.length; i++) {
    const p = POCKETS[i]
    const capture = i === 1 || i === 4 ? 25 : 27
    if (Math.hypot(b.x - p.x, b.y - p.y) < capture) return i
  }
  if (b.x < -R || b.x > TW + R || b.y < -R || b.y > TH + R) {
    let best = 0, dist = Infinity
    POCKETS.forEach((p, i) => {
      const d = Math.hypot(b.x - p.x, b.y - p.y)
      if (d < dist) { dist = d; best = i }
    })
    return best
  }
  return -1
}

function inSideGap(x: number) {
  return x < 26 || x > TW - 26 || Math.abs(x - TW / 2) < 22
}
function inEndGap(y: number) {
  return y < 26 || y > TH - 26
}

function physicsStep(g: PoolGame, dt: number) {
  const s = g.shot!
  const balls = g.balls
  for (const b of balls) {
    if (b.pocketed) continue
    const speed = Math.hypot(b.vx, b.vy)
    if (speed > 0) {
      const next = Math.max(0, speed - (FRICTION + DRAG * speed) * dt)
      const avg = (speed + next) / 2
      b.x += (b.vx / speed) * avg * dt
      b.y += (b.vy / speed) * avg * dt
      b.vx = next ? (b.vx / speed) * next : 0
      b.vy = next ? (b.vy / speed) * next : 0
    }
    const pi = pocketIndex(b)
    if (pi >= 0) {
      b.pocketed = true; b.vx = 0; b.vy = 0
      s.potted.push({ id: b.id, pocket: pi })
      if (g.soundEvents.length < 20) g.soundEvents.push(0.35)
      continue
    }

    let hit = 0
    if (b.y < R && !inSideGap(b.x)) {
      b.y = R
      if (b.vy < 0) { hit = Math.abs(b.vy); b.vy = -b.vy * 0.78; b.vx *= 0.98 }
    } else if (b.y > TH - R && !inSideGap(b.x)) {
      b.y = TH - R
      if (b.vy > 0) { hit = Math.abs(b.vy); b.vy = -b.vy * 0.78; b.vx *= 0.98 }
    }
    if (b.x < R && !inEndGap(b.y)) {
      b.x = R
      if (b.vx < 0) { hit = Math.max(hit, Math.abs(b.vx)); b.vx = -b.vx * 0.78; b.vy *= 0.98 }
    } else if (b.x > TW - R && !inEndGap(b.y)) {
      b.x = TW - R
      if (b.vx > 0) { hit = Math.max(hit, Math.abs(b.vx)); b.vx = -b.vx * 0.78; b.vy *= 0.98 }
    }
    if (hit > 0) {
      if (s.firstHit !== null) s.rail = true
      if (hit > 60 && g.soundEvents.length < 20) g.soundEvents.push(Math.min(0.5, hit / 1600))
    }
  }

  const min = 2 * R
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i]
    if (a.pocketed) continue
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j]
      if (b.pocketed) continue
      const dx = b.x - a.x, dy = b.y - a.y
      if (dx > min || dx < -min || dy > min || dy < -min) continue
      const d2 = dx * dx + dy * dy
      if (d2 >= min * min) continue
      const d = Math.sqrt(d2) || 0.001
      const nx = d2 ? dx / d : 1, ny = d2 ? dy / d : 0
      const overlap = (min - d) / 2
      a.x -= nx * overlap; a.y -= ny * overlap
      b.x += nx * overlap; b.y += ny * overlap
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
      if (a.id === 0 && s.firstHit === null) s.firstHit = b.id
      if (rel <= 0) continue
      const impulse = rel * 0.98
      a.vx -= impulse * nx; a.vy -= impulse * ny
      b.vx += impulse * nx; b.vy += impulse * ny
      if (rel > 40 && g.soundEvents.length < 20) g.soundEvents.push(Math.min(1, rel / 1100))
    }
  }
  s.time += dt
}

const accumulators = new WeakMap<PoolGame, number>()

export function advance(g: PoolGame, dt: number): boolean {
  if (!g.shot) return false
  let acc = (accumulators.get(g) || 0) + Math.max(0, dt)
  while (acc + 1e-12 >= STEP && g.shot) {
    physicsStep(g, STEP)
    acc -= STEP
    const moving = g.balls.some((b) => !b.pocketed && (b.vx !== 0 || b.vy !== 0))
    if (!moving || g.shot.time > 20) {
      for (const b of g.balls) { b.vx = 0; b.vy = 0 }
      finishShot(g)
      acc = 0
      break
    }
  }
  accumulators.set(g, Math.max(0, acc))
  return !g.shot
}

export function finishShot(g: PoolGame) {
  const s = g.shot
  if (!s) return
  g.shot = null
  const counts: [number, number] = g.pottedBy ? [g.pottedBy[0], g.pottedBy[1]] : [0, 0]
  counts[g.turn] += s.potted.filter((b) => b.id !== 0 && b.id !== 8).length
  g.pottedBy = counts
  const p = g.turn
  const o = other(p)
  const who = playerName(p)
  const scratched = s.potted.some((b) => b.id === 0)
  let foul = ''
  if (scratched) foul = 'cue ball scratched'
  else if (s.firstHit === null) foul = 'cue ball hit nothing'
  else if (!s.legal.includes(s.firstHit)) foul = 'first hit was on an illegal ball'
  else if (!s.rail && s.potted.length === 0) foul = 'no ball reached a rail or pocket'

  const eight = s.potted.find((b) => b.id === 8)
  if (eight) {
    if (s.breakShot) {
      const e = g.balls[8]
      const spot = findSpot(g, 8, 720, TH / 2)
      e.x = spot.x; e.y = spot.y; e.pocketed = false; e.vx = 0; e.vy = 0
    } else {
      const cleared = s.legal.length === 1 && s.legal[0] === 8
      const called = s.called === null || s.called === eight.pocket
      if (cleared && !foul && called) {
        g.winner = p
        g.message = p === 0 ? 'You sank the 8 ball. You win!' : 'Computer sank the 8 ball. Computer wins!'
      } else {
        g.winner = o
        const reason = !cleared ? 'sank the 8 ball too early' : foul ? 'sank the 8 ball on a foul' : 'sank the 8 ball in the wrong pocket'
        g.message = who + ' ' + reason + '. ' + (o === 0 ? 'You win!' : 'Computer wins!')
      }
      g.ballInHand = false
      return
    }
  }

  g.breaking = false
  const potted = s.potted.map((b) => b.id).filter((id) => id !== 0 && id !== 8)

  if (foul) {
    g.turn = o
    g.ballInHand = true
    g.called = null
    const c = g.balls[0]
    if (c.pocketed) {
      const spot = findSpot(g, 0, HEAD, TH / 2)
      c.x = spot.x; c.y = spot.y; c.pocketed = false
    }
    g.message = 'Foul by ' + (p === 0 ? 'you' : 'Computer') + ': ' + foul + '. ' + (o === 0 ? 'You have ball in hand.' : 'Computer has ball in hand.')
    return
  }

  let assigned = ''
  if (!g.groups[p]) {
    const groups = potted.map(groupOf).filter((x): x is Group => x !== null)
    if (groups.length) {
      const first = s.firstHit === null ? null : groupOf(s.firstHit)
      const chosen = first && groups.includes(first) ? first : groups[0]
      g.groups[p] = chosen
      g.groups[o] = opposite(chosen)
      assigned = 'You are ' + g.groups[0] + ', Computer is ' + g.groups[1] + '. '
    }
  }

  const mine = g.groups[p]
  const keep = mine !== null && potted.some((id) => groupOf(id) === mine)
  g.called = null
  if (keep) {
    g.turn = p
    g.message = assigned + (p === 0 ? 'Nice shot. Go again.' : 'Computer potted a ball and goes again.')
    if (onEight(g, p)) g.message += p === 0 ? ' Clear! Call a pocket and sink the 8.' : ' Computer is on the 8.'
  } else {
    g.turn = o
    g.message = assigned + (o === 0 ? 'Your turn.' : "Computer's turn.")
  }
}

export function cloneGame(g: PoolGame): PoolGame {
  return {
    ...g,
    balls: g.balls.map((b) => ({ ...b })),
    groups: [...g.groups] as [Group | null, Group | null],
    shots: [...g.shots] as [number, number],
    shot: g.shot ? { ...g.shot, potted: g.shot.potted.map((p) => ({ ...p })), legal: [...g.shot!.legal] } : null,
    pottedBy: g.pottedBy ? [g.pottedBy[0], g.pottedBy[1]] : [0, 0],
    soundEvents: [],
  }
}

export function runToEnd(g: PoolGame) {
  let n = 0
  while (g.shot && n < 250) {
    advance(g, 0.1)
    n++
  }
}

export function trace(g: PoolGame, angle: number, from: { x: number; y: number } = g.balls[0]) {
  const dx = Math.cos(angle), dy = Math.sin(angle)
  let distance = Infinity
  let ball: Ball | null = null
  if (dx > 1e-9) distance = Math.min(distance, (TW - R - from.x) / dx)
  if (dx < -1e-9) distance = Math.min(distance, (R - from.x) / dx)
  if (dy > 1e-9) distance = Math.min(distance, (TH - R - from.y) / dy)
  if (dy < -1e-9) distance = Math.min(distance, (R - from.y) / dy)
  distance = Math.max(0, distance)
  for (const b of g.balls) {
    if (b.id === 0 || b.pocketed) continue
    const ox = b.x - from.x, oy = b.y - from.y
    const proj = ox * dx + oy * dy
    if (proj <= 0) continue
    const perp = ox * ox + oy * oy - proj * proj
    const rr = 4 * R * R
    if (perp > rr) continue
    const t = proj - Math.sqrt(Math.max(0, rr - perp))
    if (t >= 0 && t < distance) { distance = t; ball = b }
  }
  return { x: from.x + dx * distance, y: from.y + dy * distance, distance, ball }
}

function clearPath(g: PoolGame, ax: number, ay: number, bx: number, by: number, ignore: number[], width = 2 * R - 0.4): boolean {
  const dx = bx - ax, dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-8) return true
  for (const b of g.balls) {
    if (b.pocketed || ignore.includes(b.id)) continue
    const t = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.y - ay) * dy) / len2))
    const x = ax + dx * t, y = ay + dy * t
    if (Math.hypot(b.x - x, b.y - y) < width) return false
  }
  return true
}

type Candidate = {
  angle: number
  power: number
  score: number
  target: number
  pocket: number | null
  cx?: number
  cy?: number
}

function potCandidates(g: PoolGame, cx: number, cy: number, p: Player): Candidate[] {
  const out: Candidate[] = []
  for (const id of legalTargets(g, p)) {
    const b = g.balls[id]
    for (let pi = 0; pi < POCKETS.length; pi++) {
      const pocket = POCKETS[pi]
      const tx = pi === 1 || pi === 4 ? pocket.x : pocket.x < TW / 2 ? 0 : TW
      const ty = pocket.y < TH / 2 ? 0 : TH
      let ux = tx - b.x, uy = ty - b.y
      const objectDist = Math.hypot(ux, uy)
      if (objectDist < 1) continue
      ux /= objectDist; uy /= objectDist

      if ((pi === 1 || pi === 4) && Math.abs(uy) < 0.42) continue
      if (pi !== 1 && pi !== 4 && (Math.abs(ux) < 0.22 || Math.abs(uy) < 0.22)) continue

      const gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R
      if (gx < R - 2 || gx > TW - R + 2 || gy < R - 2 || gy > TH - R + 2) continue
      const dx = gx - cx, dy = gy - cy
      const cueDist = Math.hypot(dx, dy)
      if (cueDist < 0.5) continue
      const cut = (dx * ux + dy * uy) / cueDist
      if (cut < 0.28) continue
      if (!clearPath(g, cx, cy, gx, gy, [0, id])) continue
      if (!clearPath(g, b.x, b.y, tx, ty, [0, id])) continue

      const objectSpeed = speedForDistance(objectDist + 85)
      const impactSpeed = objectSpeed / Math.max(0.28, cut * 0.98)
      const needed = speedForDistance(cueDist + travelDistance(impactSpeed))
      const power = powerForSpeed(needed * 1.06)
      const score = 100 * cut - (cueDist + objectDist) * 0.035
      out.push({ angle: Math.atan2(dy, dx), power, score, target: id, pocket: pi, cx, cy })
    }
  }
  return out.sort((a, b) => b.score - a.score)
}

export type ComputerShot = { angle: number; power: number; x: number; y: number; called: number | null }

export function chooseComputerShot(g: PoolGame, rng: () => number = Math.random): ComputerShot {
  const p = g.turn
  const cue = g.balls[0]
  let candidates: Candidate[] = []

  if (g.ballInHand) {
    for (const id of legalTargets(g, p)) {
      const b = g.balls[id]
      for (const pocket of POCKETS) {
        const d = Math.hypot(pocket.x - b.x, pocket.y - b.y) || 1
        const ux = (pocket.x - b.x) / d, uy = (pocket.y - b.y) / d
        const x = b.x - ux * 110, y = b.y - uy * 110
        if (!canPlace(g, x, y)) continue
        for (const c of potCandidates(g, x, y, p)) {
          if (c.target === id) candidates.push(c)
        }
      }
    }
    candidates.sort((a, b) => b.score - a.score)
    if (!candidates.length) candidates = potCandidates(g, cue.x, cue.y, p)
  } else {
    candidates = potCandidates(g, cue.x, cue.y, p)
  }

  const simulate = (c: Candidate) => {
    const sim = cloneGame(g)
    if (g.ballInHand && c.cx !== undefined && c.cy !== undefined) placeCue(sim, c.cx, c.cy)
    sim.called = onEight(g, p) ? c.pocket : null
    shoot(sim, c.angle, c.power)
    const shot = sim.shot!
    runToEnd(sim)
    let score = c.score
    if (sim.winner === p) score += 10000
    else if (sim.winner === other(p)) score -= 10000
    else {
      const fouled = sim.ballInHand && sim.turn !== p
      if (fouled) score -= 500
      else if (sim.turn === p) score += 250
      if (shot.firstHit === null || !shot.legal.includes(shot.firstHit)) score -= 200
    }
    return { c, score }
  }

  let best: { c: Candidate; score: number } | null = null
  const selected: Candidate[] = []
  const seen = new Set<string>()
  for (const c of candidates) {
    const key = c.target + ':' + c.pocket
    if (seen.has(key)) continue
    seen.add(key)
    selected.push(c)
    if (selected.length >= 8) break
  }
  for (const c of selected) {
    const result = simulate(c)
    if (!best || result.score > best.score) best = result
  }

  if (!best || best.score < 100) {
    const targets = legalTargets(g, p).map((id) => g.balls[id])
    let positions = [{ x: cue.x, y: cue.y }]
    if (g.ballInHand) {
      positions = []
      for (let x = 80; x <= TW - 80; x += 140) {
        for (let y = 70; y <= TH - 70; y += 90) {
          if (canPlace(g, x, y)) positions.push({ x, y })
        }
      }
      if (!positions.length) positions = [{ x: cue.x, y: cue.y }]
    }
    const fallback: Candidate[] = []
    for (const pos of positions) {
      for (const b of targets) {
        const d = Math.hypot(b.x - pos.x, b.y - pos.y)
        const direct = Math.atan2(b.y - pos.y, b.x - pos.x)
        if (clearPath(g, pos.x, pos.y, b.x, b.y, [0, b.id])) {
          fallback.push({ angle: direct, power: Math.min(0.75, powerForSpeed(speedForDistance(d + 650))), score: -d * 0.02, target: b.id, pocket: null, cx: pos.x, cy: pos.y })
        } else if (!g.ballInHand) {
          const mirrors = [
            { x: b.x, y: 2 * R - b.y },
            { x: b.x, y: 2 * (TH - R) - b.y },
            { x: 2 * R - b.x, y: b.y },
            { x: 2 * (TW - R) - b.x, y: b.y },
          ]
          for (const m of mirrors) {
            const md = Math.hypot(m.x - pos.x, m.y - pos.y)
            fallback.push({ angle: Math.atan2(m.y - pos.y, m.x - pos.x), power: Math.min(0.85, powerForSpeed(speedForDistance(md + 850))), score: -30 - md * 0.02, target: b.id, pocket: null, cx: pos.x, cy: pos.y })
          }
        }
      }
    }
    fallback.sort((a, b) => b.score - a.score)
    for (const c of fallback.slice(0, 10)) {
      if (c.pocket === null && onEight(g, p)) {
        const sim = cloneGame(g)
        if (g.ballInHand && c.cx !== undefined && c.cy !== undefined) placeCue(sim, c.cx, c.cy)
        shoot(sim, c.angle, c.power)
        const sh = sim.shot!
        runToEnd(sim)
        const e = sh.potted.find((b) => b.id === 8)
        c.pocket = e ? e.pocket : 0
      }
      const result = simulate(c)
      if (!best || result.score > best.score) best = result
    }
  }

  if (!best) {
    const target = g.balls[legalTargets(g, p)[0] ?? 8]
    let x = cue.x, y = cue.y
    if (g.ballInHand) {
      for (let a = 0; a < 16; a++) {
        const ang = a * Math.PI / 8
        const nx = target.x + Math.cos(ang) * 100, ny = target.y + Math.sin(ang) * 100
        if (canPlace(g, nx, ny)) { x = nx; y = ny; break }
      }
    }
    return { angle: Math.atan2(target.y - y, target.x - x), power: 0.5, x, y, called: onEight(g, p) ? 0 : null }
  }

  const c = best.c
  const spread = g.difficulty === 'easy' ? 0.025 : 0.0065
  const miss = rng() < (g.difficulty === 'easy' ? 0.22 : 0.1) ? 2.5 : 1
  const error = (rng() + rng() + rng() - 1.5) * spread * miss
  return {
    angle: c.angle + error,
    power: Math.max(0.04, Math.min(1, c.power * (1 + (rng() - 0.5) * 0.08))),
    x: c.cx ?? cue.x,
    y: c.cy ?? cue.y,
    called: onEight(g, p) ? c.pocket : null,
  }
}

export function poolScore(g: PoolGame): number {
  const potted = g.pottedBy?.[0] ?? 0
  return potted * 100 + (g.winner === 0 ? (g.difficulty === 'normal' ? 1000 : 500) : 0)
}
