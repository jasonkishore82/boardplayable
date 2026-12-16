// A premove is a move chosen while the other side is thinking. It is played the moment it becomes legal, or dropped.

import { pieceColor } from './rules'

/** `ply` is how many half-moves had been played when it was chosen. It is for the position one move later, and no other. */
export type Premove = { from: string; to: string; ply: number }

const FILES = 'abcdefgh'
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]

/**
 * Every square the piece on `from` could reach if the pieces in its way moved off, as they may by the time it is played.
 * That includes squares held by the player's own pieces: taking back on one is the most common premove.
 */
export function premoveTargets(board: Record<string, string>, from: string): string[] {
  const piece = board[from]
  if (!piece) return []
  const file = FILES.indexOf(from[0])
  const rank = Number(from[1])
  const at = (df: number, dr: number) => {
    const f = file + df
    const r = rank + dr
    return f >= 0 && f < 8 && r >= 1 && r <= 8 ? [`${FILES[f]}${r}`] : []
  }
  const steps = (directions: number[][]) => directions.flatMap(([f, r]) => at(f, r))
  const slides = (directions: number[][]) =>
    directions.flatMap(([f, r]) => [1, 2, 3, 4, 5, 6, 7].flatMap((n) => at(f * n, r * n)))

  switch (piece.toLowerCase()) {
    case 'n':
      return steps(KNIGHT)
    case 'b':
      return slides(DIAGONAL)
    case 'r':
      return slides(STRAIGHT)
    case 'q':
      return slides([...STRAIGHT, ...DIAGONAL])
    case 'k': {
      const home = pieceColor(piece) === 'white' ? 1 : 8
      const castle = from === `e${home}` ? [...at(2, 0), ...at(-2, 0)] : []
      return [...steps([...STRAIGHT, ...DIAGONAL]), ...castle]
    }
    default: {
      const up = pieceColor(piece) === 'white' ? 1 : -1
      const atHome = rank === (up === 1 ? 2 : 7)
      return [...at(0, up), ...(atHome ? at(0, 2 * up) : []), ...at(1, up), ...at(-1, up)]
    }
  }
}
