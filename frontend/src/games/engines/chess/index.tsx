import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Avatar } from '../../../components/Avatar'
import { Button } from '../../../components/Button'
import { isBotId, playerAvatarUrls } from '../../../lib/avatars'
import { formatBpt } from '../../../lib/bpt'
import { initials } from '../../../lib/initials'
import type { GameEngineProps } from '../../registry'
import { downloadDataUrl, exportName } from '../../room/export'
import { RoomTable, type TableContext, type TableTools } from '../../room/RoomTable'
import { BoardSlot } from '../../room/tableView'
import { Board } from './Board'
import { useBoardFit } from '../../room/boardFit'
import styles from './Chess.module.css'
import { NewGame } from './NewGame'
import './tokens.css'
import { pgnResult, toPgn } from './pgn'
import { Piece } from './Piece'
import { premoveTargets, type Premove } from './premove'
import { PromotionPicker } from './Promotion'
import { canStep, gameAt, shownPly, type Viewing } from './replay'
import {
  formatClock,
  isPromotion,
  lostPieces,
  materialLead,
  movesText,
  myColor,
  pieceColor,
  pieceName,
  statusLine,
  type ChessClock,
  type ChessState,
  type Color,
} from './rules'
import { sayTime, useAnnouncer } from './say'
import { LOW_TIME, useGameSounds, useSoundSetting } from './sounds'
import { useModal } from './useModal'

const GAME_ID = 'chess'
const TITLE = 'Chess'

export default function Chess({ roomId, bot, seat, minutes, stake }: GameEngineProps) {
  // data-chess switches on the chess design tokens (tokens.css) for everything inside.
  const page = (content: ReactNode) => (
    <div className={styles.stage} data-chess="">
      <div className={styles.backdrop} aria-hidden="true" />
      {content}
    </div>
  )

  if (!roomId) return page(<NewGame />)
  return page(<Table key={roomId} code={roomId} bot={bot} seat={seat} minutes={minutes} stake={stake} />)
}

type Stepping = { viewing: Viewing; onView: (viewing: Viewing) => void }

/** The board, a panel for each player, the moves and the buttons. */
function Table({
  code,
  bot,
  seat,
  minutes,
  stake,
}: {
  code: string
  bot?: string
  seat?: string
  minutes?: string
  stake?: string
}) {
  // The earlier position being looked at, shared by the board and the move list.
  const [viewing, onView] = useState<Viewing>(null)
  const stepping = { viewing, onView }
  const [sound, toggleSound] = useSoundSetting()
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
      stake={stake}
      top={player('top')}
      bottom={player('bottom')}
      menuItems={[{ label: sound ? 'Turn sound off' : 'Turn sound on', onClick: toggleSound }]}
      status={(context, tools) =>
        context.game.winner ? (
          <Result {...context} {...tools} />
        ) : (
          <>
            <BetStatus {...context} />
            <DrawOffer {...context} />
          </>
        )
      }
      scores={({ game }) => <Moves game={game} {...stepping} />}
      actions={(context) => <Actions {...context} onTakeBack={() => onView(null)} />}
    >
      {(context) => <Play {...context} {...stepping} sound={sound} />}
    </RoomTable>
  )
}

