import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Avatar } from '../../../components/Avatar'
import { Button } from '../../../components/Button'
import { playerAvatarUrls } from '../../../lib/avatars'
import { initials } from '../../../lib/initials'
import type { GameEngineProps } from '../../registry'
import { RoomTable, type TableContext } from '../../room/RoomTable'
import { BoardSlot } from '../../room/tableView'
import { Board } from './Board'
import { useBoardFit } from './boardFit'
import styles from './Chess.module.css'
import { NewGame } from './NewGame'
import './tokens.css'
import { Piece } from './Piece'
import { PromotionPicker } from './Promotion'
import { canStep, gameAt, shownPly, type Viewing } from './replay'
import {
  formatClock,
  isPromotion,
  lostPieces,
  materialLead,
  movesText,
  myColor,
  pieceName,
  statusLine,
  type ChessClock,
  type ChessState,
  type Color,
} from './rules'

const GAME_ID = 'chess'
const TITLE = 'Chess'

export default function Chess({ roomId, bot, seat, minutes }: GameEngineProps) {
  // data-chess switches on the chess design tokens (tokens.css) for everything inside.
  const page = (content: ReactNode) => (
    <div className={styles.stage} data-chess="">
      <div className={styles.backdrop} aria-hidden="true" />
      {content}
    </div>
  )

  if (!roomId) return page(<NewGame />)
  return page(<Table key={roomId} code={roomId} bot={bot} seat={seat} minutes={minutes} />)
}

type Stepping = { viewing: Viewing; onView: (viewing: Viewing) => void }

/** The board, a panel for each player, the moves and the buttons. */
function Table({ code, bot, seat, minutes }: { code: string; bot?: string; seat?: string; minutes?: string }) {
  // The earlier position being looked at, shared by the board and the move list.
  const [viewing, onView] = useState<Viewing>(null)
  const stepping = { viewing, onView }
  const player = (side: 'top' | 'bottom') => (context: TableContext<ChessState>) => (
    <PlayerPanel {...context} viewing={viewing} side={side} />
  )
  return (
    <RoomTable<ChessState>
      wide
      gameId={GAME_ID}
      title={TITLE}
      code={code}
      bot={bot}
      seat={seat}
      minutes={minutes}
      top={player('top')}
      bottom={player('bottom')}
      status={(context) => <ResultLine {...context} />}
      scores={({ game }) => <Moves game={game} {...stepping} />}
      actions={(context) => <ResignButton {...context} />}
    >
      {(context) => <Play {...context} {...stepping} />}
    </RoomTable>
  )
}

/** The board, showing the game as it stands or the earlier position the player has gone back to. */
function Play({ game: live, myId, send, viewing, onView }: TableContext<ChessState> & Stepping) {
  const ply = shownPly(live, viewing)
  const game = useMemo(() => gameAt(live, ply), [live, ply])
  const mine = myColor(game, myId)
  const [selected, setSelected] = useState<string | null>(null)
  // A pawn move to the far end that is waiting for the player to choose what the pawn becomes.
  const [promoting, setPromoting] = useState<{ from: string; to: string } | null>(null)

  const bothSeated = !!game.seats.white && !!game.seats.black
  const myTurn = !!mine && mine === game.turn && !game.winner && bothSeated
  const targets = myTurn && selected ? (game.legal[selected] ?? []) : []
  const flipped = mine === 'black' // you always play from the bottom
  // Nothing can be moved until both players are here.
  const waiting = game.live === false
  const boardRef = useRef<HTMLDivElement>(null)
  useBoardFit(boardRef)
  useArrowKeys(live, viewing, onView)

  // The end of a game is always shown, even to someone looking at an earlier move.
  const over = !!live.winner
  useEffect(() => {
    if (over) onView(null)
  }, [over, onView])

  // A piece picked up before stepping back is put down.
  const latest = ply === (live.history?.length ?? 0)
  useEffect(() => {
    if (!latest) setSelected(null)
  }, [latest])

  function pick(square: string) {
    if (targets.includes(square) && selected) {
      // A pawn reaching the far end asks what it should become before the move is sent.
      if (isPromotion(game.board, selected, square)) setPromoting({ from: selected, to: square })
      else send({ type: 'move', from: selected, to: square })
      setSelected(null)
    } else if (game.legal[square] && square !== selected) {
      setSelected(square)
    } else {
      setSelected(null)
    }
  }

  return (
    <div className={styles.area}>
      {promoting && myTurn && mine && (
        <PromotionPicker
          color={mine}
          onPick={(promotion) => {
            send({ type: 'move', ...promoting, promotion })
            setPromoting(null)
          }}
          onCancel={() => setPromoting(null)}
        />
      )}
      <div className={styles.boardWrap} ref={boardRef}>
        <BoardSlot game={game}>
          <Board
            game={game}
            flipped={flipped}
            selected={myTurn && !waiting ? selected : null}
            targets={waiting ? [] : targets}
            enabled={(square) => !waiting && myTurn && (!!game.legal[square] || targets.includes(square))}
            onSquare={pick}
          />
        </BoardSlot>
      </div>
    </div>
  )
}

