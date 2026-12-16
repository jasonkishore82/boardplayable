// The game in words, for people who hear the page rather than see it.

import { useCallback, useEffect, useRef, useState } from 'react'
import { myColor, statusLine, type ChessState, type Color } from './rules'

const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }
const SAN = /^([KQRBN])?[a-h]?[1-8]?(x)?([a-h][1-8])(?:=([QRBN]))?([+#])?$/

const side = (ply: number) => (ply % 2 === 1 ? 'White' : 'Black')

/** "Nxf3+", the fifth half-move, is "White knight takes f3, check". */
export function sayMove(san: string, ply: number): string {
  const end = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : ''
  const castled = san.match(/^O-O(-O)?/)
  if (castled) return `${side(ply)} castles ${castled[1] ? 'queenside' : 'kingside'}${end}`
  const parts = san.match(SAN)
  if (!parts) return `${side(ply)} ${san}`
  const [, piece, takes, square, promoted] = parts
  const becomes = promoted ? ` and becomes a ${NAMES[promoted]}` : ''
  return `${side(ply)} ${piece ? NAMES[piece] : 'pawn'} ${takes ? 'takes' : 'to'} ${square}${becomes}${end}`
}

/** "4 minutes 5 seconds". */
export function sayTime(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  return [minutes > 0 && count(minutes, 'minute'), (seconds > 0 || minutes === 0) && count(seconds, 'second')]
    .filter(Boolean)
    .join(' ')
}

/** The game and the position on the board, which may be an earlier one. */
export type Moment = { game: ChessState; ply: number }

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white')

/** What to say when the game goes from `before` to `now`. Empty when nothing worth saying has changed. */
export function whatChanged(before: Moment, now: Moment, myId: string | undefined): string {
  const game = now.game
  const was = before.game
  const mine = myColor(game, myId)
  const history = game.history ?? []
  const oldCount = was.history?.length ?? 0
  const newRound = game.round !== was.round
  const said: string[] = []

  if (game.live !== false && !game.winner && (newRound || was.live === false)) {
    said.push(`Game ${game.round} started${mine ? `. You are ${mine}` : ''}`)
  }

  const from = newRound ? 0 : oldCount
  history.slice(from).forEach((san, i) => said.push(sayMove(san, from + i + 1)))
  if (!newRound && history.length < oldCount) said.push('Move taken back')

  if (game.winner && game.winner !== was.winner) {
    said.push(statusLine(game, myId).replace(/\.$/, ''))
  } else if (!game.winner && mine === game.turn && (history.length !== oldCount || (said.length > 0 && newRound))) {
    said.push('Your move')
  }

  if (mine) {
    const them = game.seats[other(mine)]?.username ?? 'Your opponent'
    if (game.draw_offer === other(mine) && was.draw_offer !== game.draw_offer) said.push(`${them} offers a draw`)
    if (was.draw_offer === mine && !game.draw_offer && !game.winner) said.push('Your draw offer was not accepted')
    if (game.rematch_offer === other(mine) && was.rematch_offer !== game.rematch_offer) said.push(`${them} wants a rematch`)
  }

  // Stepping through the moves. New moves have been said already.
  if (said.length === 0 && before.ply !== now.ply) {
    if (now.ply === history.length) said.push('Back to the latest position')
    else if (now.ply === 0) said.push('Start of the game')
    else said.push(`Move ${Math.ceil(now.ply / 2)}: ${sayMove(history[now.ply - 1], now.ply)}`)
  }
  return said.length ? `${said.join('. ')}.` : ''
}

/** The latest thing to announce, and a way to announce something else. Put the text in a live region. */
export function useAnnouncer(game: ChessState, ply: number, myId: string | undefined): [string, (text: string) => void] {
  const [text, setText] = useState('')
  const before = useRef<Moment>({ game, ply })
  useEffect(() => {
    const said = whatChanged(before.current, { game, ply }, myId)
    before.current = { game, ply }
    if (said) setText(said)
  }, [game, ply, myId])
  return [text, useCallback((next: string) => setText(next), [])]
}
