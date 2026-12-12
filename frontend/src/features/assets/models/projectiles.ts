import * as THREE from 'three'
import { at, fin, mat, merge, move, noseCone, tube } from './geometry'

// Projectiles for the flight combat game, in plain three.js: a missile with a rocket flame and a smoke trail, and a
// glowing tracer bullet. Both point their nose toward -Z, like the jets.
//
//   const missile = createMissile()
//   scene.add(missile.group, missile.trail)     // the trail lives in the same space as the missile, not inside it
//   // each frame:  missile.update(t, dt)        // move missile.group yourself; puffs are left behind in its wake
//   missile.stop()                              // on hit: the body vanishes, the smoke drifts off
//   if (missile.done) { scene.remove(...); missile.dispose() }
//
// Or let a system fly them for you: createMissileSystem(scene).launch(t, position, quaternion).

export type MissileOptions = {
  body?: THREE.ColorRepresentation
  nose?: THREE.ColorRepresentation
  fins?: THREE.ColorRepresentation
  flame?: THREE.ColorRepresentation
  smoke?: THREE.ColorRepresentation
  /** Uniform scale; 1 = about 1.7 units long. */
  scale?: number
  /** Leave a smoke trail. Default true. */
  trail?: boolean
  /** Seconds a smoke puff lives. */
  smokeLife?: number
}

export type Missile = {
  group: THREE.Group
  /** The smoke. Add it to the same parent as `group`. */
  trail: THREE.Object3D
  update: (t: number, dt: number) => void
  /** Hide the missile and stop the smoke; the puffs already out fade away. */
  stop: () => void
  /** Make a stopped missile ready to fly again, with no smoke behind it. */
  restart: () => void
  /** True once stopped and every puff has faded. */
  readonly done: boolean
  dispose: () => void
}

const SIDES = 8
const MAX_PUFFS = 140
const PUFF_SPACING = 0.45

