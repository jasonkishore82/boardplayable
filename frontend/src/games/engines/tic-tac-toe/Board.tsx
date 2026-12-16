import { useState, type KeyboardEvent } from 'react'
import { placeOf, type Mark } from './rules'
import styles from './TicTacToe.module.css'

export function MarkIcon({ mark, className }: { mark: Mark; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={[mark === 'X' ? styles.x : styles.o, className].filter(Boolean).join(' ')}
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      aria-hidden="true"
    >
      {mark === 'X' ? <path d="M3 3l18 18M21 3L3 21" /> : <circle cx="12" cy="12" r="9" />}
    </svg>
  )
}

type Props = {
  board: (Mark | null)[]
  /** The squares to tint: the last one played, or the winning three. */
  lit: number[]
  /** The mark this player would place, shown faintly under the mouse. */
  mine: Mark | null
  canPlay: (cell: number) => boolean
  onPlay: (cell: number) => void
}

// Columns and rows each arrow key moves by.
const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** The nine squares. For the keyboard the board is one stop: the arrow keys move over it and Enter plays. */
export function Board({ board, lit, mine, canPlay, onPlay }: Props) {
  const [cursor, setCursor] = useState(4)

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = STEPS[event.key]
    if (!step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    const column = (cursor % 3) + step[0]
    const row = Math.floor(cursor / 3) + step[1]
    if (column < 0 || column > 2 || row < 0 || row > 2) return
    // Taking the focus also moves the cursor (onFocus below).
    event.currentTarget.querySelector<HTMLElement>(`[data-cell="${row * 3 + column}"]`)?.focus()
  }

  return (
    <div className={styles.board} role="grid" aria-label="Tic-tac-toe board" onKeyDown={onKeyDown}>
      {[0, 1, 2].map((row) => (
        <div key={row} role="row" className={styles.contents}>
          {[0, 1, 2].map((column) => {
            const cell = row * 3 + column
            const mark = board[cell]
            const open = canPlay(cell)
            return (
              <div key={cell} role="gridcell" className={styles.contents}>
                <button
                  type="button"
                  data-cell={cell}
                  className={[styles.cell, lit.includes(cell) && styles.lit, open && styles.open].filter(Boolean).join(' ')}
                  // Not `disabled`: the keyboard can still move over the square and read it.
                  aria-disabled={!open}
                  tabIndex={cell === cursor ? 0 : -1}
                  onFocus={() => setCursor(cell)}
                  onClick={() => open && onPlay(cell)}
                  aria-label={`${placeOf(cell)}, ${mark ?? 'empty'}`}
                >
                  {mark ? <MarkIcon mark={mark} /> : open && mine && <MarkIcon mark={mine} className={styles.ghost} />}
                </button>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
