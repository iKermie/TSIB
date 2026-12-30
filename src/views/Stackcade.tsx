import { ChinConnect4 } from '../components/ChinConnect4'
import { DrivingRange } from '../components/DrivingRange'
import { FindLuigi } from '../components/FindLuigi'
import { IzziSolitaire } from '../components/IzziSolitaire'
import { KermieBlackjack } from '../components/KermieBlackjack'
import { KirstenPool } from '../components/KirstenPool'
import { NormUmp } from '../components/NormUmp'
import { PlaneLanding } from '../components/PlaneLanding'
import { RyanRoulette } from '../components/RyanRoulette'
import { StackFishing } from '../components/StackFishing'
import { StackcadeWheel } from '../components/StackcadeWheel'
import { FlappyPhoenix } from './FlappyPhoenix'
import { NeonRocket } from './NeonRocket'
import './Stackcade.css'

export type StackcadeSlug =
  | 'plane'
  | 'golf'
  | 'flappy'
  | 'pool'
  | 'solitaire'
  | 'clump'
  | 'omen'
  | 'fishing'
  | 'stack4'
  | 'neon'
  | 'roulette'
  | 'stackjack'

export interface StackcadeGameMeta {
  slug: StackcadeSlug
  title: string
  icon: string
  tagline: string
  payoutBadge: string
  accent: string
  isNew?: boolean
  host?: string
}

export const STACKCADE_GAMES: StackcadeGameMeta[] = [
  {
    slug: 'plane',
    title: 'Pile-t Plane Landing',
    icon: '✈️',
    tagline: 'Crosswind approach, flaps, landing gear & flare physics.',
    payoutBadge: 'Up to 66 SC / landing',
    accent: '#38bdf8',
    isNew: true,
  },
  {
    slug: 'golf',
    title: 'Stacking Range',
    icon: '⛳',
    tagline: '10-ball target range with clubs, wind & 3-tap swing meter.',
    payoutBadge: 'Up to 150 SC / round',
    accent: '#4ade80',
    isNew: true,
  },
  {
    slug: 'flappy',
    title: 'Flappy Phoenix',
    icon: '🔥',
    tagline: 'Thread the pipes and chase the official Stack board.',
    payoutBadge: '2 SC / pipe',
    accent: '#fb923c',
    host: 'Coach Sully',
  },
  {
    slug: 'pool',
    title: '8 Ball Stack',
    icon: '🎱',
    tagline: 'Classic 8-ball billiards against Easy or Normal AI.',
    payoutBadge: '75 SC win · 5/ball',
    accent: '#a78bfa',
    host: 'Kirsten',
  },
  {
    slug: 'solitaire',
    title: 'Stackitaire',
    icon: '🃏',
    tagline: 'Klondike Stackitaire with fast scoring & leaderboard.',
    payoutBadge: '50 SC win + score',
    accent: '#f472b6',
    host: 'Izzi',
  },
  {
    slug: 'clump',
    title: "C'mon Clump",
    icon: '⚾',
    tagline: 'Call balls & strikes in the daily challenge or practice.',
    payoutBadge: '1 SC / 20 pts',
    accent: '#facc15',
    host: 'Norm',
  },
  {
    slug: 'omen',
    title: 'Find Omen',
    icon: '👁️',
    tagline: 'Spot Omen in the crowd before the clock runs out.',
    payoutBadge: '3 SC / level',
    accent: '#818cf8',
    host: 'Mattio',
  },
  {
    slug: 'fishing',
    title: 'Stack Fishing',
    icon: '🎣',
    tagline: 'Cast for rare catches, upgrade in Pro Shop & reel Sunken Cases.',
    payoutBadge: 'Sell fish + Cases',
    accent: '#2dd4bf',
    host: 'Doof',
  },
  {
    slug: 'stack4',
    title: 'Stack 4',
    icon: '🔴',
    tagline: 'Beat the bot in Connect 4 to unlock up to 3 OG Wheel spins/day.',
    payoutBadge: '3 Wheel spins/day',
    accent: '#f87171',
    host: 'Chin',
  },
  {
    slug: 'neon',
    title: 'Neon Rocket',
    icon: '🚀',
    tagline: 'Live SC crash multiplier — cash out before overload.',
    payoutBadge: 'Live SC Wager',
    accent: '#22d3ee',
    host: 'Ian',
  },
  {
    slug: 'roulette',
    title: 'Roulette',
    icon: '🎡',
    tagline: 'Live SC roulette table with red/black, dozens & straight-ups.',
    payoutBadge: 'Live SC Wager',
    accent: '#ef4444',
    host: 'Ryan',
  },
  {
    slug: 'stackjack',
    title: 'StackJack',
    icon: '🂡',
    tagline: 'Live SC Blackjack table with splits, doubles & leaderboard.',
    payoutBadge: 'Live SC Wager',
    accent: '#f59e0b',
    host: 'Kermie',
  },
]

