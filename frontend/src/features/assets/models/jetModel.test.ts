import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createJet } from './jetModel'

describe('createJet', () => {
  it('builds a small, cheap jet with its nose toward -Z', () => {
    const jet = createJet()
    const meshes: THREE.Mesh[] = []
    jet.group.traverse((o) => o instanceof THREE.Mesh && meshes.push(o))

    // hull, trim, dark, canopy, flame
    expect(meshes).toHaveLength(5)

    const triangles = meshes.reduce((n, m) => {
      const g = m.geometry
      return n + (g.index ? g.index.count : g.attributes.position.count) / 3
    }, 0)
    expect(triangles).toBeLessThan(600)

    const box = new THREE.Box3().setFromObject(jet.group)
    const size = box.getSize(new THREE.Vector3())
    expect(size.z).toBeGreaterThan(5) // nose to flame
    expect(size.x).toBeGreaterThan(5.5) // wingspan
    expect(size.x).toBeLessThan(6.5)
    expect(box.min.z).toBeLessThan(-3.2) // nose forward
    console.log(`jet: ${triangles} triangles, ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)}`)

    jet.update(1, 2)
    jet.dispose()
  })
})
