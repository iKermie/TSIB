// Security regression checks for the StackMarket bank and Connect 4 APIs.
// Runs entirely against an in-memory Drive; never touches live storage.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { connect4Tests } from './connect4-tests.mjs'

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

t('#13 unauthenticated POSTs never reach storage', async () => {
  ops = []
  const a = jar()
  assert.equal((await call(bank, a, { action: 'place_bet', playerId: 'ryan' })).status, 401)
  assert.equal((await call(bank, a, { action: 'blackjack_deal', playerId: 'ryan', bet: 10 })).status, 401)
  assert.equal((await call(bank, a, { action: 'unlock', playerId: 'ryan', pin: 'x' })).status, 400)
  assert.equal((await call(bank, a, { action: 'unlock', playerId: 'nobody', pin: '1234' })).status, 400)
  assert.equal((await call(bank, a, { action: 'admin_reset_pin', playerId: 'ryan' })).status, 401)
  assert.equal((await call(bank, a, { action: 'nope' })).status, 400)
  a.c.stack_bank_session = Buffer.from('ryan.abc.' + Date.now()).toString('base64url') + '.forged'
  assert.equal((await call(bank, a, { action: 'place_bet', playerId: 'ryan' })).status, 401)
  assert.equal((await call(bank, a, { action: 'session' })).data.authenticated, false)
  assert.deepEqual(ops, [])
})

t('#11 rig headers are gone', async () => {
  const r = await call(bank, jar())
  assert.equal(r.status, 200)
  assert.equal(r.headers['x-blackjack-extra-win'], undefined)
  assert.equal(r.headers['x-blackjack-third-win'], undefined)
})

t('#3 4-digit sign-in works and escalating timeouts are temporary and per connection', async () => {
  const a = jar('203.0.113.150')
  assert.equal((await login(a, 'ian')).status, 200)
  const ip = '198.51.100.7'
  const miss = async () => {
    bank._t.pinGate.clear()
    await mutateDisk((_, ss) => { delete ss.__ipFailures })
    return call(bank, jar(ip), { action: 'unlock', playerId: 'ian', pin: '9999' })
  }
  const pair = async () => Object.values((await diskSecrets()).ian.pairFails)[0]
  for (let i = 1; i <= 4; i++) assert.equal((await miss()).status, 401)
  assert.equal((await miss()).status, 429)
  const first = (await pair()).until - Date.now()
  assert(first > 4 * 60e3 && first <= 5 * 60e3)
  // The owner on their own connection is not blocked.
  assert.equal((await login(jar('198.51.100.8'), 'ian')).status, 200)
  const expire = () => mutateDisk((_, ss) => { for (const p of Object.values(ss.ian.pairFails)) p.until = 0; ss.ian.lockedUntil = null })
  let n = 5, longest = first
  while (n < 30) {
    await expire(); n++
    const r = await miss()
    const p = await pair()
    assert.equal(p.n, n)
    if (r.status === 429) longest = Math.max(longest, p.until - Date.now())
  }
  assert(longest > 59 * 60e3 && longest <= 60 * 60e3)
  await expire()
  bank._t.pinGate.clear(); await mutateDisk((_, ss) => { delete ss.__ipFailures })
  assert.equal((await login(jar(ip), 'ian')).status, 200)
  assert.equal(Object.keys((await diskSecrets()).ian.pairFails).length, 0)
})

t('#3 durable per-IP failure limit', async () => {
  const ip = '192.0.2.77'
  const players = ['norm', 'mattio', 'ryan']
  for (let i = 0; i < 10; i++) {
    bank._t.pinGate.clear()
    await call(bank, jar(ip), { action: 'unlock', playerId: players[i % 3], pin: '0000' })
  }
  assert(Object.values((await diskSecrets()).__ipFailures).some((r) => r.lockedUntil > Date.now()))
  bank = instance('stackmarket-bank')
  assert.equal((await login(jar(ip), 'kermie')).status, 429)
  await mutateDisk((_, ss) => { const r = Object.values(ss.__ipFailures).find((x) => x.lockedUntil > Date.now()); r.lockedUntil = 0; r.day = 40 })
  await call(bank, jar(ip), { action: 'unlock', playerId: 'norm', pin: '0000' })
  const locks = Object.values((await diskSecrets()).__ipFailures).map((x) => x.lockedUntil - Date.now())
  assert(Math.max(...locks) > 0 && Math.max(...locks) <= 3600e3)
  await mutateDisk((_, s) => { for (const p of players) { s[p].failedAttempts = 0; s[p].lockedUntil = null } })
})

t('#4 claims need a one-time admin code', async () => {
  const a = jar()
  assert.equal((await call(bank, a, { action: 'claim', playerId: 'chin', pin: '1111' })).status, 403)
  assert.equal((await call(bank, a, { action: 'claim', playerId: 'chin', pin: '1111', claimCode: 'AAAAA-BBBBB' })).status, 403)
  assert.equal((await call(bank, a, { action: 'place_bet', playerId: 'chin', pin: '1234' })).status, 401)
  assert.equal((await diskSecrets()).chin, undefined)
  assert.equal((await call(bank, a, { action: 'admin_issue_claim_code', playerId: 'chin' })).status, 401)
  const issued = await admin(bank, { action: 'admin_issue_claim_code', playerId: 'chin' })
  assert.equal(issued.status, 200)
  const code = issued.data.claimCode
  assert.equal((await call(bank, a, { action: 'claim', playerId: 'doof', pin: '1111', claimCode: code })).status, 403)
  assert.equal((await call(bank, a, { action: 'claim', playerId: 'chin', pin: '1111', claimCode: code.toLowerCase() })).status, 200)
  assert.equal((await diskSecrets()).__claims.chin, undefined)
  const reset = await admin(bank, { action: 'admin_reset_pin', playerId: 'chin' })
  assert.equal(reset.status, 200); assert(reset.data.claimCode)
  assert.equal((await call(bank, jar(), { action: 'claim', playerId: 'chin', pin: '1111', claimCode: code })).status, 403)
  assert.equal((await call(bank, jar(), { action: 'claim', playerId: 'chin', pin: '2222', claimCode: reset.data.claimCode })).status, 200)
})

const ry = jar()
const bj = (h, j, action, table, extra = {}) => call(h, j, { action: 'blackjack_' + action, playerId: 'ryan', ...(table ? { tableId: table.id, tableSeq: table.seq } : {}), ...extra })
async function finish(h, j) {
  let r = await bj(h, j, 'resume')
  let g = r.data.game
  while (g && (g.phase === 'player' || g.phase === 'insurance')) {
    r = await bj(h, j, g.phase === 'insurance' ? 'decline_insurance' : 'stand', r.data.table)
    assert.equal(r.status, 200); g = r.data.game
  }
  return r.data
}

t('#1/#6 replayed and forked blackjack tables are rejected', async () => {
  assert.equal((await login(ry, 'ryan')).status, 200)
  const buy = await bj(bank, ry, 'buyin', null, { amount: 1000 })
  assert.equal(buy.status, 200)
  const saved = clone(ry)
  const cookie = T.bjTable.openAny(decodeURIComponent(ry.c[T.bjTable.COOKIE]))
  assert.equal(cookie.kind, 'ref'); assert.equal(cookie.chips, undefined)
  const dealt = await bj(bank, ry, 'deal', buy.data.table, { bet: 100 })
  assert.equal(dealt.status, 200)
  assert.equal(sideDisk().tables.ryan.seq, 1, 'move is stored before responding')
  const other = instance('stackmarket-bank')
  const replay = await bj(other, clone(saved), 'deal', buy.data.table, { bet: 100 })
  assert.equal(replay.status, 409)
  assert.equal(replay.data.table.seq, 1)
  const noSeq = await call(other, ry, { action: 'blackjack_deal', playerId: 'ryan', bet: 100 })
  assert.equal(noSeq.status, 409)
  const cur = await finish(bank, ry)
  const a = instance('stackmarket-bank'), b = instance('stackmarket-bank')
  const results = await Promise.all([bj(a, clone(ry), 'deal', cur.table, { bet: 50 }), bj(b, clone(ry), 'deal', cur.table, { bet: 50 })])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  assert.equal((await bj(other, clone(saved), 'topup', buy.data.table, { amount: 100 })).status, 409)
  assert.equal((await bj(other, clone(saved), 'cashout', buy.data.table)).status, 409)
  const latest = await finish(bank, ry)
  assert.equal((await bj(bank, ry, 'topup', latest.table, { amount: 100 })).status, 200)
})

