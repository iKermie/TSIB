'use strict'
// Per-browser StackMarket sessions. The cookie carries a random token; the bank only keeps its hash.
// "r_" tokens are remembered browsers (30 days, sliding). "s_" tokens are short sessions.
const crypto = require('node:crypto')

const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000
const SHORT_MS = 12 * 60 * 60 * 1000
const SLIDE_AFTER_MS = 12 * 60 * 60 * 1000
const MAX_DEVICES = 12

function kindOf(token) {
  if (typeof token !== 'string' || !/^[rs]_[A-Za-z0-9_-]{43}$/.test(token)) return null
  return token[0] === 'r' ? 'remember' : 'short'
}
function hashOf(token) {
  return crypto.createHash('sha256').update('stackmarket-device-v1:' + token).digest('hex')
}
function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}
function devices(secret) {
  return secret && Array.isArray(secret.devices) ? secret.devices : []
}
function find(secret, token, now = Date.now()) {
  const kind = kindOf(token)
  if (!kind || !secret || secret.adminLocked) return null
  const h = hashOf(token)
  let hit = null
  for (const d of devices(secret)) {
    if (d && typeof d.h === 'string' && same(d.h, h) && Number(d.exp) > now && (d.k === 'short' ? 'short' : 'remember') === kind) hit = d
  }
  return hit
}
function bankExists(state, playerId) {
  const a = state && state.accounts && state.accounts[playerId]
  return !!a && typeof a === 'object'
}
// True when this nonce/token is a live session for the player's secret.
function valid(secret, state, playerId, token, now = Date.now()) {
  if (!secret || typeof token !== 'string' || !token) return false
  if (kindOf(token)) return bankExists(state, playerId) && !!find(secret, token, now)
  return !!secret.nonce && same(secret.nonce, token)
}
function prune(secret, now = Date.now()) {
  return devices(secret).filter((d) => d && Number(d.exp) > now)
}
function issue(secret, kind, now = Date.now()) {
  const token = (kind === 'short' ? 's_' : 'r_') + crypto.randomBytes(32).toString('base64url')
  const list = prune(secret, now)
  const row = { h: hashOf(token), at: now, exp: now + (kind === 'short' ? SHORT_MS : REMEMBER_MS) }
  if (kind === 'short') row.k = 'short'
  list.push(row)
  list.sort((a, b) => (a.at || 0) - (b.at || 0))
  secret.devices = list.slice(-MAX_DEVICES)
  return token
}
function revoke(secret, token) {
  if (!secret || !kindOf(token)) return false
  const h = hashOf(token)
  const before = devices(secret)
  const after = before.filter((d) => !d || !same(d.h, h))
  if (after.length) secret.devices = after
  else delete secret.devices
  return after.length !== before.length
}
function revokeAll(secret) {
  if (secret) delete secret.devices
}
function slideDue(row, now = Date.now()) {
  return !!row && row.k !== 'short' && row.exp - now <= REMEMBER_MS - SLIDE_AFTER_MS
}
function slide(row, now = Date.now()) {
  row.exp = now + REMEMBER_MS
  row.at = now
}
module.exports = { REMEMBER_MS, SHORT_MS, SLIDE_AFTER_MS, kindOf, hashOf, find, valid, issue, revoke, revokeAll, slideDue, slide }
