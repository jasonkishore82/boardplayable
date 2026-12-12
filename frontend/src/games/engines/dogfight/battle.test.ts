import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Battle, floorAt, ISLANDS, MAX_HP, MAX_MISSILES, waveSize, type BattleEvent, type Controls } from './battle'

const DT = 1 / 60
const IDLE: Controls = { x: 0, y: 0, fire: false, boost: false, missile: false }

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** A simple pilot: steer at the nearest enemy, shoot when it is ahead, and use missiles once locked. */
function pilot(b: Battle, skill = 1): Controls {
  const foe = [...b.foes].sort((p, q) => p.pos.distanceTo(b.pos) - q.pos.distanceTo(b.pos))[0]
  if (!foe) return IDLE
  const to = foe.pos.clone().sub(b.pos).normalize()
  const turn = Math.atan2(-to.x, -to.z) - b.yaw
  const dy = Math.atan2(Math.sin(turn), Math.cos(turn))
  const dp = Math.asin(to.y) - b.pitch
  const c = (v: number) => THREE.MathUtils.clamp(v, -skill, skill)
  return { x: c(-dy * 3), y: c(dp * 3), fire: to.angleTo(b.forward) < 0.15, boost: false, missile: b.locked && b.time % 2 < DT }
}

function fly(b: Battle, seconds: number, controls: (b: Battle) => Controls) {
  for (let t = 0; t < seconds && b.phase === 'flying'; t += DT) b.update(DT, controls(b))
}

describe('dogfight', () => {
  it('starts a fresh fight and brings in the first wave', () => {
    const events: BattleEvent[] = []
    const b = new Battle((e) => events.push(e), seeded(1))
    expect(b.hud().phase).toBe('menu')
    b.start()
    fly(b, 2, () => IDLE)
    const size = waveSize(1)
    expect(b.hud()).toMatchObject({ phase: 'flying', wave: 1, left: size.drone + size.fighter, hp: MAX_HP, missiles: MAX_MISSILES })
    expect(events).toContain('wave')
    b.dispose()
  })

  it('steers right and climbs the way the stick says', () => {
    const b = new Battle(undefined, seeded(1))
    b.start()
    fly(b, 1, () => ({ ...IDLE, x: 1, y: 1 }))
    expect(b.forward.x).toBeGreaterThan(0.5) // started facing -Z, so right is +X
    expect(b.forward.y).toBeGreaterThan(0.4)
    expect(b.bank).toBeLessThan(-0.5) // right wing down
    b.dispose()
  })

  it('sends a locked missile after its target even when it is off the nose', () => {
    const b = new Battle(undefined, seeded(4))
    b.start()
    fly(b, 1.6, () => IDLE)
    const foe = b.foes[0]
    for (const other of b.foes.slice(1)) other.pos.set(0, 60, -5000)
    b.yaw = b.pitch = 0
    foe.pos.copy(b.pos).add(new THREE.Vector3(30, 8, -110))
    foe.yaw = 0 // flying away
    for (let i = 0; i < 60 && !b.locked; i++) b.update(DT, IDLE)
    expect(b.locked).toBe(true)
    const left = b.missiles
    b.update(DT, { ...IDLE, missile: true })
    expect(b.missiles).toBe(left - 1)
    const before = b.kills
    for (let i = 0; i < 200 && b.kills === before; i++) b.update(DT, IDLE)
    expect(b.kills).toBe(before + 1)
    b.dispose()
  })

  it('never lets the jet into the sea or a hill', () => {
    const b = new Battle(undefined, seeded(2))
    b.start()
    b.pos.set(ISLANDS[0].x, 60, ISLANDS[0].z + 70)
    let lowest = Infinity
    for (let i = 0; i < 400; i++) {
      b.hp = MAX_HP
      b.update(DT, { ...IDLE, y: -1 })
      lowest = Math.min(lowest, b.pos.y - (floorAt(b.pos.x, b.pos.z) - 7))
    }
    expect(b.pos.y).toBeGreaterThan(2)
    expect(lowest).toBeGreaterThan(-8)
    b.dispose()
  })

  it('turns the jet back at the edge of the arena', () => {
    const b = new Battle(undefined, seeded(3))
    b.start()
    let far = 0
    for (let i = 0; i < 60 * 40; i++) {
      b.hp = MAX_HP
      b.update(DT, { ...IDLE, boost: true })
      far = Math.max(far, Math.hypot(b.pos.x, b.pos.z))
    }
    expect(far).toBeGreaterThan(520)
    expect(far).toBeLessThan(700)
    b.dispose()
  })

  it('can be won by flying well and lost by not flying at all', () => {
    const run = (seed: number, controls: (b: Battle) => Controls) => {
      const b = new Battle(undefined, seeded(seed))
      b.start()
      fly(b, 240, controls)
      const r = { ...b.hud(), seconds: Math.round(b.time) }
      b.dispose()
      return r
    }
    const good = [1, 2, 3, 4, 5, 6].map((s) => run(s, (b) => pilot(b)))
    const idle = [1, 2, 3, 4, 5, 6].map((s) => run(s, () => IDLE))
    const show = (r: typeof good) => r.map((h) => `w${h.wave} ${h.kills}k ${h.seconds}s`).join(' | ')
    console.log(`pilot: ${show(good)}\nidle:  ${show(idle)}`)
    for (const r of good) expect(r.wave).toBeGreaterThanOrEqual(3)
    for (const r of idle) expect(r.phase).toBe('over')
  }, 60000)

  it('starts again cleanly after a loss', () => {
    const b = new Battle(undefined, seeded(5))
    b.start()
    fly(b, 240, () => IDLE)
    expect(b.phase).toBe('over')
    for (let i = 0; i < 300; i++) b.update(DT, IDLE)
    b.start()
    expect(b.hud()).toMatchObject({ phase: 'flying', hp: MAX_HP, score: 0, kills: 0, wave: 0, left: 0 })
    expect(b.jet.group.visible).toBe(true)
    b.dispose()
  }, 60000)
})