t('#10 blackjack moves re-check the session', async () => {
  const cur = (await bj(bank, ry, 'open')).data.table
  const old = clone(ry)
  await mutateDisk((_, s) => { s.ryan.nonce = 'rotated' })
  assert.equal((await bj(bank, old, 'deal', cur, { bet: 10 })).status, 401)
  ry.c = {}
  assert.equal((await login(ry, 'ryan')).status, 200)
  const latest = (await bj(bank, ry, 'resume')).data.table
  const gone = clone(ry)
  assert.equal((await bj(bank, ry, 'cashout', latest)).status, 200)
  assert.equal(disk().state.accounts.ryan.cash, 20000 - 1100 + latest.chips)
  assert.equal((await bj(instance('stackmarket-bank'), gone, 'deal', latest, { bet: 10 })).status, 409)
})

t('#1 legacy cookie tables migrate to the server', async () => {
  const BT = T.bjTable
  const legacy = BT.create({ playerId: 'norm', amount: 500, bankBalance: 19500, authNonce: 'x', rig: null, board: { leaderboard: [], biggestPayouts: [] }, stats: null })
  const moved = JSON.parse(JSON.stringify(legacy)); moved.seq = 3; moved.chips = 450
  await mutateDisk((st) => { st.accounts.norm.cash = 19500; st.blackjack.tables.norm = { id: legacy.id, createdAt: legacy.createdAt, expiresAt: legacy.expiresAt, checkpoint: BT.seal(legacy) } })
  drives['the-stack-flappy'].files['/blackjack-table-norm.json'] = JSON.stringify({ state: BT.seal(moved) })
  const nm = jar()
  await login(nm, 'norm')
  nm.c[BT.COOKIE] = BT.seal(legacy)
  // QA #13: blackjack_open is a pure read. It shows the newest legacy copy but migrates nothing.
  const beforeOpen = JSON.stringify(disk())
  const cookieBeforeOpen = nm.c[BT.COOKIE]
  const ro = await call(bank, nm, { action: 'blackjack_open', playerId: 'norm' })
  assert.equal(ro.status, 200); assert.equal(ro.data.balance, 450)
  assert.equal(JSON.stringify(disk()), beforeOpen, 'blackjack_open must not write')
  assert.equal(nm.c[BT.COOKIE], cookieBeforeOpen, 'blackjack_open must not change the table cookie')
  const r = await call(bank, nm, { action: 'blackjack_resume', playerId: 'norm' })
  assert.equal(r.status, 200); assert.equal(r.data.balance, 450)
  assert.equal(disk().state.blackjack.tables.norm.server, 3)
  const out = await call(bank, nm, { action: 'blackjack_cashout', playerId: 'norm', tableId: r.data.table.id, tableSeq: r.data.table.seq })
  assert.equal(out.status, 200); assert.equal(disk().state.accounts.norm.cash, 19950)
})

t('#11 rigged games never carry game.rigged', async () => {
  const k = jar()
  await login(k, 'kermie')
  const b1 = await call(bank, k, { action: 'blackjack_buyin', playerId: 'kermie', amount: 1000 })
  assert.equal(b1.data.rigAvailable, true)
  const d = await call(bank, k, { action: 'blackjack_deal', playerId: 'kermie', bet: 100, tableId: b1.data.table.id, tableSeq: b1.data.table.seq })
  assert.equal(d.status, 200); assert.equal('rigged' in d.data.game, false)
})

t('#7 a second save cannot overwrite another write', async () => {
  const h = instance('stackmarket-bank')._t
  const store = await h.loadStore(true)
  store.state.accounts.mattio.cash += 1
  afterBatch = async (d) => {
    const x = JSON.parse(d.files[BFILE]); x.state.accounts.doof.cash += 77; x.bankVersion++
    d.files[BFILE] = JSON.stringify(x); d.rev++
  }
  await h.saveStore(store)
  store.state.accounts.mattio.cash += 1
  await assert.rejects(h.saveStore(store), (e) => e.conflict === true)
  assert.equal(disk().state.accounts.doof.cash, 2077)
})

t('#12 crash_wager does not return a token', async () => {
  const mw = jar(); assert.equal((await login(mw, 'mattio')).status, 200)
  const r = await call(bank, mw, { action: 'crash_wager', playerId: 'mattio', stake: 10 })
  assert.equal(r.status, 200); assert.equal(r.data.token, undefined)
  const smb = fs.readFileSync(path.join(root, 'src/stackmarketBank.ts'), 'utf8')
  assert(!/localAction|writeSecrets/.test(smb))
})

t('A every PIN attempt is committed and PINs only work on unlock/claim', async () => {
  const h = instance('stackmarket-bank')
  const s = jar(); assert.equal((await call(h, s, { action: 'unlock', playerId: 'ian', pin: '1234', compact: true })).status, 200)
  const v0 = disk().bankVersion
  assert.equal((await call(h, s, { action: 'unlock', playerId: 'ian', pin: '1234', compact: true })).status, 200)
  assert.equal(disk().bankVersion, v0 + 1, 'accepted PIN is committed before the session is issued')
  ops = []
  const inline = await call(h, jar(), { action: 'place_bet', playerId: 'ian', pin: '1234' })
  assert.equal(inline.status, 401); assert.equal(inline.headers['set-cookie'], undefined); assert.deepEqual(ops, [])
  assert(!fs.readFileSync(path.join(root, 'src/components/StackFishing.tsx'), 'utf8').includes('body.pin'))
  // A guess checked against state that a concurrent failure changed is re-evaluated.
  const guesser = instance('stackmarket-bank')
  const orig = globalThis.fetch
  let once = true
  globalThis.fetch = async (u, o) => {
    const out = await orig(u, o)
    if (once && String(u).includes('/read') && String(u).includes('the-stack-data')) {
      once = false
      await mutateDisk((_, ss) => { ss.ian.lockV2 = true; ss.ian.failedAttempts = 20; ss.ian.lastFailAt = Date.now(); ss.ian.lockedUntil = new Date(Date.now() + 60000).toISOString() })
    }
    return out
  }
  const g = jar('198.18.7.7')
  const r = await call(guesser, g, { action: 'unlock', playerId: 'ian', pin: '1234', compact: true })
  globalThis.fetch = orig
  assert.equal(r.status, 429); assert.equal(g.c.stack_bank_session, undefined)
  assert.equal((await admin(h, { action: 'admin_unlock_pin', playerId: 'ian' })).status, 200)
})

t('B no automatic permanent locks; legacy hard locks clear; admin can lock', async () => {
  const h = instance('stackmarket-bank')
  const s = jar('198.18.0.1'); assert.equal((await call(h, s, { action: 'unlock', playerId: 'mattio', pin: '1234', compact: true })).status, 200)
  await mutateDisk((_, ss) => { ss.mattio.hardLocked = new Date().toISOString(); ss.mattio.failedAttempts = 20; ss.mattio.lockedUntil = new Date(Date.now() + 864e5).toISOString(); delete ss.mattio.lockV2 })
  assert.equal((await call(h, s, { action: 'blackjack_resume', playerId: 'mattio' })).status, 200)
  assert.equal((await call(instance('stackmarket-bank'), jar())).status, 200)
  let m = (await diskSecrets()).mattio
  assert.equal(m.hardLocked, undefined); assert.equal(m.lockedUntil, null)
  // Spraying from many connections only pauses briefly, and the owner's known connection skips it.
  for (let i = 0; i < 20; i++) { h._t.pinGate.clear(); await call(h, jar('198.18.10.' + i), { action: 'unlock', playerId: 'mattio', pin: '0000', compact: true }) }
  m = (await diskSecrets()).mattio
  const left = new Date(m.lockedUntil) - Date.now()
  assert(left > 0 && left <= 5 * 60e3)
  assert.equal((await call(h, jar('198.18.11.1'), { action: 'unlock', playerId: 'mattio', pin: '1234', compact: true })).status, 429)
  assert.equal((await call(h, jar('198.18.0.1'), { action: 'unlock', playerId: 'mattio', pin: '1234', compact: true })).status, 200)
  assert.equal((await call(h, jar(), { action: 'admin_lock_bank', playerId: 'mattio' })).status, 401)
  assert.equal((await admin(h, { action: 'admin_lock_bank', playerId: 'mattio' })).status, 200)
  assert.equal((await call(h, s, { action: 'session' })).data.authenticated, false)
  h._t.pinGate.clear()
  assert.equal((await call(h, jar('198.18.0.1'), { action: 'unlock', playerId: 'mattio', pin: '1234', compact: true })).status, 423)
  assert.equal((await admin(h, { action: 'admin_unlock_pin', playerId: 'mattio' })).status, 200)
  assert.equal((await call(h, jar('198.18.0.1'), { action: 'unlock', playerId: 'mattio', pin: '1234', compact: true })).status, 200)
})

