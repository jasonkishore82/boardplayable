import type { CSSProperties } from 'react'
import type { CategoryId, Game } from '../../games/catalog'

// Cover colours for the dashboard's banner and cards. Each game gets two colours that suit its icon; a game added to
// the catalog without an entry here falls back to its category's colours, so it still gets a proper cover.

type Pair = [string, string]

const BY_GAME: Record<string, Pair> = {
  chess: ['#c98a4b', '#4a230d'],
  'tic-tac-toe': ['#b98a3e', '#4d5b68'],
  'face-board': ['#2b62d9', '#0f2a66'],
  'free-flight': ['#5d87c9', '#e89a6c'],
  'race-car-x': ['#e23b2e', '#2a1a3a'],
  dogfight: ['#e2483d', '#12456f'],
  warship: ['#2fb7ff', '#0b3570'],
  'snakes-and-ladders': ['#57c36a', '#18552e'],
  'game-of-life': ['#ffb347', '#c73e85'],
  'one-card': ['#ff4d4d', '#e0a21b'],
  roulette: ['#1f9d55', '#0a3320'],
  poker: ['#d62f4b', '#33091a'],
  bowling: ['#6a7bff', '#1a2066'],
  cricket: ['#8bc34a', '#24501a'],
  'cricket-nets': ['#3f9a3a', '#123d1c'],
  badminton: ['#9fb4d8', '#2e3f66'],
  tennis: ['#c6d93f', '#2f6b25'],
  'table-tennis': ['#ff7043', '#1e3a8a'],
  carrom: ['#e2b06a', '#5a2d12'],
  'higher-or-lower': ['#c98b4e', '#1b3b49'],
  'memory-match': ['#86a58b', '#1f545c'],
  stacker: ['#f2bd4a', '#9b4a35'],
  'orchard-slice': ['#c99a5c', '#2d4833'],
  'mini-golf': ['#b37a43', '#3d8c46'],
  'desert-run': ['#e2b87c', '#4f6f6b'],
  'dragon-flight': ['#e0782c', '#5e6d7c'],
  'crater-lake-cruise': ['#2fa8c8', '#8a5a3a'],
  'crazy-eights': ['#c9a04a', '#7a2632'],
  slots: ['#c9c8c2', '#a8291f'],
  'scratch-cards': ['#f2c14e', '#16704f'],
  plinko: ['#e8cc98', '#24484a'],
  'money-wheel': ['#d9a441', '#2f5d3a'],
  'claw-machine': ['#efe3c4', '#a8322d'],
  'rock-paper-scissors': ['#a8733f', '#b3322a'],
  bingo: ['#c22f78', '#5e3d27'],
  'pen-fight': ['#1f4c9c', '#7a4526'],
  'classic-snakes': ['#c2653b', '#5d7f3c'],
  'top-rung': ['#c9a04a', '#6e4524'],
  'buzzer-quiz': ['#d29a2e', '#7d1f24'],
  'draw-and-guess': ['#e6dccb', '#c8372d'],
}

const BY_CATEGORY: Record<CategoryId, Pair> = {
  strategy: ['#8a4dff', '#2a1366'],
  classic: ['#ff5a6e', '#6a1430'],
  arcade: ['#3fb6ff', '#173a7a'],
  casino: ['#1f9d55', '#0a3320'],
  sports: ['#ffb347', '#7a3a10'],
  'game-show': ['#d29a2e', '#4a1a12'],
  party: ['#e6dccb', '#7a2a22'],
}

// Real in-game frames (public/covers/), captured from each game's 3D view. A game listed here shows its frame on the
// banner and its card; the others show their icon on a tint until they have one. To add or refresh one, drop a
// 16:9-ish JPEG named after the game id into public/covers/ and list it here.
const SHOTS: Record<string, string> = {
  chess: '/covers/chess.jpg',
  'tic-tac-toe': '/covers/tic-tac-toe.jpg',
  'free-flight': '/covers/free-flight.jpg',
  dogfight: '/covers/dogfight.jpg',
  bowling: '/covers/bowling.jpg',
  roulette: '/covers/roulette.jpg',
  'one-card': '/covers/one-card.jpg',
  'higher-or-lower': '/covers/higher-or-lower.jpg',
  'memory-match': '/covers/memory-match.jpg',
  stacker: '/covers/stacker.jpg',
  'orchard-slice': '/covers/orchard-slice.jpg',
  'mini-golf': '/covers/mini-golf.jpg',
  'desert-run': '/covers/desert-run.jpg',
  'dragon-flight': '/covers/dragon-flight.jpg',
  'crater-lake-cruise': '/covers/crater-lake-cruise.jpg',
  'crazy-eights': '/covers/crazy-eights.jpg',
  slots: '/covers/slots.jpg',
  'scratch-cards': '/covers/scratch-cards.jpg',
  plinko: '/covers/plinko.jpg',
  'money-wheel': '/covers/money-wheel.jpg',
  'claw-machine': '/covers/claw-machine.jpg',
  'rock-paper-scissors': '/covers/rock-paper-scissors.jpg',
  bingo: '/covers/bingo.jpg',
  'pen-fight': '/covers/pen-fight.jpg',
  'classic-snakes': '/covers/classic-snakes.jpg',
  'top-rung': '/covers/top-rung.jpg',
  'buzzer-quiz': '/covers/buzzer-quiz.jpg',
  'draw-and-guess': '/covers/draw-and-guess.jpg',
}

/** The game's in-game screenshot, when it has one. */
export function coverShot(game: Game): string | undefined {
  return SHOTS[game.id]
}

/** CSS variables --c1 and --c2 for a game's cover. The stylesheet mutes them toward slate, so they read as an
 *  accent rather than a toy box. */
export function coverStyle(game: Game): CSSProperties {
  const [c1, c2] = BY_GAME[game.id] ?? BY_CATEGORY[game.category]
  return { '--c1': c1, '--c2': c2 } as CSSProperties
}
