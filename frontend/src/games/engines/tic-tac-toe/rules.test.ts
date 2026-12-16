import { describe, expect, it } from 'vitest'
import { canPlay, lastCell, myMark, newRoomCode, parseRoomCode, resultText, whatChanged, type TttState } from './rules'

const ada = { id: 'a', username: 'ada' }
const bo = { id: 'b', username: 'bo' }

function state(over: Partial<TttState> = {}): TttState {
  return {
    board: Array(9).fill(null),
    turn: 'X',
    winner: null,
    line: null,
    round: 1,
    scores: { X: 0, O: 0, draw: 0 },
    seats: { X: ada, O: bo },
    ...over,
  }
}

describe('tic-tac-toe state', () => {
  it('knows who is who', () => {
    expect(myMark(state(), 'a')).toBe('X')
    expect(myMark(state(), 'b')).toBe('O')
    expect(myMark(state(), 'c')).toBeNull()
  })

  it('says how a round ended', () => {
    expect(resultText('X', state().seats, 'a')).toBe('You won')
    expect(resultText('X', state().seats, 'b')).toBe('ada won')
    expect(resultText('draw', state().seats, 'a')).toBe('Draw')
    expect(resultText('aborted', state().seats, 'a')).toBe('Called off')
    expect(resultText('X', state().seats, 'b', 'time')).toBe('ada won on time')
  })

  it('finds the last square played', () => {
    expect(lastCell(state())).toBeNull()
    expect(lastCell(state({ history: ['X5', 'O1'] }))).toBe(0)
  })
})

describe('what a screen reader hears', () => {
  const said = (before: Partial<TttState>, now: Partial<TttState>, id = 'a') => whatChanged(state(before), state(now), id)

  it('says the start, for each player', () => {
    const waiting = { seats: { X: ada, O: null } }
    expect(said(waiting, {})).toBe('Round 1 started. You are X. Your turn.')
    expect(said(waiting, {}, 'b')).toBe('Round 1 started. You are O.')
    expect(said(waiting, {}, 'c')).toBe('Round 1 started.')
  })

  it('says each move and whose turn is next', () => {
    expect(said({}, { history: ['X6'], turn: 'O' })).toBe('X, row 2, column 3.')
    expect(said({}, { history: ['X6'], turn: 'O' }, 'b')).toBe('X, row 2, column 3. Your turn.')
    expect(said({ history: ['X6'] }, { history: ['X6'] })).toBe('')
  })

  it('says the end and the rematch', () => {
    expect(said({ history: [] }, { history: ['X3'], winner: 'X' }, 'b')).toBe('X, row 1, column 3. ada won.')
    expect(said({ winner: 'X' }, { winner: 'X', rematch_offer: 'O' })).toBe('bo wants a rematch.')
    expect(said({ winner: 'X' }, { round: 2, turn: 'O' }, 'b')).toBe('Round 2 started. You are O. Your turn.')
  })
})

describe('canPlay', () => {
  it('only on your turn, in an empty square, while the game runs', () => {
    expect(canPlay(state(), 'a', 4)).toBe(true)
    expect(canPlay(state(), 'b', 4)).toBe(false) // not O's turn
    expect(canPlay(state(), 'c', 4)).toBe(false) // spectator
    expect(canPlay(state({ board: ['X', ...Array(8).fill(null)] }), 'a', 0)).toBe(false)
    expect(canPlay(state({ winner: 'X' }), 'a', 4)).toBe(false)
    expect(canPlay(state({ seats: { X: ada, O: null } }), 'a', 4)).toBe(false)
    const bet = { stake: 100, house: false, accepted: ['X' as const], held: false, win: 90, fee: 10, result: null }
    expect(canPlay(state({ bet }), 'a', 4)).toBe(false) // the friend hasn't accepted the bet yet
    expect(canPlay(state({ bet: { ...bet, held: true } }), 'a', 4)).toBe(true)
  })
})

describe('room codes', () => {
  it('makes six digits', () => {
    expect(newRoomCode()).toMatch(/^\d{6}$/)
  })

  it('reads a code or a pasted link', () => {
    expect(parseRoomCode(' 048 215 ')).toBe('048215')
    expect(parseRoomCode('https://boardplayable.site/games/tic-tac-toe?room=048215')).toBe('048215')
    expect(parseRoomCode('no')).toBeNull()
    expect(parseRoomCode('12345')).toBeNull()
    expect(parseRoomCode('1234567')).toBeNull()
    expect(parseRoomCode('ab12cd')).toBeNull()
    expect(parseRoomCode('not a code!')).toBeNull()
  })
})