t('C bad claim guesses throttle the caller and never delete the code', async () => {
  const h = instance('stackmarket-bank')
  const v0 = disk().bankVersion
  assert.equal((await call(h, jar('198.18.1.1'), { action: 'claim', playerId: 'izzi', pin: '1111', claimCode: 'AAAAA-BBBBB' })).status, 403)
  assert.equal(disk().bankVersion, v0, 'no write without an active code')
  const code = (await admin(h, { action: 'admin_issue_claim_code', playerId: 'izzi' })).data.claimCode
  let last
  for (let i = 0; i < 12; i++) { h._t.pinGate.clear(); last = await call(h, jar('198.18.1.2'), { action: 'claim', playerId: 'izzi', pin: '1111', claimCode: 'AAAAA-BBBBB' }) }
  assert.equal(last.status, 429)
  for (let i = 0; i < 12; i++) { h._t.pinGate.clear(); await call(h, jar('198.18.2.' + i), { action: 'claim', playerId: 'izzi', pin: '1111', claimCode: 'AAAAA-BBBBC' }) }
  assert((await diskSecrets()).__claims.izzi)
  assert.equal((await call(h, jar('198.18.3.1'), { action: 'claim', playerId: 'izzi', pin: '1111', claimCode: code })).status, 200)
})

t('E IPv6 /64 grouping and locked counters survive trimming', async () => {
  const x = instance('stackmarket-bank')._t
  assert.equal(x.ipBucket('2001:db8:1:2:aaaa::1'), x.ipBucket('2001:0db8:0001:0002::ffff'))
  assert.notEqual(x.ipBucket('2001:db8:1:2::1'), x.ipBucket('2001:db8:1:3::1'))
  assert.equal(x.ipBucket('::ffff:192.0.2.1'), '192.0.2.1')
  const now = Date.now()
  const rows = { locked: { at: now, n: 0, dayAt: now - 3600e3, day: 10, lockedUntil: now + 3600e3 } }
  for (let i = 0; i < 499; i++) rows['k' + i] = { at: now, n: 1, dayAt: now - i, day: 1, lockedUntil: 0 }
  const ss = { __ipFailures: rows }
  x.registerIpFailure(ss, { headers: { 'x-real-ip': '198.18.9.9' } })
  assert.equal(Object.keys(rows).length, 500); assert(rows.locked)
})

t('F legacy tables need a current backup and are not migrated by GET', async () => {
  const BT = T.bjTable
  const legacy = BT.create({ playerId: 'norm', amount: 300, bankBalance: 1, authNonce: 'x', rig: null, board: { leaderboard: [], biggestPayouts: [] }, stats: null })
  legacy.createdAt -= 3 * 3600e3; legacy.updatedAt = legacy.createdAt; legacy.expiresAt = legacy.createdAt + BT.IDLE_MS
  const moved = JSON.parse(JSON.stringify(legacy)); moved.seq = 4; moved.chips = 250
  await mutateDisk((st) => { st.accounts.norm.cash = 1000; st.blackjack.tables.norm = { id: legacy.id, createdAt: legacy.createdAt, expiresAt: legacy.expiresAt, checkpoint: BT.seal(legacy) } })
  const path4 = '/blackjack-table-norm.json'
  drives['the-stack-flappy'].files[path4] = JSON.stringify({ state: BT.seal(moved) }); drives['the-stack-flappy'].rev++
  const v0 = disk().bankVersion
  assert.equal((await call(instance('stackmarket-bank'), jar())).status, 200)
  assert.equal(disk().state.blackjack.tables.norm.server, undefined)
  // Owner returns while the backup read lags: nothing is migrated.
  const nm = jar(); const h = instance('stackmarket-bank'); await call(h, nm, { action: 'unlock', playerId: 'norm', pin: '1234', compact: true })
  staleReads['the-stack-flappy' + path4] = JSON.stringify({ state: BT.seal(legacy) })
  h._t.setDriveSleepScale(0.01)
  const lag = await call(h, nm, { action: 'blackjack_resume', playerId: 'norm' })
  delete staleReads['the-stack-flappy' + path4]
  assert.equal(lag.status, 503); assert.equal(disk().state.accounts.norm.cash, 1000)
  const ok = await call(h, nm, { action: 'blackjack_resume', playerId: 'norm' })
  assert.equal(ok.status, 200); assert.equal(disk().state.accounts.norm.cash, 1250)
  // Past the grace period the GET settles it from the current backup.
  const old = BT.create({ playerId: 'norm', amount: 100, bankBalance: 1, authNonce: 'x', rig: null, board: { leaderboard: [], biggestPayouts: [] }, stats: null })
  old.createdAt -= 40 * 3600e3; old.updatedAt = old.createdAt; old.expiresAt = old.createdAt + BT.IDLE_MS
  await mutateDisk((st) => { st.blackjack.tables.norm = { id: old.id, createdAt: old.createdAt, expiresAt: old.expiresAt, checkpoint: BT.seal(old) } })
  assert.equal((await call(instance('stackmarket-bank'), jar())).status, 200)
  assert.equal(disk().state.blackjack.tables.norm, undefined); assert.equal(disk().state.accounts.norm.cash, 1350)
  assert(v0 > 0)
})

t('G moves use the separate table Drive and money moves stay exact', async () => {
  const h = instance('stackmarket-bank')
  const k = jar()
  await call(h, k, { action: 'unlock', playerId: 'norm', pin: '1234', compact: true })
  const act = (hh, a, tb, extra = {}, j = k) => call(hh, j, { action: 'blackjack_' + a, playerId: 'norm', ...(tb ? { tableId: tb.id, tableSeq: tb.seq } : {}), ...extra })
  await act(h, 'resume')
  if (disk().state.blackjack.tables.norm) await act(h, 'cashout', (await act(h, 'resume')).data.table, { leave: true })
  const start = disk().state.accounts.norm.cash
  const buy = await act(h, 'buyin', null, { amount: 500 })
  assert.equal(disk().state.blackjack.tables.norm.server, 3)
  const vb = disk().bankVersion
  let cur = await act(h, 'deal', buy.data.table, { bet: 20 })
  while (cur.data.game && ['player', 'insurance'].includes(cur.data.game.phase)) cur = await act(h, cur.data.game.phase === 'player' ? 'stand' : 'decline_insurance', cur.data.table)
  assert.equal(cur.status, 200)
  assert.equal(disk().bankVersion, vb, 'moves do not rewrite the bank')
  // A bank conflict during top-up charges once.
  const orig = globalThis.fetch; let once = true
  globalThis.fetch = async (u, o) => {
    if (once && String(u).includes('the-stack-data/fs/batch')) { once = false; await mutateDisk((st) => { st.accounts.doof.cash += 1 }) }
    return orig(u, o)
  }
  const top = await act(h, 'topup', cur.data.table, { amount: 100 })
  globalThis.fetch = orig
  assert.equal(top.status, 200); assert.equal(top.data.balance, cur.data.balance + 100)
  assert.equal(disk().state.accounts.norm.cash, start - 600)
  const again = await act(instance('stackmarket-bank'), 'resume')
  assert.equal(again.data.balance, top.data.balance)
  // Cash-out racing a deal: exactly the frozen amount comes back.
  const x = instance('stackmarket-bank'), y = instance('stackmarket-bank')
  const [c1, d1] = await Promise.all([act(x, 'cashout', again.data.table, {}, clone(k)), act(y, 'deal', again.data.table, { bet: 10 }, clone(k))])
  if (c1.status === 200) {
    assert.notEqual(d1.status, 200)
    assert.equal(disk().state.accounts.norm.cash, start - 600 + again.data.balance)
  } else {
    assert.equal(d1.status, 200)
    const tb = d1.data.table
    const out = await act(y, 'cashout', tb, { leave: true })
    assert.equal(out.status, 200)
    assert.equal(disk().state.accounts.norm.cash, start - 600 + out.data.cashedOut)
  }
  // Expired table is settled once by GET.
  const before = disk().state.accounts.norm.cash
  const b2 = await act(h, 'buyin', null, { amount: 50 })
  const sd = sideDisk()
  const st = T.bjTable.open(disk().state.blackjack.tables.norm.checkpoint); st.expiresAt = Date.now() - 1; st.seq += 1
  sd.version++; sd.tables.norm = { id: st.id, seq: st.seq, closed: false, state: T.bjTable.seal(st) }
  drives['the-stack-blackjack'].files['/tables.json'] = JSON.stringify(sd); drives['the-stack-blackjack'].rev++
  await mutateDisk((s) => { s.blackjack.tables.norm.expiresAt = Date.now() - 1 })
  await Promise.all([call(instance('stackmarket-bank'), jar()), call(instance('stackmarket-bank'), jar())])
  assert.equal(disk().state.blackjack.tables.norm, undefined)
  assert.equal(disk().state.accounts.norm.cash, before)
  assert(b2.data.table)
  // Pre-split server tables still work in place.
  const s2 = T.bjTable.create({ playerId: 'norm', amount: 40, bankBalance: before - 40, rig: null, board: { leaderboard: [], biggestPayouts: [] }, stats: null })
  await mutateDisk((s) => { s.accounts.norm.cash -= 40; s.blackjack.tables.norm = { id: s2.id, createdAt: s2.createdAt, expiresAt: s2.expiresAt, server: 2, seq: s2.seq, checkpoint: T.bjTable.seal(s2) } })
  const r2 = await act(h, 'resume')
  const o2 = await act(h, 'cashout', r2.data.table)
  assert.equal(o2.status, 200); assert.equal(disk().state.accounts.norm.cash, before)
})