export function createMissile(options: MissileOptions = {}): Missile {
  const {
    body = '#e9edf2',
    nose = '#e2483d',
    fins = '#2a3340',
    flame = '#ffb347',
    smoke = '#f1f3f6',
    scale = 1,
    trail: withTrail = true,
    smokeLife = 1.1,
  } = options

  const bodyParts = [tube(0.09, 0.09, 1.2, SIDES)]
  const noseParts = [at(noseCone(0.09, 0.42, SIDES), move(0, 0, -0.81)), at(tube(0.094, 0.094, 0.07, SIDES), move(0, 0, -0.42))]
  const finParts: THREE.BufferGeometry[] = []
  for (let k = 0; k < 4; k++) {
    const rot = mat().makeRotationZ((k * Math.PI) / 2 + Math.PI / 4)
    // Tail fins, swept back.
    finParts.push(at(fin([[0.25, 0.06], [0.6, 0.06], [0.62, 0.32], [0.48, 0.32]], 0.02), rot))
    // Small steering canards near the nose.
    finParts.push(at(fin([[-0.4, 0.06], [-0.22, 0.06], [-0.24, 0.16], [-0.32, 0.16]], 0.015), rot))
  }
  finParts.push(at(tube(0.07, 0.06, 0.12, SIDES, true), move(0, 0, 0.65))) // motor nozzle

  const bodyMat = new THREE.MeshStandardMaterial({ color: body, flatShading: true, roughness: 0.5, metalness: 0.2 })
  const noseMat = new THREE.MeshStandardMaterial({ color: nose, flatShading: true, roughness: 0.55 })
  const finMat = new THREE.MeshStandardMaterial({
    color: fins,
    flatShading: true,
    roughness: 0.45,
    metalness: 0.4,
    side: THREE.DoubleSide,
  })
  const flameMat = new THREE.MeshBasicMaterial({
    color: flame,
    transparent: true,
    opacity: 0.9,
    toneMapped: false,
    depthWrite: false,
  })
  const coreMat = new THREE.MeshBasicMaterial({ color: '#fff6d8', toneMapped: false })

  const model = new THREE.Group()
  model.scale.setScalar(scale)
  for (const [geo, m] of [
    [merge(bodyParts), bodyMat],
    [merge(noseParts), noseMat],
    [merge(finParts), finMat],
  ] as const) {
    const mesh = new THREE.Mesh(geo, m)
    mesh.castShadow = true
    model.add(mesh)
  }
  const flameGeo = new THREE.ConeGeometry(0.075, 1, SIDES, 1, true)
  flameGeo.rotateX(Math.PI / 2) // tip toward +Z
  flameGeo.translate(0, 0, 0.5)
  const flameMesh = new THREE.Mesh(flameGeo, flameMat)
  flameMesh.position.z = 0.7
  model.add(flameMesh)
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), coreMat)
  core.position.z = 0.72
  model.add(core)

  const group = new THREE.Group()
  group.add(model)

  // Smoke: one instanced mesh of faceted puffs, left behind in the parent's space.
  const puffGeo = new THREE.IcosahedronGeometry(1, 0)
  const puffMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    flatShading: true,
    roughness: 1,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  })
  const puffs = new THREE.InstancedMesh(puffGeo, puffMat, MAX_PUFFS)
  puffs.frustumCulled = false
  const born = new Float32Array(MAX_PUFFS).fill(-1e9)
  const where = new Float32Array(MAX_PUFFS * 3)
  const spin = new Float32Array(MAX_PUFFS).map(() => Math.random() * Math.PI * 2)
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < MAX_PUFFS; i++) puffs.setMatrixAt(i, zero)
  puffs.setColorAt(0, new THREE.Color(smoke))
  let head = 0
  const hot = new THREE.Color('#ffd08a')
  const cool = new THREE.Color(smoke)
  const grey = new THREE.Color(smoke).multiplyScalar(0.78)
  const tint = new THREE.Color()

  const nozzle = new THREE.Vector3()
  const last = new THREE.Vector3()
  let hasLast = false
  let flying = true
  let lastPuff = -1e9
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()

  function emit(from: THREE.Vector3, t: number) {
    born[head] = t
    where.set([from.x, from.y, from.z], head * 3)
    head = (head + 1) % MAX_PUFFS
    lastPuff = t
  }

  function update(t: number, dt: number) {
    const flicker = 1 + Math.sin(t * 53) * 0.12 + Math.sin(t * 21.7) * 0.08
    flameMesh.scale.set(flicker, flicker, (0.6 + Math.sin(t * 37) * 0.1) * flicker)

    if (withTrail) {
      if (flying) {
        group.updateMatrix()
        nozzle.set(0, 0, 0.75 * scale).applyMatrix4(group.matrix)
        if (!hasLast) {
          last.copy(nozzle)
          hasLast = true
          emit(nozzle, t)
        }
        // Fill the gap since last frame, so a fast missile still leaves an unbroken trail.
        const dist = last.distanceTo(nozzle)
        const n = Math.min(24, Math.floor(dist / (PUFF_SPACING * scale)))
        for (let i = 1; i <= n; i++) {
          p.lerpVectors(last, nozzle, i / n)
          emit(p, t - dt * (1 - i / n))
        }
        if (n > 0) last.copy(nozzle)
        else if (t - lastPuff > 0.06) emit(nozzle, t) // hovering: still smoke a little
      }
      for (let i = 0; i < MAX_PUFFS; i++) {
        const k = (t - born[i]) / smokeLife
        if (k < 0 || k >= 1) {
          puffs.setMatrixAt(i, zero)
          continue
        }
        const size = 0.13 * scale * (1 + k * 3.2) * Math.pow(1 - k, 0.5)
        p.set(where[i * 3], where[i * 3 + 1] + k * 0.4 * scale, where[i * 3 + 2])
        q.setFromEuler(e.set(spin[i], spin[i] * 1.7 + k, 0))
        puffs.setMatrixAt(i, m4.compose(p, q, s.setScalar(size)))
        if (k < 0.12) tint.copy(hot).lerp(cool, k / 0.12)
        else tint.copy(cool).lerp(grey, (k - 0.12) / 0.88)
        puffs.setColorAt(i, tint)
      }
      puffs.instanceMatrix.needsUpdate = true
      if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true
    }
  }

  function stop() {
    flying = false
    group.visible = false
  }

  function restart() {
    flying = true
    group.visible = true
    hasLast = false
    lastPuff = -1e9
    born.fill(-1e9)
  }

  function dispose() {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
    puffGeo.dispose()
    puffs.dispose()
    for (const m of [bodyMat, noseMat, finMat, flameMat, coreMat, puffMat]) m.dispose()
  }

  let latest = 0
  const wrappedUpdate = (t: number, dt: number) => {
    latest = t
    update(t, dt)
  }

  return {
    group,
    trail: puffs,
    update: wrappedUpdate,
    stop,
    restart,
    get done() {
      return !flying && latest - lastPuff > smokeLife
    },
    dispose,
  }
}

