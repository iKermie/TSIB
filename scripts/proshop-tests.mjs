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

t('no-gear baseline roll is unchanged', async () => {
  for (const s of seeds.slice(0, 5000)) {
    const b = baseline(s), f = fishApi.rollCatch(s), k = T.rollFishCatch(s)
    assert.equal(f.species.id, b.species.id); assert.equal(f.weight, b.weight)
    assert.equal(k.species.id, b.species.id); assert.equal(k.weight, b.weight)
  }
})

t('signed-out players can fish but cannot use the shop', async () => {
  const a = jar()
  for (const [action, extra] of [['proshop_status', {}], ['proshop_buy', { itemId: 'spinner', requestId: rid() }], ['proshop_equip', { slot: 'lure', itemId: 'spinner' }], ['proshop_cast', { player: 'Kermie', requestId: rid() }]]) {
    assert.equal((await act(a, 'kermie', action, extra)).status, 401, action)
  }
  assert.equal(cash('kermie'), 20000)
  assert.equal(gearDisk('kermie'), undefined)
  const r = await fishCall(a, { action: 'start_cast', player: 'Kermie', gear: 'golden:titanium', boosted: { fishId: 'radiant-leviathan', weight: 400 } })
  assert.equal(r.status, 200)
  assert.equal(tokenOf(r.data.castToken).gear, undefined)
  advance(3000)
  const p = await post(a, 'Guest Fish', r.data.castToken)
  assert.equal(p.status, 200, JSON.stringify(p.data))
  const b = baseline(r.data.seed)
  assert.equal(p.data.catch.fish, b.species.name); assert.equal(p.data.catch.weight, b.weight)
})

t('another player cannot spend Kermie’s bank', async () => {
  const r = await player('ryan')
  assert.equal((await buy(r, 'kermie', 'spinner')).status, 401)
  assert.equal((await call(bank, r, { action: 'proshop_buy', playerId: 'ryan', itemId: 'spinner', requestId: rid() }, { origin: 'https://evil.example' })).status, 403)
})

t('purchase debits, stores and equips; replay is idempotent', async () => {
  const k = await player('kermie')
  const before = cash('kermie')
  const id = rid()
  const r = await act(k, 'kermie', 'proshop_buy', { itemId: 'spinner', requestId: id, price: 1, casts: 9999 })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.balance, before - 500)
  assert.equal(cash('kermie'), before - 500)
  assert.equal(r.data.gear.lure, 'spinner'); assert.equal(r.data.gear.lures.spinner, 25)
  const again = await buy(k, 'kermie', 'spinner', id)
  assert.equal(again.status, 200); assert.equal(again.data.duplicate, true)
  assert.equal(cash('kermie'), before - 500); assert.equal(gearDisk('kermie').lures.spinner, 25)
  assert.equal((await buy(k, 'kermie', 'glow', id)).status, 409)
  const id2 = rid()
  const both = await Promise.all([buy(k, 'kermie', 'glow', id2), buy(k, 'kermie', 'glow', id2)])
  assert(both.every((x) => x.status === 200), JSON.stringify(both.map((x) => x.data)))
  assert.equal(cash('kermie'), before - 2000); assert.equal(gearDisk('kermie').lures.glow, 25)
  assert.equal(gearDisk('kermie').lure, 'glow')
  const w = disk().state.wagerTotals
  const w0 = JSON.stringify(w || null)
  // Lines are retired in favour of rod ranks and can no longer be bought.
  assert.equal((await buy(k, 'kermie', 'braided')).status, 400)
  assert.equal((await buy(k, 'kermie', 'titanium')).status, 400)
  assert.equal(JSON.stringify(disk().state.wagerTotals || null), w0)
  assert.equal((await buy(k, 'kermie', 'braided')).status, 400)
  assert.equal((await buy(k, 'kermie', '__proto__')).status, 400)
  assert.equal((await buy(k, 'kermie', 'spinner', 'nope')).status, 400)
})

t('insufficient funds are refused', async () => {
  await mutateDisk((s) => { s.accounts.norm.cash = 499 })
  const n = await player('norm')
  const r = await buy(n, 'norm', 'spinner')
  assert.equal(r.status, 400); assert.match(r.data.error, /Not enough/)
  assert.equal(cash('norm'), 499)
  assert.equal(gearDisk('norm'), undefined)
})