/** The board, showing the game as it stands or the earlier position the player has gone back to. */
function Play({ game: live, myId, send, viewing, onView, sound }: TableContext<ChessState> & Stepping & { sound: boolean }) {
  const ply = shownPly(live, viewing)
  const game = useMemo(() => gameAt(live, ply), [live, ply])
  const mine = myColor(game, myId)
  const [selected, setSelected] = useState<string | null>(null)
  // A pawn move to the far end that is waiting for the player to choose what the pawn becomes.
  const [promoting, setPromoting] = useState<{ from: string; to: string } | null>(null)

  const bothSeated = !!game.seats.white && !!game.seats.black
  const myTurn = !!mine && mine === game.turn && !game.winner && bothSeated
  // Nothing can be moved until both players are here.
  const waiting = game.live === false
  const latest = ply === (live.history?.length ?? 0)
  // While the other side thinks, a move can be planned.
  const [premove, setPremove] = useState<Premove | null>(null)
  const planning = !!mine && mine !== live.turn && !live.winner && bothSeated && !waiting && latest
  const own = (square: string) => !!game.board[square] && pieceColor(game.board[square]) === mine
  const movable = (square: string) =>
    planning ? own(square) : myTurn && !waiting && latest && !!game.legal[square]
  // The piece picked up stays up when the turn changes, unless it has been taken or cannot move.
  const held = selected && movable(selected) ? selected : null
  const targets = !held ? [] : planning ? premoveTargets(game.board, held) : (game.legal[held] ?? [])
  const flipped = mine === 'black' // you always play from the bottom
  const boardRef = useRef<HTMLDivElement>(null)
  useBoardFit(boardRef)
  useArrowKeys(live, viewing, onView)
  const [announcement, announce] = useAnnouncer(live, ply, myId)
  useGameSounds(live, mine, sound, () => announce(`${LOW_TIME / 1000} seconds left.`))

  // The end of a game is always shown, even to someone looking at an earlier move.
  const over = !!live.winner
  useEffect(() => {
    if (over) onView(null)
  }, [over, onView])

  // Rematch is gone once the next game starts, so the keyboard carries on from the board.
  const round = useRef(live.round)
  useEffect(() => {
    if (round.current === live.round) return
    round.current = live.round
    if (document.activeElement !== document.body) return
    boardRef.current?.querySelector<HTMLElement>('[data-square][tabindex="0"]')?.focus({ preventScroll: true })
  }, [live.round])

  // A piece picked up before stepping back is put down.
  useEffect(() => {
    if (!latest) setSelected(null)
  }, [latest])

  // The planned move is played the moment it is this player's turn, or dropped when it is no longer legal. A pawn that
  // reaches the far end becomes a queen.
  const toMove = !!mine && mine === live.turn && !live.winner
  useEffect(() => {
    if (!premove || !toMove) return
    setPremove(null)
    const { from, to } = premove
    const answered = live.history?.length === premove.ply + 1 // not when a move was taken back instead
    if (answered && live.legal[from]?.includes(to)) send({ type: 'move', from, to, promotion: 'q' })
  }, [premove, toMove, live, send])
  useEffect(() => setPremove(null), [live.winner, live.round])
  useEffect(() => {
    if (!premove) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPremove(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [premove])

  function pick(square: string) {
    if (planning) {
      const planned = !!held && targets.includes(square)
      setPremove(planned ? { from: held, to: square, ply } : null)
      setSelected(!planned && own(square) && square !== held ? square : null)
      return
    }
    if (targets.includes(square) && held) {
      // A pawn reaching the far end asks what it should become before the move is sent.
      if (isPromotion(game.board, held, square)) setPromoting({ from: held, to: square })
      else send({ type: 'move', from: held, to: square })
      setSelected(null)
    } else if (game.legal[square] && square !== held) {
      setSelected(square)
    } else {
      setSelected(null)
    }
  }

  return (
    <div
      className={styles.area}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setSelected(null)
      }}
    >
      <h1 className={styles.hidden}>Chess</h1>
      <p className={styles.hidden} role="status">
        {announcement}
      </p>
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
      <div
        className={styles.boardWrap}
        ref={boardRef}
        onContextMenu={(event) => {
          if (!premove) return
          event.preventDefault() // a right-click takes the planned move back
          setPremove(null)
        }}
      >
        <BoardSlot game={game}>
          <Board
            game={game}
            flipped={flipped}
            selected={held}
            targets={targets}
            premove={latest ? premove : null}
            movable={movable}
            enabled={(square) =>
              movable(square) ||
              targets.includes(square) ||
              (planning && !!premove && (square === premove.from || square === premove.to))
            }
            onSquare={pick}
          />
        </BoardSlot>
      </div>
    </div>
  )
}

/** The opponent's draw offer, above the moves, until it is answered. Playing on declines it too. */
function DrawOffer({ game, myId, send }: TableContext<ChessState>) {
  const mine = myColor(game, myId)
  const from = game.draw_offer
  return (
    <>
      {from && mine && from !== mine && (
        <div className={styles.offer} role="group" aria-label="Draw offer">
          <p>{game.seats[from]?.username ?? 'Your opponent'} offers a draw.</p>
          <Button onClick={() => send({ type: 'draw' })}>Accept</Button>
          <Button variant="secondary" onClick={() => send({ type: 'decline_draw' })}>
            Decline
          </Button>
        </div>
      )}
    </>
  )
}

/** "Win +475 · Lose −250 · Draw: stake back": what a bet pays, the way every bet screen says it. */
function betTerms(bet: NonNullable<ChessState['bet']>): string {
  const lose = bet.house ? 'Lose or leave' : 'Lose'
  return `Win +${formatBpt(bet.win)} · ${lose} −${formatBpt(bet.stake)} · Draw: stake back`
}

