export function agentIcon(agent: string) {
  return `/agents/${agent.replace('/', '')}_displayIcon.png`
}

const MEET_CARD_VERSION = '1226a'

export function meetCard(name: string) {
  const slug = name === 'Kirsten' ? 'alt_kirsten' : name.toLowerCase().replace(/\s+/g, '_')
  return `/cards/meet_${slug}.png?v=${MEET_CARD_VERSION}`
}

export function meetCardWebp(name: string) {
  const slug = name === 'Kirsten' ? 'alt_kirsten' : name.toLowerCase().replace(/\s+/g, '_')
  return `/cards/meet_${slug}.webp?v=${MEET_CARD_VERSION}`
}

export function webpVariant(src: string) {
  return src.replace(/\.png(\?.*)?$/i, '.webp$1')
}

export function rankLabel(name: string, rank: string) {
  if (name === 'Kirsten') return 'Hall of Fame'
  if (rank === 'GOD') return 'GOD'
  return rank.charAt(0) + rank.slice(1).toLowerCase()
}

export function cleanCopy(text: string) {
  return text
    .replace(/back from no group games/gi, 'back in the mix')
    .replace(/\bno group games\b/gi, 'no group games')
}

export function isOvertime(flags: string[]) {
  return flags.includes('overtime')
}