/** Above the moves once the game is over: who won, and how. */
function ResultLine({ game, myId }: TableContext<ChessState>) {
  if (!game.winner) return null
  return (
    <p className={styles.result} aria-live="polite">
      {statusLine(game, myId)}
    </p>
  )
}

/** Resign, at the foot of the column while you are playing. It asks first, in a pop-up over the page. */
function ResignButton({ game, myId, send }: TableContext<ChessState>) {
  const [asking, setAsking] = useState(false)
  const mine = myColor(game, myId)
  const canResign = !!mine && !!game.seats.white && !!game.seats.black && !game.winner && game.live !== false
  if (!canResign) return null
  return (
    <>
      <Button variant="secondary" onClick={() => setAsking(true)}>
        Resign
      </Button>
      {asking && (
        <ResignDialog
          rated={game.seats.white?.rating != null && game.seats.black?.rating != null}
          onResign={() => {
            send({ type: 'resign' })
            setAsking(false)
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  )
}

/** "Resign this game?" with Keep playing and Resign. Escape or a click outside keeps playing. */
function ResignDialog({
  rated,
  onResign,
  onCancel,
}: {
  rated: boolean
  onResign: () => void
  onCancel: () => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    boxRef.current?.querySelector('button')?.focus() // "Keep playing", the safe choice
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  // Drawn on the page body, so nothing in the top bar can clip it or change where it sits.
  return createPortal(
    <div className={styles.dialogBackdrop} data-chess="" onClick={onCancel} data-export-skip="">
      <div
        ref={boxRef}
        className={styles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="resign-title"
        aria-describedby="resign-text"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="resign-title" className={styles.dialogTitle}>
          Resign this game?
        </h2>
        <p id="resign-text" className={styles.dialogText}>
          {rated ? 'Your opponent wins and your rating goes down.' : 'Your opponent wins.'}
        </p>
        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={onCancel}>
            Keep playing
          </Button>
          <Button variant="danger" onClick={onResign}>
            Resign
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/**
 * The clock as it stands right now. The server sends the time left with each update; between updates the side to
 * move counts down here, ten times a second.
 */
function useLiveClock(clock: ChessClock | null | undefined): ChessClock | null {
  const [tick, setTick] = useState({ at: 0, now: 0 })
  useLayoutEffect(() => {
    const at = performance.now()
    setTick({ at, now: at })
    if (!clock?.running) return
    const id = window.setInterval(() => setTick((t) => ({ ...t, now: performance.now() })), 100)
    return () => window.clearInterval(id)
  }, [clock])
  if (!clock) return null
  if (!clock.running) return clock
  return { ...clock, [clock.running]: Math.max(0, clock[clock.running] - (tick.now - tick.at)) }
}

/** ← and → step through the game, Home and End go to its start and its latest move. Not while typing or in a pop-up. */
function useArrowKeys(game: ChessState, viewing: Viewing, onView: (viewing: Viewing) => void) {
  const go = useRef<(key: string) => boolean>(() => false)
  go.current = (key) => {
    if (!canStep(game)) return false
    const latest = game.history?.length ?? 0
    const ply = shownPly(game, viewing)
    const next = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: latest }[key]
    if (next === undefined || next < 0 || next > latest || next === ply) return false
    onView(next === latest ? null : { round: game.round, ply: next })
    return true
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (document.querySelector('[aria-modal="true"]')) return
      if ((event.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      if (go.current(event.key)) event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** The moves so far, White's and Black's side by side, with the one on the board highlighted. Press any of them to see
 *  that position. On a phone they run along one line. */
function Moves({ game, viewing, onView }: { game: ChessState } & Stepping) {
  const moves = game.history ?? []
  const latest = moves.length
  const ply = shownPly(game, viewing)
  const steps = canStep(game)
  const listRef = useRef<HTMLOListElement>(null)
  const rows = Array.from({ length: Math.ceil(latest / 2) }, (_, i) => [i * 2 + 1, i * 2 + 2])
  const go = (to: number) => onView(to >= latest ? null : { round: game.round, ply: Math.max(0, to) })

  // Keep the highlighted move in view. Only the list scrolls, never the page.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const move = list.querySelector('[aria-current]')
    if (!move) {
      list.scrollTo(0, 0)
      return
    }
    const a = list.getBoundingClientRect()
    const b = move.getBoundingClientRect()
    const margin = 12
    if (b.top < a.top + margin) list.scrollTop -= a.top + margin - b.top
    else if (b.bottom > a.bottom - margin) list.scrollTop += b.bottom - a.bottom + margin
    if (b.left < a.left + margin) list.scrollLeft -= a.left + margin - b.left
    else if (b.right > a.right - margin) list.scrollLeft += b.right - a.right + margin
  }, [ply, latest])

  return (
    <div className={styles.moveList}>
      <ol className={styles.moves} ref={listRef} aria-label="Moves">
        {rows.length === 0 && <li className={styles.noMoves}>No moves yet.</li>}
        {rows.map((pair, i) => (
          <li key={i}>
            <span className={styles.moveNumber}>{i + 1}.</span>
            {pair.map(
              (n) =>
                moves[n - 1] && (
                  <button
                    key={n}
                    type="button"
                    className={styles.move}
                    aria-current={n === ply ? 'true' : undefined}
                    disabled={!steps}
                    onClick={() => go(n)}
                  >
                    {moves[n - 1]}
                  </button>
                ),
            )}
          </li>
        ))}
      </ol>
      <div className={styles.steps}>
        <Step label="First move" icon={icons.first} disabled={!steps || ply === 0} onClick={() => go(0)} />
        <Step label="Previous move" icon={icons.previous} disabled={!steps || ply === 0} onClick={() => go(ply - 1)} />
        <Step label="Next move" icon={icons.next} disabled={ply === latest} onClick={() => go(ply + 1)} />
        {ply < latest ? (
          <button type="button" className={styles.live} onClick={() => onView(null)}>
            {game.winner ? 'Final position' : 'Back to live'}
          </button>
        ) : (
          <CopyMoves moves={moves} />
        )}
      </div>
    </div>
  )
}

function Step({ label, icon, ...button }: { label: string; icon: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={styles.step} aria-label={label} title={label} {...button}>
      <svg {...iconProps} width={18} height={18}>
        {icon}
      </svg>
    </button>
  )
}

function CopyMoves({ moves }: { moves: string[] }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    const text = movesText(moves)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copy the moves', text)
    }
  }

  return (
    <button type="button" className={styles.copyMoves} disabled={moves.length === 0} onClick={copy}>
      <svg {...iconProps} width={16} height={16}>
        {copied ? icons.check : icons.copy}
      </svg>
      <span aria-live="polite">{copied ? 'Copied' : 'Copy moves'}</span>
    </button>
  )
}

/** The player's Elo rating beside their name, and after a rated game how far it moved. */
function Rating({ rating, change }: { rating: number | null | undefined; change: number | undefined }) {
  if (rating == null) return null
  return (
    <span className={styles.rating} title="Elo rating">
      {rating}
      {change != null && change !== 0 && (
        <span className={change > 0 ? styles.ratingUp : styles.ratingDown}>
          {change > 0 ? ` +${change}` : ` −${-change}`}
        </span>
      )}
    </span>
  )
}

/** One player: name, rating, the pieces they have taken and their clock. You are always at the bottom. */
function PlayerPanel({
  game,
  myId,
  viewing,
  side,
}: TableContext<ChessState> & { viewing: Viewing; side: 'top' | 'bottom' }) {
  const bottom: Color = myColor(game, myId) === 'black' ? 'black' : 'white'
  const color: Color = side === 'bottom' ? bottom : bottom === 'white' ? 'black' : 'white'
  const clock = useLiveClock(game.clock)
  const seat = game.seats[color]
  const turn = game.turn === color && !game.winner && !!game.seats.white && !!game.seats.black && game.live !== false
  const portrait = playerAvatarUrls(seat?.id)

  // What this player has taken is what the other side has lost, in the position on the board.
  const ply = shownPly(game, viewing)
  const { board } = useMemo(() => gameAt(game, ply), [game, ply])
  const taken = lostPieces(board, color === 'white' ? 'black' : 'white')
  const lead = materialLead(board, color)

  return (
    <div className={styles.player} role="group" aria-label={color === 'white' ? 'White' : 'Black'} data-turn={turn ? '' : undefined}>
      {/* A computer opponent shows its portrait. A person shows their initials on their side's colour. */}
      {portrait ? (
        <Avatar name={seat?.username ?? 'Bot'} src={portrait} size={36} className={styles.portrait} />
      ) : (
        <span
          className={[styles.avatar, color === 'white' ? styles.avatarWhite : styles.avatarBlack].join(' ')}
          aria-hidden="true"
        >
          {seat ? initials(seat.username ?? '?') : ''}
        </span>
      )}
      <span className={styles.name}>{seat ? (seat.username ?? 'Player') : 'Open seat'}</span>
      <Rating rating={seat?.rating} change={game.rating_change?.[color]} />
      {(taken.length > 0 || lead > 0) && (
        <span className={styles.taken}>
          {taken.length > 0 && (
            <span className={styles.tray} role="img" aria-label={`Taken: ${taken.map(pieceName).join(', ')}`}>
              {taken.map((piece, i) => (
                <Piece key={i} piece={piece} className={piece === taken[i - 1] ? styles.takenSame : undefined} />
              ))}
            </span>
          )}
          {lead > 0 && <span aria-label={`${lead} ahead in material`}>+{lead}</span>}
        </span>
      )}
      {clock ? (
        <span
          className={styles.clock}
          data-low={clock[color] < 20000 ? '' : undefined}
          role="timer"
          aria-label={`${color === 'white' ? 'White' : 'Black'} clock`}
        >
          {formatClock(clock[color])}
        </span>
      ) : (
        turn && <span className={styles.toMove}>To move</span>
      )}
    </div>
  )
}

const iconProps = {
  width: '1em',
  height: '1em',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

// Icon paths, drawn inside an <svg {...iconProps}> where they are used.
const icons = {
  first: <path d="M6 5v14M18 5l-7 7 7 7" />,
  previous: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </>
  ),
}
