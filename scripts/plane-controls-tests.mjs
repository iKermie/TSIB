// Exercises the actual plane component input handlers and compares client/server physics.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const local = createRequire(path.join(root, 'package.json'))
const esbuild = local('esbuild')
const serverModule = { exports: {} }
vm.runInNewContext(fs.readFileSync(path.join(root, 'api_src/plane-sim.js'), 'utf8'), {
  module: serverModule, exports: serverModule.exports, require: local, console,
})
const server = serverModule.exports

async function bundle(entryPoints, plugins = []) {
  const result = await esbuild.build({
    absWorkingDir: root, entryPoints, bundle: true, write: false, format: 'cjs',
    platform: 'node', jsx: 'automatic', loader: { '.css': 'empty' }, logLevel: 'silent', plugins,
  })
  return result.outputFiles[0].text
}

const simModule = { exports: {} }
vm.runInNewContext(await bundle(['src/lib/planeSim.ts']), { module: simModule, exports: simModule.exports, require: local, console })
const client = simModule.exports

const componentCode = await bundle(['src/components/PlaneLanding.tsx'], [{
  name: 'plane-control-test-mocks',
  setup(build) {
    build.onResolve({ filter: /^(react|react\/jsx-runtime)$|\/(ArcadeCash|stackmarketBank|valorantMapRenderer)$/ }, args => {
      if (args.path.startsWith('react') || args.importer.endsWith('/PlaneLanding.tsx')) return { path: args.path, namespace: 'mock' }
      return undefined
    })
    build.onLoad({ filter: /.*/, namespace: 'mock' }, args => {
      let contents
      if (args.path === 'react') contents = 'module.exports = globalThis.__hooks'
      else if (args.path === 'react/jsx-runtime') contents = 'const jsx = (type, props) => ({ type, props: props || {} }); module.exports = { jsx, jsxs: jsx, Fragment: "fragment" }'
      else if (args.path.endsWith('ArcadeCash')) contents = 'exports.ArcadeCashBar = () => null; exports.setArcadeSession = () => {}; exports.useArcadeBank = () => ({ playerId: null })'
      else if (args.path.endsWith('stackmarketBank')) contents = 'exports.BANK_ROSTER = [{ name: "Kermie" }]'
      else contents = 'exports.drawCockpitScene = () => {}'
      return { contents, loader: 'js' }
    })
  },
}])

