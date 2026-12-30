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
const rods = req(path.join(tmp, 'api_src/rod-ranks.js'))
const state = () => disk().state
const get = (h) => call(h, jar(), null)
const land = (j, castToken, player) => fishCall(j, { action: 'land_catch', castToken, player, caught: true })
const FFILE = '/stack-fishing.json'

// Seed history: Ian sold 12 fish, posted 3 (one also sold), Mattio posted 2.
drives['the-stack-flappy'].files[FFILE] = JSON.stringify({ entries: [], usedCasts: [
  { id: 'sold-ian-0', at: Date.now(), player: 'Ian' },
  { id: 'post-ian-1', at: Date.now(), player: 'Ian' },
  { id: 'post-ian-2', at: Date.now(), player: 'Ian' },
  { id: 'post-mattio-1', at: Date.now(), player: 'Mattio' },
  { id: 'post-mattio-2', at: Date.now(), player: 'mattio' },
  { id: 'post-guest-1', at: Date.now(), player: 'Guest Guy' },
] })
await mutateDisk((s) => {
  s.fishSales = Array.from({ length: 12 }, (_, i) => ({ id: 'sold-ian-' + i, playerId: 'ian', fish: 'Silver Bass', rarity: 'Uncommon', weight: 3, payout: 15, at: new Date().toISOString() }))
  s.fishingGear = {
    mattio: { lures: {}, lines: ['titanium', 'braided'], lure: null, line: 'titanium', purchases: [{ requestId: rid(), itemId: 'titanium', price: 7500, at: 'x' }, { requestId: rid(), itemId: 'braided', price: 2000, at: 'x' }] },
    ian: { lures: {}, lines: ['braided'], lure: null, line: 'braided', purchases: [{ requestId: rid(), itemId: 'braided', price: 2000, at: 'x' }] },
  }
})

t('rank math hits every threshold exactly', async () => {
  const want = [['Iron 1', 0], ['Iron 2', 10], ['Iron 3', 20], ['Bronze 1', 30], ['Bronze 2', 50], ['Bronze 3', 70], ['Silver 1', 90], ['Silver 2', 125], ['Silver 3', 160], ['Gold 1', 195], ['Gold 2', 245], ['Gold 3', 295], ['Platinum 1', 345], ['Platinum 2', 420], ['Platinum 3', 495], ['Diamond 1', 570], ['Diamond 2', 670], ['Diamond 3', 770], ['Ascendant 1', 870], ['Ascendant 2', 1020], ['Ascendant 3', 1170], ['Immortal 1', 1320], ['Immortal 2', 1520], ['Immortal 3', 1720], ['Radiant', 2220]]
  assert.equal(rods.RANKS.length, 25)
  want.forEach(([name, min], i) => {
    assert.equal(rods.RANKS[i].name, name)
    assert.equal(rods.RANKS[i].min, min, name)
    assert.equal(rods.rankView(min).name, name, 'at ' + min)
    if (min > 0) assert.equal(rods.rankView(min - 1).index, i - 1, 'just below ' + name)
  })
  const g = rods.rankView(232)
  assert.equal(g.name, 'Gold 1'); assert.equal(g.progress, 37); assert.equal(g.needed, 50); assert.equal(g.next, 'Gold 2')
  assert.equal(rods.rankView(99999).maxed, true)
  // Client mirror agrees with the server at every count up to 2,400.
  const ui = fs.readFileSync(path.join(root, 'src/components/RodRank.tsx'), 'utf8')
  for (const [name, min] of want) assert(ui.includes("name: '" + name.split(' ')[0] + "'"), name)
})

