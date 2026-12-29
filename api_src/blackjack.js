// Kermie's Blackjack — PREVIEW / TEST endpoint.
// Active only when VERCEL_ENV is not "production" (preview deployments and local dev).
// Fully isolated from the real StackMarket bank: it never reads or writes the Drive bank file,
// never touches real Stack Cash balances, and keeps its own test chips, hands and the
// "first game" rig flag inside an AES-256-GCM encrypted HttpOnly cookie on the preview origin.
// On production this endpoint answers 404, so it can never affect the live site.
'use strict'

const crypto = require('node:crypto')
const zlib = require('node:zlib')
const engine = require('./blackjack-engine')

const COOKIE = 'kermie_bj_preview_v1'
const START_CHIPS = 20000
const MIN_BET = 5
const MAX_BET = 10000
const MAX_AGE = 7 * 24 * 60 * 60

function isPreviewEnv() {
  return process.env.VERCEL_ENV !== 'production'
}

function key() {
  const material = process.env.STACK_ENCRYPTION_SECRET || process.env.STACK_SIGNING_SECRET || ''
  if (!material) return null
  return crypto.createHash('sha256').update('kermie-blackjack-preview-v1:' + material).digest()
}

function seal(obj, k) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', k, iv)
  const data = Buffer.concat([cipher.update(zlib.deflateRawSync(JSON.stringify(obj))), cipher.final()])
  return 'z.' + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url')
}

function unseal(text, k) {
  try {
    const compressed = String(text).startsWith('z.')
    const buf = Buffer.from(compressed ? String(text).slice(2) : String(text), 'base64url')
    if (buf.length < 29) return null
    const decipher = crypto.createDecipheriv('aes-256-gcm', k, buf.subarray(0, 12))
    decipher.setAuthTag(buf.subarray(12, 28))
    const plain = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()])
    return JSON.parse((compressed ? zlib.inflateRawSync(plain) : plain).toString('utf8'))
  } catch {
    return null
  }
}

function cookieValue(req, name) {
  const raw = req.headers && req.headers.cookie
  if (typeof raw !== 'string') return ''
  for (const part of raw.split(';')) {
    const i = part.indexOf('=')
    if (i !== -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return ''
}

function freshState() {
  return { v: 1, chips20k: true, chips: START_CHIPS, rigUsed: false, handsPlayed: 0, game: null, stats: { wins: 0, losses: 0, pushes: 0, blackjacks: 0 } }
}

function rand(n) {
  return crypto.randomInt(0, n)
}

function originOk(req) {
  const origin = req.headers && req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}')
  if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8') || '{}')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 10000) throw new Error('too large')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : {}
}

function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.end(JSON.stringify(body))
}

function view(state) {
  const g = state.game
  const inPlay = g && (g.phase === 'player' || g.phase === 'insurance')
  return {
    ok: true,
    mode: 'preview',
    balance: state.chips,
    rigAvailable: !state.rigUsed,
    handsPlayed: state.handsPlayed,
    stats: state.stats,
    previewPlayer: state.player || 'kermie',
    game: engine.publicGame(g, state.chips),
    inPlay: !!inPlay,
    ...engine.publicLeaderboard(state),
  }
}

