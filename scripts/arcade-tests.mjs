// Arcade StackCash payout checks against an in-memory Drive.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tsib-sec-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
fs.mkdirSync(path.join(tmp, 'api_src'), { recursive: true })
fs.mkdirSync(path.join(tmp, 'src/data'), { recursive: true })
fs.mkdirSync(path.join(tmp, 'node_modules/@vercel/oidc'), { recursive: true })
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"commonjs"}')
fs.writeFileSync(path.join(tmp, 'node_modules/@vercel/oidc/index.js'), 'exports.getVercelOidcToken = async () => "test-oidc"')
fs.copyFileSync(path.join(root, 'src/data/casesCatalog.json'), path.join(tmp, 'src/data/casesCatalog.json'))
for (const f of fs.readdirSync(path.join(root, 'api_src'))) fs.copyFileSync(path.join(root, 'api_src', f), path.join(tmp, 'api_src', f))
fs.appendFileSync(path.join(tmp, 'api_src/stackmarket-bank.js'), '\nmodule.exports._t = { seedStore, encryptSecrets, decryptSecrets, issueToken, loadStore, saveStore, hashPin, bjTable, pinGate, ipBucket, registerIpFailure, setDriveSleepScale };\n')

process.env.VERCEL_ENV = 'production'
process.env.STACK_SIGNING_SECRET = 'test-signing'
process.env.STACK_ENCRYPTION_SECRET = 'test-encryption'
process.env.STACKMARKET_ADMIN_SECRET = 'test-admin'

const drives = { 'the-stack-data': { rev: 1, files: {} }, 'the-stack-flappy': { rev: 1, files: {} }, 'the-stack-blackjack': { rev: 1, files: {} } }
const staleReads = {}
let ops = []
let afterBatch = null
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url))
  const m = u.pathname.match(/drives\/([^/]+)\/fs\/(\w+)/)
  const name = m[1], op = m[2]
  const d = drives[name]
  const rev = () => 'r' + d.rev
  const p = u.searchParams.get('path')
  ops.push(name + ':' + op)
  if (op === 'flush') return Response.json({ revision: rev() })
  if (op === 'read') {
    if (staleReads[name + p]) return new Response(staleReads[name + p], { status: 200, headers: { 'drive-revision': 'r-old' } })
    if (!(p in d.files)) return new Response('', { status: 404, headers: { 'drive-revision': rev() } })
    return new Response(d.files[p], { status: 200, headers: { 'drive-revision': rev() } })
  }
  if (op === 'batch') {
    const b = JSON.parse(opts.body)
    if (b.ifRevision !== rev()) return Response.json({ error: { code: 'revision_conflict', pending: false } }, { status: 409 })
    for (const o of b.ops) d.files[o.path] = Buffer.from(o.content, 'base64').toString('utf8')
    d.rev++
    if (afterBatch) { const f = afterBatch; afterBatch = null; await f(d) }
    return Response.json({ revision: rev() })
  }
  if (op === 'write') {
    const want = u.searchParams.get('ifRevision')
    if (want && want !== rev()) return new Response('', { status: 409 })
    d.files[p] = String(opts.body); d.rev++
    return Response.json({ revision: rev() })
  }
  throw new Error('unexpected drive op ' + op)
}

const req = createRequire(path.join(tmp, 'x.js'))
function instance(name) {
  for (const k of Object.keys(req.cache)) if (k.startsWith(path.join(tmp, 'api_src'))) delete req.cache[k]
  return req(path.join(tmp, 'api_src', name + '.js'))
}
const quiet = console.error
console.error = () => {}

async function call(handler, jar, body, extra = {}) {
  const headers = {}
  let out
  const res = {
    statusCode: 200, headersSent: false,
    setHeader(k, v) { headers[k.toLowerCase()] = v },
    getHeader(k) { return headers[k.toLowerCase()] },
    end(t) { this.headersSent = true; out = { status: this.statusCode, data: JSON.parse(t || '{}'), headers } },
  }
  const cookie = Object.entries(jar.c).map(([k, v]) => k + '=' + v).join('; ')
  const hdr = { origin: 'https://thestackisback.com', host: 'thestackisback.com', cookie, 'x-real-ip': jar.ip || '203.0.113.' + (jar.n || 1), ...extra }
  await handler({ method: body ? 'POST' : 'GET', headers: hdr, body: body ? Buffer.from(JSON.stringify(body)) : undefined, socket: { remoteAddress: '127.0.0.1' } }, res)
  const sc = headers['set-cookie']
  for (const c of sc ? [].concat(sc) : []) {
    const kv = c.split(';')[0]; const i = kv.indexOf('=')
    const k = kv.slice(0, i), v = kv.slice(i + 1)
    if (v) jar.c[k] = v; else delete jar.c[k]
  }
  return out
}
let jn = 0
const jar = (ip) => ({ c: {}, n: ++jn, ip })
const clone = (j) => ({ ...j, c: { ...j.c } })
const admin = (h, body) => call(h, jar(), body, { 'x-stackmarket-secret': 'test-admin' })

