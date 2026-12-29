// Kermie's Blackjack engine (shared by /api/blackjack preview test mode and the production bank actions).
// Pure game logic: callers own balances, persistence and randomness.
// Cards: { r: 1..13 (1 = Ace, 11 = J, 12 = Q, 13 = K), s: 0..3 } — s maps to Izzi's Valorant role suits
// (0 initiator, 1 duelist, 2 controller, 3 sentinel) so the same card faces render.
'use strict'

const SUIT_COUNT = 4
const MAX_HANDS = 4
const BLACKJACK_NUM = 3
const BLACKJACK_DEN = 2

function freshDeck(rand) {
  const deck = []
  for (let s = 0; s < SUIT_COUNT; s++) for (let r = 1; r <= 13; r++) deck.push({ r, s })
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rand(i + 1)
    const t = deck[i]
    deck[i] = deck[j]
    deck[j] = t
  }
  return deck
}

function cardValue(card) {
  if (card.r === 1) return 11
  if (card.r >= 10) return 10
  return card.r
}

function handValue(cards) {
  let total = 0
  let aces = 0
  for (const c of cards) {
    total += cardValue(c)
    if (c.r === 1) aces++
  }
  let soft = aces > 0
  while (total > 21 && aces > 0) {
    total -= 10
    aces--
  }
  if (aces === 0) soft = false
  return { total, soft }
}

function isNatural(hand) {
  return !hand.fromSplit && hand.cards.length === 2 && handValue(hand.cards).total === 21
}

function isPair(cards) {
  return cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1])
}

// Rigged first game for Kermie: player gets Ace + King (natural blackjack), dealer gets a
// non-blackjack hand (9 up, 7 hole). Deal order is player, dealer, player, dealer.
function riggedDeck(rand) {
  const base = freshDeck(rand)
  const take = (pred) => {
    const i = base.findIndex(pred)
    return base.splice(i, 1)[0]
  }
  const ace = take((c) => c.r === 1)
  const king = take((c) => c.r === 13)
  const nine = take((c) => c.r === 9)
  const seven = take((c) => c.r === 7)
  return [ace, nine, king, seven, ...base]
}

function draw(game) {
  if (game.next >= game.deck.length) {
    // Should never happen with one deck and at most a few hands; reshuffle defensively.
    game.deck = game.deck.concat(freshDeck(game.rand || ((n) => Math.floor(Math.random() * n))))
  }
  return game.deck[game.next++]
}

function newHand(bet, fromSplit, splitAce) {
  return { cards: [], bet, fromSplit: !!fromSplit, splitAce: !!splitAce, done: false, doubled: false, outcome: null, payout: 0 }
}

// Starts a round. Caller has already checked the balance covers bet.
// Returns the game object (server-side, includes deck).
function startGame({ bet, rig, rand }) {
  const deck = rig ? riggedDeck(rand) : freshDeck(rand)
  const game = {
    deck,
    next: 0,
    bet,
    rigged: !!rig,
    dealer: [],
    hands: [newHand(bet, false, false)],
    active: 0,
    phase: 'player',
    startedAt: new Date().toISOString(),
  }
  const h = game.hands[0]
  h.cards.push(draw(game))
  game.dealer.push(draw(game))
  h.cards.push(draw(game))
  game.dealer.push(draw(game))
  // Always offer insurance on an Ace up card, before peeking, so the prompt reveals nothing.
  if (game.dealer[0].r === 1) {
    game.phase = 'insurance'
    game.insurance = { cost: Math.floor(bet / 2), decision: null, bet: 0, payout: 0, result: null }
    return game
  }
  const playerBJ = isNatural(h)
  const dealerBJ = handValue(game.dealer).total === 21
  if (playerBJ || dealerBJ) finishRound(game)
  return game
}

function activeHand(game) {
  return game.hands[game.active]
}

function advance(game) {
  for (let i = game.active + 1; i < game.hands.length; i++) {
    if (!game.hands[i].done) {
      game.active = i
      return
    }
  }
  // all hands finished: dealer plays if any hand is still alive
  const alive = game.hands.some((h) => handValue(h.cards).total <= 21)
  if (alive) playDealer(game)
  finishRound(game)
}

function playDealer(game) {
  // Dealer stands on all 17s, including soft 17.
  while (handValue(game.dealer).total < 17) game.dealer.push(draw(game))
}

