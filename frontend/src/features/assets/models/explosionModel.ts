import * as THREE from 'three'
import { rand } from './geometry'

// A low-poly explosion in plain three.js: a white flash, a faceted fireball, sparks, a shock ring, tumbling debris and
// smoke that lingers. Everything is a function of its age, so it can be slowed down or paused.
//
//   const explosions = createExplosionSystem(scene)
//   explosions.explode(t, enemy.group.position, 1.4)   // size 1 = a fireball about 4 units across
//   // each frame:  explosions.update(t)               // finished explosions are kept and reused
//
// Or drive one yourself: const e = createExplosion(); scene.add(e.group); e.update(secondsSinceItStarted).

export type ExplosionOptions = {
  fire?: THREE.ColorRepresentation
  smoke?: THREE.ColorRepresentation
  /** Colour of the wreckage; match it to whatever blew up. */
  debris?: THREE.ColorRepresentation
  /** The flat shock ring. Default true. */
  ring?: boolean
  /** Changes the random layout. */
  seed?: number
}

export type Explosion = {
  group: THREE.Group
  /** Show the explosion as it looks `age` seconds after it started. Hidden before 0 and after EXPLOSION_TIME. */
  update: (age: number) => void
  dispose: () => void
}

/** Seconds from the flash until the last smoke is gone. */
export const EXPLOSION_TIME = 2.2

const FIRE = 18
const SMOKE = 16
const DEBRIS = 16
const SPARKS = 18
const FIRE_LIFE = 0.8
const SPARK_LIFE = 0.5
const RING_LIFE = 0.45
const FLASH_LIFE = 0.13

const easeOut = (k: number) => 1 - (1 - k) ** 3