let bank = instance('stackmarket-bank')
const T = bank._t
const seed = T.seedStore()
seed.state.lastDailyCashDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
for (const p of ['kermie', 'ryan', 'ian', 'norm', 'mattio']) {
  seed.secrets[p] = { pinSalt: 's', pinHash: T.hashPin('1234', 's'), nonce: null, failedAttempts: 0, lockedUntil: null }
  seed.state.accounts[p].cash = 20000
  seed.state.accounts[p].claimed = true
}
seed.state.blackjack = { games: {}, rigUsed: { kermie: true }, stats: {} }
const BFILE = '/stackmarket-bank.json'
drives['the-stack-data'].files[BFILE] = JSON.stringify({ state: seed.state, secretsEnc: T.encryptSecrets(seed.secrets), bankVersion: 1 })
const disk = () => JSON.parse(drives['the-stack-data'].files[BFILE])
const sideDisk = () => JSON.parse(drives['the-stack-blackjack'].files['/tables.json'] || '{"version":0,"tables":{}}')
const diskSecrets = async () => (await T.decryptSecrets(disk())).secrets
async function mutateDisk(fn) {
  const d = disk(); const s = (await T.decryptSecrets(d)).secrets
  fn(d.state, s)
  drives['the-stack-data'].files[BFILE] = JSON.stringify({ state: d.state, secretsEnc: T.encryptSecrets(s), bankVersion: d.bankVersion + 1 })
  drives['the-stack-data'].rev++
}
const tests = []
const t = (name, fn) => tests.push([name, fn])
const login = (j, playerId, pin = '1234') => call(bank, j, { action: 'unlock', playerId, pin, compact: true })
drives['the-stack-flappy'].files['/flappy-leaderboard.json'] = JSON.stringify({ entries: [{ id: 'flappy-norm', player: 'Norm', score: 30, rank: 'Platinum', updatedAt: '2026-12-20T00:00:00Z' }] })
const boards = {}
for (const n of ['flappy', 'pool', 'ump', 'wanted']) boards[n] = req(path.join(tmp, 'api_src', n + '-leaderboard.js'))
const rewards = req(path.join(tmp, 'api_src/arcade-rewards.js'))
const cash = (p) => disk().state.accounts[p].cash
const realNow = Date.now
let skew = 0
Date.now = () => realNow() + skew
const advance = (ms) => { skew += ms }
async function player(id) { const j = jar(); assert.equal((await login(j, id)).status, 200); return j }
async function token(j, game) {
  const api = game === 'solitaire' ? boards.pool : boards[game]
  const body = game === 'pool' || game === 'solitaire' ? { action: 'start_run', game } : { action: 'start_run', player: game === 'flappy' ? undefined : 'Guest' }
  const r = await call(api, j, body)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data.runToken
}
const pay = (j, arcade, runToken, run) => call(bank, j, { action: 'arcade_payout', arcade, runToken, run: { finished: true, ...run } })
const runs = {
  pool: { won: true, potted: 8, shots: 20, difficulty: 'normal' },
  solitaire: { score: 700, timeSec: 300, moves: 120 },
  ump: { score: 1000, pitches: 12, correct: 10, avgSpeedMs: 800, mode: 'practice', dateKey: 'practice' },
  wanted: { level: 10, elapsedMs: 30000 },
}
// Seed each board with a leader so the first run isn't #1.
const seedBoard = (file, entry) => { drives['the-stack-flappy'].files[file] = JSON.stringify({ entries: [entry], usedRuns: [] }) }
seedBoard('/pool_leaderboard.json', { player: 'Chin', score: 2300, won: true, potted: 13, shots: 15, difficulty: 'normal', wins: 1, losses: 0, updatedAt: '2026-12-20T00:00:00Z' })
seedBoard('/solitaire_leaderboard.json', { player: 'Chin', score: 900, timeSec: 200, moves: 100, won: true, wins: 1, losses: 0, updatedAt: '2026-12-20T00:00:00Z' })
seedBoard('/ump_leaderboard.json', { id: 'ump-chin', player: 'Chin', score: 3000, accuracy: 100, avgSpeedMs: 500, pitches: 30, correct: 30, mode: 'daily', badge: '', dateKey: '2026-12-20', updatedAt: '2026-12-20T00:00:00Z' })
seedBoard('/stack-wanted.json', { id: 'wanted-chin', player: 'Chin', level: 80, found: 79, timeMs: 200000, updatedAt: '2026-12-20T00:00:00Z' })

