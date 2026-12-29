import { slugForName } from '../lib/players'

import { useState, type CSSProperties, type ReactNode } from 'react'
import { PinDialog, RankCard, SkinArt } from './CaseUI'
import { SessionActions } from './RememberBrowser'
import { StackTrakBadge, showcaseBadges } from './FeaturePanels'
import {
  EMPTY, GAMES, MAX_SHOWCASE, caseAction, entryKey, errorText, playerIdFor,
  rarityOf, skinById, useCases, variantOf, useGameRanks,
} from '../lib/cases'

function Showcase({ name }: { name: string }) {
  const data = useCases()
  const id = playerIdFor(name)
  const collection = id ? (data.cases[id] ?? EMPTY) : EMPTY
  const [editing, setEditing] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const unlocked = Boolean(id && editing && data.session === id)

  const shownGames = collection.showcase.flatMap((e) => e.type === 'game' ? [e.gameId] : [])
  const rankIds = !id || unlocked ? GAMES.map((g) => g.id) : shownGames
  const ranks = useGameRanks(name, rankIds)

  async function act(body: Record<string, unknown>) {
    if (!id || !unlocked || busy) return
    setBusy(true)
    setError('')
    const r = await caseAction(id, body)
    setBusy(false)
    if (!r.ok) {
      setError(r.status === 401 ? 'Enter your PIN again to edit this Showcase.' : errorText(r))
      if (r.status === 401) setEditing(false)
    }
  }

  const full = collection.showcase.length >= MAX_SHOWCASE
  const guestRanks = !id ? GAMES.filter((g) => ranks[g.id]?.place) : []

  return (
    <aside className="cs-showcase" aria-label={name + '’s Showcase'} data-testid="profile-showcase" data-player={name}>
      <div className="cs-showcase-head">
        <div>
          <div className="kicker">{name}’s collection</div>
          <h2>Showcase</h2>
        </div>
        <span className="cs-showcase-count">{id ? collection.showcase.length + '/' + MAX_SHOWCASE : guestRanks.length}</span>
      </div>

      {id && (
        <div className="cs-showcase-controls">
          {unlocked ? (
            <button type="button" className="cs-btn primary" disabled={busy} onClick={() => { setEditing(false); setError('') }}>Done editing</button>
          ) : (
            data.session === id ? (
              <button type="button" className="cs-btn" data-testid="showcase-edit" disabled={!data.loaded || Boolean(data.error)} onClick={() => { setError(''); setEditing(true) }}>Edit Showcase</button>
            ) : (
              <button type="button" className="cs-btn" disabled={!data.loaded || Boolean(data.error)} onClick={() => { setError(''); setPinOpen(true) }}>Edit Showcase · PIN</button>
            )
          )}
          {data.session === id && <SessionActions playerId={id} disabled={busy} onSignedOut={() => setEditing(false)} />}
        </div>
      )}
      {data.error && id && <p className="cs-error" role="alert">{data.error}</p>}
      {error && <p className="cs-error" role="alert">{error}</p>}

      {showcaseBadges(collection.inventory).length > 0 && (
        <div className="cs-badges" data-testid="showcase-badges">
          {showcaseBadges(collection.inventory).map((badge) => <span key={badge} className="cs-badge">{badge}</span>)}
        </div>
      )}
      <div className="cs-showcase-list">
        {collection.showcase.map((entry, index) => {
          const key = entryKey(entry)
          let content: ReactNode = null
          let color = '#ffd73c'
          if (entry.type === 'skin') {
            const item = collection.inventory.find((i) => i.id === entry.itemId)
            const skin = item ? skinById(item.skinId) : undefined
            if (!skin) return null
            color = rarityOf(skin).color
            const variant = variantOf(skin, item?.variantId)
            content = <>
              <SkinArt skin={skin} variant={variant} compact />
              <div className="cs-showcase-copy">
                <span className="cs-rarity">{rarityOf(skin).label}</span>
                <StackTrakBadge on={item?.stackTrak} />
                <strong>{skin.name}</strong>
                <span className="cs-muted">{skin.weapon}{skin.variants.length > 1 ? ' · ' + variant.name : ''}</span>
              </div>
            </>
          } else {
            const game = GAMES.find((g) => g.id === entry.gameId)
            if (!game) return null
            content = <RankCard name={game.name} rank={ranks[game.id]} />
          }
          return (
            <article className="cs-showcase-item" key={key} data-testid="showcase-item" data-kind={entry.type} data-key={key}
              style={{ '--rarity': color } as CSSProperties}>
              {content}
              {unlocked && (
                <div className="cs-showcase-edit">
                  <button type="button" className="cs-btn small" aria-label="Move up" disabled={busy || index === 0} onClick={() => void act({ action: 'showcase_move', key, direction: -1 })}>↑</button>
                  <button type="button" className="cs-btn small" aria-label="Move down" disabled={busy || index === collection.showcase.length - 1} onClick={() => void act({ action: 'showcase_move', key, direction: 1 })}>↓</button>
                  <button type="button" className="cs-btn small" disabled={busy} onClick={() => void act({ action: 'showcase_remove', key })}>Remove</button>
                </div>
              )}
            </article>
          )
        })}

        {!id && guestRanks.map((g) => (
          <article className="cs-showcase-item" key={g.id} data-testid="showcase-item" data-kind="game" style={{ '--rarity': '#ffd73c' } as CSSProperties}>
            <RankCard name={g.name} rank={ranks[g.id]} />
          </article>
        ))}

        {id && collection.showcase.length === 0 && (
          <div className="cs-showcase-empty">
            <div className="cs-empty-diamond" aria-hidden="true">◇</div>
            <p>{data.loaded ? 'Nothing on display yet.' : 'Loading Showcase…'}</p>
            <span className="cs-muted">Add opened skins or game placements here.</span>
          </div>
        )}
        {!id && guestRanks.length === 0 && (
          <div className="cs-showcase-empty">
            <div className="cs-empty-diamond" aria-hidden="true">◇</div>
            <p>No game placements yet.</p>
          </div>
        )}
      </div>

      {!id && <p className="cs-muted cs-guest-note">{name}’s game placements appear here automatically. Editing skins requires a StackMarket PIN account, which this guest profile doesn’t have.</p>}

      {unlocked && (
        <div className="cs-editor" data-testid="showcase-editor">
          {full && <p className="cs-error">Showcase is full. Remove an item to add another.</p>}
          <h3>Game placements</h3>
          <div className="cs-editor-list">
            {GAMES.map((g) => {
              const rank = ranks[g.id]
              const added = shownGames.includes(g.id)
              return (
                <div className="cs-editor-row" key={g.id} data-testid={'rank-option-' + g.id}>
                  <div>
                    <strong>{g.name}</strong>
                    <span className="cs-muted">{!rank ? 'Loading…' : rank.place ? '#' + rank.place + ' · ' + rank.detail : rank.detail}</span>
                  </div>
                  <button type="button" className="cs-btn small" aria-label={(added ? 'Added ' : 'Add ') + g.name}
                    disabled={busy || full || added || !rank?.place}
                    onClick={() => void act({ action: 'showcase_add', type: 'game', gameId: g.id })}>{added ? 'Added' : 'Add'}</button>
                </div>
              )
            })}
          </div>
          <h3>Skins</h3>
          {collection.inventory.length === 0 && <p className="cs-muted">No skins yet.</p>}
          <div className="cs-editor-list">
            {collection.inventory.map((item) => {
              const skin = skinById(item.skinId)
              if (!skin) return null
              const added = collection.showcase.some((e) => e.type === 'skin' && e.itemId === item.id)
              const variant = variantOf(skin, item.variantId)
              return (
                <div className="cs-editor-row cs-editor-skin-row" key={item.id} style={{ '--rarity': rarityOf(skin).color } as CSSProperties}>
                  <div className="cs-editor-thumb"><SkinArt skin={skin} variant={variant} compact /></div>
                  <div className="cs-editor-copy"><strong>{skin.name}</strong><StackTrakBadge on={item.stackTrak} /><span className="cs-rarity">{skin.weapon} · {rarityOf(skin).label}{skin.variants.length > 1 ? ' · ' + variant.name : ''}</span></div>
                  <button type="button" className="cs-btn small" aria-label={(added ? 'Added ' : 'Add ') + skin.name}
                    disabled={busy || full || added}
                    onClick={() => void act({ action: 'showcase_add', type: 'skin', itemId: item.id })}>{added ? 'Added' : 'Add'}</button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {id && <a className="cs-btn cs-showcase-open" href={'/#/player/' + slugForName(name) + '/loadout'}>Loadout</a>}

      {pinOpen && id && (
        <PinDialog playerId={id} claimed={Boolean(data.accounts[id]?.claimed)}
          reason={'Only ' + name + ' can edit this Showcase.'}
          onClose={() => setPinOpen(false)}
          onSuccess={() => { setPinOpen(false); setEditing(true) }} />
      )}
    </aside>
  )
}

export function ProfileShowcase({ name }: { name: string }) {
  return <Showcase key={name} name={name} />
}
