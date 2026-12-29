import { useState } from 'react'

export interface LbRow { playerId: string; name: string; net: number; hands: number; rounds: number; wins: number; losses: number; pushes: number; blackjacks: number; wagered: number; biggestWin: number }
export interface LbPayout { playerId: string; name: string; payout: number; wagered: number; net: number; blackjack: boolean; at: string | null }
export interface BjBoard { leaderboard: LbRow[]; biggestPayouts: LbPayout[] }


const fmt = (n: number) => n.toLocaleString('en-US')
const signedNet = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n))
const netCls = (n: number) => n > 0 ? 'rr-net-up' : n < 0 ? 'rr-net-down' : 'rr-net-flat'

export function BlackjackLeaderboard({ board, failed, testMode }: { board: BjBoard | null; failed: boolean; testMode: boolean }) {
  const [tab, setTab] = useState<'players' | 'hits'>('players')
  return (
    <div className="rr-lb bj-lb" data-testid="bj-leaderboard">
      <div className="rr-lb-head">
        <div>
          <div className="kicker">{testMode ? 'Preview test chips only · this browser' : 'Real Stack Cash only · ranked by net winnings'}</div>
          <h3>Stack Cash StackJack Leaderboard</h3>
        </div>
        <div className="rr-lb-tabs" role="tablist" aria-label="StackJack leaderboard view">
          <button type="button" role="tab" aria-selected={tab === 'players'} className={'chip ' + (tab === 'players' ? 'active' : '')} onClick={() => setTab('players')} data-testid="bj-lb-tab-players">Players</button>
          <button type="button" role="tab" aria-selected={tab === 'hits'} className={'chip ' + (tab === 'hits' ? 'active' : '')} onClick={() => setTab('hits')} data-testid="bj-lb-tab-hits">Biggest Payouts</button>
        </div>
      </div>
      {!board ? (
        <p className="rr-lb-empty">{failed ? 'Leaderboard unavailable right now.' : 'Loading leaderboard…'}</p>
      ) : tab === 'players' ? (
        board.leaderboard.length === 0 ? (
          <p className="rr-lb-empty" data-testid="bj-lb-empty">No StackJack rounds on the board yet — deal a hand to claim #1.</p>
        ) : (
          <div className="rr-lb-scroll">
            <table className="rr-lb-table" data-testid="bj-lb-players">
              <thead><tr><th>#</th><th>Player</th><th>Net SC</th><th>Hands</th><th>Blackjacks</th><th>Biggest Win</th></tr></thead>
              <tbody>
                {board.leaderboard.map((r, i) => (
                  <tr key={r.playerId} className={i === 0 ? 'rr-lb-top' : ''}>
                    <td>{i === 0 ? '👑 1' : i + 1}</td>
                    <td className="rr-lb-player">{r.name}</td>
                    <td className={netCls(r.net)}>{signedNet(r.net)}</td>
                    <td title={r.wins + ' won · ' + r.losses + ' lost · ' + r.pushes + ' pushed'}>{fmt(r.hands)}</td>
                    <td>{fmt(r.blackjacks)}</td>
                    <td className="rr-lb-payout">{fmt(r.biggestWin)} SC</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : board.biggestPayouts.length === 0 ? (
        <p className="rr-lb-empty">No winning StackJack rounds yet.</p>
      ) : (
        <div className="rr-lb-scroll">
          <table className="rr-lb-table" data-testid="bj-lb-hits">
            <thead><tr><th>#</th><th>Player</th><th>Payout</th><th>Bet</th><th>Net</th><th className="rr-lb-when">When</th></tr></thead>
            <tbody>
              {board.biggestPayouts.map((h, i) => (
                <tr key={h.playerId + '-' + (h.at ?? i) + '-' + i} className={i === 0 ? 'rr-lb-top' : ''}>
                  <td>{i === 0 ? '👑 1' : i + 1}</td>
                  <td className="rr-lb-player">{h.name}{h.blackjack && <small className="bj-lb-tag">Blackjack</small>}</td>
                  <td className="rr-lb-payout">{fmt(h.payout)} SC</td>
                  <td>{fmt(h.wagered)}</td>
                  <td className={netCls(h.net)}>{signedNet(h.net)}</td>
                  <td className="rr-lb-when muted">{h.at ? new Date(h.at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="bj-lb-note">Every finished round counts. Split hands count separately. Biggest Win is the most profit from one round.</p>
    </div>
  )
}