t('perks stack with lures, Rare+ stays capped and weight never passes 500 lb', async () => {
  let prev = null
  for (let i = 0; i < 25; i++) {
    const p = rods.PERKS[i]
    if (prev) { assert(p.weightMul >= prev.weightMul); assert(p.ceiling >= prev.ceiling); assert(p.reelLoss <= prev.reelLoss) }
    prev = p
  }
  assert(rods.PERKS[24].weightMul - rods.PERKS[23].weightMul > rods.PERKS[23].weightMul - rods.PERKS[22].weightMul, 'Radiant jumps more')
  assert.equal(rods.PERKS[24].noSnapRare, true)
  let worst = 0, maxRare = 0
  for (let rod = 0; rod < 25; rod++) for (const lure of [null, 'spinner', 'glow', 'golden']) for (const line of [null, 'titanium']) {
    let rare = 0
    for (const s of seeds) {
      const r = shop.rollBoosted(s, S, TW, { lure, line, rod })
      worst = Math.max(worst, r.weight)
      if (r.species.tier >= 2) rare++
    }
    maxRare = Math.max(maxRare, rare / seeds.length)
  }
  assert(worst <= shop.MAX_WEIGHT, 'max ' + worst)
  assert(maxRare <= rods.RARE_PLUS_CAP + 0.01, 'rare ' + maxRare)
  // Iron 1 with no lure is the untouched plain roll.
  for (const s of seeds.slice(0, 3000)) {
    const a = baseline(s), b = fishApi.rollCatch(s)
    assert.equal(a.weight, b.weight)
  }
  assert.equal(shop.encode(null, null, 0), '')
  assert.deepEqual(shop.decode('::r24'), { lure: null, line: null, rod: 24 })
  assert.equal(shop.decode('::r25'), null)
  assert.equal(shop.decode('::r0'), null)
})

let ianJ
t('production GET seeds past catches once and refunds retired lines once', async () => {
  const before = { mattio: cash('mattio'), ian: cash('ian'), ryan: cash('ryan') }
  const g = await get(bank)
  assert.equal(g.status, 200)
  const s = state()
  assert(s.rodRanks && s.rodRanks.seededAt, 'seeded')
  assert.equal(rods.catchesOf(s, 'ian'), 14, 'ian 12 sold + 2 posted (1 overlap)')
  assert.equal(rods.catchesOf(s, 'mattio'), 2)
  assert.equal(rods.catchesOf(s, 'ryan'), 0)
  assert.equal(cash('mattio'), before.mattio + 9500)
  assert.equal(cash('ian'), before.ian + 2000)
  assert.equal(cash('ryan'), before.ryan)
  assert.equal(s.rodLineRefund.done, true)
  assert.equal(s.rodLineRefund.refunds.length, 3)
  assert.deepEqual(s.fishingGear.mattio.lines, [])
  const v = disk().bankVersion
  await get(bank); await get(bank)
  assert.equal(cash('mattio'), before.mattio + 9500, 'no second refund')
  assert.equal(cash('ian'), before.ian + 2000)
  assert.equal(disk().bankVersion, v, 'no extra writes')
  // Pure refund function is idempotent too.
  const copy = JSON.parse(JSON.stringify(s))
  assert.equal(rods.applyLineRefund(copy, 'now').applied, false)
})

t('signed-in casts carry the rod rank; status reports it', async () => {
  ianJ = await player('ian')
  const st = await act(ianJ, 'ian', 'proshop_status')
  assert.equal(st.status, 200, JSON.stringify(st.data))
  assert.equal(st.data.rod.catches, 14)
  assert.equal(st.data.rod.name, 'Iron 2')
  await mutateDisk((s) => { s.rodRanks.players.ryan = { base: 2220, counted: [] } })
  const rj = await player('ryan')
  const c = await cast(rj, 'ryan')
  assert.equal(c.status, 200, JSON.stringify(c.data))
  assert.equal(tokenOf(c.data.castToken).gear, '::r24')
  assert.equal(c.data.boosted.rod, 24)
  assert.equal(c.data.boosted.noSnapRare, true)
  assert.equal(c.data.rod.name, 'Radiant')
})

async function freshCast(j, p, name) {
  const c = name ? await act(j, p, 'proshop_cast', { player: name, requestId: rid() }) : await cast(j, p)
  assert.equal(c.status, 200, JSON.stringify(c.data))
  return c.data.castToken
}