function mount(storage = new Map(), storageBlocked = false) {
  let hooks = [], cursor = 0, dirty = true, tree = null, now = 0, frameId = 0
  let frames = new Map()
  const listeners = new Map()
  const submitted = []
  const pendingEffects = []
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))

  const react = {
    useState(init) {
      const i = cursor++
      if (!hooks[i]) {
        hooks[i] = { value: typeof init === 'function' ? init() : init }
        hooks[i].set = next => {
          const value = typeof next === 'function' ? next(hooks[i].value) : next
          if (!Object.is(value, hooks[i].value)) { hooks[i].value = value; dirty = true }
        }
      }
      return [hooks[i].value, hooks[i].set]
    },
    useRef(init) {
      const i = cursor++
      if (!hooks[i]) hooks[i] = { current: init }
      return hooks[i]
    },
    useCallback(fn, deps) {
      const i = cursor++
      if (!hooks[i] || !same(hooks[i].deps, deps)) hooks[i] = { fn, deps }
      return hooks[i].fn
    },
    useEffect(fn, deps) {
      const i = cursor++
      if (!hooks[i] || !same(hooks[i].deps, deps)) {
        const old = hooks[i]
        const h = hooks[i] = { deps, cleanup: old?.cleanup }
        pendingEffects.push(() => {
          if (h.cleanup) h.cleanup()
          h.cleanup = fn()
        })
      }
    },
  }

  const window = {
    localStorage: {
      getItem(k) { if (storageBlocked) throw new Error('blocked'); return storage.has(k) ? storage.get(k) : null },
      setItem(k, v) { if (storageBlocked) throw new Error('blocked'); storage.set(k, String(v)) },
    },
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set())
      listeners.get(name).add(fn)
    },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn) },
    matchMedia: () => ({ matches: true }),
  }
  const fetch = async (url, opts) => {
    const body = opts?.body ? JSON.parse(opts.body) : {}
    let data = { ok: false }
    if (body.action === 'start') data = { ok: true, runToken: 'test-token', seed: 424242, mapId: 'ascent' }
    if (body.action === 'submit') { submitted.push(body); data = { ok: true } }
    return { ok: data.ok, json: async () => data }
  }
  const mod = { exports: {} }
  vm.runInNewContext(componentCode, {
    module: mod, exports: mod.exports, __hooks: react, window, fetch, console,
    performance: { now: () => now },
    requestAnimationFrame(fn) { const id = ++frameId; frames.set(id, fn); return id },
    cancelAnimationFrame(id) { frames.delete(id) },
  })

  function all(node, out) {
    if (Array.isArray(node)) { for (const n of node) all(n, out); return out }
    if (node && typeof node === 'object' && node.props) {
      out.push(node)
      all(node.props.children, out)
    }
    return out
  }
  function text(...args) {
    const node = args.length ? args[0] : tree
    return readText(node)
  }
  function readText(node) {
    if (Array.isArray(node)) return node.map(readText).join(' ')
    if (node && typeof node === 'object') return readText(node.props?.children)
    return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
  }
  function find(predicate) {
    const found = all(tree, []).find(predicate)
    assert.ok(found, 'Expected plane control element')
    return found
  }
  const cls = c => find(n => String(n.props.className || '').split(' ').includes(c))

  function render() {
    let count = 0
    while (dirty) {
      assert.ok(++count < 30, 'Component render loop')
      dirty = false
      cursor = 0
      tree = mod.exports.PlaneLanding()
      for (const n of all(tree, [])) {
        if (n.props.ref) n.props.ref.current = { getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 300, height: 300 }), getContext: () => null }
      }
      while (pendingEffects.length) pendingEffects.shift()()
    }
  }
  async function flush() {
    for (let i = 0; i < 8; i++) await Promise.resolve()
    render()
  }
  async function advance(ticks = 1) {
    for (let i = 0; i < ticks; i++) {
      now += 50
      const current = [...frames.values()]
      frames.clear()
      for (const fn of current) fn(now)
      render()
    }
    await flush()
  }
  function key(type, code) {
    for (const fn of listeners.get(type) || []) fn({ code, target: { tagName: 'DIV' }, preventDefault() {} })
  }
  function pointer(type, dy = 0) {
    cls('plane-stick-zone').props[type]({
      pointerId: 1, clientX: 100, clientY: 100 + dy,
      preventDefault() {}, currentTarget: { setPointerCapture() {} },
    })
    render()
  }
  const dom = new Map()
  function element(name) {
    if (!dom.has(name)) dom.set(name, { disabled: false, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, right: 300, top: 0, bottom: 300 }) })
    return dom.get(name)
  }
  const event = (name, extra = {}) => ({
    currentTarget: element(name), detail: 0, clientX: 20, clientY: 20,
    preventDefault() {}, stopPropagation() {}, ...extra,
  })
  const toggle = () => {
    const n = find(n => n.type === 'button' && text(n).includes('Invert Y:'))
    return { ...n, props: { ...n.props, onClick: () => n.props.onClick(event('invert')) } }
  }
  function touchButton(name, node, id = 2) {
    const e = event(name, { pointerType: 'touch', pointerId: id, isPrimary: false })
    node.props.onPointerDown(e)
    node.props.onPointerUp(e)
    node.props.onTouchEnd({ cancelable: true, preventDefault() {} })
    render()
  }
  render()
  return {
    storage, submitted, render, advance, key, pointer, flush, cls, text, toggle, find, all, event, touchButton,
    pitch: () => Number(cls('plane-stage').props['data-pitch']),
    async start() {
      await cls('plane-start-btn').props.onClick()
      await flush()
    },
    async restart() {
      await find(n => n.type === 'button' && text(n).includes('Retry')).props.onClick(event('retry'))
      await flush()
    },
    async finish() {
      for (let i = 0; i < server.MAX_TICKS && frames.size; i++) {
        // Finish the flight quickly with the actual simulation while preserving its event log.
        now += 100
        const current = [...frames.values()]
        frames.clear()
        for (const fn of current) fn(now)
      }
      render()
      await flush()
    },
  }
}