function flapLog(seed, want, off = 25) {
  const rand = boards.flappy.createRng(seed)
  let y = 720 * 0.42, vy = 0, score = 0, spawn = 0, pipes = [], tick = 0
  const flaps = [0]
  const dt = 1 / 60
  while (tick < 30000) {
    if (tick === 0) vy = -455
    else if (score < want) {
      const next = pipes.find((p) => p.x + 74 + 13 > 128)
      const aim = next ? next.gapY + off : 300
      if (y > aim && vy > 0) { flaps.push(tick); vy = -455 }
    }
    vy += 1680 * dt; y += vy * dt; spawn -= dt
    if (spawn <= 0) { const gap = Math.max(146, 180 - score * 1.15); pipes.push({ x: 500, gapY: 70 + gap / 2 + rand() * (720 - 86 - 140 - gap), gap, scored: false }); spawn = 1.55 - Math.min(0.28, score * 0.008) }
    const speed = Math.min(236, 158 + score * 2.1)
    for (const p of pipes) { p.x -= speed * dt; if (!p.scored && p.x + 74 < 128) { p.scored = true; score++ } }
    if (pipes.length && pipes[0].x + 74 <= -20) pipes = pipes.filter((p) => p.x + 74 > -20)
    if (score >= want) break
    tick++
  }
  const sim = boards.flappy.replayFlappy(seed, flaps)
  return { flaps, score: sim.score, ok: sim.ok }
}
async function flappyRun(j, want) {
  let r, log
  outer: for (let n = 0; n < 50; n++) {
    r = await call(boards.flappy, j, { action: 'start_run' })
    assert.equal(r.status, 200)
    for (const off of [25, 20, 30, 15, 35]) { log = flapLog(r.data.seed, want, off); if (log.ok && log.score >= want) break outer }
  }
  assert(log.ok && log.score >= want, 'flap log ' + JSON.stringify({ s: log.score, ok: log.ok }))
  advance(60000)
  return { token: r.data.runToken, run: { score: log.score, flaps: log.flaps } }
}

t('payout formulas', async () => {
  const f = rewards.basePayout
  assert.equal(f('flappy', { score: 12 }), 24)
  assert.equal(f('pool', { won: true, difficulty: 'normal', potted: 8 }), 75)
  assert.equal(f('pool', { won: true, difficulty: 'easy', potted: 8 }), 40)
  assert.equal(f('pool', { won: false, difficulty: 'normal', potted: 5 }), 25)
  assert.equal(f('solitaire', { score: 719 }), 85)
  assert.equal(f('ump', { score: 1239 }), 61)
  assert.equal(f('ump', { score: -300 }), 0)
  assert.equal(f('wanted', { level: 10 }), 30)
  assert.equal(f('wanted', { level: 90 }), 150)
})

t('signed-out players are refused and unpaid posting still works', async () => {
  const a = jar()
  ops = []
  const r = await pay(a, 'pool', 'x.y', runs.pool)
  assert.equal(r.status, 401)
  assert.equal(r.data.needsBank, true)
  assert.equal(r.data.error, 'Sign in to earn SC')
  assert.deepEqual(ops, [])
  const tk = await token(a, 'pool')
  const free = await call(boards.pool, a, { action: 'submit', game: 'pool', player: 'Doof', runToken: tk, finished: true, ...runs.pool })
  assert.equal(free.status, 200)
  const k = await player('kermie')
  const before = cash('kermie')
  assert.equal((await pay(k, 'pool', tk, runs.pool)).status, 409)
  assert.equal(cash('kermie'), before)
})

