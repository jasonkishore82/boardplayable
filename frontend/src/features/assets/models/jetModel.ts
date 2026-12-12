import * as THREE from 'three'
import { at, fin, loft, mat, merge, plate, type Section } from './geometry'

// A low-poly fighter jet for Free Flight, in plain three.js so any engine can use it (React or not).
//
//   const jet = createJet({ hull: '#d9dee6' })
//   scene.add(jet.group)
//   // each frame:  jet.update(elapsedSeconds, boost)   // boost 0 = idle, 1 = cruise, 2 = afterburner
//   // when done:   jet.dispose()
//
// The player's ship in all Free Flight scenes (fly-engine/FlyGame.js at scale 0.6, engine/ship.js at 1.2). Nose toward -Z, up is +Y, about 6 units long at
// scale 1. Cheap to draw: every part is merged into one mesh per colour (hull, trim, dark), plus the flame, so
// the whole jet is 5 draw calls and about 370 triangles. Flat shaded, no textures.

export type JetOptions = {
  hull?: THREE.ColorRepresentation
  trim?: THREE.ColorRepresentation
  dark?: THREE.ColorRepresentation
  canopy?: THREE.ColorRepresentation
  flame?: THREE.ColorRepresentation
  /** Uniform scale; 1 = about 6 units nose to tail. */
  scale?: number
  /** Add a point light at the exhaust. Looks nice, costs a light; off by default. */
  exhaustLight?: boolean
}

export type Jet = {
  group: THREE.Group
  /** Animate the afterburner. t in seconds; boost 0 = idle, 1 = cruise, 2 = full afterburner. */
  update: (t: number, boost?: number) => void
  dispose: () => void
}

// Fuselage cross-sections from nose (-Z) to tail (+Z): z, half-width, half-height, centre y.
const FUSELAGE: Section[] = [
  [-3.3, 0, 0, -0.02],
  [-2.7, 0.16, 0.14, 0],
  [-1.9, 0.32, 0.27, 0.03],
  [-1.0, 0.46, 0.38, 0.06],
  [0.0, 0.56, 0.42, 0.05],
  [1.2, 0.6, 0.4, 0.04],
  [2.2, 0.5, 0.34, 0.04],
  [2.7, 0.42, 0.3, 0.04],
]
const RING = 8

