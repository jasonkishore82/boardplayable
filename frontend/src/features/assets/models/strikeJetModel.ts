import * as THREE from 'three'
import { at, fin, loft, mat, merge, mergeColored, move, noseCone, plate, tube, type Section } from './geometry'

// A more detailed low-poly fighter: canards, leading-edge extensions, twin engines and canted fins, ventral fins,
// wing pylons with missiles, nav lights, and a launch tube under the belly that fires missiles forward.
//
//   const jet = createStrikeJet()
//   scene.add(jet.group)
//   // each frame:  jet.update(t, boost)                 // boost 0 = idle, 1 = cruise, 2 = afterburner
//   // to shoot:    if (jet.fire(t)) missiles.launch(t, jet.muzzle.getWorldPosition(p), jet.muzzle.getWorldQuaternion(q))
//
// `fire` plays the muzzle flash and the reload (the next round slides into the tube) and returns false while
// reloading. The missile itself is a separate asset: createMissile / createMissileSystem in projectiles.ts.
// `gun` marks the cannon port for tracer rounds (createTracerSystem). Nose toward -Z, up +Y, about 9 units long.

export type StrikeJetOptions = {
  hull?: THREE.ColorRepresentation
  trim?: THREE.ColorRepresentation
  dark?: THREE.ColorRepresentation
  canopy?: THREE.ColorRepresentation
  flame?: THREE.ColorRepresentation
  /** Glow of the launch tube's muzzle ring. */
  launcher?: THREE.ColorRepresentation
  /** Uniform scale; 1 = about 9 units nose to tail. */
  scale?: number
  /** Seconds between missile shots. */
  reload?: number
}

export type StrikeJet = {
  group: THREE.Group
  /** Mouth of the launch tube, facing -Z. Spawn missiles here. */
  muzzle: THREE.Object3D
  /** Cannon port on the right of the nose, facing -Z. Spawn tracers here. */
  gun: THREE.Object3D
  update: (t: number, boost?: number) => void
  /** Fire the launch tube. Returns false (and does nothing) while reloading. */
  fire: (t: number) => boolean
  /** True when the tube is loaded. */
  ready: (t: number) => boolean
  dispose: () => void
}

const RING = 10

// Nose (-Z) to tail (+Z): z, half-width, half-height, centre y. Wider than tall, for a flat, blended body.
const FUSELAGE: Section[] = [
  [-4.4, 0, 0, -0.05],
  [-3.85, 0.15, 0.13, -0.03],
  [-3.1, 0.3, 0.26, 0],
  [-2.2, 0.44, 0.36, 0.04],
  [-1.2, 0.58, 0.42, 0.06],
  [0.0, 0.7, 0.44, 0.05],
  [1.4, 0.74, 0.4, 0.04],
  [2.6, 0.66, 0.34, 0.04],
  [3.3, 0.6, 0.3, 0.04],
]

const LAUNCHER_Y = -0.56
const LAUNCHER_FRONT = -1.85
const LAUNCHER_LENGTH = 2.5
const LAUNCHER_R = 0.17

