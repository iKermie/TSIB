export interface LiveSessionConfig {
  active: boolean
  mode: 'CLUMP' | 'PILE' | 'STACK'
  label: string
  game: string
  players: string[]
  startedAt: string
}

// Default shown before /api/live-session answers (and if it is unavailable).
// Kermie controls the live state from the site itself (EDIT LIVE on the card).
export const LIVE_SESSION: LiveSessionConfig = {
  active: false,
  mode: 'STACK',
  label: 'THE STACK IS CURRENTLY STACKING',
  game: '5-Stack · Valorant Competitive',
  players: ['Kermie', 'Ryan', 'Ian', 'Norm', 'Coach Sully'],
  startedAt: '2026-12-23T20:51:00-05:00',
}

// Core Stackers shown on the LIVE card: everyone in the live players list lights up,
// the rest render unlit.
export const LIVE_CARD_ROSTER: string[] = ['Kermie', 'Ryan', 'Ian', 'Norm', 'Coach Sully', 'Chin', 'Mattio']

// Headline + mode badge follow how many Stackers are lit.
export function liveSessionCopy(count: number): { label: string; game: string } {
  if (count <= 0) return { label: 'THE STACK IS LIVE', game: 'LIVE · Valorant Competitive' }
  if (count === 1) return { label: 'SOLO QUEUE LIVE', game: 'Solo · Valorant Competitive' }
  if (count === 2) return { label: 'THE STACK IS CURRENTLY CLUMPING', game: '2-Clump · Valorant Competitive' }
  if (count === 3) return { label: 'THE STACK IS CURRENTLY PILING', game: '3-Pile · Valorant Competitive' }
  if (count === 4) return { label: '4-STACK IN QUEUE', game: '4-Stack · Valorant Competitive' }
  if (count === 5) return { label: 'THE STACK IS CURRENTLY STACKING', game: '5-Stack · Valorant Competitive' }
  return { label: 'THE STACK IS LIVE', game: count + '-Stack · Valorant Competitive' }
}
