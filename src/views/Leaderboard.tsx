import { useEffect, useMemo, useState } from 'react'
import { MARKET_LIVE, slipBadge } from '../lib/liveBets'
import {
  inAction,
  liveCash,
  STARTING_CASH,
  type BoardPlayer,
  type MarketBoard,
} from '../lib/marketBoard'
import { formatBetLine, formatCash, type BetStatus } from '../lib/slipParse'

export function Leaderboard({
  board,
  boards,
  activeBoardId,
  onSwitchBoard,
  onCreateBoard,
  onDeleteBoard,
  onAddBettor,
  onGrade,
  onRemove,
  onPaste,
  onClear,
  onSettleMarket,
  onResetBank,
  locked,
  onLockedAction,
}: {
  board: MarketBoard & { name?: string; protected?: boolean }
  boards: { id: string; name: string; protected: boolean }[]
  activeBoardId: string
  onSwitchBoard: (id: string) => void
  onCreateBoard: (name: string, starter: string | null) => string
  onDeleteBoard: (id: string) => void
  onAddBettor: (name: string) => string
  onGrade: (playerId: string, betId: string, status: BetStatus) => void
  onRemove: (playerId: string) => void
  onPaste: (name: string, text: string) => string
  onClear: () => void
  onSettleMarket: (marketId: string, winningSide: string) => void
  onResetBank: () => void
  locked: boolean
  onLockedAction: () => void
}) {
  const guard = (action: () => void) => {
    if (locked) onLockedAction()
    else action()
  }
  const [openId, setOpenId] = useState<string | null>(null)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [name, setName] = useState('')
  const [paste, setPaste] = useState('')
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const [settleMarket, setSettleMarket] = useState(MARKET_LIVE[0].id)
  const [createOpen, setCreateOpen] = useState(false)
  const [boardName, setBoardName] = useState('')
  const [starter, setStarter] = useState('')
  const [boardMessage, setBoardMessage] = useState('')
  const [bettorName, setBettorName] = useState('')
  const [bettorMessage, setBettorMessage] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const activeBoard = boards.find((row) => row.id === activeBoardId)

  useEffect(() => {
    setBettorMessage('')
    setBoardMessage('')
    setConfirmDelete(false)
    setOpenId(null)
  }, [activeBoardId])

  const ranked = useMemo(() => {
    return [...board.players].sort((a, b) => liveCash(b) - liveCash(a) || a.name.localeCompare(b.name))
  }, [board.players])

  const boardText = useMemo(() => {
    const lines = ranked.map((player, index) => (
      `${index + 1}. ${player.name} · ${formatCash(liveCash(player))} · in action ${formatCash(inAction(player))}`
    ))
    return [
      `🚨 ${board.name ?? 'THE STACK'} GAMBLING LEADERBOARD 🚨`,
      'FAKE MONEY · STACKCASH ONLY',
      `${STARTING_CASH.toLocaleString()} starting · +1,000/day StackCash`,
      ...lines,
    ].join('\n')
  }, [ranked, board.name])

  const settleSides = MARKET_LIVE.find((market) => market.id === settleMarket)
  const sides = settleSides?.sides ?? ['Yes', 'No']

  async function copyBoard() {
    await navigator.clipboard.writeText(boardText)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <aside className="leaderboard-panel panel">
      <div className="kicker">FAKE MONEY · STACKCASH ONLY</div>
      <h2>StackCash Leaderboard</h2>

      <label className="board-switcher">
        Board
        <select
          className="field"
          aria-label="Switch board"
          value={activeBoardId}
          onChange={(event) => {
            setConfirmDelete(false)
            onSwitchBoard(event.target.value)
          }}
        >
          {boards.map((row) => (
            <option key={row.id} value={row.id}>{row.name}</option>
          ))}
        </select>
      </label>

      <div className="leaderboard-list">
        {ranked.length === 0 && <div className="empty">No bettors on this board yet.</div>}
        {ranked.map((player, index) => (
          <PlayerRow
            key={player.id}
            rank={index + 1}
            player={player}
            expanded={openId === player.id}
            onToggle={() => setOpenId(openId === player.id ? null : player.id)}
            onRemove={() => guard(() => onRemove(player.id))}
            onGrade={(playerId, betId, status) => guard(() => onGrade(playerId, betId, status))}
          />
        ))}
      </div>

      <button className="ghost board-tools-toggle" type="button" aria-expanded={toolsOpen} onClick={() => setToolsOpen((open) => !open)}>
        Board Tools {toolsOpen ? '▴' : '▾'}
      </button>

      {toolsOpen && (
        <div className="board-tools">
          <div className="board-switcher-row">
            <button className="ghost" type="button" onClick={() => guard(() => setCreateOpen((open) => !open))}>
              {createOpen ? 'Cancel' : '+ Custom Board'}
            </button>
            {activeBoard && !activeBoard.protected && (
              confirmDelete ? (
                <>
                  <button className="ghost" type="button" onClick={() => guard(() => { onDeleteBoard(activeBoard.id); setConfirmDelete(false) })}>Confirm delete</button>
                  <button className="ghost subtle" type="button" onClick={() => setConfirmDelete(false)}>Keep board</button>
                </>
              ) : (
                <button className="ghost subtle" type="button" onClick={() => guard(() => setConfirmDelete(true))}>Delete {activeBoard.name}</button>
              )
            )}
          </div>
          {createOpen && (
            <form
              className="board-create"
              onSubmit={(event) => {
                event.preventDefault()
                const result = onCreateBoard(boardName, starter || null)
                setBoardMessage(result)
                if (!result) {
                  setBoardName('')
                  setStarter('')
                  setCreateOpen(false)
                }
              }}
            >
              <input className="field" type="text" maxLength={40} value={boardName} placeholder="Board name" aria-label="Board name" onChange={(event) => setBoardName(event.target.value)} />
              <select className="field" aria-label="Starting board" value={starter} onChange={(event) => setStarter(event.target.value)}>
                <option value="">Blank board</option>
                <option value="Kermie">Start with Kermie</option>
                <option value="Mattio">Start with Mattio</option>
                <option value="Chin">Start with Chin</option>
                <option value="Coach Sully">Start with Coach Sully</option>
                <option value="Ryan">Start with Ryan</option>
                <option value="Norm">Start with Norm</option>
                <option value="Ian">Start with Ian</option>
                <option value="Kirsten">Start with Kirsten</option>
              </select>
              <button className="solid" type="submit">Create</button>
              {boardMessage && <p className="muted" role="status">{boardMessage}</p>}
            </form>
          )}

          <form
            className="add-bettor"
            onSubmit={(event) => {
              event.preventDefault()
              if (locked) {
                onLockedAction()
                return
              }
              const result = onAddBettor(bettorName)
              setBettorMessage(result)
              if (!result.startsWith('Enter ')) setBettorName('')
            }}
          >
            <label>
              Add a bettor to {board.name ?? 'this board'}
              <span className="add-player">
                <input className="field" type="text" value={bettorName} placeholder="Custom bettor name" aria-label="Custom bettor name" onChange={(event) => setBettorName(event.target.value)} />
                <button className="solid" type="submit">+ Add Bettor</button>
              </span>
            </label>
            {bettorMessage && <p className="muted" role="status">{bettorMessage}</p>}
          </form>

          <div className="leaderboard-actions">
            <span className="muted">+1,000/day StackCash added automatically at midnight ET</span>
            <button className="ghost" type="button" onClick={() => void copyBoard()}>{copied ? 'Copied' : 'Copy Leaderboard for iMessage'}</button>
            <button className="ghost" type="button" onClick={() => guard(onResetBank)}>Reset bank to 2,000 SC</button>
            <button className="ghost subtle" type="button" onClick={() => guard(onClear)}>Clear board</button>
          </div>

          <div className="quick-settle">
            <div className="kicker">Quick settle</div>
            <select className="field" value={settleMarket} onChange={(event) => setSettleMarket(event.target.value)}>
              {MARKET_LIVE.map((market) => (
                <option key={market.id} value={market.id}>{market.title}</option>
              ))}
            </select>
            <div className="status-row">
              {sides.map((side) => (
                <button key={side} className="chip" type="button" onClick={() => guard(() => onSettleMarket(settleMarket, side))}>
                  {side} wins
                </button>
              ))}
            </div>
            {settleSides && <p className="muted">Live line: {settleSides.line}</p>}
          </div>

          <button className="ghost" type="button" onClick={() => guard(() => setPasteOpen((open) => !open))}>
            {pasteOpen ? 'Hide iMessage paste' : 'Paste iMessage Slip'}
          </button>
          {pasteOpen && (
            <form
              className="leaderboard-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (locked) {
                  onLockedAction()
                  return
                }
                const result = onPaste(name, paste)
                setMessage(result)
                if (!result.startsWith('No ') && !result.startsWith('Enter ') && !result.startsWith('Paste ')) setPaste('')
              }}
            >
              <label>
                Name
                <input className="field" type="text" value={name} placeholder="Kermie, Mattio, Coach Sully..." onChange={(event) => setName(event.target.value)} />
              </label>
              <label>
                iMessage Bet Paste
                <textarea
                  className="field"
                  rows={6}
                  value={paste}
                  placeholder={'Positive kill differential holds → Yes · 50 SC @ 2.00x\nMattio vs Coach Sully kill race → Mattio · 100 SC @ 2.00x'}
                  onChange={(event) => setPaste(event.target.value)}
                />
              </label>
              <button className="solid" type="submit">Add pasted slip</button>
              {message && <p className="muted" role="status">{message}</p>}
            </form>
          )}
        </div>
      )}
    </aside>
  )
}

