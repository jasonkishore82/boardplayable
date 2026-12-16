import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../../components/Button'
import { formatBpt } from '../../../lib/bpt'
import { BackArrow } from '../../room/BackArrow'
import { betHint, STAKES, useBetQuote } from '../../room/bet'
import { useBoardFit } from '../../room/boardFit'
import { newRoomCode } from '../../room/code'
import styles from '../../room/NewGame.module.css'
import { Field, JoinForm, Option, useBots } from '../../room/NewGameParts'
import roomStyles from '../../room/Room.module.css'
import { Board } from './Board'
import { BOARD_SIZE, type Mark } from './rules'

const GAME_ID = 'tic-tac-toe'
const EMPTY = Array<null>(9).fill(null)

/** /games/tic-tac-toe: every choice for a new game on one screen, beside the board it will be played on. */
export function NewGame() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'friendly' | 'bet'>('friendly')
  const [stake, setStake] = useState(100)
  const [chosenOpponent, setOpponent] = useState<'friend' | 'computer'>('computer')
  const [botId, setBotId] = useState('medium')
  const [side, setSide] = useState<Mark | 'random'>('X')
  const [joining, setJoining] = useState(false)
  const { bots, failed, retry } = useBots(GAME_ID)
  const boardRef = useRef<HTMLDivElement>(null)
  useBoardFit(boardRef, BOARD_SIZE)

  const bot = bots?.find((b) => b.id === botId) ?? bots?.[0]
  const betting = mode === 'bet'
  // The computer can't be bet against here: its bots are either easy to beat every time or can't be beaten, so
  // there is no fair price (backend/app/betting.py). A bet is always against a friend.
  const opponent = betting ? 'friend' : chosenOpponent
  const quote = useBetQuote(betting, stake, undefined, GAME_ID)
  const short = betting && !!quote.data && quote.data.wallet < stake
  const blocked = betting && (!quote.data || short)

  function play() {
    // Picked here rather than on the server, so reloading the page keeps the same side.
    const seat = side === 'random' ? (Math.random() < 0.5 ? 'X' : 'O') : side
    const params = new URLSearchParams({ room: newRoomCode(), seat })
    if (opponent === 'computer' && bot) params.set('bot', bot.id)
    if (betting) params.set('stake', String(stake))
    navigate(`/games/${GAME_ID}?${params}`)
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
          <Board board={EMPTY} lit={[]} mine={null} canPlay={() => false} onPlay={() => {}} />
        </div>

        <section className={styles.panel} aria-labelledby="new-game">
          <header className={styles.head}>
            <h1 id="new-game" className={styles.title}>
              Tic-tac-toe
            </h1>
            <button type="button" className={styles.link} aria-expanded={joining} onClick={() => setJoining(!joining)}>
              {joining ? 'Cancel' : 'Join with a code'}
            </button>
          </header>

          {joining && <JoinForm gameId={GAME_ID} />}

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

          <Field label="Opponent" columns={2} hint={betting ? 'Bets are against a friend only.' : undefined}>
            <Option chosen={opponent === 'friend'} onClick={() => setOpponent('friend')}>
              Friend
            </Option>
            {!betting && (
              <Option chosen={opponent === 'computer'} onClick={() => setOpponent('computer')}>
                Computer
              </Option>
            )}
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
              <Field label="Strength" columns={3} hint={bot?.description ?? 'Loading…'}>
                {bots?.map((b) => (
                  <Option key={b.id} chosen={b.id === bot?.id} onClick={() => setBotId(b.id)}>
                    {b.name.replace(/ Bot$/, '')}
                  </Option>
                ))}
              </Field>
            ))}

          {betting && (
            <Field label="Stake (BPT)" hint={`${betHint(quote, stake, false)} · 30 seconds a move`}>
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
          {quote.error && (
            <div className={styles.problem} role="alert">
              <p>{quote.error}</p>
            </div>
          )}

          <Field label="Play as" columns={3} hint="X starts the first round.">
            {(['X', 'random', 'O'] as const).map((option) => (
              <Option key={option} chosen={side === option} onClick={() => setSide(option)}>
                {option === 'random' ? 'Random' : option}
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
