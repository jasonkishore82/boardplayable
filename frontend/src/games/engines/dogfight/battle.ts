import * as THREE from 'three'
import {
  createEnemyDrone,
  createEnemyFighter,
  ENEMY_TRACER,
  type Enemy,
} from '../../../features/assets/models/enemyModels'
import { createExplosionSystem } from '../../../features/assets/models/explosionModel'
import { createMissileSystem, createTracerSystem } from '../../../features/assets/models/projectiles'
import type { Island, Rock } from '../../../features/assets/models/SeaScene'
import { createStrikeJet } from '../../../features/assets/models/strikeJetModel'

// The dogfight: flight, enemies, weapons, waves and score. It owns the models (add `battle.root` to a scene) but no
// React, canvas or input, so it can also be run headless in tests. Call update(dt, controls) once a frame.
//
// Headings: yaw 0 looks along -Z and grows to the left; pitch grows upward. Units are roughly metres.

export type Phase = 'menu' | 'flying' | 'over'
export type EnemyKind = 'drone' | 'fighter'
export type BattleEvent = 'gun' | 'missile' | 'empty' | 'boom' | 'hit' | 'hurt' | 'lock' | 'wave' | 'clear' | 'over'

export type Controls = {
  /** Steering, each -1..1: x right, y climb. */
  x: number
  y: number
  fire: boolean
  boost: boolean
  /** Launch a missile this frame. */
  missile: boolean
}

export type Hud = {
  phase: Phase
  hp: number
  missiles: number
  score: number
  kills: number
  wave: number
  /** Enemies still flying in this wave. */
  left: number
  boosting: boolean
  /** Too far from the islands; the jet is being turned back. */
  strayed: boolean
  locked: boolean
}

export type Foe = {
  kind: EnemyKind
  craft: Enemy
  pos: THREE.Vector3
  vel: THREE.Vector3
  yaw: number
  pitch: number
  bank: number
  hp: number
  mode: 'attack' | 'break'
  /** When the current breakaway ends. */
  until: number
  /** Where a breakaway heads. */
  away: THREE.Vector3
  nextBurst: number
  roundsLeft: number
  nextRound: number
  gun: number
  /** Its own number in 0..1, so no two weave alike. */
  own: number
}

export const MAX_HP = 100
export const MAX_MISSILES = 6
export const LOCK_TIME = 0.6

/** Far enough out that the fight stays among the islands. */
const ARENA = 520
const FLOOR = 7
const CEILING = 90
const CRUISE = 46
const BOOST = 78
const TURN = 1.15
const CLIMB = 0.95
const MAX_PITCH = 1.05

const GUN_GAP = 0.085
const GUN_DAMAGE = 10
const GUN_SPEED = 170
/** Rounds bend onto a target this close to the nose (radians), so a near miss on screen is a hit. */
const AIM_ASSIST = 0.085
const LOCK_CONE = 0.38
const LOCK_RANGE = 280
const MISSILE_DAMAGE = 100
/** Seconds to make one more missile when the rack isn't full. */
const RESTOCK = 10
/** Slow enough to see coming and turn away from. */
const ENEMY_ROUND_SPEED = 75

const KINDS = {
  drone: { hp: 20, speed: 42, turn: 0.85, size: 2.6, burst: 3, pause: 2.1, damage: 5, score: 100, blast: 1 },
  fighter: { hp: 70, speed: 50, turn: 0.8, size: 4.4, burst: 5, pause: 2, damage: 6, score: 250, blast: 1.8 },
} as const
/** At most this many enemies shoot at the same moment. */
const MAX_SHOOTERS = 3

export const ISLANDS: Island[] = [
  { seed: 3, x: -70, z: -150, radius: 30, height: 20, palms: 7 },
  { seed: 11, x: 110, z: -90, radius: 20, height: 12, palms: 5 },
  { seed: 19, x: 20, z: -260, radius: 18, height: 46, palms: 2, spire: true },
  { seed: 23, x: -190, z: 10, radius: 24, height: 15, palms: 6 },
  { seed: 31, x: 200, z: 70, radius: 34, height: 24, palms: 8 },
  { seed: 43, x: -90, z: 170, radius: 16, height: 38, palms: 2, spire: true },
  { seed: 47, x: 70, z: 200, radius: 22, height: 13, palms: 6 },
]
export const ROCKS: Rock[] = [
  [30, -60, 5],
  [42, -70, 3],
  [-130, -70, 6],
  [150, -170, 5],
  [-30, 90, 4],
  [130, 130, 6],
  [-210, -120, 5],
]

