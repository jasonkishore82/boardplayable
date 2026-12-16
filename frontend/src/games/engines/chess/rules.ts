// Chess as the server sends it. The server is the referee and lists every legal move,
// so this file only describes the state and turns it into words for the player.

import type { Seat } from '../../room/RoomTable'

export type Color = 'white' | 'black'

export type ChessState = {
  /** Square name ("e4") to piece letter. Capitals are white: K Q R B N P. */
  board: Record<string, string>
  turn: Color
  /** "aborted" is a game called off before both sides had moved. It counts for nothing. */
  winner: Color | 'draw' | 'aborted' | null
  reason: string | null
  /** From square to the squares that piece may move to. Empty once the game is over. */
  legal: Record<string, string[]>
  last: [string, string] | null
  /** The square of the king in check, if any. */
  check: string | null
  round: number
  /** This round's moves in standard notation, e.g. ["e4", "e5", "Nf3"]. */
  history?: string[]
  /** The same moves as squares, e.g. ["e2e4", "e7e5", "g1f3"]. Missing from older servers. */
  path?: string[]
  scores: { white: number; black: number; draw: number }
  seats: { white: Seat; black: Seat }
  /** In rated games, how much each side's rating moved in the round that just ended. Null while a round is on. */
  rating_change?: Partial<Record<Color, number>> | null
  /** False until both players are here. Missing from older servers, which start at once. */
  live?: boolean
  /** The chess clock, or null when the game has no clock. Missing from older servers. */
  clock?: ChessClock | null
  /** The side waiting for an answer to its draw offer. Missing from older servers, which know none of the next three. */
  draw_offer?: Color | null
  /** Once the game is over, the side that has asked for another. */
  rematch_offer?: Color | null
  /** True once a move has been taken back. */
  unrated?: boolean
  /** Set when the room is a bet (Bet mode). */
  bet?: ChessBet
}

/** A bet room: the BPT each person puts in every round, and what it pays. See backend/app/betting.py. */
export type ChessBet = {
  stake: number
  /** Against the computer: the house pays a win. */
  house: boolean
  /** The sides that have agreed to the stake. */
  accepted: Color[]
  /** True while the stakes are held for the round in play. */
  held: boolean
  /** What winning pays on top of the stake. */
  win: number
  /** What the house keeps from a friend game's pot. */
  fee: number
  /** BPT each side won (+) or lost (-) in the round that just ended. */
  result: Partial<Record<Color, number>> | null
}

/** Milliseconds each side had left when the server sent this state, and whose clock is running down. */
export type ChessClock = { control: number; white: number; black: number; running: Color | null }

/** The time controls the server accepts, in minutes. 0 is no clock. */
export const CLOCK_MINUTES = [0, 1, 3, 5, 10, 15, 30] as const

/** "9:58", or "0:07.4" in the last ten seconds. */
export function formatClock(ms: number): string {
  const left = Math.max(0, ms)
  const minutes = Math.floor(left / 60000)
  const seconds = Math.floor((left % 60000) / 1000)
  const clock = `${minutes}:${String(seconds).padStart(2, '0')}`
  return left < 10000 ? `${clock}.${Math.floor((left % 1000) / 100)}` : clock
}

/** The moves as one line of text, numbered: "1. e4 e5 2. Nf3 Nc6". */
export function movesText(moves: string[]): string {
  return moves.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ')
}

const FILES = 'abcdefgh'

/** The pieces as a game starts, for showing a board before there is a game. */
export const STARTING_BOARD: Record<string, string> = Object.fromEntries(
  (
    [
      ['8', 'rnbqkbnr'],
      ['7', 'pppppppp'],
      ['2', 'PPPPPPPP'],
      ['1', 'RNBQKBNR'],
    ] as const
  ).flatMap(([rank, row]) => [...row].map((piece, file) => [FILES[file] + rank, piece])),
)

/** Every square in the order they are drawn: white at the bottom, or black when `flipped`. */
export function squaresInOrder(flipped: boolean): string[] {
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1]
  const files = flipped ? [...FILES].reverse() : [...FILES]
  return ranks.flatMap((rank) => files.map((file) => `${file}${rank}`))
}

export function isDark(square: string): boolean {
  return (FILES.indexOf(square[0]) + Number(square[1])) % 2 === 1
}

export function myColor(state: ChessState, myId: string | undefined): Color | null {
  if (!myId) return null
  if (state.seats.white?.id === myId) return 'white'
  if (state.seats.black?.id === myId) return 'black'
  return null
}

export function pieceColor(piece: string): Color {
  return piece === piece.toUpperCase() ? 'white' : 'black'
}

/** True when moving the piece on `from` to `to` is a pawn reaching the far end of the board, where it must be
 *  exchanged for another piece. */
export function isPromotion(board: Record<string, string>, from: string, to: string): boolean {
  return board[from]?.toLowerCase() === 'p' && (to[1] === '8' || to[1] === '1')
}

// How many of each piece a side starts with, strongest first. (The king is never taken.)
const STARTING: [string, number][] = [
  ['q', 1],
  ['r', 2],
  ['b', 2],
  ['n', 2],
  ['p', 8],
]

/**
 * The pieces `color` has lost, strongest first, as piece letters in that colour's case (e.g. ["Q", "P", "P"]).
 * Worked out from what is missing from the board, so a pawn that was promoted counts as a lost pawn.
 */
export function lostPieces(board: Record<string, string>, color: Color): string[] {
  const onBoard = Object.values(board).filter((piece) => pieceColor(piece) === color)
  return STARTING.flatMap(([letter, count]) => {
    const left = onBoard.filter((piece) => piece.toLowerCase() === letter).length
    const piece = color === 'white' ? letter.toUpperCase() : letter
    return Array<string>(Math.max(0, count - left)).fill(piece)
  })
}

const VALUES: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 }

/** How far `color` is ahead on the board, in pawns: 2 when a rook was won for a knight. Negative when behind. */
export function materialLead(board: Record<string, string>, color: Color): number {
  return Object.values(board).reduce((sum, piece) => {
    const value = VALUES[piece.toLowerCase()] ?? 0
    return sum + (pieceColor(piece) === color ? value : -value)
  }, 0)
}

const NAMES: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }
export const pieceName = (piece: string) => `${pieceColor(piece)} ${NAMES[piece.toLowerCase()]}`

const name = (seat: Seat) => seat?.username ?? 'Player'
const cap = (text: string) => text[0].toUpperCase() + text.slice(1)

/** One line telling the player what is going on. */
export function statusLine(state: ChessState, myId: string | undefined): string {
  const mine = myColor(state, myId)

  if (state.winner === 'aborted') return 'Game aborted.'
  if (state.winner === 'draw') return state.reason ? `Draw by ${state.reason}.` : 'Draw.'
  if (state.winner) {
    const by = state.reason === 'timeout' ? ' on time' : state.reason ? ` by ${state.reason}` : ''
    if (mine === state.winner) return `You won${by}.`
    return `${mine ? name(state.seats[state.winner]) : cap(state.winner)} won${by}.`
  }
  if (!state.seats.white || !state.seats.black) return 'Waiting for an opponent.'
  const check = state.check ? ' Check.' : ''
  if (!mine) return `${cap(state.turn)} to move.${check}`
  return mine === state.turn
    ? `Your move.${check}`
    : `Waiting for ${name(state.seats[state.turn])}…${check}`
}
