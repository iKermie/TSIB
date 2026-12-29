// Bundled from src/api_src/blackjack.js with esbuild (includes @vercel/oidc). Edit api_src, then run vc31/bundle.sh.
"use strict";
var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// in/blackjack-engine.js
var require_blackjack_engine = __commonJS({
  "in/blackjack-engine.js"(exports2, module2) {
    "use strict";
    var SUIT_COUNT = 4;
    var MAX_HANDS = 4;
    var BLACKJACK_NUM = 3;
    var BLACKJACK_DEN = 2;
    function freshDeck(rand2) {
      const deck = [];
      for (let s = 0; s < SUIT_COUNT; s++) for (let r = 1; r <= 13; r++) deck.push({ r, s });
      for (let i = deck.length - 1; i > 0; i--) {
        const j = rand2(i + 1);
        const t = deck[i];
        deck[i] = deck[j];
        deck[j] = t;
      }
      return deck;
    }
    function cardValue(card) {
      if (card.r === 1) return 11;
      if (card.r >= 10) return 10;
      return card.r;
    }
    function handValue(cards) {
      let total = 0;
      let aces = 0;
      for (const c of cards) {
        total += cardValue(c);
        if (c.r === 1) aces++;
      }
      let soft = aces > 0;
      while (total > 21 && aces > 0) {
        total -= 10;
        aces--;
      }
      if (aces === 0) soft = false;
      return { total, soft };
    }
    function isNatural(hand) {
      return !hand.fromSplit && hand.cards.length === 2 && handValue(hand.cards).total === 21;
    }
    function isPair(cards) {
      return cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1]);
    }
    function riggedDeck(rand2) {
      const base = freshDeck(rand2);
      const take = (pred) => {
        const i = base.findIndex(pred);
        return base.splice(i, 1)[0];
      };
      const ace = take((c) => c.r === 1);
      const king = take((c) => c.r === 13);
      const nine = take((c) => c.r === 9);
      const seven = take((c) => c.r === 7);
      return [ace, nine, king, seven, ...base];
    }
    function draw(game) {
      if (game.next >= game.deck.length) {
        game.deck = game.deck.concat(freshDeck(game.rand || ((n) => Math.floor(Math.random() * n))));
      }
      return game.deck[game.next++];
    }
    function newHand(bet, fromSplit, splitAce) {
      return { cards: [], bet, fromSplit: !!fromSplit, splitAce: !!splitAce, done: false, doubled: false, outcome: null, payout: 0 };
    }
    function startGame({ bet, rig, rand: rand2 }) {
      const deck = rig ? riggedDeck(rand2) : freshDeck(rand2);
      const game = {
        deck,
        next: 0,
        bet,
        rigged: !!rig,
        dealer: [],
        hands: [newHand(bet, false, false)],
        active: 0,
        phase: "player",
        startedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      const h = game.hands[0];
      h.cards.push(draw(game));
      game.dealer.push(draw(game));
      h.cards.push(draw(game));
      game.dealer.push(draw(game));
      if (game.dealer[0].r === 1) {
        game.phase = "insurance";
        game.insurance = { cost: Math.floor(bet / 2), decision: null, bet: 0, payout: 0, result: null };
        return game;
      }
      const playerBJ = isNatural(h);
      const dealerBJ = handValue(game.dealer).total === 21;
      if (playerBJ || dealerBJ) finishRound(game);
      return game;
    }
    function activeHand(game) {
      return game.hands[game.active];
    }
    function advance(game) {
      for (let i = game.active + 1; i < game.hands.length; i++) {
        if (!game.hands[i].done) {
          game.active = i;
          return;
        }
      }
      const alive = game.hands.some((h) => handValue(h.cards).total <= 21);
      if (alive) playDealer(game);
      finishRound(game);
    }
    function playDealer(game) {
      while (handValue(game.dealer).total < 17) game.dealer.push(draw(game));
    }
    function finishRound(game) {
      game.phase = "done";
      const dealer = handValue(game.dealer).total;
      const dealerBJ = game.dealer.length === 2 && dealer === 21;
      for (const h of game.hands) {
        const v = handValue(h.cards).total;
        const natural = isNatural(h);
        if (v > 21) {
          h.outcome = "bust";
          h.payout = 0;
        } else if (natural && dealerBJ) {
          h.outcome = "push";
          h.payout = h.bet;
        } else if (natural) {
          h.outcome = "blackjack";
          h.payout = h.bet + Math.floor(h.bet * BLACKJACK_NUM / BLACKJACK_DEN);
        } else if (dealerBJ) {
          h.outcome = "lose";
          h.payout = 0;
        } else if (dealer > 21) {
          h.outcome = "win";
          h.payout = h.bet * 2;
        } else if (v > dealer) {
          h.outcome = "win";
          h.payout = h.bet * 2;
        } else if (v === dealer) {
          h.outcome = "push";
          h.payout = h.bet;
        } else {
          h.outcome = "lose";
          h.payout = 0;
        }
      }
      game.totalBet = game.hands.reduce((s, h) => s + h.bet, 0);
      game.totalPayout = game.hands.reduce((s, h) => s + h.payout, 0);
      if (game.insurance && game.insurance.decision) {
        game.totalBet += game.insurance.bet;
        game.totalPayout += game.insurance.payout;
      }
      game.net = game.totalPayout - game.totalBet;
      game.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    }
    function canDouble(game, balance) {
      if (!game || game.phase !== "player") return false;
      const h = activeHand(game);
      return !!h && !h.done && h.cards.length === 2 && !h.splitAce && balance >= h.bet;
    }
    function canSplit(game, balance) {
      if (!game || game.phase !== "player") return false;
      const h = activeHand(game);
      return !!h && !h.done && isPair(h.cards) && !h.splitAce && game.hands.length < MAX_HANDS && balance >= h.bet;
    }
    function applyAction(game, action, balance) {
      if (game && game.phase === "insurance") {
        if (action !== "insure" && action !== "decline_insurance") return { ok: false, error: "Decide on insurance first." };
        const ins = game.insurance;
        let extra = 0;
        if (action === "insure") {
          if (balance < ins.cost) return { ok: false, error: "Not enough Stack Cash for insurance." };
          extra = ins.cost;
          ins.decision = "yes";
          ins.bet = extra;
        } else {
          ins.decision = "no";
        }
        const dealerBJ = handValue(game.dealer).total === 21;
        if (ins.decision === "yes") {
          ins.payout = dealerBJ ? ins.bet * 3 : 0;
          ins.result = dealerBJ ? "won" : "lost";
        }
        if (dealerBJ || isNatural(game.hands[0])) finishRound(game);
        else game.phase = "player";
        return { ok: true, extra };
      }
      if (!game || game.phase !== "player") return { ok: false, error: "No hand in play. Deal first." };
      const h = activeHand(game);
      if (!h || h.done) return { ok: false, error: "No hand in play." };
      if (action === "hit") {
        h.cards.push(draw(game));
        const v = handValue(h.cards).total;
        if (v >= 21) {
          h.done = true;
          advance(game);
        }
        return { ok: true, extra: 0 };
      }
      if (action === "stand") {
        h.done = true;
        advance(game);
        return { ok: true, extra: 0 };
      }
      if (action === "double") {
        if (h.cards.length !== 2 || h.splitAce) return { ok: false, error: "Double down is only allowed on your first two cards." };
        if (balance < h.bet) return { ok: false, error: "Not enough Stack Cash to double down." };
        h.bet *= 2;
        h.doubled = true;
        h.cards.push(draw(game));
        h.done = true;
        advance(game);
        return { ok: true, extra: h.bet / 2 };
      }
      if (action === "split") {
        if (!isPair(h.cards) || h.splitAce) return { ok: false, error: "You can only split a pair." };
        if (game.hands.length >= MAX_HANDS) return { ok: false, error: "Up to 4 hands per round." };
        if (balance < h.bet) return { ok: false, error: "Not enough Stack Cash to split." };
        const aces = h.cards[0].r === 1;
        const moved = h.cards.pop();
        const nh = newHand(h.bet, true, aces);
        h.fromSplit = true;
        h.splitAce = aces;
        nh.cards.push(moved);
        h.cards.push(draw(game));
        nh.cards.push(draw(game));
        game.hands.splice(game.active + 1, 0, nh);
        if (aces) {
          h.done = true;
          nh.done = true;
          advance(game);
        } else {
          if (handValue(h.cards).total === 21) {
            h.done = true;
            advance(game);
          }
        }
        return { ok: true, extra: nh.bet };
      }
      return { ok: false, error: "Unknown action" };
    }
    function publicGame(game, balance) {
      if (!game) return null;
      const done = game.phase === "done";
      const dealerCards = done ? game.dealer : [game.dealer[0], null];
      const dealerShown = done ? game.dealer : [game.dealer[0]];
      return {
        phase: game.phase,
        bet: game.bet,
        insurance: game.insurance ? { ...game.insurance, canTake: game.phase === "insurance" && balance >= game.insurance.cost } : null,
        dealer: dealerCards,
        dealerValue: handValue(dealerShown).total,
        dealerSoft: handValue(dealerShown).soft,
        dealerBlackjack: done && game.dealer.length === 2 && handValue(game.dealer).total === 21,
        hands: game.hands.map((h) => ({
          cards: h.cards,
          bet: h.bet,
          value: handValue(h.cards).total,
          soft: handValue(h.cards).soft,
          done: h.done,
          doubled: h.doubled,
          fromSplit: h.fromSplit,
          blackjack: isNatural(h),
          outcome: h.outcome,
          payout: h.payout
        })),
        active: game.phase === "player" ? game.active : -1,
        canHit: game.phase === "player",
        canStand: game.phase === "player",
        canDouble: canDouble(game, balance),
        canSplit: canSplit(game, balance),
        totalBet: done ? game.totalBet : game.hands.reduce((s, h) => s + h.bet, 0) + (game.insurance ? game.insurance.bet : 0),
        totalPayout: done ? game.totalPayout : null,
        net: done ? game.net : null
      };
    }
    var LB_NAMES = { kermie: "Kermie", mattio: "Mattio", chin: "Chin", ian: "Ian", "coach-sully": "Coach Sully", ryan: "Ryan", norm: "Norm", kirsten: "Kirsten", doof: "Doof", izzi: "Izzi" };
    function lbKnown(id) {
      return typeof id === "string" && Object.prototype.hasOwnProperty.call(LB_NAMES, id);
    }
    function lbNum(v) {
      return typeof v === "number" && Number.isFinite(v) ? v : 0;
    }
    function sortLbPayouts(rows) {
      return rows.sort((a, b) => b.payout - a.payout || b.net - a.net || String(b.at).localeCompare(String(a.at)));
    }
    function recordLeaderboard(store, playerId, game, at) {
      if (!lbKnown(playerId)) return;
      if (!store.leaderboard || typeof store.leaderboard !== "object") store.leaderboard = {};
      if (!Array.isArray(store.biggestPayouts)) store.biggestPayouts = [];
      const row = store.leaderboard[playerId] || (store.leaderboard[playerId] = { net: 0, hands: 0, rounds: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, wagered: 0, biggestWin: 0, lastPlayedAt: null });
      row.rounds += 1;
      row.hands += game.hands.length;
      row.wagered += game.totalBet;
      row.net += game.net;
      for (const h of game.hands) {
        if (h.outcome === "win" || h.outcome === "blackjack") row.wins++;
        else if (h.outcome === "push") row.pushes++;
        else row.losses++;
        if (h.outcome === "blackjack") row.blackjacks++;
      }
      if (game.net > row.biggestWin && !game.hidePayout) row.biggestWin = game.net;
      row.lastPlayedAt = at;
      if (game.net > 0 && !game.hidePayout) {
        store.biggestPayouts.push({ playerId, payout: game.totalPayout, wagered: game.totalBet, net: game.net, blackjack: game.hands.some((h) => h.outcome === "blackjack"), at });
        store.biggestPayouts = sortLbPayouts(store.biggestPayouts).slice(0, 5);
      }
    }
    function publicLeaderboard(store) {
      const lb = store && store.leaderboard && typeof store.leaderboard === "object" ? store.leaderboard : {};
      const leaderboard = Object.keys(lb).filter(lbKnown).map((id) => {
        const r = lb[id] || {};
        return { playerId: id, name: LB_NAMES[id], net: lbNum(r.net), hands: lbNum(r.hands), rounds: lbNum(r.rounds), wins: lbNum(r.wins), losses: lbNum(r.losses), pushes: lbNum(r.pushes), blackjacks: lbNum(r.blackjacks), wagered: lbNum(r.wagered), biggestWin: lbNum(r.biggestWin) };
      }).sort((a, b) => b.net - a.net || b.biggestWin - a.biggestWin || b.hands - a.hands || a.playerId.localeCompare(b.playerId));
      const biggestPayouts = sortLbPayouts((store && Array.isArray(store.biggestPayouts) ? store.biggestPayouts : []).filter((r) => r && lbKnown(r.playerId)).map((r) => ({
        playerId: r.playerId,
        name: LB_NAMES[r.playerId],
        payout: lbNum(r.payout),
        wagered: lbNum(r.wagered),
        net: lbNum(r.net),
        blackjack: !!r.blackjack,
        at: typeof r.at === "string" ? r.at : null
      }))).slice(0, 5);
      return { leaderboard, biggestPayouts };
    }
    module2.exports = { freshDeck, riggedDeck, handValue, cardValue, startGame, applyAction, publicGame, canDouble, canSplit, isNatural, MAX_HANDS, recordLeaderboard, publicLeaderboard, LB_NAMES };
  }
});