const CFILE = '/connect4_leaderboard.json'
drives['the-stack-flappy'].files[CFILE] = JSON.stringify({ entries: [{ player: 'Kermie', wins: 2, losses: 0, draws: 0, updatedAt: 'x' }], usedRuns: [], kermieEasy: { usedAt: null, gameId: null } })
let c4 = instance('connect4')
const cdisk = () => JSON.parse(drives['the-stack-flappy'].files[CFILE])

t('#5/#8 easy rig is removed and GET is cached', async () => {
  const src = fs.readFileSync(path.join(root, 'api_src/connect4.js'), 'utf8')
  assert(!/weakMove|reserveEasy|consumeEasy|easyState|\.easy\b/.test(src))
  assert.equal((await call(c4, jar())).status, 200)
  assert.equal('kermieEasy' in cdisk(), false)
  assert.equal(cdisk().entries[0].wins, 2)
  ops = []
  await call(c4, jar())
  assert.deepEqual(ops, [])
})

t('#2 Connect 4 requires a session and binds results', async () => {
  ops = []
  assert.equal((await call(c4, jar(), { action: 'start', player: 'Kermie' })).status, 401)
  assert.deepEqual(ops, [])
  const s = await call(c4, ry, { action: 'start', player: 'Kermie' })
  assert.equal(s.status, 200); assert.equal(s.data.player, 'Ryan')
  const m = await call(c4, ry, { action: 'move', token: s.data.game.token, column: 0 })
  assert.equal(m.status, 200)
  const r = await call(c4, ry, { action: 'resign', token: m.data.game.token })
  assert.equal(r.status, 200); assert.equal(r.data.game.posted, true)
  assert.equal(cdisk().entries.find((x) => x.player === 'Ryan').losses, 1)
  assert.equal(cdisk().entries.find((x) => x.player === 'Kermie').losses, 0)
  assert.equal((await call(c4, ry, { action: 'submit', token: r.data.game.token, player: 'Kermie' })).status, 200)
  assert.equal(cdisk().entries.find((x) => x.player === 'Ryan').losses, 1)
  const k = jar(); await login(k, 'kermie')
  assert.equal((await call(c4, k, { action: 'submit', token: r.data.game.token })).status, 403)
})

t('#9/#8 Connect 4 tokens are single-use and games are capped', async () => {
  const s = await call(c4, ry, { action: 'start' })
  const m = await call(c4, ry, { action: 'move', token: s.data.game.token, column: 0 })
  assert.equal(m.status, 200)
  c4 = instance('connect4')
  const replay = await call(c4, ry, { action: 'move', token: s.data.game.token, column: 6 })
  assert.equal(replay.status, 409); assert.equal(replay.data.game.moves, m.data.game.moves)
  const [x, y] = await Promise.all([
    call(instance('connect4'), ry, { action: 'move', token: m.data.game.token, column: 1 }),
    call(instance('connect4'), ry, { action: 'move', token: m.data.game.token, column: 5 }),
  ])
  assert.deepEqual([x.status, y.status].sort(), [200, 409])
  c4 = instance('connect4')
  await call(c4, ry, { action: 'start' })
  assert.equal(cdisk().entries.find((e) => e.player === 'Ryan').losses, 2)
  const d = cdisk(); d.limits.ryan.n = 1000; drives['the-stack-flappy'].files[CFILE] = JSON.stringify(d); drives['the-stack-flappy'].rev++
  assert.equal((await call(c4, ry, { action: 'start' })).status, 429)
})

t('D idle Connect 4 games are settled on the next leaderboard write', async () => {
  const d = cdisk()
  d.games.norm = { id: 'idle1', color: 0, moves: '44', at: Date.now() - 26 * 3600e3, seq: 1, posted: false }
  d.games.doof = { id: 'fresh1', color: 0, moves: '44', at: Date.now() - 26 * 3600e3, lastAt: Date.now(), seq: 1, posted: false }
  d.games.izzi = { id: 'untouched', color: 1, moves: '4', at: Date.now() - 26 * 3600e3, seq: 0, posted: false }
  d.version++; drives['the-stack-flappy'].files[CFILE] = JSON.stringify(d); drives['the-stack-flappy'].rev++
  const k = jar(); await login(k, 'kermie')
  assert.equal((await call(instance('connect4'), k, { action: 'start' })).status, 200)
  const after = cdisk()
  assert.equal(after.entries.find((e) => e.player === 'Norm').losses, 1)
  assert(after.games.norm.posted && !after.games.doof.posted && !after.games.izzi.posted)
})

t('#14 Connect 4 limiter ignores X-Forwarded-For', async () => {
  c4 = instance('connect4')
  let last
  for (let i = 0; i < 95; i++) last = await call(c4, jar(), null, { 'x-real-ip': '', 'x-vercel-forwarded-for': '198.51.100.9', 'x-forwarded-for': '10.0.0.' + i })
  assert.equal(last.status, 429)
})

// ---- Remembered browsers ----
const rb = instance('stackmarket-bank')
const sc = (r) => [].concat(r.headers['set-cookie'] || []).find((c) => c.startsWith('stack_bank_session=')) || ''
const devToken = (j) => Buffer.from(decodeURIComponent(j.c.stack_bank_session).split('.')[0], 'base64url').toString().split('.')[1]
const rbLogin = (j, playerId, remember, pin = '1234') => { rb._t.pinGate.clear(); return call(rb, j, { action: 'unlock', playerId, pin, remember, compact: true }) }
const rbSession = async (j) => (await call(rb, j, { action: 'session' })).data
const DAY = 864e5
const balancesBefore = () => JSON.stringify(Object.fromEntries(Object.entries(disk().state.accounts).map(([k, v]) => [k, v.cash])))

t('remember: issues a hashed 30-day cookie accepted everywhere', async () => {
  const money = balancesBefore()
  const j = jar()
  const r = await rbLogin(j, 'ian', true)
  assert.equal(r.status, 200)
  const c = sc(r)
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=2592000']) assert(c.includes(flag), flag)
  const tok = devToken(j)
  assert(/^r_[A-Za-z0-9_-]{43}$/.test(tok))
  const s = (await diskSecrets()).ian
  assert(!JSON.stringify(s).includes(tok.slice(2)), 'raw token must not be stored')
  assert(s.devices.some((d) => d.exp - Date.now() > 29.9 * DAY && /^[0-9a-f]{64}$/.test(d.h)))
  const fresh = instance('stackmarket-bank')
  assert.equal((await call(fresh, clone(j), { action: 'session' })).data.playerId, 'ian')
  assert.equal((await call(fresh, clone(j), { action: 'blackjack_resume' })).data.playerId, 'ian')
  assert.equal((await call(instance('connect4'), clone(j), { action: 'resume' })).data.playerId, 'ian')
  assert.equal((await call(fresh, clone(j), { action: 'showcase_remove', playerId: 'ian', type: 'skin', itemId: 'none' })).status !== 401, true)
  // Still cannot act as someone else or smuggle a PIN.
  assert.equal((await call(fresh, clone(j), { action: 'place_bet', playerId: 'ryan' })).status, 401)
  assert.equal((await call(fresh, clone(j), { action: 'place_bet', playerId: 'ian', pin: '1234' })).status, 401)
  assert.equal(balancesBefore(), money)
})

