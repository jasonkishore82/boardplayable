import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createEnemyDrone, createEnemyFighter } from './enemyModels'
import { createExplosion, createExplosionSystem, EXPLOSION_TIME } from './explosionModel'

const triangles = (root: THREE.Object3D) => {
  let n = 0
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const g = o.geometry
    n += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o instanceof THREE.InstancedMesh ? o.count : 1)
  })
  return n
}

describe.each([
  { name: 'drone', create: createEnemyDrone, guns: 1, width: [2.8, 3.4] },
  { name: 'fighter', create: createEnemyFighter, guns: 2, width: [6.5, 7.2] },
])('enemy $name', ({ name, create, guns, width }) => {
  it('is low-poly, the right size, and aims its guns forward', () => {
    const enemy = create()
    const size = new THREE.Box3().setFromObject(enemy.group).getSize(new THREE.Vector3())
    console.log(`${name}: ${triangles(enemy.group)} triangles, ${size.toArray().map((v) => v.toFixed(2)).join(' x ')}`)
    expect(triangles(enemy.group)).toBeLessThan(900)
    expect(size.x).toBeGreaterThan(width[0])
    expect(size.x).toBeLessThan(width[1])
    expect(enemy.guns).toHaveLength(guns)
    for (const g of enemy.guns) expect(g.getWorldPosition(new THREE.Vector3()).z).toBeLessThan(-1)
    enemy.dispose()
  })

  it('flashes when hit, then recovers', () => {
    const enemy = create()
    const hull = (enemy.group.children[0].children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial
    enemy.hit(5)
    enemy.update(5.01)
    expect(hull.emissive.r).toBeGreaterThan(0.5)
    enemy.update(5.5)
    expect(hull.emissive.r).toBe(0)
    enemy.dispose()
  })
})

describe('explosion', () => {
  it('shows only while it plays', () => {
    const e = createExplosion()
    console.log(`explosion: ${triangles(e.group)} triangles`)
    expect(e.group.visible).toBe(false)
    e.update(0.3)
    expect(e.group.visible).toBe(true)
    e.update(EXPLOSION_TIME)
    expect(e.group.visible).toBe(false)
    e.dispose()
  })

  it('a system cleans up finished explosions and reuses them', () => {
    const scene = new THREE.Scene()
    const sys = createExplosionSystem(scene)
    sys.explode(0, new THREE.Vector3(1, 2, 3), 2)
    const first = scene.children[0]
    expect(first.position.toArray()).toEqual([1, 2, 3])
    sys.update(EXPLOSION_TIME + 0.1)
    expect(sys.count).toBe(0)
    expect(scene.children).toHaveLength(0)
    sys.explode(5, new THREE.Vector3())
    expect(scene.children[0]).toBe(first)
    sys.dispose()
    expect(scene.children).toHaveLength(0)
  })
})
