// Tests for Stackcade Daily Wheel, Plane Landing Simulator, Driving Range Simulator, and redirects.
// Runs entirely against an in-memory Drive; never touches live storage.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tsib-stackcade-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))

fs.mkdirSync(path.join(tmp, 'api_src'), { recursive: true })
fs.mkdirSync(path.join(tmp, 'src/data'), { recursive: true })
fs.mkdirSync(path.join(tmp, 'node_modules/@vercel/oidc'), { recursive: true })
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"commonjs"}')
fs.writeFileSync(path.join(tmp, 'node_modules/@vercel/oidc/index.js'), 'exports.getVercelOidcToken = async () => "test-oidc"')
fs.copyFileSync(path.join(root, 'src/data/casesCatalog.json'), path.join(tmp, 'src/data/casesCatalog.json'))
for (const f of fs.readdirSync(path.join(root, 'api_src'))) {
  fs.copyFileSync(path.join(root, 'api_src', f), path.join(tmp, 'api_src', f))
}
fs.appendFileSync(path.join(tmp, 'api_src/stackmarket-bank.js'), '\nmodule.exports._t = { seedStore, encryptSecrets, hashPin, setDriveSleepScale };\n')

process.env.VERCEL_ENV = 'production'
process.env.STACK_SIGNING_SECRET = 'test-signing-sc'
process.env.STACK_ENCRYPTION_SECRET = 'test-encryption-sc'
process.env.STACKMARKET_ADMIN_SECRET = 'test-admin-sc'

const drives = {
  'the-stack-data': { rev: 1, files: {} },
  'the-stack-flappy': { rev: 1, files: {} },
  'the-stack-blackjack': { rev: 1, files: {} },
}

globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url))
  const m = u.pathname.match(/drives\/([^/]+)\/fs\/(\w+)/)
  const name = m[1], op = m[2]
  const d = drives[name]
  const rev = () => 'r' + d.rev
  const p = u.searchParams.get('path')
  if (op === 'flush') return Response.json({ revision: rev() })
  if (op === 'read') {
    if (!(p in d.files)) return new Response('', { status: 404, headers: { 'drive-revision': rev() } })
    return new Response(d.files[p], { status: 200, headers: { 'drive-revision': rev() } })
  }
  if (op === 'write') {
    const want = u.searchParams.get('ifRevision')
    if (want && want !== rev()) return Response.json({ error: { code: 'revision_conflict', pending: false } }, { status: 409 })
    d.files[p] = String(opts.body || '')
    d.rev++
    return Response.json({ revision: rev() })
  }
  if (op === 'batch') {
    const b = JSON.parse(opts.body)
    if (b.ifRevision !== rev()) return Response.json({ error: { code: 'revision_conflict', pending: false } }, { status: 409 })
    for (const o of b.ops) d.files[o.path] = Buffer.from(o.content, 'base64').toString('utf8')
    d.rev++
    return Response.json({ revision: rev() })
  }
  throw new Error('unexpected drive op ' + op)
}

const req = createRequire(path.join(tmp, 'x.js'))
const bank = req(path.join(tmp, 'api_src/stackmarket-bank.js'))
const T = bank._t
T.setDriveSleepScale(0)
const seed = T.seedStore()
seed.state.lastDailyCashDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
for (const p of ['kermie', 'mattio', 'ian']) {
  seed.secrets[p] = { pinSalt: 's', pinHash: T.hashPin('1234', 's'), nonce: null, failedAttempts: 0, lockedUntil: null }
  seed.state.accounts[p].cash = 20000
  seed.state.accounts[p].claimed = true
}
drives['the-stack-data'].files['/stackmarket-bank.json'] = JSON.stringify({ state: seed.state, secretsEnc: T.encryptSecrets(seed.secrets), bankVersion: 1 })
const sw = req(path.join(tmp, 'api_src/stackcade-wheel.js'))
const planeSim = req(path.join(tmp, 'api_src/plane-sim.js'))
const golfSim = req(path.join(tmp, 'api_src/golf-sim.js'))
const planeLb = req(path.join(tmp, 'api_src/plane-leaderboard.js'))
const golfLb = req(path.join(tmp, 'api_src/golf-leaderboard.js'))
const arcade = req(path.join(tmp, 'api_src/arcade-rewards.js'))

const quiet = console.error
console.error = () => {}