t('equip only owned gear, one lure at a time', async () => {
  const k = await player('kermie')
  assert.equal((await equip(k, 'kermie', 'lure', 'golden')).status, 400)
  assert.equal((await equip(k, 'kermie', 'line', 'titanium')).status, 400)
  assert.equal((await equip(k, 'kermie', 'rod', 'spinner')).status, 400)
  const r = await equip(k, 'kermie', 'lure', 'spinner')
  assert.equal(r.data.gear.lure, 'spinner'); assert.equal(r.data.gear.lures.glow, 25)
  assert.equal((await equip(k, 'kermie', 'lure', null)).data.gear.lure, null)
})

t('lure casts count down server-side and expire', async () => {
  const m = await player('mattio')
  assert.equal((await buy(m, 'mattio', 'golden')).status, 200)
  const id = rid()
  let r = await cast(m, 'mattio', id)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.gear.lures.golden, 9)
  assert.equal(r.data.boosted.lure, 'golden')
  const replay = await cast(m, 'mattio', id)
  assert.equal(replay.data.castToken, r.data.castToken); assert.equal(replay.data.gear.lures.golden, 9)
  for (let left = 8; left >= 0; left--) {
    r = await cast(m, 'mattio')
    assert.equal(r.data.gear.lures.golden, left)
    assert.equal(r.data.boosted.lure, 'golden')
  }
  assert.equal(r.data.gear.lure, null)
  r = await cast(m, 'mattio')
  assert.equal(r.data.boosted, null)
  assert.equal(tokenOf(r.data.castToken).gear, undefined)
})

t('boosted casts post and sell at the server-rolled fish', async () => {
  const i = await player('ian')
  assert.equal((await buy(i, 'ian', 'golden')).status, 200)
  // A cast issued before the rework can still carry a line; it keeps working until it expires.
  await mutateDisk((s) => { const g = s.fishingGear.ian; g.lines = ['titanium']; g.line = 'titanium' })
  for (let n = 0; n < 3; n++) {
    const c = await cast(i, 'ian')
    const g = shop.decode(tokenOf(c.data.castToken).gear)
    assert.deepEqual(g, { lure: 'golden', line: null, rod: 0 })
    const want = shop.rollBoosted(c.data.seed, S, TW, g)
    assert.equal(c.data.boosted.fishId, want.species.id); assert.equal(c.data.boosted.weight, want.weight)
    advance(3000)
    if (n % 2) {
      const p = await post(i, 'Ian', c.data.castToken)
      assert.equal(p.status, 200, JSON.stringify(p.data))
      assert.equal(p.data.catch.fish, want.species.name); assert.equal(p.data.catch.weight, want.weight)
    } else {
      const before = cash('ian')
      const s = await sell(i, 'ian', c.data.castToken)
      assert.equal(s.status, 200, JSON.stringify(s.data))
      assert.equal(s.data.weight, want.weight); assert.equal(cash('ian'), before + Math.max(1, Math.round(want.weight * 5)))
    }
  }
  // Tampering with the signed gear is rejected.
  const c = await cast(i, 'ian')
  const [body, sig] = c.data.castToken.split('.')
  const forged = Buffer.from(JSON.stringify({ ...tokenOf(c.data.castToken), gear: 'spinner:' })).toString('base64url') + '.' + sig
  assert(body)
  advance(3000)
  assert.equal((await sell(i, 'ian', forged)).status, 400)
  assert.equal((await post(i, 'Ian', forged)).status, 400)
  // An owned line no longer boosts new casts, and a plain cast writes nothing.
  await equip(i, 'ian', 'lure', null)
  const v = disk().bankVersion
  const l = await cast(i, 'ian')
  assert.equal(l.status, 200)
  assert.equal(l.data.boosted, null); assert.equal(tokenOf(l.data.castToken).gear, undefined)
  assert.equal(disk().bankVersion, v)
  // Legacy line tokens still decode and roll with the line.
  assert.deepEqual(shop.decode('golden:titanium'), { lure: 'golden', line: 'titanium', rod: 0 })
})

