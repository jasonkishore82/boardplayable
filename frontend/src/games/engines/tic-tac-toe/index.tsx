import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/Button'
import { isBotId } from '../../../lib/avatars'
import { formatBpt } from '../../../lib/bpt'
import type { GameEngineProps } from '../../registry'
import { betResult, betTerms } from '../../room/bet'
import { useBoardFit } from '../../room/boardFit'
import { RoomTable, type TableContext, type TableTools } from '../../room/RoomTable'
import { BoardSlot } from '../../room/tableView'
import '../chess/tokens.css'
import { Board, MarkIcon } from './Board'
import { NewGame } from './NewGame'
import { BOARD_SIZE, canPlay, lastCell, myMark, otherMark, resultText, whatChanged, type TttState } from './rules'
import styles from './TicTacToe.module.css'

const GAME_ID = 'tic-tac-toe'
type Context = TableContext<TttState>

export default function TicTacToe({ roomId, bot, seat, stake }: GameEngineProps) {
  // data-chess switches on the design tokens that chess and tic-tac-toe share (chess/tokens.css).
  const page = (content: ReactNode) => (
    <div className={styles.page} data-chess="">
      <div className={styles.backdrop} aria-hidden="true" />
      {content}
    </div>
  )
  if (!roomId) return page(<NewGame />)
  return page(
    <RoomTable<TttState>
      wide
      gameId={GAME_ID}
      title="Tic-tac-toe"
      code={roomId}
      bot={bot}
      seat={seat}
      stake={stake}
      top={(context) => <Player {...context} side="top" />}
      bottom={(context) => <Player {...context} side="bottom" />}
      status={(context, tools) =>
        context.game.winner ? <Result {...context} {...tools} /> : context.game.bet && <BetStatus {...context} />
      }
      panelTitle="Rounds"
      scores={(context) => <Rounds {...context} />}
      actions={({ game }) => <p className={styles.round}>Round {game.round}</p>}
    >
      {(context) => <Play {...context} />}
    </RoomTable>,
  )
}

function Play({ game, myId, send }: Context) {
  const boardRef = useRef<HTMLDivElement>(null)
  useBoardFit(boardRef, BOARD_SIZE)

  const [announcement, setAnnouncement] = useState('')
  const before = useRef(game)
  useEffect(() => {
    const said = whatChanged(before.current, game, myId)
    before.current = game
    if (said) setAnnouncement(said)
  }, [game, myId])

  // Rematch is gone once the next round starts, so the keyboard carries on from the board.
  const round = useRef(game.round)
  useEffect(() => {
    if (round.current === game.round) return
    round.current = game.round
    if (document.activeElement !== document.body) return
    boardRef.current?.querySelector<HTMLElement>('[data-cell][tabindex="0"]')?.focus({ preventScroll: true })
  }, [game.round])

  const last = lastCell(game)
  return (
    <div className={styles.area}>
      <h1 className={styles.hidden}>Tic-tac-toe</h1>
      <p className={styles.hidden} role="status">
        {announcement}
      </p>
      <div ref={boardRef}>
        <BoardSlot>
          <Board
            board={game.board}
            lit={game.line ?? (last === null || game.winner ? [] : [last])}
            mine={myMark(game, myId)}
            canPlay={(cell) => canPlay(game, myId, cell)}
            onPlay={(cell) => send({ type: 'move', cell })}
          />
        </BoardSlot>
      </div>
    </div>
  )
}

/** One player: their mark, name and rounds won. You are always at the bottom. */
function Player({ game, myId, players, side }: Context & { side: 'top' | 'bottom' }) {
  const mine = myMark(game, myId)
  const bottom = mine ?? 'X'
  const mark = side === 'bottom' ? bottom : otherMark(bottom)
  const seat = game.seats[mark]
  const away = !!seat && !isBotId(seat.id) && !players.some((player) => player.id === seat.id)
  const toMove = !!game.seats.X && !!game.seats.O && !game.winner && game.turn === mark
  const wins = game.scores[mark]
  const seconds = useSecondsLeft(toMove ? game.time_left : null, game.history?.length ?? 0)
  const note = away
    ? 'Not connected'
    : toMove && (
        <span className={styles.toMove}>
          To move
          {seconds !== null && (
            <span className={seconds <= 10 ? styles.lowTime : undefined}>
              {' · '}
              {seconds}s
            </span>
          )}
        </span>
      )
  const label = !mine ? `Player ${mark}` : side === 'bottom' ? `You, playing ${mark}` : `Opponent, playing ${mark}`
  return (
    <div className={styles.player} role="group" aria-label={label}>
      <span className={styles.mark}>
        <MarkIcon mark={mark} />
      </span>
      <span className={styles.name}>{seat ? (seat.username ?? 'Player') : 'Open seat'}</span>
      {note && <span className={styles.note}>{note}</span>}
      <span className={styles.wins}>
        {wins}
        <span className={styles.hidden}>{wins === 1 ? ' round won' : ' rounds won'}</span>
      </span>
    </div>
  )
}

