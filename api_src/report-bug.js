const crypto = require("node:crypto");

const MAX_DESCRIPTION = 2000
const MAX_REPORTER = 60
const MAX_TAB = 60
const MAX_URL = 500
const MAX_VIEWPORT = 40
const MAX_TIMESTAMP = 40
const MAX_BODY_BYTES = 64 * 1024
const RATE_LIMIT_MAX = 5
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const WEBHOOK_TIMEOUT_MS = 5000
const ALLOWED_URL_HOSTS = new Set(['thestackisback.com', 'www.thestackisback.com'])
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/

// Per-IP sliding window (in-memory per warm function instance; the edge firewall rule is the global limit).
const rateHits = new Map()

// Client IP for rate limiting. Prefer headers Vercel's edge sets itself (x-real-ip,
// x-vercel-forwarded-for); only fall back to the RIGHTMOST X-Forwarded-For hop (the one appended
// by the trusted proxy), never the client-controlled leftmost entry. The same path is also covered
// by the project's Vercel Firewall rate-limit rule at the edge.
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
  return valid(pick('x-real-ip'))
    || valid(lastHop(pick('x-vercel-forwarded-for')))
    || valid(lastHop(pick('x-forwarded-for')))
    || valid((req.socket && req.socket.remoteAddress) || '')
    || 'unknown'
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

function clip(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function validReportUrl(value) {
  if (!value) return true
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:') return false
  if (!ALLOWED_URL_HOSTS.has(parsed.hostname.toLowerCase())) return false
  if (parsed.username || parsed.password || parsed.port) return false
  return true
}

function validIsoTimestamp(value) {
  if (!ISO_TIMESTAMP_RE.test(value)) return false
  return !Number.isNaN(Date.parse(value))
}

function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

async function readJson(req) {
  const declared = Number(req.headers && req.headers['content-length'])
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new Error('too large')
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body)) > MAX_BODY_BYTES) throw new Error('too large')
    return req.body
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    if (Buffer.byteLength(req.body) > MAX_BODY_BYTES) throw new Error('too large')
    return JSON.parse(req.body)
  }
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_BODY_BYTES) throw new Error('too large')
    return req.body.length ? JSON.parse(req.body.toString('utf8')) : {}
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new Error('too large')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }
  if (req.method !== 'POST') {
    send(res, 405, { ok: false, error: 'Method not allowed' })
    return
  }

  const retryAfter = rateLimited(clientIp(req))
  if (retryAfter) {
    res.setHeader('Retry-After', String(retryAfter))
    send(res, 429, { ok: false, error: 'Too many bug reports, try again later' })
    return
  }

  let body
  try {
    body = await readJson(req)
  } catch (err) {
    if (err && err.message === 'too large') send(res, 413, { ok: false, error: 'Payload too large' })
    else send(res, 400, { ok: false, error: 'Invalid JSON' })
    return
  }
  if (!body || typeof body !== 'object') body = {}

  const description = clip(body.description, MAX_DESCRIPTION)
  if (!description) {
    send(res, 400, { ok: false, error: 'Description is required' })
    return
  }

  const reporter = clip(body.reporter, MAX_REPORTER) || 'Anonymous'
  const tab = clip(body.tab, MAX_TAB) || 'Home'
  const url = clip(body.url, MAX_URL)
  if (!validReportUrl(url)) {
    send(res, 400, { ok: false, error: 'Invalid URL' })
    return
  }
  const viewport = clip(body.viewport, MAX_VIEWPORT)
  const rawTimestamp = typeof body.timestamp === 'string' ? body.timestamp.trim() : ''
  if (rawTimestamp && (rawTimestamp.length > MAX_TIMESTAMP || !validIsoTimestamp(rawTimestamp))) {
    send(res, 400, { ok: false, error: 'Invalid timestamp' })
    return
  }
  const timestamp = rawTimestamp || new Date().toISOString()

  const webhookUrl = process.env.BUG_WEBHOOK_URL
  const secret = process.env.BUG_WEBHOOK_SECRET
  if (!webhookUrl || !secret) {
    send(res, 502, { ok: false, error: 'Webhook delivery failed' })
    return
  }

  const rawBody = JSON.stringify({
    source: 'thestackisback.com',
    reporter,
    tab,
    description,
    url,
    viewport,
    timestamp,
  })
  const ts = Math.floor(Date.now() / 1000)
  const v1 = crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS)
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Stack-Signature': `t=${ts},v1=${v1}`,
      },
      body: rawBody,
      signal: controller.signal,
    })
    if (!response.ok) {
      send(res, 502, { ok: false, error: 'Webhook delivery failed' })
      return
    }
    send(res, 200, { ok: true })
  } catch {
    send(res, 502, { ok: false, error: 'Webhook delivery failed' })
  } finally {
    clearTimeout(timer)
  }
}
