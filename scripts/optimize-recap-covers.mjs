// Auto-generates lightweight WebP copies of every recap's slide-1 cover for the Home Announcements card.
// Runs automatically before `npm run build` and `npm test` (prebuild / pretest hooks).
// For each recap cover PNG it writes <cover>.webp (full size) + <cover>-540.webp (thumb) next to it,
// and records them in src/data/recapCoverVariants.json. announcements.ts uses a variant only when it is
// listed here, otherwise it falls back to the recap's own slide-1 PNG, so a new recap needs zero manual edits.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const covers = new Set()

// Nightly recaps: slides: [{ file: `${DIR24}01-cover.png` ... }] with const DIR24 = '/recaps/nightly-1224/'
const nightly = readFileSync(path.join(root, 'src/data/nightlyRecaps.ts'), 'utf8')
const dirs = Object.fromEntries([...nightly.matchAll(/const\s+(\w+)\s*=\s*'([^']+)'/g)].map((m) => [m[1], m[2]]))
for (const block of nightly.split(/\n\s*\{\s*\n\s*id:/).slice(1)) {
  const slides = block.slice(block.indexOf('slides:'))
  const m = slides.match(/file:\s*(?:`\$\{(\w+)\}([^`]+)`|'([^']+)')/)
  if (m) covers.add(m[1] ? dirs[m[1]] + m[2] : m[3])
}
// Weekend recaps
const weekend = JSON.parse(readFileSync(path.join(root, 'src/data/weekendRecaps.json'), 'utf8'))
for (const w of weekend) if (w.slides && w.slides[0] && w.slides[0].file) covers.add(w.slides[0].file)

const manifestPath = path.join(root, 'src/data/recapCoverVariants.json')
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {}
const todo = []
for (const cover of covers) {
  const png = path.join(root, 'public', cover)
  if (!existsSync(png)) { console.warn('  skip (missing cover): ' + cover); continue }
  const base = cover.replace(/\.png$/i, '')
  const full = base + '.webp'
  const thumb = base + '-540.webp'
  const stale = (p) => !existsSync(path.join(root, 'public', p)) || statSync(path.join(root, 'public', p)).mtimeMs < statSync(png).mtimeMs
  if (stale(full) || stale(thumb)) todo.push({ png, full: path.join(root, 'public', full), thumb: path.join(root, 'public', thumb) })
  manifest[cover] = { full, thumb }
}
if (todo.length) {
  const py = `
import json, sys
from PIL import Image
for job in json.loads(sys.argv[1]):
    im = Image.open(job['png']).convert('RGB')
    im.save(job['full'], 'WEBP', quality=82, method=6)
    w = 540
    t = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS) if im.width > w else im
    t.save(job['thumb'], 'WEBP', quality=80, method=6)
`
  execFileSync('python3', ['-c', py, JSON.stringify(todo)], { stdio: 'inherit' })
}
// Drop manifest entries whose files vanished.
for (const [k, v] of Object.entries(manifest)) {
  if (!existsSync(path.join(root, 'public', v.full)) || !existsSync(path.join(root, 'public', v.thumb))) delete manifest[k]
}
const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)))
const text = JSON.stringify(sorted, null, 2) + '\n'
if (!existsSync(manifestPath) || readFileSync(manifestPath, 'utf8') !== text) writeFileSync(manifestPath, text)
console.log('recap cover variants: ' + Object.keys(sorted).length + ' covers, ' + todo.length + ' generated')


// Also generate full-resolution WebP copies (quality 86) for all Roster cards (/cards/meet_*.png)
// and all Recap slides (/recaps/*/*.png) so <picture> serves sharp, lightweight WebP with PNG fallback.
import { readdirSync } from 'node:fs'
const assetJobs = []
const cardsDir = path.join(root, 'public/cards')
if (existsSync(cardsDir)) {
  for (const f of readdirSync(cardsDir)) {
    if (!/^meet_.*\.png$/i.test(f)) continue
    const png = path.join(cardsDir, f)
    const webp = png.replace(/\.png$/i, '.webp')
    if (!existsSync(webp) || statSync(webp).mtimeMs < statSync(png).mtimeMs) assetJobs.push({ png, webp, q: 86 })
  }
}
const recapsDir = path.join(root, 'public/recaps')
if (existsSync(recapsDir)) {
  for (const dir of readdirSync(recapsDir)) {
    const sub = path.join(recapsDir, dir)
    if (!statSync(sub).isDirectory()) continue
    for (const f of readdirSync(sub)) {
      if (!/\.png$/i.test(f)) continue
      const png = path.join(sub, f)
      const webp = png.replace(/\.png$/i, '.webp')
      if (!existsSync(webp) || statSync(webp).mtimeMs < statSync(png).mtimeMs) assetJobs.push({ png, webp, q: 84 })
    }
  }
}
if (assetJobs.length) {
  const pyAssets = `
import json, sys
from PIL import Image
for job in json.loads(sys.argv[1]):
    im = Image.open(job['png']).convert('RGB')
    im.save(job['webp'], 'WEBP', quality=job['q'], method=6)
`
  execFileSync('python3', ['-c', pyAssets, JSON.stringify(assetJobs)], { stdio: 'inherit' })
}
console.log('roster/recap webp assets: ' + assetJobs.length + ' generated')
