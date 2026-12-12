import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import type { ReactNode } from 'react'

// A small studio for previewing a 3D asset: sky-coloured background, sun and fill light. On a library card it slowly
// turns by itself; in the full preview (`interactive`) you drag to orbit and scroll to zoom. Loaded lazily so
// three.js only downloads when a model is shown.

export default function ModelPreview({
  children,
  distance = 30,
  height = 0.45,
  targetY = 0,
  interactive = false,
}: {
  children: ReactNode
  distance?: number
  /** Starting camera height, as a share of `distance`. */
  height?: number
  /** Height of the point the camera orbits. */
  targetY?: number
  interactive?: boolean
}) {
  return (
    <Canvas
      camera={{ position: [distance * 0.7, distance * height, distance * 0.7], fov: 40 }}
      dpr={[1, 2]}
      style={{ pointerEvents: interactive ? 'auto' : 'none' }}
    >
      <color attach="background" args={['#9fd3f0']} />
      <fog attach="fog" args={['#9fd3f0', distance * 1.2, distance * 3]} />
      <hemisphereLight args={['#e6f6ff', '#0b2a4a', 0.8]} />
      <directionalLight position={[10, 20, 8]} intensity={1.6} />
      {children}
      <OrbitControls
        target={[0, targetY, 0]}
        enabled={interactive}
        autoRotate={!interactive}
        autoRotateSpeed={0.6}
        enablePan={false}
        minDistance={distance * 0.3}
        maxDistance={distance * 2.5}
        maxPolarAngle={Math.PI / 2.1}
      />
    </Canvas>
  )
}
