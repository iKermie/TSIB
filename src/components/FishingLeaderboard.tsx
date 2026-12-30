import { RankBadge, isRodRank, rankFromCatches, rosterIdForName, type RodRankMap } from './RodRank'
import './FishingLeaderboard.css'

interface Entry {
  id: string
  player: string
  fish: string
  rarity: string
  weight: number
  updatedAt: string
}

const STARTING_RANK = rankFromCatches(0)

export default function FishingLeaderboard({ board, rodRanks, playerName, colors, shortDate }: {
  board: Entry[]
  rodRanks: RodRankMap | null
  playerName: string | null | undefined
  colors: Record<Entry['rarity'], string>
  shortDate: (iso: string) => string
}) {
  return (
    <div className="sf-board">
      <div className="sf-board-cols" data-testid="fishing-board-columns">
        <span className="sf-col-place">#</span>
        <span className="sf-col-player">Player<span className="sf-board-mobile"> / Rod Rank</span></span>
        <span className="sf-col-rank">Rod Rank</span>
        <span className="sf-col-caught">Fish Caught</span>
        <span className="sf-col-weight">Biggest Catch</span>
      </div>
      <ol className="flappy-board-list sf-board-list" aria-label="Biggest catch leaderboard">
        {board.map((entry, i) => {
          const place = i + 1
          const mine = playerName && entry.player.toLowerCase() === playerName.toLowerCase()
          const id = rosterIdForName(entry.player)
          const served = id && rodRanks && Object.prototype.hasOwnProperty.call(rodRanks, id) ? rodRanks[id] : null
          const rk = rodRanks ? (isRodRank(served) ? served : STARTING_RANK) : null
          const caught = rk && Number.isInteger(rk.catches) && rk.catches > 0 ? rk.catches : 0
          return (
            <li key={entry.id} className={'place-' + Math.min(place, 4) + (mine ? ' mine' : '')}>
              <span className="flappy-place">{place === 1 ? '♛' : ''}#{place}</span>
              <div className="sf-board-player">
                <b className="sf-board-name" title={entry.player}>{entry.player}</b>
                {rk ? (
                  <span className="rr-board-badge" style={{ ['--rr-a' as string]: rk.accent, ['--rr-c' as string]: rk.color }} data-testid="fishing-board-rank" title={rk.name + ' rod · ' + caught + ' fish'}>
                    <RankBadge rank={rk} size={30} /><span>{rk.name}</span>
                  </span>
                ) : (
                  <span className="sf-board-unknown" aria-label="Rod rank unavailable">—</span>
                )}
              </div>
              <span className="sf-board-caught" data-testid="fishing-board-caught" aria-label={rk ? caught + ' fish caught' : 'Fish caught unavailable'}>
                {rk ? caught.toLocaleString('en-US') : '—'}
              </span>
              <strong className="sf-board-weight" aria-label={'Biggest catch ' + entry.weight.toFixed(1) + ' lb'}>{entry.weight.toFixed(1)} lb</strong>
              <div className="sf-board-details">
                <span className="flappy-tier" style={{ color: colors[entry.rarity] }}>{entry.fish}</span>
                <span className="muted">{shortDate(entry.updatedAt)}</span>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
