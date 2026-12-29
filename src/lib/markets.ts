import { stack } from '../data'
import { WEEKLY_DROPS } from '../data/weeklyRankings'

export interface MarketDef {
  id: string
  page: 0 | 1 | 2 | 3 | 4 | 5
  title: string
  detail: string
  sides: string[]
  openPct?: Record<string, number>
  line: string
  leader: string | null
  future?: boolean
  closesAt: string
  deadlineTier: 'weekly' | 'milestone' | 'act6' | 'flash'
  deadlineLabel: string
  /** One-session Flash Bet (page 0): shown in the TONIGHT'S FLASH BETS section, not the pager. */
  flash?: { badge: string; context: string; resolution: string }
}

const WEEKLY_DEADLINE = {
  closesAt: '2027-01-03T23:59:59-05:00',
  deadlineTier: 'weekly' as const,
  deadlineLabel: 'Closes Sun Jan 3 · 11:59 PM ET',
}
const MILESTONE_DEADLINE = {
  closesAt: '2027-01-03T23:59:59-05:00',
  deadlineTier: 'milestone' as const,
  deadlineLabel: 'Closes Jan 3 · or on trigger',
}
const ACT6_DEADLINE = {
  closesAt: '2027-01-05T23:59:59-05:00',
  deadlineTier: 'act6' as const,
  deadlineLabel: 'Closes Jan 5 · End of Act 6',
}
const MILESTONE_IDS = new Set(['nextot', 'kills1000', 'club1000', 'nextot2', 'chin1k'])
// Flash bets locked at 9:55 PM ET Mon Dec 21 — must match FLASH_CLOSE in api_src/stackmarket-bank.js.
const FLASH_DEADLINE = {
  closesAt: '2026-12-22T02:55:00Z',
  deadlineTier: 'flash' as const,
  deadlineLabel: 'Locked 9:55 PM ET · Dec 21',
}
export const FLASH_BADGE = 'FLASH BET · TONIGHT ONLY (Dec 21 Session)'
/** Keep the Flash Bets section on StackMarket this long after lock so results stay visible. */
export const FLASH_SHOW_AFTER_CLOSE_MS = 48 * 60 * 60 * 1000

function deadlineFor(id: string) {
  if (id.startsWith('flash-')) return FLASH_DEADLINE
  if (id === 'weekly1' || id === 'weekly2') return WEEKLY_DEADLINE
  if (MILESTONE_IDS.has(id)) return MILESTONE_DEADLINE
  return ACT6_DEADLINE
}

export function isMarketClosed(market: MarketDef, now = Date.now()) {
  return now > new Date(market.closesAt).getTime()
}

export function formatCountdown(closesAt: string, now = Date.now()) {
  const remaining = new Date(closesAt).getTime() - now
  if (remaining <= 0) return 'Closed'
  const minutes = Math.floor(remaining / 60000)
  const days = Math.floor(minutes / (60 * 24))
  const hours = Math.floor((minutes - days * 60 * 24) / 60)
  const mins = minutes % 60
  if (days > 0) return `${days}d ${hours}h left`
  if (hours > 0) return `${hours}h ${mins}m left`
  return `${Math.max(1, mins)}m left`
}

export const MARKET_PAGES = [
  { page: 1, label: 'Flagship' },
  { page: 2, label: 'Head-to-Head' },
  { page: 3, label: 'Maps & Modes' },
  { page: 4, label: 'Milestones' },
  { page: 5, label: 'Duos & Chaos' },
] as const

function player(name: string) {
  return stack.roster.find((member) => member.name === name)!
}

function mapRow(name: string) {
  return stack.maps.find((row) => row.map === name)!
}

function pairOf(left: string, right: string) {
  return stack.pairs.find((pair) => pair.players.includes(left) && pair.players.includes(right))!
}

function pct(value: number) {
  return `${value.toFixed(1)}%`
}

function record(w: number, l: number, d = 0) {
  return d ? `${w}-${l}-${d}` : `${w}-${l}`
}

function signed(value: number) {
  return `${value > 0 ? '+' : ''}${value}`
}

const kills = stack.roster.reduce((sum, member) => sum + member.act6.kills, 0)
const deaths = stack.roster.reduce((sum, member) => sum + member.act6.deaths, 0)
const killDiff = kills - deaths
const mattio = player('Mattio')
const kermie = player('Kermie')
const chin = player('Chin')
const sully = player('Coach Sully')
const ryan = player('Ryan')
const norm = player('Norm')
const ian = player('Ian')
const kirsten = player('Kirsten')
const stackLine = stack.team.by_type.STACK
const pileLine = stack.team.by_type.PILE
const overall = stack.team.overall
const lotus = mapRow('Lotus')
const bind = mapRow('Bind')
const corrode = mapRow('Corrode')
const doof = stack.guests.find((guest) => guest.guest === 'Doof')!
const izzi = stack.guests.find((guest) => guest.guest === 'Izzi')!
const latestWeek = WEEKLY_DROPS[WEEKLY_DROPS.length - 1]
const weeklyActive = latestWeek.rows.filter((row) => row.player !== 'Kirsten')
const weeklyLeader = weeklyActive[0]
const mapsByWr = [...stack.maps].sort((a, b) => b.win_pct - a.win_pct || b.n - a.n)
const secondMap = mapsByWr[1]
const thirdMap = mapsByWr[2]
const fourthMap = mapsByWr[3]
const overtime = stack.team.overtime
const sullyKermieClump = pairOf('Coach Sully', 'Kermie').by_type.CLUMP!
const kermieRyanClump = pairOf('Kermie', 'Ryan').by_type.CLUMP!

function countPerfect(name: string) {
  return stack.matches.filter((match) => match.players.some((row) => row.player === name && row.stackscore >= 1000)).length
}

function countLow(name: string) {
  return stack.matches.filter((match) => match.players.some((row) => row.player === name && row.stackscore <= 200)).length
}

function havenAgentRecord(agent: string) {
  let w = 0
  let l = 0
  let d = 0
  let n = 0
  for (const match of stack.matches) {
    if (match.map !== 'Haven') continue
    const row = match.players.find((entry) => entry.player === 'Norm' && entry.agent === agent)
    if (!row) continue
    n += 1
    if (match.result === 'W') w += 1
    else if (match.result === 'L') l += 1
    else d += 1
  }
  const winPct = w + l === 0 ? 0 : Number(((w / (w + l)) * 100).toFixed(1))
  return { n, w, l, d, winPct }
}

const mattioPerfect = countPerfect('Mattio')
const sullyPerfect = countPerfect('Coach Sully')
const kermiePerfect = countPerfect('Kermie')
const ryanLow = countLow('Ryan')
const sullyLow = countLow('Coach Sully')
const mattioLow = countLow('Mattio')
const kermieLow = countLow('Kermie')
const normLow = countLow('Norm')
const phoenix = sully.agents.find((agent) => agent.agent === 'Phoenix')!
const otherAgents = sully.act6.games - phoenix.n
const phoenixRate = Number(((phoenix.n / sully.act6.games) * 100).toFixed(1))
const havenSkye = havenAgentRecord('Skye')
const havenFade = havenAgentRecord('Fade')
const latestOvertimeLoss = [...stack.matches]
  .filter((match) => match.result === 'L' && match.flags.includes('overtime'))
  .sort((a, b) => a.datetime_local.localeCompare(b.datetime_local))
  .at(-1)!
