import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { createMissile, createTracer, type MissileOptions } from './projectiles'

// Previews for the projectiles: the missile or a tracer flies a slow figure-eight so its flame and smoke trail
// show from every side. `speed` scales the loop; 0 holds it still in the middle.

export function ProjectileFlyby({
  kind = 'missile',
  speed = 1,
  tracerColor,
  ...options
}: MissileOptions & { kind?: 'missile' | 'tracer'; speed?: number; tracerColor?: string }) {
  const { body, nose, fins, flame, smoke, smokeLife } = options
  const scene = useThree((s) => s.scene)
  const missile = useMemo(
    () => (kind === 'missile' ? createMissile({ body, nose, fins, flame, smoke, smokeLife, scale: 1.4 }) : null),
    [kind, body, nose, fins, flame, smoke, smokeLife],
  )
  const tracers = useMemo(
    () => (kind === 'tracer' ? Array.from({ length: 5 }, () => createTracer({ color: tracerColor, length: 1.6, scale: 1.4 })) : []),
    [kind, tracerColor],
  )
  useEffect(() => {
    if (!missile) return
    scene.add(missile.group, missile.trail)
    return () => {
      scene.remove(missile.group, missile.trail)
      missile.dispose()
    }
  }, [missile, scene])
  useEffect(() => {
    for (const b of tracers) scene.add(b.group)
    return () => {
      for (const b of tracers) {
        scene.remove(b.group)
        b.dispose()
      }
    }
  }, [tracers, scene])

  const state = useMemo(() => ({ time: 0, p: new THREE.Vector3(), ahead: new THREE.Vector3() }), [])
  const path = (u: number, out: THREE.Vector3) => out.set(Math.sin(u) * 5, Math.sin(u * 2) * 0.8, Math.sin(u * 2) * 2.5)

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = clock.elapsedTime
    state.time += dt * speed * 0.9
    const place = (obj: THREE.Object3D, u: number) => {
      if (speed === 0) {
        obj.position.set(0, 0, 0)
        obj.rotation.set(0, Math.PI / 2, 0)
        return
      }
      path(u, state.p)
      path(u + 0.02, state.ahead)
      obj.position.copy(state.p)
      // lookAt points +Z at the target; aim it away from the way ahead so the nose (-Z) leads.
      obj.lookAt(state.p.clone().multiplyScalar(2).sub(state.ahead))
    }
    if (missile) {
      place(missile.group, state.time)
      missile.update(t, dt)
    }
    tracers.forEach((b, i) => {
      place(b.group, state.time - i * 0.45)
      b.update(t)
    })
  })

  return null
}
