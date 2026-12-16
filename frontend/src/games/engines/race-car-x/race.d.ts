// Types for the plain-JS race (race.js).
import type { Race, RaceInput, Readout } from './RaceScene'

export const MAX_CARS: number
export const L: number
export const TEAM_COLORS: string[]
export const DIFFICULTY: Record<'easy' | 'medium' | 'hard', { name: string; pace: [number, number] }>
export type Difficulty = keyof typeof DIFFICULTY

export function createRace(opts?: { laps?: number; opponents?: number; difficulty?: Difficulty; color?: string; name?: string; random?: () => number }): Race
export function stepRace(R: Race, input: Partial<RaceInput>, dt: number): void
export function readout(R: Race): Readout
export function resetPlayer(R: Race): void
export function gridSlot(g: number): { s: number; lat: number }
export function locate(x: number, z: number, near?: number): { i: number; f: number; lat: number }
