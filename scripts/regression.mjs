// TheStackIsBack.com pre-deploy regression checks (TS-34 audit safeguards).
// Run with: npm test
// Fails (exit 1) if any of these regress:
//  (a) StackCash leaderboard double-counting settled payouts
//  (b) settled bets (won/lost/void) labeled ON PACE
//  (c) hardcoded stale dates in index.html
//  (d) live API GET handlers missing no-store or setting Access-Control-Allow-Origin: *
//  (f) Home Announcements recap card lagging behind the newest recap
import { readFileSync, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createRequire } from 'node:module'

// Bundle TS modules (extensionless imports) to CJS in memory-ish temp files via the repo's esbuild.
const esbuild = createRequire('/workspace/stack_deploy/vc31/apibuild/package.json')('esbuild')
async function loadTs(rel) {
  const out = await esbuild.build({ entryPoints: [path.join(root, rel)], bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'silent' })
  const code = out.outputFiles[0].text
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(path.join(root, p), 'utf8')
let failures = 0
const pass = (msg) => console.log('  PASS  ' + msg)
const fail = (msg) => { failures++; console.log('  FAIL  ' + msg) }
const check = (ok, msg) => (ok ? pass(msg) : fail(msg))

console.log('(a) StackCash leaderboard uses real cash (no settled-payout double count)')
{
  const mb = await loadTs('src/lib/marketBoard.ts')
  const player = {
    id: 'kermie', name: 'Kermie', cash: 953, granted: 2000, monthsCredited: 0,
    bets: [
      { id: 'w1', title: 'Ian Drops a 650+ StackScore in Any Game Tonight?', side: 'Yes', amount: 250, odds: 1.7857142857142858, status: 'won', at: '', source: 'click' },
      { id: 'w2', title: 'Ian Locks Neon Every Single Game Tonight?', side: 'Yes', amount: 250, odds: 1.4367816091954022, status: 'won', at: '', source: 'click' },
      { id: 'l1', title: 'Ian Plays 3+ Group Games Tonight?', side: 'Yes', amount: 50, odds: 1.84, status: 'lost', at: '', source: 'click' },
      { id: 'o1', title: 'Next weekly #1 power ranking', side: 'Kermie', amount: 50, odds: 3.8, status: 'open', at: '', source: 'click' },
    ],
  }
  const shown = mb.liveCash(player)
  check(shown === 953, 'liveCash returns real cash 953 for a player with settled wins (got ' + shown + ')')
  const norm = { ...player, name: 'Norm', cash: 1630, bets: [{ ...player.bets[0], amount: 250, odds: 1.5789473684210527 }] }
  check(mb.liveCash(norm) === 1630, 'liveCash returns real cash 1630 for Norm (got ' + mb.liveCash(norm) + ')')
  check(mb.inAction(player) === 50, 'inAction counts only open stakes (got ' + mb.inAction(player) + ')')
  const src = read('src/lib/marketBoard.ts')
  const body = src.slice(src.indexOf('export function liveCash'))
  const fn = body.slice(0, body.indexOf('\n}') + 2)
  check(!/status\s*===\s*['"]won['"]/.test(fn) && !/odds/.test(fn), 'liveCash source does not add won amount x odds')
  for (const f of ['src/views/Leaderboard.tsx']) {
    const s = read(f)
    check(!/amount\s*\*\s*\w*\.?odds/.test(s), f + ' does not compute balance from amount x odds')
  }
  // Optional: compare against the live bank when reachable (read-only GET).
  if (process.env.SKIP_LIVE !== '1') {
    try {
      const res = await fetch('https://thestackisback.com/api/stackmarket-bank', { signal: AbortSignal.timeout(8000) })
      const bank = await res.json()
      const accts = Object.values(bank.accounts || {})
      const bad = accts.filter((a) => a.balance !== a.cash)
      check(bad.length === 0, 'live bank balance === cash for all ' + accts.length + ' accounts')
      console.log('        live cash: ' + accts.map((a) => a.name + ' ' + a.cash).join(', '))
    } catch (e) {
      console.log('  SKIP  live bank compare (offline): ' + (e && e.message))
    }
  }
}

console.log('(b) settled bets are never labeled ON PACE')
{
  const lb = await loadTs('src/lib/liveBets.ts')
  check(typeof lb.slipBadge === 'function', 'slipBadge helper exists')
  if (typeof lb.slipBadge === 'function') {
    const flash = 'Ian Locks Neon Every Single Game Tonight?'
    for (const st of ['won', 'lost', 'void']) {
      const b = lb.slipBadge(st, flash, 'Yes', null)
      check(b.settled && !/ON PACE|LEADING|TRAILING/.test(b.label), st + ' bet badge is "' + b.label + '" (not a live pace)')
      check(!/tonight/i.test(b.line), st + ' bet has no stale "Tonight only" live copy (line: "' + b.line + '")')
    }
    check(lb.slipBadge('won', flash, 'Yes').label === 'WON' && lb.slipBadge('lost', flash, 'No').label === 'LOST', 'won -> WON, lost -> LOST')
    const open = lb.slipBadge('open', flash, 'Yes', null)
    check(!open.settled && ['LEADING', 'TRAILING', 'ON PACE', 'UNTRACKED'].includes(open.label), 'open bet still gets live pace "' + open.label + '"')
  }
  const market = read('src/views/Market.tsx')
  const slipsBlockAll = market.slice(market.indexOf('slips</h2>'), market.indexOf('In action:'))
  check(!/liveCall\(/.test(slipsBlockAll) && /slipBadge\(bet\.status/.test(slipsBlockAll), 'Market.tsx slips section uses slipBadge(bet.status, ...) and never calls liveCall directly')
  check(/filter\(\(bet\) => bet\.status === 'open'\)/.test(market), 'Market.tsx renders active slips from status === open bets only')
  check(/Settled History/.test(market) && /settled-slips/.test(market), 'Market.tsx has a separate Settled History section')
  const slipsBlock = market.slice(market.indexOf('slips</h2>'), market.indexOf('In action:'))
  const settledPart = slipsBlock.slice(slipsBlock.indexOf('settled-slips'))
  check(!/ON PACE/.test(settledPart), 'Settled History markup has no ON PACE')
  const board = read('src/views/Leaderboard.tsx')
  check(!/liveCall\(bet\.title/.test(board) && /slipBadge\(bet\.status/.test(board), 'Leaderboard.tsx bet rows use slipBadge(bet.status, ...)')
}

console.log('(c) index.html has no hardcoded stale dates')
{
  const html = read('index.html')
  const desc = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/) || [])[1] || ''
  const dateRe = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(,\s*\d{4})?\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|through\s+\w+\s+\d/i
  check(desc.length > 0, 'meta description present')
  check(!dateRe.test(desc), 'meta description is evergreen: "' + desc + '"')
  check(!dateRe.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'index.html head/body has no hardcoded dates')
  check(/<title>🚨 THE STACK IS BACK 🚨<\/title>/.test(html), 'tab title is 🚨 THE STACK IS BACK 🚨')
  check(/viewport-fit=cover/.test(html) && /manifest\.webmanifest/.test(html) && /apple-touch-icon/.test(html), 'PWA meta tags intact')
}

console.log('(d) live API GET handlers send Cache-Control: no-store and never Access-Control-Allow-Origin: *')
{
  const apis = ['stackmarket-bank', 'flappy-leaderboard', 'fishing-leaderboard', 'ump-leaderboard', 'wanted-leaderboard', 'live-session', 'spidershot-leaderboard', 'pool-leaderboard']
  for (const name of apis) {
    for (const dir of ['api_src', 'api_backup', 'dist/api']) {
      const p = dir + '/' + name + '.js'
      if (!existsSync(path.join(root, p))) { fail(p + ' missing'); continue }
      const s = read(p)
      const stale = /s-maxage|stale-while-revalidate|Cache-Control['"]\s*,\s*['"]public/.test(s)
      const nostore = /Cache-Control['"]\s*,\s*['"]no-store/.test(s)
      const star = /Access-Control-Allow-Origin['"]\s*[,:]\s*['"]\*/i.test(s)
      check(nostore && !stale, p + ' GET is no-store (no CDN s-maxage cache)')
      check(!star, p + ' does not set Access-Control-Allow-Origin: *')
    }
  }
  for (const p of ['vercel.json', 'dist/vercel.json']) {
    const s = read(p)
    check(!/Access-Control-Allow-Origin/i.test(s) || !/\*/.test((s.match(/Access-Control-Allow-Origin[\s\S]{0,80}/i) || [''])[0]), p + ' sets no Access-Control-Allow-Origin: *')
  }
  const names = ['fishing-leaderboard.js', 'flappy-leaderboard.js', 'live-session.js', 'report-bug.js', 'stackmarket-bank.js', 'twitch-channels.json', 'twitch-live.js', 'ump-leaderboard.js', 'wanted-leaderboard.js', 'spidershot-leaderboard.js', 'pool-leaderboard.js']
  const { createHash } = await import('node:crypto')
  const md5 = (p) => createHash('md5').update(readFileSync(path.join(root, p))).digest('hex')
  if (existsSync(path.join(root, 'dist/api'))) {
    const mism = names.filter((n) => !existsSync(path.join(root, 'dist/api/' + n)) || md5('api_backup/' + n) !== md5('dist/api/' + n))
    check(mism.length === 0, 'api_backup/* and dist/api/* md5 parity (11 files)' + (mism.length ? ' mismatched: ' + mism.join(', ') : ''))
  }
}

console.log('(e) PWA + Refresh button preserved')
{
  for (const p of ['public/sw.js', 'public/manifest.webmanifest', 'public/icons/apple-touch-icon.png', 'public/icons/icon-192.png', 'public/icons/icon-512.png', 'public/icons/icon-512-maskable.png']) {
    check(existsSync(path.join(root, p)), p + ' present')
  }
  check(/refresh-btn/.test(read('src/App.tsx')), 'header Refresh button present in App.tsx')
}

console.log('(f) Home Announcements auto-syncs with the newest recap')
{
  const ann = await loadTs('src/data/announcements.ts')
  const nightly = await loadTs('src/data/nightlyRecaps.ts')
  const weekend = await loadTs('src/data/weekendRecaps.ts')
  // Independent newest-recap calculation: last day covered by each recap, from its id (+ year from label).
  const year = (label) => Number((String(label).match(/\b(20\d{2})\b/) || [])[1] || 2026)
  const cands = []
  for (const r of nightly.NIGHTLY_RECAPS) {
    const m = r.id.match(/^nightly-(\d{2})(\d{2})$/)
    if (m) cands.push({ id: r.id, key: year(r.label) * 10000 + Number(m[1]) * 100 + Number(m[2]), cover: r.slides?.[0]?.file, kind: 'nightly' })
  }
  for (const r of weekend.WEEKEND_RECAPS) {
    const m = r.id.match(/^(\d{2})(\d{2})-(\d{2})(\d{2})$/)
    if (m) cands.push({ id: r.id, key: (year(r.label) + (Number(m[3]) < Number(m[1]) ? 1 : 0)) * 10000 + Number(m[3]) * 100 + Number(m[4]), cover: r.slides?.[0]?.file, kind: 'weekend' })
  }
  cands.sort((a, b) => b.key - a.key || (a.kind === 'nightly' ? -1 : 1))
  const newest = cands[0]
  check(!!newest, 'found recaps to compare (' + cands.length + ')')
  const active = ann.activeAnnouncements()
  const card = active.find((a) => a.cta && String(a.cta.go).startsWith('weekend-recaps/'))
  check(!!card, 'Home Announcements includes an automatic recap card')
  if (card && newest) {
    check(card.cta.go === 'weekend-recaps/' + newest.id, 'recap announcement CTA points to newest recap weekend-recaps/' + newest.id + ' (got ' + card.cta.go + ')')
    check(card.id === newest.id + '-recap', 'recap announcement id is ' + newest.id + '-recap (got ' + card.id + ')')
    const imgs = card.image ? [card.image.thumb, card.image.full, card.image.fallback].filter(Boolean) : []
    check(imgs.length > 0, 'recap announcement has a cover image')
    if (newest.cover) check(card.image && card.image.fallback === newest.cover, 'cover falls back to newest recap slide 1 (' + newest.cover + ')')
    for (const src of imgs) {
      const rel = String(src).replace(/^\//, '')
      const inPublic = existsSync(path.join(root, 'public', rel))
      // Only require the dist copy once dist/ has been rebuilt since the asset was added (npm test also runs before builds).
      const distBuilt = existsSync(path.join(root, 'dist/index.html'))
      const distFresh = distBuilt && (!inPublic || statSync(path.join(root, 'dist/index.html')).mtimeMs >= statSync(path.join(root, 'public', rel)).mtimeMs)
      const inDist = !distFresh || existsSync(path.join(root, 'dist', rel))
      check(inPublic && inDist, 'cover asset exists: ' + src + (inPublic ? '' : ' (missing in public/)') + (inDist ? '' : ' (missing in dist/)') )
    }
    console.log('        announcement: [' + card.badge + '] ' + card.headline + ' -> ' + card.cta.go)
  }
  const stale = active.filter((a) => a.cta && String(a.cta.go).startsWith('weekend-recaps/') && newest && a.cta.go !== 'weekend-recaps/' + newest.id)
  check(stale.length === 0, 'no older recap announcement is shown' + (stale.length ? ': ' + stale.map((a) => a.id).join(', ') : ''))
  const src = read('src/data/announcements.ts')
  const hardcoded = src.match(/nightly-\d{4}|weekend-recaps\/\d{4}-\d{4}|['"`]\d{4}-\d{4}['"`]/g) || []
  check(hardcoded.length === 0, 'announcements.ts has no hardcoded recap IDs' + (hardcoded.length ? ': ' + hardcoded.join(', ') : ''))
  check(/CUSTOM_ANNOUNCEMENTS/.test(src) && /latestRecapAnnouncement/.test(src), 'custom announcements supported alongside the auto latest-recap card')
  check(/optimize-recap-covers/.test(read('package.json')), 'recap cover WebP variants auto-generate before build/test')
}

if (failures) {
  console.log('\nREGRESSION CHECKS FAILED: ' + failures)
  process.exit(1)
}
console.log('\nAll regression checks passed.')
