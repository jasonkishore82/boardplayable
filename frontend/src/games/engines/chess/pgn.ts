// The game as PGN, the text format every chess program reads.

import type { ChessState, Color } from './rules'

const pad = (n: number) => String(n).padStart(2, '0')
const quoted = (text: string) => text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')

/** "1-0", "0-1", "1/2-1/2", or "*" for a game without a result. */
export function pgnResult(game: Pick<ChessState, 'winner'>): string {
  return { white: '1-0', black: '0-1', draw: '1/2-1/2', aborted: '*' }[game.winner ?? 'aborted']
}

export function toPgn(game: ChessState, now: Date = new Date()): string {
  const result = pgnResult(game)
  const player = (color: Color) => game.seats[color]?.username ?? '?'
  // The rating each side had when the game began.
  const elo = (color: Color) => {
    const rating = game.seats[color]?.rating
    return rating == null ? null : String(rating - (game.rating_change?.[color] ?? 0))
  }
  const tags: [string, string | null][] = [
    ['Event', 'BoardPlayable game'],
    ['Site', 'BoardPlayable'],
    ['Date', `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}`],
    ['Round', String(game.round)],
    ['White', player('white')],
    ['Black', player('black')],
    ['Result', result],
    ['WhiteElo', elo('white')],
    ['BlackElo', elo('black')],
    ['TimeControl', game.clock ? String(game.clock.control) : '-'],
    ['Termination', game.reason?.startsWith('timeout') ? 'time forfeit' : game.winner === 'aborted' ? 'abandoned' : 'normal'],
  ]
  const words = [
    ...(game.history ?? []).flatMap((san, i) => (i % 2 === 0 ? [`${i / 2 + 1}.`, san] : [san])),
    result,
  ]
  // PGN keeps its lines under 80 characters.
  const lines = ['']
  for (const word of words) {
    const line = lines[lines.length - 1]
    if (line && line.length + word.length + 1 > 79) lines.push(word)
    else lines[lines.length - 1] = line ? `${line} ${word}` : word
  }
  const header = tags.filter(([, value]) => value !== null).map(([name, value]) => `[${name} "${quoted(value!)}"]`)
  return `${header.join('\n')}\n\n${lines.join('\n')}\n`
}