/** Lowest safe height over a spot: the sea, or clear of an island's hill. */
export function floorAt(x: number, z: number): number {
  let floor = FLOOR
  for (const i of ISLANDS) {
    const d = Math.hypot(x - i.x, z - i.z) / (i.radius * 1.3)
    if (d < 1) floor = Math.max(floor, FLOOR + i.height * 1.15 * Math.min(1, (1 - d) * 1.7))
  }
  return floor
}

export function waveSize(wave: number): Record<EnemyKind, number> {
  return { drone: Math.min(7, 2 + Math.ceil(wave / 1.5)), fighter: Math.min(5, Math.floor(wave / 2)) }
}

const FORWARD = new THREE.Vector3(0, 0, -1)
const clamp = THREE.MathUtils.clamp
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function heading(yaw: number, pitch: number, out: THREE.Vector3) {
  const c = Math.cos(pitch)
  return out.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c)
}

/** Distance from a point to the segment a-b, squared. */
function segmentDistanceSq(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const abz = b.z - a.z
  const len = abx * abx + aby * aby + abz * abz
  const k = len ? clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len, 0, 1) : 0
  return (a.x + abx * k - p.x) ** 2 + (a.y + aby * k - p.y) ** 2 + (a.z + abz * k - p.z) ** 2
}

export class Battle {
  readonly root = new THREE.Group()
  readonly jet = createStrikeJet({ reload: 0.9 })
  readonly pos = new THREE.Vector3(0, 40, 120)
  readonly vel = new THREE.Vector3()
  readonly forward = new THREE.Vector3(0, 0, -1)
  readonly foes: Foe[] = []
  yaw = 0
  pitch = 0
  bank = 0
  speed = CRUISE
  time = 0
  phase: Phase = 'menu'
  hp = MAX_HP
  missiles = MAX_MISSILES
  score = 0
  kills = 0
  wave = 0
  /** The enemy the lock is on (or building on), and how long it has been held. */
  target: Foe | null = null
  lockHeld = 0
  /** When the player was last hit, and last landed a hit; the screen shows both. */
  hurtAt = -1e9
  hitAt = -1e9
  boosting = false
  strayed = false
  /** Set once the player's jet is gone. */
  downAt = 0

  private steer = { x: 0, y: 0 }
  private nextGun = 0
  private restockAt = 0
  private nextWave = 0
  private spare: Record<EnemyKind, Enemy[]> = { drone: [], fighter: [] }
  private explosions = createExplosionSystem(this.root)
  private rounds = createTracerSystem(this.root, {
    speed: GUN_SPEED,
    life: 1.1,
    length: 2.6,
    scale: 1.6,
    hitTest: (a, b) => this.strikeFoe(a, b, 0.6, GUN_DAMAGE),
  })
  /** One pool per kind of enemy, so each round knows how hard it hits. */
  private enemyRounds = { drone: this.enemyGun('drone'), fighter: this.enemyGun('fighter') }
  private salvo = createMissileSystem(this.root, {
    speed: 25,
    accel: 55,
    life: 3.5,
    turnRate: 7,
    scale: 1.3,
    hitTest: (a, b) => this.strikeFoe(a, b, 4, MISSILE_DAMAGE),
  })
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()
  private d = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private e = new THREE.Euler()

  constructor(
    private onEvent: (e: BattleEvent) => void = () => {},
    private random: () => number = Math.random,
  ) {
    this.root.add(this.jet.group)
    // Run every effect once, far under the sea, so the first real shot doesn't stall while the GPU prepares it.
    this.a.set(0, -400, 0)
    this.explosions.explode(0, this.a)
    this.salvo.launch(0, this.a, this.q)
    this.place()
  }

  get locked() {
    return !!this.target && this.lockHeld >= LOCK_TIME
  }

