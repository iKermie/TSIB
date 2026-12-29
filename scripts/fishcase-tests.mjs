// Sunken Case checks against an in-memory Drive.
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
fs.appendFileSync(path.join(tmp, 'api_src/stackmarket-bank.js'), '\nmodule.exports._t = { seedStore, encryptSecrets, decryptSecrets, issueToken, loadStore, saveStore, hashPin, bjTable, pinGate, ipBucket, registerIpFailure, rollFishCatch, rollCaseSkin, setDriveSleepScale };\n')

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

const drops = req(path.join(tmp, 'api_src/fishing-cases.js'))
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'src/data/casesCatalog.json'), 'utf8'))
const inv = (p) => (disk().state.cases && disk().state.cases[p] && disk().state.cases[p].inventory) || []
const claim = (j, p, castToken, extra = {}) => act(j, p, 'fish_case_open', { castToken, ...extra })
const mint = (fields = {}) => {
  const p = Buffer.from(JSON.stringify({ player: 'Kermie', seed: 7, startedAt: Date.now() - 5000, nonce: crypto.randomBytes(12).toString('hex'), sunken: 'reaver', ...fields })).toString('base64url')
  return p + '.' + crypto.createHmac('sha256', 'stack-fishing-cast-v1:test-signing').update(p).digest('base64url')
}
const N = 300000
const seeds = Array.from({ length: N }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0)
const rate = (gear) => { let n = 0; for (const s of seeds) if (drops.rollDrop(s, gear)) n++; return n / N }
const near = (got, want, label) => {
  const sd = Math.sqrt(want * (1 - want) / N)
  assert(Math.abs(got - want) < 5 * sd, label + ' ' + got + ' vs ' + want)
}

t('base drop rate is about 1 in 75', async () => {
  assert.equal(drops.BASE_CHANCE, 1 / 75)
  near(rate(null), 1 / 75, 'base')
})

t('Glow Jig x1.5 and Golden Lure x2.5; Spinner and lines do nothing', async () => {
  near(rate({ lure: 'glow', line: null }), 1.5 / 75, 'glow')
  near(rate({ lure: 'golden', line: 'titanium' }), 2.5 / 75, 'golden')
  for (const g of [{ lure: 'spinner', line: null }, { lure: null, line: 'braided' }, { lure: null, line: 'titanium' }]) assert.equal(drops.chanceFor(g), 1 / 75)
  assert.equal(drops.chanceFor({ lure: 'glow', line: 'braided' }), 1.5 / 75)
})

t('case pool is every solo-openable case, weighted toward cheaper ones', async () => {
  const solo = catalog.cases.filter((c) => c.price > 0 && !/battle/i.test(c.kind || '') && c.battleOnly !== true)
  assert.deepEqual(drops.POOL.map((c) => [c.id, c.price]), solo.map((c) => [c.id, c.price]))
  const counts = {}
  for (let i = 0; i < 100000; i++) { const id = drops.pickCase((i + 0.5) / 100000); counts[id] = (counts[id] || 0) + 1 }
  for (const c of drops.POOL) assert(Math.abs(counts[c.id] / 100000 - c.weight / drops.TOTAL) < 0.0001, c.id)
  assert(counts['winter-festival'] > counts.reaver && counts.reaver > counts.rgx && counts.rgx > counts.champions)
})

t('no-gear fish rolls and odds are otherwise unchanged', async () => {
  const tiers = [46, 27, 16, 7.5, 2.8, 0.7]
  const total = tiers.reduce((a, b) => a + b, 0)
  const seen = [0, 0, 0, 0, 0, 0]
  let fish = 0
  for (const s of seeds) {
    if (drops.rollDrop(s, null)) continue
    const r = fishApi.rollCatch(s)
    const k = T.rollFishCatch(s)
    assert.equal(k.species.id, r.species.id); assert.equal(k.weight, r.weight)
    seen[r.species.tier]++; fish++
  }
  tiers.forEach((w, i) => {
    const want = w / total, sd = Math.sqrt(want * (1 - want) / fish)
    assert(Math.abs(seen[i] / fish - want) < 5 * sd, 'tier ' + i)
  })
})

