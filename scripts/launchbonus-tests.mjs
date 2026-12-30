// Stack Pro Shop checks against an in-memory Drive.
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
fs.appendFileSync(path.join(tmp, 'api_src/stackmarket-bank.js'), '\nmodule.exports._t = { seedStore, encryptSecrets, decryptSecrets, issueToken, loadStore, saveStore, hashPin, bjTable, pinGate, ipBucket, registerIpFailure, rollFishCatch, setDriveSleepScale };\n')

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

const crypto = req('node:crypto')
const fishApi = req(path.join(tmp, 'api_src/fishing-leaderboard.js'))
const shop = req(path.join(tmp, 'api_src/fishing-gear.js'))
console.warn = () => {}
const cash = (p) => disk().state.accounts[p].cash
const gearDisk = (p) => disk().state.fishingGear && disk().state.fishingGear[p]
const realNow = Date.now
let skew = 0
Date.now = () => realNow() + skew
const advance = (ms) => { skew += ms }
const rid = () => crypto.randomBytes(16).toString('hex')
async function player(id) { const j = jar(); assert.equal((await login(j, id)).status, 200); return j }
const names = { kermie: 'Kermie', ryan: 'Ryan', ian: 'Ian', norm: 'Norm', mattio: 'Mattio' }
let ip = 0
const act = (j, p, action, extra = {}) => call(bank, j, { action, playerId: p, ...extra })
const buy = (j, p, itemId, requestId = rid()) => act(j, p, 'proshop_buy', { itemId, requestId })
const cast = (j, p, requestId = rid()) => act(j, p, 'proshop_cast', { player: names[p], requestId })
const equip = (j, p, slot, itemId) => act(j, p, 'proshop_equip', { slot, itemId })
const tokenOf = (t) => JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString())
const fishCall = (j, body) => call(fishApi, j, body, { 'x-real-ip': '198.51.100.' + (++ip % 250) })
const post = (j, p, castToken) => fishCall(j, { action: 'submit_catch', castToken, player: p, caught: true, clean: false })
const sell = (j, p, castToken) => act(j, p, 'sell_fish', { castToken })
const S = fishApi.SPECIES, TW = fishApi.TIER_WEIGHTS
// These checks are about fish, so keep every cast seed off the Sunken Case roll.
{
  const drops = req(path.join(tmp, 'api_src/fishing-cases.js'))
  const real = crypto.randomBytes
  crypto.randomBytes = (n, ...rest) => {
    let b = real(n, ...rest)
    while (n === 4 && drops.rollDrop(b.readUInt32BE(0), { lure: 'golden' })) b = real(n, ...rest)
    return b
  }
}