  hud(): Hud {
    return {
      phase: this.phase,
      hp: Math.max(0, Math.ceil(this.hp)),
      missiles: this.missiles,
      score: this.score,
      kills: this.kills,
      wave: this.wave,
      left: this.foes.length,
      boosting: this.boosting,
      strayed: this.strayed,
      locked: this.locked,
    }
  }

  start() {
    this.clearFoes()
    this.pos.set(0, 45, 120)
    this.yaw = this.pitch = this.bank = 0
    this.steer.x = this.steer.y = 0
    this.speed = CRUISE
    this.hp = MAX_HP
    this.missiles = MAX_MISSILES
    this.score = this.kills = this.wave = 0
    this.hurtAt = this.hitAt = -1e9
    this.strayed = false
    this.jet.group.visible = true
    this.phase = 'flying'
    this.nextWave = this.time + 1.5
  }

  toMenu() {
    this.clearFoes()
    this.jet.group.visible = true
    this.pos.set(0, 40, 120)
    this.phase = 'menu'
  }

  update(dt: number, c: Controls) {
    this.time += dt
    if (this.phase === 'menu') this.cruise(dt)
    else if (this.phase === 'flying') {
      this.fly(dt, c)
      this.aim(dt)
      this.shoot(c)
      this.runWaves()
    }
    for (const f of [...this.foes]) this.flyFoe(f, dt)
    this.rounds.update(this.time, dt)
    this.enemyRounds.drone.update(this.time, dt)
    this.enemyRounds.fighter.update(this.time, dt)
    this.salvo.update(this.time, dt)
    this.explosions.update(this.time)
    this.jet.update(this.time, this.boosting ? 2 : 1)
    this.place()
  }

  dispose() {
    this.clearFoes()
    for (const kind of ['drone', 'fighter'] as const) this.spare[kind].forEach((e) => e.dispose())
    this.rounds.dispose()
    this.enemyRounds.drone.dispose()
    this.enemyRounds.fighter.dispose()
    this.salvo.dispose()
    this.explosions.dispose()
    this.jet.dispose()
  }

  // ---- the player ----

  /** Behind the menu: a slow circle round the islands. */
  private cruise(dt: number) {
    this.boosting = false
    this.yaw = wrap(this.yaw + 0.16 * dt)
    this.pitch = Math.sin(this.time * 0.5) * 0.06
    this.bank = 0.3
    this.speed = 34
    this.advance(dt)
  }

  private fly(dt: number, c: Controls) {
    // The stick takes a moment to follow the hand, which keeps the keyboard from feeling like a switch.
    const follow = 1 - Math.exp(-9 * dt)
    let x = clamp(c.x, -1, 1)
    const y = clamp(c.y, -1, 1)

    // Past the edge of the arena the jet turns itself back toward the middle, harder the further out it is.
    const out = Math.hypot(this.pos.x, this.pos.z)
    this.strayed = out > ARENA
    if (this.strayed) {
      const home = wrap(Math.atan2(this.pos.x, this.pos.z) - this.yaw)
      x = THREE.MathUtils.lerp(x, clamp(-home * 2, -1, 1), clamp((out - ARENA) / 50, 0, 1))
    }

    this.steer.x += (x - this.steer.x) * follow
    this.steer.y += (y - this.steer.y) * follow
    this.yaw = wrap(this.yaw - this.steer.x * TURN * dt)
    this.pitch += this.steer.y * CLIMB * dt
    // Hands off, the nose drifts back to level.
    if (Math.abs(y) < 0.05) this.pitch *= Math.exp(-0.9 * dt)
    this.pitch = clamp(this.pitch, -MAX_PITCH, MAX_PITCH)
    this.bank += (-this.steer.x * 1.05 - this.bank) * (1 - Math.exp(-7 * dt))

    this.boosting = c.boost
    this.speed += ((c.boost ? BOOST : CRUISE) - this.speed) * (1 - Math.exp(-2.2 * dt))
    this.advance(dt)
    if (this.hp < MAX_HP && this.time - this.hurtAt > 8) this.hp = Math.min(MAX_HP, this.hp + 2 * dt)
  }