async function call(handler, jar, body, extra = {}) {
  const headers = {}
  let out
  const res = {
    statusCode: 200,
    headersSent: false,
    setHeader(k, v) { headers[k.toLowerCase()] = v },
    getHeader(k) { return headers[k.toLowerCase()] },
    end(t) { this.headersSent = true; out = { status: this.statusCode, data: JSON.parse(t || '{}'), headers } },
  }
  const cookie = Object.entries(jar.c || {}).map(([k, v]) => k + '=' + v).join('; ')
  const hdr = {
    origin: 'https://thestackisback.com',
    host: 'thestackisback.com',
    cookie,
    'x-real-ip': jar.ip || '203.0.113.42',
    ...extra,
  }
  await handler(
    {
      method: body ? 'POST' : 'GET',
      headers: hdr,
      body: body ? Buffer.from(JSON.stringify(body)) : undefined,
      socket: { remoteAddress: '127.0.0.1' },
    },
    res
  )
  const sc = headers['set-cookie']
  for (const c of sc ? [].concat(sc) : []) {
    const kv = c.split(';')[0]
    const i = kv.indexOf('=')
    if (i > 0) jar.c[kv.slice(0, i)] = kv.slice(i + 1)
  }
  return out
}

// ============================================================================
// 1. Stackcade Daily Wheel odds, 1 spin/ET day, race protection, ledger entry
// ============================================================================
console.log('1) Stackcade Daily Wheel odds & EV')
{
  const counts = new Map()
  let evSum = 0
  for (let peg = 0; peg < sw.PEGS; peg++) {
    const o = sw.outcome(peg)
    assert.ok(sw.PAYOUTS.has(o.payout))
    assert.ok(o.wedge >= 0 && o.wedge < sw.VISUAL_WEDGES.length)
    assert.equal(sw.VISUAL_WEDGES[o.wedge].value, o.payout)
    counts.set(o.payout, (counts.get(o.payout) || 0) + 1)
    evSum += o.payout
  }
  assert.equal(counts.get(1000), 7000, '1k must be 70%')
  assert.equal(counts.get(5000), 2000, '5k must be 20%')
  assert.equal(counts.get(25000), 700, '25k must be 7%')
  assert.equal(counts.get(50000), 250, '50k must be 2.5%')
  assert.equal(counts.get(100000), 50, '100k must be 0.5%')
  assert.equal(evSum / sw.PEGS, 5200, 'EV must be exactly 5,200 SC')
  console.log('  PASS  Exact odds (70/20/7/2.5/0.5) & EV = 5,200 SC')
}

console.log('2) Stackcade Daily Wheel auth, 1 spin/ET day, ledger & concurrent race protection')
{
  // Seed bank & sign in as Kermie and Mattio
  const initGet = await call(bank, { c: {} }, null)
  assert.equal(initGet.status, 200)

  // Signed-out spin must fail 401
  const unauth = await call(bank, { c: {} }, { action: 'stackcade_wheel_spin' })
  assert.equal(unauth.status, 401)
  assert.equal(unauth.data.needsBank, true)

  const kermieJar = { c: {}, ip: '203.0.113.10' }
  const reg = await call(bank, kermieJar, { action: 'unlock', playerId: 'kermie', pin: '1234' })
  assert.equal(reg.status, 200)
  const beforeCash = 20000

  // First spin succeeds
  const spin1 = await call(bank, kermieJar, { action: 'stackcade_wheel_spin' })
  assert.equal(spin1.status, 200)
  assert.equal(spin1.data.ok, true)
  assert.ok(sw.PAYOUTS.has(spin1.data.payout))
  assert.equal(spin1.data.balance, beforeCash + spin1.data.payout)

  // Verify ledger entry saved in bank file
  const rawBank = JSON.parse(drives['the-stack-data'].files['/stackmarket-bank.json']).state
  const kLedger = rawBank.stackcadeWheel.kermie
  assert.equal(kLedger.lastDay, sw.easternDay())
  assert.equal(kLedger.spins, 1)
  assert.equal(kLedger.total, spin1.data.payout)
  assert.equal(kLedger.ledger.length, 1)
  assert.equal(kLedger.ledger[0].payout, spin1.data.payout)

  // Second spin same day blocked with 409 alreadySpun
  const spin2 = await call(bank, kermieJar, { action: 'stackcade_wheel_spin' })
  assert.equal(spin2.status, 409)
  assert.equal(spin2.data.alreadySpun, true)
  assert.equal(spin2.data.balance, beforeCash + spin1.data.payout)

  // Concurrent race test: Mattio fires 3 simultaneous spins
  const mattioJar = { c: {}, ip: '203.0.113.11' }
  const regM = await call(bank, mattioJar, { action: 'unlock', playerId: 'mattio', pin: '1234' })
  assert.equal(regM.status, 200)
  const mBefore = 20000

  const race = await Promise.all([
    call(bank, mattioJar, { action: 'stackcade_wheel_spin' }),
    call(bank, mattioJar, { action: 'stackcade_wheel_spin' }),
    call(bank, mattioJar, { action: 'stackcade_wheel_spin' }),
  ])
  const wins = race.filter((r) => r.status === 200 && r.data.ok)
  const blocked = race.filter((r) => r.status === 409 && r.data.alreadySpun)
  assert.equal(wins.length, 1, 'Exactly one concurrent spin may succeed')
  assert.equal(blocked.length, 2, 'Remaining concurrent spins must be rejected as alreadySpun')
  const rawAfterRace = JSON.parse(drives['the-stack-data'].files['/stackmarket-bank.json']).state
  assert.equal(rawAfterRace.stackcadeWheel.mattio.spins, 1)
  assert.equal(rawAfterRace.stackcadeWheel.mattio.ledger.length, 1)
  assert.equal(rawAfterRace.accounts.mattio.cash, mBefore + wins[0].data.payout)

  console.log('  PASS  Auth gate, 1/day limit, ledger entry, and 3-way concurrent race protection')
}