t('remember: slides on use, at most twice a day', async () => {
  const j = jar()
  await rbLogin(j, 'ian', true)
  ops = []
  assert.equal((await rbSession(j)).remembered, true)
  assert.deepEqual(ops, ['the-stack-data:read'])
  await mutateDisk((_, s) => { for (const d of s.ian.devices) { d.at -= 5 * DAY; d.exp -= 5 * DAY } })
  const tok = devToken(j)
  const r = await call(rb, j, { action: 'session' })
  assert.equal(r.data.authenticated, true); assert(sc(r).includes('Max-Age=2592000'))
  assert.equal(devToken(j), tok)
  const D = req(path.join(tmp, 'api_src/bank-sessions.js'))
  const row = D.find((await diskSecrets()).ian, tok)
  assert(row.exp - Date.now() > 29.9 * DAY)
  await mutateDisk((_, s) => { for (const d of s.ian.devices) { d.at -= 2 * DAY; d.exp -= 2 * DAY } })
  const b = await call(rb, j, { action: 'blackjack_resume' })
  assert.equal(b.status, 200); assert(sc(b).includes('Max-Age=2592000'))
  assert(D.find((await diskSecrets()).ian, tok).exp - Date.now() > 29.9 * DAY)
  await mutateDisk((_, s) => { for (const d of s.ian.devices) d.exp = Date.now() - 1 })
  assert.equal((await rbSession(clone(j))).authenticated, false)
  assert.equal((await call(instance('connect4'), clone(j), { action: 'resume' })).status, 401)
})

t('remember: unchecked gives a short browser session', async () => {
  const j = jar()
  const r = await rbLogin(j, 'ian', false)
  assert.equal(r.status, 200)
  const c = sc(r)
  assert(c.includes('HttpOnly') && !c.includes('Max-Age'))
  const d = (await diskSecrets()).ian.devices.at(-1)
  assert.equal(d.k, 'short'); assert(d.exp - Date.now() <= 12 * 36e5)
  assert.equal((await rbSession(j)).remembered, false)
  const legacy = jar(); const l = await call(rb, legacy, { action: 'unlock', playerId: 'ian', pin: '1234', compact: true })
  assert.equal(l.status, 200); assert(sc(l).includes('Max-Age=2592000')); assert(!/^[rs]_/.test(devToken(legacy)))
})

t('remember: sign out ends only this browser, everywhere ends all', async () => {
  const a = jar(), b = jar(), c = jar()
  await rbLogin(a, 'norm', true); await rbLogin(b, 'norm', true); await rbLogin(c, 'norm', true)
  const old = clone(a)
  assert.equal((await call(rb, a, { action: 'sign_out' })).status, 200)
  assert.equal(a.c.stack_bank_session, undefined)
  assert.equal((await rbSession(clone(old))).authenticated, false)
  assert.equal((await call(rb, clone(old), { action: 'blackjack_resume' })).status, 401)
  assert.equal((await call(instance('connect4'), clone(old), { action: 'resume' })).status, 401)
  assert.equal((await rbSession(b)).authenticated, true)
  const bc = clone(b)
  assert.equal((await call(rb, c, { action: 'sign_out_everywhere' })).status, 200)
  assert.equal((await rbSession(bc)).authenticated, false)
  assert.equal((await diskSecrets()).norm.devices, undefined)
  assert.equal((await call(rb, jar(), { action: 'sign_out_everywhere' })).status, 401)
  assert.equal((await call(rb, jar(), { action: 'sign_out' })).status, 200)
})

t('remember: admin reset, lock and unlock revoke devices', async () => {
  const a = jar(); await rbLogin(a, 'mattio', true)
  assert.equal((await admin(rb, { action: 'admin_unlock_pin', playerId: 'mattio' })).status, 200)
  assert.equal((await rbSession(clone(a))).authenticated, false)
  await rbLogin(a, 'mattio', true)
  assert.equal((await admin(rb, { action: 'admin_lock_bank', playerId: 'mattio' })).status, 200)
  assert.equal((await rbSession(clone(a))).authenticated, false)
  await admin(rb, { action: 'admin_unlock_pin', playerId: 'mattio' })
  await rbLogin(a, 'mattio', true)
  const reset = await admin(rb, { action: 'admin_reset_pin', playerId: 'mattio' })
  assert.equal(reset.status, 200)
  assert.equal((await rbSession(clone(a))).authenticated, false)
  const n = jar()
  rb._t.pinGate.clear()
  const claimed = await call(rb, n, { action: 'claim', playerId: 'mattio', pin: '1234', claimCode: reset.data.claimCode, remember: true })
  assert.equal(claimed.status, 200); assert(devToken(n).startsWith('r_'))
  assert.equal((await rbSession(clone(a))).authenticated, false)
  assert.equal((await rbSession(n)).authenticated, true)
})

t('remember: needs a correct PIN and an existing bank', async () => {
  const x = jar()
  assert.equal((await rbLogin(x, 'norm', true, '9999')).status, 401)
  assert.equal(x.c.stack_bank_session, undefined)
  await admin(rb, { action: 'admin_unlock_pin', playerId: 'norm' })
  const j = jar(); await rbLogin(j, 'norm', true)
  const saved = disk().state.accounts.norm
  await mutateDisk((st) => { delete st.accounts.norm })
  assert.equal((await rbSession(clone(j))).authenticated, false)
  assert.equal((await call(instance('connect4'), clone(j), { action: 'resume' })).status, 401)
  await mutateDisk((st) => { st.accounts.norm = saved })
})

t('remember: every PIN sign-in sends the choice', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
  let n = 0
  for (const f of walk(path.join(root, 'src')).filter((f) => /\.tsx?$/.test(f))) {
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) if (/action: '(unlock|claim)'/.test(line)) { n++; assert(/remember/.test(line), f) }
  }
  assert(n >= 9)
})

t('remember: live controls and leaderboards accept a remembered Kermie', async () => {
  await admin(rb, { action: 'admin_unlock_pin', playerId: 'kermie' })
  const k = jar()
  assert.equal((await rbLogin(k, 'kermie', true)).status, 200)
  const ls = await call(instance('live-session'), clone(k))
  assert.equal(ls.data.canEdit, true)
  const old = clone(k)
  await call(rb, k, { action: 'sign_out' })
  assert.equal((await call(instance('live-session'), old)).data.canEdit, false)
  for (const f of ['flappy-leaderboard', 'fishing-leaderboard']) assert(fs.readFileSync(path.join(root, 'api_src', f + '.js'), 'utf8').includes('bankSessions.valid('))
})

// ---- Security round 3 ----
const r3act = (h, j, playerId, a, tb, extra = {}) => call(h, j, { action: 'blackjack_' + a, playerId, ...(tb ? { tableId: tb.id, tableSeq: tb.seq } : {}), ...extra })
async function r3login(h, playerId, ip) {
  const j = jar(ip)
  h._t.pinGate.clear()
  const r = await call(h, j, { action: 'unlock', playerId, pin: '1234', remember: true, compact: true })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return j
}
async function r3clear(h, j, playerId) {
  const tb = disk().state.blackjack.tables[playerId]
  if (!tb) return
  const r = await r3act(h, j, playerId, 'resume')
  if (r.data.table) assert.equal((await r3act(h, j, playerId, 'cashout', r.data.table, { leave: true })).status, 200)
}
const r3table = (p) => disk().state.blackjack.tables[p]