  private advance(dt: number) {
    heading(this.yaw, this.pitch, this.forward)
    this.vel.copy(this.forward).multiplyScalar(this.speed)
    this.pos.addScaledVector(this.vel, dt)
    // The sea and the hills can't be hit: the jet skims over them and levels out.
    const floor = floorAt(this.pos.x, this.pos.z)
    if (this.pos.y < floor) {
      this.pos.y += (floor - this.pos.y) * (1 - Math.exp(-8 * dt))
      this.pos.y = Math.max(this.pos.y, FLOOR - 2)
      this.pitch += (Math.max(this.pitch, 0.08) - this.pitch) * (1 - Math.exp(-6 * dt))
    }
    if (this.pos.y > CEILING) {
      this.pos.y = CEILING
      this.pitch = Math.min(this.pitch, 0)
    }
  }

  private place() {
    this.jet.group.position.copy(this.pos)
    this.jet.group.quaternion.setFromEuler(this.e.set(this.pitch, this.yaw, this.bank, 'YXZ'))
  }

  /** Where to shoot so a round and `f` meet, from the player's nose. */
  private lead(f: Foe, out: THREE.Vector3) {
    const t = this.pos.distanceTo(f.pos) / GUN_SPEED
    return out.copy(f.pos).addScaledVector(f.vel, t).addScaledVector(this.vel, -t).sub(this.pos).normalize()
  }

  /** Keep the lock on the enemy nearest the nose, and hold on to it while it stays in front. */
  private aim(dt: number) {
    const off = (f: Foe) => {
      this.a.subVectors(f.pos, this.pos)
      return this.a.length() > LOCK_RANGE ? Infinity : this.a.angleTo(this.forward)
    }
    const was = this.target
    if (!this.target || !this.foes.includes(this.target) || off(this.target) > LOCK_CONE * 1.2) {
      let best = LOCK_CONE
      this.target = null
      for (const f of this.foes) {
        const angle = off(f)
        if (angle < best) {
          best = angle
          this.target = f
        }
      }
    }
    const before = this.locked && was === this.target
    this.lockHeld = this.target && this.target === was ? this.lockHeld + dt : 0
    if (this.locked && !before) this.onEvent('lock')
  }

  private shoot(c: Controls) {
    this.place()
    if (c.fire && this.time >= this.nextGun) {
      this.nextGun = this.time + GUN_GAP
      this.d.copy(this.forward)
      let best = AIM_ASSIST
      for (const f of this.foes) {
        if (this.pos.distanceTo(f.pos) > 220) continue
        const angle = this.lead(f, this.a).angleTo(this.forward)
        if (angle < best) {
          best = angle
          this.d.copy(this.a)
        }
      }
      this.q.setFromUnitVectors(FORWARD, this.d)
      this.rounds.fire(this.time, this.jet.gun.getWorldPosition(this.a), this.q, this.vel)
      this.onEvent('gun')
    }
    if (this.missiles < MAX_MISSILES && this.time >= this.restockAt) {
      this.missiles++
      this.restockAt = this.time + RESTOCK
    }
    if (c.missile) {
      if (this.missiles > 0 && this.jet.fire(this.time)) {
        if (this.missiles === MAX_MISSILES) this.restockAt = this.time + RESTOCK
        this.missiles--
        const foe = this.locked ? this.target : null
        const seek = foe ? () => (this.foes.includes(foe) ? foe.pos : null) : undefined
        this.q.setFromUnitVectors(FORWARD, this.forward)
        this.salvo.launch(this.time, this.jet.muzzle.getWorldPosition(this.a), this.q, this.vel, seek)
        this.onEvent('missile')
      } else if (this.missiles === 0) this.onEvent('empty')
    }
  }

  private strikeFoe(from: THREE.Vector3, to: THREE.Vector3, reach: number, damage: number): boolean {
    for (const f of this.foes) {
      if (segmentDistanceSq(f.pos, from, to) > (KINDS[f.kind].size + reach) ** 2) continue
      this.hitAt = this.time
      f.hp -= damage
      if (f.hp <= 0) this.down(f)
      else {
        f.craft.hit(this.time)
        this.onEvent('hit')
      }
      return true
    }
    return false
  }