const ALIASES: Record<string, StackcadeSlug> = {
  plane: 'plane',
  'plane-landing': 'plane',
  landing: 'plane',
  flight: 'plane',
  golf: 'golf',
  'driving-range': 'golf',
  range: 'golf',
  flappy: 'flappy',
  'flappy-phoenix': 'flappy',
  pool: 'pool',
  '8-ball': 'pool',
  '8ball': 'pool',
  solitaire: 'solitaire',
  clump: 'clump',
  ump: 'clump',
  'cmon-clump': 'clump',
  omen: 'omen',
  'find-omen': 'omen',
  wanted: 'omen',
  fishing: 'fishing',
  'stack-fishing': 'fishing',
  stack4: 'stack4',
  'stack-4': 'stack4',
  connect4: 'stack4',
  neon: 'neon',
  'neon-rocket': 'neon',
  roulette: 'roulette',
  stackjack: 'stackjack',
  blackjack: 'stackjack',
}

export const PLAYER_GAME_SLUG: Record<string, { slug: StackcadeSlug; label: string }> = {
  'Coach Sully': { slug: 'flappy', label: 'Flappy Phoenix' },
  Ian: { slug: 'neon', label: 'Neon Rocket' },
  Kermie: { slug: 'stackjack', label: 'StackJack' },
  Ryan: { slug: 'roulette', label: 'Roulette' },
  Chin: { slug: 'stack4', label: 'Stack 4' },
  Mattio: { slug: 'omen', label: 'Find Omen' },
  Kirsten: { slug: 'pool', label: '8 Ball Stack' },
  Norm: { slug: 'clump', label: "C'mon Clump" },
  Doof: { slug: 'fishing', label: 'Stack Fishing' },
  Izzi: { slug: 'solitaire', label: 'Stackitaire' },
}

export function canonicalStackcadeSlug(raw: string | null | undefined): StackcadeSlug | null {
  if (!raw) return null
  const key = raw.trim().toLowerCase()
  return ALIASES[key] ?? null
}

function renderGame(slug: StackcadeSlug) {
  switch (slug) {
    case 'plane': return <PlaneLanding />
    case 'golf': return <DrivingRange />
    case 'flappy': return <FlappyPhoenix embedded />
    case 'pool': return <KirstenPool />
    case 'solitaire': return <IzziSolitaire />
    case 'clump': return <NormUmp />
    case 'omen': return <FindLuigi />
    case 'fishing': return <StackFishing />
    case 'stack4': return <ChinConnect4 />
    case 'neon': return <NeonRocket embedded />
    case 'roulette': return <RyanRoulette />
    case 'stackjack': return <KermieBlackjack />
  }
}

export function Stackcade({ gameSlug, onGo }: { gameSlug: string | null; onGo: (next: string) => void }) {
  const activeSlug = canonicalStackcadeSlug(gameSlug)
  const activeMeta = activeSlug ? STACKCADE_GAMES.find((g) => g.slug === activeSlug) ?? null : null

  if (activeSlug && activeMeta) {
    return (
      <div className="stkc-game-page" data-testid={`stackcade-game-${activeSlug}`}>
        <div className="stkc-game-bar">
          <button type="button" className="stkc-back-btn" onClick={() => onGo('stackcade')}>
            ← Back to Stackcade
          </button>
          <div className="stkc-game-crumb">
            <span>{activeMeta.icon}</span>
            <b>{activeMeta.title}</b>
            <span className="stkc-payout-pill">{activeMeta.payoutBadge}</span>
          </div>
        </div>
        <div className="stkc-game-host">
          {renderGame(activeSlug)}
        </div>
      </div>
    )
  }

  return (
    <div className="stkc-hub" data-testid="stackcade-hub">
      <div className="stkc-hub-head">
        <div>
          <div className="stkc-kicker">THE STACK ARCADE · EARN STACKCASH</div>
          <h1 className="stkc-hub-title">Stackcade</h1>
          <p className="stkc-hub-sub">
            Spin the free Daily Wheel, pick any game, climb the leaderboards, and stack SC.
          </p>
        </div>
      </div>

      <StackcadeWheel />

      <div className="stkc-grid" data-testid="stackcade-grid">
        {STACKCADE_GAMES.map((g) => (
          <a
            key={g.slug}
            href={`#/stackcade/${g.slug}`}
            className="stkc-card"
            data-testid={`stackcade-card-${g.slug}`}
            style={{ ['--stkc-accent' as string]: g.accent }}
            onClick={(e) => {
              e.preventDefault()
              onGo(`stackcade/${g.slug}`)
            }}
          >
            <div className="stkc-card-top">
              <span className="stkc-card-icon" aria-hidden="true">{g.icon}</span>
              <div className="stkc-card-badges">
                {g.isNew && <span className="stkc-badge-new">NEW</span>}
                <span className="stkc-badge-pay">{g.payoutBadge}</span>
              </div>
            </div>
            <h3 className="stkc-card-title">{g.title}</h3>
            <p className="stkc-card-desc">{g.tagline}</p>
            <div className="stkc-card-foot">
              <span className="stkc-card-cta">Play &amp; Leaderboard →</span>
              {g.host && <span className="stkc-card-host">{g.host}</span>}
            </div>
          </a>
        ))}
      </div>
    </div>
  )
}
