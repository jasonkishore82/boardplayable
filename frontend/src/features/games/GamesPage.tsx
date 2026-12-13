import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Avatar } from '../../components/Avatar'
import { CATEGORIES, GAMES, formatPlayers, getGame, type CategoryId, type Game } from '../../games/catalog'
import { GameGlyph } from '../../games/GameGlyph'
import { useBackdrop } from '../../lib/backdrop'
import { useGameHistory, type PlayedGame } from '../../lib/gameHistory'
import { social } from '../../lib/social'
import { useFriendLists } from '../friends/useFriendLists'
import { coverShot, coverStyle } from './covers'
import styles from './GamesPage.module.css'

// The Games home screen. The main column has a search box and category buttons, a large banner for the selected game
// (the arrows step through the list), the games you can play now, and the games you finished recently. The side column
// shows your record in the selected game and lists your friends. Everything comes from the catalog, this device's game history and the
// friends list; nothing is made up.

/** Only games that can be played now. Coming-soon games, showcased or not, stay hidden until they ship. */
const LISTED = GAMES.filter((g) => g.status === 'available')
/** Only the categories that have a game to show. */
const LISTED_CATEGORIES = CATEGORIES.filter((c) => LISTED.some((g) => g.category === c.id))

const categoryLabel = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)?.label ?? id

export function GamesPage() {
  const { user } = useAuth()
  const history = useGameHistory(user?.id)
  // This page has its own flat background. A photo the player chose in Profile still shows, under a veil;
  // the default animated aurora is too loud behind panels of information, so it is covered.
  const photo = !!useBackdrop().src
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CategoryId | 'all'>('all')
  const [selectedId, setSelectedId] = useState<string | undefined>(GAMES.find((g) => g.status === 'available')?.id)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return LISTED.filter(
      (g) =>
        (category === 'all' || g.category === category) &&
        (!q || g.name.toLowerCase().includes(q) || g.description.toLowerCase().includes(q)),
    )
  }, [query, category])
  const playable = shown

  // The selection follows the filters: if the chosen game is filtered out, the first one left takes its place.
  const selected = shown.find((g) => g.id === selectedId) ?? playable[0] ?? shown[0]
  const step = (by: number) => {
    if (!selected || shown.length < 2) return
    const i = shown.indexOf(selected)
    setSelectedId(shown[(i + by + shown.length) % shown.length].id)
  }

  return (
    <div className={styles.page} data-home="" data-photo={photo ? '' : undefined}>
      <h1 className="visually-hidden">Games</h1>

      <div className={styles.main}>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span className="visually-hidden">Search games</span>
            <input
              type="search"
              placeholder="Search games"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </label>
          <Chips category={category} onChoose={setCategory} />
        </div>

        {selected ? (
          <Hero game={selected} onPrev={() => step(-1)} onNext={() => step(1)} canStep={shown.length > 1} />
        ) : (
          <p className={styles.empty}>No games found.</p>
        )}

        {playable.length > 0 && (
          <Shelf title="All games" listKey={category}>
            {playable.map((game, i) => (
              <Card key={game.id} game={game} index={i} selected={game.id === selected?.id} onSelect={setSelectedId} />
            ))}
          </Shelf>
        )}

        <Recent history={history} onSelect={setSelectedId} />
      </div>

      <aside className={styles.side} aria-label="Selected game and friends">
        {selected && <Record game={selected} history={history} />}
        {social && <Friends />}
      </aside>
    </div>
  )
}

/* ---------------- Categories ---------------- */

/** The category buttons, with one highlight that slides to the chosen one rather than jumping. */
function Chips({ category, onChoose }: { category: CategoryId | 'all'; onChoose: (id: CategoryId | 'all') => void }) {
  const row = useRef<HTMLDivElement>(null)
  const [mark, setMark] = useState<{ left: number; width: number } | null>(null)

  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const place = () => {
      const chosen = el.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (chosen) setMark({ left: chosen.offsetLeft, width: chosen.offsetWidth })
    }
    place()
    // fonts loading or the window changing size move the buttons
    const watch = new ResizeObserver(place)
    watch.observe(el)
    return () => watch.disconnect()
  }, [category])

  return (
    <div ref={row} className={styles.chips} role="group" aria-label="Category">
      {mark && (
        <span
          className={styles.chipMark}
          aria-hidden="true"
          style={{ transform: `translateX(${mark.left}px)`, width: mark.width }}
        />
      )}
      {[{ id: 'all' as const, label: 'All' }, ...LISTED_CATEGORIES].map((c) => (
        <button key={c.id} type="button" className={styles.chip} aria-pressed={category === c.id} onClick={() => onChoose(c.id)}>
          {c.label}
        </button>
      ))}
    </div>
  )
}

/* ---------------- Banner ---------------- */

function Hero({ game, onPrev, onNext, canStep }: { game: Game; onPrev: () => void; onNext: () => void; canStep: boolean }) {
  const shot = coverShot(game)
  return (
    <section
      className={styles.hero}
      style={coverStyle(game)}
      aria-label={game.name}
    >
      {/* Words on the left, the in-game screenshot on the right (the game's icon until it has one). */}
      <div className={styles.heroText}>
        <h2 className={styles.heroTitle}>{game.name}</h2>
        <p className={styles.heroDesc}>{game.description}</p>
        <p className={styles.heroMeta}>
          {categoryLabel(game.category)}, {formatPlayers(game.players).toLowerCase()}
        </p>
        <Link to={`/games/${game.id}`} className={styles.playBig} aria-label={`Play ${game.name}`}>
          Play
        </Link>
      </div>
      <div className={styles.heroArt} aria-hidden="true">
        {shot ? <img src={shot} alt="" /> : <GameGlyph id={game.id} size={200} />}
      </div>
      {canStep && (
        <div className={styles.heroNav}>
          <button type="button" onClick={onPrev} aria-label="Previous game">
            <Chevron dir={-1} />
          </button>
          <button type="button" onClick={onNext} aria-label="Next game">
            <Chevron dir={1} />
          </button>
        </div>
      )}
    </section>
  )
}