const avgGap = Number((mattio.act6.avg_stackscore - kermie.act6.avg_stackscore).toFixed(1))
const captainGap = Number((sully.act6.avg_stackscore - ryan.act6.avg_stackscore).toFixed(1))
const chinGap = Number((kirsten.act6.avg_stackscore - chin.act6.avg_stackscore).toFixed(1))
const winsUnder = overall.l - overall.w
const bindUnder = bind.l - bind.w
const decidedOtPct = overtime.w + overtime.l === 0 ? 0 : Number(((overtime.w / (overtime.w + overtime.l)) * 100).toFixed(1))

function crownLeader() {
  if (mattio.act6.avg_stackscore === kermie.act6.avg_stackscore) return null
  return mattio.act6.avg_stackscore > kermie.act6.avg_stackscore ? 'Mattio holds #1' : 'Kermie takes #1'
}

function nineHundredLeader() {
  if (mattio.act6.stackscore_900_plus === kermie.act6.stackscore_900_plus) return 'Exact tie'
  return mattio.act6.stackscore_900_plus > kermie.act6.stackscore_900_plus ? 'Mattio finishes ahead' : 'Kermie catches & passes'
}

function secondMapLeader() {
  if (secondMap.map === 'Summit') return 'Summit'
  if (secondMap.map === 'Haven') return 'Haven'
  if (secondMap.map === 'Sunset') return 'Sunset'
  return 'Someone else'
}

const recentChrono = [...stack.matches].sort((a, b) => a.datetime_local.localeCompare(b.datetime_local))
const kermieLast46 = recentChrono.filter((match) => match.players.some((row) => row.player === 'Kermie')).slice(-46)
const kermieLast46Kills = kermieLast46.reduce((sum, match) => sum + (match.players.find((row) => row.player === 'Kermie')?.kills ?? 0), 0)
const ryanSinceDec21 = recentChrono.filter((match) => match.date >= '2026-12-21' && match.players.some((row) => row.player === 'Ryan'))
const ryanSinceDec21Assists = ryanSinceDec21.reduce((sum, match) => sum + (match.players.find((row) => row.player === 'Ryan')?.assists ?? 0), 0)
const ianNeonGames = stack.matches.filter((match) => match.players.some((row) => row.player === 'Ian' && row.agent === 'Neon')).length