export type TracerOptions = {
  color?: THREE.ColorRepresentation
  /** Length of the streak in units. */
  length?: number
  scale?: number
}

export type Tracer = {
  group: THREE.Group
  update: (t: number) => void
  dispose: () => void
}

/** A gun round: a white-hot core inside a coloured, stretched glow. Nose toward -Z. */
export function createTracer(options: TracerOptions = {}): Tracer {
  const { color = '#ffd84a', length = 1.4, scale = 1 } = options
  const coreMat = new THREE.MeshBasicMaterial({ color: '#fffbe8', toneMapped: false })
  const glowMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.75,
    toneMapped: false,
    depthWrite: false,
  })
  const coreGeo = new THREE.OctahedronGeometry(1, 0)
  coreGeo.scale(0.035, 0.035, length * 0.32)
  coreGeo.translate(0, 0, length * 0.12)
  const glowGeo = new THREE.OctahedronGeometry(1, 0)
  glowGeo.scale(0.1, 0.1, length * 0.5)
  glowGeo.translate(0, 0, length * 0.15)
  const glow = new THREE.Mesh(glowGeo, glowMat)
  const group = new THREE.Group()
  group.scale.setScalar(scale)
  group.add(new THREE.Mesh(coreGeo, coreMat), glow)

  return {
    group,
    update(t) {
      const f = 1 + Math.sin(t * 61 + group.id) * 0.15
      glow.scale.set(f, f, 1)
    },
    dispose() {
      coreGeo.dispose()
      glowGeo.dispose()
      coreMat.dispose()
      glowMat.dispose()
    },
  }
}

// Systems: fire-and-forget pools that fly projectiles straight ahead (or after a target), report what they hit, and
// reuse the spent ones, so firing costs nothing once the pool is warm.

/** Called each frame with the stretch a projectile just covered. Return true when it hit something: it stops there. */
export type HitTest = (from: THREE.Vector3, to: THREE.Vector3) => boolean

export type MissileSystem = {
  /**
   * Launch from a position and orientation (nose -Z), optionally adding the launcher's velocity. With `target`, the
   * missile steers toward whatever it returns; null means the target is gone and it flies on straight.
   */
  launch: (
    t: number,
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    inherit?: THREE.Vector3,
    target?: () => THREE.Vector3 | null,
  ) => void
  update: (t: number, dt: number) => void
  readonly count: number
  dispose: () => void
}

const FORWARD = new THREE.Vector3(0, 0, -1)