function finishRound(game) {
  game.phase = 'done'
  const dealer = handValue(game.dealer).total
  const dealerBJ = game.dealer.length === 2 && dealer === 21
  for (const h of game.hands) {
    const v = handValue(h.cards).total
    const natural = isNatural(h)
    if (v > 21) {
      h.outcome = 'bust'
      h.payout = 0
    } else if (natural && dealerBJ) {
      h.outcome = 'push'
      h.payout = h.bet
    } else if (natural) {
      h.outcome = 'blackjack'
      h.payout = h.bet + Math.floor((h.bet * BLACKJACK_NUM) / BLACKJACK_DEN)
    } else if (dealerBJ) {
      h.outcome = 'lose'
      h.payout = 0
    } else if (dealer > 21) {
      h.outcome = 'win'
      h.payout = h.bet * 2
    } else if (v > dealer) {
      h.outcome = 'win'
      h.payout = h.bet * 2
    } else if (v === dealer) {
      h.outcome = 'push'
      h.payout = h.bet
    } else {
      h.outcome = 'lose'
      h.payout = 0
    }
  }
  game.totalBet = game.hands.reduce((s, h) => s + h.bet, 0)
  game.totalPayout = game.hands.reduce((s, h) => s + h.payout, 0)
  if (game.insurance && game.insurance.decision) {
    game.totalBet += game.insurance.bet
    game.totalPayout += game.insurance.payout
  }
  game.net = game.totalPayout - game.totalBet
  game.finishedAt = new Date().toISOString()
}

function canDouble(game, balance) {
  if (!game || game.phase !== 'player') return false
  const h = activeHand(game)
  return !!h && !h.done && h.cards.length === 2 && !h.splitAce && balance >= h.bet
}

function canSplit(game, balance) {
  if (!game || game.phase !== 'player') return false
  const h = activeHand(game)
  return !!h && !h.done && isPair(h.cards) && !h.splitAce && game.hands.length < MAX_HANDS && balance >= h.bet
}

// Applies an action. balance = chips available beyond what is already staked.
// Returns { ok, error, extra } where extra is the additional stake taken (double/split).
function applyAction(game, action, balance) {
  if (game && game.phase === 'insurance') {
    if (action !== 'insure' && action !== 'decline_insurance') return { ok: false, error: 'Decide on insurance first.' }
    const ins = game.insurance
    let extra = 0
    if (action === 'insure') {
      if (balance < ins.cost) return { ok: false, error: 'Not enough Stack Cash for insurance.' }
      extra = ins.cost
      ins.decision = 'yes'
      ins.bet = extra
    } else {
      ins.decision = 'no'
    }
    // Peek only after the insurance decision.
    const dealerBJ = handValue(game.dealer).total === 21
    if (ins.decision === 'yes') {
      ins.payout = dealerBJ ? ins.bet * 3 : 0
      ins.result = dealerBJ ? 'won' : 'lost'
    }
    if (dealerBJ || isNatural(game.hands[0])) finishRound(game)
    else game.phase = 'player'
    return { ok: true, extra }
  }
  if (!game || game.phase !== 'player') return { ok: false, error: 'No hand in play. Deal first.' }
  const h = activeHand(game)
  if (!h || h.done) return { ok: false, error: 'No hand in play.' }
  if (action === 'hit') {
    h.cards.push(draw(game))
    const v = handValue(h.cards).total
    if (v >= 21) {
      h.done = true
      advance(game)
    }
    return { ok: true, extra: 0 }
  }
  if (action === 'stand') {
    h.done = true
    advance(game)
    return { ok: true, extra: 0 }
  }
  if (action === 'double') {
    if (h.cards.length !== 2 || h.splitAce) return { ok: false, error: 'Double down is only allowed on your first two cards.' }
    if (balance < h.bet) return { ok: false, error: 'Not enough Stack Cash to double down.' }
    h.bet *= 2
    h.doubled = true
    h.cards.push(draw(game))
    h.done = true
    advance(game)
    return { ok: true, extra: h.bet / 2 }
  }
  if (action === 'split') {
    if (!isPair(h.cards) || h.splitAce) return { ok: false, error: 'You can only split a pair.' }
    if (game.hands.length >= MAX_HANDS) return { ok: false, error: 'Up to 4 hands per round.' }
    if (balance < h.bet) return { ok: false, error: 'Not enough Stack Cash to split.' }
    const aces = h.cards[0].r === 1
    const moved = h.cards.pop()
    const nh = newHand(h.bet, true, aces)
    h.fromSplit = true
    h.splitAce = aces
    nh.cards.push(moved)
    h.cards.push(draw(game))
    nh.cards.push(draw(game))
    game.hands.splice(game.active + 1, 0, nh)
    if (aces) {
      // Split aces get one card each and stand.
      h.done = true
      nh.done = true
      advance(game)
    } else {
      if (handValue(h.cards).total === 21) {
        h.done = true
        advance(game)
      }
    }
    return { ok: true, extra: nh.bet }
  }
  return { ok: false, error: 'Unknown action' }
}