{
  const p = mount()
  assert.match(p.text(p.toggle()), /Invert Y: ON/)
  assert.equal(p.toggle().props['aria-pressed'], true)
  assert.match(p.text(), /Drag down \/ S \/ ↓: Nose up/)
  await p.start()
  assert.match(p.text(), /↓ Drag \/ S: nose up/)
  const initial = p.pitch()
  p.pointer('onPointerDown')
  p.pointer('onPointerMove', 40)
  await p.advance(8)
  assert.ok(p.pitch() > initial + 2, 'Default drag-down must raise the nose')
  p.pointer('onPointerUp')

  await p.restart()
  p.pointer('onPointerDown')
  p.pointer('onPointerMove', -40)
  await p.advance(8)
  assert.ok(p.pitch() < initial - 2, 'Default drag-up must lower the nose')
  p.pointer('onPointerUp')

  for (const [code, direction] of [['KeyS', 1], ['ArrowDown', 1], ['KeyW', -1], ['ArrowUp', -1]]) {
    await p.restart()
    p.key('keydown', code)
    await p.advance(8)
    assert.ok((p.pitch() - initial) * direction > 2, code + ' default pitch direction')
    assert.equal(p.cls('plane-lever').props['aria-valuenow'], 48, code + ' must not change throttle')
    p.key('keyup', code)
  }

  await p.restart()
  p.key('keydown', 'KeyE'); await p.advance(5); p.key('keyup', 'KeyE'); await p.advance(1)
  assert.ok(p.cls('plane-lever').props['aria-valuenow'] > 48, 'E increases power')
  p.key('keydown', 'KeyQ'); await p.advance(10); p.key('keyup', 'KeyQ'); await p.advance(1)
  assert.ok(p.cls('plane-lever').props['aria-valuenow'] < 48, 'Q decreases power')

  // Toggle during an active drag: both the plane and recorded replay use effective pitch.
  await p.restart()
  p.pointer('onPointerDown')
  p.pointer('onPointerMove', 40)
  await p.advance(5)
  const raised = p.pitch()
  p.toggle().props.onClick()
  p.render()
  assert.match(p.text(p.toggle()), /Invert Y: OFF/)
  assert.equal(p.storage.get('tsib.plane.invertY'), 'false')
  await p.advance(8)
  assert.ok(p.pitch() < raised - 2, 'Disabling Invert Y restores drag-down = nose down')
  p.pointer('onPointerUp')

  for (const [code, direction] of [['KeyS', -1], ['ArrowDown', -1], ['KeyW', 1], ['ArrowUp', 1]]) {
    p.key('keydown', code)
    await p.advance(1)
    const before = p.pitch()
    await p.advance(5)
    assert.ok((p.pitch() - before) * direction > 1, code + ' restored pitch direction')
    p.key('keyup', code)
    await p.advance(4)
  }

  const saved = mount(p.storage)
  assert.match(saved.text(saved.toggle()), /Invert Y: OFF/, 'Saved choice survives remount')
  assert.match(saved.text(), /Drag up \/ W \/ ↑: Nose up/)
  saved.toggle().props.onClick()
  saved.render()
  assert.equal(p.storage.get('tsib.plane.invertY'), 'true')
  assert.match(mount(p.storage).text(), /Invert Y: ON/)
  const blocked = mount(new Map(), true)
  assert.match(blocked.text(blocked.toggle()), /Invert Y: ON/)
  blocked.toggle().props.onClick(); blocked.render()
  assert.match(blocked.text(blocked.toggle()), /Invert Y: OFF/)

  await p.restart()
  p.pointer('onPointerDown'); p.pointer('onPointerMove', 30); await p.advance(4)
  p.toggle().props.onClick(); p.render()
  await p.advance(4)
  p.pointer('onPointerUp')

  await p.finish()
  assert.equal(p.submitted.length, 1)
  const events = p.submitted[0].events
  assert.ok(events.some(e => e[2] < -1.5 && e[0] === 0), 'Non-inverted drag recorded as nose down')
  assert.ok(events.some(e => e[0] === 4 && e[2] > -1.5), 'Inverted drag recorded as effective nose up')
  const replay = server.replayPlane(424242, events, 'ascent')
  assert.equal(replay.ok, true)
  assert.equal(p.text(p.cls('plane-grade-badge')).trim(), replay.grade)
  assert.equal(p.text(p.cls('plane-reason')).trim(), replay.reason)
  assert.ok(p.text(p.cls('plane-result-card')).includes(replay.score + ' / 1,000') ||
    p.text(p.cls('plane-result-card')).replace(/\s+/g, '').includes(replay.score + '/1,000'))
  let st = server.initialState(server.scenarioFromSeed(424242, 'ascent'))
  const sc = server.scenarioFromSeed(424242, 'ascent')
  let ei = 0, ev = null
  while (!st.landed && !st.crashed && st.tick < server.MAX_TICKS) {
    while (ei < events.length && events[ei][0] === st.tick) ev = events[ei++]
    st = server.stepPlane(st, { throttle: ev[1] > 0 ? ev[1] / 100 : 0, brake: ev[1] < 0 ? Math.min(1, -ev[1] / 2) : 0, pitch: ev[2], bank: ev[3], flaps: ev[4], gear: ev[5] === 1 }, sc)
  }
  assert.equal(p.pitch(), Number(st.pitch.toFixed(2)), 'Server replay ends at the same pitch')
  console.log('  PASS  default drag-down raises nose, keyboard pitch, Invert Y persistence, hints and mixed-mode replay')
}