export function createExplosion(options: ExplosionOptions = {}): Explosion {
  const { fire = '#ff7a1a', smoke = '#9599a3', debris = '#757c91', ring = true, seed = 1 } = options
  const r = rand(seed * 7919)
  const bits = (n: number) =>
    Array.from({ length: n }, () => {
      const y = r() * 2 - 1
      const a = r() * Math.PI * 2
      const f = Math.sqrt(1 - y * y)
      return { dir: new THREE.Vector3(Math.cos(a) * f, y, Math.sin(a) * f), a: r(), b: r(), spin: r() * Math.PI * 2 }
    })
  const fireBits = bits(FIRE)
  const smokeBits = bits(SMOKE)
  const debrisBits = bits(DEBRIS)
  const sparkBits = bits(SPARKS)

  const puffGeo = new THREE.IcosahedronGeometry(1, 0)
  // The fire is unlit, so its facets get their own light and dark tones.
  const fireGeo = puffGeo.clone()
  const tones = new Float32Array(fireGeo.attributes.position.count * 3)
  for (let f = 0; f < tones.length; f += 9) tones.fill(0.6 + r() * 0.4, f, f + 9)
  fireGeo.setAttribute('color', new THREE.BufferAttribute(tones, 3))
  const chunkGeo = new THREE.TetrahedronGeometry(1, 0)
  const sparkGeo = new THREE.OctahedronGeometry(1, 0)
  const ringGeo = new THREE.RingGeometry(0.82, 1, 14)
  ringGeo.rotateX(-Math.PI / 2)

  const fireMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const smokeMat = new THREE.MeshStandardMaterial({
    color: smoke,
    flatShading: true,
    roughness: 1,
    transparent: true,
    opacity: 0.85,
  })
  const debrisMat = new THREE.MeshStandardMaterial({ color: debris, flatShading: true, roughness: 0.7 })
  const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffe08a', toneMapped: false })
  const flashMat = new THREE.MeshBasicMaterial({ color: '#fffbe6', transparent: true, toneMapped: false, depthWrite: false })
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#fff0cf',
    transparent: true,
    toneMapped: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

  const fires = new THREE.InstancedMesh(fireGeo, fireMat, FIRE)
  const smokes = new THREE.InstancedMesh(puffGeo, smokeMat, SMOKE)
  const chunks = new THREE.InstancedMesh(chunkGeo, debrisMat, DEBRIS)
  const sparks = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARKS)
  const swarms = [fires, smokes, chunks, sparks]
  const flash = new THREE.Mesh(puffGeo, flashMat)
  const shock = new THREE.Mesh(ringGeo, ringMat)
  const group = new THREE.Group()
  group.add(...swarms, flash, shock)
  // The pieces fly well outside their geometry's own bounds.
  for (const m of swarms) m.frustumCulled = false

  // Each lump of fire cools from white-hot through yellow and the fire colour to a dark ember.
  const white = new THREE.Color('#fff3c0')
  const hot = new THREE.Color(fire)
  const yellow = new THREE.Color(fire).lerp(new THREE.Color('#ffe14d'), 0.65)
  const ember = new THREE.Color(fire).multiplyScalar(0.3)
  const colour = new THREE.Color()
  const m4 = new THREE.Matrix4()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const forward = new THREE.Vector3(0, 0, 1)

  function update(age: number) {
    group.visible = age >= 0 && age < EXPLOSION_TIME
    if (!group.visible) return

    const flashK = age / FLASH_LIFE
    flash.visible = flashK < 1
    flash.scale.setScalar(0.8 + flashK * 1.5)
    flashMat.opacity = Math.max(0, 1 - flashK * 0.6)

    const ringK = Math.min(1, age / RING_LIFE)
    shock.visible = ring && ringK < 1
    shock.scale.setScalar(0.6 + easeOut(ringK) * 4)
    ringMat.opacity = 0.8 * (1 - ringK)

    fireBits.forEach((b, i) => {
      const k = Math.min(1, age / (FIRE_LIFE * (0.65 + b.a * 0.35)))
      p.copy(b.dir).multiplyScalar(0.15 + easeOut(k) * (0.6 + b.b * 0.9))
      const size = (0.45 + b.a * 0.5) * Math.min(1, 0.35 + k * 5) * Math.sqrt(1 - k)
      q.setFromEuler(e.set(b.spin, b.spin * 1.7 + k, 0))
      fires.setMatrixAt(i, m4.compose(p, q, s.setScalar(size)))
      // Some lumps cool ahead of the others, so the ball is never one flat tone.
      const c = Math.min(1, k * 0.8 + b.b * 0.35)
      if (c < 0.25) colour.lerpColors(white, yellow, c / 0.25)
      else if (c < 0.55) colour.lerpColors(yellow, hot, (c - 0.25) / 0.3)
      else colour.lerpColors(hot, ember, (c - 0.55) / 0.45)
      fires.setColorAt(i, colour)
    })

    smokeBits.forEach((b, i) => {
      const start = 0.25 + b.a * 0.25
      const k = THREE.MathUtils.clamp((age - start) / (EXPLOSION_TIME - start), 0, 1)
      p.copy(b.dir).multiplyScalar(0.4 + easeOut(k) * (0.9 + b.b * 0.8))
      p.y += k * 1.5
      const size = (0.4 + b.b * 0.45) * Math.min(1, k * 5) * Math.pow(1 - k, 0.7)
      q.setFromEuler(e.set(b.spin + k, b.spin * 1.3, 0))
      smokes.setMatrixAt(i, m4.compose(p, q, s.setScalar(size)))
    })

    debrisBits.forEach((b, i) => {
      p.copy(b.dir).multiplyScalar((2.2 + b.a * 3) * age)
      p.y += 1.6 * age - 2.6 * age * age
      const size = (0.09 + b.b * 0.17) * Math.min(1, (1 - age / EXPLOSION_TIME) * 3)
      q.setFromEuler(e.set(b.spin + age * (4 + b.a * 8), b.spin + age * 5, 0))
      chunks.setMatrixAt(i, m4.compose(p, q, s.set(size, size * 0.5, size * 1.5)))
    })

    sparkBits.forEach((b, i) => {
      const k = Math.min(1, age / (SPARK_LIFE * (0.6 + b.a * 0.4)))
      p.copy(b.dir).multiplyScalar(0.5 + easeOut(k) * (2.2 + b.b * 2))
      q.setFromUnitVectors(forward, b.dir)
      const w = 0.045 * (1 - k)
      sparks.setMatrixAt(i, m4.compose(p, q, s.set(w, w, 0.5 * (1 - k))))
    })

    for (const m of swarms) m.instanceMatrix.needsUpdate = true
    fires.instanceColor!.needsUpdate = true
  }
  update(0)
  group.visible = false

  function dispose() {
    for (const m of swarms) m.dispose()
    for (const g of [puffGeo, fireGeo, chunkGeo, sparkGeo, ringGeo]) g.dispose()
    for (const m of [fireMat, smokeMat, debrisMat, sparkMat, flashMat, ringMat]) m.dispose()
  }

  return { group, update, dispose }
}

export type ExplosionSystem = {
  /** Set one off. The position is copied, in the parent's space. */
  explode: (t: number, position: THREE.Vector3, size?: number) => void
  update: (t: number) => void
  /** Explosions still playing. */
  readonly count: number
  dispose: () => void
}

export function createExplosionSystem(parent: THREE.Object3D, options: ExplosionOptions = {}): ExplosionSystem {
  const live: { e: Explosion; born: number }[] = []
  const spare: Explosion[] = []
  let made = 0
  return {
    explode(t, position, size = 1) {
      const e = spare.pop() ?? createExplosion({ ...options, seed: (options.seed ?? 1) + made++ })
      e.group.position.copy(position)
      e.group.scale.setScalar(size)
      e.group.rotation.y = made * 2.4 + t // a reused explosion still looks different
      parent.add(e.group)
      e.update(0)
      live.push({ e, born: t })
    },
    update(t) {
      for (let i = live.length - 1; i >= 0; i--) {
        const { e, born } = live[i]
        e.update(t - born)
        if (t - born >= EXPLOSION_TIME) {
          parent.remove(e.group)
          spare.push(e)
          live.splice(i, 1)
        }
      }
    },
    get count() {
      return live.length
    },
    dispose() {
      for (const { e } of live) {
        parent.remove(e.group)
        e.dispose()
      }
      spare.forEach((e) => e.dispose())
      live.length = 0
      spare.length = 0
    },
  }
}
