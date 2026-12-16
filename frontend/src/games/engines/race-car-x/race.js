import { HALF, N, PIT, TRACK as T, wrap } from './circuit/track.js'

// Race Car X's race: your car, the computer's cars, the start lights, laps and positions. Plain JS with no React or
// three.js rendering, so the scene steps it every frame and the tests can run whole races.
//
// The track (circuit/track.js) is a closed line sampled every T.ds metres (N samples). Distances along it are
// "unwrapped": 0 at the start line, negative on the grid behind it, L at the end of lap one, 2L after lap two.
// Sideways offsets ("lat") are metres to the left of the centre line, which is always the infield.
//
// Your car is a simple arcade car: an engine that runs out of pull near top speed, strong brakes, steering limited by
// the tyres' grip (so it understeers rather than spins), less grip and more drag on the grass and the gravel, and
// barriers that stop it and turn it along the track. The computer's cars drive the circuit's own speed profile (the
// fastest each corner can be taken, braking and accelerating between them), each at its own share of it, follow the
// car in front, and pull out to pass.

export const MAX_CARS = 12
export const L = T.length
const DS = T.ds

// your car
const VMAX = 54 // m/s, about 195 km/h
const ENGINE = 9 // m/s² of pull from a standstill
const BRAKE = 19
const REVERSE = 7 // m/s, backing out of a barrier
const STEER_RATE = 3.2 // how fast the wheel turns (full lock per 1/3.2 s)
const MAX_CURVE = 0.13 // the tightest turn at walking pace: about a 7.7 m radius
const SURFACES = {
  road: { grip: 20, drag: 0 },
  grass: { grip: 10, drag: 0.55 },
  gravel: { grip: 7, drag: 1.6 },
}
const CAR_R = 1.9 // cars touch closer than this, centre to centre
const WALL = 1.15 // the car's half width and the barrier's

// the computer
export const DIFFICULTY = {
  easy: { name: 'Easy', pace: [0.78, 0.86] },
  medium: { name: 'Medium', pace: [0.86, 0.93] },
  hard: { name: 'Hard', pace: [0.92, 0.985] },
}
const AI_ACCEL = 9 // as quick off the line as you (the circuit's speed profile still caps them)
const AI_BRAKE = 13
const NAMES = ['Vega', 'Okafor', 'Lindqvist', 'Moreau', 'Tanaka', 'Rossi', 'Brandt', 'Silva', 'Kowalski', 'Haddad', 'Novak']
export const TEAM_COLORS = ['#e23b2e', '#1f6fd6', '#f2b316', '#17a865', '#f26a1b', '#8c3fd1']

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const wrapHalf = (d) => ((((d + N / 2) % N) + N) % N) - N / 2

/** The grid: slot 0 is pole, two by two behind the start line, as painted on the road. */
export function gridSlot(g) {
  return { s: -(7 + g * 7.5) - 2.2, lat: g % 2 ? -2.7 : 2.7 }
}

/** Where along and across the track a point is, searching near sample `near` (or everywhere). */
export function locate(x, z, near = -1) {
  let bi = 0
  let bd = Infinity
  const from = near < 0 ? 0 : near - 30
  const to = near < 0 ? N - 1 : near + 30
  for (let k = from; k <= to; k++) {
    const i = wrap(k)
    const d = (x - T.px[i]) ** 2 + (z - T.pz[i]) ** 2
    if (d < bd) (bd = d), (bi = i)
  }
  const dx = x - T.px[bi]
  const dz = z - T.pz[bi]
  return { i: bi, f: (dx * T.tx[bi] + dz * T.tz[bi]) / DS, lat: dx * T.nx[bi] + dz * T.nz[bi] }
}

// how far the car can go each side of the centre line before it meets the barrier
function limits(i) {
  // along the pit straight the pit wall stands closer than the infield barrier
  const left = T.pitZone(i) ? Math.min(T.bL[i], T.pz[i] - PIT.wall) : T.bL[i]
  return { left: left - WALL, right: T.bR[i] - WALL }
}

function surface(i, lat) {
  const a = Math.abs(lat)
  if (a <= HALF + 1.2) return SURFACES.road // the road and its kerbs
  const gravel = lat > 0 ? T.gL[i] : T.gR[i]
  return a < HALF + 1.1 + gravel ? SURFACES.gravel : SURFACES.grass
}

function makePlayer(slot, color, name) {
  const g = gridSlot(slot)
  const u = g.s / DS
  const p = T.sample(u, g.lat, {})
  return { you: true, name, color, slot, x: p.x, z: p.z, a: Math.atan2(p.tz, p.tx), v: 0, steer: 0, u, i: wrap(Math.round(u)), lat: g.lat, s: g.s, yaw: 0, roll: 0, finished: null, laps: [], surface: 'road' }
}

