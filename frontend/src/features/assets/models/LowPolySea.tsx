import { useFrame, type ThreeElements } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { rand } from './geometry'

// A low-poly sea: a jittered grid of triangles, flat shaded, rolling with a few overlapping sine swells. Each face
// is tinted by its height, deep blue in the troughs to pale foam on the crests. Drop <LowPolySea /> into any scene;
// it sits at y = 0 and covers `size` x `size` world units.

export type LowPolySeaProps = {
  /** Width and depth in world units. */
  size?: number
  /** Triangles per side; fewer = chunkier. */
  segments?: number
  /** Peak wave height. */
  waveHeight?: number
  /** Animation speed multiplier. 0 freezes the sea. */
  speed?: number
  deepColor?: string
  shallowColor?: string
  foamColor?: string
  /** Seed for the grid jitter, so the same sea looks the same every time. */
  seed?: number
  /** Keep the sea centred under this point, so it never ends. The waves stay put in the world as it moves. */
  follow?: RefObject<THREE.Vector3>
} & Omit<ThreeElements['mesh'], 'args'>

// Swells: direction (x, z), wavelength, amplitude share, speed.
const SWELLS: [number, number, number, number, number][] = [
  [1, 0.3, 9, 0.5, 1],
  [-0.4, 1, 6, 0.3, 1.3],
  [0.7, -0.7, 3.5, 0.2, 1.8],
]

/** A repeatable random number in -0.5..0.5 for a grid corner, so a corner keeps its jitter when the sea recentres. */
function cornerJitter(ix: number, iz: number, salt: number) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 974634777)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32 - 0.5
}

export function LowPolySea({
  size = 40,
  segments = 36,
  waveHeight = 0.8,
  speed = 1,
  deepColor = '#0b3a6e',
  shallowColor = '#1f8fbf',
  foamColor = '#cfeffa',
  seed = 7,
  follow,
  ...mesh
}: LowPolySeaProps) {
  const { geometry, corners } = useMemo(() => {
    const plane = new THREE.PlaneGeometry(size, size, segments, segments)
    plane.rotateX(-Math.PI / 2)
    // Jitter the inner vertices before splitting the faces, so neighbouring triangles still share their corners.
    const r = rand(seed)
    const pos = plane.attributes.position
    const step = size / segments
    const edge = size / 2 - 1e-6
    // Which grid corner each vertex is, kept in uv until the faces are split.
    const uv = plane.attributes.uv
    for (let i = 0; i < pos.count; i++)
      uv.setXY(i, Math.round(pos.getX(i) / step + segments / 2), Math.round(pos.getZ(i) / step + segments / 2))
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      if (Math.abs(x) < edge) pos.setX(i, x + (r() - 0.5) * step * 0.6)
      if (Math.abs(z) < edge) pos.setZ(i, z + (r() - 0.5) * step * 0.6)
    }
    // Every face gets its own vertices: that is what makes the flat facets and per-face colours.
    const geo = plane.toNonIndexed()
    plane.dispose()
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3))
    const corners = geo.attributes.uv
    geo.deleteAttribute('uv')
    return { geometry: geo, corners }
  }, [size, segments, seed])

  useLayoutEffect(() => () => geometry.dispose(), [geometry])

  const colors = useMemo(
    () => [new THREE.Color(deepColor), new THREE.Color(shallowColor), new THREE.Color(foamColor)],
    [deepColor, shallowColor, foamColor],
  )

  const time = useRef(0)
  const tmp = useMemo(() => new THREE.Color(), [])

  const meshRef = useRef<THREE.Mesh>(null)
  const cell = useRef({ x: NaN, z: NaN })
  // A new grid starts with its own jitter, so place it afresh.
  useLayoutEffect(() => {
    cell.current = { x: NaN, z: NaN }
  }, [geometry])

  /** Move the grid under the followed point in whole cells, giving every corner the jitter of its place in the world. */
  const recentre = () => {
    if (!follow?.current || !meshRef.current) return
    const step = size / segments
    const cx = Math.round(follow.current.x / step)
    const cz = Math.round(follow.current.z / step)
    if (cx === cell.current.x && cz === cell.current.z) return
    cell.current = { x: cx, z: cz }
    meshRef.current.position.set(cx * step, 0, cz * step)
    const pos = geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const ix = corners.getX(i)
      const iz = corners.getY(i)
      pos.setX(i, (ix - segments / 2 + cornerJitter(ix + cx, iz + cz, seed) * 0.6) * step)
      pos.setZ(i, (iz - segments / 2 + cornerJitter(ix + cx, iz + cz, seed + 1) * 0.6) * step)
    }
  }

  const shape = (t: number) => {
    recentre()
    const ox = follow ? (meshRef.current?.position.x ?? 0) : 0
    const oz = follow ? (meshRef.current?.position.z ?? 0) : 0
    const pos = geometry.attributes.position
    const col = geometry.attributes.color
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + ox
      const z = pos.getZ(i) + oz
      let y = 0
      for (const [dx, dz, len, amp, spd] of SWELLS) {
        y += Math.sin(((x * dx + z * dz) / len) * Math.PI * 2 + t * spd) * amp
      }
      pos.setY(i, y * waveHeight)
    }
    // Colour each triangle by its average height.
    for (let f = 0; f < pos.count; f += 3) {
      const h = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3 / waveHeight // about -1..1
      const k = THREE.MathUtils.clamp((h + 1) / 2, 0, 1)
      if (k < 0.75) tmp.copy(colors[0]).lerp(colors[1], k / 0.75)
      else tmp.copy(colors[1]).lerp(colors[2], (k - 0.75) / 0.25)
      for (let v = 0; v < 3; v++) col.setXYZ(f + v, tmp.r, tmp.g, tmp.b)
    }
    pos.needsUpdate = true
    col.needsUpdate = true
    // No normals to update: flat shading works them out per face.
  }

  useLayoutEffect(() => shape(time.current))

  useFrame((_, dt) => {
    if (!speed) return
    time.current += Math.min(dt, 0.1) * speed
    shape(time.current)
  })

  return (
    <mesh ref={meshRef} geometry={geometry} receiveShadow {...mesh}>
      <meshStandardMaterial vertexColors flatShading roughness={0.35} metalness={0.1} />
    </mesh>
  )
}