const MARKET_ROWS: Omit<MarketDef, 'closesAt' | 'deadlineTier' | 'deadlineLabel'>[] = [
  {
    id: 'killdiff',
    page: 1,
    title: 'Positive kill differential holds',
    detail: `Act 6 sits at ${kills.toLocaleString()} kills and ${deaths.toLocaleString()} deaths (${signed(killDiff)}).`,
    sides: ['Yes', 'No'],
    line: `${signed(killDiff)} kill diff`,
    leader: killDiff === 0 ? null : killDiff > 0 ? 'Yes' : 'No',
  },
  {
    id: 'killrace',
    page: 1,
    title: 'Mattio vs Coach Sully kill race',
    detail: `Mattio ${mattio.act6.kills.toLocaleString()} kills · Coach Sully ${sully.act6.kills.toLocaleString()} kills. ${Math.abs(mattio.act6.kills - sully.act6.kills)} ${Math.abs(mattio.act6.kills - sully.act6.kills) === 1 ? 'kill separates' : 'kills separate'} the board.`,
    sides: ['Mattio', 'Coach Sully'],
    line: `Mattio ${mattio.act6.kills.toLocaleString()} vs Coach Sully ${sully.act6.kills.toLocaleString()}`,
    leader: mattio.act6.kills === sully.act6.kills ? null : mattio.act6.kills > sully.act6.kills ? 'Mattio' : 'Coach Sully',
  },
  {
    id: 'stackwr',
    page: 1,
    title: 'Full STACK stays above 55% WR',
    detail: `THE STACK is ${record(stackLine.w, stackLine.l, stackLine.d)} · ${stackLine.win_pct}% WR across ${stackLine.n} games.`,
    sides: ['Yes', 'No'],
    line: `STACK ${stackLine.win_pct}% WR`,
    leader: stackLine.win_pct === 55 ? null : stackLine.win_pct > 55 ? 'Yes' : 'No',
  },
  {
    id: 'corrode',
    page: 1,
    title: 'Corrode breaks 30% WR',
    detail: `Corrode is ${record(corrode.w, corrode.l, corrode.d)} · ${corrode.win_pct}% WR.`,
    sides: ['Yes', 'No'],
    line: `Corrode ${corrode.win_pct}% WR`,
    leader: corrode.win_pct === 30 ? null : corrode.win_pct > 30 ? 'Yes' : 'No',
  },
  {
    id: 'weekly1',
    page: 1,
    title: 'Next weekly #1 power ranking',
    detail: `Week ${latestWeek.week} active board: ${weeklyLeader.player} leads at ${weeklyLeader.score}.`,
    sides: ['Kermie', 'Mattio', 'Chin', 'Someone else'],
    line: `${weeklyLeader.player} #1 (${weeklyLeader.score})`,
    leader: ['Kermie', 'Mattio', 'Chin'].includes(weeklyLeader.player) ? weeklyLeader.player : 'Someone else',
  },
  {
    id: 'weekly2',
    page: 1,
    title: 'Next weekly #1 power ranking (Dec 27–Jan 3)',
    detail: `Mattio claimed the Dec 19–26 crown at 794 avg StackScore ahead of Kermie (641) — who takes #1 in the final Act 6 weekly drop?`,
    sides: ['Mattio', 'Kermie', 'Chin', 'Someone else'],
    openPct: { Mattio: 46, Kermie: 32, Chin: 12, 'Someone else': 10 },
    line: `Defending #1: ${weeklyLeader.player} (${weeklyLeader.score})`,
    leader: ['Mattio', 'Kermie', 'Chin'].includes(weeklyLeader.player) ? weeklyLeader.player : 'Someone else',
  },
  {
    id: 'pile',
    page: 1,
    title: 'THE PILE breaks 45% WR',
    detail: `THE PILE is ${record(pileLine.w, pileLine.l, pileLine.d)} · ${pileLine.win_pct}% WR.`,
    sides: ['Yes', 'No'],
    line: `PILE ${pileLine.win_pct}% WR`,
    leader: pileLine.win_pct === 45 ? null : pileLine.win_pct > 45 ? 'Yes' : 'No',
  },

  {
    id: 'sscrown',
    page: 2,
    title: 'Act 6 StackScore Crown: Mattio vs Kermie',
    detail: `Mattio leads the Act at ${mattio.act6.avg_stackscore.toFixed(1)} avg StackScore across ${mattio.act6.games} games, with Kermie right behind at ${kermie.act6.avg_stackscore.toFixed(1)} across ${kermie.act6.games} games.`,
    sides: ['Mattio holds #1', 'Kermie takes #1'],
    openPct: { 'Mattio holds #1': 58, 'Kermie takes #1': 42 },
    line: `Mattio ${mattio.act6.avg_stackscore.toFixed(1)} · Kermie ${kermie.act6.avg_stackscore.toFixed(1)} (${signed(avgGap)} Mattio)`,
    leader: crownLeader(),
  },
  {
    id: 'ninehundred',
    page: 2,
    title: '900+ StackScore Race: Mattio vs Kermie',
    detail: `Mattio has ${mattio.act6.stackscore_900_plus} games at 900+ StackScore this act while Kermie sits at ${kermie.act6.stackscore_900_plus} with a heavier queue volume.`,
    sides: ['Mattio finishes ahead', 'Kermie catches & passes', 'Exact tie'],
    openPct: { 'Mattio finishes ahead': 56, 'Kermie catches & passes': 36, 'Exact tie': 8 },
    line: `Mattio ${mattio.act6.stackscore_900_plus} · Kermie ${kermie.act6.stackscore_900_plus}`,
    leader: nineHundredLeader(),
  },
  {
    id: 'captain',
    page: 2,
    title: 'Captain vs Sergeant: Coach Sully vs Ryan',
    detail: `Coach Sully sits at ${sully.act6.avg_stackscore.toFixed(1)} avg StackScore (${sully.act6.games}g) with Ryan trailing by ${captainGap} points at ${ryan.act6.avg_stackscore.toFixed(1)} (${ryan.act6.games}g).`,
    sides: ['Coach Sully stays ahead', 'Ryan overtakes'],
    openPct: { 'Coach Sully stays ahead': 64, 'Ryan overtakes': 36 },
    line: `Coach Sully ${sully.act6.avg_stackscore.toFixed(1)} · Ryan ${ryan.act6.avg_stackscore.toFixed(1)}`,
    leader: sully.act6.avg_stackscore === ryan.act6.avg_stackscore ? null : sully.act6.avg_stackscore > ryan.act6.avg_stackscore ? 'Coach Sully stays ahead' : 'Ryan overtakes',
  },
  {
    id: 'kills1000',
    page: 2,
    title: 'First to 1,000 Kills: Chin vs Norm',
    detail: `Chin sits at ${chin.act6.kills} kills in just ${chin.act6.games} games (${chin.act6.avg_kills}/g) while Norm has ${norm.act6.kills} in ${norm.act6.games} games (${norm.act6.avg_kills}/g).`,
    sides: ['Chin hits 1,000 first', 'Norm pulls the upset', 'Neither before Act ends'],
    openPct: { 'Chin hits 1,000 first': 78, 'Norm pulls the upset': 16, 'Neither before Act ends': 6 },
    line: `Chin ${chin.act6.kills} · Norm ${norm.act6.kills}`,
    leader: chin.act6.kills >= 1000 || norm.act6.kills >= 1000
      ? (chin.act6.kills >= 1000 && chin.act6.kills >= norm.act6.kills ? 'Chin hits 1,000 first' : 'Norm pulls the upset')
      : chin.act6.kills === norm.act6.kills ? null : chin.act6.kills > norm.act6.kills ? 'Chin hits 1,000 first' : 'Norm pulls the upset',
    future: true,
  },
  {
    id: 'chin1k',
    page: 2,
    title: 'Chin 1,000 Kills Watch: Before Act 6 Ends?',
    detail: `Chin sits at ${chin.act6.kills} Act 6 kills in ${chin.act6.games} games (${chin.act6.avg_kills} K/g) — needs ${Math.max(0, 1000 - chin.act6.kills)} more to reach 1,000, but he hasn't queued a group game since Dec 18.`,
    sides: ['Yes, hits 1,000', 'No, finishes short'],
    openPct: { 'Yes, hits 1,000': 35, 'No, finishes short': 65 },
    line: `${chin.act6.kills} / 1,000 (${Math.max(0, 1000 - chin.act6.kills)} needed)`,
    leader: chin.act6.kills >= 1000 ? 'Yes, hits 1,000' : null,
    future: true,
  },
  {
    id: 'club1000',
    page: 2,
    title: 'The 1000 StackScore Club: Who Breaks the Tie?',
    detail: `Mattio (${mattioPerfect}) and Coach Sully (${sullyPerfect}) are tied for the most perfect 1000 StackScore games, ahead of Kermie (${kermiePerfect}) and everyone else (0).`,
    sides: ['Mattio', 'Kermie', 'Coach Sully', 'Chin or field'],
    openPct: { Mattio: 44, Kermie: 28, 'Coach Sully': 18, 'Chin or field': 10 },
    line: `Mattio ${mattioPerfect} · Coach Sully ${sullyPerfect} · Kermie ${kermiePerfect}`,
    leader: mattioPerfect === sullyPerfect ? null : mattioPerfect > sullyPerfect && mattioPerfect > kermiePerfect ? 'Mattio' : sullyPerfect > mattioPerfect && sullyPerfect > kermiePerfect ? 'Coach Sully' : kermiePerfect > mattioPerfect && kermiePerfect > sullyPerfect ? 'Kermie' : null,
    future: true,
  },
  {
    id: 'clutch',
    page: 2,
    title: 'Close-Game Clutch King: Mattio vs Coach Sully',
    detail: `In games decided by 2 rounds or OT, Mattio is ${mattio.act6.close_games.w}-${mattio.act6.close_games.l} (${pct(mattio.act6.close_games.win_pct)}) while Coach Sully is ${sully.act6.close_games.w}-${sully.act6.close_games.l} (${pct(sully.act6.close_games.win_pct)}).`,
    sides: ['Mattio finishes higher', 'Coach Sully finishes higher'],
    openPct: { 'Mattio finishes higher': 72, 'Coach Sully finishes higher': 28 },
    line: `Mattio ${pct(mattio.act6.close_games.win_pct)} · Coach Sully ${pct(sully.act6.close_games.win_pct)}`,
    leader: mattio.act6.close_games.win_pct === sully.act6.close_games.win_pct ? null : mattio.act6.close_games.win_pct > sully.act6.close_games.win_pct ? 'Mattio finishes higher' : 'Coach Sully finishes higher',
  },

  {
    id: 'lotus60',
    page: 3,
    title: 'Lotus Kingdom Stays Above 60% WR',
    detail: `Lotus is THE STACK's undisputed fortress at ${record(lotus.w, lotus.l, lotus.d)} (${lotus.win_pct}% WR) across ${lotus.n} Act 6 group games.`,
    sides: ['Yes, stays 60%+', 'No, dips under 60%'],
    openPct: { 'Yes, stays 60%+': 63, 'No, dips under 60%': 37 },
    line: `${record(lotus.w, lotus.l, lotus.d)} (${lotus.win_pct}% WR)`,
    leader: lotus.win_pct > 60 ? 'Yes, stays 60%+' : lotus.win_pct < 60 ? 'No, dips under 60%' : null,
  },
  {
    id: 'nextot',
    page: 3,
    title: 'Overtime Merchants Stay Unbeatable',
    detail: `After the ${latestOvertimeLoss.score} ${latestOvertimeLoss.map} overtime loss on ${latestOvertimeLoss.date_label.split(',')[0]}, THE STACK is ${record(overtime.w, overtime.l, overtime.d)} (${decidedOtPct}% in decided OTs) this act.`,
    sides: ['Win next OT game', 'Lose or draw next OT'],
    openPct: { 'Win next OT game': 68, 'Lose or draw next OT': 32 },
    line: `${record(overtime.w, overtime.l, overtime.d)} in OT`,
    leader: null,
    future: true,
  },
  {
    id: 'nextot2',
    page: 3,
    title: 'Overtime Rematch: Does THE STACK Win the Next OT Game?',
    detail: `THE STACK is ${record(overtime.w, overtime.l, overtime.d)} in Act 6 overtime (${decidedOtPct}% of decided OTs won). The squad won the next overtime game, Lotus on Dec 24, 15-13.`,
    sides: ['Wins next OT game', 'Loses or draws next OT'],
    openPct: { 'Wins next OT game': 42, 'Loses or draws next OT': 58 },
    line: `OT ${record(overtime.w, overtime.l, overtime.d)} · last OT W 15-13`,
    leader: null,
    future: true,
  },
  {
    id: 'stack500',
    page: 3,
    title: 'THE STACK Reaches .500 Overall in Act 6',
    detail: `Sitting at ${record(overall.w, overall.l, overall.d)} (${overall.win_pct.toFixed(1)}%) through ${overall.n} games, the squad needs a ${winsUnder}-game swing to touch .500.`,
    sides: ['Yes, touches .500', 'No, stays under'],
    openPct: { 'Yes, touches .500': 31, 'No, stays under': 69 },
    line: `${record(overall.w, overall.l, overall.d)} (${winsUnder} under .500)`,
    leader: overall.w >= overall.l ? 'Yes, touches .500' : 'No, stays under',
    future: true,
  },
  {
    id: 'sullyclump',
    page: 3,
    title: 'Coach Sully + Kermie CLUMP Stays 70%+',
    detail: `Coach Sully + Kermie are ${record(sullyKermieClump.w, sullyKermieClump.l, sullyKermieClump.d)} (${sullyKermieClump.win_pct.toFixed(1)}% WR) in 2-stack CLUMPs — the exact opposite of Kermie + Ryan (${record(kermieRyanClump.w, kermieRyanClump.l, kermieRyanClump.d)}).`,
    sides: ['Stays 70%+ WR', 'Regresses under 70%'],
    openPct: { 'Stays 70%+ WR': 59, 'Regresses under 70%': 41 },
    line: `${record(sullyKermieClump.w, sullyKermieClump.l, sullyKermieClump.d)} CLUMP (${sullyKermieClump.win_pct.toFixed(1)}% WR)`,
    leader: sullyKermieClump.win_pct >= 70 ? 'Stays 70%+ WR' : 'Regresses under 70%',
  },
  {
    id: 'bind500',
    page: 3,
    title: 'Bind Finally Climbs Back to .500',
    detail: `Bind is THE STACK's most-played map (${bind.n} games) at ${record(bind.w, bind.l, bind.d)} (${bind.win_pct}% WR), sitting ${bindUnder} games underwater.`,
    sides: ['Yes, hits .500', 'No, stays underwater'],
    openPct: { 'Yes, hits .500': 29, 'No, stays underwater': 71 },
    line: `${record(bind.w, bind.l, bind.d)} (${bind.win_pct}% WR)`,
    leader: bind.w >= bind.l ? 'Yes, hits .500' : 'No, stays underwater',
    future: true,
  },
  {
    id: 'maptwo',
    page: 3,
    title: 'Which Map Finishes #2 Behind Lotus?',
    detail: `${secondMap.map} is #2 at ${record(secondMap.w, secondMap.l, secondMap.d)} (${secondMap.win_pct}% WR), ahead of ${thirdMap.map} ${record(thirdMap.w, thirdMap.l, thirdMap.d)} (${thirdMap.win_pct}%) and ${fourthMap.map} ${record(fourthMap.w, fourthMap.l, fourthMap.d)} (${fourthMap.win_pct}%). Lotus leads at ${lotus.win_pct}%.`,
    sides: ['Summit', 'Haven', 'Sunset', 'Someone else'],
    openPct: { Summit: 48, Haven: 26, Sunset: 18, 'Someone else': 8 },
    line: `${secondMap.map} ${secondMap.win_pct}% · ${thirdMap.map} ${thirdMap.win_pct}% · ${fourthMap.map} ${fourthMap.win_pct}%`,
    leader: secondMapLeader(),
  },

  {
    id: 'kills3000',
    page: 4,
    title: 'Kermie 3,000 Kills Watch: Next Session?',
    detail: `Settled: Kermie crossed 3,000 kills in Game 1 on Dec 21 and sits at ${kermie.act6.kills.toLocaleString()} Act 6 kills across ${kermie.act6.games} games.`,
    sides: ['Hits 3,000 in 3 games or fewer', 'Takes 4+ games'],
    openPct: { 'Hits 3,000 in 3 games or fewer': 57, 'Takes 4+ games': 43 },
    line: `${kermie.act6.kills.toLocaleString()} / 3,000 (cleared in 1g)`,
    leader: kermie.act6.kills >= 3000 ? 'Hits 3,000 in 3 games or fewer' : null,
    future: true,
  },
  {
    id: 'mattio2500',
    page: 4,
    title: 'Mattio 2,500 Kills Watch: Before Act 6 Ends?',
    detail: `Mattio sits at ${mattio.act6.kills.toLocaleString()} Act 6 kills across ${mattio.act6.games} games (${mattio.act6.avg_kills} K/g, and 147 kills in his 6 games since Dec 21) — needs ${(2500 - mattio.act6.kills).toLocaleString()} more to reach 2,500 before Act 6 ends Jan 5.`,
    sides: ['Yes, hits 2,500', 'No, finishes short'],
    openPct: { 'Yes, hits 2,500': 42, 'No, finishes short': 58 },
    line: `${mattio.act6.kills.toLocaleString()} / 2,500 (${Math.max(0, 2500 - mattio.act6.kills)} needed)`,
    leader: mattio.act6.kills >= 2500 ? 'Yes, hits 2,500' : null,
    future: true,
  },
  {
    id: 'kills3500',
    page: 4,
    title: 'Kermie 3,500 Kills Watch: Before Act 6 Ends?',
    detail: `Kermie sits at ${kermie.act6.kills.toLocaleString()} Act 6 kills across ${kermie.act6.games} games (${kermie.act6.avg_kills} K/g · ${kermieLast46.length ? (kermieLast46Kills / kermieLast46.length).toFixed(1) : '0'} K/g over his last ${kermieLast46.length}) — needs ${(3500 - kermie.act6.kills).toLocaleString()} more to reach 3,500 before Act 6 ends Jan 5.`,
    sides: ['Yes, hits 3,500', 'No, finishes short'],
    openPct: { 'Yes, hits 3,500': 90, 'No, finishes short': 10 },
    line: `${kermie.act6.kills.toLocaleString()} / 3,500 (${Math.max(0, 3500 - kermie.act6.kills)} needed)`,
    leader: kermie.act6.kills >= 3500 ? 'Yes, hits 3,500' : null,
    future: true,
  },
  {
    id: 'assists1000',
    page: 4,
    title: 'Kermie Joins the 1,000-Assist Club',
    detail: `Kermie already leads the entire squad with ${kermie.act6.assists} assists (${kermie.act6.avg_assists}/g) and needs just ${1000 - kermie.act6.assists} more to crack 1,000.`,
    sides: ['Yes, within next 6 games', 'No, takes 7+ games'],
    openPct: { 'Yes, within next 6 games': 66, 'No, takes 7+ games': 34 },
    line: `${kermie.act6.assists} / 1,000 (${Math.max(0, 1000 - kermie.act6.assists)} needed)`,
    leader: kermie.act6.assists >= 1000 ? 'Yes, within next 6 games' : null,
    future: true,
  },
  {
    id: 'ryanassists',
    page: 4,
    title: 'Ryan Joins the 1,000-Assist Club Before Act 6 Ends?',
    detail: `Ryan has ${ryan.act6.assists} assists in ${ryan.act6.games} games (${ryan.act6.avg_assists}/g, ${ryanSinceDec21Assists} assists in ${ryanSinceDec21.length} games since Dec 21) — needs ${Math.max(0, 1000 - ryan.act6.assists)} more to join Kermie (${kermie.act6.assists.toLocaleString()}) in the 1,000-assist club.`,
    sides: ['Yes, hits 1,000', 'No, finishes short'],
    openPct: { 'Yes, hits 1,000': 47, 'No, finishes short': 53 },
    line: `Ryan ${ryan.act6.assists} / 1,000 (${Math.max(0, 1000 - ryan.act6.assists)} needed)`,
    leader: ryan.act6.assists >= 1000 ? 'Yes, hits 1,000' : null,
    future: true,
  },
  {
    id: 'norm900',
    page: 4,
    title: "Norm's First 900+ StackScore of Act 6",
    detail: `Across ${norm.act6.games} group games this act, Norm has ${norm.act6.stackscore_900_plus === 0 ? 'zero' : norm.act6.stackscore_900_plus} 900+ StackScore performances — will the drought finally end?`,
    sides: ['Yes, drops 900+ this act', 'No, drought holds'],
    openPct: { 'Yes, drops 900+ this act': 34, 'No, drought holds': 66 },
    line: `${norm.act6.stackscore_900_plus} in ${norm.act6.games} games`,
    leader: norm.act6.stackscore_900_plus > 0 ? 'Yes, drops 900+ this act' : 'No, drought holds',
    future: true,
  },
  {
    id: 'phoenix',
    page: 4,
    title: 'Coach Sully Non-Phoenix Sighting',
    detail: `Coach Sully has locked Phoenix in ${phoenix.n} of his ${sully.act6.games} Act 6 group games (${phoenixRate}%) — only ${otherAgents} games on any other agent.`,
    sides: ['Plays another agent within next 15g', 'Pure Phoenix lock-in'],
    openPct: { 'Plays another agent within next 15g': 22, 'Pure Phoenix lock-in': 78 },
    line: `${phoenix.n}/${sully.act6.games} on Phoenix (${phoenixRate}%)`,
    leader: null,
    future: true,
  },
  {
    id: 'phoenix2',
    page: 4,
    title: 'Coach Sully Pure Phoenix Through Act 6?',
    detail: `Coach Sully cleared his 15-game pure-Phoenix lock (${phoenix.n}/${sully.act6.games} Act 6 games, ${phoenixRate}%; only ${otherAgents} off-Phoenix) — does he finish Act 6 without touching another agent?`,
    sides: ['Pure Phoenix to Jan 5', 'Plays another agent before Act 6 ends'],
    openPct: { 'Pure Phoenix to Jan 5': 80, 'Plays another agent before Act 6 ends': 20 },
    line: `${phoenix.n}/${sully.act6.games} on Phoenix (${phoenixRate}%)`,
    leader: null,
    future: true,
  },
  {
    id: 'teamhigh50',
    page: 4,
    title: 'Kermie Team-High Rate Stays Above 50%',
    detail: `Kermie has posted the highest StackScore on THE STACK in ${kermie.act6.team_high_stackscore_rate}% of his ${kermie.act6.games} games — more than half the time he queues.`,
    sides: ['Yes, finishes above 50%', 'No, dips under 50%'],
    openPct: { 'Yes, finishes above 50%': 71, 'No, dips under 50%': 29 },
    line: `${kermie.act6.team_high_stackscore_rate}% team-high rate`,
    leader: kermie.act6.team_high_stackscore_rate > 50 ? 'Yes, finishes above 50%' : 'No, dips under 50%',
  },
  {
    id: 'disaster',
    page: 4,
    title: 'Next 200-or-Under Disaster Game',
    detail: `Ryan (${ryanLow}) and Coach Sully (${sullyLow}) lead the squad in <=200 StackScore games, ahead of Norm (${normLow}), Kermie (${kermieLow}), and Mattio (${mattioLow}).`,
    sides: ['Ryan', 'Coach Sully', 'Norm', 'Field'],
    openPct: { Ryan: 36, 'Coach Sully': 34, Norm: 16, Field: 14 },
    line: `Ryan ${ryanLow} · Sully ${sullyLow} · Norm/Kermie ${normLow}`,
    leader: null,
    future: true,
  },
  {
    id: 'disaster2',
    page: 4,
    title: 'Next 200-or-Under Disaster Game: Who Drops It?',
    detail: `Ryan (${ryanLow}) and Coach Sully (${sullyLow}) lead the squad in <=200 StackScore games, ahead of Norm (${normLow}), Kermie (${kermieLow}), and Mattio (${mattioLow}). Ryan posted the latest one (165 on Summit, Dec 23).`,
    sides: ['Ryan', 'Coach Sully', 'Norm', 'Field'],
    openPct: { Ryan: 38, 'Coach Sully': 32, Norm: 16, Field: 14 },
    line: `Ryan ${ryanLow} · Sully ${sullyLow} · Norm/Kermie ${normLow}`,
    leader: null,
    future: true,
  },
  {
    id: 'disaster3',
    page: 4,
    title: 'Next 200-or-Under Disaster Game: Who Drops It?',
    detail: `Ryan (${ryanLow}) and Coach Sully (${sullyLow}) lead the squad in <=200 StackScore games, ahead of Kermie (${kermieLow}), Norm (${normLow}), and Mattio (${mattioLow}). Kermie dropped the latest one (175 on Lotus, Dec 27).`,
    sides: ['Ryan', 'Coach Sully', 'Norm', 'Field'],
    openPct: { Ryan: 36, 'Coach Sully': 32, Norm: 16, Field: 16 },
    line: `Ryan ${ryanLow} · Sully ${sullyLow} · Kermie ${kermieLow} · Norm ${normLow}`,
    leader: null,
    future: true,
  },
  {
    id: 'kermie30',
    page: 4,
    title: 'Kermie 30-Bomb Watch: 30+ Kills in a Group Game Before Act 6 Ends?',
    detail: `Kermie has dropped 30+ kills in 7 of his 173 Act 6 group games (4.0% · high of 36 · latest 32 on Dec 16) and hit 28 twice in the last 3 sessions (28 on Haven Dec 20, 28 on Summit Dec 22) — does he hit another 30-bomb before Act 6 ends?`,
    sides: ['Yes, drops a 30-bomb', 'No 30-bomb this act'],
    openPct: { 'Yes, drops a 30-bomb': 62, 'No 30-bomb this act': 38 },
    line: '7 thirty-bombs in 173g · high 36',
    leader: null,
    future: true,
  },
  {
    id: 'kermie30b',
    page: 4,
    title: 'Kermie Encore 30-Bomb: Another 30+ Kill Game Before Act 6 Ends?',
    detail: `Kermie just dropped 33 kills on Haven (Dec 23) for his 8th 30-bomb of Act 6 across ${kermie.act6.games} games (high of 36) — does he add a 9th before Act 6 ends Jan 5?`,
    sides: ['Yes, drops another 30-bomb', 'No more 30-bombs this act'],
    openPct: { 'Yes, drops another 30-bomb': 55, 'No more 30-bombs this act': 45 },
    line: `8 thirty-bombs in ${kermie.act6.games}g · latest 33`,
    leader: null,
    future: true,
  },

  {
    id: 'ryancurse',
    page: 5,
    title: 'The Kermie + Ryan CLUMP Curse',
    detail: `As a 2-stack CLUMP, Kermie + Ryan are ${record(kermieRyanClump.w, kermieRyanClump.l, kermieRyanClump.d)} (${kermieRyanClump.win_pct.toFixed(1)}% WR) — can they double their win total?`,
    sides: ['Win next CLUMP together', 'Curse rolls to 1-10'],
    openPct: { 'Win next CLUMP together': 26, 'Curse rolls to 1-10': 74 },
    line: `${record(kermieRyanClump.w, kermieRyanClump.l, kermieRyanClump.d)} CLUMP (${kermieRyanClump.win_pct.toFixed(1)}% WR)`,
    leader: null,
    future: true,
  },
  {
    id: 'sandworm',
    page: 5,
    title: "Norm's Sandworm Prescience: Skye on Haven",
    detail: `Norm is ${record(havenSkye.w, havenSkye.l, havenSkye.d)} (${havenSkye.winPct}% WR) on Skye vs ${record(havenFade.w, havenFade.l, havenFade.d)} (${havenFade.winPct}%) on Fade on Haven.`,
    sides: ['Wins next Haven Skye game', 'Prescience fails, takes an L'],
    openPct: { 'Wins next Haven Skye game': 62, 'Prescience fails, takes an L': 38 },
    line: `${record(havenSkye.w, havenSkye.l, havenSkye.d)} on Haven Skye (${havenSkye.winPct}% WR)`,
    leader: null,
    future: true,
  },
  {
    id: 'sandworm2',
    page: 5,
    title: "Norm's Sandworm Redemption: Next Haven Skye Game",
    detail: `Norm's last two decided Haven Skye games were losses (6-13 on Dec 21, 9-13 on Dec 22) after a 16-16 OT draw on Dec 20, leaving him ${record(havenSkye.w, havenSkye.l, havenSkye.d)} (${havenSkye.winPct}% WR) on Haven Skye — does the prescience return next time?`,
    sides: ['Wins next Haven Skye game', 'Prescience fails again, takes an L'],
    openPct: { 'Wins next Haven Skye game': 50, 'Prescience fails again, takes an L': 50 },
    line: `${record(havenSkye.w, havenSkye.l, havenSkye.d)} on Haven Skye (${havenSkye.winPct}% WR)`,
    leader: null,
    future: true,
  },
  {
    id: 'sandworm3',
    page: 5,
    title: "Norm's Sandworm Strikes Back: Next Haven Skye Game",
    detail: `Norm snapped his Haven Skye skid with a 13-7 win on Dec 23 and is now ${record(havenSkye.w, havenSkye.l, havenSkye.d)} (${havenSkye.winPct}% WR) on Haven Skye — does the prescience carry into the next one?`,
    sides: ['Wins next Haven Skye game', 'Prescience fades, takes an L'],
    openPct: { 'Wins next Haven Skye game': 55, 'Prescience fades, takes an L': 45 },
    line: `${record(havenSkye.w, havenSkye.l, havenSkye.d)} on Haven Skye (${havenSkye.winPct}% WR)`,
    leader: null,
    future: true,
  },
  {
    id: 'guests',
    page: 5,
    title: 'Guest Stacker Supremacy: Doof vs Izzi',
    detail: `Guest fifth Doof is ${record(doof.w, doof.l, doof.d)} (${doof.win_pct}% WR) with the squad, while Izzi is ${record(izzi.w, izzi.l, izzi.d)} (${izzi.win_pct}% WR) across ${izzi.n} games.`,
    sides: ['Doof finishes higher WR', 'Izzi overtakes'],
    openPct: { 'Doof finishes higher WR': 76, 'Izzi overtakes': 24 },
    line: `Doof ${record(doof.w, doof.l, doof.d)} (${doof.win_pct}%) · Izzi ${record(izzi.w, izzi.l, izzi.d)} (${izzi.win_pct}%)`,
    leader: doof.win_pct === izzi.win_pct ? null : doof.win_pct > izzi.win_pct ? 'Doof finishes higher WR' : 'Izzi overtakes',
  },
  {
    id: 'iangames',
    page: 5,
    title: "Dad-Buff Return: Ian's Act 6 Game Count",
    detail: `Ian is ${ian.act6.record} (${ian.act6.avg_stackscore} avg StackScore) in ${ian.act6.games} Neon games — how many more does he log?`,
    sides: ['5+ total games', '3–4 games', 'Stays at 2 games'],
    openPct: { '5+ total games': 42, '3–4 games': 38, 'Stays at 2 games': 20 },
    line: `${ian.act6.games} games played (${ian.act6.record})`,
    leader: ian.act6.games >= 5 ? '5+ total games' : ian.act6.games >= 3 ? '3–4 games' : 'Stays at 2 games',
    future: true,
  },
  {
    id: 'ianneon',
    page: 5,
    title: 'Ian Neon Lock: Still on Neon for His Next Act 6 Game?',
    detail: `Ian has locked Neon in all ${ian.act6.games} of his Act 6 group games (${ian.act6.record}, ${ian.act6.avg_stackscore} avg StackScore) — does the Neon lock hold next time he queues?`,
    sides: ['Yes, Neon again', 'No, picks another agent'],
    openPct: { 'Yes, Neon again': 85, 'No, picks another agent': 15 },
    line: `Neon ${ian.act6.games}/${ian.act6.games} games`,
    leader: 'Yes, Neon again',
    future: true,
  },
  {
    id: 'ian500',
    page: 5,
    title: 'Ian Climbs Above .500 in Act 6?',
    detail: `Ian is ${ian.act6.record} across ${ian.act6.games} Act 6 group games after going 3-1 on Dec 23 — does he finish Act 6 with more wins than losses?`,
    sides: ['Yes, finishes above .500', 'No, stays at or under .500'],
    openPct: { 'Yes, finishes above .500': 45, 'No, stays at or under .500': 55 },
    line: `Ian ${ian.act6.record} in ${ian.act6.games}g`,
    leader: ian.act6.w > ian.act6.l ? 'Yes, finishes above .500' : 'No, stays at or under .500',
    future: true,
  },
  {
    id: 'ian10g',
    page: 5,
    title: 'Dad-Buff Encore: Ian Plays 10+ Act 6 Group Games?',
    detail: `Ian is up to ${ian.act6.games} Act 6 group games (${ian.act6.record} · ${ian.act6.avg_stackscore.toFixed(0)} avg StackScore · Neon in ${ianNeonGames} of ${ian.act6.games}) — needs ${Math.max(0, 10 - ian.act6.games)} more before Act 6 ends Jan 5.`,
    sides: ['Yes, reaches 10+ games', 'No, finishes under 10'],
    openPct: { 'Yes, reaches 10+ games': 45, 'No, finishes under 10': 55 },
    line: `${ian.act6.games} / 10 games (${Math.max(0, 10 - ian.act6.games)} needed)`,
    leader: ian.act6.games >= 10 ? 'Yes, reaches 10+ games' : null,
    future: true,
  },
  {
    id: 'royalty',
    page: 5,
    title: 'Royalty Comeback Watch: Does Kirsten Un-Retire in Act 6?',
    detail: `Kirsten retired as THE STACK's Royalty sitting at ${kirsten.act6.record} (${kirsten.act6.win_pct.toFixed(1)}% WR) and ${kirsten.act6.avg_stackscore} avg StackScore across ${kirsten.act6.games} group games — does she queue at least one more Act 6 group game?`,
    sides: ['Yes, un-retires for 1+ game', 'No, stays retired as Royalty'],
    openPct: { 'Yes, un-retires for 1+ game': 43, 'No, stays retired as Royalty': 57 },
    line: `Retired · ${kirsten.act6.record} (${kirsten.act6.win_pct.toFixed(1)}%) · ${kirsten.act6.avg_stackscore} avg SS`,
    leader: 'No, stays retired as Royalty',
    future: true,
  },
  {
    id: 'couchpodium',
    page: 5,
    title: 'Couch-to-Podium: Retired Kirsten (594) vs Chin (589)',
    detail: `Even retired, Kirsten's ${kirsten.act6.avg_stackscore} avg StackScore (${kirsten.act6.games}g) still leads Chin's ${chin.act6.avg_stackscore.toFixed(1)} (${chin.act6.games}g) by ${chinGap} points for #3 overall — can Chin pass her before the act ends?`,
    sides: ['Chin passes 594', 'Kirsten holds #3 from retirement'],
    openPct: { 'Chin passes 594': 61, 'Kirsten holds #3 from retirement': 39 },
    line: `Kirsten ${kirsten.act6.avg_stackscore} (frozen) · Chin ${chin.act6.avg_stackscore.toFixed(1)}`,
    leader: chin.act6.avg_stackscore > kirsten.act6.avg_stackscore ? 'Chin passes 594' : 'Kirsten holds #3 from retirement',
    future: true,
  },
  // ---- ⚡ TONIGHT'S FLASH BETS · Mon Dec 21 session (page 0 = flash section only) ----
  {
    id: 'flash-ian-neon',
    page: 0,
    title: 'Ian Locks Neon Every Single Game Tonight?',
    detail: 'Played Neon in 2 of 2 Act 6 group games on Dec 12.',
    sides: ['YES', 'NO'],
    openPct: { YES: 62, NO: 38 },
    line: 'Tonight only · Neon in 2 of 2 on Dec 12',
    leader: null,
    flash: {
      badge: FLASH_BADGE,
      context: 'Played Neon in 2 of 2 Act 6 group games on Dec 12.',
      resolution: 'Resolves YES if Ian plays Neon in 100% of his Competitive group games tonight (min 1 game). NO if he plays any other agent. Voided if Ian plays 0 group games tonight.',
    },
  },
  {
    id: 'flash-ian-650',
    page: 0,
    title: 'Ian Drops a 650+ StackScore in Any Game Tonight?',
    detail: 'Hit a 663 StackScore in his Summit win on Dec 12 (481 Act 6 avg).',
    sides: ['YES', 'NO'],
    openPct: { YES: 45, NO: 55 },
    line: 'Tonight only · 663 top · 481 avg StackScore',
    leader: null,
    flash: {
      badge: FLASH_BADGE,
      context: 'Hit a 663 StackScore in his Summit win on Dec 12 (481 Act 6 avg).',
      resolution: 'Resolves YES if Ian posts a 650+ StackScore in any Competitive group game tonight; NO otherwise. Voided if Ian plays 0 group games tonight.',
    },
  },
  {
    id: 'flash-ian-500',
    page: 0,
    title: "THE STACK Finishes Above .500 in Ian's Games Tonight?",
    detail: "Went 1-1 in Ian's Dec 12 return games; THE STACK is 56.7% in full 5-stacks.",
    sides: ['YES', 'NO'],
    openPct: { YES: 52, NO: 48 },
    line: 'Tonight only · 1-1 on Dec 12',
    leader: null,
    flash: {
      badge: FLASH_BADGE,
      context: "Went 1-1 in Ian's Dec 12 return games; THE STACK is 56.7% in full 5-stacks.",
      resolution: 'Resolves YES if THE STACK finishes with strictly more wins than losses in group games Ian plays tonight (e.g. 1-0, 2-1, 3-1). NO if .500 or below (draws count as neither W nor L). Voided if Ian plays 0 group games tonight.',
    },
  },
  {
    id: 'flash-ian-3g',
    page: 0,
    title: 'Ian Plays 3+ Group Games Tonight? (Dad-Duty Stamina Line)',
    detail: 'Played 2 games on his Dec 12 return night before dad duty called.',
    sides: ['YES (3+ Games)', 'NO (0–2 Games)'],
    openPct: { 'YES (3+ Games)': 48, 'NO (0–2 Games)': 52 },
    line: 'Tonight only · 2 games on Dec 12',
    leader: null,
    flash: {
      badge: FLASH_BADGE,
      context: 'Played 2 games on his Dec 12 return night before dad duty called.',
      resolution: 'Resolves YES if Ian plays 3 or more Competitive group games tonight; NO if he plays 2 or fewer (including 0 if dad duty pulls him off early).',
    },
  },
]

