import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../../components/Button'
import { bpt, formatBpt, type BetQuote } from '../../../lib/bpt'
import { BackArrow } from '../../room/BackArrow'
import { useBoardFit } from '../../room/boardFit'
import { newRoomCode } from '../../room/code'
import styles from '../../room/NewGame.module.css'
import { Field, JoinForm, Option, useBots } from '../../room/NewGameParts'
import roomStyles from '../../room/Room.module.css'
import { Board } from './Board'
import { CLOCK_MINUTES, STARTING_BOARD, type Color } from './rules'

type Opponent = 'friend' | 'computer'
type Mode = 'friendly' | 'bet'

// Quick picks for a stake, within the server's limits (10 to 1,000 BPT; backend/app/betting.py).
const STAKES = [50, 100, 250, 500, 1000]
type Side = Color | 'random'

// The shortest time first and "No clock" last, though the server lists it first.
const TIMES = [...CLOCK_MINUTES.filter((minutes) => minutes > 0), 0]

const START = { board: STARTING_BOARD, last: null, check: null }

/** "Easy Bot" and "Maia 1500" as they read under "Strength": "Easy", "1500". */
const strength = (name: string) => name.replace(/ Bot$/, '').replace(/^Maia /, '')

/** /games/chess: every choice for a new game on one screen, beside the board it will be played on. */
export function NewGame() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('friendly')
  const [stake, setStake] = useState(100)
  const [opponent, setOpponent] = useState<Opponent>('computer')
  const [botId, setBotId] = useState('medium')
  const [minutes, setMinutes] = useState(10)
  const [side, setSide] = useState<Side>('random')
  const [joining, setJoining] = useState(false)
  const { bots, failed, retry } = useBots('chess')
  const boardRef = useRef<HTMLDivElement>(null)
  useBoardFit(boardRef)

  const bot = bots?.find((b) => b.id === botId) ?? bots?.[0]
  const betting = mode === 'bet'
  const quote = useBetQuote(betting, stake, opponent === 'computer' ? bot?.id : undefined)
  // A bet is always played with a clock, so it can't go on for ever.
  const times = betting ? TIMES.filter((time) => time > 0) : TIMES
  const clock = betting && minutes === 0 ? 10 : minutes
  const short = betting && quote.data && quote.data.wallet < stake
  const capped = betting && opponent === 'computer' && quote.data?.cap_left === 0
  const blocked = betting && (!quote.data || short || capped)

  function play() {
    // Picked here rather than on the server, so reloading the page keeps the same side.
    const seat = side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : side
    const params = new URLSearchParams({ room: newRoomCode(), seat, minutes: String(clock) })
    if (opponent === 'computer' && bot) params.set('bot', bot.id)
    if (betting) params.set('stake', String(stake))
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

          {joining && <JoinForm gameId="chess" />}

          <Field
            label="Mode"
            columns={2}
            hint={betting ? 'Play money: BPT can’t be bought or cashed out.' : 'Just for fun. No BPT.'}
          >
            <Option chosen={!betting} onClick={() => setMode('friendly')}>
              Friendly
            </Option>
            <Option chosen={betting} onClick={() => setMode('bet')}>
              Bet
            </Option>
          </Field>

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

          {betting && (
            <Field label="Stake (BPT)" hint={betHint(quote, stake, opponent)}>
              {STAKES.map((amount) => (
                <Option key={amount} chosen={amount === stake} onClick={() => setStake(amount)}>
                  {formatBpt(amount)}
                </Option>
              ))}
            </Field>
          )}
          {short && quote.data && (
            <div className={styles.problem} role="alert">
              <p>Your wallet holds {formatBpt(quote.data.wallet)} BPT.</p>
              <Link to="/bank" className={styles.link}>
                Withdraw from the bank
              </Link>
            </div>
          )}
          {capped && (
            <div className={styles.problem} role="alert">
              <p>You’ve won the most you can from bots today. Play for fun, or bet against a friend.</p>
            </div>
          )}
          {quote.error && (
            <div className={styles.problem} role="alert">
              <p>{quote.error}</p>
            </div>
          )}

          <Field label="Minutes per side">
            {times.map((time) => (
              <Option key={time} chosen={time === clock} onClick={() => setMinutes(time)}>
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

          <Button block className={styles.play} disabled={(opponent === 'computer' && !bot) || blocked} onClick={play}>
            {betting ? `Play for ${formatBpt(stake)} BPT` : 'Play'}
          </Button>
        </section>
      </div>
    </div>
  )
}

type Quote = { data: BetQuote | null; error: string }

/** What the chosen bet pays, from the server, which knows the player's rating and wallet. */
function useBetQuote(betting: boolean, stake: number, bot: string | undefined): Quote {
  const [quote, setQuote] = useState<Quote>({ data: null, error: '' })
  useEffect(() => {
    if (!betting) return undefined
    let alive = true
    setQuote({ data: null, error: '' })
    bpt.betQuote(stake, bot).then(
      (data) => alive && setQuote({ data, error: '' }),
      () => alive && setQuote({ data: null, error: 'Can’t reach the bank. Try again in a moment.' }),
    )
    return () => {
      alive = false
    }
  }, [betting, stake, bot])
  return quote
}

/** "Win +475 · lose 250 · draw: stake back", and the fee, against a friend; against the computer, a loss includes
 *  leaving mid-game. */
function betHint({ data }: Quote, stake: number, opponent: Opponent): string {
  if (!data) return 'Loading…'
  const lose = opponent === 'computer' ? 'lose or leave' : 'lose'
  const fee = data.fee ? ` · ${formatBpt(data.fee)} BPT fee from the pot` : ''
  return `Win +${formatBpt(data.win)} · ${lose} ${formatBpt(stake)} · draw: stake back${fee}`
}
