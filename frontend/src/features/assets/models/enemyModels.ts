import * as THREE from 'three'
import { at, fin, loft, mat, merge, move, noseCone, plate, tube } from './geometry'

// The enemy aircraft for the flight combat game, in plain three.js: a small ducted-fan drone that comes in swarms, and
// a charcoal fighter with forward-swept wings. Both glow orange, so they never read as the player's grey and red.
//
//   const enemy = createEnemyFighter()             // or createEnemyDrone()
//   scene.add(enemy.group)
//   // each frame:   enemy.update(t, boost)         // boost 0 = idle, 1 = cruise, 2 = full power
//   // to shoot:     fire tracers (createTracerSystem with color ENEMY_TRACER) from the world pose of enemy.guns
//   // when struck:  enemy.hit(t)                   // a short white flash
//   // when killed:  createExplosionSystem(scene).explode(...) in explosionModel.ts
//
// Nose toward -Z, up +Y, like the player's jets.

export const ENEMY_TRACER = '#ff4a1c'

export type EnemyOptions = {
  hull?: THREE.ColorRepresentation
  dark?: THREE.ColorRepresentation
  /** Every glowing part: eye or cockpit, edge lights and engines. */
  glow?: THREE.ColorRepresentation
  scale?: number
}

export type Enemy = {
  group: THREE.Group
  /** Gun muzzles, facing -Z. Spawn enemy tracers here. */
  guns: THREE.Object3D[]
  update: (t: number, boost?: number) => void
  /** Flash white for a moment, to show a hit landed. */
  hit: (t: number) => void
  dispose: () => void
}

const HIT_FLASH = 0.14

type Parts = { hull: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[]; glow: THREE.BufferGeometry[] }

/** Merges the parts into one mesh per material and adds what both enemies share: engine flames, guns, hit flash. */
function assemble(
  parts: Parts,
  { hull = '#757c91', dark = '#3f4454', glow = '#ff7a1a', scale = 1 }: EnemyOptions,
  engines: { at: [number, number, number]; radius: number; length: number }[],
  gunsAt: [number, number, number][],
  animate?: (t: number, boost: number) => void,
) {
  const hullMat = new THREE.MeshStandardMaterial({ color: hull, flatShading: true, roughness: 0.6, metalness: 0.15 })
  const darkMat = new THREE.MeshStandardMaterial({
    color: dark,
    flatShading: true,
    roughness: 0.5,
    metalness: 0.15,
    side: THREE.DoubleSide,
  })
  const glowMat = new THREE.MeshBasicMaterial({ color: glow, toneMapped: false })
  const flameMat = new THREE.MeshBasicMaterial({
    color: glow,
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
    depthWrite: false,
  })

  const model = new THREE.Group()
  model.scale.setScalar(scale)
  for (const [geos, m] of [
    [parts.hull, hullMat],
    [parts.dark, darkMat],
    [parts.glow, glowMat],
  ] as const) {
    const mesh = new THREE.Mesh(merge(geos), m)
    mesh.castShadow = m !== glowMat
    model.add(mesh)
  }

  const flames = engines.map((e) => {
    const g = new THREE.ConeGeometry(e.radius, e.length, 6, 1, true)
    g.rotateX(Math.PI / 2) // tip toward +Z
    g.translate(0, 0, e.length / 2)
    const f = new THREE.Mesh(g, flameMat)
    f.position.set(...e.at)
    model.add(f)
    return f
  })
  const guns = gunsAt.map((p) => {
    const gun = new THREE.Object3D()
    gun.position.set(...p)
    model.add(gun)
    return gun
  })

  const group = new THREE.Group()
  group.add(model)

  const glowColour = new THREE.Color(glow)
  let hitAt = -1e9

  const enemy: Enemy = {
    group,
    guns,
    update(t, boost = 1) {
      const b = Math.max(0, boost)
      const width = 0.8 + Math.min(b, 2) * 0.1
      flames.forEach((f, i) => {
        const flicker = 1 + Math.sin(t * 43 + i * 2.3) * 0.09 + Math.sin(t * 19.1 + i) * 0.06
        f.scale.set(width, width, (0.3 + b * 0.7) * flicker)
        f.visible = b > 0.02
      })
      glowMat.color.copy(glowColour).multiplyScalar(0.88 + Math.sin(t * 5) * 0.12)
      const k = (t - hitAt) / HIT_FLASH
      const flash = k >= 0 && k < 1 ? 1 - k : 0
      for (const m of [hullMat, darkMat]) m.emissive.setScalar(flash)
      animate?.(t, b)
    },
    hit(t) {
      hitAt = t
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      for (const m of [hullMat, darkMat, glowMat, flameMat]) m.dispose()
    },
  }
  return { model, darkMat, enemy }
}