t('R3-1 known browsers skip chained pauses and pauses are logged for Kermie', async () => {
  const h = instance('stackmarket-bank')
  await mutateDisk((_, ss) => { delete ss.__ipFailures })
  const me = await r3login(h, 'ian', '192.0.2.10')
  assert(me.c.stack_bank_known)
  const live = await r3login(h, 'ian', '192.0.2.99')
  await call(h, me, { action: 'sign_out' })
  assert.equal(me.c.stack_bank_session, undefined)
  assert(me.c.stack_bank_known, 'known-browser cookie survives sign out')
  const spray = async (n, base) => {
    for (let i = 0; i < n; i++) {
      h._t.pinGate.clear()
      await call(h, jar(base + i), { action: 'unlock', playerId: 'ian', pin: '0000', compact: true })
    }
  }
  const before = ((disk().state.pinPauseLog || {}).ian || {}).count || 0
  await spray(20, '192.0.2.')
  await mutateDisk((_, ss) => { ss.ian.lockedUntil = new Date(Date.now() - 1).toISOString() })
  await spray(10, '198.51.100.')
  const log = disk().state.pinPauseLog.ian
  assert.equal(log.count, before + 2)
  assert(log.lastAt && log.recent.length >= 2)
  const pub = await call(instance('stackmarket-bank'), jar())
  assert.equal(pub.data.pinPauseLog, undefined)
  assert.equal((await call(h, jar(), { action: 'admin_security_status' })).status, 401)
  assert.equal((await admin(h, { action: 'admin_security_status' })).data.pinPauseLog.ian.count, log.count)
  // A stranger on a new network is still paused; the known browser on a new network is not.
  h._t.pinGate.clear()
  assert.equal((await call(h, jar('203.0.113.240'), { action: 'unlock', playerId: 'ian', pin: '1234', compact: true })).status, 429)
  const forged = jar('203.0.113.241'); forged.c.stack_bank_known = me.c.stack_bank_known.slice(0, -2) + 'xx'
  assert.equal((await call(h, forged, { action: 'unlock', playerId: 'ian', pin: '1234', compact: true })).status, 429)
  // Live session without the known cookie also bypasses.
  live.ip = '203.0.113.242'; delete live.c.stack_bank_known
  const paused = (await diskSecrets()).ian
  assert.equal((await call(h, live, { action: 'unlock', playerId: 'ian', pin: '1234', remember: true, compact: true })).status, 200)
  await mutateDisk((_, ss) => { Object.assign(ss.ian, { lockV2: true, failedAttempts: paused.failedAttempts, lastFailAt: Date.now(), lockedUntil: paused.lockedUntil }) })
  me.ip = '203.0.113.243'
  // A wrong PIN from the known browser is still rejected.
  assert.equal((await call(h, clone(me), { action: 'unlock', playerId: 'ian', pin: '0000', compact: true })).status, 401)
  const copy = clone(me)
  assert.equal((await call(h, me, { action: 'unlock', playerId: 'ian', pin: '1234', remember: true, compact: true })).status, 200)
  await call(h, me, { action: 'sign_out_everywhere' })
  await mutateDisk((_, ss) => { Object.assign(ss.ian, { lockV2: true, failedAttempts: 20, lastFailAt: Date.now(), lockedUntil: new Date(Date.now() + 60000).toISOString() }); ss.ian.knownIps = [] })
  copy.ip = '203.0.113.244'
  assert.equal((await call(h, copy, { action: 'unlock', playerId: 'ian', pin: '1234', compact: true })).status, 429, 'sign out everywhere resets known browsers')
  assert.equal((await admin(h, { action: 'admin_unlock_pin', playerId: 'ian', clearIpLocks: true })).status, 200)
})

t('R3-2 a revoked session cannot move on a stale bank read', async () => {
  const h = instance('stackmarket-bank')
  for (const how of ['sign_out_everywhere', 'admin_lock_bank', 'sign_out', 'admin_reset_pin']) {
    const p = 'ryan'
    const j = await r3login(h, p)
    await r3clear(h, j, p)
    const buy = await r3act(h, j, p, 'buyin', null, { amount: 100 })
    assert.equal(buy.status, 200)
    const warmI = instance('stackmarket-bank')
    assert.equal((await r3act(warmI, clone(j), p, 'open')).status, 200)
    const stale = drives['the-stack-data'].files[BFILE]
    const attacker = clone(j)
    let reset = null
    if (how === 'admin_lock_bank') assert.equal((await admin(h, { action: how, playerId: p })).status, 200)
    else if (how === 'admin_reset_pin') reset = await admin(h, { action: how, playerId: p })
    else assert.equal((await call(h, j, { action: how })).status, 200)
    const seq0 = sideDisk().tables[p].seq
    // Another instance whose bank read lags behind the revocation.
    const lag = how === 'sign_out' ? warmI : instance('stackmarket-bank')
    const orig = globalThis.fetch
    let lagging = true
    globalThis.fetch = async (u, o) => {
      const s = String(u)
      if (s.includes('the-stack-data/fs/flush')) lagging = false
      if (lagging && s.includes('the-stack-data/fs/read')) return new Response(stale, { status: 200, headers: { 'drive-revision': 'r0' } })
      return orig(u, o)
    }
    let r
    try { r = await r3act(lag, attacker, p, 'deal', buy.data.table, { bet: 10 }) } finally { globalThis.fetch = orig }
    assert.equal(r.status, 401, how)
    assert.equal(sideDisk().tables[p].seq, seq0, how)
    if (reset) {
      h._t.pinGate.clear()
      assert.equal((await call(h, jar(), { action: 'claim', playerId: p, pin: '1234', claimCode: reset.data.claimCode, remember: true })).status, 200)
    } else await admin(h, { action: 'admin_unlock_pin', playerId: p })
    const back = await r3login(h, p)
    const cur = await r3act(h, back, p, 'resume')
    assert.equal(cur.status, 200)
    assert.equal((await r3act(h, back, p, 'deal', cur.data.table, { bet: 10 })).status, 200)
    await r3clear(h, back, p)
  }
})

t('R3-3 an interrupted cash-out is finished once by the next GET', async () => {
  const h = instance('stackmarket-bank')
  const p = 'norm'
  const j = await r3login(h, p)
  await r3clear(h, j, p)
  const start = disk().state.accounts[p].cash
  const buy = await r3act(h, j, p, 'buyin', null, { amount: 200 })
  assert.equal(buy.status, 200)
  const orig = globalThis.fetch
  let writes = 0
  globalThis.fetch = async (u, o) => {
    if (String(u).includes('the-stack-data/fs/batch') && ++writes >= 2) return new Response('down', { status: 400 })
    return orig(u, o)
  }
  let out
  try { out = await r3act(h, j, p, 'cashout', buy.data.table) } finally { globalThis.fetch = orig }
  assert(out.status >= 500)
  assert(r3table(p).frozen, 'bank record is flagged frozen')
  assert.equal(disk().state.accounts[p].cash, start - 200)
  await Promise.all([call(instance('stackmarket-bank'), jar()), call(instance('stackmarket-bank'), jar())])
  assert.equal(r3table(p), undefined)
  assert.equal(disk().state.accounts[p].cash, start)
  await call(instance('stackmarket-bank'), jar())
  await r3act(h, j, p, 'cashout', buy.data.table)
  assert.equal(disk().state.accounts[p].cash, start, 'paid exactly once')
})

t('R3-4 a missing table row is refused and recoverable once by Kermie', async () => {
  const h = instance('stackmarket-bank')
  const p = 'ian'
  const j = await r3login(h, p)
  await r3clear(h, j, p)
  const start = disk().state.accounts[p].cash
  const buy = await r3act(h, j, p, 'buyin', null, { amount: 300 })
  assert.equal(buy.status, 200)
  assert.equal(r3table(p).written, true)
  assert.equal(sideDisk().tables[p].id, buy.data.table.id)
  assert.equal((await admin(h, { action: 'admin_recover_blackjack', playerId: p })).status, 409)
  const v = disk().bankVersion
  const d = await r3act(h, j, p, 'deal', buy.data.table, { bet: 10 })
  assert.equal(d.status, 200)
  assert.equal(disk().bankVersion, v, 'moves still skip the bank')
  const sd = sideDisk(); sd.version++; delete sd.tables[p]
  drives['the-stack-blackjack'].files['/tables.json'] = JSON.stringify(sd); drives['the-stack-blackjack'].rev++
  const fresh = instance('stackmarket-bank')
  const bare = await r3login(fresh, p)
  for (const [a, jj, tb, ex] of [['deal', j, d.data.table, { bet: 10 }], ['resume', bare], ['open', bare], ['cashout', j, d.data.table, { leave: true }], ['topup', j, d.data.table, { amount: 10 }]]) {
    const r = await r3act(fresh, jj, p, a, tb, ex)
    assert.equal(r.status, 409, a); assert.equal(r.data.tableMissing, true, a)
    assert(/Kermie/.test(r.data.error))
  }
  assert.equal(disk().state.accounts[p].cash, start - 300)
  // Other bank actions and GET keep working while the table waits.
  assert.equal((await call(fresh, bare, { action: 'crash_status', playerId: p })).status < 500, true)
  await mutateDisk((st) => { st.blackjack.tables[p].expiresAt = Date.now() - 1 })
  assert.equal((await call(instance('stackmarket-bank'), jar())).status, 200)
  assert(r3table(p))
  assert.equal((await admin(h, { action: 'admin_security_status' })).data.missingTables[0].playerId, p)
  assert.equal((await call(h, bare, { action: 'admin_recover_blackjack', playerId: p })).status, 401)
  const rec = await admin(fresh, { action: 'admin_recover_blackjack', playerId: p })
  assert.equal(rec.status, 200); assert.equal(rec.data.recovered, 300)
  assert.equal(disk().state.accounts[p].cash, start)
  assert.equal((await admin(fresh, { action: 'admin_recover_blackjack', playerId: p })).status, 409)
  assert.equal(disk().state.accounts[p].cash, start)
})

