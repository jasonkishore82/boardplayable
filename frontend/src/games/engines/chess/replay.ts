// Stepping back through a game. The server sends each move as squares ("e2e4"), already checked, so a position is
// rebuilt by playing them again from the start.

import { STARTING_BOARD, type ChessState } from './rules'

/** A position the player has gone back to: after `ply` half-moves of a round. Null means the game as it stands. */
export type Viewing = { round: number; ply: number } | null

/** The board after `path`. */
export function boardAfter(path: string[]): Record<string, string> {
  const board = { ...STARTING_BOARD }
  for (const move of path) {
    const from = move.slice(0, 2)
    const to = move.slice(2, 4)
    const piece = board[from]
    if (!piece) continue
    const kind = piece.toLowerCase()
    // En passant: a pawn that changes file onto an empty square has taken the pawn it passed.
    if (kind === 'p' && from[0] !== to[0] && !board[to]) delete board[to[0] + from[1]]
    // Castling: the king moves two files and the rook crosses to its other side.
    if (kind === 'k' && from[0] === 'e' && (to[0] === 'g' || to[0] === 'c')) {
      const rook = (to[0] === 'g' ? 'h' : 'a') + from[1]
      board[(to[0] === 'g' ? 'f' : 'd') + from[1]] = board[rook]
      delete board[rook]
    }
    const promoted = move[4]
    delete board[from]
    board[to] = !promoted ? piece : piece === 'P' ? promoted.toUpperCase() : promoted
  }
  return board
}

/** False with a server too old to send the squares. The moves are then only a list. */
export const canStep = (game: ChessState) => !!game.path && game.path.length === (game.history?.length ?? 0)

/** How many half-moves are on the board being shown. */
export function shownPly(game: ChessState, viewing: Viewing): number {
  const latest = game.history?.length ?? 0
  if (!viewing || viewing.round !== game.round || !canStep(game)) return latest
  return Math.min(Math.max(0, viewing.ply), latest)
}

/** The game as it stood after `ply` half-moves, with nothing to move. The players and clocks stay as they are now. */
export function gameAt(game: ChessState, ply: number): ChessState {
  const history = game.history ?? []
  if (ply >= history.length || !game.path) return game
  const path = game.path.slice(0, ply)
  const board = boardAfter(path)
  const last = path.at(-1)
  const turn = ply % 2 === 0 ? 'white' : 'black'
  const king = turn === 'white' ? 'K' : 'k'
  // The move's notation says whether it gave check: "Bb5+".
  const inCheck = /[+#]$/.test(history[ply - 1] ?? '')
  return {
    ...game,
    board,
    turn,
    legal: {},
    last: last ? [last.slice(0, 2), last.slice(2, 4)] : null,
    check: inCheck ? (Object.keys(board).find((square) => board[square] === king) ?? null) : null,
    history: history.slice(0, ply),
    path,
  }
}
