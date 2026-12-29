// Stack 4: easier randomized Bot and the 3-a-day spin cap. Registered by security-tests.mjs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

export function connect4Tests({ t, root, tmp, req, instance, call, jar, admin, drives, CFILE, cdisk, mutateDisk, T, rbLogin, disk }) {
  const put = (d) => { d.version = (d.version || 0) + 1; drives['the-stack-flappy'].files[CFILE] = JSON.stringify(d); drives['the-stack-flappy'].rev++ }
  const names = { kirsten: 'Kirsten', doof: 'Doof', izzi: 'Izzi', 'coach-sully': 'Coach Sully' }
  const signIn = async (p) => {
    await mutateDisk((s, sec) => {
      sec[p] = { pinSalt: 's', pinHash: T.hashPin('1234', 's'), nonce: null, failedAttempts: 0, lockedUntil: null }
      s.accounts[p].cash = 20000
      s.accounts[p].claimed = true
    })
    const j = jar(); assert.equal((await rbLogin(j, p, false)).status, 200)
    return j
  }
  const prime = (p, id) => { const d = cdisk(); d.games[p] = { id, color: 0, moves: '121212', at: Date.now(), seq: 3, posted: false }; put(d) }
  const win = async (p, j, id) => {
    prime(p, id)
    const c = instance('connect4')
    const r = await call(c, j, { action: 'resume' })
    const w = await call(c, j, { action: 'move', token: r.data.game.token, column: 0 })
    assert.equal(w.status, 200); assert.equal(w.data.result, 'win')
    return w.data
  }
  const wins = (p) => (cdisk().entries.find((e) => e.player === names[p]) || { wins: 0 }).wins
  const at = async (iso, fn) => {
    const real = Date.now
    const fixed = Date.parse(iso)
    Date.now = () => fixed
    try { return await fn() } finally { Date.now = real }
  }
  const rules = () => req(path.join(tmp, 'api_src/connect4-rules.js'))
  const engine = () => req(path.join(tmp, 'api_src/connect4-engine.js'))

  t('c4 board: ranked by Win %, then more wins, then fewer games', async () => {
    const R = rules()
    const row = (player, wins, losses, draws = 0) => ({ player, wins, losses, draws })
    const board = R.rankBoard([
      row('Kermie', 2, 1),          // 67%
      row('Ian', 0, 0, 0),          // no games
      row('Norm', 4, 1, 1),         // 67%, more wins
      row('Ryan', 3, 0),            // 100%
      row('Doof', 1, 3),            // 25%
      row('Izzi', 50, 51),          // 50% over 101
      row('Mattio', 50, 50),        // 50% over 100
      row('Chin', 0, 0, 2),         // 0%, draws are games
    ])
    assert.deepEqual(board.map((e) => e.player), ['Ryan', 'Norm', 'Kermie', 'Mattio', 'Izzi', 'Doof', 'Chin'])
    assert.deepEqual(board.map((e) => e.winPct), [100, 67, 67, 50, 50, 25, 0])
    assert.equal(R.winPct(row('x', 1, 1, 2)), 25)
    const saved = cdisk()
    put({ ...saved, entries: [row('Kermie', 1, 2), row('Ian', 0, 0), row('Norm', 1, 0)] })
    try {
      const r = await call(instance('connect4'), jar())
      assert.deepEqual(r.data.entries.map((e) => [e.player, e.winPct]), [['Norm', 100], ['Kermie', 33]])
    } finally { put({ ...saved, version: cdisk().version }) }
    const fe = fs.readFileSync(path.join(root, 'src/components/ChinConnect4.tsx'), 'utf8')
    assert(fe.includes('Win %</th>') && !fe.includes('<td>{e.draws}</td>'))
  })

  t('c4 cap: three wins earn spins, the fourth only counts on the board', async () => {
    const p = 'kirsten', j = await signIn(p)
    const r0 = await call(instance('connect4'), j, { action: 'resume' })
    assert.equal(r0.data.wheel.today, 0); assert.equal(r0.data.wheel.dailyLimit, 3)
    const base = wins(p)
    for (let i = 1; i <= 3; i++) {
      const w = await win(p, j, 'cap' + i)
      assert.equal(w.wheel.today, i); assert.equal(w.wheel.left, i); assert.equal(w.game.spinCapped, undefined)
    }
    const seq = cdisk().wheel[p].seq
    const w4 = await win(p, j, 'cap4')
    assert.equal(w4.wheel.today, 3); assert.equal(w4.wheel.left, 3); assert.equal(w4.game.spinCapped, true)
    assert.equal(cdisk().wheel[p].seq, seq)
    assert.equal(wins(p), base + 4)
    const again = await call(instance('connect4'), j, { action: 'submit', token: w4.game.token })
    assert.equal(again.data.alreadyPosted, true); assert.equal(again.data.game.spinCapped, true)
    // Spins already granted still redeem at the cap, and redeeming doesn't free a slot.
    const before = disk().state.accounts[p].cash
    const sp = await call(instance('stackmarket-bank'), j, { action: 'connect4_spin', spinId: 'cap1' })
    assert.equal(sp.status, 200); assert.equal(disk().state.accounts[p].cash, before + sp.data.spin.payout)
    assert.equal(sp.data.wheel.today, 3); assert.equal(sp.data.wheel.left, 2)
    const w5 = await win(p, j, 'cap5')
    assert.equal(w5.game.spinCapped, true); assert.equal(w5.wheel.left, 2)
    // Another player's allowance is separate.
    const o = await signIn('doof')
    assert.equal((await win('doof', o, 'doof1')).wheel.today, 1)
  })

  t('c4 cap: resets exactly at midnight America/New_York', async () => {
    const p = 'izzi', j = await signIn(p)
    const d = cdisk(); d.wheel = d.wheel || {}; d.wheel[p] = { seq: 0, pending: [], total: 0, spins: 0, daily: { day: '2026-12-29', n: 2 } }; put(d)
    // 11:59:59.999 PM EST
    await at('2026-12-30T04:59:59.999Z', async () => {
      const w = await win(p, j, 'late1')
      assert.equal(w.wheel.today, 3); assert.equal(w.wheel.resetsAt, Date.parse('2026-12-30T05:00:00.000Z'))
      const x = await win(p, j, 'late2')
      assert.equal(x.game.spinCapped, true)
    })
    await at('2026-12-30T05:00:00.000Z', async () => {
      const r = await call(instance('connect4'), j, { action: 'resume' })
      assert.equal(r.data.wheel.today, 0); assert.equal(r.data.wheel.left, 1)
      const w = await win(p, j, 'early1')
      assert.equal(w.wheel.today, 1); assert.equal(w.wheel.left, 2)
      assert.deepEqual(cdisk().wheel[p].daily, { day: '2026-12-30', n: 1 })
    })
    // Daylight saving: midnight EDT is 04:00 UTC, and the spring-forward day is 23 hours.
    await at('2027-03-14T05:00:00.000Z', async () => {
      const k = jar(); assert.equal((await rbLogin(k, p, false)).status, 200)
      const r = await call(instance('connect4'), k, { action: 'resume' })
      assert.equal(r.status, 200)
      assert.equal(r.data.wheel.resetsAt, Date.parse('2027-03-15T04:00:00.000Z'))
    })
  })

  t('c4 cap: concurrent wins cannot exceed three', async () => {
    const p = 'coach-sully', j = await signIn(p)
    await win(p, j, 'race1'); await win(p, j, 'race2')
    prime(p, 'race3')
    const r = await call(instance('connect4'), j, { action: 'resume' })
    const both = await Promise.all([0, 1, 2].map(() => call(instance('connect4'), j, { action: 'move', token: r.data.game.token, column: 0 })))
    assert.equal(both.filter((x) => x.status === 200).length, 1)
    assert.equal(cdisk().wheel[p].daily.n, 3); assert.equal(cdisk().wheel[p].pending.length, 3)

    // A writer holding a stale 2/3 view loses the conditional write and re-checks the cap.
    const d = cdisk(); d.wheel[p].daily.n = 2; d.wheel[p].pending.pop(); put(d)
    prime(p, 'race4')
    const c = instance('connect4')
    const r2 = await call(c, j, { action: 'resume' })
    const realFetch = globalThis.fetch
    let raced = false
    globalThis.fetch = async (url, opts) => {
      if (!raced && String(url).includes('the-stack-flappy/fs/batch')) {
        raced = true
        const x = cdisk(); x.wheel[p].daily.n = 3; x.wheel[p].seq++; x.wheel[p].pending.push({ id: 'racer', seq: x.wheel[p].seq, at: Date.now() }); put(x)
      }
      return realFetch(url, opts)
    }
    let w
    try { w = await call(c, j, { action: 'move', token: r2.data.game.token, column: 0 }) } finally { globalThis.fetch = realFetch }
    assert(raced)
    assert.equal(w.status, 200); assert.equal(w.data.result, 'win'); assert.equal(w.data.game.spinCapped, true)
    assert.equal(cdisk().wheel[p].daily.n, 3); assert.equal(cdisk().wheel[p].pending.length, 3)
    assert(!cdisk().wheel[p].pending.some((s) => s.id === 'race4'))
  })

  t('c4 cap: admin grants bypass the cap without using it', async () => {
    const p = 'kirsten'
    assert.equal(cdisk().wheel[p].daily.n, 3)
    const left = cdisk().wheel[p].pending.length
    const g = await admin(instance('connect4'), { action: 'admin_grant_spin', player: p, grantId: 'cap-bypass-1', reason: 'Granted by Kermie' })
    assert.equal(g.status, 200); assert.equal(g.data.granted, true)
    assert.equal(cdisk().wheel[p].pending.length, left + 1)
    assert.equal(cdisk().wheel[p].daily.n, 3)
    const g2 = await admin(instance('connect4'), { action: 'admin_grant_spin', player: 'doof', grantId: 'cap-bypass-2', reason: 'Granted by Kermie' })
    assert.equal(g2.data.granted, true)
    assert.equal(cdisk().wheel.doof.daily.n, 1)
  })

  t('c4 bot: always takes an immediate win', async () => {
    const E = engine(), R = rules()
    // Bot to move with a winning drop available: vertical, horizontal, diagonal, and with a threat of its own to block.
    const spots = ['112233', '121212', '223344', '172737']
    // Plus positions from random play where the side to move can finish.
    while (spots.length < 24) {
      let m = ''
      for (;;) {
        const turn = m.length % 2, s = R.replay(m, turn)
        if (s.result) break
        const cols = [0, 1, 2, 3, 4, 5, 6].filter((c) => s.board[c].length < 6)
        if (cols.length > 1 && cols.some((c) => R.replay(m + (c + 1), turn).result === 'win')) { spots.push(m); break }
        m += String(cols[Math.floor(Math.random() * cols.length)] + 1)
      }
    }
    for (const m of spots) {
      const turn = m.length % 2
      const s = R.replay(m, turn)
      assert(s && !s.result, m)
      const winning = [0, 1, 2, 3, 4, 5, 6].filter((c) => s.board[c].length < 6 && R.replay(m + (c + 1), turn).result === 'win')
      assert(winning.length, 'spot ' + m)
      for (let i = 0; i < 50; i++) assert(winning.includes(E.choose(m)), m)
    }
  })

  t('c4 bot: usually blocks, varies its play, and uses crypto randomness', async () => {
    const E = engine()
    // Player threatens column 0; the Bot has no win of its own.
    let blocks = 0
    for (let i = 0; i < 1000; i++) if (E.choose('12131') === 0) blocks++
    assert(blocks > 780 && blocks < 920, 'blocked ' + blocks)
    const nodeCrypto = req('node:crypto')
    const orig = nodeCrypto.randomInt
    let calls = 0
    nodeCrypto.randomInt = (...a) => { calls++; return orig(...a) }
    const seen = new Set()
    try { for (let i = 0; i < 200; i++) seen.add(E.choose('4435')) } finally { nodeCrypto.randomInt = orig }
    assert(calls >= 200); assert(seen.size > 1)
    assert(!/Math\.random/.test(fs.readFileSync(path.join(root, 'api_src/connect4-engine.js'), 'utf8')))
    assert.throws(() => E.choose('1111111'))
  })

  t('c4 bot: stored random moves replay and verify', async () => {
    const p = 'doof', j = await signIn(p)
    const R = rules()
    const d = cdisk(); delete d.games[p]; delete d.limits[p]; put(d)
    const c = instance('connect4')
    const s = await call(c, j, { action: 'start' })
    assert.equal(s.status, 200)
    let g = s.data.game
    assert.equal(g.moves.length, g.color === 1 ? 1 : 0)
    let last
    while (!g.result) {
      const st = R.replay(g.moves, g.color)
      assert.equal(st.turn, g.color)
      const cols = [3, 2, 4, 1, 5, 0, 6].filter((x) => st.board[x].length < 6)
      const col = cols.find((x) => R.replay(g.moves + (x + 1), g.color).result === 'win') ?? cols[Math.floor(Math.random() * cols.length)]
      const before = g.moves
      last = await call(c, j, { action: 'move', token: g.token, column: col })
      assert.equal(last.status, 200)
      g = last.data.game
      assert(g.moves.startsWith(before + (col + 1)))
      assert.equal(cdisk().games[p].moves, g.moves)
      const check = R.replay(g.moves, g.color)
      assert(check); assert.equal(check.result, g.result)
    }
    assert.equal(g.posted, true)
    const fresh = instance('connect4')
    assert.equal((await call(fresh, j, { action: 'submit', token: g.token, moves: g.moves, result: g.result })).data.alreadyPosted, true)
    assert.equal((await call(fresh, j, { action: 'submit', token: g.token, moves: '1212121' })).status, g.moves === '1212121' ? 200 : 400)
    const forged = g.result === 'win' ? 'loss' : 'win'
    assert.equal((await call(fresh, j, { action: 'submit', token: g.token, result: forged })).status, 400)
  })
}