function scenarioWithWind(map, direction) {
  const sc = server.scenarioFromSeed(424242, map.id)
  return {
    ...sc,
    crosswind: direction * Math.round(Math.min(8.2, 7.2 * map.windScale) * 100) / 100,
    gustAmp: Math.round(Math.min(2.3, 1.9 * map.windScale) * 100) / 100,
    startLateral: 0,
  }
}

{
  for (const map of server.VALORANT_MAPS) {
    // Confirm configured bounds cover generated scenarios for this map.
    for (let seed = 1; seed <= 500; seed++) {
      const sc = server.scenarioFromSeed(seed * 7919, map.id)
      const max = scenarioWithWind(map, 1)
      assert.ok(Math.abs(sc.crosswind) <= max.crosswind)
      assert.ok(sc.gustAmp <= max.gustAmp)
    }
  }
  assert.deepEqual(
    JSON.parse(JSON.stringify(client.VALORANT_MAPS.map(m => [m.id, m.windScale]))),
    Array.from(server.VALORANT_MAPS, m => [m.id, m.windScale]),
  )
}

for (const map of server.VALORANT_MAPS) {
  for (const direction of [-1, 1]) {
    const sc = scenarioWithWind(map, direction)
    let st = { ...server.initialState(sc), lateral: direction * 15 }
    const maxDrift = (Math.abs(sc.crosswind) + sc.gustAmp) * 0.82

    // Full opposite bank must correct 2–3x as fast as the strongest wind, even at low speed.
    for (const speed of [22, 44, 56, 70, 105]) {
      const q = server.quantizeAnalogControl(-direction, 0, 48, 2)
      const probe = { ...st, speed, bank: q.bank, alt: 150, lateral: 0 }
      const next = server.stepPlane(probe, { throttle: .48, brake: 0, pitch: 3, bank: q.bank, flaps: 2, gear: true }, { ...sc, crosswind: 0, gustAmp: 0 })
      const authority = Math.abs(next.lateral) / server.DT
      const strongestDrift = (8.2 + 2.3) * 0.82
      assert.ok(authority >= 2 * maxDrift, map.id + ' must out-correct its maximum wind by at least 2x')
      const ratio = authority / strongestDrift
      assert.ok(ratio >= 2 && ratio <= 3, map.id + ' full-bank / strongest wind ratio at ' + speed + ': ' + ratio)
    }

    let recovered = false
    let maxHeld = 0
    while (!st.landed && !st.crashed && st.tick < server.MAX_TICKS) {
      const distToAim = 220 - st.x
      const targetAlt = distToAim > 0 ? Math.min(200, distToAim * 0.072) : 0
      let desiredPitch = Math.max(-8, Math.min(7, (targetAlt - st.alt) * .18 - .8))
      if (st.alt < 6 && st.x > 60) desiredPitch = 3.2
      const sy = desiredPitch >= -1.5 ? (desiredPitch + 1.5) / 16 : (desiredPitch + 1.5) / 11

      let sx
      if (!recovered) {
        sx = -direction
        if (st.lateral * direction <= 3) recovered = true
      }
      if (recovered) {
        // Cancel the wind and restore the centerline. Use full opposite bank for a large error.
        const t = st.tick * server.DT
        const wind = (sc.crosswind + Math.sin(t * sc.gustFreq + sc.gustPhase) * sc.gustAmp) * (st.alt < 6 ? .55 : .82)
        const authority = 19.5 + Math.max(30, Math.min(90, st.speed)) * .04
        const desired = Math.max(-1, Math.min(1, (-wind - st.lateral * 1.1) / authority))
        let lo = -1, hi = 1
        for (let i = 0; i < 20; i++) {
          const mid = (lo + hi) / 2
          if (.75 * mid + .25 * mid ** 3 < desired) lo = mid
          else hi = mid
        }
        sx = (lo + hi) / 2
        if (Math.abs(st.lateral) > 6) sx = -Math.sign(st.lateral)
      }

      const lever = st.speed < 54 ? 66 : st.speed > 60 ? 34 : 48
      const q = client.quantizeAnalogControl(sx, sy, lever, 2)
      const ctrl = { throttle: q.lever > 0 ? q.lever / 100 : 0, brake: 0, pitch: q.pitch, bank: q.bank, flaps: q.flaps, gear: q.gear === 1 }
      const a = client.stepPlane(st, ctrl, sc)
      const b = server.stepPlane(st, ctrl, sc)
      assert.equal(JSON.stringify(a), JSON.stringify(b), map.id + ' client/server simulation match')
      st = b
      if (recovered && st.tick > 60) maxHeld = Math.max(maxHeld, Math.abs(st.lateral))
    }
    assert.ok(recovered, map.id + ' full opposite bank returns to centerline')
    assert.equal(st.landed, true, map.id + ' max-wind landing (' + direction + '): ' + st.reason)
    assert.ok(maxHeld < 5, map.id + ' holds centerline, max deviation ' + maxHeld)
    assert.ok(Math.abs(st.lateral) < 5, map.id + ' centered touchdown')
  }
}

