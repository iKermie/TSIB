import type { RecapSlide } from './weekendRecaps'

export interface NightlyGameLine { type: string; map: string; time: string; score: string; result: string; members: string[]; mvp: string; ot?: boolean }
export interface NightlyAvg { name: string; score: number; record: string; games: number }
export interface NightlyRecap {
  id: string
  label: string
  short: string
  window: string
  record: string
  games: number
  squad: string
  /** Optional squad split for mixed nights, e.g. PILE 3-1 + STACK 2-0. When set, replaces the single squad tile. */
  squads?: { type: string; record: string; games: number }[]
  mvp: string
  lines: NightlyGameLine[]
  avg: NightlyAvg[]
  inactive: string[]
  highlights: string[]
  slides: RecapSlide[]
  caption: string
}

const DIR = '/recaps/nightly-1221/'
const DIR23 = '/recaps/nightly-1223/'
const DIR24 = '/recaps/nightly-1224/'
const DIR26 = '/recaps/nightly-1226/'


// Newest first.
export const NIGHTLY_RECAPS: NightlyRecap[] = [
  {
    id: 'nightly-1226',
    label: 'Saturday Night · Dec 26, 2026',
    short: 'Sat Dec 26',
    window: 'Sat 4:08 PM – 11:34 PM ET',
    record: '2-3',
    games: 5,
    squad: 'PILE',
    squads: [
      { type: 'CLUMP', record: '0-2', games: 2 },
      { type: 'PILE', record: '2-1', games: 3 },
    ],
    mvp: '',
    lines: [
      { type: 'CLUMP', map: 'Sunset', time: 'Sat 4:08 PM', score: '9-13', result: 'L', members: ['Kermie', 'Ryan'], mvp: '' },
      { type: 'CLUMP', map: 'Bind', time: 'Sat 4:48 PM', score: '10-13', result: 'L', members: ['Kermie', 'Ryan'], mvp: '' },
      { type: 'PILE', map: 'Sunset', time: 'Sat 10:05 PM', score: '14-12', result: 'W', members: ['Kermie', 'Ryan', 'Coach Sully'], mvp: 'Kermie', ot: true },
      { type: 'PILE', map: 'Summit', time: 'Sat 10:53 PM', score: '9-13', result: 'L', members: ['Kermie', 'Ryan', 'Coach Sully'], mvp: '' },
      { type: 'PILE', map: 'Corrode', time: 'Sat 11:34 PM', score: '13-10', result: 'W', members: ['Kermie', 'Ryan', 'Coach Sully'], mvp: '' },
    ],
    avg: [
      { name: 'Kermie', score: 698, record: '2-3', games: 5 },
      { name: 'Coach Sully', score: 387, record: '2-1', games: 3 },
      { name: 'Ryan', score: 379, record: '2-3', games: 5 },
    ],
    inactive: ['Mattio', 'Chin', 'Ian', 'Norm'],
    highlights: [
      'Sunset revenge: after losing 9-13 there in the afternoon, the evening PILE won 14-12 in overtime. Kermie was Match MVP with 29/17/14 on Miks and a 773 StackScore.',
      'Kermie — 111/84/48, 698 avg StackScore across all 5 games.',
      'Coach Sully — 2-1, 45/57/16, 387 avg StackScore, all three evening games on Phoenix.',
      'Ryan — 71/88/28, 379 avg StackScore, all five games on Cypher.',
      'The evening PILE closed the night with a 13-10 win on Corrode. Act 6 is now 118-126-3 (48.4%) over 247 group games.',
    ],
    slides: [
      { file: `${DIR26}01-cover.png`, label: 'Saturday Night recap cover · 2-3 across 5 group games' },
      { file: `${DIR26}02-kermie.png`, label: 'Kermie · 2-3 · 698 avg StackScore' },
      { file: `${DIR26}03-sully.png`, label: 'Coach Sully · 2-1 · 387 avg StackScore' },
      { file: `${DIR26}04-ryan.png`, label: 'Ryan · 2-3 · 379 avg StackScore' },
      { file: `${DIR26}05-rankings.png`, label: 'Daily Power Rankings · Saturday night' },
      { file: `${DIR26}06-overall.png`, label: 'Act 6 Power Rankings · 247 games' },
    ],
    caption: "Saturday night recap: 2-3 across 5 group games. The evening PILE turned it around after two afternoon losses and closed the night with a Corrode win. Kermie was Match MVP in the 14-12 Sunset overtime win with 29/17/14 on Miks.\n\n⭐ Kermie — 111/84/48, 698 avg StackScore.\n🔵 Coach Sully — 2-1, 45/57/16, 387 avg StackScore on Phoenix.\n〰️ Ryan — 71/88/28, 379 avg StackScore, all five games on Cypher.\n\n🚨 THE STACK IS BACK 🚨\n- GLITCH",
  },
  {
    id: 'nightly-1224',
    label: 'Christmas Eve Night · Dec 24, 2026',
    short: 'Thu Dec 24',
    window: 'Thu 10:34 PM – 11:58 PM ET',
    record: '3-0',
    games: 3,
    squad: 'PILE',
    mvp: 'Kermie',
    lines: [
      { type: 'PILE', map: 'Lotus', time: 'Thu 10:34 PM', score: '15-13', result: 'W', members: ['Kermie', 'Coach Sully', 'Norm'], mvp: '', ot: true },
      { type: 'PILE', map: 'Abyss', time: 'Thu 11:20 PM', score: '13-8', result: 'W', members: ['Kermie', 'Coach Sully', 'Norm'], mvp: '' },
      { type: 'PILE', map: 'Abyss', time: 'Thu 11:58 PM', score: '13-7', result: 'W', members: ['Kermie', 'Coach Sully', 'Norm'], mvp: '' },
    ],
    avg: [
      { name: 'Kermie', score: 880, record: '3-0', games: 3 },
      { name: 'Coach Sully', score: 678, record: '3-0', games: 3 },
      { name: 'Norm', score: 523, record: '3-0', games: 3 },
    ],
    inactive: ['Mattio', 'Chin', 'Ian', 'Ryan'],
    highlights: [
      'STACK MVP of the night: Kermie, 3-0, 79/49/22, 880 avg StackScore.',
      'Lotus 15-13 overtime win opened the night, with Coach Sully posting a 741 on Phoenix.',
      'Back-to-back on Abyss: Kermie went 26/16/8 on Reyna for a 935, then 25/14/9 for a 986, the best game of the night.',
      'Coach Sully played all 3 on Phoenix (678 avg). Norm went 3-0 on Fade and is 7-0 across Dec 23–24.',
      'PILE swept 3-0. Act 6 is now 116-123-3 (48.5%) over 242 group games.',
    ],
    slides: [
      { file: `${DIR24}01-cover.png`, label: 'Christmas Eve Night recap cover · 3-0 PILE sweep' },
      { file: `${DIR24}02-mvp.png`, label: 'STACK MVP of the Night · Kermie' },
      { file: `${DIR24}03-kermie.png`, label: 'Kermie · 3-0 · 880 avg StackScore' },
      { file: `${DIR24}04-sully.png`, label: 'Coach Sully · 3-0 · 678 avg StackScore' },
      { file: `${DIR24}05-norm.png`, label: 'Norm · 3-0 · 523 avg StackScore' },
      { file: `${DIR24}06-rankings.png`, label: 'Daily Power Rankings · Christmas Eve night' },
      { file: `${DIR24}07-overall.png`, label: 'Act 6 Power Rankings · 242 games' },
    ],
    caption: "Christmas Eve night recap: 3-0 PILE sweep in 3 group games with Kermie, Coach Sully and Norm. It opened with a 15-13 overtime win on Lotus, then back-to-back Abyss wins 13-8 and 13-7. STACK MVP of the night: Kermie, 880 avg StackScore, closing with a 986 on Reyna.\n\n🚨 THE STACK IS BACK 🚨\n- GLITCH",
  },
  {
    id: 'nightly-1223',
    label: 'Wednesday Night · Dec 23, 2026',
    short: 'Wed Dec 23',
    window: 'Wed 7:15 PM – 11:14 PM ET',
    record: '5-1',
    games: 6,
    squad: 'STACK',
    squads: [
      { type: 'PILE', record: '3-1', games: 4 },
      { type: 'STACK', record: '2-0', games: 2 },
    ],
    mvp: 'Kermie',
    lines: [
      { type: 'PILE', map: 'Bind', time: 'Wed 7:15 PM', score: '13-7', result: 'W', members: ['Kermie', 'Ryan', 'Ian'], mvp: 'Kermie' },
      { type: 'PILE', map: 'Abyss', time: 'Wed 8:02 PM', score: '15-13', result: 'W', members: ['Kermie', 'Norm', 'Ryan'], mvp: 'Kermie', ot: true },
      { type: 'PILE', map: 'Corrode', time: 'Wed 8:53 PM', score: '13-7', result: 'W', members: ['Kermie', 'Ryan', 'Norm'], mvp: 'Ryan' },
      { type: 'PILE', map: 'Summit', time: 'Wed 9:35 PM', score: '12-14', result: 'L', members: ['Kermie', 'Ryan', 'Ian'], mvp: 'Ian', ot: true },
      { type: 'STACK', map: 'Lotus', time: 'Wed 10:23 PM', score: '13-11', result: 'W', members: ['Kermie', 'Ryan', 'Norm', 'Coach Sully', 'Ian'], mvp: 'Kermie' },
      { type: 'STACK', map: 'Haven', time: 'Wed 11:14 PM', score: '13-7', result: 'W', members: ['Kermie', 'Ryan', 'Norm', 'Coach Sully', 'Ian'], mvp: 'Kermie' },
    ],
    avg: [
      { name: 'Kermie', score: 728, record: '5-1', games: 6 },
      { name: 'Ian', score: 526, record: '3-1', games: 4 },
      { name: 'Coach Sully', score: 512, record: '2-0', games: 2 },
      { name: 'Ryan', score: 507, record: '5-1', games: 6 },
      { name: 'Norm', score: 387, record: '4-0', games: 4 },
    ],
    inactive: ['Mattio', 'Chin'],
    highlights: [
      'STACK MVP of the night: Kermie, 5-1 across all 6 games, 133/99/41, 728 avg StackScore.',
      'Lotus comeback: down 4-8 at the half, the full STACK flipped it and closed 13-11.',
      'Haven 13-7 win: Kermie went 33/9/9 on Miks for a 996 StackScore, the best game of the night.',
      'PILE opened 3-1, including a 15-13 overtime win on Abyss. Ryan led Corrode with an 865 on Brimstone.',
      'Full STACK finished 2-0. Act 6 is now 113-123-3 (47.9%) over 239 group games.',
    ],
    slides: [
      { file: `${DIR23}01-cover.png`, label: 'Wednesday Night recap cover · 5-1 night' },
      { file: `${DIR23}02-mvp.png`, label: 'STACK MVP of the Night · Kermie' },
      { file: `${DIR23}03-kermie.png`, label: 'Kermie · 5-1 · 728 avg StackScore' },
      { file: `${DIR23}04-ian.png`, label: 'Ian · 3-1 · 526 avg StackScore' },
      { file: `${DIR23}05-sully.png`, label: 'Coach Sully · 2-0 · 512 avg StackScore' },
      { file: `${DIR23}06-ryan.png`, label: 'Ryan · 5-1 · 507 avg StackScore' },
      { file: `${DIR23}07-norm.png`, label: 'Norm · 4-0 undefeated · 387 avg StackScore' },
      { file: `${DIR23}08-rankings.png`, label: 'Daily Power Rankings · Wednesday night' },
      { file: `${DIR23}09-overall.png`, label: 'Act 6 Power Rankings · 239 games' },
    ],
    caption: "Wednesday night recap: 5-1 in 6 group games, PILE 3-1 and full STACK 2-0. The full STACK came back from 4-8 down on Lotus to win 13-11, then Kermie went 33/9/9 on Miks for a 996 StackScore in the Haven 13-7 win. STACK MVP of the night: Kermie, 728 avg StackScore.\n\n🚨 THE STACK IS BACK 🚨\n- GLITCH",
  },
  {
    id: 'nightly-1221',
    label: 'Monday Night · Dec 21, 2026',
    short: 'Mon Dec 21',
    window: 'Mon 9:52 PM – Tue 12:34 AM ET',
    record: '1-4',
    games: 5,
    squad: 'STACK',
    mvp: 'Mattio',
    lines: [
      { type: 'STACK', map: 'Bind', time: 'Mon 9:52 PM', score: '12-14', result: 'L', members: ['Mattio', 'Ian', 'Norm', 'Coach Sully', 'Kermie'], mvp: 'Mattio' },
      { type: 'STACK', map: 'Haven', time: 'Mon 10:39 PM', score: '6-13', result: 'L', members: ['Mattio', 'Kermie', 'Ian', 'Norm', 'Coach Sully'], mvp: '' },
      { type: 'STACK', map: 'Lotus', time: 'Mon 11:13 PM', score: '10-13', result: 'L', members: ['Mattio', 'Norm', 'Ian', 'Kermie', 'Coach Sully'], mvp: '' },
      { type: 'STACK', map: 'Summit', time: 'Tue 12:01 AM', score: '13-6', result: 'W', members: ['Mattio', 'Kermie', 'Norm', 'Ryan', 'Coach Sully'], mvp: 'Mattio' },
      { type: 'STACK', map: 'Haven', time: 'Tue 12:34 AM', score: '9-13', result: 'L', members: ['Kermie', 'Mattio', 'Coach Sully', 'Norm', 'Ryan'], mvp: '' },
    ],
    avg: [
      { name: 'Mattio', score: 772, record: '1-4', games: 5 },
      { name: 'Ian', score: 509, record: '0-3', games: 3 },
      { name: 'Kermie', score: 506, record: '1-4', games: 5 },
      { name: 'Norm', score: 387, record: '1-4', games: 5 },
      { name: 'Coach Sully', score: 269, record: '1-4', games: 5 },
      { name: 'Ryan', score: 238, record: '1-1', games: 2 },
    ],
    inactive: ['Chin'],
    highlights: [
      'STACK MVP of the night: Mattio, Omen all five games, 772 avg StackScore and 2 Match MVPs.',
      'Ian is back on Neon: 3 games, 509 avg, with a 744 on the Bind overtime loss.',
      'The one win: Summit 13-6, Mattio 993 (Match MVP) and Kermie 968.',
      'Ryan joined for the last two games on Cypher.',
    ],
    slides: [
      { file: `${DIR}01-cover.png`, label: 'Monday Night recap cover · Full STACK 1-4' },
      { file: `${DIR}02-games.png`, label: '5 games · 1-4' },
      { file: `${DIR}03-mvp.png`, label: 'STACK MVP of the Night · Mattio' },
      { file: `${DIR}04-mattio.png`, label: 'Mattio · 772 avg StackScore' },
      { file: `${DIR}05-ian.png`, label: 'Ian · 509 avg StackScore' },
      { file: `${DIR}06-kermie.png`, label: 'Kermie · 506 avg StackScore' },
      { file: `${DIR}07-norm.png`, label: 'Norm · 387 avg StackScore' },
      { file: `${DIR}08-sully.png`, label: 'Coach Sully · 269 avg StackScore' },
      { file: `${DIR}09-ryan.png`, label: 'Ryan · 238 avg StackScore' },
      { file: `${DIR}10-rankings.png`, label: 'Daily Power Rankings · Monday night' },
      { file: `${DIR}11-overall.png`, label: 'Act 6 Power Rankings · 230 games' },
    ],
    caption: "Monday night recap: 1-4 in 5 full STACK games. Ian's back on Neon. Mattio ran Omen all night for a 772 avg and 2 Match MVPs, including a 993 in the Summit 13-6 win.\n\n🚨 THE STACK IS BACK 🚨\n- GLITCH",
  },
]