export function createMissileSystem(
  parent: THREE.Object3D,
  options: MissileOptions & {
    speed?: number
    accel?: number
    life?: number
    /** How fast a homing missile turns, in radians per second. */
    turnRate?: number
    hitTest?: HitTest
  } = {},
): MissileSystem {
  const { speed = 18, accel = 60, life = 2.6, turnRate = 3.5, hitTest, ...look } = options
  type Live = { m: Missile; vel: THREE.Vector3; dir: THREE.Vector3; born: number; spent: boolean; target?: () => THREE.Vector3 | null }
  const live: Live[] = []
  const spare: Missile[] = []
  const from = new THREE.Vector3()
  const wanted = new THREE.Vector3()
  const axis = new THREE.Vector3()

  const home = (l: Live, dt: number) => {
    const at = l.target?.()
    if (!at) return
    const pace = l.vel.length()
    wanted.subVectors(at, l.m.group.position).normalize()
    const angle = l.dir.angleTo(wanted)
    if (angle > 1e-4) {
      axis.crossVectors(l.dir, wanted)
      if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0)
      l.dir.applyAxisAngle(axis.normalize(), Math.min(angle, turnRate * dt)).normalize()
      l.m.group.quaternion.setFromUnitVectors(FORWARD, l.dir)
    }
    l.vel.copy(l.dir).multiplyScalar(pace)
  }

  return {
    launch(t, position, quaternion, inherit, target) {
      const m = spare.pop() ?? createMissile(look)
      m.restart()
      m.group.position.copy(position)
      m.group.quaternion.copy(quaternion)
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion)
      const vel = dir.clone().multiplyScalar(speed)
      if (inherit) vel.add(inherit)
      parent.add(m.group, m.trail)
      m.update(t, 0) // start the smoke right at the launch point
      live.push({ m, vel, dir, born: t, spent: false, target })
    },
    update(t, dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const l = live[i]
        if (!l.spent && t - l.born < life) {
          home(l, dt)
          l.vel.addScaledVector(l.dir, accel * dt)
          from.copy(l.m.group.position)
          l.m.group.position.addScaledVector(l.vel, dt)
          if (hitTest?.(from, l.m.group.position)) l.spent = true
        } else l.spent = true
        if (l.spent) l.m.stop()
        l.m.update(t, dt)
        if (l.m.done) {
          parent.remove(l.m.group, l.m.trail)
          spare.push(l.m)
          live.splice(i, 1)
        }
      }
    },
    get count() {
      return live.length
    },
    dispose() {
      for (const l of live) parent.remove(l.m.group, l.m.trail)
      for (const m of [...live.map((l) => l.m), ...spare]) m.dispose()
      live.length = 0
      spare.length = 0
    },
  }
}

export type TracerSystem = {
  fire: (t: number, position: THREE.Vector3, quaternion: THREE.Quaternion, inherit?: THREE.Vector3) => void
  update: (t: number, dt: number) => void
  dispose: () => void
}

export function createTracerSystem(
  parent: THREE.Object3D,
  options: TracerOptions & { speed?: number; life?: number; hitTest?: HitTest } = {},
): TracerSystem {
  const { speed = 90, life = 0.9, hitTest, ...look } = options
  type Live = { b: Tracer; vel: THREE.Vector3; born: number }
  const live: Live[] = []
  const spare: Tracer[] = []
  const from = new THREE.Vector3()
  return {
    fire(t, position, quaternion, inherit) {
      const b = spare.pop() ?? createTracer(look)
      b.group.position.copy(position)
      b.group.quaternion.copy(quaternion)
      const vel = new THREE.Vector3(0, 0, -speed).applyQuaternion(quaternion)
      if (inherit) vel.add(inherit)
      parent.add(b.group)
      live.push({ b, vel, born: t })
    },
    update(t, dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const l = live[i]
        from.copy(l.b.group.position)
        l.b.group.position.addScaledVector(l.vel, dt)
        l.b.update(t)
        if (t - l.born > life || hitTest?.(from, l.b.group.position)) {
          parent.remove(l.b.group)
          spare.push(l.b)
          live.splice(i, 1)
        }
      }
    },
    dispose() {
      for (const l of live) parent.remove(l.b.group)
      for (const b of [...live.map((l) => l.b), ...spare]) b.dispose()
      live.length = 0
      spare.length = 0
    },
  }
}