/** A small, weak attack drone: a wedge body with one glowing eye, carried by two ducted fans. About 3 units wide. */
export function createEnemyDrone(options: EnemyOptions = {}): Enemy {
  const hull: THREE.BufferGeometry[] = [
    loft(
      [
        [-1.0, 0.16, 0.12, 0],
        [-0.6, 0.36, 0.26, 0.03],
        [0.2, 0.42, 0.3, 0.05],
        [0.85, 0.24, 0.18, 0.06],
      ],
      6,
    ),
  ]
  const dark: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []

  // The eye, in a dark socket.
  dark.push(at(tube(0.2, 0.24, 0.2, 6), move(0, 0, -1.02)))
  glow.push(at(new THREE.IcosahedronGeometry(0.15, 0), move(0, 0, -1.12)))
  // Armour plate over the back, with a light strip.
  dark.push(at(plate([[-0.22, -0.55], [0.22, -0.55], [0.3, 0.35], [0, 0.7], [-0.3, 0.35]], 0.06), move(0, 0.34, 0)))
  glow.push(at(new THREE.BoxGeometry(0.06, 0.03, 0.55), move(0, 0.385, -0.1)))
  // One tail fin, and a tail nozzle.
  hull.push(at(fin([[0.35, 0], [0.95, 0], [1.15, 0.55], [0.85, 0.55]], 0.06), move(0, 0.2, 0)))
  dark.push(at(tube(0.14, 0.17, 0.2, 6, true), move(0, 0.06, 0.93)))

  const FAN_X = 1.02
  for (const side of [-1, 1]) {
    // Arm out to the fan, the duct, and the strut that holds the hub.
    hull.push(at(plate([[side * 0.3, -0.35], [side * 0.66, -0.2], [side * 0.66, 0.2], [side * 0.3, 0.4]], 0.1), move(0, 0.04, 0)))
    dark.push(at(new THREE.CylinderGeometry(0.5, 0.46, 0.24, 8, 1, true), move(side * FAN_X, 0.04, 0)))
    const rim = new THREE.TorusGeometry(0.5, 0.05, 4, 8)
    rim.rotateX(Math.PI / 2)
    hull.push(at(rim, move(side * FAN_X, 0.15, 0)))
    dark.push(at(new THREE.BoxGeometry(0.94, 0.04, 0.07), move(side * FAN_X, -0.05, 0)))
    glow.push(at(new THREE.BoxGeometry(0.05, 0.08, 0.3), move(side * (FAN_X + 0.52), 0.04, 0)))
    // Landing skid.
    dark.push(at(fin([[-0.4, -0.2], [-0.3, -0.2], [-0.12, -0.44], [0.35, -0.44], [0.35, -0.5], [-0.15, -0.5]], 0.04), move(side * 0.26, 0, 0)))
  }
  // Chin gun.
  dark.push(at(new THREE.BoxGeometry(0.16, 0.14, 0.36), move(0, -0.28, -0.35)))
  dark.push(at(tube(0.035, 0.035, 0.6, 5), move(0, -0.3, -0.75)))

  const rotors: THREE.Mesh[] = []
  const { model, darkMat, enemy } = assemble(
    { hull, dark, glow },
    options,
    [{ at: [0, 0.06, 1.0], radius: 0.12, length: 0.7 }],
    [[0, -0.3, -1.1]],
    // Opposite spins. The speed is fixed: scaling t by boost would make the blades jump whenever boost changes.
    (t) => rotors.forEach((r, i) => (r.rotation.y = (i ? -1 : 1) * t * 24)),
  )
  for (const side of [-1, 1]) {
    const blades = [0, 1, 2].map((k) => {
      const b = new THREE.BoxGeometry(0.4, 0.02, 0.1)
      b.rotateX(0.35)
      b.translate(0.23, 0, 0)
      b.rotateY((k / 3) * Math.PI * 2)
      return b
    })
    const rotor = new THREE.Mesh(merge([...blades, new THREE.CylinderGeometry(0.07, 0.07, 0.12, 6)]), darkMat)
    rotor.position.set(side * FAN_X, 0.07, 0)
    rotors.push(rotor)
    model.add(rotor)
  }
  enemy.update(0, 1)
  return enemy
}

