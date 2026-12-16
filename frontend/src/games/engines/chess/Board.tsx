import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Piece } from './Piece'
import { isDark, pieceName, squaresInOrder, type ChessState } from './rules'
import styles from './Chess.module.css'

type Props = {
  game: Pick<ChessState, 'board' | 'last' | 'check' | 'history'>
  /** Draw black at the bottom (when you are playing black). */
  flipped: boolean
  selected: string | null
  /** Squares the selected piece can move to. */
  targets: string[]
  /** Whether the player may pick this square right now. */
  enabled: (square: string) => boolean
  /** Whether the piece here may be picked up and dragged. */
  movable?: (square: string) => boolean
  /** The move waiting to be played when the other side has moved. */
  premove?: { from: string; to: string } | null
  onSquare: (square: string) => void
}

/** A piece being dragged: where it came from, the pointer, and the size to draw it at. */
type Drag = { from: string; x: number; y: number; size: number; moved: boolean; startX: number; startY: number }

const DRAG_DISTANCE = 6 // pixels the pointer must travel before a press counts as a drag, not a click
const SLIDE_MS = 140 // --m-move in tokens.css

/** The squares that moved: the piece itself, and the rook too when a king castled. */
function movedPieces(game: Props['game']): [string, string][] {
  if (!game.last) return []
  const [from, to] = game.last
  const moves: [string, string][] = [[from, to]]
  const piece = game.board[to]
  const files = 'abcdefgh'
  const step = files.indexOf(to[0]) - files.indexOf(from[0])
  if (piece?.toLowerCase() === 'k' && Math.abs(step) === 2) {
    const rank = to[1]
    moves.push(step > 0 ? [`h${rank}`, `f${rank}`] : [`a${rank}`, `d${rank}`])
  }
  return moves
}

/** Slide the piece now on `to` from where `from` is drawn, so a move glides instead of jumping. */
function slide(board: HTMLElement, from: string, to: string) {
  const start = board.querySelector<HTMLElement>(`[data-square="${from}"]`)
  const end = board.querySelector<HTMLElement>(`[data-square="${to}"]`)
  const piece = end?.querySelector<HTMLElement>('[data-piece]')
  if (!start || !end || !piece || typeof piece.animate !== 'function') return
  const a = start.getBoundingClientRect()
  const b = end.getBoundingClientRect()
  end.style.zIndex = '2' // above the squares it passes over
  const run = piece.animate(
    [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'translate(0, 0)' }],
    { duration: SLIDE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  )
  run.onfinish = run.oncancel = () => {
    end.style.zIndex = ''
  }
}