function PlayerRow({
  rank,
  player,
  expanded,
  onToggle,
  onRemove,
  onGrade,
}: {
  rank: number
  player: BoardPlayer
  expanded: boolean
  onToggle: () => void
  onRemove: () => void
  onGrade: (playerId: string, betId: string, status: BetStatus) => void
}) {
  return (
    <article className="leaderboard-row">
      <div className="leaderboard-head">
        <span className="leaderboard-rank">{rank}</span>
        <button className="leaderboard-toggle" type="button" onClick={onToggle}>
          <b>{player.name}</b>
          <span className="muted">{expanded ? 'Hide bets' : 'Show bets'}</span>
        </button>
        <button className="ghost remove-player" type="button" aria-label={`Remove ${player.name}`} onClick={onRemove}>×</button>
      </div>
      <div className="leaderboard-stats">
        <span>Cash <b>{formatCash(liveCash(player))}</b></span>
        <span>In action <b>{formatCash(inAction(player))}</b></span>
      </div>
      {expanded && (
        <div className="leaderboard-bets">
          {player.bets.length === 0 && <span className="muted">No wagers yet.</span>}
          {player.bets.map((bet) => {
            const live = slipBadge(bet.status, bet.title, bet.side, bet.marketId)
            return (
              <div className="leaderboard-bet" key={bet.id} data-slip-status={bet.status}>
                <span>{formatBetLine(bet)}</span>
                <div className="live-line">
                  <span className={`pace ${live.tone}`}>{live.label}</span>
                  <span className="muted">{live.line}</span>
                </div>
                <div className="status-row">
                  {(['open', 'won', 'lost'] as BetStatus[]).map((status) => (
                    <button
                      key={status}
                      type="button"
                      className={`chip ${bet.status === status ? 'active' : ''}`}
                      onClick={() => onGrade(player.id, bet.id, status)}
                    >
                      {status === 'open' ? 'Open' : status === 'won' ? 'Won' : 'Lost'}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </article>
  )
}