// Post-session repriced opening odds (after Mon Dec 21 – Tue Dec 22, 2026 5-game session, 230 Act 6 games).
// Must stay 100% synced with MARKET_ROWS openPct in api_src/stackmarket-bank.js.
const REPRICED_OPEN_PCT: Record<string, Record<string, number>> = {
  killdiff: { Yes: 53, No: 47 },
  killrace: { Mattio: 30, 'Coach Sully': 70 },
  stackwr: { Yes: 42, No: 58 },
  corrode: { Yes: 55, No: 45 },
  weekly1: { Kermie: 24, Mattio: 56, Chin: 12, 'Someone else': 8 },
  pile: { Yes: 52, No: 48 },
  sscrown: { 'Mattio holds #1': 75, 'Kermie takes #1': 25 },
  ninehundred: { 'Mattio finishes ahead': 64, 'Kermie catches & passes': 28, 'Exact tie': 8 },
  captain: { 'Coach Sully stays ahead': 60, 'Ryan overtakes': 40 },
  kills1000: { 'Chin hits 1,000 first': 28, 'Norm pulls the upset': 68, 'Neither before Act ends': 4 },
  club1000: { Mattio: 48, Kermie: 26, 'Coach Sully': 18, 'Chin or field': 8 },
  clutch: { 'Mattio finishes higher': 75, 'Coach Sully finishes higher': 25 },
  lotus60: { 'Yes, stays 60%+': 55, 'No, dips under 60%': 45 },
  stack500: { 'Yes, touches .500': 14, 'No, stays under': 86 },
  sullyclump: { 'Stays 70%+ WR': 62, 'Regresses under 70%': 38 },
  bind500: { 'Yes, hits .500': 15, 'No, stays underwater': 85 },
  maptwo: { Summit: 64, Haven: 11, Sunset: 20, 'Someone else': 5 },
  kills3000: { 'Hits 3,000 in 3 games or fewer': 98, 'Takes 4+ games': 2 },
  assists1000: { 'Yes, within next 6 games': 38, 'No, takes 7+ games': 62 },
  norm900: { 'Yes, drops 900+ this act': 26, 'No, drought holds': 74 },
  phoenix: { 'Plays another agent within next 15g': 18, 'Pure Phoenix lock-in': 82 },
  teamhigh50: { 'Yes, finishes above 50%': 70, 'No, dips under 50%': 30 },
  disaster: { Ryan: 35, 'Coach Sully': 33, Norm: 20, Field: 12 },
  ryancurse: { 'Win next CLUMP together': 26, 'Curse rolls to 1-10': 74 },
  sandworm: { 'Wins next Haven Skye game': 58, 'Prescience fails, takes an L': 42 },
  guests: { 'Doof finishes higher WR': 79, 'Izzi overtakes': 21 },
  iangames: { '5+ total games': 98, '3–4 games': 1, 'Stays at 2 games': 1 },
  royalty: { 'Yes, un-retires for 1+ game': 36, 'No, stays retired as Royalty': 64 },
  couchpodium: { 'Chin passes 594': 56, 'Kirsten holds #3 from retirement': 44 },
}