export function createStrikeJet(options: StrikeJetOptions = {}): StrikeJet {
  const {
    hull = '#b7c0cc',
    trim = '#e2483d',
    dark = '#3a4453',
    canopy = '#e0a23a',
    flame = '#ffae42',
    launcher = '#5ff3ff',
    scale = 1,
    reload = 1.4,
  } = options

  const hullParts: THREE.BufferGeometry[] = [loft(FUSELAGE, RING)]
  const trimParts: THREE.BufferGeometry[] = []
  const darkParts: THREE.BufferGeometry[] = []

  // Dorsal spine and the red stripe along it.
  hullParts.push(at(new THREE.BoxGeometry(0.34, 0.16, 3.2), move(0, 0.44, 0.9)))
  trimParts.push(at(new THREE.BoxGeometry(0.1, 0.02, 3.0), move(0, 0.53, 0.9)))

  for (const side of [-1, 1]) {
    // Main wing: cropped delta.
    hullParts.push(at(plate([[side * 0.5, -0.9], [side * 3.6, 1.9], [side * 3.6, 2.35], [side * 0.5, 2.6]], 0.09), move(0, -0.05, 0)))
    // Leading-edge extension blending the wing into the nose.
    hullParts.push(at(plate([[side * 0.45, -2.6], [side * 1.1, -0.5], [side * 1.1, 0.4], [side * 0.45, 0.4]], 0.06), move(0, 0.02, 0)))
    // Flaps along the trailing edge, a dark gap ahead of them.
    darkParts.push(at(plate([[side * 0.9, 2.32], [side * 3.0, 2.3], [side * 3.0, 2.36], [side * 0.9, 2.42]], 0.1), move(0, -0.05, 0)))
    // Wing-tip stripe.
    trimParts.push(at(plate([[side * 3.15, 1.5], [side * 3.62, 1.88], [side * 3.62, 2.37], [side * 3.15, 2.42]], 0.11), move(0, -0.05, 0)))

    // Canards, red.
    trimParts.push(at(plate([[side * 0.4, -2.15], [side * 1.3, -1.55], [side * 1.3, -1.33], [side * 0.4, -1.4]], 0.05), move(0, 0.14, 0)))

    // Tailplanes.
    hullParts.push(at(plate([[side * 0.55, 2.5], [side * 2.05, 3.2], [side * 2.05, 3.55], [side * 0.55, 3.45]], 0.06), move(0, 0, 0)))

    // Twin fins canted outward, with red caps and a dark rudder line.
    const cant = move(side * 0.42, 0.3, 0).multiply(mat().makeRotationZ(side * -0.3))
    hullParts.push(at(fin([[1.8, 0], [3.4, 0], [3.55, 1.5], [3.0, 1.5]], 0.08), cant.clone()))
    trimParts.push(at(fin([[2.79, 1.22], [3.49, 1.22], [3.55, 1.5], [3.0, 1.5]], 0.1), cant.clone()))
    darkParts.push(at(fin([[3.3, 0.15], [3.38, 0.15], [3.46, 1.15], [3.38, 1.15]], 0.1), cant.clone()))

    // Ventral fins under the engines.
    darkParts.push(at(fin([[2.4, 0], [3.1, 0], [3.25, -0.42], [2.85, -0.42]], 0.05), move(side * 0.5, -0.28, 0).multiply(mat().makeRotationZ(side * 0.45))))

    // Intakes under the extensions, with a dark mouth and a splitter plate.
    hullParts.push(at(new THREE.BoxGeometry(0.36, 0.46, 2.3), move(side * 0.74, -0.14, -0.25)))
    darkParts.push(at(new THREE.BoxGeometry(0.3, 0.38, 0.05), move(side * 0.74, -0.14, -1.41)))
    darkParts.push(at(new THREE.BoxGeometry(0.03, 0.44, 0.5), move(side * 0.53, -0.14, -1.2)))

    // Engine nozzles, with petals suggested by a wider dark ring.
    darkParts.push(at(tube(0.27, 0.24, 0.55, RING, true), move(side * 0.32, 0.04, 3.55)))
    darkParts.push(at(tube(0.3, 0.29, 0.08, RING, true), move(side * 0.32, 0.04, 3.3)))

    // Two pylons and missiles under each wing, plus a rail and a missile on the tip.
    for (const [x, z] of [
      [1.55, 0.9],
      [2.45, 1.35],
      [3.68, 1.75],
    ] as const) {
      const tip = x > 3
      if (!tip) darkParts.push(at(new THREE.BoxGeometry(0.06, 0.12, 0.7), move(side * x, -0.15, z)))
      else darkParts.push(at(new THREE.BoxGeometry(0.06, 0.06, 1.1), move(side * x, -0.05, z)))
      const y = tip ? -0.05 : -0.27
      const sx = tip ? side * (x + 0.07) : side * x
      hullParts.push(at(tube(0.06, 0.06, 1.2, 6), move(sx, y, z)))
      trimParts.push(at(noseCone(0.06, 0.25, 6), move(sx, y, z - 0.72)))
      for (let k = 0; k < 4; k++) {
        darkParts.push(at(fin([[0.25, 0.05], [0.55, 0.05], [0.58, 0.17], [0.45, 0.17]], 0.015), move(sx, y, z).multiply(mat().makeRotationZ((k * Math.PI) / 2 + Math.PI / 4))))
      }
    }
  }

  // Radome, pitot probe and a dark anti-glare panel ahead of the canopy.
  darkParts.push(at(noseCone(0.145, 0.62, RING), move(0, -0.04, -4.1)))
  darkParts.push(at(tube(0.012, 0.02, 0.6, 4), move(0, -0.04, -4.65)))
  darkParts.push(at(plate([[-0.16, -3.2], [0.16, -3.2], [0.22, -2.45], [-0.22, -2.45]], 0.02), move(0, 0.3, 0)))

  // Antennas on the spine and belly.
  darkParts.push(at(fin([[0.4, 0], [0.75, 0], [0.8, 0.2], [0.62, 0.2]], 0.03), move(0, 0.5, 0)))
  darkParts.push(at(fin([[-0.6, 0], [-0.35, 0], [-0.32, -0.16], [-0.45, -0.16]], 0.03), move(0.3, -0.4, 0)))

  // Cannon port on the right of the nose.
  darkParts.push(at(tube(0.05, 0.05, 0.35, 5), move(0.42, 0.1, -2.35)))

  // The launch tube: a faired pod on the belly, open at the front.
  const launcherZ = LAUNCHER_FRONT + LAUNCHER_LENGTH / 2
  hullParts.push(at(new THREE.BoxGeometry(0.2, 0.22, LAUNCHER_LENGTH - 0.4), move(0, LAUNCHER_Y + 0.17, launcherZ + 0.2)))
  darkParts.push(at(tube(LAUNCHER_R, LAUNCHER_R * 0.85, LAUNCHER_LENGTH, RING, true), move(0, LAUNCHER_Y, launcherZ)))
  hullParts.push(at(noseCone(LAUNCHER_R * 0.85, 0.5, RING), move(0, LAUNCHER_Y, LAUNCHER_FRONT + LAUNCHER_LENGTH).multiply(mat().makeRotationY(Math.PI))))
  for (const ring of [LAUNCHER_FRONT + 0.6, LAUNCHER_FRONT + 1.7]) {
    darkParts.push(at(tube(LAUNCHER_R + 0.02, LAUNCHER_R + 0.02, 0.08, RING, true), move(0, LAUNCHER_Y, ring)))
  }
  const muzzleRing = new THREE.TorusGeometry(LAUNCHER_R + 0.02, 0.04, 4, RING)
  trimParts.push(at(muzzleRing, move(0, LAUNCHER_Y, LAUNCHER_FRONT)))

  const hullMat = new THREE.MeshStandardMaterial({ color: hull, flatShading: true, roughness: 0.55, metalness: 0.3 })
  const trimMat = new THREE.MeshStandardMaterial({ color: trim, flatShading: true, roughness: 0.6, metalness: 0.1 })
  const darkMat = new THREE.MeshStandardMaterial({ color: dark, flatShading: true, roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide })
  const canopyMat = new THREE.MeshStandardMaterial({ color: canopy, flatShading: true, roughness: 0.15, metalness: 0.2 })
  const lightsMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const glowMat = new THREE.MeshBasicMaterial({ color: launcher, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false, side: THREE.DoubleSide })
  const flameMat = new THREE.MeshBasicMaterial({ color: flame, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false })
  const flashMat = new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, opacity: 1, toneMapped: false, depthWrite: false, side: THREE.DoubleSide })

  // Canopy: a long faceted bubble, with a dark frame arch.
  const canopyGeo = new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2)
  canopyGeo.scale(0.3, 0.36, 1.15)
  canopyGeo.translate(0, 0.36, -1.95)
  const frame = new THREE.TorusGeometry(1, 0.035, 3, 7, Math.PI)
  frame.scale(0.31, 0.37, 1)
  darkParts.push(at(frame, move(0, 0.36, -1.55)))

  // Nav lights: red on the left tip, green on the right, white on the tail.
  const lightsGeo = mergeColored([
    [at(new THREE.BoxGeometry(0.08, 0.08, 0.14), move(-3.62, -0.02, 2.0)), '#ff3b3b'],
    [at(new THREE.BoxGeometry(0.08, 0.08, 0.14), move(3.62, -0.02, 2.0)), '#3bff7a'],
    [at(new THREE.BoxGeometry(0.06, 0.06, 0.06), move(0, 0.2, 3.35)), '#ffffff'],
  ])

  const model = new THREE.Group()
  model.scale.setScalar(scale)
  for (const [geo, m] of [
    [merge(hullParts), hullMat],
    [merge(trimParts), trimMat],
    [merge(darkParts), darkMat],
    [canopyGeo, canopyMat],
  ] as const) {
    const mesh = new THREE.Mesh(geo, m)
    mesh.castShadow = true
    model.add(mesh)
  }
  const lights = new THREE.Mesh(lightsGeo, lightsMat)
  model.add(lights)

  // The round waiting in the tube: its red nose shows in the mouth and slides forward as it loads.
  const loadedGeo = noseCone(0.1, 0.36, RING)
  const loaded = new THREE.Mesh(loadedGeo, trimMat)
  loaded.position.set(0, LAUNCHER_Y, LAUNCHER_FRONT + 0.3)
  model.add(loaded)

  // Glowing ring just inside the mouth: bright when loaded, dim while reloading.
  const glowGeo = new THREE.RingGeometry(LAUNCHER_R * 0.55, LAUNCHER_R * 0.95, RING)
  const glow = new THREE.Mesh(glowGeo, glowMat)
  glow.position.set(0, LAUNCHER_Y, LAUNCHER_FRONT + 0.02)
  model.add(glow)

  // Muzzle flash: a flat burst plus a short cone, pointing forward.
  const flashGeo = merge([
    at(new THREE.PlaneGeometry(0.9, 0.9), mat()),
    at(noseCone(0.22, 1.1, 6), move(0, 0, -0.55)),
  ])
  const flash = new THREE.Mesh(flashGeo, flashMat)
  flash.position.set(0, LAUNCHER_Y, LAUNCHER_FRONT - 0.05)
  flash.visible = false
  model.add(flash)

  // Twin afterburners.
  const flameGeo = new THREE.ConeGeometry(0.22, 1, RING, 1, true)
  flameGeo.rotateX(Math.PI / 2)
  flameGeo.translate(0, 0, 0.5)
  const flames = [-1, 1].map((side) => {
    const f = new THREE.Mesh(flameGeo, flameMat)
    f.position.set(side * 0.32, 0.04, 3.8)
    model.add(f)
    return f
  })

  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, LAUNCHER_Y, LAUNCHER_FRONT - 0.1)
  model.add(muzzle)
  const gun = new THREE.Object3D()
  gun.position.set(0.42, 0.1, -2.6)
  model.add(gun)

  const group = new THREE.Group()
  group.add(model)

  let firedAt = -1e9
  const ready = (t: number) => t - firedAt >= reload

  function fire(t: number) {
    if (!ready(t)) return false
    firedAt = t
    return true
  }

  function update(t: number, boost = 1) {
    const b = Math.max(0, boost)
    flames.forEach((f, i) => {
      const flicker = 1 + Math.sin(t * 41 + i * 2.1) * 0.08 + Math.sin(t * 17.3 + i) * 0.06
      const len = (0.25 + b * 0.95) * flicker
      const width = 0.7 + Math.min(b, 2) * 0.2
      f.scale.set(width, width, len)
      f.visible = b > 0.02
    })
    flameMat.opacity = Math.min(0.95, 0.45 + b * 0.25)

    const since = t - firedAt
    const flashK = since / 0.14
    flash.visible = flashK >= 0 && flashK < 1
    if (flash.visible) {
      const s = 1.2 - flashK * 0.6
      flash.scale.set(s, s, s * (1 + flashK))
      flash.rotation.z = firedAt * 7
      flashMat.opacity = 1 - flashK
    }
    // Reload: the next round is hidden for the first part of the reload, then slides up to the mouth.
    const k = THREE.MathUtils.clamp(since / reload, 0, 1)
    const slide = THREE.MathUtils.smoothstep(k, 0.35, 1)
    loaded.visible = k >= 0.35
    loaded.position.z = LAUNCHER_FRONT + 1.3 - slide * 1.0
    glowMat.opacity = k >= 1 ? 0.75 + Math.sin(t * 6) * 0.2 : 0.15
  }
  update(0, 1)

  function dispose() {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
    for (const m of [hullMat, trimMat, darkMat, canopyMat, lightsMat, glowMat, flameMat, flashMat]) m.dispose()
  }

  return { group, muzzle, gun, update, fire, ready, dispose }
}