  private enemyGun(kind: EnemyKind) {
    return createTracerSystem(this.root, {
      color: ENEMY_TRACER,
      speed: ENEMY_ROUND_SPEED,
      life: 1.9,
      length: 2.2,
      scale: kind === 'drone' ? 1.6 : 2.2,
      hitTest: (from, to) => {
        if (this.phase !== 'flying' || segmentDistanceSq(this.pos, from, to) > 3.2 ** 2) return false
        this.hurt(KINDS[kind].damage)
        return true
      },
    })
  }

  private hurt(damage: number) {
    this.hp -= damage
    this.hurtAt = this.time
    if (this.hp > 0) {
      this.onEvent('hurt')
      return
    }
    this.hp = 0
    this.phase = 'over'
    this.downAt = this.time
    this.boosting = false
    this.target = null
    this.lockHeld = 0
    this.jet.group.visible = false
    this.explosions.explode(this.time, this.pos, 2.4)
    this.onEvent('over')
  }

  // ---- the enemies ----

  private runWaves() {
    if (this.foes.length) return
    if (!this.nextWave) {
      // The last one just fell: a breather, some repairs and fresh missiles.
      this.score += 200 * this.wave
      this.hp = Math.min(MAX_HP, this.hp + 30)
      this.missiles = Math.min(MAX_MISSILES, this.missiles + 3)
      this.nextWave = this.time + 3
      this.onEvent('clear')
    } else if (this.time >= this.nextWave) {
      this.nextWave = 0
      this.wave++
      const size = waveSize(this.wave)
      const total = size.drone + size.fighter
      for (let i = 0; i < total; i++) this.spawn(i < size.fighter ? 'fighter' : 'drone', i, total)
      this.onEvent('wave')
    }
  }

  /** Bring an enemy in out of the haze, in a fan ahead of the player (or toward the middle, near the edge). */
  private spawn(kind: EnemyKind, i: number, total: number) {
    const craft = this.spare[kind].pop() ?? (kind === 'drone' ? createEnemyDrone() : createEnemyFighter())
    const inward = Math.hypot(this.pos.x, this.pos.z) > ARENA * 0.5
    const base = inward ? Math.atan2(this.pos.x, this.pos.z) : this.yaw
    const yaw = base + ((i + 0.5) / total - 0.5) * 1.9
    const far = 320 + this.random() * 60
    const pos = heading(yaw, 0, new THREE.Vector3()).multiplyScalar(far).add(this.pos)
    pos.y = clamp(this.pos.y + (this.random() - 0.4) * 50, 30, CEILING - 20)
    const f: Foe = {
      kind,
      craft,
      pos,
      vel: new THREE.Vector3(),
      yaw: wrap(yaw + Math.PI),
      pitch: 0,
      bank: 0,
      hp: KINDS[kind].hp,
      mode: 'attack',
      until: 0,
      away: new THREE.Vector3(),
      nextBurst: this.time + 2 + this.random() * 2.5,
      roundsLeft: 0,
      nextRound: 0,
      gun: 0,
      own: this.random(),
    }
    this.foes.push(f)
    this.root.add(craft.group)
  }

