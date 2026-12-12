import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { createEnemyDrone, createEnemyFighter, ENEMY_TRACER, type EnemyOptions } from './enemyModels'
import { createExplosionSystem, EXPLOSION_TIME } from './explosionModel'
import { createTracerSystem } from './projectiles'

// React Three Fiber wrapper for the enemy aircraft. `guns` fires bursts, bumping `hitKey` flashes it, and bumping
// `destroyKey` blows it up; it comes back once the smoke clears.

export function EnemyCraft({
  kind,
  boost = 1,
  bank = false,
  guns = false,
  hitKey = 0,
  destroyKey = 0,
  hull,
  dark,
  glow,
  scale,
}: EnemyOptions & {
  kind: 'drone' | 'fighter'
  boost?: number
  bank?: boolean
  guns?: boolean
  hitKey?: number
  destroyKey?: number
}) {
  const scene = useThree((s) => s.scene)
  const enemy = useMemo(
    () => (kind === 'drone' ? createEnemyDrone : createEnemyFighter)({ hull, dark, glow, scale }),
    [kind, hull, dark, glow, scale],
  )
  const tracers = useMemo(
    // Slower than the player's rounds, so they can be seen coming and dodged.
    () => createTracerSystem(scene, { color: ENEMY_TRACER, speed: 40, scale: kind === 'drone' ? 0.8 : 1.8 }),
    [scene, kind],
  )
  const explosions = useMemo(() => createExplosionSystem(scene, { debris: hull }), [scene, hull])
  useEffect(() => () => enemy.dispose(), [enemy])
  useEffect(() => () => tracers.dispose(), [tracers])
  useEffect(() => () => explosions.dispose(), [explosions])

  const pending = useRef({ hit: false, destroy: false })
  useEffect(() => {
    if (hitKey) pending.current.hit = true
  }, [hitKey])
  useEffect(() => {
    if (destroyKey) pending.current.destroy = true
  }, [destroyKey])

  const state = useRef({ backAt: 0, lastShot: 0, shots: 0 })
  const tmp = useMemo(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() }), [])

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    const s = state.current
    const { group } = enemy
    group.rotation.z = bank ? Math.sin(t * 0.9) * 0.4 : 0
    group.position.y = bank ? Math.sin(t * 1.3) * 0.2 : 0

    if (pending.current.hit) enemy.hit(t)
    if (pending.current.destroy && t >= s.backAt) {
      explosions.explode(t, group.position, kind === 'drone' ? 0.8 : 1.6)
      s.backAt = t + EXPLOSION_TIME
    }
    pending.current.hit = pending.current.destroy = false
    group.visible = t >= s.backAt

    enemy.update(t, boost)
    tracers.update(t, Math.min(dt, 0.1)) // before firing, so a new round is first drawn at the muzzle
    if (guns && group.visible && t % 1.8 < 0.7 && t - s.lastShot > 0.1) {
      s.lastShot = t
      const gun = enemy.guns[s.shots++ % enemy.guns.length]
      tracers.fire(t, gun.getWorldPosition(tmp.p), gun.getWorldQuaternion(tmp.q))
    }
    explosions.update(t)
  })

  return <primitive object={enemy.group} />
}