t('issued casts carry the server roll in the signed token', async () => {
  const a = jar()
  for (let i = 0; i < 150; i++) {
    const r = await fishCall(a, { action: 'start_cast', player: 'Kermie', sunken: 'champions', forceCase: true })
    const tok = tokenOf(r.data.castToken)
    assert.equal(tok.sunken, drops.rollDrop(tok.seed, null) || undefined)
  }
  const m = await player('mattio')
  assert.equal((await buy(m, 'mattio', 'golden')).status, 200)
  for (let i = 0; i < 10; i++) {
    const id = rid()
    const r = await act(m, 'mattio', 'proshop_cast', { player: 'Mattio', requestId: id, forceCase: true })
    const tok = tokenOf(r.data.castToken)
    assert.equal(tok.gear, 'golden:')
    assert.equal(tok.sunken, drops.rollDrop(tok.seed, { lure: 'golden', line: null }) || undefined)
    const again = await cast(m, 'mattio', id)
    assert.equal(again.data.castToken, r.data.castToken)
  }
})

t('signed-out anglers can land a case but must sign in to open it', async () => {
  const a = jar()
  const tok = mint({ player: 'Guest' })
  const r = await claim(a, 'kermie', tok)
  assert.equal(r.status, 401)
  assert.equal(inv('kermie').length, 0)
  assert.equal((await login(a, 'kermie')).status, 200)
  const ok = await claim(a, 'kermie', tok)
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  assert.equal(inv('kermie').length, 1)
})

t('claim once: free, server-chosen case and skin, no wager counted', async () => {
  const k = await player('kermie')
  const before = disk().state
  const wager = JSON.stringify(before.wagerTotals)
  const opened = before.cases.kermie.opened
  const tok = mint({ sunken: 'ion' })
  const r = await claim(k, 'kermie', tok, { caseId: 'champions', skinId: 'joe-milton', sunken: 'champions' })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.caseId, 'ion')
  assert.equal(r.data.item.caseId, 'ion')
  const box = catalog.cases.find((c) => c.id === 'ion')
  const allowed = new Set([...box.skins, ...Object.values(box.pools).flat(), 'joe-milton'])
  assert(allowed.has(r.data.item.skinId))
  const after = disk().state
  assert.equal(after.accounts.kermie.cash, before.accounts.kermie.cash)
  assert.equal(JSON.stringify(after.wagerTotals), wager)
  assert.equal(after.cases.kermie.opened, opened + 1)
  assert.equal(inv('kermie')[0].id, r.data.item.id)
  assert.equal(r.data.cases.kermie.inventory[0].id, r.data.item.id)

  const n = inv('kermie').length
  const again = await claim(k, 'kermie', tok)
  assert.equal(again.status, 200); assert.equal(again.data.duplicate, true); assert.equal(again.data.item.id, r.data.item.id)
  const cold = await call(instance('stackmarket-bank'), k, { action: 'fish_case_open', playerId: 'kermie', castToken: tok })
  assert.equal(cold.data.duplicate, true)
  const ryan = await player('ryan')
  assert.equal((await claim(ryan, 'ryan', tok)).status, 409)
  assert.equal(inv('kermie').length, n); assert.equal(inv('ryan').length, 0)
})

t('concurrent claims pay out once', async () => {
  const k = await player('kermie')
  const tok = mint()
  const n = inv('kermie').length
  const other = instance('stackmarket-bank')
  const [x, y] = await Promise.all([claim(k, 'kermie', tok), call(other, clone(k), { action: 'fish_case_open', playerId: 'kermie', castToken: tok })])
  assert.equal(x.status, 200, JSON.stringify(x.data)); assert.equal(y.status, 200, JSON.stringify(y.data))
  assert.equal(x.data.item.id, y.data.item.id)
  assert.equal(inv('kermie').length, n + 1)
})

t('released, expired, forged and ordinary casts cannot be opened', async () => {
  const k = await player('kermie')
  const n = inv('kermie').length
  const tok = mint()
  assert.equal((await fishCall(jar(), { action: 'release_case', player: 'Kermie', castToken: tok })).status, 200)
  assert.equal((await claim(k, 'kermie', tok)).status, 409)
  assert.equal((await claim(k, 'kermie', mint({ startedAt: Date.now() - 21 * 60 * 1000 }))).status, 400)
  assert.equal((await claim(k, 'kermie', mint({ sunken: undefined }))).status, 400)
  const [p, sig] = mint().split('.')
  const forged = Buffer.from(JSON.stringify({ ...tokenOf(p + '.' + sig), sunken: 'champions' })).toString('base64url') + '.' + sig
  assert.equal((await claim(k, 'kermie', forged)).status, 400)
  assert.equal((await call(bank, k, { action: 'fish_case_open', playerId: 'kermie', castToken: mint() }, { origin: 'https://evil.example' })).status, 403)
  assert.equal(inv('kermie').length, n)
})

