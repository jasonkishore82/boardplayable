import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../../components/Button'
import { TextField } from '../../../components/TextField'
import { request } from '../../../lib/http'
import { BackArrow } from '../../room/BackArrow'
import { newRoomCode, parseRoomCode } from '../../room/code'
import roomStyles from '../../room/Room.module.css'
import { Board } from './Board'
import { useBoardFit } from './boardFit'
import styles from './NewGame.module.css'
import { CLOCK_MINUTES, STARTING_BOARD, type Color } from './rules'

type Opponent = 'friend' | 'computer'
type Side = Color | 'random'
type BotInfo = { id: string; name: string; description: string; available: boolean }

// The shortest time first and "No clock" last, though the server lists it first.
const TIMES = [...CLOCK_MINUTES.filter((minutes) => minutes > 0), 0]

const START = { board: STARTING_BOARD, legal: {}, last: null, check: null }

/** "Easy Bot" and "Maia 1500" as they read under "Strength": "Easy", "1500". */
const strength = (name: string) => name.replace(/ Bot$/, '').replace(/^Maia /, '')

/** /games/chess: every choice for a new game on one screen, beside the board it will be played on. */
export function NewGame() {
  const navigate = useNavigate()
  const [opponent, setOpponent] = useState<Opponent>('computer')
  const [botId, setBotId] = useState('medium')
  const [minutes, setMinutes] = useState(10)
  const [side, setSide] = useState<Side>('random')
  const [joining, setJoining] = useState(false)
  const { bots, failed, retry } = useBots()
  const boardRef = useRef<HTMLDivElement>(null)
  useBoardFit(boardRef)

  const bot = bots?.find((b) => b.id === botId) ?? bots?.[0]

  function play() {
    // Picked here rather than on the server, so reloading the page keeps the same side.
    const seat = side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : side
    const params = new URLSearchParams({ room: newRoomCode(), seat, minutes: String(minutes) })
    if (opponent === 'computer' && bot) params.set('bot', bot.id)
    navigate(`/games/chess?${params}`)
  }

  return (
    <div className={roomStyles.table} data-wide="">
      <div className={roomStyles.top}>
        <Link to="/games" className={roomStyles.back}>
          <BackArrow /> Games
        </Link>
      </div>
      <div className={roomStyles.cols} data-side="right">
        {/* Only a picture of the board: nothing on it can be pressed, so it is hidden from screen readers. */}
        <div className={styles.preview} ref={boardRef} aria-hidden="true" inert>
          <Board
            game={START}
            flipped={side === 'black'}
            selected={null}
            targets={[]}
            enabled={() => false}
            onSquare={() => {}}
          />
        </div>

        <section className={styles.panel} aria-labelledby="new-game">
          <header className={styles.head}>
            <h1 id="new-game" className={styles.title}>
              New chess game
            </h1>
            <button type="button" className={styles.link} aria-expanded={joining} onClick={() => setJoining(!joining)}>
              {joining ? 'Cancel' : 'Join with a code'}
            </button>
          </header>

          {joining && <JoinForm />}

          <Field label="Opponent" columns={2}>
            <Option chosen={opponent === 'friend'} onClick={() => setOpponent('friend')}>
              Friend
            </Option>
            <Option chosen={opponent === 'computer'} onClick={() => setOpponent('computer')}>
              Computer
            </Option>
          </Field>

          {opponent === 'computer' &&
            (failed ? (
              <div className={styles.problem} role="alert">
                <p>Can’t reach the game server.</p>
                <Button variant="secondary" onClick={retry}>
                  Try again
                </Button>
              </div>
            ) : (
              <Field label="Strength" hint={bot?.description ?? 'Loading…'}>
                {bots?.map((b) => (
                  <Option key={b.id} chosen={b.id === bot?.id} onClick={() => setBotId(b.id)}>
                    {strength(b.name)}
                  </Option>
                ))}
              </Field>
            ))}

          <Field label="Minutes per side">
            {TIMES.map((time) => (
              <Option key={time} chosen={time === minutes} onClick={() => setMinutes(time)}>
                {time === 0 ? 'No clock' : time}
              </Option>
            ))}
          </Field>

          <Field label="Play as" columns={3}>
            {(['white', 'random', 'black'] as const).map((option) => (
              <Option key={option} chosen={side === option} onClick={() => setSide(option)}>
                {option[0].toUpperCase() + option.slice(1)}
              </Option>
            ))}
          </Field>

          <Button block className={styles.play} disabled={opponent === 'computer' && !bot} onClick={play}>
            Play
          </Button>
        </section>
      </div>
    </div>
  )
}

/** The computer opponents this server can play, strongest last. */
function useBots() {
  const [bots, setBots] = useState<BotInfo[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    setFailed(false)
    request<BotInfo[]>('/v1/bots?game=chess').then(
      (list) => alive && setBots(list.filter((bot) => bot.available)),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [attempt])

  return { bots, failed, retry: () => setAttempt((n) => n + 1) }
}

function JoinForm() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')

  function join(event: FormEvent) {
    event.preventDefault()
    const parsed = parseRoomCode(code)
    if (parsed) navigate(`/games/chess?room=${parsed}`)
    else setError('That isn’t a game code. Enter the 6-digit code or paste the invite link.')
  }

  return (
    <form className={styles.join} onSubmit={join} noValidate>
      <TextField
        label="Game code or invite link"
        autoFocus
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={code}
        onChange={(event) => {
          setCode(event.target.value)
          setError('')
        }}
        error={error || undefined}
      />
      <Button type="submit" variant="secondary" disabled={!code.trim()}>
        Join game
      </Button>
    </form>
  )
}

function Field({
  label,
  columns,
  hint,
  children,
}: {
  label: string
  /** How many to a row, all the same width. Without it they share one row, each as wide as its word needs. */
  columns?: number
  hint?: string
  children: ReactNode
}) {
  return (
    <div className={styles.field} role="group" aria-label={label}>
      <div className={styles.caption}>
        <span className={styles.label} aria-hidden="true">
          {label}
        </span>
        {hint && (
          <p className={styles.hint} aria-live="polite">
            {hint}
          </p>
        )}
      </div>
      <div className={styles.options} style={columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : { gridAutoFlow: 'column' }}>
        {children}
      </div>
    </div>
  )
}

function Option({
  chosen,
  onClick,
  children,
}: {
  chosen: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={styles.option}
      aria-pressed={chosen}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