const basis = { pool: 75, solitaire: 85, ump: 50, wanted: 30 }
for (const game of Object.keys(basis)) {
  t(game + ' pays once per run', async () => {
    const k = await player('kermie')
    const tk = await token(k, game)
    advance(40000)
    const before = cash('kermie')
    const r = await pay(k, game, tk, runs[game])
    assert.equal(r.status, 200, JSON.stringify(r.data))
    assert.equal(r.data.payout, basis[game])
    assert.equal(r.data.player, 'Kermie')
    assert.equal(r.data.balance, before + basis[game])
    assert.equal(cash('kermie'), before + basis[game])
    const again = await pay(k, game, tk, runs[game])
    assert.equal(again.status, 200)
    assert.equal(again.data.duplicate, true)
    assert.equal(cash('kermie'), before + basis[game])
  })
}

t('flappy pays 2 per replayed pipe, once', async () => {
  const k = await player('kermie')
  const f = await flappyRun(k, 5)
  const before = cash('kermie')
  const r = await pay(k, 'flappy', f.token, f.run)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.base, f.run.score * 2)
  assert.equal(cash('kermie'), before + f.run.score * 2)
  assert.equal((await pay(k, 'flappy', f.token, f.run)).data.duplicate, true)
  assert.equal(cash('kermie'), before + f.run.score * 2)
  const g = await flappyRun(k, 3)
  assert.equal((await pay(k, 'flappy', g.token, { ...g.run, score: g.run.score + 1 })).status, 400)
  const h = await flappyRun(k, 2)
  const low = await pay(k, 'flappy', h.token, h.run)
  assert.equal(low.data.payout, h.run.score * 2)
  assert.equal((await pay(k, 'flappy', h.token, h.run)).data.duplicate, true)
  const i = await flappyRun(k, f.run.score + 2)
  const pb = await pay(k, 'flappy', i.token, i.run)
  assert.equal(pb.data.pbBonus, 25)
  assert.equal(pb.data.payout, i.run.score * 2 + 25)
})

t('pool easy and loss payouts', async () => {
  const k = await player('ryan')
  const a = await pay(k, 'pool', await token(k, 'pool'), { ...runs.pool, difficulty: 'easy' })
  assert.equal(a.data.payout, 40)
  const b = await pay(k, 'pool', await token(k, 'pool'), { ...runs.pool, won: false, potted: 6 })
  assert.equal(b.data.payout, 30)
})

t('wanted per-run max is 150', async () => {
  const k = await player('mattio')
  const tk = await token(k, 'wanted')
  advance(150000)
  const r = await pay(k, 'wanted', tk, { level: 70, elapsedMs: 150000 })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.payout, 150)
})

const better = { pool: { ...runs.pool, potted: 10 }, solitaire: { ...runs.solitaire, score: 800 }, ump: { ...runs.ump, score: 1200 }, wanted: { level: 12, elapsedMs: 40000 } }
const topper = { pool: { ...runs.pool, potted: 14 }, solitaire: { ...runs.solitaire, score: 1000 }, ump: { ...runs.ump, score: 4000, pitches: 25, correct: 25 }, wanted: { level: 90, elapsedMs: 200000 } }
const topper2 = { pool: { ...runs.pool, potted: 14 }, solitaire: { ...runs.solitaire, score: 1100 }, ump: { ...runs.ump, score: 4200, pitches: 25, correct: 25 }, wanted: { level: 91, elapsedMs: 200000 } }
for (const game of Object.keys(better)) {
  t(game + ' PB and one-time #1 bonus', async () => {
    const k = await player('kermie')
    const go = async (run, wait) => { const tk = await token(k, game); advance(wait); const r = await pay(k, game, tk, run); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data }
    const a = await go(better[game], 50000)
    assert.equal(a.pbBonus, 25); assert.equal(a.topBonus, 0)
    const b = await go(topper[game], 210000)
    assert.equal(b.pbBonus, 25); assert.equal(b.topBonus, 100)
    assert.equal(b.payout, b.base + 125)
    const c = await go(topper2[game], 210000)
    assert.equal(c.topBonus, 0)
    const d = await go(runs[game], 50000)
    assert.equal(d.pbBonus, 0); assert.equal(d.topBonus, 0)
  })
}

t('flappy #1 bonus', async () => {
  const k = await player('kermie')
  const d = JSON.parse(drives['the-stack-flappy'].files['/flappy-leaderboard.json'])
  d.entries = d.entries.map((e) => e.player === 'Norm' ? { ...e, score: 9 } : e.player === 'Kermie' ? { ...e, score: 2 } : e)
  drives['the-stack-flappy'].files['/flappy-leaderboard.json'] = JSON.stringify(d); drives['the-stack-flappy'].rev++
  const f = await flappyRun(k, 10)
  const r = await pay(k, 'flappy', f.token, f.run)
  assert.equal(r.data.topBonus, 100)
  assert.equal(r.data.payout, f.run.score * 2 + 125)
  const g = await flappyRun(k, f.run.score + 1)
  assert.equal((await pay(k, 'flappy', g.token, g.run)).data.topBonus, 0)
})