// Verified post-230-game live progress notes (applied until stack.json refreshes to 230+ games).
const POST_SESSION_230: Record<string, Partial<Pick<MarketDef, 'detail' | 'line' | 'leader'>>> = {
  killdiff: {
    detail: 'Act 6 sits at 11,420 kills and 11,403 deaths (+17) through 230 games after a -21 Dec 21–22 session.',
    line: '+17 kill diff',
    leader: 'Yes',
  },
  killrace: {
    detail: 'Mattio 2,282 kills (+125 Dec 21–22) · Coach Sully 2,151 kills (+54). Mattio opened a 131-kill lead.',
    line: 'Mattio 2,282 vs Coach Sully 2,151',
    leader: 'Mattio',
  },
  stackwr: {
    detail: 'THE STACK is 39-33 · 54.2% WR across 72 games after going 1-4 on Dec 21–22 — currently below 55%.',
    line: 'STACK 54.2% WR',
    leader: 'No',
  },
  corrode: {
    detail: 'Corrode is 8-23 · 25.8% WR through 230 games (unplayed Dec 21–22; needs 2-0 or better to break 30%).',
    line: 'Corrode 25.8% WR',
    leader: 'No',
  },
  weekly1: {
    detail: 'Mattio finished #1 in the Dec 19–26 weekly power rankings at 794 avg StackScore across 7 games, ahead of Kermie (641). Since Dec 21, Mattio leads at 794.2 across 6 games, ahead of Kermie (670.3 across 23).',
    line: 'Mattio #1 (794 avg SS · 7g · Dec 19–26)',
    leader: 'Mattio',
  },
  sscrown: {
    detail: 'Mattio leads the Act at 635.5 avg StackScore across 129 games, widening his edge over Kermie (615.5 across 173 games) to +20.0.',
    line: 'Mattio 635.5 · Kermie 615.5 (+20.0 Mattio)',
    leader: 'Mattio holds #1',
  },
  ninehundred: {
    detail: 'Mattio has 22 games at 900+ StackScore this act while Kermie sits at 19 (both added +1 on Summit Dec 22).',
    line: 'Mattio 22 · Kermie 19',
    leader: 'Mattio finishes ahead',
  },
  captain: {
    detail: 'Coach Sully sits at 447.9 avg StackScore (149g) with Ryan trailing by 11.1 points at 436.8 (137g).',
    line: 'Coach Sully 447.9 · Ryan 436.8',
    leader: 'Coach Sully stays ahead',
  },
  kills1000: {
    detail: 'Norm surged to 954 kills in 87 games (+53 Dec 21–22, 46 needed) to overtake Chin at 928 in 55 games (72 needed).',
    line: 'Norm 954 · Chin 928',
    leader: 'Norm pulls the upset',
  },
  club1000: {
    detail: 'Mattio (2) and Coach Sully (2) remain tied for the most perfect 1000 StackScore games (Mattio hit 993 on Summit), ahead of Kermie (1).',
    line: 'Mattio 2 · Coach Sully 2 · Kermie 1',
    leader: null,
  },
  clutch: {
    detail: 'In games decided by 2 rounds or OT, Mattio is 17-10-3 (63.0%) while Coach Sully is 19-17 (52.8%).',
    line: 'Mattio 63.0% · Coach Sully 52.8%',
    leader: 'Mattio finishes higher',
  },
  lotus60: {
    detail: 'Lotus sits at 20-12 (62.5% WR) across 32 Act 6 group games after a 10-13 loss on Dec 21.',
    line: '20-12 (62.5% WR)',
    leader: 'Yes, stays 60%+',
  },
  stack500: {
    detail: 'Sitting at 108-119-3 (47.6%) through 230 games after a 1-4 session, the squad needs an 11-game swing to touch .500.',
    line: '108-119-3 (11 under .500)',
    leader: 'No, stays under',
  },
  bind500: {
    detail: 'Bind is THE STACK\'s most-played map (39 games) at 16-22-1 (42.1% WR), sitting 6 games underwater after the 12-14 OT loss.',
    line: '16-22-1 (42.1% WR)',
    leader: 'No, stays underwater',
  },
  maptwo: {
    detail: 'Summit is #2 at 20-14 (58.8% WR), ahead of Sunset 15-14 (51.7%) and Haven 13-14-2 (48.1% after going 0-2). Lotus leads at 62.5%.',
    line: 'Summit 58.8% · Sunset 51.7% · Haven 48.1%',
    leader: 'Summit',
  },
  kills3000: {
    detail: 'Kermie crossed 3,000 kills in Game 1 on Dec 21 and sits at 3,084 Act 6 kills across 173 games (milestone cleared, pending settlement).',
    line: '3,084 / 3,000 (cleared in 1g)',
    leader: 'Hits 3,000 in 3 games or fewer',
  },
  assists1000: {
    detail: 'Kermie leads the squad with 993 assists (+20 in 5 games Dec 21–22) — needs 7 assists in his next game to hit 1,000 within the 6-game window.',
    line: '993 / 1,000 (7 needed · 1g left)',
    leader: null,
  },
  norm900: {
    detail: 'Across 87 group games this act, Norm has zero 900+ StackScore performances (620 high on Dec 21) — will the drought finally end?',
    line: '0 in 87 games',
    leader: 'No, drought holds',
  },
  teamhigh50: {
    detail: 'Kermie has posted the highest StackScore on THE STACK in 52.6% of his 173 Act 6 games — still above 50%.',
    line: '52.6% team-high rate',
    leader: 'Yes, finishes above 50%',
  },
  disaster: {
    detail: 'Ryan (27) and Coach Sully (24) lead the squad in <=200 StackScore games, ahead of Norm (11), Kermie (11), and Mattio (10).',
    line: 'Ryan 27 · Sully 24 · Norm/Kermie 11',
    leader: null,
  },
  iangames: {
    detail: 'Ian logged 3 games on Dec 21 to reach 5 Act 6 games (1-4 · 498 avg StackScore · 5/5 Neon) — 5+ games milestone cleared.',
    line: '5 games played (1-4 · cleared)',
    leader: '5+ total games',
  },
}