{
  const map = server.VALORANT_MAPS[0]
  const sc = { ...server.scenarioFromSeed(1, map.id), crosswind: 0, gustAmp: 0 }
  const st = server.initialState(sc)
  const move = sx => {
    const q = server.quantizeAnalogControl(sx, 0, 48, 1)
    return server.stepPlane(st, { throttle: .48, brake: 0, pitch: q.pitch, bank: q.bank, flaps: 1, gear: true }, sc)
  }
  const small = move(.2), full = move(1)
  assert.ok(small.bank > 0 && small.bank <= 4, 'Small input builds bank smoothly')
  const settled = bank => server.stepPlane({ ...st, lateral: 0, bank }, { throttle: .48, brake: 0, pitch: st.pitch, bank, flaps: 1, gear: true }, sc).lateral / server.DT
  assert.ok(settled(4) > 0 && settled(4) < settled(20) * .2, 'Small bank input uses a gentle response curve')
  assert.ok(Math.abs(settled(-4) + settled(4)) < 1e-9, 'Banking is symmetric')
  console.log('  PASS  full opposite bank and centerline landings under maximum crosswind in both directions on all 12 maps')
}

{
  // Gear starts down and stays down on every map, regardless of legacy control input.
  for (const sim of [client, server]) {
    for (const map of sim.VALORANT_MAPS) {
      const sc = sim.scenarioFromSeed(424242, map.id)
      let a = sim.initialState(sc)
      let b = { ...a }
      assert.equal(a.gear, true, map.id + ' starts with gear down')
      assert.equal(sim.quantizeAnalogControl(0, 0, 48, 1, false).gear, 1)
      for (let i = 0; i < 100 && !a.landed && !a.crashed; i++) {
        const ctrl = { throttle: .48, brake: 0, pitch: -1.5, bank: 0, flaps: 1 }
        a = sim.stepPlane(a, { ...ctrl, gear: false }, sc)
        b = sim.stepPlane(b, { ...ctrl, gear: true }, sc)
        assert.equal(a.gear, true, map.id + ' keeps gear down')
        assert.equal(JSON.stringify(a), JSON.stringify(b), map.id + ' ignores legacy gear control')
      }

      // A stable touchdown lands successfully even if an old controller says gear is up.
      const touchdown = { ...sim.initialState(sc), x: 220, lateral: 0, alt: .01, vz: -1, speed: 56, pitch: 2, bank: 0, gear: false }
      const landed = sim.stepPlane(touchdown, { throttle: 0, brake: 0, pitch: 2, bank: 0, flaps: 2, gear: false }, sc)
      assert.equal(landed.landed, true, map.id + ': ' + landed.reason)
      assert.equal(landed.gear, true)
      assert.equal(sim.gradeTouchdown(landed).gearDown, true)
      assert.ok(sim.gradeTouchdown(landed).score > 0)
    }
  }

  const p = mount()
  assert.ok(!p.text().includes('G: Gear'))
  await p.start()
  assert.throws(() => p.cls('plane-gear-btn'))
  assert.ok(!/DROP.*GEAR|GEAR DOWN/i.test(p.text()))
  p.key('keydown', 'KeyG')
  p.key('keyup', 'KeyG')

  // Hold the stick, then use independent secondary touches without synthesizing clicks.
  p.pointer('onPointerDown')
  p.pointer('onPointerMove', 30)
  await p.advance(3)
  const flaps = () => p.cls('plane-flaps-group').props.children[1]
  p.touchButton('flap2', flaps()[2])
  assert.match(flaps()[2].props.className, /is-on/)

  const leverEvent = (y, id = 3) => p.event('lever', { pointerId: id, pointerType: 'touch', isPrimary: false, clientY: y })
  p.cls('plane-lever').props.onPointerDown(leverEvent(150))
  p.cls('plane-lever').props.onPointerMove(leverEvent(210))
  p.cls('plane-lever').props.onPointerUp(leverEvent(210))
  p.render()
  const power = p.cls('plane-lever').props['aria-valuenow']
  assert.notEqual(power, 48, 'Power slider works while another finger holds the stick')
  await p.advance(3)
  p.cls('plane-stick-ring')
  assert.ok(p.pitch() > -1.5, 'Stick remains active after secondary controls')

  p.touchButton('invert', p.find(n => n.type === 'button' && p.text(n).includes('Invert Y:')))
  assert.match(p.text(p.toggle()), /Invert Y: OFF/)
  // A compatibility click after the same touch must not toggle twice.
  const inv = p.find(n => n.type === 'button' && p.text(n).includes('Invert Y:'))
  inv.props.onClick(p.event('invert', { detail: 1 }))
  p.render()
  assert.match(p.text(p.toggle()), /Invert Y: OFF/)

  p.touchButton('flap0', flaps()[0])
  await p.advance(2)
  p.pointer('onPointerUp')
  await p.finish()
  const events = p.submitted[0].events
  assert.ok(events.length > 0 && events.every(e => e[5] === 1), 'All recorded controls keep gear down')
  assert.ok(events.some(e => e[4] === 2 && e[2] > -1.5), 'Flaps and pitch recorded together')
  assert.ok(events.some(e => e[1] !== 48), 'Power change recorded')
  assert.equal(server.replayPlane(424242, events, 'ascent').ok, true)
  console.log('  PASS  gear always down on all 12 maps, no manual gear controls, simultaneous stick + flaps + power + Invert Y')
}
