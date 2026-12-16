import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Avatar } from '../../components/Avatar'
import { GAMES } from '../../games/catalog'
import { GameGlyph } from '../../games/GameGlyph'
import { authBackend } from '../../lib/auth'
import { userAvatarUrl } from '../../lib/avatars'
import { social } from '../../lib/social'
import type { FriendLists } from '../../lib/socialTypes'
import { useGameHistory, type PlayedGame, type Result } from '../../lib/gameHistory'
import {
  PICTURE_TYPES,
  removeProfilePicture,
  setProfilePicture,
  squarePictureToDataUrl,
  useProfilePicture,
} from '../../lib/profilePicture'
import { useFriendLists } from '../friends/useFriendLists'
import styles from './MyProfilePage.module.css'

const RESULT_LABEL: Record<Result, string> = { won: 'Won', lost: 'Lost', draw: 'Drawn' }

/** The player's profile: a picture they can change, their name, their record, the games they have played and their friends. */
export function MyProfilePage() {
  const { user, username } = useAuth()
  const history = useGameHistory(user?.id)
  const own = useProfilePicture(user?.id)
  const file = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'all' | Result>('all')

  // Kept by the server. Null until the first rated chess game, and then it is left out.
  const [rating, setRating] = useState<number | null>(null)
  useEffect(() => {
    if (!authBackend || !user) return
    let live = true
    authBackend.getStats().then(
      (stats) => live && setRating(stats.chessRating),
      () => {},
    )
    return () => {
      live = false
    }
  }, [user])

  const name = username ?? user?.email?.split('@')[0] ?? 'Player'
  const count = (result: Result) => history.filter((g) => g.result === result).length
  const shown = filter === 'all' ? history : history.filter((g) => g.result === filter)

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0]
    event.target.value = ''
    if (!picked || !user) return
    setError('')
    try {
      setProfilePicture(user.id, await squarePictureToDataUrl(picked))
    } catch {
      setError('Couldn’t use that picture. Try a JPEG, PNG, WebP or GIF under 10 MB.')
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.top} aria-label="Profile">
        <Avatar name={name} src={own ?? userAvatarUrl(user?.avatarUrl)} size={112} />
        <div className={styles.who}>
          <h1 className={styles.name}>{name}</h1>
          <p className={styles.meta}>{user?.isGuest ? 'Guest' : user?.email}</p>
          {user?.createdAt && (
            <p className={styles.meta}>
              Joined {new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </p>
          )}
          <div className={styles.actions}>
            <button type="button" className={styles.link} onClick={() => file.current?.click()}>
              {own ? 'Change picture' : 'Add a picture'}
            </button>
            {own && user && (
              <button type="button" className={styles.link} onClick={() => removeProfilePicture(user.id)}>
                Remove picture
              </button>
            )}
            <input ref={file} type="file" accept={PICTURE_TYPES.join(',')} hidden onChange={upload} />
          </div>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </div>
        <dl className={styles.record}>
          <Total label="Played" value={history.length} />
          <Total label="Won" value={count('won')} />
          <Total label="Lost" value={count('lost')} />
          <Total label="Drawn" value={count('draw')} />
          {rating !== null && <Total label="Chess rating" value={rating} />}
        </dl>
      </section>

      <GameRecords history={history} />

      <div className={styles.columns}>
        <section className={styles.history} aria-labelledby="history-title">
          <div className={styles.head}>
            <h2 id="history-title">Game history</h2>
            {history.length > 0 && (
              <div className={styles.filters} role="group" aria-label="Show">
                {(['all', 'won', 'lost', 'draw'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={styles.filter}
                    aria-pressed={filter === option}
                    onClick={() => setFilter(option)}
                  >
                    {option === 'all' ? 'All' : RESULT_LABEL[option]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className={styles.panel}>
            {shown.length === 0 ? (
              <p className={styles.empty}>
                {history.length === 0
                  ? 'You haven’t finished a game yet. Results are saved on this device only.'
                  : 'No games with that result.'}
              </p>
            ) : (
              <ul className={styles.list}>
                {shown.map((game) => (
                  <Row key={game.id} game={game} />
                ))}
              </ul>
            )}
          </div>
        </section>

        {social && <People />}
      </div>
    </div>
  )
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/** Won, lost and drawn for each game played against someone: every two-player game you can play now, plus any older
 *  one you have results in. Solo games have no opponent, so they are left out. */
function GameRecords({ history }: { history: PlayedGame[] }) {
  const games = GAMES.filter(
    (g) => g.players?.max !== 1 && (g.status === 'available' || history.some((h) => h.gameId === g.id)),
  )
  if (games.length === 0) return null
  return (
    <section aria-labelledby="records-title">
      <div className={styles.head}>
        <h2 id="records-title">Record by game</h2>
      </div>
      <ul className={styles.games}>
        {games.map((game) => {
          const mine = history.filter((h) => h.gameId === game.id)
          const count = (result: Result) => mine.filter((h) => h.result === result).length
          return (
            <li key={game.id} className={styles.game}>
              <div className={styles.gameHead}>
                <GameGlyph id={game.id} size={32} />
                <span className={styles.title}>{game.name}</span>
              </div>
              <dl className={styles.gameRecord}>
                <Total label="Won" value={count('won')} />
                <Total label="Lost" value={count('lost')} />
                <Total label="Drawn" value={count('draw')} />
              </dl>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// The same three lists, with the same names, as the Friends page.
const PEOPLE: { key: keyof FriendLists; label: string; empty: string }[] = [
  { key: 'friends', label: 'Friends', empty: 'No friends yet.' },
  { key: 'incoming', label: 'Requests', empty: 'No friend requests.' },
  { key: 'outgoing', label: 'Sent', empty: 'No requests waiting for an answer.' },
]

function People() {
  const { lists, error } = useFriendLists()
  const [tab, setTab] = useState(PEOPLE[0])
  const people = lists?.[tab.key] ?? []
  return (
    <section aria-label="Friends">
      <div className={styles.head}>
        <div className={styles.filters} role="group" aria-label="Show">
          {PEOPLE.map((option) => (
            <button
              key={option.key}
              type="button"
              className={styles.filter}
              aria-pressed={tab.key === option.key}
              onClick={() => setTab(option)}
            >
              {option.label}
              {!!lists?.[option.key].length && ` (${lists[option.key].length})`}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.panel}>
        {error || !lists || people.length === 0 ? (
          <p className={styles.empty}>{error || (lists ? tab.empty : 'Loading…')}</p>
        ) : (
          <ul className={styles.list}>
            {people.map((person) => (
              <li key={person.friendshipId} className={styles.person}>
                <Avatar name={person.username} size={36} />
                <span className={styles.title}>{person.username}</span>
              </li>
            ))}
          </ul>
        )}
        <Link to="/friends" className={styles.manage}>
          Go to Friends
        </Link>
      </div>
    </section>
  )
}

function Row({ game }: { game: PlayedGame }) {
  return (
    <li className={styles.row}>
      <GameGlyph id={game.gameId} size={36} />
      <span className={styles.what}>
        <span className={styles.title}>{game.title}</span>
        <span className={styles.sub}>
          vs {game.opponent}, {game.moves} {game.moves === 1 ? 'move' : 'moves'}
        </span>
      </span>
      <time className={styles.when} dateTime={new Date(game.at).toISOString()}>
        {new Date(game.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
      </time>
      <span className={styles.result} data-result={game.result}>
        {RESULT_LABEL[game.result]}
      </span>
    </li>
  )
}