// ---- Connect 4 reward wheel ----
t('wheel: OG layout weights total 100% and match the drawing', async () => {
  const W = req(path.join(tmp, 'api_src/connect4-wheel.js'))
  const expected = { 1000: 2500, 2000: 1800, 3000: 1400, 4000: 1100, 5000: 900, 6000: 700, 7000: 600, 8000: 400, 9000: 300, 10000: 299, 1000000: 1 }
  assert.equal(W.WEDGES.length, 11)
  assert.equal(W.PEGS, 10000)
  assert.deepEqual(Object.fromEntries(W.WEDGES.map((w) => [w.value, w.weight])), expected)
  const seen = {}
  for (let p = 0; p < W.PEGS; p++) { const o = W.outcome(p); seen[o.payout] = (seen[o.payout] || 0) + 1; assert.equal(W.WEDGES[o.wedge].value, o.payout) }
  assert.deepEqual(seen, expected)
  assert.equal(W.outcome(W.firstPeg(1000000)).kind, 'jackpot')
  assert(!W.validPeg(-1) && !W.validPeg(10000) && !W.validPeg(1.5))
  const fe = fs.readFileSync(path.join(root, 'src/components/Connect4Wheel.tsx'), 'utf8')
  const drawn = [...fe.slice(fe.indexOf('const WEDGES'), fe.indexOf('const JACKPOT')).matchAll(/\{ v: (\d+), w: (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])])
  assert.deepEqual(drawn, W.WEDGES.map((w) => [w.value, w.weight]))
  assert(!/bankrupt|lose a turn/i.test(fe))
})

t('wheel: simulated draws follow the OG odds', async () => {
  const W = req(path.join(tmp, 'api_src/connect4-wheel.js'))
  const nodeCrypto = req('node:crypto')
  const orig = nodeCrypto.randomInt
  let calls = 0
  const N = 1000000
  const hits = {}
  nodeCrypto.randomInt = (...args) => { if (args.length === 2 && args[0] === 0 && args[1] === 10000) calls++; return orig(...args) }
  try { for (let i = 0; i < N; i++) { const v = W.outcome(W.roll()).payout; hits[v] = (hits[v] || 0) + 1 } } finally { nodeCrypto.randomInt = orig }
  assert.equal(calls, N)
  for (const w of W.WEDGES) {
    const p = w.weight / W.PEGS
    const mean = N * p, sd = Math.sqrt(N * p * (1 - p))
    assert(Math.abs((hits[w.value] || 0) - mean) < 6 * sd + 5, w.value + ' drawn ' + (hits[w.value] || 0) + ', expected ~' + mean)
  }
})

t('wheel: a verified win earns one spin, pays once, and replays are rejected', async () => {
  const p = 'mattio'
  const h = instance('connect4'), b = instance('stackmarket-bank')
  const m = jar(); rb._t.pinGate.clear(); await rbLogin(m, p, false)
  const spin = (j, spinId, extra = {}) => call(b, j, { action: 'connect4_spin', spinId, ...extra })
  const cash = () => disk().state.accounts[p].cash

  assert.equal((await spin(jar(), 'x')).status, 401)
  assert.equal((await spin(m, 'made-up')).status, 403)
  const s = await call(h, m, { action: 'start' })
  assert.equal(s.status, 200); assert.equal(s.data.wheel.next, null)
  assert.equal((await spin(m, s.data.game.id)).status, 403)
  // A forged result can't mint a spin.
  assert.equal((await call(h, m, { action: 'submit', token: s.data.game.token, result: 'win' })).status, 400)
  assert.equal((await call(h, m, { action: 'resume' })).data.wheel.left, 0)

  const setUp = (id) => {
    const d = cdisk(); d.games[p] = { id, color: 0, moves: '121212', at: Date.now(), seq: 3, posted: false }
    // This check exercises the payout path over many wins; the daily cap has its own tests.
    if (d.wheel && d.wheel[p]) delete d.wheel[p].daily
    d.version++; drives['the-stack-flappy'].files[CFILE] = JSON.stringify(d); drives['the-stack-flappy'].rev++
  }
  const winGame = async (id) => {
    setUp(id)
    const c = instance('connect4')
    const r = await call(c, m, { action: 'resume' })
    const w = await call(c, m, { action: 'move', token: r.data.game.token, column: 0 })
    assert.equal(w.status, 200); assert.equal(w.data.result, 'win')
    const again = await call(c, m, { action: 'submit', token: w.data.game.token })
    assert.equal(again.data.alreadyPosted, true)
    return w.data.wheel
  }

  const w1 = await winGame('wheelwin1')
  assert.equal(w1.left, 1); assert.equal(w1.next, 'wheelwin1')
  // Leaving doesn't lose it.
  assert.equal((await call(instance('connect4'), m, { action: 'resume' })).data.wheel.next, 'wheelwin1')
  // Another player can't use it.
  const o = jar(); await rbLogin(o, 'ian', false)
  assert.notEqual((await spin(o, 'wheelwin1')).status, 200)
  assert.equal((await spin(m, 'wheelwin1', { pin: '1234' })).status, 400)

  const before = cash()
  const r1 = await spin(m, 'wheelwin1', { payout: 999999, peg: 0 })
  assert.equal(r1.status, 200)
  const pay = r1.data.spin.payout
  assert([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 1000000].includes(pay))
  assert.equal(cash(), before + pay); assert.equal(r1.data.balance, before + pay)
  assert.equal(r1.data.wheel.left, 0)
  const rp = await spin(m, 'wheelwin1')
  assert.equal(rp.status, 409); assert.equal(rp.data.replay, true); assert.equal(rp.data.last.peg, r1.data.spin.peg)
  assert.equal(cash(), before + pay)

  // Concurrent spins of one win pay once.
  await winGame('wheelwin2')
  const c2 = cash()
  const both = await Promise.all([spin(m, 'wheelwin2'), call(instance('stackmarket-bank'), m, { action: 'connect4_spin', spinId: 'wheelwin2' })])
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409])
  const won = both.find((x) => x.status === 200).data.spin
  assert.equal(cash(), c2 + won.payout)
  assert.equal(disk().state.connect4Wheel[p].spins, 2)

  // The server's randomInt draw alone decides the payout.
  const W = req(path.join(tmp, 'api_src/connect4-wheel.js'))
  const nodeCrypto = req('node:crypto')
  const spinPeg = async (id, peg, handler = instance('stackmarket-bank')) => {
    const orig = nodeCrypto.randomInt
    nodeCrypto.randomInt = (...args) => (args[0] === 0 && args[1] === W.PEGS ? peg : orig(...args))
    try { return await call(handler, m, { action: 'connect4_spin', spinId: id }) } finally { nodeCrypto.randomInt = orig }
  }
  for (const [i, value] of [10000, 1000000].entries()) {
    await winGame('fixed' + i)
    const c3 = cash()
    const z = await spinPeg('fixed' + i, W.firstPeg(value))
    assert.equal(z.status, 200); assert.equal(z.data.spin.payout, value)
    assert.equal(z.data.spin.kind, value === 1000000 ? 'jackpot' : 'cash')
    assert.equal(cash(), c3 + value)
  }
  // A paid spin interrupted before the ledger update finishes with the same peg and pays once.
  await winGame('resume1')
  const c4b = cash()
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, opts) => {
    const u = String(url)
    if (u.includes('the-stack-flappy/fs/batch')) throw new Error('offline')
    return realFetch(url, opts)
  }
  let cut
  const h5 = instance('stackmarket-bank')
  try { cut = await spinPeg('resume1', 6, h5) } finally { globalThis.fetch = realFetch }
  assert.notEqual(cut.status, 200)
  assert.equal(cash(), c4b + 1000)
  const done = await spinPeg('resume1', W.firstPeg(5000))
  assert.equal(done.status, 200); assert.equal(done.data.spin.peg, 6); assert.equal(cash(), c4b + 1000)
  const row = cdisk().entries.find((e) => e.player === 'Mattio')
  assert.equal(row.wheel, cdisk().wheel[p].total)
  // Leaderboard total survives later games, and losses grant nothing.
  const c = instance('connect4')
  const g2 = await call(c, m, { action: 'start' })
  const l = await call(c, m, { action: 'resign', token: g2.data.game.token })
  assert.equal(l.data.wheel.left, 0)
  assert.equal(cdisk().entries.find((e) => e.player === 'Mattio').wheel, row.wheel)
})

