import { describe, expect, it } from 'vitest'
import type { ChessState } from './rules'
import { sayMove, sayTime, whatChanged } from './say'

describe('sayMove', () => {
  it.each([
    ['e4', 1, 'White pawn to e4'],
    ['exd5', 2, 'Black pawn takes d5'],
    ['Nbxd2+', 3, 'White knight takes d2, check'],
    ['R1a3', 4, 'Black rook to a3'],
    ['bxa8=Q#', 5, 'White pawn takes a8 and becomes a queen, checkmate'],
    ['O-O', 6, 'Black castles kingside'],
    ['O-O-O+', 7, 'White castles queenside, check'],
  ])('%s', (san, ply, words) => expect(sayMove(san, ply)).toBe(words))
})

it('says times', () => {
  expect([300000, 61000, 9400, 0].map(sayTime)).toEqual(['5 minutes', '1 minute 1 second', '10 seconds', '0 seconds'])
})

const base = {
  turn: 'white',
  winner: null,
  reason: null,
  round: 1,
  live: true,
  history: [],
  draw_offer: null,
  rematch_offer: null,
  seats: { white: { id: 'a', username: 'ada' }, black: { id: 'b', username: 'bo' } },
} as unknown as ChessState

const change = (was: Partial<ChessState>, now: Partial<ChessState>, plies?: [number, number], me = 'a') => {
  const before = { ...base, ...was }
  const after = { ...base, ...now }
  return whatChanged(
    { game: before, ply: plies?.[0] ?? before.history!.length },
    { game: after, ply: plies?.[1] ?? after.history!.length },
    me,
  )
}

describe('whatChanged', () => {
  it('says the moves and whose turn it is', () => {
    expect(change({ history: ['e4'], turn: 'black' }, { history: ['e4', 'e5'] })).toBe('Black pawn to e5. Your move.')
    expect(change({}, { history: ['e4'], turn: 'black' })).toBe('White pawn to e4.')
    expect(change({}, {})).toBe('')
  })

  it('says when a game starts and ends', () => {
    expect(change({ live: false }, {})).toBe('Game 1 started. You are white.')
    expect(change({ history: ['e4'], winner: 'white' }, { round: 2 }, undefined, 'b')).toBe('Game 2 started. You are black.')
    expect(change({}, { winner: 'black', reason: 'resignation' })).toBe('bo won by resignation.')
  })

  it('says offers and takebacks', () => {
    expect(change({}, { draw_offer: 'black' })).toBe('bo offers a draw.')
    expect(change({ draw_offer: 'white' }, {})).toBe('Your draw offer was not accepted.')
    expect(change({ draw_offer: 'black' }, {})).toBe('')
    expect(change({ history: ['e4', 'e5'] }, {})).toBe('Move taken back. Your move.')
  })

  it('says the position when stepping through the moves', () => {
    const game = { history: ['e4', 'e5', 'Nf3'], turn: 'black' as const }
    expect(change(game, game, [3, 2])).toBe('Move 1: Black pawn to e5.')
    expect(change(game, game, [1, 0])).toBe('Start of the game.')
    expect(change(game, game, [2, 3])).toBe('Back to the latest position.')
  })
})
