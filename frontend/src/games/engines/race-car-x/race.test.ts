import { describe, expect, it } from 'vitest'
import { HALF, TRACK as T } from './circuit/track.js'
import { L, createRace, readout, resetPlayer, stepRace } from './race'

// Whole races, stepped like the game (240 Hz). The race's insides are plain JS objects: the tests read them freely.
const H = 1 / 240
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any

function seeded(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

/** A tidy driver: aims at the racing line a little ahead and keeps to a safe share of the circuit's speed. */
function autopilot(R: Any, pace = 0.85) {
  const p = R.player
  const u = p.u + 10 / T.ds // look 10 m ahead
  const P = T.sample(u, T.lineAt(u) * 0.6, {})
  const want = Math.atan2(P.z - p.z, P.x - p.x)
  let err = want - p.a
  err = Math.atan2(Math.sin(err), Math.cos(err))
  const i = Math.round(((u % 800) + 800) % 800) % 800
  const vt = T.v[i] * pace
  return { steer: Math.max(-1, Math.min(1, -err * 3)), throttle: p.v < vt ? 1 : 0, brake: p.v > vt + 2 ? 1 : 0 }
}

describe('Race Car X', () => {
  it('holds everyone on the grid through the lights, then goes', () => {
    const R: Any = createRace({ random: seeded(1) })
    const start = { x: R.player.x, z: R.player.z }
    let most = 0
    while (R.phase === 'grid') {
      stepRace(R, { throttle: 1 }, H)
      most = Math.max(most, R.lights)
    }
    expect(most).toBe(5)
    expect(R.lights).toBe(0)
    expect(Math.hypot(R.player.x - start.x, R.player.z - start.z)).toBeLessThan(1e-6) // no jump start
    for (let t = 0; t < 3; t += H) stepRace(R, { throttle: 1 }, H)
    expect(R.player.v).toBeGreaterThan(15)
  })

  it('the computer field races several laps without driving through each other', () => {
    const R: Any = createRace({ laps: 3, opponents: 11, difficulty: 'hard', random: seeded(2) })
    let closest = Infinity
    while (R.phase === 'grid') stepRace(R, {}, H)
    for (let t = 0; t < 200 && R.ai.some((c: Any) => c.finished === null); t += H) {
      stepRace(R, { brake: 1 }, H) // you stay parked at the back of the grid, out of the way
      for (let a = 0; a < R.ai.length; a++)
        for (let b = a + 1; b < R.ai.length; b++) closest = Math.min(closest, Math.hypot(R.ai[a].x - R.ai[b].x, R.ai[a].z - R.ai[b].z))
    }
    expect(R.ai.every((c: Any) => c.finished !== null)).toBe(true)
    expect(closest).toBeGreaterThan(1.2)
    // they finish in a spread, not all together
    const times = R.ai.map((c: Any) => c.finished as number)
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(2)
  })

  it('a steady driver gets round, finishes, and gets lap times and a place', () => {
    const R: Any = createRace({ laps: 2, opponents: 3, difficulty: 'easy', random: seeded(3) })
    while (R.phase === 'grid') stepRace(R, {}, H)
    let hits = 0
    for (let t = 0; t < 240 && R.phase !== 'finished'; t += H) {
      const before = R.player.hit || 0
      stepRace(R, autopilot(R), H)
      hits += (R.player.hit || 0) - before
    }
    const r = readout(R)
    expect(r.phase).toBe('finished')
    expect(R.player.laps).toHaveLength(2)
    expect(r.best).toBeGreaterThan(20)
    expect(r.best).toBeLessThan(90)
    expect(r.position).toBeGreaterThanOrEqual(1)
    expect(hits).toBeLessThan(40)
  })

  it('the barriers keep the car on the circuit, flat out with the wheel locked', () => {
    for (const steer of [1, -1]) {
      const R: Any = createRace({ opponents: 1, random: seeded(4) })
      while (R.phase === 'grid') stepRace(R, {}, H)
      let worst = 0
      for (let t = 0; t < 30; t += H) {
        stepRace(R, { throttle: 1, steer }, H)
        const i = R.player.i
        const lim = R.player.lat > 0 ? T.bL[i] : T.bR[i]
        worst = Math.max(worst, Math.abs(R.player.lat) - lim)
      }
      expect(worst).toBeLessThan(0.05)
    }
  })

  it('the grass and the gravel slow you down', () => {
    const R: Any = createRace({ opponents: 1, random: seeded(5) })
    while (R.phase === 'grid') stepRace(R, {}, H)
    const p = R.player
    const top = (lat: number) => {
      resetPlayer(R)
      // put the car on the straight before turn 1, off to the side
      const P = T.sample(40, lat, {})
      Object.assign(p, { x: P.x, z: P.z, a: Math.atan2(P.tz, P.tx), v: 30 })
      for (let t = 0; t < 1.5; t += H) stepRace(R, { throttle: 1 }, H)
      return p.v
    }
    expect(top(-(HALF + 3))).toBeLessThan(top(0) - 5)
  })

  it('a lap is the length of the circuit', () => {
    expect(L).toBeGreaterThan(1000)
    expect(L).toBeLessThan(1800)
  })
})
