// Types for the plain-JS circuit (track.js): the parts the race's tests read.

type Frame = { x: number; z: number; tx: number; tz: number; nx: number; nz: number }

export const W: number
export const HALF: number
export const N: number
export const PIT: { x0: number; x1: number; bays: number; lane: number; laneW: number; wall: number; front: number; back: number }

export const TRACK: {
  px: Float32Array
  pz: Float32Array
  tx: Float32Array
  tz: Float32Array
  nx: Float32Array
  nz: Float32Array
  k: Float32Array
  v: Float32Array
  gL: Float32Array
  gR: Float32Array
  bL: Float32Array
  bR: Float32Array
  length: number
  ds: number
  lap: number
  sample: (u: number, off?: number, out?: Partial<Frame>) => Frame
  lineAt: (u: number) => number
  pitZone: (i: number) => boolean
}

export function wrap(i: number): number