function baseline(seed) {
  let a = seed >>> 0
  const rand = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const tiers = [46, 27, 16, 7.5, 2.8, 0.7]
  let pick = rand() * tiers.reduce((x, y) => x + y, 0), tier = 0
  for (let i = 0; i < tiers.length; i++) { pick -= tiers[i]; if (pick < 0) { tier = i; break } tier = i }
  const pool = S.filter((s) => s.tier === tier)
  const species = pool[Math.floor(rand() * pool.length) % pool.length]
  return { species, weight: Math.round((species.wMin + rand() * (species.wMax - species.wMin)) * 10) / 10 }
}
const seeds = Array.from({ length: 60000 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0)
function stats(gear) {
  let v = 0, rare = 0, myth = 0, max = 0
  for (const s of seeds) {
    const r = gear ? shop.rollBoosted(s, S, TW, gear) : fishApi.rollCatch(s)
    v += r.weight * 5; if (r.species.tier >= 2) rare++; if (r.species.tier === 5) myth++; max = Math.max(max, r.weight)
  }
  return { v: v / seeds.length, rare: rare / seeds.length, myth: myth / seeds.length, max }
}
const state = () => disk().state
const get = () => call(bank, jar(), null)
const spin = (j) => call(bank, j, { action: 'stackcade_wheel_spin' })
const grant = (secret = true) => call(bank, jar(), { action: 'admin_grant_stackcade_bonus_spin_all' }, secret ? { 'x-stackmarket-secret': 'test-admin' } : {})
const wheelOf = async (p) => (await get()).data.stackcadeWheel.players[p]

let kj
t('bonus grant needs the admin secret and only runs on production', async () => {
  kj = await player('kermie')
  assert.equal((await grant(false)).status, 401)
  process.env.VERCEL_ENV = 'preview'
  try { assert.equal((await grant()).status, 404) } finally { process.env.VERCEL_ENV = 'production' }
  assert.equal(state().stackcadeBonus, undefined)
})

t('grant gives every player one bonus spin, idempotent on the same day', async () => {
  // Kermie already used today's normal spin before the launch bonus.
  const s0 = await spin(kj)
  assert.equal(s0.status, 200, JSON.stringify(s0.data))
  assert.equal((await spin(kj)).status, 409)
  const g1 = await grant()
  assert.equal(g1.status, 200, JSON.stringify(g1.data))
  assert.equal(g1.data.duplicate, false)
  assert.equal(g1.data.granted.length, 10)
  for (const p of ['kermie', 'mattio', 'chin', 'ian', 'coach-sully', 'ryan', 'norm', 'kirsten', 'doof', 'izzi']) {
    const led = state().stackcadeWheel[p].ledger
    assert.equal(led.filter((e) => e.kind === 'launch_bonus').length, 1, p)
  }
  const v = disk().bankVersion
  const g2 = await grant()
  assert.equal(g2.status, 200); assert.equal(g2.data.duplicate, true)
  assert.equal(disk().bankVersion, v, 'second grant writes nothing')
  const k = await wheelOf('kermie')
  assert.equal(k.bonusActive, true); assert.equal(k.spinsAllowed, 2); assert.equal(k.spinsUsedToday, 1); assert.equal(k.spinsLeft, 1); assert.equal(k.spunToday, false)
  const m = await wheelOf('mattio')
  assert.equal(m.spinsAllowed, 2); assert.equal(m.spinsLeft, 2)
})

t('bonus allows exactly 2 spins that day, and races cannot get a third', async () => {
  const before = cash('kermie')
  const b = await spin(kj)
  assert.equal(b.status, 200, JSON.stringify(b.data))
  assert(cash('kermie') > before)
  assert.equal((await spin(kj)).status, 409, 'third spin refused')
  const k = await wheelOf('kermie')
  assert.equal(k.spinsLeft, 0); assert.equal(k.spunToday, true)
  const mj = await player('mattio')
  const race = await Promise.all([spin(mj), spin(mj), spin(mj), spin(mj)])
  assert.equal(race.filter((r) => r.status === 200).length, 2, JSON.stringify(race.map((r) => r.status)))
  assert.equal((await wheelOf('mattio')).spinsUsedToday, 2)
})

t('bonus expires at the next midnight ET and the grant can run again on a new day', async () => {
  advance(26 * 60 * 60 * 1000)
  const k = await wheelOf('kermie')
  assert.equal(k.bonusActive, false); assert.equal(k.spinsAllowed, 1); assert.equal(k.spinsLeft, 1)
  assert.equal((await spin(kj)).status, 200)
  assert.equal((await spin(kj)).status, 409, 'back to 1 spin per day')
  const g = await grant()
  assert.equal(g.data.duplicate, false, 'new day can be granted')
  assert.equal((await wheelOf('kermie')).spinsLeft, 1)
})

t('wheel UI shows the launch bonus line', async () => {
  const ui = fs.readFileSync(path.join(root, 'src/components/StackcadeWheel.tsx'), 'utf8')
  assert(ui.includes("left today 🎉 launch bonus") && ui.includes("launch-bonus"))
})

T.setDriveSleepScale(0.01)
let failed = 0
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok ' + name) } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.stack)) }
}
console.error = quiet
if (failed) process.exit(1)
console.log('launch bonus tests passed')