function makeAI(slot, pace, color, name) {
  const g = gridSlot(slot)
  return { you: false, name, color, slot, pace, s: g.s, lat: g.lat, gridLat: g.lat, latT: g.lat, v: 0, x: 0, z: 0, yaw: 0, roll: 0, finished: null, blocked: 0 }
}

/**
 * A new race. laps: how many. opponents: how many computer cars (1 to 11). difficulty: a key of DIFFICULTY.
 * color: your car's paint. You start from the back of the grid.
 */
export function createRace({ laps = 3, opponents = 11, difficulty = 'medium', color = '#e23b2e', name = 'You', random = Math.random } = {}) {
  const n = clamp(Math.round(opponents), 1, MAX_CARS - 1)
  const [lo, hi] = (DIFFICULTY[difficulty] ?? DIFFICULTY.medium).pace
  const ai = Array.from({ length: n }, (_, k) => {
    // the quicker cars start nearer the front, but not in strict order
    const pace = hi - ((hi - lo) * (k + random() * 1.5)) / (n + 1.5)
    const team = TEAM_COLORS[(k >> 1) % TEAM_COLORS.length]
    return makeAI(k, pace, k % 2 ? shade(team, 0.72) : team, NAMES[k % NAMES.length])
  })
  const player = makePlayer(n, color, name)
  const R = { laps, phase: 'grid', t: 0, lights: 0, goAt: 5.4 + random() * 1.4, time: 0, player, ai, cars: [...ai, player], paintDirty: true }
  placeAll(R)
  return R
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16)
  const c = (v) => Math.round(v * k).toString(16).padStart(2, '0')
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`
}

/** One step of dt seconds. input: { throttle 0..1, brake 0..1, steer -1 (right)..1 (left) }. */
export function stepRace(R, input, dt) {
  R.t += dt
  if (R.phase === 'grid') {
    // five red lights, one a second, then a pause you can't predict, then out
    R.lights = Math.min(5, Math.floor(R.t))
    if (R.t >= R.goAt) {
      R.phase = 'racing'
      R.lights = 0
    }
  } else {
    R.time += dt
    for (const c of R.ai) stepAI(R, c, dt)
    stepPlayer(R, R.phase === 'grid' ? {} : input, dt)
    bump(R)
    finishLine(R)
  }
  placeAll(R)
}

// ---- your car

function stepPlayer(R, input, dt) {
  const p = R.player
  const throttle = clamp(input.throttle || 0, 0, 1)
  const brake = clamp(input.brake || 0, 0, 1)
  p.steer += clamp(clamp(input.steer || 0, -1, 1) - p.steer, -STEER_RATE * dt, STEER_RATE * dt)

  const surf = surface(p.i, p.lat)
  p.surface = surf === SURFACES.road ? 'road' : surf === SURFACES.gravel ? 'gravel' : 'grass'
  let acc = throttle * ENGINE * (1 - (Math.max(0, p.v) / VMAX) ** 2)
  if (brake) {
    // the brake pedal stops the car, then backs it up
    if (p.v > 0.5) acc -= BRAKE * brake
    else acc -= brake * 4 * (p.v > -REVERSE ? 1 : 0)
  }
  acc -= 0.0028 * p.v * Math.abs(p.v) + surf.drag * p.v + (throttle || brake ? 0 : 0.6 * Math.sign(p.v))
  const before = p.v
  p.v += acc * dt
  if (!brake && before > 0 && p.v < 0) p.v = 0 // rolling to a stop, not backwards
  if (!throttle && before < 0 && p.v > 0) p.v = 0

  // steering: the turn the wheel asks for, as tight as the tyres allow at this speed
  const curve = p.steer * Math.min(MAX_CURVE, surf.grip / Math.max(1, p.v * p.v))
  p.a -= curve * p.v * dt
  p.roll = clamp(curve * p.v * p.v * 0.0032, -0.08, 0.08)
  p.x += Math.cos(p.a) * p.v * dt
  p.z += Math.sin(p.a) * p.v * dt

  where(p)
  // the barriers
  const lim = limits(p.i)
  const over = p.lat > lim.left ? p.lat - lim.left : p.lat < -lim.right ? p.lat + lim.right : 0
  if (over) {
    const nx = T.nx[p.i]
    const nz = T.nz[p.i]
    p.x -= nx * over
    p.z -= nz * over
    p.lat -= over
    // the barrier takes the speed going into it and turns the car along it
    const dx = Math.cos(p.a)
    const dz = Math.sin(p.a)
    const into = Math.abs(dx * nx + dz * nz)
    const fwd = dx * T.tx[p.i] + dz * T.tz[p.i] >= 0 ? 1 : -1
    p.a = Math.atan2(T.tz[p.i] * fwd, T.tx[p.i] * fwd)
    p.v *= 1 - 0.75 * into
    p.hit = (p.hit || 0) + 1
  }
}

// works out where your car is on the track (sample, sideways offset, distance along)
function where(p) {
  const q = locate(p.x, p.z, p.i)
  const u = q.i + q.f
  p.u += wrapHalf(u - (p.u - Math.floor(p.u / N) * N))
  p.i = q.i
  p.lat = q.lat
  p.s = p.u * DS
}

// ---- the computer's cars

function stepAI(R, c, dt) {
  const i = wrap(Math.round(c.s / DS))
  const line = T.lineAt(c.s / DS) * 0.86
  let target = T.v[i] * c.pace
  // the car (or you) in front, in the same lane: follow it, and look for a way past
  let ahead = null
  for (const o of R.cars) {
    if (o === c) continue
    const gap = o.s - c.s
    if (gap > 0 && gap < 16 && Math.abs(o.lat - c.lat) < 2.6 && (!ahead || gap < ahead.gap)) ahead = { o, gap }
  }
  if (ahead) {
    const room = HALF - 1.3
    // pass on whichever side of it there is more road
    const side = ahead.o.lat > 0 ? -1 : 1
    c.latT = clamp(ahead.o.lat + side * 3.3, -room, room)
    c.blocked = 1.2
    target = Math.min(target, Math.max(0, ahead.o.v) + (ahead.gap - 7) * 1.2)
  } else if ((c.blocked -= dt) <= 0) {
    // off the grid and onto the racing line over the first 150 m
    const k = clamp((c.s + 40) / 190, 0, 1)
    c.latT = c.gridLat + (line - c.gridLat) * k
  }
  c.v += clamp(target - c.v, -AI_BRAKE * dt, AI_ACCEL * c.pace * dt)
  c.v = Math.max(0, c.v)
  c.s += c.v * dt
  c.lat += clamp(c.latT - c.lat, -3.5 * dt, 3.5 * dt)
}

// your car against theirs: you bounce off and lose some speed (theirs are heavier and on rails)
function bump(R) {
  const p = R.player
  for (const c of R.ai) {
    const dx = p.x - c.x
    const dz = p.z - c.z
    const d = Math.hypot(dx, dz)
    if (d >= CAR_R * 2 || d < 1e-6) continue
    const push = CAR_R * 2 - d
    p.x += (dx / d) * push
    p.z += (dz / d) * push
    p.v *= 0.9
    where(p)
  }
}

function finishLine(R) {
  const D = R.laps * L
  for (const c of R.cars) {
    if (c.finished !== null) continue
    if (c.you) {
      // a lap is done each time the car crosses the line going forwards
      const done = Math.floor(c.s / L)
      if (done > c.laps.length && done >= 1) c.laps.push(R.time - c.laps.reduce((a, b) => a + b, 0))
    }
    if (c.s >= D) c.finished = R.time
  }
  if (R.player.finished !== null && R.phase === 'racing') R.phase = 'finished'
}

// ---- for drawing

function placeAll(R) {
  const P = {}
  const Q = {}
  for (const c of R.ai) {
    const u = c.s / DS
    T.sample(u, c.lat, P)
    T.sample(u + 2, c.lat, Q)
    c.x = P.x
    c.z = P.z
    c.yaw = Math.atan2(-(Q.z - P.z), Q.x - P.x)
    c.roll = clamp(T.k[wrap(Math.round(u))] * c.v * c.v * 0.0032, -0.08, 0.08)
  }
  R.player.yaw = -R.player.a
}

/** Everyone in race order: finishers by time, the rest by distance covered. */
export function standings(R) {
  return R.cars.slice().sort((a, b) => {
    if (a.finished !== null || b.finished !== null) {
      if (a.finished === null) return 1
      if (b.finished === null) return -1
      return a.finished - b.finished
    }
    return b.s - a.s
  })
}

/** What the screen shows, read a few times a second. */
export function readout(R) {
  const p = R.player
  const order = standings(R)
  const lapsDone = p.laps.length
  const lapStart = p.laps.reduce((a, b) => a + b, 0)
  const best = p.laps.length ? Math.min(...p.laps) : null
  return {
    phase: R.phase,
    lights: R.lights,
    speed: Math.round(Math.abs(p.v) * 3.6),
    lap: Math.min(R.laps, lapsDone + 1),
    laps: R.laps,
    position: order.indexOf(p) + 1,
    cars: R.cars.length,
    lapTime: R.phase === 'grid' ? 0 : R.time - lapStart,
    lastLap: p.laps.length ? p.laps[p.laps.length - 1] : null,
    best,
    time: R.time,
    surface: p.surface,
    standings: order.map((c) => ({ name: c.name, color: c.color, you: c.you, finished: c.finished, s: c.s })),
  }
}

/** Puts your car back in the middle of the track, pointing the right way, stopped. */
export function resetPlayer(R) {
  const p = R.player
  const P = T.sample(p.i, 0, {})
  p.x = P.x
  p.z = P.z
  p.a = Math.atan2(P.tz, P.tx)
  p.v = 0
  p.steer = 0
  where(p)
}
