// Wager total counter checks.
// Runs entirely against an in-memory Drive; never touches live storage.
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
fs.appendFileSync(path.join(tmp, 'api_src/stackmarket-bank.js'), '\nmodule.exports._t = { seedStore, encryptSecrets, decryptSecrets, hashPin, setDriveSleepScale, bjTable, blackjackEngine };\n')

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
  const url = extra.url || '/api/stackmarket-bank'
  await handler({ url, method: body ? 'POST' : 'GET', headers: hdr, body: body ? Buffer.from(JSON.stringify(body)) : undefined, socket: { remoteAddress: '127.0.0.1' } }, res)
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


const bank = instance('stackmarket-bank')
const T = bank._t
T.setDriveSleepScale(0)
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'src/data/casesCatalog.json'), 'utf8'))
const cheap = catalog.cases.find((c) => c.id === 'reaver')
const mid = catalog.cases.find((c) => c.id === 'rgx')
const seed = T.seedStore()
seed.state.lastDailyCashDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
for (const p of ['ryan', 'ian', 'norm']) {
  seed.secrets[p] = { pinSalt: 's', pinHash: T.hashPin('1234', 's'), nonce: null, failedAttempts: 0, lockedUntil: null }
  seed.state.accounts[p].cash = 20000
  seed.state.accounts[p].claimed = true
}
seed.state.bets.push({ id: 'old', playerId: 'norm', boardId: 'the-stack', marketId: 'pile', side: 'Yes', amount: 300, odds: 2, status: 'lost', at: '2026-12-22T00:00:00Z' })
seed.state.rouletteStats = { norm: { spins: 2, wagered: 250, returned: 0, net: -250, biggestWin: 0 } }
seed.state.neonArchive = { norm: { flights: 3, wagered: 120, returned: 0 } }
seed.state.cases = { norm: { inventory: [{ id: 'i1', skinId: catalog.skins[0].id, caseId: 'rgx', at: 'x' }], showcase: [], opened: 4, requests: [], loadout: {} } }
seed.state.blackjack = { games: {}, rigUsed: { kermie: true }, stats: {}, leaderboard: { norm: { net: 0, hands: 1, rounds: 1, wins: 0, losses: 1, pushes: 0, blackjacks: 0, wagered: 500, biggestWin: 0 } } }
const BFILE = '/stackmarket-bank.json'
drives['the-stack-data'].files[BFILE] = JSON.stringify({ state: seed.state, secretsEnc: T.encryptSecrets(seed.secrets), bankVersion: 1 })
const disk = () => JSON.parse(drives['the-stack-data'].files[BFILE])

const J = { ryan: jar(), ian: jar(), norm: jar() }
for (const p of Object.keys(J)) {
  const r = await call(bank, J[p], { action: 'unlock', playerId: p, pin: '1234', compact: true })
  assert.equal(r.status, 200, JSON.stringify(r.data))
}
const act = (p, action, extra = {}, h = bank) => call(h, J[p], { action, playerId: p, ...extra })
const totals = async (h = instance('stackmarket-bank')) => {
  const r = await call(h, jar(), null, { url: '/api/stackmarket-bank?action=wager_totals' })
  assert.equal(r.status, 200)
  return r.data
}
const stored = () => disk().state.wagerTotals

const seeded = { cases: 4 * mid.price, markets: 300, blackjack: 500, roulette: 250, other: 120 }
ops = []
const first = await totals()
assert.deepEqual(Object.keys(first).sort(), ['categories', 'ok', 'total', 'updatedAt'])
assert.deepEqual(first.categories, seeded)
assert.equal(first.total, Object.values(seeded).reduce((a, b) => a + b, 0))
assert.ok(!ops.some((o) => o.endsWith(':batch')), 'reading totals must not write')
assert.equal(stored(), undefined)
assert.ok(!/ryan|norm|ian/.test(JSON.stringify(first)))

const expect = { ...seeded }
const check = async (label) => {
  const w = stored() || {}
  for (const k of Object.keys(expect)) assert.equal(w[k], expect[k], label + ' ' + k)
  assert.deepEqual((await totals()).categories, expect, label)
}

// Rejected wagers change nothing.
assert.equal((await act('ryan', 'case_open', { caseId: 'nope', requestId: 'a'.repeat(32) })).status, 400)
assert.equal((await act('ryan', 'roulette_spin', { bets: [{ type: 'red', amount: 99999 }] })).status, 400)
assert.equal((await act('ryan', 'crash_wager', { stake: 1 })).status, 400)
assert.equal((await act('ryan', 'place_bet', { bet: { marketId: 'pile', side: 'Maybe', amount: 10 } })).status, 400)
assert.equal((await call(bank, jar(), { action: 'case_open', playerId: 'ryan', caseId: 'reaver', requestId: 'b'.repeat(32) })).status, 401)
assert.equal(stored(), undefined, 'rejected wagers must not create or change the counter')