/** In a bet: before the first round, the stake for the friend to accept; then what is riding on the game. */
function BetStatus({ game, myId, send }: TableContext<ChessState>) {
  const navigate = useNavigate()
  const bet = game.bet
  const mine = myColor(game, myId)
  if (!bet) return null
  const stake = formatBpt(bet.stake)
  if (bet.held) return <p className={styles.resultNote}>{stake} BPT each on this game. {betTerms(bet)}.</p>
  const other = mine && game.seats[mine === 'white' ? 'black' : 'white']
  if (!mine || !other) return null // the invite is showing until a friend sits down
  if (bet.accepted.includes(mine)) {
    return (
      <p className={styles.resultNote} role="status">
        Waiting for {other.username ?? 'your opponent'} to accept the {stake} BPT bet.
      </p>
    )
  }
  return (
    <div className={styles.offer} role="group" aria-label="Bet">
      <p>
        This game is a bet of {stake} BPT each. {betTerms(bet)}
        {bet.fee ? ` (${formatBpt(bet.fee)} BPT fee from the pot)` : ''}. Play money only.
      </p>
      <Button onClick={() => send({ type: 'bet_accept' })}>Accept bet</Button>
      <Button variant="secondary" onClick={() => navigate('/games/chess')}>
        Decline
      </Button>
    </div>
  )
}

/** What the round just played did to the player's wallet. */
function betResult(change: number, stake: number): string {
  if (change > 0) return `You won ${formatBpt(change)} BPT.`
  if (change < 0) return `You lost ${formatBpt(-change)} BPT.`
  return `Your ${formatBpt(stake)} BPT stake is back in your wallet.`
}

/** Both players have a rating. The simpler bots have none, so games against them never count. */
const isRated = ({ seats }: ChessState) => seats.white?.rating != null && seats.black?.rating != null

const SCORE = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½', '*': null } as Record<string, string | null>

/** Above the moves once the game is over: the score, who won and how, and what to do next. */
function Result({ game, myId, players, send, menu, savePdf, saving }: TableContext<ChessState> & TableTools) {
  const navigate = useNavigate()
  const mine = myColor(game, myId)
  const score = SCORE[pgnResult(game)]
  const box = useRef<HTMLDivElement>(null)

  // The button that ended the game (Resign, Abort, Accept) is gone, so the keyboard carries on from here.
  useEffect(() => {
    if (document.activeElement === document.body) box.current?.focus({ preventScroll: true })
  }, [])

  function savePgn() {
    downloadDataUrl(
      exportName(GAME_ID, 'pgn'),
      `data:application/x-chess-pgn;charset=utf-8,${encodeURIComponent(toPgn(game))}`,
    )
  }

  return (
    <div className={styles.result} ref={box} tabIndex={-1} role="group" aria-label="Result">
      <p className={styles.resultLine}>
        {score && <b>{score}</b>}
        <span>{statusLine(game, myId)}</span>
      </p>
      {game.unrated && isRated(game) && <p className={styles.resultNote}>Not rated, because a move was taken back.</p>}
      {game.bet?.result && mine && game.bet.result[mine] != null && (
        <p className={styles.resultNote}>{betResult(game.bet.result[mine]!, game.bet.stake)}</p>
      )}
      <div className={styles.resultRow}>
        {mine && <RematchButton game={game} mine={mine} players={players} send={send} />}
        <Button variant="secondary" onClick={() => navigate('/games/chess')}>
          New game
        </Button>
        {menu}
      </div>
      <div className={styles.resultLinks}>
        <button type="button" onClick={savePgn} disabled={!game.history?.length}>
          Download PGN
        </button>
        <button type="button" onClick={savePdf} disabled={saving}>
          {saving ? 'Saving…' : 'Save PDF'}
        </button>
      </div>
    </div>
  )
}

/** Against the computer a rematch starts at once. A person has to agree, and the button says where that stands. */
function RematchButton({
  game,
  mine,
  players,
  send,
}: Pick<TableContext<ChessState>, 'game' | 'players' | 'send'> & { mine: Color }) {
  const other = game.seats[mine === 'white' ? 'black' : 'white']
  const here = isBotId(other?.id) || players.some((player) => player.id === other?.id)
  const offered = game.rematch_offer === mine
  // In a bet, the next game is at the same stake: the button says so.
  const stake = game.bet ? ` for ${formatBpt(game.bet.stake)} BPT` : ''
  return (
    <Button disabled={!here || offered} onClick={() => send({ type: 'rematch' })}>
      <span>
        {!here
          ? 'Opponent left'
          : offered
            ? 'Rematch offered'
            : game.rematch_offer
              ? `Accept rematch${stake}`
              : `Rematch${stake}`}
      </span>
    </Button>
  )
}

type Question = { title: string; text: string; confirm: string; message: Record<string, unknown> }

/** The buttons at the foot of the column while you are playing: Abort until both sides have moved, then Resign with a
 *  draw offer (against a person) or a takeback (against the computer). */
