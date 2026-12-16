import { describe, expect, it } from 'vitest'
import { toPgn } from './pgn'
import { premoveTargets } from './premove'
import { STARTING_BOARD, statusLine, type ChessState } from './rules'
import { soundOf } from './sounds'

describe('premoveTargets', () => {
  const from = (square: string, board = STARTING_BOARD) => premoveTargets(board, square).sort()

  it('lets a pawn step, jump from home and take', () => {
    expect(from('e2')).toEqual(['d3', 'e3', 'e4', 'f3'])
    expect(from('a7')).toEqual(['a5', 'a6', 'b6'])
    expect(from('e4', { e4: 'P' })).toEqual(['d5', 'e5', 'f5'])
  })

  it('looks past pieces in the way, its own included', () => {
    expect(from('a1')).toHaveLength(14)
    expect(from('b1')).toEqual(['a3', 'c3', 'd2'])
  })

  it('offers castling from the king’s own square only', () => {
    expect(from('e8')).toEqual(['c8', 'd7', 'd8', 'e7', 'f7', 'f8', 'g8'])
    expect(from('e4', { e4: 'K' })).toHaveLength(8)
    expect(from('e5', {})).toEqual([])
  })
})

const game = {
  winner: 'white',
  reason: 'timeout',
  round: 2,
  history: ['e4', 'e5', 'Nf3'],
  seats: { white: { id: 'a', username: 'A "B"', rating: 1220 }, black: { id: 'b', username: 'bo', rating: null } },
  rating_change: { white: 20, black: -20 },
  clock: { control: 180, white: 1, black: 0, running: null },
} as unknown as ChessState

describe('toPgn', () => {
  it('writes the tags and the moves', () => {
    expect(toPgn(game, new Date(2026, 0, 5))).toBe(
      [
        '[Event "BoardPlayable game"]',
        '[Site "BoardPlayable"]',
        '[Date "2026.01.05"]',
        '[Round "2"]',
        '[White "A \\"B\\""]',
        '[Black "bo"]',
        '[Result "1-0"]',
        '[WhiteElo "1200"]',
        '[TimeControl "180"]',
        '[Termination "time forfeit"]',
        '',
        '1. e4 e5 2. Nf3 1-0',
        '',
      ].join('\n'),
    )
  })

  it('keeps long games under 80 characters a line', () => {
    const text = toPgn({ ...game, winner: 'draw', history: Array(200).fill('Nbxd2+') })
    expect(Math.max(...text.split('\n').map((line) => line.length))).toBeLessThan(80)
    expect(text.trim().endsWith('1/2-1/2')).toBe(true)
  })
})

it('picks the sound from the notation', () => {
  expect(['e4', 'exd5', 'Qxf7+', 'Qh4#', 'O-O'].map(soundOf)).toEqual(['move', 'capture', 'check', 'check', 'move'])
})

it('says when a game was called off', () => {
  expect(statusLine({ ...game, winner: 'aborted', reason: 'aborted' }, 'a')).toBe('Game aborted.')
})