t('concurrent replays pay once', async () => {
  const k = await player('norm')
  const tk = await token(k, 'pool')
  const before = cash('norm')
  await Promise.all([pay(k, 'pool', tk, runs.pool), pay(k, 'pool', tk, runs.pool), pay(k, 'pool', tk, runs.pool)])
  assert.equal(cash('norm'), before + 75)
})

t('tokens are tied to their player and bounds hold', async () => {
  const k = await player('ian')
  const o = await player('ryan')
  const tk = await token(k, 'pool')
  assert.equal((await pay(o, 'pool', tk, runs.pool)).status, 400)
  assert.equal((await pay(k, 'pool', tk, { ...runs.pool, potted: 99 })).status, 400)
  assert.equal((await pay(k, 'solitaire', tk, runs.solitaire)).status, 400)
  for (const g of ['neon', 'roulette', 'spidershot', '__proto__']) assert.equal((await pay(k, g, tk, runs.pool)).status, 400)
  const arcadeFlappy = (await call(boards.pool, k, { action: 'start_run', game: 'flappy' })).data.runToken
  assert.equal((await pay(k, 'flappy', arcadeFlappy, { score: 5, flaps: [0] })).status, 400)
  const u = await token(k, 'ump'); advance(20000)
  assert.equal((await pay(k, 'ump', u, { ...runs.ump, score: 5000 })).status, 400)
  const r = await pay(k, 'pool', tk, { ...runs.pool, player: 'Ryan', payout: 1000000 })
  assert.equal(r.data.player, 'Ian'); assert.equal(r.data.payout, 75)
})

t('no daily cap and no wager accounting', async () => {
  const k = await player('mattio')
  const w0 = JSON.stringify(disk().state.wagerTotals || null)
  const before = cash('mattio')
  let earned = 0
  for (let i = 0; i < 8; i++) {
    const r = await pay(k, 'pool', await token(k, 'pool'), runs.pool)
    assert.equal(r.status, 200)
    assert.equal(r.data.base, 75)
    earned += r.data.payout
  }
  assert.equal(cash('mattio'), before + earned)
  assert(earned >= 600)
  assert.equal(JSON.stringify(disk().state.wagerTotals || null), w0)
  assert(disk().state.arcadeEarnings.mattio.total >= earned)
})

t('failed bank writes recover on retry without double pay', async () => {
  const k = await player('ian')
  const tk = await token(k, 'solitaire')
  const before = cash('ian')
  const real = globalThis.fetch
  globalThis.fetch = async (url, o) => (String(url).includes('the-stack-data/fs/batch') ? new Response('', { status: 500 }) : real(url, o))
  const fail = await pay(k, 'solitaire', tk, runs.solitaire)
  globalThis.fetch = real
  assert(fail.status >= 500)
  assert.equal(cash('ian'), before)
  const ok = await pay(k, 'solitaire', tk, runs.solitaire)
  assert.equal(ok.status, 200); assert.equal(ok.data.duplicate, false)
  assert.equal(cash('ian'), before + 85)
})

t('larger flappy bodies are accepted; other oversized bank bodies are not', async () => {
  const k = await player('ian')
  const big = { pad: 'x'.repeat(40000) }
  assert.equal((await call(bank, k, { action: 'session', ...big })).status, 413)
  const r = await pay(k, 'flappy', 'bad', big)
  assert.equal(r.status, 400)
})

t('UI wiring', async () => {
  const src = (f) => fs.readFileSync(path.join(root, 'src', f), 'utf8')
  const ui = src('components/ArcadeCash.tsx')
  assert(ui.includes('Sign in to earn SC'))
  for (const [f, g] of [['views/FlappyPhoenix.tsx', 'flappy'], ['components/KirstenPool.tsx', 'pool'], ['components/IzziSolitaire.tsx', 'solitaire'], ['components/NormUmp.tsx', 'ump'], ['components/FindLuigi.tsx', 'wanted']]) assert(src(f).includes('<ArcadeCashBar game="' + g + '"'), f)
})

T.setDriveSleepScale(0.01)
let failed = 0
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok ' + name) } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.stack)) }
}
console.error = quiet
if (failed) process.exit(1)
console.log('arcade payout tests passed')