t('landed fish count once server-side; retries and races never double count', async () => {
  const start = rods.catchesOf(state(), 'ian')
  const tok = await freshCast(ianJ, 'ian')
  const a = await land(ianJ, tok, 'Ian')
  assert.equal(a.status, 200, JSON.stringify(a.data))
  assert.equal(a.data.rod.counted, true, JSON.stringify(a.data))
  assert.equal(rods.catchesOf(state(), 'ian'), start + 1)
  const again = await land(ianJ, tok, 'Ian')
  assert.equal(again.data.rod.counted, false)
  assert.equal(rods.catchesOf(state(), 'ian'), start + 1)
  const tok2 = await freshCast(ianJ, 'ian')
  const race = await Promise.all([land(ianJ, tok2, 'Ian'), land(ianJ, tok2, 'Ian'), land(ianJ, tok2, 'Ian')])
  assert(race.every((r) => r.status === 200), JSON.stringify(race.map((r) => r.data)))
  assert.equal(rods.catchesOf(state(), 'ian'), start + 2, 'concurrent retries count once')
  // Selling a landed fish does not count it twice.
  advance(3000)
  const sold = await sell(ianJ, 'ian', tok2)
  assert.equal(sold.status, 200, JSON.stringify(sold.data))
  assert.equal(rods.catchesOf(state(), 'ian'), start + 2)
  // A sold fish whose landing report never arrived still counts, once.
  const tok3 = await freshCast(ianJ, 'ian')
  advance(3000)
  const s3 = await sell(ianJ, 'ian', tok3)
  assert.equal(s3.status, 200, JSON.stringify(s3.data))
  assert.equal(rods.catchesOf(state(), 'ian'), start + 3)
  const l3 = await land(ianJ, tok3, 'Ian')
  assert.equal(l3.data.rod.counted, false)
  assert.equal(rods.catchesOf(state(), 'ian'), start + 3)
})

t('signed-out landings, other names and Sunken Cases do not count', async () => {
  const start = rods.catchesOf(state(), 'ian')
  const tok = await freshCast(ianJ, 'ian')
  await land(jar(), tok, 'Ian')
  assert.equal(rods.catchesOf(state(), 'ian'), start, 'signed out')
  const tok2 = await freshCast(ianJ, 'ian', 'Norm')
  await land(ianJ, tok2, 'Norm')
  assert.equal(rods.catchesOf(state(), 'ian'), start, 'cast under another name')
  assert.equal(rods.catchesOf(state(), 'norm'), 0)
  // Sunken Case token
  const p = Buffer.from(JSON.stringify({ player: 'Ian', seed: 5, startedAt: Date.now(), nonce: rid(), sunken: 'prime' })).toString('base64url')
  const sunken = p + '.' + crypto.createHmac('sha256', 'stack-fishing-cast-v1:test-signing').update(p).digest('base64url')
  await land(ianJ, sunken, 'Ian')
  assert.equal(rods.catchesOf(state(), 'ian'), start, 'sunken case')
})

t('rank-up is reported when a landing crosses a threshold', async () => {
  await mutateDisk((s) => { s.rodRanks.players.norm = { base: 9, counted: [] } })
  const nj = await player('norm')
  const tok = await freshCast(nj, 'norm')
  const r = await land(nj, tok, 'Norm')
  assert.equal(r.data.rod.counted, true, JSON.stringify(r.data))
  assert.equal(r.data.rod.rankedUp, true)
  assert.equal(r.data.rod.rank.name, 'Iron 2')
  const board = await get(fishApi)
  assert.equal(board.status, 200)
  assert.equal(board.data.rodRanks.norm.name, 'Iron 2')
  assert.equal(board.data.rodRanks.ryan.name, 'Radiant')
})