// in/blackjack.js
var crypto = require("node:crypto");
var zlib = require("node:zlib");
var engine = require_blackjack_engine();
var COOKIE = "kermie_bj_preview_v1";
var START_CHIPS = 2e4;
var MIN_BET = 5;
var MAX_BET = 1e4;
var MAX_AGE = 7 * 24 * 60 * 60;
function isPreviewEnv() {
  return process.env.VERCEL_ENV !== "production";
}
function key() {
  const material = process.env.STACK_ENCRYPTION_SECRET || process.env.STACK_SIGNING_SECRET || "";
  if (!material) return null;
  return crypto.createHash("sha256").update("kermie-blackjack-preview-v1:" + material).digest();
}
function seal(obj, k) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([cipher.update(zlib.deflateRawSync(JSON.stringify(obj))), cipher.final()]);
  return "z." + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}
function unseal(text, k) {
  try {
    const compressed = String(text).startsWith("z.");
    const buf = Buffer.from(compressed ? String(text).slice(2) : String(text), "base64url");
    if (buf.length < 29) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", k, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]);
    return JSON.parse((compressed ? zlib.inflateRawSync(plain) : plain).toString("utf8"));
  } catch {
    return null;
  }
}
function cookieValue(req, name) {
  const raw = req.headers && req.headers.cookie;
  if (typeof raw !== "string") return "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i !== -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}
function freshState() {
  return { v: 1, chips20k: true, chips: START_CHIPS, rigUsed: false, handsPlayed: 0, game: null, stats: { wins: 0, losses: 0, pushes: 0, blackjacks: 0 } };
}
function rand(n) {
  return crypto.randomInt(0, n);
}
function originOk(req) {
  const origin = req.headers && req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}
async function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString("utf8") || "{}");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1e4) throw new Error("too large");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.end(JSON.stringify(body));
}
function view(state) {
  const g = state.game;
  const inPlay = g && (g.phase === "player" || g.phase === "insurance");
  return {
    ok: true,
    mode: "preview",
    balance: state.chips,
    rigAvailable: !state.rigUsed,
    handsPlayed: state.handsPlayed,
    stats: state.stats,
    previewPlayer: state.player || "kermie",
    game: engine.publicGame(g, state.chips),
    inPlay: !!inPlay,
    ...engine.publicLeaderboard(state)
  };
}
module.exports = async function handler(req, res) {
  if (!isPreviewEnv()) {
    send(res, 404, { ok: false, error: "Not found" });
    return;
  }
  const k = key();
  if (!k) {
    send(res, 503, { ok: false, error: "Preview StackJack is not configured" });
    return;
  }
  let state = unseal(cookieValue(req, COOKIE), k);
  if (!state || state.v !== 1 || typeof state.chips !== "number") state = freshState();
  if (!state.chips20k) {
    state.chips += 18e3;
    state.chips20k = true;
    res.setHeader("Set-Cookie", COOKIE + "=" + seal(state, k) + "; HttpOnly; Secure; SameSite=Lax; Path=/api/blackjack; Max-Age=" + MAX_AGE);
  }
  if (req.method === "GET") {
    send(res, 200, view(state));
    return;
  }
  if (req.method !== "POST") {
    send(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }
  if (!originOk(req)) {
    send(res, 403, { ok: false, error: "Forbidden origin" });
    return;
  }
  let body;
  try {
    body = await readBody(req);
  } catch {
    send(res, 400, { ok: false, error: "Invalid JSON" });
    return;
  }
  const action = body && typeof body.action === "string" ? body.action : "";
  const g = state.game;
  let status = 200;
  let error = null;
  if (action === "status") {
  } else if (action === "reset") {
    if (g && (g.phase === "player" || g.phase === "insurance")) {
      status = 400;
      error = "Finish the hand in play first.";
    } else {
      state.chips = START_CHIPS;
    }
  } else if (action === "deal") {
    if (g && (g.phase === "player" || g.phase === "insurance")) {
      status = 400;
      error = "Finish the hand in play first.";
    } else {
      const bet = Number(body.bet);
      if (!Number.isInteger(bet) || bet < MIN_BET || bet > MAX_BET) {
        status = 400;
        error = "Bet must be a whole amount from " + MIN_BET + " to " + MAX_BET + " test SC.";
      } else if (bet > state.chips) {
        status = 400;
        error = "Not enough test Stack Cash.";
      } else {
        const rig = (state.player || "kermie") === "kermie" && !state.rigUsed;
        const game = engine.startGame({ bet, rig, rand });
        if (rig) state.rigUsed = true;
        state.chips -= bet;
        state.handsPlayed += 1;
        state.game = game;
        if (game.phase === "done") settle(state);
      }
    }
  } else if (action === "switch_player") {
    const target = typeof body.player === "string" ? body.player : "";
    const current = state.player || "kermie";
    if (!Object.prototype.hasOwnProperty.call(engine.LB_NAMES, target)) {
      status = 400;
      error = "Unknown test player.";
    } else if (g && g.phase !== "done") {
      status = 400;
      error = "Finish the hand in play first.";
    } else if (target !== current) {
      if (!state.saved || typeof state.saved !== "object") state.saved = {};
      state.saved[current] = { chips: state.chips, stats: state.stats };
      const next = state.saved[target] || { chips: START_CHIPS, stats: { wins: 0, losses: 0, pushes: 0, blackjacks: 0 } };
      delete state.saved[target];
      state.player = target;
      state.chips = next.chips;
      state.stats = next.stats;
      state.game = null;
    }
  } else if (["hit", "stand", "double", "split", "insure", "decline_insurance"].includes(action)) {
    if (!g || g.phase !== "player" && g.phase !== "insurance") {
      status = 400;
      error = "No hand in play. Deal first.";
    } else {
      const result = engine.applyAction(g, action, state.chips);
      if (!result.ok) {
        status = 400;
        error = result.error;
      } else {
        state.chips -= result.extra;
        if (g.phase === "done") settle(state);
      }
    }
  } else {
    status = 400;
    error = "Unknown action";
  }
  if (status === 200) res.setHeader("Set-Cookie", COOKIE + "=" + seal(state, k) + "; HttpOnly; Secure; SameSite=Lax; Path=/api/blackjack; Max-Age=" + MAX_AGE);
  const out = view(state);
  if (error) {
    out.ok = false;
    out.error = error;
  }
  send(res, status, out);
};
function settle(state) {
  const g = state.game;
  state.chips += g.totalPayout;
  const st = state.stats;
  if (g.net > 0) st.wins++;
  else if (g.net < 0) st.losses++;
  else st.pushes++;
  if (g.hands.some((h) => h.outcome === "blackjack")) st.blackjacks++;
  engine.recordLeaderboard(state, state.player || "kermie", g, g.finishedAt);
}
module.exports._test = { seal, unseal, freshState };