// ============================================================================
// 3. Plane Landing Simulator physics, server validation & SC payout
// ============================================================================
console.log('3) Plane Landing physics, automatic gear, server replay & SC payout')
{
  // Helper: fly a scripted autopilot approach for any seed to verify safe touchdown
  function flyAutopilot(seed, oldGear = true) {
    const sc = planeSim.scenarioFromSeed(seed)
    let st = planeSim.initialState(sc)
    const events = []
    let lastEv = null
    while (!st.landed && !st.crashed && st.tick < planeSim.MAX_TICKS) {
      const distToAim = 220 - st.x
      const targetAlt = distToAim > 0 ? Math.min(200, distToAim * 0.072) : 0
      const altErr = targetAlt - st.alt
      let pitch = Math.max(-8, Math.min(7, altErr * 0.18 - 0.8))
      if (st.alt < 6 && st.x > 60) pitch = 3.2 // gentle flare
      const bank = Math.max(-14, Math.min(14, -st.lateral * 0.45 - sc.crosswind * 1.15))
      const throttle = st.speed < 54 ? 0.66 : st.speed > 60 ? 0.34 : 0.48
      const gear = oldGear ? 1 : 0
      const ev = [st.tick, Math.round(throttle * 100), Math.round(pitch * 10) / 10, Math.round(bank * 10) / 10, 2, gear]
      if (!lastEv || ev.slice(1).join(',') !== lastEv.slice(1).join(',')) {
        events.push(ev)
        lastEv = ev
      }
      st = planeSim.stepPlane(st, { throttle: ev[1] / 100, pitch: ev[2], bank: ev[3], flaps: ev[4], gear: ev[5] === 1 }, sc)
    }
    return { st, events }
  }

  // Legacy gear events do not affect automatic gear.
  {
    const normal = flyAutopilot(12345, true)
    const legacyEvents = normal.events.map((ev, i) => [...ev.slice(0, 5), i % 2])
    assert.deepEqual(planeSim.replayPlane(12345, legacyEvents), planeSim.replayPlane(12345, normal.events))
    const crash = planeSim.replayPlane(12345, [[0, 0, -12, 20, 0, 1]])
    assert.equal(crash.ok, true)
    assert.equal(crash.crashed, true)
    assert.equal(crash.score, 0, 'Crashes still score 0')
  }

  // Live API flow with Kermie signed in
  const kermieJar = { c: {}, ip: '203.0.113.10' }
  const login = await call(bank, kermieJar, { action: 'unlock', playerId: 'kermie', pin: '1234' })
  assert.equal(login.status, 200)

  const startRes = await call(planeLb, kermieJar, { action: 'start' })
  assert.equal(startRes.status, 200)
  assert.ok(startRes.data.runToken && Number.isInteger(startRes.data.seed))

  const flight = flyAutopilot(startRes.data.seed, true)
  const expected = planeSim.replayPlane(startRes.data.seed, flight.events)
  assert.equal(expected.ok, true)
  assert.equal(expected.landed, true, 'Autopilot approach should land safely: ' + expected.reason)
  assert.ok(expected.score >= 400, 'Clean landing should score well, got ' + expected.score)

  const payRes = await call(bank, kermieJar, {
    action: 'arcade_payout',
    arcade: 'plane',
    runToken: startRes.data.runToken,
    run: { events: flight.events },
  })
  assert.equal(payRes.status, 200)
  assert.equal(payRes.data.ok, true)
  assert.equal(payRes.data.base, Math.floor(expected.score / 15))
  assert.equal(payRes.data.topBonus, arcade.TOP_BONUS)
  assert.equal(payRes.data.payout, Math.floor(expected.score / 15) + arcade.TOP_BONUS)

  // Replaying same runToken must not double-pay
  const dupRes = await call(bank, kermieJar, {
    action: 'arcade_payout',
    arcade: 'plane',
    runToken: startRes.data.runToken,
    run: { events: flight.events },
  })
  assert.equal(dupRes.status, 200)
  assert.equal(dupRes.data.duplicate, true)
  assert.equal(dupRes.data.balance, payRes.data.balance)

  // Invalid events rejected
  const badRes = await call(planeLb, kermieJar, {
    action: 'submit',
    player: 'Kermie',
    runToken: startRes.data.runToken,
    events: [[0, 999, 0, 0, 0, 1]],
  })
  assert.equal(badRes.status, 400)
  console.log('  PASS  Automatic gear, crash = 0, deterministic replay, SC payout (' + payRes.data.payout + ' SC), dedupe & validation')
}

