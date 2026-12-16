import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/Button'
import { isBotId } from '../../../lib/avatars'
import type { GameEngineProps } from '../../registry'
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

export default function TicTacToe({ roomId, bot, seat }: GameEngineProps) {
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
      top={(context) => <Player {...context} side="top" />}
      bottom={(context) => <Player {...context} side="bottom" />}
      status={(context, tools) => context.game.winner && <Result {...context} {...tools} />}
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
  const note = away ? 'Not connected' : toMove && <span className={styles.toMove}>To move</span>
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

  return (
    <div className={styles.result} role="group" aria-label="Result">
      <p className={styles.resultLine}>{game.winner && resultText(game.winner, game.seats, myId)}</p>
      <div className={styles.resultRow}>
        {mine && (
          <Button disabled={!here || offered} onClick={() => send({ type: 'rematch' })}>
            {!here ? 'Opponent left' : offered ? 'Rematch offered' : game.rematch_offer ? 'Accept rematch' : 'Rematch'}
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