  private flyFoe(f: Foe, dt: number) {
    const k = KINDS[f.kind]
    const toPlayer = this.a.subVectors(this.pos, f.pos)
    const dist = toPlayer.length()
    toPlayer.divideScalar(dist || 1)

    if (f.mode === 'attack' && (dist < 42 || this.phase === 'over')) this.breakAway(f, 1.8 + this.random() * 1.6)
    else if (f.mode === 'break' && this.time > f.until && this.phase === 'flying') f.mode = 'attack'

    const want = this.d.copy(f.mode === 'attack' ? toPlayer : f.away)
    // A fighter with the player's nose on it weaves.
    if (f.kind === 'fighter' && dist < 150 && this.forward.dot(toPlayer) < -0.985) {
      const weave = Math.sin(this.time * 1.7 + f.own * 9)
      want.x += Math.cos(f.yaw) * weave * 0.9
      want.z -= Math.sin(f.yaw) * weave * 0.9
      want.y += Math.cos(this.time * 1.3 + f.own * 5) * 0.4
    }
    for (const o of this.foes) {
      if (o === f) continue
      const gap = f.pos.distanceTo(o.pos)
      if (gap < 16) want.addScaledVector(this.b.subVectors(f.pos, o.pos).divideScalar(gap || 1), 1 - gap / 16)
    }
    const floor = floorAt(f.pos.x, f.pos.z) + 6
    if (f.pos.y < floor + 12) want.y = Math.max(want.y, (floor + 12 - f.pos.y) / 24)
    if (f.pos.y > CEILING) want.y = Math.min(want.y, -0.2)
    want.normalize()

    const turn = k.turn * dt
    const dy = wrap(Math.atan2(-want.x, -want.z) - f.yaw)
    f.yaw = wrap(f.yaw + clamp(dy, -turn, turn))
    f.pitch = clamp(f.pitch + clamp(Math.asin(clamp(want.y, -1, 1)) - f.pitch, -turn * 0.8, turn * 0.8), -0.9, 0.9)
    f.bank += (clamp(dy * 1.8, -1.1, 1.1) - f.bank) * (1 - Math.exp(-4 * dt))

    const nose = heading(f.yaw, f.pitch, this.b)
    // One left far behind hurries to catch up.
    const speed = k.speed * (dist > 130 ? 1.6 : 1)
    f.vel.copy(nose).multiplyScalar(speed)
    f.pos.addScaledVector(f.vel, dt)
    f.pos.y = Math.max(f.pos.y, floorAt(f.pos.x, f.pos.z))
    f.craft.group.position.copy(f.pos)
    f.craft.group.quaternion.setFromEuler(this.e.set(f.pitch, f.yaw, f.bank, 'YXZ'))
    f.craft.update(this.time, speed > k.speed ? 2 : 1)

    if (this.phase !== 'flying') return
    this.foeGuns(f, nose, dist)

    // Flying into one wrecks it, and hurts.
    if (dist < k.size + 2.4) {
      this.down(f)
      this.hurt(15)
    }
  }

  private breakAway(f: Foe, seconds: number) {
    f.mode = 'break'
    f.until = this.time + seconds
    const turn = (this.random() < 0.5 ? -1 : 1) * (0.5 + this.random() * 0.7)
    heading(f.yaw + turn, 0.1 + this.random() * 0.4, f.away)
  }

  private foeGuns(f: Foe, nose: THREE.Vector3, dist: number) {
    const k = KINDS[f.kind]
    // `a` still points from the enemy to the player.
    const onTarget = dist < 150 && nose.dot(this.a) > 0.965
    if (!f.roundsLeft) {
      if (f.mode !== 'attack' || !onTarget || this.time < f.nextBurst) return
      if (this.foes.filter((o) => o.roundsLeft).length >= MAX_SHOOTERS) return
      f.roundsLeft = k.burst
    }
    if (this.time < f.nextRound) return
    f.nextRound = this.time + 0.13
    if (--f.roundsLeft === 0) f.nextBurst = this.time + k.pause * (0.8 + this.random() * 0.5)

    // Aim ahead of the player, but never perfectly, and never far off the nose.
    const t = dist / (ENEMY_ROUND_SPEED + k.speed)
    const shot = this.d.copy(this.pos).addScaledVector(this.vel, t * 0.85).sub(f.pos).normalize()
    if (shot.dot(nose) < 0.94) shot.copy(nose)
    const miss = 0.025
    shot.x += (this.random() - 0.5) * miss * 2
    shot.y += (this.random() - 0.5) * miss * 2
    shot.z += (this.random() - 0.5) * miss * 2
    this.q.setFromUnitVectors(FORWARD, shot.normalize())
    const gun = f.craft.guns[f.gun++ % f.craft.guns.length]
    this.enemyRounds[f.kind].fire(this.time, gun.getWorldPosition(new THREE.Vector3()), this.q, f.vel)
  }

  private down(f: Foe) {
    this.explosions.explode(this.time, f.pos, KINDS[f.kind].blast)
    this.score += KINDS[f.kind].score
    this.kills++
    this.remove(f)
    this.onEvent('boom')
  }

  private remove(f: Foe) {
    this.foes.splice(this.foes.indexOf(f), 1)
    this.root.remove(f.craft.group)
    this.spare[f.kind].push(f.craft)
    if (this.target === f) this.target = null
  }

  private clearFoes() {
    for (const f of [...this.foes]) this.remove(f)
    this.target = null
    this.lockHeld = 0
    this.nextWave = 0
  }
}