// ============================================================================
// 4. Driving Range Simulator physics, server validation & SC payout
// ============================================================================
console.log('4) Driving Range 10-ball physics, server validation & SC payout')
{
  const kermieJar = { c: {}, ip: '203.0.113.10' }
  const login = await call(bank, kermieJar, { action: 'unlock', playerId: 'kermie', pin: '1234' })
  assert.equal(login.status, 200)

  const startRes = await call(golfLb, kermieJar, { action: 'start' })
  assert.equal(startRes.status, 200)
  assert.equal(startRes.data.targets.length, 10)

  // Build 10 valid aimed shots
  const shots = startRes.data.targets.map((t) => {
    const club = t.dist >= 232 ? 'driver' : t.dist >= 195 ? 'wood3' : t.dist >= 155 ? 'iron5' : t.dist >= 112 ? 'iron8' : 'wedge'
    const c = golfSim.CLUBS[club]
    const rawPower = Math.min(1.0, Math.max(0.25, t.dist / (c.maxCarry * (1 + c.rollFactor))))
    const aimDeg = Math.max(-20, Math.min(20, Math.round((Math.atan2(t.offsetX, t.dist) * 180) / Math.PI)))
    return { club, aimDeg, power: Math.round(rawPower * 100) / 100, accuracy: 0 }
  })
  const expected = golfSim.replayGolfRound(startRes.data.seed, shots)
  assert.equal(expected.ok, true)
  assert.ok(expected.score >= 600, 'Aimed round should score well, got ' + expected.score)

  const payRes = await call(bank, kermieJar, {
    action: 'arcade_payout',
    arcade: 'golf',
    runToken: startRes.data.runToken,
    run: { shots },
  })
  assert.equal(payRes.status, 200)
  assert.equal(payRes.data.ok, true)
  assert.equal(payRes.data.base, Math.floor(expected.score / 10))
  assert.equal(payRes.data.topBonus, arcade.TOP_BONUS)
  assert.equal(payRes.data.payout, Math.floor(expected.score / 10) + arcade.TOP_BONUS)

  // Reject wrong shot count
  const badShots = await call(golfLb, kermieJar, {
    action: 'submit',
    player: 'Kermie',
    runToken: startRes.data.runToken,
    shots: shots.slice(0, 5),
  })
  assert.equal(badShots.status, 400)
  console.log('  PASS  10-ball deterministic replay, SC payout (' + payRes.data.payout + ' SC), validation')
}