export function Board({ game, flipped, selected, targets, enabled, movable, premove, onSquare }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null)
  // A press on a piece selects it at once (so a drag starts from a selected piece). The click that follows must not
  // select it a second time, which would deselect it.
  const skipClick = useRef(false)
  const boardRef = useRef<HTMLDivElement>(null)
  // A move this player just dropped by dragging is already where it belongs, so it does not slide.
  const dropped = useRef<string | null>(null)
  // Slide a move into place when the board goes one move forward. Opening the page, stepping back and jumping to
  // another position change the board at once.
  const ply = game.history?.length ?? 0
  const seenPly = useRef(ply)
  useLayoutEffect(() => {
    const forward = ply === seenPly.current + 1
    seenPly.current = ply
    if (!forward) return
    const board = boardRef.current
    if (!board || !game.last || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const dragged = dropped.current === game.last.join('')
    dropped.current = null
    for (const [from, to] of movedPieces(game)) {
      if (dragged && from === game.last[0]) continue
      slide(board, from, to)
    }
  }, [ply, game])

  function pressStart(event: PointerEvent<HTMLButtonElement>, square: string) {
    if (event.button !== 0 || !game.board[square] || !movable?.(square)) return
    if (square !== selected) onSquare(square)
    skipClick.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    const size = event.currentTarget.clientWidth
    setDrag({
      from: square,
      x: event.clientX,
      y: event.clientY,
      size,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
    })
  }

  function pressMove(event: PointerEvent<HTMLButtonElement>) {
    setDrag((d) => {
      if (!d) return d
      const moved = d.moved || Math.hypot(event.clientX - d.startX, event.clientY - d.startY) > DRAG_DISTANCE
      return { ...d, x: event.clientX, y: event.clientY, moved }
    })
  }

  function pressEnd(event: PointerEvent<HTMLButtonElement>, cancelled: boolean) {
    const d = drag
    setDrag(null)
    // The click event (if any) comes right after this, so the flag is cleared a moment later.
    window.setTimeout(() => {
      skipClick.current = false
    }, 0)
    if (!d || !d.moved || cancelled) return
    const under = document.elementFromPoint(event.clientX, event.clientY)
    const to = under?.closest<HTMLElement>('[data-square]')?.dataset.square
    if (to && to !== d.from && targets.includes(to)) {
      dropped.current = d.from + to
      onSquare(to)
    }
  }

  // The board is one stop for the Tab key; the arrow keys move between its squares. After a click they don't: they then
  // step through the moves, as they do everywhere else on the page (useArrowKeys in index.tsx).
  const squares = squaresInOrder(flipped)
  const [cursor, setCursor] = useState(flipped ? 'e7' : 'e2')
  const byPointer = useRef(false)

  function moveCursor(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Enter' || event.key === ' ') byPointer.current = false
    if (byPointer.current) return
    const at = squares.indexOf(cursor)
    const column = at % 8
    const next = {
      ArrowLeft: column > 0 ? at - 1 : at,
      ArrowRight: column < 7 ? at + 1 : at,
      ArrowUp: at >= 8 ? at - 8 : at,
      ArrowDown: at < 56 ? at + 8 : at,
      Home: at - column,
      End: at - column + 7,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    boardRef.current?.querySelector<HTMLElement>(`[data-square="${squares[next]}"]`)?.focus()
  }

  const dragging = drag?.moved ? drag : null
  const dragged = dragging ? game.board[dragging.from] : undefined

  return (
    <div
      className={styles.board}
      role="grid"
      aria-label="Chess board"
      ref={boardRef}
      onKeyDown={moveCursor}
      onPointerDownCapture={() => {
        byPointer.current = true
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) byPointer.current = false
      }}
    >
      {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
        <div key={row} role="row" className={styles.row}>
          {squares.slice(row * 8, row * 8 + 8).map((square, column) => {
            const piece = game.board[square]
            const target = targets.includes(square)
            const open = enabled(square)
            const classes = [
              styles.square,
              isDark(square) ? styles.dark : styles.light,
              square === selected && styles.selected,
              game.last?.includes(square) && styles.last,
              (square === premove?.from || square === premove?.to) && styles.premove,
              square === game.check && styles.check,
              target && styles.target,
              target && piece && styles.capture,
              open && styles.open,
              dragging?.from === square && styles.dragging,
            ]
            const notes = [
              square === game.check && 'in check',
              target && 'you can move here',
              square === premove?.to && 'your planned move',
            ]
            return (
              <div key={square} role="gridcell" className={styles.cell}>
                <button
                  type="button"
                  className={classes.filter(Boolean).join(' ')}
                  data-square={square}
                  // Squares that can't be played stay reachable, so the whole position can be read with the arrow keys.
                  tabIndex={square === cursor ? 0 : -1}
                  aria-disabled={!open}
                  onFocus={() => setCursor(square)}
                  onPointerDown={(event) => pressStart(event, square)}
                  onPointerMove={pressMove}
                  onPointerUp={(event) => pressEnd(event, false)}
                  onPointerCancel={(event) => pressEnd(event, true)}
                  onClick={() => {
                    if (skipClick.current) {
                      skipClick.current = false
                      return
                    }
                    if (open) onSquare(square)
                  }}
                  aria-label={[square, piece ? pieceName(piece) : 'empty', ...notes].filter(Boolean).join(', ')}
                  aria-pressed={square === selected || undefined}
                >
                  {column === 0 && (
                    <span className={[styles.coord, styles.rank].join(' ')} aria-hidden="true">
                      {square[1]}
                    </span>
                  )}
                  {row === 7 && (
                    <span className={[styles.coord, styles.file].join(' ')} aria-hidden="true">
                      {square[0]}
                    </span>
                  )}
                  {piece && <Piece piece={piece} />}
                </button>
              </div>
            )
          })}
        </div>
      ))}
      {dragging && dragged && (
        <span
          className={styles.ghost}
          style={{ left: dragging.x, top: dragging.y, width: dragging.size * 1.1, height: dragging.size * 1.1 }}
          aria-hidden="true"
        >
          <Piece piece={dragged} />
        </span>
      )}
    </div>
  )
}