t('a full inventory keeps the drop unclaimed', async () => {
  const k = await player('kermie')
  const saved = inv('kermie')
  await mutateDisk((s) => { s.cases.kermie.inventory = Array.from({ length: catalog.maxInventory }, (_, i) => ({ ...saved[0], id: 'fill' + i })) })
  const tok = mint()
  const r = await claim(k, 'kermie', tok)
  assert.equal(r.status, 400); assert(/full/i.test(r.data.error))
  await mutateDisk((s) => { s.cases.kermie.inventory = saved })
  assert.equal((await claim(k, 'kermie', tok)).status, 200)
})

t('cases cannot be sold or posted as fish; normal fish still work', async () => {
  const k = await player('norm')
  const tok = mint({ player: 'Norm' })
  assert.equal((await sell(k, 'norm', tok)).status, 409)
  assert.equal((await post(k, 'Norm', tok)).status, 409)
  advance(3000)
  const fish = mint({ player: 'Norm', sunken: undefined })
  const s = await sell(k, 'norm', fish); assert.equal(s.status, 200, JSON.stringify(s.data))
  const p = await post(k, 'Norm', mint({ player: 'Norm', sunken: undefined })); assert.equal(p.status, 200, JSON.stringify(p.data))
})

t('Calhoun still wins over a Sunken Case', async () => {
  const i = await player('ian')
  assert.equal((await admin(fishApi, { action: 'admin_arm_calhoun', player: 'Ian', playerId: 'ian' })).status, 200)
  const tok = mint({ player: 'Ian' })
  const l = await fishCall(i, { action: 'land_catch', player: 'Ian', castToken: tok, caught: true })
  assert.equal(l.data.celebration, 'calhoun')
  assert.equal((await claim(i, 'ian', tok)).status, 409)
  const s = await sell(i, 'ian', tok); assert.equal(s.status, 200, JSON.stringify(s.data)); assert.equal(s.data.fish, 'Calhoun')
})

t('skin rarity odds match the case', async () => {
  const box = catalog.cases.find((c) => c.id === 'reaver')
  const premium = new Set(box.pools.premium)
  let hit = 0
  const n = 2000
  for (let i = 0; i < n; i++) if (premium.has(T.rollCaseSkin(box).skinId)) hit++
  assert(Math.abs(hit / n - box.odds.premium / 100) < 0.05)
  const src = fs.readFileSync(path.join(root, 'api_src/stackmarket-bank.js'), 'utf8')
  const block = src.slice(src.indexOf("if (action === 'fish_case_open')"), src.indexOf("} else if (action === 'case_open')"))
  assert(block.includes('rollCaseSkin(box)') && !block.includes('noteWager') && !block.includes('body.caseId'))
})

t('preview force helper is stripped from production', async () => {
  for (const f of ['api_src/fishing-leaderboard.js', 'api_src/stackmarket-bank.js', 'api_src/fishing-cases.js', 'api_backup/fishing-leaderboard.js', 'api_backup/stackmarket-bank.js']) {
    assert(!/forceCase/.test(fs.readFileSync(path.join(root, f), 'utf8')), f)
  }
  assert(fs.readFileSync(path.join(root, 'api_backup/fishing-leaderboard.js'), 'utf8').includes('release_case'))
  assert(fs.readFileSync(path.join(root, 'api_backup/stackmarket-bank.js'), 'utf8').includes('fish_case_open'))
  const game = fs.readFileSync(path.join(root, 'src/components/StackFishing.tsx'), 'utf8')
  assert(game.includes('__C4_PREVIEW_TEST__ ? <SunkenCasePreviewTest />') && game.includes('__C4_PREVIEW_TEST__ && forcedCaseArmed()'))
  const assets = path.join(root, 'dist/assets')
  assert(fs.existsSync(assets), 'build first')
  for (const f of fs.readdirSync(assets)) if (f.endsWith('.js')) assert(!/force a case on next cast|sunken-force|forceCase/.test(fs.readFileSync(path.join(assets, f), 'utf8')), 'production bundle has the force-case helper')
})

T.setDriveSleepScale(0.01)
let failed = 0
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok ' + name) } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.stack)) }
}
console.error = quiet
if (failed) process.exit(1)
console.log('sunken case tests passed')