/** How every finished round ended, the latest first. */
function Rounds({ game, myId }: Context) {
  const results = game.results ?? []
  if (results.length === 0) return <p className={styles.noRounds}>No finished rounds.</p>
  return (
    <ol className={styles.rounds} reversed>
      {results
        .map((winner, i) => (
          <li key={i}>
            <span className={styles.roundNumber}>{i + 1}</span>
            {resultText(winner, game.seats, myId)}
          </li>
        ))
        .reverse()}
    </ol>
  )
}

/** Above the rounds once a round is over: who won, and what to do next. */
function Result({ game, myId, players, send, menu }: Context & TableTools) {
  const navigate = useNavigate()
  const mine = myMark(game, myId)
  const other = mine && game.seats[otherMark(mine)]
  const here = !!other && (isBotId(other.id) || players.some((player) => player.id === other.id))
  const offered = !!mine && game.rematch_offer === mine
  // In a bet, the next round is at the same stake: the button says so.
  const stake = game.bet ? ` for ${formatBpt(game.bet.stake)} BPT` : ''

  return (
    <div className={styles.result} role="group" aria-label="Result">
      <p className={styles.resultLine}>{game.winner && resultText(game.winner, game.seats, myId, game.reason)}</p>
      {game.bet?.result && mine && game.bet.result[mine] != null && (
        <p className={styles.betNote}>{betResult(game.bet.result[mine]!, game.bet.stake)}</p>
      )}
      <div className={styles.resultRow}>
        {mine && (
          <Button disabled={!here || offered} onClick={() => send({ type: 'rematch' })}>
            {!here
              ? 'Opponent left'
              : offered
                ? 'Rematch offered'
                : game.rematch_offer
                  ? `Accept rematch${stake}`
                  : `Rematch${stake}`}
          </Button>
        )}
        <Button variant="secondary" onClick={() => navigate(`/games/${GAME_ID}`)}>
          New game
        </Button>
        {menu}
      </div>
    </div>
  )
}

/** In a bet: before the first round, the stake for the friend to accept; then what is riding on the round. */
function BetStatus({ game, myId, send }: Context) {
  const navigate = useNavigate()
  const bet = game.bet
  const mine = myMark(game, myId)
  if (!bet) return null
  const stake = formatBpt(bet.stake)
  if (bet.held) {
    return (
      <p className={styles.betNote}>
        {stake} BPT each on this round. {betTerms(bet)}. 30 seconds a move.
      </p>
    )
  }
  const other = mine && game.seats[otherMark(mine)]
  if (!mine || !other) return null // the invite is showing until a friend sits down
  if (bet.accepted.includes(mine)) {
    return (
      <p className={styles.betNote} role="status">
        Waiting for {other.username ?? 'your opponent'} to accept the {stake} BPT bet.
      </p>
    )
  }
  return (
    <div className={styles.offer} role="group" aria-label="Bet">
      <p>
        This game is a bet of {stake} BPT each round. {betTerms(bet)}
        {bet.fee ? ` (${formatBpt(bet.fee)} BPT fee from the pot)` : ''}. 30 seconds a move. Play money only.
      </p>
      <Button onClick={() => send({ type: 'bet_accept' })}>Accept bet</Button>
      <Button variant="secondary" onClick={() => navigate(`/games/${GAME_ID}`)}>
        Decline
      </Button>
    </div>
  )
}

/** Whole seconds left for the move being timed, counting down between server updates; null when none is timed. */
function useSecondsLeft(timeLeft: number | null | undefined, moves: number): number | null {
  const [now, setNow] = useState(() => Date.now())
  const [since, setSince] = useState(() => Date.now())
  useEffect(() => setSince(Date.now()), [timeLeft, moves])
  useEffect(() => {
    if (timeLeft == null) return undefined
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [timeLeft])
  if (timeLeft == null) return null
  return Math.max(0, Math.ceil((timeLeft - Math.max(0, now - since)) / 1000))
}