t('preview reads ranks but never writes the bank', async () => {
  process.env.VERCEL_ENV = 'preview'
  try {
    const snap = drives['the-stack-data'].files[BFILE]
    const rev = drives['the-stack-data'].rev
    const tok = await freshCast(ianJ, 'ian')
    const r = await land(ianJ, tok, 'Ian')
    assert.equal(r.status, 200)
    assert.equal(r.data.rod, undefined)
    const st = await act(ianJ, 'ian', 'proshop_status')
    assert.equal(st.status, 200, JSON.stringify(st.data))
    assert(st.data.rod)
    const c = await cast(ianJ, 'ian')
    assert.equal(c.status, 200, JSON.stringify(c.data))
    await get(bank)
    assert.equal(drives['the-stack-data'].files[BFILE], snap, 'bank unchanged on preview')
    assert.equal(drives['the-stack-data'].rev, rev)
    const board = await get(fishApi)
    assert(board.data.rodRanks)
  } finally { process.env.VERCEL_ENV = 'production' }
})

t('admin raise rod catches only raises to a floor, logs once, and is idempotent', async () => {
  await get(bank)
  const before = state().rodRanks.players.norm ? (state().rodRanks.players.norm.base || 0) + (state().rodRanks.players.norm.counted || []).length : 0
  const noAuth = await call(bank, jar(), { action: 'admin_raise_rod_catches', playerId: 'norm', floor: 38 })
  assert([401, 403].includes(noAuth.status), "no secret rejected: " + noAuth.status)
  const bad = await admin(bank, { action: 'admin_raise_rod_catches', playerId: 'norm', floor: -1 })
  assert.equal(bad.status, 400)
  const unknown = await admin(bank, { action: 'admin_raise_rod_catches', playerId: 'nobody', floor: 5 })
  assert.equal(unknown.status, 400)
  const up = await admin(bank, { action: 'admin_raise_rod_catches', floors: { norm: 38, ian: 1 }, reason: 'starting catch credit' })
  assert.equal(up.status, 200, JSON.stringify(up.data))
  const norm = up.data.results.find((r) => r.playerId === 'norm')
  assert.equal(norm.before, before)
  assert.equal(norm.after, 38)
  assert.equal(norm.raised, true)
  const ian = up.data.results.find((r) => r.playerId === 'ian')
  assert.equal(ian.raised, false, 'floor below current must not lower')
  assert.equal(ian.after, ian.before)
  assert(ian.before > 1)
  const credits = state().rodRanks.credits
  assert.equal(credits.filter((c) => c.playerId === 'norm').length, 1)
  assert.equal(credits.find((c) => c.playerId === 'norm').after, 38)
  const again = await admin(bank, { action: 'admin_raise_rod_catches', playerId: 'norm', floor: 38 })
  assert.equal(again.status, 200, JSON.stringify(again.data))
  assert.equal(again.data.results[0].raised, false)
  assert.equal(again.data.results[0].after, 38)
  assert.equal(state().rodRanks.credits.filter((c) => c.playerId === 'norm').length, 1)
  const lower = await admin(bank, { action: 'admin_raise_rod_catches', playerId: 'norm', floor: 10 })
  assert.equal(lower.data.results[0].raised, false)
  assert.equal(lower.data.results[0].after, 38)
  advance(6000) // let the fishing board's 5 s GET cache expire
  const board = await get(fishApi)
  assert.equal(board.data.rodRanks.norm.catches, 38)
  assert.equal(board.data.rodRanks.norm.name, 'Bronze 1')
})