// ============================================================================
// 5. Redirects, Stats dropdown & Profile cleanup static checks
// ============================================================================
console.log('5) Redirects, Stats dropdown & Profile game removal')
{
  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8')
  const ppSrc = fs.readFileSync(path.join(root, 'src/views/PlayerPage.tsx'), 'utf8')
  const gpSrc = fs.readFileSync(path.join(root, 'src/views/GuestPlayerPage.tsx'), 'utf8')
  const scSrc = fs.readFileSync(path.join(root, 'src/views/Stackcade.tsx'), 'utf8')

  assert.ok(appSrc.includes("id: 'stackcade', label: 'Stackcade'"), 'Stackcade top tab present')
  assert.ok(appSrc.includes("id: 'stats', label: 'Stats', hasDropdown: true"), 'Stats dropdown tab present')
  assert.ok(appSrc.includes("return 'stackcade/flappy'"), 'Legacy flappy redirects to Stackcade')
  assert.ok(appSrc.includes("return 'stackcade/neon'"), 'Legacy neon redirects to Stackcade')
  assert.ok(appSrc.includes("if (p === 'matches')"), 'Stats deep link #/stats/matches works')
  assert.ok(appSrc.includes("if (p === 'recaps'"), 'Stats deep link #/stats/recaps works')
  assert.ok(appSrc.includes("if (p === 'maps'"), 'Stats deep link #/stats/maps works')
  assert.ok(!ppSrc.includes('<FlappyPhoenix'), 'PlayerPage no longer embeds FlappyPhoenix')
  assert.ok(!ppSrc.includes('<ChinConnect4'), 'PlayerPage no longer embeds ChinConnect4')
  assert.ok(!ppSrc.includes('<KermieBlackjack'), 'PlayerPage no longer embeds KermieBlackjack')
  assert.ok(ppSrc.includes('Play in Stackcade'), 'PlayerPage keeps Play in Stackcade link')
  assert.ok(!gpSrc.includes('<StackFishing'), 'GuestPlayerPage no longer embeds StackFishing')
  assert.ok(!gpSrc.includes('<IzziSolitaire'), 'GuestPlayerPage no longer embeds IzziSolitaire')
  assert.ok(gpSrc.includes('Play in Stackcade'), 'GuestPlayerPage keeps Play in Stackcade link')
  for (const slug of ['plane', 'golf', 'flappy', 'pool', 'solitaire', 'clump', 'omen', 'fishing', 'stack4', 'neon', 'roulette', 'stackjack']) {
    assert.ok(scSrc.includes(`slug: '${slug}'`), 'Stackcade includes game: ' + slug)
  }
  console.log('  PASS  All 12 Stackcade games, legacy redirects, Stats dropdown, and profile cleanup verified')
}

console.error = quiet
console.log('\nAll Stackcade tests passed.')

// Game names players see (Kermie renames, Dec 30)
{
  const sc = fs.readFileSync(new URL('../src/views/Stackcade.tsx', import.meta.url), 'utf8')
  for (const name of ['Pile-t Plane Landing', 'Stacking Range', '8 Ball Stack', 'Stackitaire']) assert.ok(sc.includes("title: '" + name + "'"), 'Stackcade card ' + name)
  for (const old of ['8 Ball Pool', "title: 'Solitaire'", "title: 'Plane Landing'", "title: 'Driving Range'"]) assert.ok(!sc.includes(old), 'old name gone: ' + old)
  const plane = fs.readFileSync(new URL('../src/components/PlaneLanding.tsx', import.meta.url), 'utf8')
  const golf = fs.readFileSync(new URL('../src/components/DrivingRange.tsx', import.meta.url), 'utf8')
  const sol = fs.readFileSync(new URL('../src/components/IzziSolitaire.tsx', import.meta.url), 'utf8')
  assert.ok(plane.includes('Pile-t Plane Landing Leaderboard') && !plane.includes('>Plane Landing'))
  assert.ok(golf.includes('<h3>Stacking Range Leaderboard</h3>') && !golf.includes('Driving Range'))
  assert.ok(sol.includes('STACKITAIRE</h2>') && !sol.includes('STACK SOLITAIRE'))
  console.log('ok Stackcade game names: Pile-t Plane Landing, Stacking Range, 8 Ball Stack, Stackitaire')
}


