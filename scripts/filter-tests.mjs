// Inventory filter checks. Run with: node scripts/filter-tests.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const esbuild = createRequire('/workspace/stack_deploy/vc31/apibuild/package.json')('esbuild')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tsib-filter-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
const entry = path.join(tmp, 'entry.js')
fs.writeFileSync(entry, 'export * from ' + JSON.stringify(path.join(root, 'src/lib/inventoryFilter.ts')) + '\nexport { sortInventory } from ' + JSON.stringify(path.join(root, 'src/lib/inventorySort.ts')))
await esbuild.build({ entryPoints: [entry], bundle: true, format: 'cjs', platform: 'node', logLevel: 'silent', define: { 'import.meta.env': '{}' }, outfile: path.join(tmp, 'f.cjs') })
const store = new Map()
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
const F = createRequire(path.join(tmp, 'x.js'))('./f.cjs')
const cat = JSON.parse(fs.readFileSync(path.join(root, 'src/data/casesCatalog.json'), 'utf8'))
const byId = new Map(cat.skins.map((s) => [s.id, s]))
const E = F.EMPTY_INV_FILTER
let n = 0
const t = (name, fn) => { fn(); n++; console.log('  ok    ' + name) }

const pickSkins = []
for (const r of Object.keys(cat.rarities)) pickSkins.push(...cat.skins.filter((s) => s.rarity === r).slice(0, 12))
const items = pickSkins.map((s, i) => ({ id: 'i' + i, skinId: s.id, caseId: s.caseId, at: new Date(1.7e12 + i * 1000).toISOString(), stackTrak: i % 7 === 0 }))
const skin = (i) => byId.get(i.skinId)
const opts = F.invFilterOptions(items)

t('options come only from the owned items, with counts', () => {
  for (const f of F.INV_FACETS) {
    const owned = new Set(items.map((i) => skin(i)[f]))
    assert.equal(opts[f].length, owned.size)
    for (const o of opts[f]) { assert(owned.has(o.value)); assert.equal(o.count, items.filter((i) => skin(i)[f] === o.value).length) }
  }
  assert.equal(opts.rarity[0].value, 'mythic')
  assert.deepEqual(F.invFilterOptions([{ id: 'x', skinId: 'nope' }]), { rarity: [], weapon: [], collection: [] })
})
t('no filter keeps every item in order', () => assert.equal(F.filterInventory(items, E), items))
t('within a facet any value matches; across facets all must match', () => {
  const one = F.filterInventory(items, { ...E, rarity: ['select'] })
  assert.equal(one.length, 12)
  assert.equal(F.filterInventory(items, { ...E, rarity: ['select', 'deluxe'] }).length, 24)
  const s = skin(one[0])
  const both = F.filterInventory(items, { ...E, rarity: ['select'], weapon: [s.weapon], collection: [s.collection] })
  assert(both.length >= 1 && both.every((i) => skin(i).rarity === 'select' && skin(i).weapon === s.weapon && skin(i).collection === s.collection))
})
t('search matches name, weapon and stacktrak, case-insensitively', () => {
  const s = skin(items[3])
  const hits = F.filterInventory(items, { ...E, q: '  ' + s.name.toUpperCase() + ' ' })
  assert(hits.includes(items[3]))
  assert(F.filterInventory(items, { ...E, q: 'stacktrak' }).every((i) => i.stackTrak))
  assert.equal(F.filterInventory(items, { ...E, q: 'zzzz-no-such-skin' }).length, 0)
})
t('filters combine with sorting', () => {
  const out = F.sortInventory(F.filterInventory(items, { ...E, rarity: ['premium', 'ultra'] }), { key: 'name', reverse: false })
  assert.equal(out.length, 24)
  for (let i = 1; i < out.length; i++) assert(skin(out[i - 1]).name.localeCompare(skin(out[i]).name, undefined, { sensitivity: 'base', numeric: true }) <= 0)
})
t('toggle, clear and stale values', () => {
  let f = F.toggleInvFacet(E, 'rarity', 'select')
  assert.deepEqual(f.rarity, ['select']); assert.deepEqual(E.rarity, [])
  assert.deepEqual(F.toggleInvFacet(f, 'rarity', 'select').rarity, [])
  f = { ...f, weapon: ['Not A Gun'] }
  const a = F.effectiveInvFilter(f, opts)
  assert.deepEqual(a.weapon, []); assert.deepEqual(a.rarity, ['select'])
  const tu = F.effectiveInvFilter({ ...f, q: 'x' }, opts, ['weapon', 'collection'])
  assert.deepEqual(tu.rarity, [])
  assert.deepEqual(F.clearInvFilter({ ...f, q: 'x' }, tu), { ...f, q: '' })
})
t('saved per player and tolerant of bad data', () => {
  F.saveInvFilter('kermie', { ...E, rarity: ['select'] })
  assert.deepEqual(F.loadInvFilter('kermie').rarity, ['select'])
  assert.deepEqual(F.loadInvFilter('mattio'), E)
  F.saveInvFilter('kermie', E)
  assert.equal(store.size, 0)
  assert.deepEqual(F.parseInvFilter('{bad'), E)
  assert.deepEqual(F.parseInvFilter('null'), E)
  assert.deepEqual(F.parseInvFilter('{"weapon":[1,"Vandal","Vandal",""],"q":5}'), { ...E, weapon: ['Vandal'] })
})
t('filters are wired into the inventory and the Trade-Up picker', () => {
  const c = fs.readFileSync(path.join(root, 'src/views/Cases.tsx'), 'utf8')
  const p = fs.readFileSync(path.join(root, 'src/components/FeaturePanels.tsx'), 'utf8')
  assert(/useInvFilter\(picked\)/.test(c) && /idPrefix="inventory" filter=/.test(c) && /onFilterChange=\{setInvFilter\}/.test(c))
  assert(/idPrefix="tradeup" facets=/.test(p))
})
console.log('inventory filter tests passed (' + n + ')')
