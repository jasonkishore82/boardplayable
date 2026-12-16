// Types for the plain-JSX race scene (RaceScene.jsx) and the race (race.js).
import type { ComponentType, RefObject } from 'react'

export type RaceView = 'chase' | 'hood' | 'tv'
export type RaceInput = { throttle: number; brake: number; steer: number }

export type Standing = { name: string; color: string; you: boolean; finished: number | null; s: number }
export type Readout = {
  phase: 'grid' | 'racing' | 'finished'
  lights: number
  speed: number
  lap: number
  laps: number
  position: number
  cars: number
  lapTime: number
  lastLap: number | null
  best: number | null
  time: number
  surface: 'road' | 'grass' | 'gravel'
  standings: Standing[]
}

/** The race state from race.js's createRace; the screen only passes it through. */
export type Race = { readonly __race: unique symbol }

export type RaceSceneProps = {
  race: RefObject<Race | null>
  input: RefObject<RaceInput>
  view?: RaceView
  paused?: boolean
  onHud: (r: Readout) => void
  trees?: number
}

declare const RaceScene: ComponentType<RaceSceneProps>
export default RaceScene
