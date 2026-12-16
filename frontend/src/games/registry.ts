import type { ComponentType } from 'react'

// Props every game engine receives when it mounts.
export type GameEngineProps = {
  gameId: string
  /** Live room the player joined, when playing online. */
  roomId?: string
  /** Computer opponent to play, e.g. 'easy', 'medium' or 'jkw'. Only used when starting a room. */
  bot?: string
  /** The side the player asked for in the lobby ("white" or "black" in chess). Only used when taking a seat. */
  seat?: string
  /** Minutes each side gets, "0" for no clock (chess). Only used when starting a room. */
  minutes?: string
  /** BPT each player bets on every round (chess, tic-tac-toe), when the game is a bet. Only used when starting a room. */
  stake?: string
}

type EngineModule = { default: ComponentType<GameEngineProps> }

// Game engines, loaded on demand so each one ships in its own chunk.
// To add one: create src/games/engines/<id>/index.tsx with a default export,
// register it below, and set its status to 'available' in catalog.ts.
export const engines: Record<string, () => Promise<EngineModule>> = {
  chess: () => import('./engines/chess'),
  'tic-tac-toe': () => import('./engines/tic-tac-toe'),
  cricket: () => import('./engines/cricket'),
  'cricket-nets': () => import('./engines/cricket-nets'),
  'free-flight': () => import('./engines/free-flight'),
  bowling: () => import('./engines/bowling'),
  badminton: () => import('./engines/badminton'),
  'face-board': () => import('./engines/face-board'),
  'one-card': () => import('./engines/one-card'),
  roulette: () => import('./engines/roulette'),
  'race-car-x': () => import('./engines/race-car-x'),
  dogfight: () => import('./engines/dogfight'),
}
