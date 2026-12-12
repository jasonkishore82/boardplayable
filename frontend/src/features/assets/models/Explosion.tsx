import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { createExplosion, EXPLOSION_TIME, type ExplosionOptions } from './explosionModel'

// React Three Fiber preview of the explosion. It plays on mount and whenever `playKey` changes, and repeats while
// `loop` is on. `speed` slows it down; `size` scales it.

export function Explosion({
  loop = true,
  speed = 1,
  size = 1,
  playKey = 0,
  fire,
  smoke,
  debris,
  ring,
}: Omit<ExplosionOptions, 'seed'> & { loop?: boolean; speed?: number; size?: number; playKey?: number }) {
  const explosion = useMemo(() => createExplosion({ fire, smoke, debris, ring }), [fire, smoke, debris, ring])
  useEffect(() => () => explosion.dispose(), [explosion])

  const age = useRef(0)
  useEffect(() => {
    age.current = 0
  }, [playKey])

  useFrame((_, dt) => {
    age.current += Math.min(dt, 0.1) * speed
    if (loop && age.current > EXPLOSION_TIME + 0.4) age.current = 0
    explosion.group.scale.setScalar(size)
    explosion.update(age.current)
  })

  return <primitive object={explosion.group} />
}