t('wheel: a lost or stale wheel ledger is re-seeded above the bank seq', async () => {
  const p = 'mattio'
  const m = jar(); await rbLogin(m, p, false)
  const cash = () => disk().state.accounts[p].cash
  const put = (d) => { d.version++; drives['the-stack-flappy'].files[CFILE] = JSON.stringify(d); drives['the-stack-flappy'].rev++ }
  const bankSeq = () => disk().state.connect4Wheel[p].seq
  const win = async (id) => {
    const d = cdisk(); d.games[p] = { id, color: 0, moves: '121212', at: Date.now(), seq: 3, posted: false }; put(d)
    const c = instance('connect4')
    const r = await call(c, m, { action: 'resume' })
    const w = await call(c, m, { action: 'move', token: r.data.game.token, column: 0 })
    assert.equal(w.data.result, 'win')
  }
  let d = cdisk(); delete d.wheel; put(d)
  const s0 = bankSeq(); assert(s0 > 1)
  await win('reseed1')
  assert.equal(cdisk().wheel[p].pending[0].seq, s0 + 1)
  let c0 = cash()
  let r = await call(instance('stackmarket-bank'), m, { action: 'connect4_spin', spinId: 'reseed1' })
  assert.equal(r.status, 200); assert.equal(cash(), c0 + r.data.spin.payout); assert.equal(bankSeq(), s0 + 1)
  // Already-colliding pending spins are moved up together and each pays once.
  d = cdisk(); d.wheel[p] = { seq: 2, pending: [{ id: 'stuckA', seq: 1, at: Date.now() }, { id: 'stuckB', seq: 2, at: Date.now() }], total: 0, spins: 0 }; put(d)
  c0 = cash()
  r = await call(instance('stackmarket-bank'), m, { action: 'connect4_spin', spinId: 'stuckA' })
  assert.equal(r.status, 200); assert.equal(cash(), c0 + r.data.spin.payout)
  const r2 = await call(instance('stackmarket-bank'), m, { action: 'connect4_spin', spinId: 'stuckB' })
  assert.equal(r2.status, 200); assert.equal(cash(), c0 + r.data.spin.payout + r2.data.spin.payout)
  assert.equal(bankSeq(), s0 + 3)
  assert.equal((await call(instance('stackmarket-bank'), m, { action: 'connect4_spin', spinId: 'stuckB' })).status, 409)
  // A bank read that lags behind the ledger still recovers through the mismatch retry.
  const lag = drives['the-stack-data'].files[BFILE]
  await mutateDisk((st) => { st.connect4Wheel[p] = { ...st.connect4Wheel[p], seq: st.connect4Wheel[p].seq + 5, last: { id: 'other', peg: 0, payout: 0 } } })
  d = cdisk(); d.wheel[p] = { seq: bankSeq() - 3, pending: [{ id: 'lagA', seq: bankSeq() - 3, at: Date.now() }], total: 0, spins: 0 }; put(d)
  const realFetch = globalThis.fetch
  let reads = 0
  globalThis.fetch = async (url, opts) => {
    const res = await realFetch(url, opts)
    if (String(url).includes('the-stack-data/fs/read') && reads++ === 0) return new Response(lag, { status: 200, headers: res.headers })
    return res
  }
  const s1 = bankSeq()
  try { r = await call(instance('stackmarket-bank'), m, { action: 'connect4_spin', spinId: 'lagA' }) } finally { globalThis.fetch = realFetch }
  assert.equal(r.status, 200); assert.equal(bankSeq(), s1 + 1)
})

t('wheel: preview deployments cannot credit the live bank or grant test spins', async () => {
  const prev = process.env.VERCEL_ENV
  const p = 'norm'
  const n = jar(); await rbLogin(n, p, false)
  const start = disk().state.accounts[p].cash
  try {
    process.env.VERCEL_ENV = 'preview'
    const b = instance('stackmarket-bank')
    assert.equal((await call(b, n, { action: 'connect4_spin', spinId: 'x' })).status, 404)
    assert.equal((await call(b, n, { action: 'connect4_spin', test: true })).status, 404)
    const c = instance('connect4')
    const r = await call(c, n, { action: 'resume' })
    assert(!r.data.wheel || !r.data.wheel.previewTest)
  } finally { process.env.VERCEL_ENV = prev }
  const b = instance('stackmarket-bank')
  assert.equal((await call(b, n, { action: 'connect4_spin', test: true })).status, 400)
  const src = fs.readFileSync(path.join(root, 'api_src/connect4.js'), 'utf8')
  assert(!/previewTest|body\.test/.test(src))
  assert(!/preview|force/i.test(fs.readFileSync(path.join(root, 'api_src/connect4-wheel.js'), 'utf8')))
  const assets = path.join(root, 'dist/assets')
  if (fs.existsSync(assets)) for (const f of fs.readdirSync(assets)) if (f.endsWith('.js')) assert(!/Preview test: grant a spin|c4-wheel-test|previewTest/.test(fs.readFileSync(path.join(assets, f), 'utf8')), 'production bundle has the preview test control')
  assert.equal(disk().state.accounts[p].cash, start)
})

t('wheel: admin-granted win leaves one spin that pays once', async () => {
  const p = 'chin'
  await mutateDisk((s, sec) => {
    sec[p] = { pinSalt: 's', pinHash: T.hashPin('1234', 's'), nonce: null, failedAttempts: 0, lockedUntil: null }
    s.accounts[p].cash = 20000
    s.accounts[p].claimed = true
  })
  const c = instance('connect4')
  const body = { action: 'admin_grant_spin', player: 'Chin', grantId: 'chin-test-1', reason: 'Granted by Kermie' }
  assert.equal((await call(c, jar(), body)).status, 401)
  assert.equal((await call(c, jar(), body, { 'x-stackmarket-secret': 'nope' })).status, 401)
  assert.equal((await admin(c, { ...body, player: 'nobody' })).status, 400)
  assert.equal((await admin(c, { ...body, grantId: undefined })).status, 400)
  const s0 = await admin(c, { action: 'admin_spin_status', player: p })
  assert.equal(s0.status, 200); assert.equal(s0.data.wheel.pendingCount, 0)
  const g = await admin(c, body)
  assert.equal(g.status, 200); assert.equal(g.data.granted, true)
  assert.equal(g.data.entry.wins, 1); assert.equal(g.data.wheel.pendingCount, 1); assert.equal(g.data.consistent, true)
  assert.equal(g.data.adminGrants[0].by, 'admin')
  const dup = await admin(instance('connect4'), body)
  assert.equal(dup.data.alreadyGranted, true); assert.equal(dup.data.entry.wins, 1); assert.equal(dup.data.wheel.pendingCount, 1)

  const j = jar(); rb._t.pinGate.clear(); await rbLogin(j, p, false)
  const r = await call(instance('connect4'), j, { action: 'resume' })
  assert.equal(r.status, 200); assert.equal(r.data.wheel.left, 1); assert.equal(r.data.wheel.next, 'admin-chin-test-1')
  assert.equal((await call(instance('connect4'), j, body)).status, 400)
  const before = disk().state.accounts[p].cash
  const b = instance('stackmarket-bank')
  const sp = await call(b, j, { action: 'connect4_spin', spinId: r.data.wheel.next })
  assert.equal(sp.status, 200); assert.equal(disk().state.accounts[p].cash, before + sp.data.spin.payout)
  assert.equal((await call(b, j, { action: 'connect4_spin', spinId: r.data.wheel.next })).status, 409)
  const s1 = await admin(instance('connect4'), { action: 'admin_spin_status', player: p })
  assert.equal(s1.data.wheel.pendingCount, 0); assert.equal(s1.data.consistent, true); assert.equal(s1.data.bank.seq, 1)
  assert.equal(s1.data.adminGrants.length, 1)
  assert.equal((await admin(instance('connect4'), body)).data.alreadyGranted, true)

  // A lost wheel ledger is seeded above the bank's seq.
  const d = cdisk(); delete d.wheel[p]; d.version++
  drives['the-stack-flappy'].files[CFILE] = JSON.stringify(d); drives['the-stack-flappy'].rev++
  const g2 = await admin(instance('connect4'), { ...body, grantId: 'chin-test-2' })
  assert.equal(g2.data.wheel.seq, 2); assert.equal(g2.data.consistent, true)
  // Two racing grants with one id record once.
  const race = { ...body, grantId: 'chin-test-3' }
  const both = await Promise.all([admin(instance('connect4'), race), admin(instance('connect4'), race)])
  assert(both.every((x) => x.status === 200))
  const cd = cdisk()
  assert.equal(cd.wheel[p].pending.length, 2); assert.equal(cd.wheel[p].seq, 3)
  assert.equal(cd.entries.find((e) => e.player === 'Chin').wins, 3)
})

connect4Tests({ t, root, tmp, req, instance, call, jar, admin, drives, CFILE, cdisk, mutateDisk, T, rbLogin, disk })

let failed = 0
console.log('(security) bank and Connect 4 hardening')
for (const [name, fn] of tests) {
  try { await fn(); console.log('  ok    ' + name) } catch (e) { failed++; console.log('  FAIL  ' + name + '\n' + (e.stack || e)) }
}
console.error = quiet
if (failed) process.exit(1)
console.log('All security checks passed.\n')
