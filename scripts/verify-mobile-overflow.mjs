// Mobile 390x844 horizontal-overflow verifier for TheStackIsBack.com.
// Usage:
//   node scripts/verify-mobile-overflow.mjs                      # serves ./dist locally (API GETs proxied to live, read-only)
//   node scripts/verify-mobile-overflow.mjs https://thestackisback.com   # checks a live/preview URL
//   DESKTOP=1 node scripts/verify-mobile-overflow.mjs <url>      # also checks 1280x900 + console errors
// Fails (exit 1) if any route has document scrollWidth > clientWidth, or content sticks out past the
// right edge without being inside a horizontal scroller.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROUTES = ['/', '/#/home', '/#/stats', '/#/roster', '/#/rankings', '/#/matches', '/#/weekend-recaps', '/#/maps', '/#/market', '/player/kermie', '/player/coach-sully', '/player/norm', '/player/izzi', '/player/ian', '/player/ryan', '/player/chin', '/player/mattio', '/player/kirsten', '/#/cases', '/player/doof', '/#/stackcade', '/#/stackcade/plane', '/#/stackcade/golf']
const LIVE = 'https://thestackisback.com'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' }

async function serveDist() {
  const dist = path.join(root, 'dist')
  if (!existsSync(path.join(dist, 'index.html'))) throw new Error('dist/index.html missing - run npm run build first')
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return }
      try {
        const up = await fetch(LIVE + url.pathname + url.search)
        res.writeHead(up.status, { 'content-type': up.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' })
        res.end(Buffer.from(await up.arrayBuffer()))
      } catch { res.writeHead(502); res.end('{}') }
      return
    }
    let file = path.join(dist, decodeURIComponent(url.pathname))
    if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(dist, 'index.html')
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(readFileSync(file))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return { base: 'http://127.0.0.1:' + server.address().port, close: () => server.close() }
}

async function openTab(port, w, h, mobile) {
  const t = await (await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })).json()
  const ws = new WebSocket(t.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const pending = new Map()
  const errors = []
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) }
    else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '))
  }
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })) })
  const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value
  await send('Runtime.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile })
  return { send, ev, errors, close: async () => { ws.close(); await fetch('http://127.0.0.1:' + port + '/json/close/' + t.id) } }
}

const MEASURE = String.raw`(() => {
  const de = document.documentElement
  const cw = de.clientWidth
  const desc = (el) => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className.baseVal ?? el.className).trim().replace(/\s+/g, '.') : '')
  const spill = []
  for (const el of document.querySelectorAll('body *')) {
    const rc = el.getBoundingClientRect()
    if (rc.width === 0 || rc.height === 0) continue
    if (getComputedStyle(el).position === 'fixed') continue
    if (rc.right <= cw + 0.5) continue
    let clipped = false, p = el.parentElement
    while (p && p !== document.body && p !== de) {
      const o = getComputedStyle(p).overflowX
      if (o !== 'visible') { clipped = true; break }
      p = p.parentElement
    }
    if (!clipped) spill.push(desc(el).slice(0, 80) + ' right=' + Math.round(rc.right))
  }
  window.scrollTo(9999, window.scrollY)
  const scrolled = window.scrollX
  window.scrollTo(0, window.scrollY)
  return { path: location.pathname + location.hash, sw: de.scrollWidth, bsw: document.body.scrollWidth, cw, scrolled, spill: spill.slice(0, 6), refresh: !!document.querySelector('.refresh-btn') }
})()`

async function runViewport(port, base, label, w, h, mobile) {
  const tab = await openTab(port, w, h, mobile)
  let bad = 0
  for (const route of ROUTES) {
    tab.errors.length = 0
    await tab.send('Page.navigate', { url: 'about:blank' })
    await sleep(200)
    await tab.send('Page.navigate', { url: base + route })
    await sleep(4000)
    const m = await tab.ev(MEASURE)
    const ok = m && m.sw <= m.cw && m.bsw <= m.cw && m.scrolled === 0 && m.spill.length === 0
    if (!ok) bad++
    const errs = tab.errors.filter((e) => !/favicon|net::ERR_/.test(e))
    if (errs.length) bad++
    console.log((ok && !errs.length ? '  PASS  ' : '  FAIL  ') + label + ' ' + route + ' -> ' + (m ? m.path + ' scrollWidth=' + m.sw + ' body=' + m.bsw + ' clientWidth=' + m.cw + ' scrollX=' + m.scrolled + ' refreshBtn=' + m.refresh : 'no result') + (m && m.spill.length ? ' spill: ' + m.spill.join(' | ') : '') + (errs.length ? ' console errors: ' + errs.join(' || ') : ''))
  }
  await tab.close()
  return bad
}

const argBase = process.argv[2]
const local = argBase ? null : await serveDist()
const base = argBase || local.base
const port = 9400 + Math.floor(Math.random() * 400)
const profile = '/tmp/stack-overflow-chrome-' + port
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' })
let bad = 0
try {
  for (let i = 0; i < 40; i++) {
    try { await fetch('http://127.0.0.1:' + port + '/json/version'); break } catch { await sleep(250) }
  }
  console.log('Checking ' + base)
  bad += await runViewport(port, base, 'mobile 390x844', 390, 844, true)
  if (process.env.DESKTOP === '1') bad += await runViewport(port, base, 'desktop 1280x900', 1280, 900, false)
} finally {
  chrome.kill()
  if (local) local.close()
}
if (bad) { console.log('\nOVERFLOW CHECK FAILED: ' + bad); process.exit(1) }
console.log('\nOverflow checks passed: every route fits with 0px horizontal overflow.')
process.exit(0)
