import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { createJet, type JetOptions } from './jetModel'

// React Three Fiber wrapper for the plain three.js jet in jetModel.ts. `boost` drives the afterburner;
// `bank` rolls it a little from side to side, as if flying, for previews.

export function FighterJet({
  boost = 1,
  bank = false,
  ...options
}: JetOptions & { boost?: number; bank?: boolean }) {
  const { hull, trim, dark, canopy, flame, scale, exhaustLight } = options
  const jet = useMemo(
    () => createJet({ hull, trim, dark, canopy, flame, scale, exhaustLight }),
    [hull, trim, dark, canopy, flame, scale, exhaustLight],
  )
  useEffect(() => () => jet.dispose(), [jet])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    jet.update(t, boost)
    jet.group.rotation.z = bank ? Math.sin(t * 0.7) * 0.35 : 0
    jet.group.position.y = bank ? Math.sin(t * 1.1) * 0.15 : 0
  })

  return <primitive object={jet.group} />
}
