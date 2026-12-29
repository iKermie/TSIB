// THE STACK — Twitch "LIVE NOW" status for the Home screen. Vercel serverless function (Hobby, free).
// Upstream: Twitch's public web GQL endpoint (https://gql.twitch.tv/gql) with Twitch's public web Client-ID.
// No API keys, no secrets, no paid services. One batched query per refresh, cached in memory.
//
// Channel roster lives in ./twitch-channels.json (same folder, mirrored in src/api_backup/ and dist/api/).
// It must stay strictly valid JSON, so the format lives here:
//   [
//     { "stacker": "THE STACK", "channel": "thestackisback" },
//     { "stacker": "Kermie", "channel": "ikermie" },
//     { "stacker": "Ryan", "channel": "heyyimryan" }
//   ]
// Order = POV priority (first live entry is the default POV on the Home screen).
// "stacker" must be a canonical STACK name (or "THE STACK" for the official team channel); "channel" is the Twitch login (a-z, 0-9, _; max 25).
//
// Response: { ok: true, live: [{ stacker, channel, title, game, viewers, startedAt }], checkedAt }
// Fail-safe: any upstream timeout / network error / bad response returns 200 with the last good
// result if it is recent, otherwise live: [] — the Home screen never breaks.

const CHANNEL_CONFIG = require('./twitch-channels.json')

const GQL_URL = 'https://gql.twitch.tv/gql'
const PUBLIC_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko'
const UPSTREAM_TIMEOUT_MS = 4500
const CACHE_TTL_MS = 45 * 1000
const STALE_MAX_MS = 5 * 60 * 1000
const FAIL_BACKOFF_MS = 15 * 1000
const MAX_CHANNELS = 25
const RATE_LIMIT_MAX = 120
const RATE_LIMIT_WINDOW_MS = 60 * 1000
const CHANNEL_RE = /^[a-z0-9_]{1,25}$/
const STACKERS = ['THE STACK', 'Kermie', 'Coach Sully', 'Ian', 'Ryan', 'Chin', 'Norm', 'Mattio', 'Kirsten']

const LIVE_QUERY = 'query StackLive($logins: [String!]) { users(logins: $logins) { login stream { id title viewersCount createdAt game { displayName } } } }'

function cleanChannels(list) {
  const out = []
  const seen = new Set()
  if (!Array.isArray(list)) return out
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue
    const channel = typeof entry.channel === 'string' ? entry.channel.trim().toLowerCase() : ''
    const stacker = STACKERS.find((name) => typeof entry.stacker === 'string' && name.toLowerCase() === entry.stacker.trim().toLowerCase())
    if (!stacker || !CHANNEL_RE.test(channel) || seen.has(channel)) continue
    seen.add(channel)
    out.push({ stacker, channel })
    if (out.length >= MAX_CHANNELS) break
  }
  return out
}

let channels = cleanChannels(CHANNEL_CONFIG)

let cache = null // { live, at }
let inflight = null
let lastFailAt = 0
const rateHits = new Map()

function clientIp(req) {
  const headers = req.headers || {}
  const pick = (name) => {
    let raw = headers[name]
    if (Array.isArray(raw)) raw = raw[raw.length - 1]
    return typeof raw === 'string' ? raw.trim() : ''
  }
  const valid = (ip) => (ip && ip.length <= 64 && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : '')
  const lastHop = (value) => {
    const hops = value.split(',').map((part) => part.trim()).filter(Boolean)
    return hops.length ? hops[hops.length - 1] : ''
  }
  return valid(pick('x-real-ip')) || valid(lastHop(pick('x-vercel-forwarded-for'))) || valid(lastHop(pick('x-forwarded-for'))) || 'unknown'
}

function rateLimited(ip) {
  const now = Date.now()
  if (rateHits.size > 5000) {
    for (const [key, list] of rateHits) {
      if (!list.some((t) => now - t < RATE_LIMIT_WINDOW_MS)) rateHits.delete(key)
    }
  }
  const recent = (rateHits.get(ip) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS)
  if (recent.length >= RATE_LIMIT_MAX) {
    rateHits.set(ip, recent)
    return Math.max(1, Math.ceil((recent[0] + RATE_LIMIT_WINDOW_MS - now) / 1000))
  }
  recent.push(now)
  rateHits.set(ip, recent)
  return 0
}

function cleanText(value, max) {
  if (typeof value !== 'string') return ''
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

function cleanIso(value) {
  if (typeof value !== 'string') return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

async function fetchLive(list) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)
  try {
    const response = await fetch(GQL_URL, {
      method: 'POST',
      headers: { 'Client-ID': PUBLIC_CLIENT_ID, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: LIVE_QUERY, variables: { logins: list.map((entry) => entry.channel) } }),
      signal: controller.signal,
    })
    if (!response.ok) throw new Error('upstream ' + response.status)
    const json = await response.json()
    const users = json && json.data && Array.isArray(json.data.users) ? json.data.users : null
    if (!users) throw new Error('upstream shape')
    const byLogin = new Map()
    for (const user of users) {
      if (user && typeof user.login === 'string') byLogin.set(user.login.toLowerCase(), user)
    }
    const live = []
    for (const entry of list) {
      const stream = byLogin.get(entry.channel) && byLogin.get(entry.channel).stream
      if (!stream || typeof stream !== 'object' || !stream.id) continue
      const viewers = Number(stream.viewersCount)
      live.push({
        stacker: entry.stacker,
        channel: entry.channel,
        title: cleanText(stream.title, 140),
        game: cleanText(stream.game && stream.game.displayName, 60),
        viewers: Number.isFinite(viewers) && viewers >= 0 ? Math.floor(viewers) : null,
        startedAt: cleanIso(stream.createdAt),
      })
    }
    return live
  } finally {
    clearTimeout(timer)
  }
}

async function getLive() {
  const now = Date.now()
  if (!channels.length) return { live: [], at: now }
  if (cache && now - cache.at < CACHE_TTL_MS) return cache
  const fallback = () => (cache && now - cache.at < STALE_MAX_MS ? { live: cache.live, at: cache.at, stale: true } : { live: [], at: now, stale: true })
  if (now - lastFailAt < FAIL_BACKOFF_MS) return fallback()
  if (!inflight) {
    inflight = fetchLive(channels)
      .then((live) => {
        cache = { live, at: Date.now() }
        return cache
      })
      .catch(() => {
        lastFailAt = Date.now()
        return null
      })
      .finally(() => {
        inflight = null
      })
  }
  const result = await inflight
  return result || fallback()
}

function send(res, status, body, cacheControl) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', cacheControl || 'no-store, max-age=0')
  res.end(JSON.stringify(body))
}

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    send(res, 405, { ok: false, error: 'Method not allowed' })
    return
  }
  const retryAfter = rateLimited(clientIp(req))
  if (retryAfter) {
    res.setHeader('Retry-After', String(retryAfter))
    send(res, 429, { ok: false, error: 'Too many requests, slow down' })
    return
  }
  let result
  try {
    result = await getLive()
  } catch {
    result = { live: [], at: Date.now(), stale: true }
  }
  const body = { ok: true, live: result.live, checkedAt: new Date(result.at).toISOString() }
  if (result.stale) body.stale = true
  send(res, 200, body, result.stale ? 'public, max-age=15, s-maxage=15' : 'public, max-age=30, s-maxage=30')
}

// Test hooks (not routed by Vercel): swap the roster / reset caches in local tests.
module.exports._setChannelsForTest = (list) => {
  channels = cleanChannels(list)
  cache = null
  inflight = null
  lastFailAt = 0
  rateHits.clear()
}
module.exports._channels = () => channels.slice()