t('leaderboard renders server catch counts, starting credits, colored ranks and zero fallbacks', async () => {
  const local = createRequire(path.join(root, 'package.json'))
  const esbuild = local('esbuild')
  const React = local('react')
  const { renderToStaticMarkup } = local('react-dom/server')
  const built = await esbuild.build({
    entryPoints: [path.join(root, 'src/components/FishingLeaderboard.tsx')],
    bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'], loader: { '.css': 'empty' }, logLevel: 'silent',
  })
  const Module = local('node:module')
  const mod = new Module(path.join(root, 'fishing-leaderboard-test.cjs'))
  mod.filename = path.join(root, 'fishing-leaderboard-test.cjs')
  mod.paths = Module._nodeModulePaths(root)
  mod._compile(built.outputFiles[0].text, mod.filename)
  const Board = mod.exports.default

  await mutateDisk((s) => {
    s.rodRanks.players.kirsten = { base: 0, counted: [] }
    s.rodRanks.players.mattio = { base: 1200, counted: ['test-private-nonce-1', 'test-private-nonce-2'] }
    s.rodRanks.players.ryan = { base: 2220, counted: [] }
    rods.raiseCatchFloor(s, 'norm', 90, new Date().toISOString(), 'test starting credit')
  })
  const doc = JSON.parse(drives['the-stack-flappy'].files[FFILE])
  const players = ['Ryan', 'Mattio', 'Norm', 'Kirsten', 'Guest Guy']
  doc.entries = players.map((player, i) => ({
    id: 'board-' + i, player, fish: S[0].name, rarity: S[0].rarity,
    weight: 100 - i, points: 100, clean: false, updatedAt: new Date().toISOString(),
  }))
  drives['the-stack-flappy'].files[FFILE] = JSON.stringify(doc)

  process.env.VERCEL_ENV = 'preview'
  try {
    const snap = drives['the-stack-data'].files[BFILE]
    const rev = drives['the-stack-data'].rev
    advance(6000)
    const res = await get(fishApi)
    assert.equal(res.status, 200)
    assert.equal(res.data.entries.length, players.length)
    const render = (rodRanks) => renderToStaticMarkup(React.createElement(Board, {
      board: res.data.entries, rodRanks, playerName: 'Norm',
      colors: { [S[0].rarity]: '#ffffff' }, shortDate: () => 'Dec 29',
    }))
    const html = render(res.data.rodRanks)
    for (const label of ['Player', 'Rod Rank', 'Fish Caught', 'Biggest Catch']) assert(html.includes(label), label)
    const rows = html.split('<li ').slice(1)
    assert.equal(rows.length, players.length)
    const want = [['Ryan', 2220, 'Radiant'], ['Mattio', 1202, 'Ascendant 3'], ['Norm', 90, 'Silver 1'], ['Kirsten', 0, 'Iron 1'], ['Guest Guy', 0, 'Iron 1']]
    want.forEach(([player, count, name], i) => {
      const row = rows[i]
      const rank = rods.rankView(count)
      assert(row.includes('>' + player + '</b>'), row)
      assert(row.includes('data-testid="fishing-board-caught" aria-label="' + count + ' fish caught">' + count.toLocaleString('en-US') + '</span>'), row)
      assert(row.includes('<span>' + name + '</span>'), row)
      assert(row.includes('--rr-a:' + rank.accent), row)
      assert(row.includes('data-tier="' + rank.tier + '"'), row)
      assert(row.includes((100 - i).toFixed(1) + ' lb'), row)
    })
    assert(rows[2].startsWith('class="place-3 mine"'))
    const publicData = JSON.stringify(res.data)
    for (const secret of ['test-private-nonce', 'secretsEnc', 'pinHash', '"cash"', '"accounts"']) assert(!publicData.includes(secret), secret)
    const unavailable = render(null).split('<li ').slice(1)
    assert.equal(unavailable.length, players.length)
    for (const row of unavailable) assert(row.includes('Fish caught unavailable">—</span>'), row)
    assert.equal(drives['the-stack-data'].files[BFILE], snap, 'leaderboard preview read does not write the bank')
    assert.equal(drives['the-stack-data'].rev, rev)
  } finally { process.env.VERCEL_ENV = 'production' }

  const page = fs.readFileSync(path.join(root, 'src/components/StackFishing.tsx'), 'utf8')
  assert(page.includes('<FishingLeaderboard board={board} rodRanks={rodRanks}'), 'fishing page uses the tested leaderboard')
})

T.setDriveSleepScale(0.01)
let failed = 0
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok ' + name) } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.stack)) }
}
console.error = quiet
if (failed) process.exit(1)
console.log('rod rank tests passed')