module.exports = async function handler(req, res) {
  if (!isPreviewEnv()) {
    send(res, 404, { ok: false, error: 'Not found' })
    return
  }
  const k = key()
  if (!k) {
    send(res, 503, { ok: false, error: 'Preview StackJack is not configured' })
    return
  }
  let state = unseal(cookieValue(req, COOKIE), k)
  if (!state || state.v !== 1 || typeof state.chips !== 'number') state = freshState()
  // Bring any existing preview wallet up to the new starting amount without resetting the first-game flag.
  if (!state.chips20k) {
    state.chips += 18000
    state.chips20k = true
    res.setHeader('Set-Cookie', COOKIE + '=' + seal(state, k) + '; HttpOnly; Secure; SameSite=Lax; Path=/api/blackjack; Max-Age=' + MAX_AGE)
  }

  if (req.method === 'GET') {
    send(res, 200, view(state))
    return
  }
  if (req.method !== 'POST') {
    send(res, 405, { ok: false, error: 'Method not allowed' })
    return
  }
  if (!originOk(req)) {
    send(res, 403, { ok: false, error: 'Forbidden origin' })
    return
  }
  let body
  try {
    body = await readBody(req)
  } catch {
    send(res, 400, { ok: false, error: 'Invalid JSON' })
    return
  }
  const action = body && typeof body.action === 'string' ? body.action : ''
  const g = state.game
  let status = 200
  let error = null

  if (action === 'status') {
    // read only
  } else if (action === 'reset') {
    if (g && (g.phase === 'player' || g.phase === 'insurance')) {
      status = 400
      error = 'Finish the hand in play first.'
    } else {
      state.chips = START_CHIPS
    }
  } else if (action === 'deal') {
    if (g && (g.phase === 'player' || g.phase === 'insurance')) {
      status = 400
      error = 'Finish the hand in play first.'
    } else {
      const bet = Number(body.bet)
      if (!Number.isInteger(bet) || bet < MIN_BET || bet > MAX_BET) {
        status = 400
        error = 'Bet must be a whole amount from ' + MIN_BET + ' to ' + MAX_BET + ' test SC.'
      } else if (bet > state.chips) {
        status = 400
        error = 'Not enough test Stack Cash.'
      } else {
        const rig = (state.player || 'kermie') === 'kermie' && !state.rigUsed
        const game = engine.startGame({ bet, rig, rand })
        if (rig) state.rigUsed = true
        state.chips -= bet
        state.handsPlayed += 1
        state.game = game
        if (game.phase === 'done') settle(state)
      }
    }
  } else if (action === 'switch_player') {
    const target = typeof body.player === 'string' ? body.player : ''
    const current = state.player || 'kermie'
    if (!Object.prototype.hasOwnProperty.call(engine.LB_NAMES, target)) {
      status = 400
      error = 'Unknown test player.'
    } else if (g && g.phase !== 'done') {
      status = 400
      error = 'Finish the hand in play first.'
    } else if (target !== current) {
      if (!state.saved || typeof state.saved !== 'object') state.saved = {}
      state.saved[current] = { chips: state.chips, stats: state.stats }
      const next = state.saved[target] || { chips: START_CHIPS, stats: { wins: 0, losses: 0, pushes: 0, blackjacks: 0 } }
      delete state.saved[target]
      state.player = target
      state.chips = next.chips
      state.stats = next.stats
      state.game = null
    }
  } else if (['hit', 'stand', 'double', 'split', 'insure', 'decline_insurance'].includes(action)) {
    if (!g || (g.phase !== 'player' && g.phase !== 'insurance')) {
      status = 400
      error = 'No hand in play. Deal first.'
    } else {
      const result = engine.applyAction(g, action, state.chips)
      if (!result.ok) {
        status = 400
        error = result.error
      } else {
        state.chips -= result.extra
        if (g.phase === 'done') settle(state)
      }
    }
  } else {
    status = 400
    error = 'Unknown action'
  }

  if (status === 200) res.setHeader('Set-Cookie', COOKIE + '=' + seal(state, k) + '; HttpOnly; Secure; SameSite=Lax; Path=/api/blackjack; Max-Age=' + MAX_AGE)
  const out = view(state)
  if (error) {
    out.ok = false
    out.error = error
  }
  send(res, status, out)
}

function settle(state) {
  const g = state.game
  state.chips += g.totalPayout
  const st = state.stats
  if (g.net > 0) st.wins++
  else if (g.net < 0) st.losses++
  else st.pushes++
  if (g.hands.some((h) => h.outcome === 'blackjack')) st.blackjacks++
  engine.recordLeaderboard(state, state.player || 'kermie', g, g.finishedAt)
}

module.exports._test = { seal, unseal, freshState }