/* ---------------- Rows of cards ---------------- */

/** `listKey` changes with the filter, so the cards come in afresh and fade up in order. */
function Shelf({ title, listKey, children }: { title: string; listKey: string; children: ReactNode }) {
  return (
    <section className={styles.shelf} aria-label={title}>
      <header className={styles.shelfHead}>
        <h2>{title}</h2>
      </header>
      <ul key={listKey} className={styles.cards}>
        {children}
      </ul>
    </section>
  )
}

function Card({
  game,
  index,
  selected,
  onSelect,
}: {
  game: Game
  index: number
  selected: boolean
  onSelect: (id: string) => void
}) {
  return (
    <li
      className={[styles.card, selected && styles.cardSelected].filter(Boolean).join(' ')}
      style={{ ...coverStyle(game), '--i': index } as CSSProperties}
    >
      {/* The whole card selects the game; the red button plays it. */}
      <button type="button" className={styles.cardSelect} aria-pressed={selected} onClick={() => onSelect(game.id)}>
        <span className={styles.cardArt} aria-hidden="true">
          {coverShot(game) ? (
            <img src={coverShot(game)} alt="" loading="lazy" />
          ) : (
            <GameGlyph id={game.id} size={80} />
          )}
        </span>
        <span className={styles.cardInfo}>
          <span className={styles.cardName}>{game.name}</span>
          <span className={styles.cardMeta}>{categoryLabel(game.category)}</span>
        </span>
      </button>
      <Link to={`/games/${game.id}`} className={styles.cardPlay} aria-label={`Play ${game.name}`}>
        <PlayIcon />
      </Link>
    </li>
  )
}

/* ---------------- Recently played ---------------- */

const RESULT_LABEL = { won: 'Won', lost: 'Lost', draw: 'Draw' } as const

function timeAgo(at: number): string {
  const s = Math.max(1, Math.round((Date.now() - at) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'yesterday' : `${d} days ago`
}

function Recent({ history, onSelect }: { history: PlayedGame[]; onSelect: (id: string) => void }) {
  const recent = history.slice(0, 6)
  return (
    <section className={styles.shelf} aria-label="Recently played">
      <header className={styles.shelfHead}>
        <h2>Recently played</h2>
      </header>
      {recent.length === 0 ? (
        <p className={styles.panelEmpty}>You haven’t finished a game yet.</p>
      ) : (
        <ul className={styles.recent}>
          {recent.map((g) => {
            const game = getGame(g.gameId)
            return (
              <li key={g.id}>
                <button type="button" className={styles.recentItem} onClick={() => game && onSelect(game.id)}>
                  <span className={styles.recentIcon} style={game ? coverStyle(game) : undefined}>
                    <GameGlyph id={g.gameId} size={34} />
                  </span>
                  <span className={styles.recentText}>
                    <b>{game?.name ?? g.title}</b>
                    <small>
                      vs {g.opponent} · {timeAgo(g.at)}
                    </small>
                  </span>
                  <span className={styles.result} data-result={g.result}>
                    {RESULT_LABEL[g.result]}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* ---------------- Side column ---------------- */

function Record({ game, history }: { game: Game; history: PlayedGame[] }) {
  // Solo games have no opponent, so there are no wins to count.
  if (game.players?.max === 1) return null
  const mine = history.filter((h) => h.gameId === game.id)
  const count = (result: PlayedGame['result']) => mine.filter((h) => h.result === result).length
  return (
    <section className={styles.panel} aria-label={`Your ${game.name} record`}>
      <h2 className={styles.panelTitle}>Your {game.name} record</h2>
      {mine.length === 0 ? (
        <p className={styles.panelEmpty}>No games played.</p>
      ) : (
        <dl className={styles.record}>
          <div>
            <dt>Won</dt>
            <dd>{count('won')}</dd>
          </div>
          <div>
            <dt>Lost</dt>
            <dd>{count('lost')}</dd>
          </div>
          <div>
            <dt>Drawn</dt>
            <dd>{count('draw')}</dd>
          </div>
        </dl>
      )}
    </section>
  )
}

function Friends() {
  const { lists, error } = useFriendLists()
  const friends = lists?.friends ?? []
  const waiting = lists?.incoming.length ?? 0
  return (
    <section className={[styles.panel, styles.friendsPanel].join(' ')} aria-label="Friends">
      <header className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Friends</h2>
        <Link to="/friends" className={styles.seeAll}>
          See all
        </Link>
      </header>
      {waiting > 0 && (
        <Link to="/friends" className={styles.requests}>
          {waiting} friend request{waiting === 1 ? '' : 's'} waiting
        </Link>
      )}
      {error ? (
        <p className={styles.panelEmpty}>{error}</p>
      ) : !lists ? (
        <p className={styles.panelEmpty}>Loading…</p>
      ) : friends.length === 0 ? (
        <p className={styles.panelEmpty}>No friends yet. You can add people by username on the Friends page.</p>
      ) : (
        <ul className={styles.friends}>
          {friends.map((f) => (
            <li key={f.friendshipId}>
              <Avatar name={f.username} size={42} />
              <span className={styles.friendName}>{f.username}</span>
              <Link to="/friends" className={styles.friendBtn}>
                Chat
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ---------------- Icons ---------------- */

function PlayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" />
    </svg>
  )
}

function Chevron({ dir }: { dir: 1 | -1 }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={dir === 1 ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