function Actions({ game, myId, send, onTakeBack }: TableContext<ChessState> & { onTakeBack: () => void }) {
  const [asking, setAsking] = useState<Question | null>(null)
  const cancel = useCallback(() => setAsking(null), [])
  const mine = myColor(game, myId)
  if (!mine || !game.seats.white || !game.seats.black || game.live === false) return null

  const moves = game.history?.length ?? 0
  const againstBot = isBotId(game.seats.white.id) || isBotId(game.seats.black.id)
  const rated = isRated(game) && !game.unrated
  // An older server knows only Resign.
  const supported = game.draw_offer !== undefined

  const stakeLost = game.bet ? ` You lose your ${formatBpt(game.bet.stake)} BPT stake.` : ''
  const resign: Question = {
    title: 'Resign this game?',
    text: (rated ? 'Your opponent wins and your rating goes down.' : 'Your opponent wins.') + stakeLost,
    confirm: 'Resign',
    message: { type: 'resign' },
  }
  const takeBack: Question = {
    title: 'Take back your move?',
    text: 'The game will no longer count towards your rating.',
    confirm: 'Take back',
    message: { type: 'takeback' },
  }

  function answer(question: Question) {
    send(question.message)
    if (question.message.type === 'takeback') onTakeBack() // shows the position it goes back to
    setAsking(null)
  }

  return (
    <>
      {supported && moves < 2 ? (
        <Button variant="secondary" onClick={() => send({ type: 'abort' })}>
          Abort
        </Button>
      ) : (
        <>
          {supported && againstBot && !game.bet && (
            <Button
              variant="secondary"
              disabled={moves < (game.turn === mine ? 2 : 1)}
              onClick={() => (rated ? setAsking(takeBack) : answer(takeBack))}
            >
              Take back
            </Button>
          )}
          {supported && !againstBot && (
            <Button variant="secondary" disabled={!!game.draw_offer} onClick={() => send({ type: 'draw' })}>
              {game.draw_offer === mine ? 'Draw offered' : 'Offer draw'}
            </Button>
          )}
          <Button variant="secondary" onClick={() => setAsking(resign)}>
            Resign
          </Button>
        </>
      )}
      {asking && <ConfirmDialog question={asking} onConfirm={() => answer(asking)} onCancel={cancel} />}
    </>
  )
}

/** A question with Keep playing and the action. Escape or a click outside keeps playing. */
function ConfirmDialog({
  question,
  onConfirm,
  onCancel,
}: {
  question: Question
  onConfirm: () => void
  onCancel: () => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  useModal(boxRef, onCancel) // focuses "Keep playing", the safe choice
  // Drawn on the page body, so nothing in the top bar can clip it or change where it sits.
  return createPortal(
    <div className={styles.dialogBackdrop} data-chess="" onClick={onCancel} data-export-skip="">
      <div
        ref={boxRef}
        className={styles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-text"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="confirm-title" className={styles.dialogTitle}>
          {question.title}
        </h2>
        <p id="confirm-text" className={styles.dialogText}>
          {question.text}
        </p>
        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={onCancel}>
            Keep playing
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {question.confirm}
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

  // Keep the highlighted move in view, also once the font has loaded or the window has changed size. Only the list
  // scrolls, never the page.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const move = list.querySelector('[aria-current]')
    if (!move) {
      list.scrollTo(0, 0)
      return
    }
    const reveal = () => {
      const a = list.getBoundingClientRect()
      const b = move.getBoundingClientRect()
      const margin = 12
      if (b.top < a.top + margin) list.scrollTop -= a.top + margin - b.top
      else if (b.bottom > a.bottom - margin) list.scrollTop += b.bottom - a.bottom + margin
      if (b.left < a.left + margin) list.scrollLeft -= a.left + margin - b.left
      else if (b.right > a.right - margin) list.scrollLeft += b.right - a.right + margin
    }
    reveal()
    const sizes = new ResizeObserver(reveal)
    sizes.observe(list)
    sizes.observe(move)
    return () => sizes.disconnect()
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
    <div className={styles.player} role="group" aria-label={`${color === 'white' ? 'White' : 'Black'}${seat?.id === myId ? ', you' : ''}${turn ? ', to move' : ''}`} data-turn={turn ? '' : undefined}>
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
          {lead > 0 && <span role="img" aria-label={`${lead} ahead in material`}>+{lead}</span>}
        </span>
      )}
      {clock ? (
        <span
          className={styles.clock}
          data-low={clock[color] < LOW_TIME ? '' : undefined}
          role="timer"
          aria-label={`${color === 'white' ? 'White' : 'Black'} clock, ${sayTime(clock[color])}`}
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
