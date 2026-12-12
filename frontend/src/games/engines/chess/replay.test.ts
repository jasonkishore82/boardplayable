import { describe, expect, it } from 'vitest'
import { boardAfter, gameAt, shownPly } from './replay'
import { materialLead, STARTING_BOARD, type ChessState } from './rules'

const at = (moves: string) => boardAfter(moves.split(' '))

describe('boardAfter', () => {
  it('moves and takes', () => {
    const board = at('e2e4 d7d5 e4d5')
    expect(board.d5).toBe('P')
    expect(board.e4).toBeUndefined()
    expect(Object.keys(board)).toHaveLength(31)
  })

  it('castles on both sides', () => {
    const short = at('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1')
    expect([short.g1, short.f1, short.h1, short.e1]).toEqual(['K', 'R', undefined, undefined])
    const long = at('a2a3 d7d5 a3a4 c8f5 a4a5 d8d6 b2b3 b8c6 b3b4 e8c8')
    expect([long.c8, long.d8, long.a8, long.e8]).toEqual(['k', 'r', undefined, undefined])
  })

  it('takes en passant', () => {
    const board = at('e2e4 a7a6 e4e5 d7d5 e5d6')
    expect(board.d6).toBe('P')
    expect(board.d5).toBeUndefined()
  })

  it('promotes in the right colour', () => {
    expect(at('a2a4 h7h5 a4a5 h5h4 a5a6 h4h3 a6b7 h3g2 b7a8q g2h1n')).toMatchObject({ a8: 'Q', h1: 'n' })
  })
})

const game = {
  board: {},
  turn: 'white',
  winner: 'black',
  round: 2,
  legal: {},
  last: ['d8', 'h4'],
  check: 'e1',
  history: ['f3', 'e5', 'g4', 'Qh4#'],
  path: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
} as unknown as ChessState

describe('gameAt', () => {
  it('is the same game at the latest move', () => expect(gameAt(game, 4)).toBe(game))

  it('goes back to the start', () => {
    expect(gameAt(game, 0)).toMatchObject({ board: STARTING_BOARD, last: null, check: null, history: [] })
  })

  it('marks the last move and whose turn it was', () => {
    expect(gameAt(game, 3)).toMatchObject({ last: ['g2', 'g4'], turn: 'black', check: null })
  })

  it('finds the king in check from the notation', () => {
    const on = { ...game, history: [...game.history!, 'x'], path: [...game.path!, 'a2a3'] }
    expect(gameAt(on, 4).check).toBe('e1')
  })
})

describe('shownPly', () => {
  it('follows the game unless the player went back in this round', () => {
    expect(shownPly(game, null)).toBe(4)
    expect(shownPly(game, { round: 2, ply: 1 })).toBe(1)
    expect(shownPly(game, { round: 1, ply: 1 })).toBe(4)
    expect(shownPly({ ...game, path: undefined }, { round: 2, ply: 1 })).toBe(4)
  })
})

describe('materialLead', () => {
  it('counts what is on the board', () => {
    expect(materialLead(STARTING_BOARD, 'white')).toBe(0)
    const { a1: _rook, b8: _knight, ...rest } = STARTING_BOARD
    expect(materialLead(rest, 'black')).toBe(2)
    expect(materialLead(rest, 'white')).toBe(-2)
  })
})