// Case opening counts once; a replayed request id does not.
const rid = 'c'.repeat(32)
assert.equal((await act('ryan', 'case_open', { caseId: 'reaver', requestId: rid })).status, 200)
expect.cases += cheap.price
await check('case_open')
const dup = await act('ryan', 'case_open', { caseId: 'reaver', requestId: rid })
assert.equal(dup.data.duplicate, true)
await check('duplicate case_open')

// Selling is income.
const item = disk().state.cases.ryan.inventory[0]
assert.equal((await act('ryan', 'case_sell', { itemId: item.id })).status, 200)
await check('case_sell')

// Case battle: canceled ones don't count, played ones count both entries.
const b0 = await act('ryan', 'battle_create', { caseId: 'reaver' })
assert.equal((await act('ryan', 'battle_cancel', { battleId: b0.data.battle.id })).status, 200)
await check('battle_cancel')
const b1 = await act('ryan', 'battle_create', { caseId: 'rgx' })
assert.equal((await act('ryan', 'battle_join', { battleId: b1.data.battle.id })).status, 400)
await check('own battle')
assert.equal((await act('ian', 'battle_join', { battleId: b1.data.battle.id })).status, 200)
expect.cases += 2 * mid.price
assert.equal((await act('norm', 'battle_join', { battleId: b1.data.battle.id })).status, 409)
await check('battle_join')

// Roulette
assert.equal((await act('ian', 'roulette_spin', { bets: [{ type: 'red', amount: 100 }, { type: 'odd', amount: 50 }] })).status, 200)
expect.roulette += 150
await check('roulette')

// Crash
assert.equal((await act('norm', 'crash_wager', { stake: 40 })).status, 200)
expect.other += 40
assert.equal((await act('norm', 'crash_wager', { stake: 40 })).status, 409)
await check('crash')

// Markets (deadlines may have passed in the future; only check when betting is open)
if (Date.now() < Date.parse('2027-01-05T23:59:59-05:00')) {
  const bet = await act('ian', 'place_bet', { bet: { marketId: 'pile', side: 'Yes', amount: 75 } })
  assert.equal(bet.status, 200, JSON.stringify(bet.data))
  expect.markets += 75
  assert.equal((await act('ian', 'place_bet', { bet: { marketId: 'pile', side: 'Yes', amount: 500000 } })).status, 400)
  await check('market')
}

// Blackjack: buy-in is not a wager; each hand stake is, live and after cash-out.
const buy = await act('ryan', 'blackjack_buyin', { amount: 2000 })
assert.equal(buy.status, 200, JSON.stringify(buy.data))
let table = buy.data.table
assert.deepEqual((await totals()).categories, expect)
const bj = (a, extra = {}) => act('ryan', 'blackjack_' + a, { tableId: table.id, tableSeq: table.seq, ...extra })
assert.equal((await bj('deal', { bet: 99999 })).status, 400)
assert.deepEqual((await totals()).categories, expect)
let staked = 0
for (let i = 0; i < 6; i++) {
  let r = await bj('deal', { bet: 20 })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  table = r.data.table
  let g = r.data.game
  if (g.phase === 'insurance') { r = await bj('insure'); table = r.data.table; g = r.data.game }
  if (g.phase === 'player' && g.canSplit) { r = await bj('split'); table = r.data.table; g = r.data.game }
  if (g.phase === 'player' && g.canDouble && i % 2 === 0) { r = await bj('double'); table = r.data.table; g = r.data.game }
  const live = await totals()
  assert.equal(live.categories.blackjack, expect.blackjack + staked + g.totalBet, 'live blackjack table')
  while (g.phase === 'player') { r = await bj('stand'); table = r.data.table; g = r.data.game }
  assert.equal(g.phase, 'done')
  staked += g.totalBet
  assert.equal((await totals()).categories.blackjack, expect.blackjack + staked)
}
assert.equal(stored().blackjack, expect.blackjack, 'table stakes fold in at cash-out')
assert.equal((await bj('cashout')).status, 200)
expect.blackjack += staked
assert.equal((await bj('cashout')).status, 409)
await check('blackjack cash-out')

// Legacy in-bank blackjack hand: an extra stake counts once.
{
  const d = disk()
  const g = T.blackjackEngine.startGame({ bet: 100, rig: false, rand: (n) => Math.floor(Math.random() * n) })
  g.phase = 'player'; delete g.insurance
  g.hands[0].cards = [{ r: 5, s: 0 }, { r: 6, s: 1 }]
  d.state.blackjack.games.ian = g
  drives['the-stack-data'].files[BFILE] = JSON.stringify({ state: d.state, secretsEnc: d.secretsEnc, bankVersion: d.bankVersion + 1 })
  drives['the-stack-data'].rev++
  const r = await act('ian', 'blackjack_double')
  assert.equal(r.status, 200, JSON.stringify(r.data))
  expect.blackjack += 100
  await check('legacy double')
}

// Normal public GET is unchanged and doesn't expose the counter.
const pub = await call(bank, jar(), null)
assert.equal(pub.status, 200)
assert.ok(pub.data.accounts && !pub.data.wagerTotals)
console.log('wager totals tests passed')
