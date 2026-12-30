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
const etToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now()))
seed.state.lastDailyCashDate = etToday()
for (const p of ['kermie', 'ryan', 'ian', 'norm', 'mattio', 'chin', 'doof', 'izzi', 'kirsten']) {
  seed.secrets[p] = { pinSalt: 's', pinHash: T.hashPin('1234', 's'), nonce: null, failedAttempts: 0, lockedUntil: null }
  seed.state.accounts[p].cash = 20000
  seed.state.accounts[p].claimed = true
}
const BFILE = '/stackmarket-bank.json'
drives['the-stack-data'].files[BFILE] = JSON.stringify({ state: seed.state, secretsEnc: T.encryptSecrets(seed.secrets), bankVersion: 1 })
const disk = () => JSON.parse(drives['the-stack-data'].files[BFILE])
const umpDisk = () => JSON.parse(drives['the-stack-flappy'].files['/ump_leaderboard.json'])
drives['the-stack-flappy'].files['/ump_leaderboard.json'] = JSON.stringify({ entries: [{ id: 'ump-chin', player: 'Chin', score: 9000, accuracy: 100, avgSpeedMs: 500, pitches: 30, correct: 30, mode: 'daily', badge: '', dateKey: '2026-12-20', updatedAt: '2026-12-20T00:00:00Z' }], usedRuns: [] })
const ump = req(path.join(tmp, 'api_src/ump-leaderboard.js'))
const cash = (p) => disk().state.accounts[p].cash
const realNow = Date.now
let skew = 0
Date.now = () => realNow() + skew
const advance = (ms) => { skew += ms }
const tests = []
const t = (name, fn) => tests.push([name, fn])
const login = (j, playerId) => call(bank, j, { action: 'unlock', playerId, pin: '1234', compact: true })
async function player(id) { const j = jar(); assert.equal((await login(j, id)).status, 200); return j }
const start = (j, mode, name) => call(ump, j, { action: 'start_run', ...(mode ? { mode } : {}), ...(name ? { player: name } : {}) })
const status = (j, name) => call(ump, j, { action: 'daily_status', ...(name ? { player: name } : {}) })
const run = (score, mode = 'daily') => ({ finished: true, score, pitches: 20, correct: 18, avgSpeedMs: 700, mode, dateKey: mode === 'daily' ? etToday() : 'practice' })
const pay = (j, runToken, r) => call(bank, j, { action: 'arcade_payout', arcade: 'ump', runToken, run: r })
const post = (j, name, runToken, r) => call(ump, j, { action: 'submit_score', player: name, runToken, ...r })
const boardScore = (name) => { const e = umpDisk().entries.find((x) => x.player === name); return e ? e.score : null }
async function daily(j, score, wait = 20000) {
  const s = await start(j, 'daily')
  assert.equal(s.status, 200, JSON.stringify(s.data))
  advance(wait)
  const r = await pay(j, s.data.runToken, run(score))
  return { start: s.data, res: r }
}

t('first daily run pays', async () => {
  const k = await player('kermie')
  assert.equal((await status(k)).data.played, false)
  const before = cash('kermie')
  const { start: s, res } = await daily(k, 1000)
  assert.equal(s.dailyPractice, false)
  assert.equal(res.status, 200, JSON.stringify(res.data))
  assert.equal(res.data.payout, 50)
  assert.equal(res.data.dailyPractice, undefined)
  assert.equal(cash('kermie'), before + 50)
  assert.equal(boardScore('Kermie'), 1000)
  assert.equal((await status(k)).data.played, true)
})

t('second daily run same day pays 0 and does not post', async () => {
  const k = await player('kermie')
  const before = cash('kermie')
  const { start: s, res } = await daily(k, 3000)
  assert.equal(s.dailyPractice, true)
  assert.equal(s.message, 'Daily already played, practice run, no SC')
  assert.equal(res.status, 200, JSON.stringify(res.data))
  assert.equal(res.data.payout, 0)
  assert.equal(res.data.pbBonus, 0)
  assert.equal(res.data.topBonus, 0)
  assert.equal(res.data.dailyPractice, true)
  assert.equal(cash('kermie'), before)
  assert.equal(boardScore('Kermie'), 1000)
  // retry of the same practice token stays at 0
  const again = await pay(k, s.runToken, run(3000))
  assert.equal(again.status, 200)
  assert.equal(cash('kermie'), before)
})

t('starting then abandoning still uses up the daily', async () => {
  const k = await player('ryan')
  const first = await start(k, 'daily')
  assert.equal(first.data.dailyPractice, false)
  // quit mid-run (never submit), then start again
  const second = await start(k, 'daily')
  assert.equal(second.data.dailyPractice, true)
  advance(20000)
  const before = cash('ryan')
  const r = await pay(k, second.data.runToken, run(2500))
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.payout, 0)
  assert.equal(cash('ryan'), before)
  assert.equal(boardScore('Ryan'), null)
  // finishing the abandoned first run still counts: it was the official daily
  const done = await pay(k, first.data.runToken, run(800))
  assert.equal(done.status, 200, JSON.stringify(done.data))
  assert.equal(done.data.payout, 40)
  assert.equal(boardScore('Ryan'), 800)
})