t('heaviest boosted catches are accepted by both APIs', async () => {
  const i = await player('ian')
  const g = { lure: 'golden', line: 'titanium' }
  let seed = -1
  for (let s = 1; s < 200000; s++) { if (shop.rollBoosted(s, S, TW, g).weight > 300) { seed = s; break } }
  assert(seed > 0)
  const mint = () => {
    const p = Buffer.from(JSON.stringify({ player: 'Ian', seed, startedAt: Date.now() - 5000, nonce: rid(), gear: 'golden:titanium' })).toString('base64url')
    return p + '.' + crypto.createHmac('sha256', 'stack-fishing-cast-v1:test-signing').update(p).digest('base64url')
  }
  advance(3000)
  const s = await sell(i, 'ian', mint()); assert.equal(s.status, 200, JSON.stringify(s.data)); assert(s.data.weight > 300)
  const p = await post(i, 'Ian', mint()); assert.equal(p.status, 200, JSON.stringify(p.data))
  assert(p.data.entries.some((e) => e.player === 'Ian' && e.weight > 300))
})

t('Calhoun still overrides a boosted catch', async () => {
  const i = await player('ian')
  assert.equal((await admin(fishApi, { action: 'admin_arm_calhoun', player: 'Ian', playerId: 'ian' })).status, 200)
  const c = await cast(i, 'ian')
  advance(3000)
  const land = await fishCall(i, { action: 'land_catch', castToken: c.data.castToken, player: 'Ian', caught: true })
  assert.equal(land.data.celebration, 'calhoun')
  const s = await sell(i, 'ian', c.data.castToken)
  assert.equal(s.data.payout, 6900)
})

t('boost values are positive but well below lure cost', async () => {
  const b = stats(null)
  const report = { base: b }
  for (const [id, l] of Object.entries(shop.LURES)) {
    const s = stats({ lure: id, line: null }); report[id] = s
    assert(s.v > b.v && s.v - b.v < (l.price / l.casts) * 0.4, id + ' ' + (s.v - b.v))
  }
  report.braided = stats({ lure: null, line: 'braided' })
  report.titanium = stats({ lure: null, line: 'titanium' })
  report.max = stats({ lure: 'golden', line: 'titanium' })
  assert(report.glow.rare > b.rare && report.golden.rare > report.glow.rare)
  assert(report.braided.v > b.v && report.titanium.v > report.braided.v)
  assert(report.max.max <= shop.MAX_WEIGHT && fishApi.pointsFor(S.find((s) => s.id === 'radiant-leviathan'), shop.MAX_WEIGHT, true) <= 5000)
  for (const [k, s] of Object.entries(report)) console.log('  ' + k + ': ' + s.v.toFixed(2) + ' SC/cast, rare+ ' + (s.rare * 100).toFixed(1) + '%, mythic ' + (s.myth * 100).toFixed(2) + '%')
})

t('UI wiring uses the server-served boosted catch', async () => {
  const ui = fs.readFileSync(path.join(root, 'src/components/FishingProShop.tsx'), 'utf8')
  const game = fs.readFileSync(path.join(root, 'src/components/StackFishing.tsx'), 'utf8')
  for (const it of Object.values(shop.LURES)) assert(ui.includes("id: '" + it.id + "'") && ui.includes('price: ' + it.price + ','), it.id)
  for (const it of Object.values(shop.LINES)) assert(!ui.includes("id: '" + it.id + "'"), it.id + ' retired from the shop')
  assert(ui.includes('RodRankLadder'))
  assert(game.includes('<FishingProShop') && game.includes('<GearBadge') && game.includes('g.boosted.weight'))
  assert(!fs.readFileSync(path.join(root, 'api_backup/stackmarket-bank.js'), 'utf8').includes('_previewSeed'))
  assert(fs.readFileSync(path.join(root, 'api_backup/fishing-leaderboard.js'), 'utf8').includes('rollBoosted'))
})

T.setDriveSleepScale(0.01)
let failed = 0
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok ' + name) } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.stack)) }
}
console.error = quiet
if (failed) process.exit(1)
console.log('pro shop tests passed')