/** Every prop ever listed, including settled ones pulled off the active board (kept for bet-history title/line lookups). */
export const ALL_MARKETS: MarketDef[] = MARKET_ROWS.map((market) => {
  const openPct = REPRICED_OPEN_PCT[market.id] ?? market.openPct
  const patch = overall.n < 230 || market.id === 'weekly1' ? POST_SESSION_230[market.id] : undefined
  return { ...market, ...(patch ?? {}), openPct, ...deadlineFor(market.id) }
})

/** Settled + paid-out props removed from the active StackMarket board (Dec 24 refresh). */
export const SETTLED_REMOVED_IDS = new Set([
  'nextot',
  'flash-ian-neon',
  'flash-ian-650',
  'flash-ian-500',
  'flash-ian-3g',
  'kills3000',
  'iangames',
  'disaster',
  'sandworm',
  'assists1000',
  'kills1000',
  'kermie30',
  'sandworm2',
  'nextot2',
  'ryancurse',
  'phoenix',
  'weekly1',
  'disaster2',
])

/** Active board props only - settled props never render on the betting board. */
export const MARKETS: MarketDef[] = ALL_MARKETS.filter((market) => !SETTLED_REMOVED_IDS.has(market.id))

export const FLASH_MARKETS = MARKETS.filter((market) => market.flash)

export function marketsOnPage(page: number) {
  return MARKETS.filter((market) => market.page === page)
}