// Public view: hides the deck and the dealer hole card while the round is in play.
function publicGame(game, balance) {
  if (!game) return null
  const done = game.phase === 'done'
  const dealerCards = done ? game.dealer : [game.dealer[0], null]
  const dealerShown = done ? game.dealer : [game.dealer[0]]
  return {
    phase: game.phase,
    bet: game.bet,
    insurance: game.insurance ? { ...game.insurance, canTake: game.phase === 'insurance' && balance >= game.insurance.cost } : null,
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
      payout: h.payout,
    })),
    active: game.phase === 'player' ? game.active : -1,
    canHit: game.phase === 'player',
    canStand: game.phase === 'player',
    canDouble: canDouble(game, balance),
    canSplit: canSplit(game, balance),
    totalBet: done ? game.totalBet : game.hands.reduce((s, h) => s + h.bet, 0) + (game.insurance ? game.insurance.bet : 0),
    totalPayout: done ? game.totalPayout : null,
    net: done ? game.net : null,
  }
}


const LB_NAMES = { kermie: 'Kermie', mattio: 'Mattio', chin: 'Chin', ian: 'Ian', 'coach-sully': 'Coach Sully', ryan: 'Ryan', norm: 'Norm', kirsten: 'Kirsten', doof: 'Doof', izzi: 'Izzi' }
function lbKnown(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(LB_NAMES, id) }
function lbNum(v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0 }
function sortLbPayouts(rows) {
  return rows.sort((a, b) => b.payout - a.payout || b.net - a.net || String(b.at).localeCompare(String(a.at)))
}

// Every settled round counts the same way, including Kermie's first one.
function recordLeaderboard(store, playerId, game, at) {
  if (!lbKnown(playerId)) return
  if (!store.leaderboard || typeof store.leaderboard !== 'object') store.leaderboard = {}
  if (!Array.isArray(store.biggestPayouts)) store.biggestPayouts = []
  const row = store.leaderboard[playerId] || (store.leaderboard[playerId] = { net: 0, hands: 0, rounds: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, wagered: 0, biggestWin: 0, lastPlayedAt: null })
  row.rounds += 1
  row.hands += game.hands.length
  row.wagered += game.totalBet
  row.net += game.net
  for (const h of game.hands) {
    if (h.outcome === 'win' || h.outcome === 'blackjack') row.wins++
    else if (h.outcome === 'push') row.pushes++
    else row.losses++
    if (h.outcome === 'blackjack') row.blackjacks++
  }
  // A hidden-payout rigged hand still counts for net, hands, wins and blackjacks.
  if (game.net > row.biggestWin && !game.hidePayout) row.biggestWin = game.net
  row.lastPlayedAt = at
  if (game.net > 0 && !game.hidePayout) {
    store.biggestPayouts.push({ playerId, payout: game.totalPayout, wagered: game.totalBet, net: game.net, blackjack: game.hands.some((h) => h.outcome === 'blackjack'), at })
    store.biggestPayouts = sortLbPayouts(store.biggestPayouts).slice(0, 5)
  }
}

function publicLeaderboard(store) {
  const lb = store && store.leaderboard && typeof store.leaderboard === 'object' ? store.leaderboard : {}
  const leaderboard = Object.keys(lb).filter(lbKnown).map((id) => {
    const r = lb[id] || {}
    return { playerId: id, name: LB_NAMES[id], net: lbNum(r.net), hands: lbNum(r.hands), rounds: lbNum(r.rounds), wins: lbNum(r.wins), losses: lbNum(r.losses), pushes: lbNum(r.pushes), blackjacks: lbNum(r.blackjacks), wagered: lbNum(r.wagered), biggestWin: lbNum(r.biggestWin) }
  }).sort((a, b) => b.net - a.net || b.biggestWin - a.biggestWin || b.hands - a.hands || a.playerId.localeCompare(b.playerId))
  const biggestPayouts = sortLbPayouts((store && Array.isArray(store.biggestPayouts) ? store.biggestPayouts : []).filter((r) => r && lbKnown(r.playerId)).map((r) => ({
    playerId: r.playerId, name: LB_NAMES[r.playerId], payout: lbNum(r.payout), wagered: lbNum(r.wagered), net: lbNum(r.net), blackjack: !!r.blackjack, at: typeof r.at === 'string' ? r.at : null,
  }))).slice(0, 5)
  return { leaderboard, biggestPayouts }
}
module.exports = { freshDeck, riggedDeck, handValue, cardValue, startGame, applyAction, publicGame, canDouble, canSplit, isNatural, MAX_HANDS, recordLeaderboard, publicLeaderboard, LB_NAMES }