export function createJet(options: JetOptions = {}): Jet {
  const {
    hull = '#c9d1db',
    trim = '#e2483d',
    dark = '#2a3340',
    canopy = '#3fb4e6',
    flame = '#ffae42',
    scale = 1,
    exhaustLight = false,
  } = options

  const hullParts: THREE.BufferGeometry[] = []
  const trimParts: THREE.BufferGeometry[] = []
  const darkParts: THREE.BufferGeometry[] = []

  hullParts.push(loft(FUSELAGE, RING))

  for (const side of [-1, 1]) {
    // Main wing: swept delta, slightly below the centre line.
    const wing = plate(
      [
        [side * 0.4, -1.1],
        [side * 3.0, 1.15],
        [side * 3.0, 1.6],
        [side * 0.4, 1.9],
      ],
      0.08,
    )
    hullParts.push(at(wing, mat().makeTranslation(0, -0.06, 0)))

    // Wing-tip stripe.
    trimParts.push(
      at(
        plate(
          [
            [side * 2.6, 0.8],
            [side * 3.05, 1.17],
            [side * 3.05, 1.62],
            [side * 2.6, 1.66],
          ],
          0.1,
        ),
        mat().makeTranslation(0, -0.06, 0),
      ),
    )

    // Tailplane.
    hullParts.push(
      at(
        plate(
          [
            [side * 0.4, 1.85],
            [side * 1.55, 2.5],
            [side * 1.55, 2.8],
            [side * 0.4, 2.75],
          ],
          0.06,
        ),
        mat().makeTranslation(0, 0.02, 0),
      ),
    )

    // Twin fins, canted outward.
    const f = fin(
      [
        [1.3, 0],
        [2.75, 0],
        [2.85, 1.15],
        [2.4, 1.15],
      ],
      0.07,
    )
    trimParts.push(at(f, mat().makeTranslation(side * 0.32, 0.28, 0).multiply(mat().makeRotationZ(side * -0.32))))

    // Side air intake.
    const intake = new THREE.BoxGeometry(0.28, 0.36, 1.5)
    hullParts.push(at(intake, mat().makeTranslation(side * 0.62, -0.08, -0.15)))
    // Dark intake mouth.
    darkParts.push(at(new THREE.BoxGeometry(0.22, 0.3, 0.04), mat().makeTranslation(side * 0.62, -0.08, -0.92)))

    // Under-wing missile.
    const missile = new THREE.CylinderGeometry(0.055, 0.055, 1.1, 5)
    missile.rotateX(Math.PI / 2)
    darkParts.push(at(missile, mat().makeTranslation(side * 1.7, -0.17, 0.65)))
  }

  // Nose cone tip.
  const tip = new THREE.ConeGeometry(0.165, 0.6, RING)
  tip.rotateX(-Math.PI / 2)
  darkParts.push(at(tip, mat().makeTranslation(0, 0, -3.0)))

  // Exhaust nozzle.
  const nozzle = new THREE.CylinderGeometry(0.34, 0.4, 0.45, RING, 1, true)
  nozzle.rotateX(Math.PI / 2)
  darkParts.push(at(nozzle, mat().makeTranslation(0, 0.04, 2.9)))

  const hullMat = new THREE.MeshStandardMaterial({ color: hull, flatShading: true, roughness: 0.55, metalness: 0.25 })
  const trimMat = new THREE.MeshStandardMaterial({ color: trim, flatShading: true, roughness: 0.6, metalness: 0.1 })
  const darkMat = new THREE.MeshStandardMaterial({
    color: dark,
    flatShading: true,
    roughness: 0.45,
    metalness: 0.4,
    side: THREE.DoubleSide,
  })
  const canopyMat = new THREE.MeshStandardMaterial({ color: canopy, flatShading: true, roughness: 0.15, metalness: 0.6 })
  const flameMat = new THREE.MeshBasicMaterial({
    color: flame,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })

  // Canopy: a low half-dome, a few facets.
  const canopyGeo = new THREE.SphereGeometry(1, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2)
  canopyGeo.scale(0.3, 0.32, 1.0)
  canopyGeo.translate(0, 0.36, -1.15)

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

  // Afterburner: an additive cone behind the nozzle, stretched by boost.
  const flameGeo = new THREE.ConeGeometry(0.3, 1, RING, 1, true)
  flameGeo.rotateX(Math.PI / 2) // tip toward +Z
  flameGeo.translate(0, 0, 0.5)
  const flameMesh = new THREE.Mesh(flameGeo, flameMat)
  flameMesh.position.set(0, 0.04, 3.1)
  model.add(flameMesh)

  let light: THREE.PointLight | undefined
  if (exhaustLight) {
    light = new THREE.PointLight(flame, 8, 8, 2)
    light.position.set(0, 0.04, 3.6)
    model.add(light)
  }

  const group = new THREE.Group()
  group.add(model)

  function update(t: number, boost = 1) {
    const b = Math.max(0, boost)
    const flicker = 1 + Math.sin(t * 41) * 0.08 + Math.sin(t * 17.3) * 0.06
    const len = (0.25 + b * 0.9) * flicker
    const width = 0.7 + Math.min(b, 2) * 0.2
    flameMesh.scale.set(width, width, len)
    flameMesh.visible = b > 0.02
    flameMat.opacity = Math.min(0.95, 0.45 + b * 0.25)
    if (light) light.intensity = (4 + b * 6) * flicker
  }
  update(0, 1)

  function dispose() {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
    for (const m of [hullMat, trimMat, darkMat, canopyMat, flameMat]) m.dispose()
  }

  return { group, update, dispose }
}