/** The enemy's dogfighter: an angular body, forward-swept wings, one tall fin and two engines. About 8 units long. */
export function createEnemyFighter(options: EnemyOptions = {}): Enemy {
  const hull: THREE.BufferGeometry[] = [
    loft(
      [
        [-4.0, 0, 0, -0.08],
        [-2.9, 0.26, 0.18, -0.04],
        [-1.7, 0.46, 0.34, 0.03],
        [-0.4, 0.62, 0.42, 0.05],
        [1.2, 0.72, 0.4, 0.04],
        [2.7, 0.6, 0.3, 0.04],
      ],
      6,
    ),
  ]
  const dark: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []

  // Dark spine running into one tall, swept fin with a glowing edge.
  dark.push(at(plate([[-0.14, -0.7], [0.14, -0.7], [0.24, 2.5], [-0.24, 2.5]], 0.1), move(0, 0.42, 0)))
  hull.push(at(fin([[0.9, 0], [2.8, 0], [3.5, 1.75], [2.75, 1.75]], 0.1), move(0, 0.4, 0)))
  dark.push(at(fin([[2.33, 1.35], [3.34, 1.35], [3.5, 1.77], [2.75, 1.77]], 0.13), move(0, 0.4, 0)))
  glow.push(at(fin([[2.84, 0.1], [2.92, 0.1], [3.4, 1.3], [3.32, 1.3]], 0.06), move(0, 0.4, 0)))

  // A glowing visor of a cockpit, with a dark frame and fairing behind it.
  const visor = new THREE.SphereGeometry(1, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2)
  visor.scale(0.24, 0.28, 0.8)
  glow.push(at(visor, move(0, 0.27, -1.65)))
  const frame = new THREE.TorusGeometry(1, 0.1, 3, 6, Math.PI)
  frame.scale(0.25, 0.29, 0.6)
  dark.push(at(frame, move(0, 0.27, -1.75)))
  dark.push(at(fin([[-1.5, 0], [-0.5, 0], [-0.5, 0.16], [-1.35, 0.2]], 0.4), move(0, 0.36, 0)))

  // Nose spike.
  dark.push(at(noseCone(0.13, 0.75, 6), move(0, -0.07, -3.85)))

  for (const side of [-1, 1]) {
    // Forward-swept wing: the tips sit ahead of the roots. A glowing line follows its trailing edge.
    hull.push(at(plate([[side * 0.45, 0.1], [side * 3.3, -1.55], [side * 3.3, -0.95], [side * 0.45, 2.1]], 0.1), move(0, 0, 0)))
    dark.push(plate([[side * 2.6, -1.16], [side * 3.34, -1.6], [side * 3.34, -0.93], [side * 2.6, -0.2]], 0.13))
    glow.push(plate([[side * 0.8, 1.74], [side * 2.55, -0.14], [side * 2.55, -0.04], [side * 0.8, 1.86]], 0.07))
    // Canards, also swept forward.
    dark.push(at(plate([[side * 0.3, -2.25], [side * 1.25, -2.85], [side * 1.25, -2.6], [side * 0.3, -1.7]], 0.06), move(0, 0.06, 0)))
    // Drooped tail blades.
    const droop = move(side * 0.55, 0, 0).multiply(mat().makeRotationZ(side * -0.45))
    hull.push(at(plate([[0, 1.7], [side * 1.3, 2.6], [side * 1.3, 3.05], [0, 2.75]], 0.07), droop))

    // Wedge intake with a dark mouth, flowing back into the engine.
    hull.push(at(fin([[-1.0, 0.22], [-0.65, -0.34], [2.6, -0.28], [2.6, 0.22]], 0.42), move(side * 0.72, -0.04, 0)))
    dark.push(at(fin([[-1.06, 0.18], [-0.72, -0.3], [-0.6, -0.3], [-0.9, 0.18]], 0.34), move(side * 0.72, -0.04, 0)))
    dark.push(at(tube(0.3, 0.26, 0.6, 6), move(side * 0.55, -0.02, 2.95)))

    // Wing-tip cannon.
    dark.push(at(tube(0.09, 0.11, 1.3, 6), move(side * 3.36, 0, -1.35)))
    dark.push(at(tube(0.045, 0.045, 0.6, 5), move(side * 3.36, 0, -2.2)))
    glow.push(at(tube(0.105, 0.105, 0.08, 6), move(side * 3.36, 0, -1.85)))
  }

  const { enemy } = assemble(
    { hull, dark, glow },
    options,
    [
      { at: [-0.55, 0.02, 3.2], radius: 0.23, length: 1.5 },
      { at: [0.55, 0.02, 3.2], radius: 0.23, length: 1.5 },
    ],
    [
      [-3.36, 0, -2.55],
      [3.36, 0, -2.55],
    ],
  )
  enemy.update(0, 1)
  return enemy
}
