// The New game screen's parts, for games that put every choice on one screen beside the board (chess, tic-tac-toe).

import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/Button'
import { TextField } from '../../components/TextField'
import { request } from '../../lib/http'
import { parseRoomCode } from './code'
import styles from './NewGame.module.css'

type BotInfo = { id: string; name: string; description: string; available: boolean }

/** The computer opponents this server can play, strongest last. */
export function useBots(gameId: string) {
  const [bots, setBots] = useState<BotInfo[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    setFailed(false)
    request<BotInfo[]>(`/v1/bots?game=${gameId}`).then(
      (list) => alive && setBots(list.filter((bot) => bot.available)),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [gameId, attempt])

  return { bots, failed, retry: () => setAttempt((n) => n + 1) }
}

/** A game code or an invite link, typed or pasted. */
export function JoinForm({ gameId }: { gameId: string }) {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')

  function join(event: FormEvent) {
    event.preventDefault()
    const parsed = parseRoomCode(code)
    if (parsed) navigate(`/games/${gameId}?room=${parsed}`)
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

/** One choice: its label, a note about what is chosen, and the options in a row. */
export function Field({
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

export function Option({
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
