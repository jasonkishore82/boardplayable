import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createMissile, createMissileSystem, createTracer } from './projectiles'
import { createStrikeJet } from './strikeJetModel'

const triangles = (root: THREE.Object3D) => {
  let n = 0
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) {
      const g = o.geometry
      n += (g.index ? g.index.count : g.attributes.position.count) / 3
    }
  })
  return n
}

describe('createStrikeJet', () => {
  it('builds a detailed jet with its nose and launch tube toward -Z', () => {
    const jet = createStrikeJet()
    const tris = triangles(jet.group)
    expect(tris).toBeLessThan(2500)

    const box = new THREE.Box3().setFromObject(jet.group)
    const size = box.getSize(new THREE.Vector3())
    expect(size.x).toBeGreaterThan(7) // wingspan with tip missiles
    expect(size.x).toBeLessThan(8.2)
    expect(box.min.z).toBeLessThan(-4.6) // pitot probe forward

    const muzzle = jet.muzzle.getWorldPosition(new THREE.Vector3())
    expect(muzzle.y).toBeLessThan(-0.4) // under the belly
    expect(muzzle.z).toBeLessThan(-1.8)
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(jet.muzzle.getWorldQuaternion(new THREE.Quaternion()))
    expect(forward.z).toBeCloseTo(-1)
    console.log(`strike jet: ${tris} triangles, ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)}`)
    jet.dispose()
  })

  it('fires once, then waits for the reload', () => {
    const jet = createStrikeJet({ reload: 1 })
    expect(jet.fire(10)).toBe(true)
    jet.update(10.05)
    expect(jet.fire(10.5)).toBe(false)
    expect(jet.ready(10.99)).toBe(false)
    expect(jet.fire(11)).toBe(true)
    jet.dispose()
  })
})

describe('projectiles', () => {
  it('leaves smoke behind a moving missile and finishes after stopping', () => {
    const m = createMissile({ smokeLife: 0.5 })
    let t = 0
    for (let i = 0; i < 30; i++) {
      t += 1 / 60
      m.group.position.z -= 0.5
      m.update(t, 1 / 60)
    }
    expect(m.done).toBe(false)
    m.stop()
    m.update(t + 0.6, 0.6)
    expect(m.done).toBe(true)
    console.log(`missile: ${triangles(m.group)} triangles`)
    m.dispose()
  })

  it('a system flies missiles forward and removes them when spent', () => {
    const scene = new THREE.Scene()
    const sys = createMissileSystem(scene, { life: 0.5, smokeLife: 0.3 })
    sys.launch(0, new THREE.Vector3(), new THREE.Quaternion())
    expect(sys.count).toBe(1)
    let t = 0
    for (let i = 0; i < 20; i++) sys.update((t += 0.05), 0.05)
    expect(sys.count).toBe(0)
    expect(scene.children).toHaveLength(0)
    sys.dispose()
  })

  it('a homing missile chases a moving target and stops where it hits', () => {
    const scene = new THREE.Scene()
    const target = new THREE.Vector3(30, 8, -110)
    let hit = 0
    const sys = createMissileSystem(scene, {
      life: 4,
      turnRate: 7,
      hitTest: (_, to) => to.distanceTo(target) < 5 && ++hit > 0,
    })
    sys.launch(0, new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(0, 0, -46), () => target)
    for (let i = 1; i <= 240 && !hit; i++) {
      target.z -= 40 / 60
      sys.update(i / 60, 1 / 60)
    }
    expect(hit).toBe(1)
    sys.dispose()
    expect(scene.children).toHaveLength(0)
  })

  it('tracer is tiny', () => {
    const b = createTracer()
    expect(triangles(b.group)).toBe(16)
    b.dispose()
  })
})
