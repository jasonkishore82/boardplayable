import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { createMissileSystem, createTracerSystem } from './projectiles'
import { createStrikeJet, type StrikeJetOptions } from './strikeJetModel'

// React Three Fiber wrapper for the strike jet. Bump `fireKey` to launch a missile from the belly tube, or set
// `autoFire` to a number of seconds between shots. `guns` fires short tracer bursts from the nose cannon. Missiles
// and tracers fly in world space, so they leave the jet behind.

export function StrikeJet({
  boost = 1,
  bank = false,
  fireKey = 0,
  autoFire = 0,
  guns = false,
  ...options
}: StrikeJetOptions & { boost?: number; bank?: boolean; fireKey?: number; autoFire?: number; guns?: boolean }) {
  const { hull, trim, dark, canopy, flame, launcher, scale, reload } = options
  const scene = useThree((s) => s.scene)
  const jet = useMemo(
    () => createStrikeJet({ hull, trim, dark, canopy, flame, launcher, scale, reload }),
    [hull, trim, dark, canopy, flame, launcher, scale, reload],
  )
  const missiles = useMemo(() => createMissileSystem(scene), [scene])
  const tracers = useMemo(() => createTracerSystem(scene), [scene])
  useEffect(() => () => jet.dispose(), [jet])
  useEffect(() => () => missiles.dispose(), [missiles])
  useEffect(() => () => tracers.dispose(), [tracers])

  const pending = useRef(false)
  const lastAuto = useRef(0)
  useEffect(() => {
    if (fireKey) pending.current = true
  }, [fireKey])

  const tmp = useMemo(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), lastShot: 0 }), [])

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    jet.update(t, boost)
    jet.group.rotation.z = bank ? Math.sin(t * 0.7) * 0.35 : 0
    jet.group.position.y = bank ? Math.sin(t * 1.1) * 0.15 : 0

    const auto = autoFire > 0 && t - lastAuto.current >= autoFire
    if ((pending.current || auto) && jet.fire(t)) {
      missiles.launch(t, jet.muzzle.getWorldPosition(tmp.p), jet.muzzle.getWorldQuaternion(tmp.q))
      lastAuto.current = t
    }
    pending.current = false

    // Bursts: eight rounds, then a pause.
    if (guns && t % 1.6 < 0.64 && t - tmp.lastShot > 0.08) {
      tmp.lastShot = t
      tracers.fire(t, jet.gun.getWorldPosition(tmp.p), jet.gun.getWorldQuaternion(tmp.q))
    }

    missiles.update(t, Math.min(dt, 0.1))
    tracers.update(t, Math.min(dt, 0.1))
  })

  return <primitive object={jet.group} />
}
