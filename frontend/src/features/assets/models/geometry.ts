import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Small helpers shared by the low-poly models built in code (jets, missiles, islands). Everything here returns plain
// three.js geometry, flat shaded once merged.

/** Fuselage cross-section: z, half-width, half-height, centre y. A zero half-width makes a point (a nose). */
export type Section = [number, number, number, number]

/** Lofts rings of `ring` points through the sections, front to back, and closes the last one. */
export function loft(sections: Section[], ring = 8): THREE.BufferGeometry {
  const rings = sections.map(([z, w, h, cy]) =>
    Array.from({ length: ring }, (_, i) => {
      const a = ((i + 0.5) / ring) * Math.PI * 2
      return new THREE.Vector3(Math.cos(a) * w, cy + Math.sin(a) * h, z)
    }),
  )
  const pos: number[] = []
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
  for (let s = 0; s < rings.length - 1; s++) {
    const r0 = rings[s]
    const r1 = rings[s + 1]
    for (let i = 0; i < ring; i++) {
      const j = (i + 1) % ring
      if (sections[s][1] === 0) tri(r0[0], r1[j], r1[i])
      else {
        tri(r0[i], r1[j], r1[i])
        tri(r0[i], r0[j], r1[j])
      }
    }
  }
  const lastSection = sections[sections.length - 1]
  const last = rings[rings.length - 1]
  const c = new THREE.Vector3(0, lastSection[3], lastSection[0])
  for (let i = 0; i < ring; i++) tri(c, last[i], last[(i + 1) % ring])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return g
}

/** A flat plate in the horizontal plane from (x, z) outline points, `thick` units thick. */
export function plate(outline: [number, number][], thick: number): THREE.BufferGeometry {
  // Shape y = -z, so after rotateX(-90°) the outline lands on world (x, z) and the extrusion goes up.
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)))
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  g.translate(0, -thick / 2, 0)
  return g
}

/** A flat fin in the vertical plane x = 0 from (z, y) outline points. */
export function fin(outline: [number, number][], thick: number): THREE.BufferGeometry {
  // Shape x = -z; rotateY(90°) maps shape x to world -z and the extrusion to world -x.
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(-z, y)))
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false })
  g.rotateY(Math.PI / 2)
  g.translate(-thick / 2, 0, 0)
  return g
}

/** A cylinder lying along Z (three's cylinders stand along Y). */
export function tube(
  radiusFront: number,
  radiusBack: number,
  length: number,
  sides: number,
  open = false,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radiusBack, radiusFront, length, sides, 1, open)
  g.rotateX(Math.PI / 2) // +Y (top, radiusBack) goes to +Z
  return g
}

/** A cone lying along Z with its tip toward -Z. */
export function noseCone(radius: number, length: number, sides: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, length, sides)
  g.rotateX(-Math.PI / 2)
  return g
}

function positionsOnly(p: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = p.index ? p.toNonIndexed() : p
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
  return g
}

/** Merge parts into one geometry with flat normals. Disposes the parts. */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map(positionsOnly)
  const merged = mergeGeometries(flat)!
  merged.computeVertexNormals()
  flat.forEach((g) => g.dispose())
  parts.forEach((g) => g.dispose())
  return merged
}

/** Merge parts, each painted one colour, into one geometry with a `color` attribute. Disposes the parts. */
export function mergeColored(parts: [THREE.BufferGeometry, THREE.ColorRepresentation][]): THREE.BufferGeometry {
  const c = new THREE.Color()
  const flat = parts.map(([p, colour]) => {
    const g = positionsOnly(p)
    c.set(colour)
    const n = g.attributes.position.count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  })
  const merged = mergeGeometries(flat)!
  merged.computeVertexNormals()
  flat.forEach((g) => g.dispose())
  parts.forEach(([g]) => g.dispose())
  return merged
}

export const at = (g: THREE.BufferGeometry, m: THREE.Matrix4) => g.applyMatrix4(m)
export const mat = () => new THREE.Matrix4()
/** Translation matrix. */
export const move = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z)

/** A small seeded random generator, so generated shapes look the same every time. */
export function rand(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