t('practice runs never pay as daily and still pay normally', async () => {
  const k = await player('ryan')
  const s = await start(k, 'practice')
  assert.equal(s.data.dailyPractice, false)
  advance(20000)
  const before = cash('ryan')
  // client claims daily on a practice token: token wins, treated as practice
  const r = await pay(k, s.data.runToken, run(1200, 'daily'))
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.payout, 60 + 25)
  assert.equal(cash('ryan'), before + 85)
  // daily is still used up for ryan, practice did not reset it
  assert.equal((await status(k)).data.played, true)
})

t('signed-out: first daily posts, replay does not, name switch is practice', async () => {
  const g = jar()
  const a = await start(g, 'daily', 'Doof')
  assert.equal(a.data.dailyPractice, false)
  advance(20000)
  const p1 = await post(g, 'Doof', a.data.runToken, run(1500))
  assert.equal(p1.status, 200, JSON.stringify(p1.data))
  assert.equal(boardScore('Doof'), 1500)
  const b = await start(g, 'daily', 'Doof')
  assert.equal(b.data.dailyPractice, true)
  advance(20000)
  const p2 = await post(g, 'Doof', b.data.runToken, run(3000))
  assert.equal(p2.status, 200, JSON.stringify(p2.data))
  assert.equal(p2.data.dailyPractice, true)
  assert.equal(boardScore('Doof'), 1500)
  // start under one fresh name, post under another
  const c = await start(g, 'daily', 'Izzi')
  assert.equal(c.data.dailyPractice, false)
  advance(20000)
  const p3 = await post(g, 'Kirsten', c.data.runToken, run(3000))
  assert.equal(p3.status, 200, JSON.stringify(p3.data))
  assert.equal(p3.data.dailyPractice, true)
  assert.equal(boardScore('Kirsten'), null)
  assert.equal((await status(g, 'Izzi')).data.played, true)
})

t('signed-in daily also locks the same name signed out', async () => {
  const k = await player('norm')
  const s = await start(k, 'daily', 'Norm')
  assert.equal(s.data.dailyPractice, false)
  const g = jar()
  const out = await start(g, 'daily', 'Norm')
  assert.equal(out.data.dailyPractice, true)
})

t('legacy token (older client, no mode at start) locks the daily at submit', async () => {
  const k = await player('mattio')
  const a = await start(k)
  advance(20000)
  const before = cash('mattio')
  const r1 = await pay(k, a.data.runToken, run(1000))
  assert.equal(r1.status, 200, JSON.stringify(r1.data))
  assert.equal(r1.data.payout, 50)
  const b = await start(k)
  advance(20000)
  const r2 = await pay(k, b.data.runToken, run(2000))
  assert.equal(r2.status, 200, JSON.stringify(r2.data))
  assert.equal(r2.data.payout, 0)
  assert.equal(r2.data.dailyPractice, true)
  assert.equal(cash('mattio'), before + 50)
  assert.equal(boardScore('Mattio'), 1000)
})

t('the next ET day resets', async () => {
  const k = await player('kermie')
  assert.equal((await start(k, 'daily')).data.dailyPractice, true)
  // jump to 00:00:30 ET next day
  const now = Date.now()
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(now))
  const g = (x) => Number(parts.find((p) => p.type === x).value) % 24
  const sinceMidnight = ((g('hour') * 60 + g('minute')) * 60 + g('second')) * 1000
  advance(86400000 - sinceMidnight + 30000)
  seed.state.lastDailyCashDate = etToday()
  assert.equal((await status(k)).data.played, false)
  const before = cash('kermie')
  const { start: s, res } = await daily(k, 600)
  assert.equal(s.dailyPractice, false)
  assert.equal(res.status, 200, JSON.stringify(res.data))
  assert.equal(res.data.payout, 30)
  assert.equal(cash('kermie'), before + 30)
  assert.equal((await start(k, 'daily')).data.dailyPractice, true)
})

t('daily stipend is 1,000 SC from the next unpaid day', async () => {
  const d = disk()
  const day = etToday()
  const prev = new Date(Date.parse(day + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10)
  const sec = (await T.decryptSecrets(d)).secrets
  d.state.lastDailyCashDate = prev
  const before = d.state.accounts.izzi.cash
  drives['the-stack-data'].files[BFILE] = JSON.stringify({ state: d.state, secretsEnc: T.encryptSecrets(sec), bankVersion: d.bankVersion + 1 })
  drives['the-stack-data'].rev++
  bank = instance('stackmarket-bank')
  const r = await call(bank, jar(), null)
  assert.equal(r.status, 200)
  assert.equal(disk().state.accounts.izzi.cash, before + 1000)
  assert.equal(disk().state.lastDailyCashDate, day)
  assert.equal(r.data.dailyCash.amount, 1000)
})

T.setDriveSleepScale(0.01)
let failed = 0
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok ' + name) } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.stack)) }
}
console.error = quiet
if (failed) process.exit(1)
console.log('clump daily tests passed')