// ============================================================================
// 6. Pile-t Plane Landing: Landle-style analog controls + 12 Valorant maps
// ============================================================================
console.log('6) Pile-t Plane Landing: 12 Valorant maps & quantized analog control replay')
{
  assert.equal(planeSim.VALORANT_MAPS.length, 12, 'Should have 12 Valorant maps')
  const expectedMaps = ['ascent', 'bind', 'haven', 'split', 'icebox', 'breeze', 'fracture', 'pearl', 'lotus', 'sunset', 'abyss', 'corrode']
  for (const id of expectedMaps) {
    const sc = planeSim.scenarioFromSeed(424242, id)
    assert.equal(sc.mapId, id, 'Scenario should load map ' + id)
    assert.ok(sc.mapName && sc.runwayName && sc.runwayEnd >= 1050, 'Map metadata valid for ' + id)
    assert.ok(Math.abs(sc.crosswind) <= 8.2, 'Fair crosswind cap on ' + id)
  }

  // Fly a landing using quantized analog stick (sx, sy) and vertical lever (-2..100) on Split
  function flyAnalog(seed, mapId) {
    const sc = planeSim.scenarioFromSeed(seed, mapId)
    let st = planeSim.initialState(sc)
    const events = []
    let lastQ = null
    while (!st.landed && !st.crashed && st.tick < planeSim.MAX_TICKS) {
      const distToAim = 220 - st.x
      const targetAlt = distToAim > 0 ? Math.min(200, distToAim * 0.072) : 0
      const altErr = targetAlt - st.alt
      let desiredPitch = Math.max(-8, Math.min(7, altErr * 0.18 - 0.8))
      if (st.alt < 6 && st.x > 60) desiredPitch = 3.2
      const desiredBank = Math.max(-14, Math.min(14, -st.lateral * 0.45 - sc.crosswind * 1.15))
      // Map desired pitch/bank back to raw analog stick axes in [-1, 1]
      const sy = desiredPitch >= -1.5 ? (desiredPitch + 1.5) / 16 : (desiredPitch + 1.5) / 11
      const sx = desiredBank / 20
      // Use brake lever (-1) briefly when fast on early approach, else proportional throttle
      const lever = st.speed > 66 && st.x < -500 ? -1 : st.speed < 54 ? 66 : st.speed > 60 ? 34 : 48
      const q = planeSim.quantizeAnalogControl(sx, sy, lever, 2)
      if (!lastQ || lastQ.lever !== q.lever || lastQ.pitch !== q.pitch || lastQ.bank !== q.bank || lastQ.flaps !== q.flaps || lastQ.gear !== q.gear) {
        events.push([st.tick, q.lever, q.pitch, q.bank, q.flaps, q.gear])
        lastQ = q
      }
      st = planeSim.stepPlane(st, {
        throttle: q.lever > 0 ? q.lever / 100 : 0,
        brake: q.lever < 0 ? Math.min(1, -q.lever / 2) : 0,
        pitch: q.pitch,
        bank: q.bank,
        flaps: q.flaps,
        gear: q.gear === 1,
      }, sc)
    }
    return { state: st, grade: planeSim.gradeTouchdown(st), events }
  }

  // Signed-in analog landing on Split must replay identically, pay exact SC, and save mapName
  const mattioJar = { c: {}, ip: '203.0.113.11' }
  const login = await call(bank, mattioJar, { action: 'unlock', playerId: 'mattio', pin: '1234' })
  assert.equal(login.status, 200)
  const startRes = await call(planeLb, mattioJar, { action: 'start', mapId: 'split' })
  assert.equal(startRes.status, 200)
  assert.equal(startRes.data.mapId, 'split')
  assert.equal(startRes.data.scenario.mapId, 'split')

  const analogFlight = flyAnalog(startRes.data.seed, 'split')
  const srvReplay = planeSim.replayPlane(startRes.data.seed, analogFlight.events, 'split')
  assert.equal(srvReplay.ok, true)
  assert.equal(srvReplay.landed, true, 'Analog flight should land safely: ' + srvReplay.reason)
  assert.equal(srvReplay.score, analogFlight.grade.score, 'Client & server analog scores must match 1:1')
  assert.equal(srvReplay.mapId, 'split')
  assert.equal(srvReplay.mapName, 'Split')

  const payRes = await call(bank, mattioJar, {
    action: 'arcade_payout',
    arcade: 'plane',
    runToken: startRes.data.runToken,
    run: { events: analogFlight.events },
  })
  assert.equal(payRes.status, 200)
  assert.equal(payRes.data.ok, true)
  assert.equal(payRes.data.base, Math.floor(srvReplay.score / 15))
  const mattioEntry = (payRes.data.entries || []).find((e) => e.player === 'Mattio')
  assert.ok(mattioEntry && mattioEntry.mapName === 'Split', 'Leaderboard entry should record Valorant map landed')
  console.log('  PASS  12 Valorant maps, analog stick+lever replay 1:1 (' + srvReplay.score + ' pts on Split, ' + payRes.data.payout + ' SC), automatic gear')
}
