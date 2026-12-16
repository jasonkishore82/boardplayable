// Tic-tac-toe as the server sends it. The server is the referee; this file only describes the state
// and turns it into words for the player.

import type { Bet } from '../../room/bet'

export type Mark = 'X' | 'O'
export type Seat = { id: string; username: string | null } | null

export type TttState = {
  board: (Mark | null)[]
  turn: Mark
  /** "aborted" when a bet round was called off before both sides moved. */
  winner: Mark | 'draw' | 'aborted' | null
  /** How a round was won other than by a line. */
  reason?: 'time' | 'abandonment' | null
  /** In a bet: milliseconds the side to move had left when the server sent this; null when no move is timed. */
  time_left?: number | null
  line: number[] | null
  round: number
  /** This round's moves as the mark and square number, e.g. ["X5", "O1"]. */
  history?: string[]
  scores: { X: number; O: number; draw: number }
  /** How each finished round ended, oldest first. */
  results?: (Mark | 'draw')[]
  /** Who has asked for another round, once this one is over. */
  rematch_offer?: Mark | null
  seats: { X: Seat; O: Seat }
  /** Set when the room is a bet (Bet mode), always against a friend. */
  bet?: Bet<Mark>
}

/** The widest the board gets, in pixels. Three squares a side need no more. */
export const BOARD_SIZE = 600

export function myMark(state: TttState, myId: string | undefined): Mark | null {
  if (!myId) return null
  if (state.seats.X?.id === myId) return 'X'
  if (state.seats.O?.id === myId) return 'O'
  return null
}

export const otherMark = (mark: Mark): Mark => (mark === 'X' ? 'O' : 'X')

/** The square played last, 0 to 8, from an entry like "X5". */
export function lastCell(state: TttState): number | null {
  const last = state.history?.at(-1)
  return last ? Number(last.slice(1)) - 1 : null
}

/** How a round ended: "You won", "ada won on time" or "Draw". */
export function resultText(
  winner: Mark | 'draw' | 'aborted',
  seats: TttState['seats'],
  myId: string | undefined,
  reason?: TttState['reason'],
): string {
  if (winner === 'draw') return 'Draw'
  if (winner === 'aborted') return 'Called off'
  const seat = seats[winner]
  const how = reason === 'time' ? ' on time' : reason === 'abandonment' ? ': opponent left' : ''
  return `${seat && seat.id === myId ? 'You' : (seat?.username ?? winner)} won${how}`
}

/** "row 2, column 3" */
export const placeOf = (cell: number) => `row ${Math.floor(cell / 3) + 1}, column ${(cell % 3) + 1}`

/** What a screen reader should hear when the game goes from `before` to `now`. Empty when nothing has changed. */
export function whatChanged(before: TttState, now: TttState, myId: string | undefined): string {
  const mine = myMark(now, myId)
  const full = (state: TttState) => !!state.seats.X && !!state.seats.O
  const newRound = now.round !== before.round
  const started = full(now) && (newRound || !full(before))
  const said: string[] = []

  if (started && !now.winner) said.push(`Round ${now.round} started${mine ? `. You are ${mine}` : ''}`)

  const fresh = (now.history ?? []).slice(newRound ? 0 : (before.history?.length ?? 0))
  for (const move of fresh) said.push(`${move[0]}, ${placeOf(Number(move.slice(1)) - 1)}`)

  if (now.winner && (newRound || !before.winner)) said.push(resultText(now.winner, now.seats, myId, now.reason))
  else if (!now.winner && mine === now.turn && full(now) && (started || fresh.length > 0)) said.push('Your turn')

  if (mine && now.rematch_offer === otherMark(mine) && before.rematch_offer !== now.rematch_offer) {
    said.push(`${now.seats[otherMark(mine)]?.username ?? 'Your opponent'} wants a rematch`)
  }
  return said.length ? `${said.join('. ')}.` : ''
}

/** Whether this player can take this square right now. */
export function canPlay(state: TttState, myId: string | undefined, cell: number): boolean {
  if (state.winner || state.board[cell] !== null) return false
  if (!state.seats.X || !state.seats.O) return false
  if (state.bet && !state.bet.held) return false // a bet starts once both players agree to it
  return myMark(state, myId) === state.turn
}

export { newRoomCode, parseRoomCode } from '../../room/code'
