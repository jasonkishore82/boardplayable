import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { at, mergeColored, move, rand } from './geometry'
import { LowPolySea } from './LowPolySea'
import { createMissileSystem, createTracerSystem } from './projectiles'
import { createStrikeJet } from './strikeJetModel'

// The full sea scene for the flight combat game: a gradient sky dome with a sun, the low-poly sea, three islands
// with beaches and palms, rocks breaking the surface, drifting faceted clouds, and (optionally) the strike jet
// patrolling in a circle, firing missiles and cannon bursts. Drop <SeaScene /> into a Canvas; it sets the scene's
// fog and background while mounted. Centred on the origin, sea level y = 0, about 260 units across.

export type TimeOfDay = 'day' | 'sunset'

type Palette = {
  zenith: string
  horizon: string
  fog: string
  sun: string
  sunLight: string
  sunIntensity: number
  deep: string
  shallow: string
  foam: string
  cloud: string
  /** Sun direction: azimuth and elevation in radians. */
  sunAt: [number, number]
}

export const PALETTES: Record<TimeOfDay, Palette> = {
  day: {
    zenith: '#2f7fd0',
    horizon: '#b5e0f7',
    fog: '#b5e0f7',
    sun: '#fff6cf',
    sunLight: '#fff1d6',
    sunIntensity: 0.6,
    deep: '#0b3a6e',
    shallow: '#1f8fbf',
    foam: '#cfeffa',
    cloud: '#ffffff',
    sunAt: [-0.6, 0.2],
  },
  sunset: {
    zenith: '#28306e',
    horizon: '#ff9a66',
    fog: '#ff9a66',
    sun: '#ffd27a',
    sunLight: '#ff9050',
    sunIntensity: 1.4,
    deep: '#1c2a5a',
    shallow: '#7a5a8c',
    foam: '#ffc9a0',
    cloud: '#ffd9c8',
    sunAt: [-0.6, 0.12],
  },
}

export type SeaSceneProps = {
  timeOfDay?: TimeOfDay
  /** Fly the strike jet around the islands. */
  jet?: boolean
  /** Seconds between missile launches; 0 = never. */
  fireEvery?: number
  /** Cannon bursts from the jet. */
  guns?: boolean
  clouds?: boolean
  waveHeight?: number
  /** Triangles per side of the sea. */
  seaDetail?: number
  /** Width of the waves in world units; a flat sea carries on past them. */
  seaSize?: number
  /** Fog start and end distance. */
  fog?: [near: number, far: number]
  islands?: Island[]
  rocks?: Rock[]
  /** How many clouds, how far out they drift, and the lowest and highest they sit. */
  cloudField?: CloudField
  /** Keep the sea, sky and clouds around this point, so a game can fly in any direction. The islands stay put. */
  follow?: RefObject<THREE.Vector3>
}

export type Island = { seed: number; x: number; z: number; radius: number; height: number; palms: number; spire?: boolean }
export type Rock = [x: number, z: number, size: number]
export type CloudField = { count: number; spread: number; height: [number, number] }

const FOG: [number, number] = [60, 260]
const SKY_RADIUS = 420

export function SeaScene({
  timeOfDay = 'day',
  jet = true,
  fireEvery = 3,
  guns = true,
  clouds = true,
  waveHeight = 0.9,
  seaDetail = 64,
  seaSize = 260,
  fog = FOG,
  islands = ISLANDS,
  rocks = ROCKS,
  cloudField = CLOUD_FIELD,
  follow,
}: SeaSceneProps) {
  const p = PALETTES[timeOfDay]
  const scene = useThree((s) => s.scene)

  const [fogNear, fogFar] = fog

  // Fog and background follow the time of day; whatever the canvas had before comes back on unmount.
  useLayoutEffect(() => {
    const prevFog = scene.fog
    const prevBg = scene.background
    scene.fog = new THREE.Fog(p.fog, fogNear, fogFar)
    scene.background = new THREE.Color(p.fog)
    return () => {
      scene.fog = prevFog
      scene.background = prevBg
    }
  }, [scene, p.fog, fogNear, fogFar])

  const sunDir = useMemo(() => {
    const [az, el] = p.sunAt
    return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az))
  }, [p.sunAt])

  // Between the two sea colours, like the waves seen from far off.
  const farSea = useMemo(() => new THREE.Color(p.deep).lerp(new THREE.Color(p.shallow), 0.6), [p.deep, p.shallow])

  // The sky and the flat far sea travel with the followed point.
  const far = useRef<THREE.Group>(null)
  useFrame(() => {
    if (follow?.current) far.current?.position.set(follow.current.x, 0, follow.current.z)
  })

  return (
    <group>
      <group ref={far}>
        <Sky zenith={p.zenith} horizon={p.horizon} sun={p.sun} sunDir={sunDir} />
        {/* A flat skirt past the waves, fading into the fog, so the sea reaches the horizon. */}
        <mesh rotation-x={-Math.PI / 2} position-y={-waveHeight - 0.2}>
          <circleGeometry args={[SKY_RADIUS * 0.98, 32]} />
          <meshStandardMaterial color={farSea} roughness={0.6} />
        </mesh>
      </group>
      <directionalLight position={sunDir.clone().multiplyScalar(100)} color={p.sunLight} intensity={p.sunIntensity} />
      <LowPolySea
        size={seaSize}
        follow={follow}
        segments={seaDetail}
        waveHeight={waveHeight}
        deepColor={p.deep}
        shallowColor={p.shallow}
        foamColor={p.foam}
      />
      <Islands islands={islands} rocks={rocks} />
      {clouds && <Clouds color={p.cloud} field={cloudField} follow={follow} />}
      {jet && <Patrol fireEvery={fireEvery} guns={guns} />}
    </group>
  )
}

/** A big inverted sphere shaded from horizon to zenith, with a sun disc and a soft halo. Ignores fog. */
function Sky({ zenith, horizon, sun, sunDir }: { zenith: string; horizon: string; sun: string; sunDir: THREE.Vector3 }) {
  const geometry = useMemo(() => {
    const g = new THREE.SphereGeometry(SKY_RADIUS, 24, 12)
    const top = new THREE.Color(zenith)
    const low = new THREE.Color(horizon)
    const c = new THREE.Color()
    const pos = g.attributes.position
    const col = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const k = THREE.MathUtils.clamp(pos.getY(i) / SKY_RADIUS, 0, 1)
      c.copy(low).lerp(top, Math.pow(k, 0.55))
      col.set([c.r, c.g, c.b], i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  }, [zenith, horizon])
  useEffect(() => () => geometry.dispose(), [geometry])

  const sunPos = sunDir.clone().multiplyScalar(SKY_RADIUS * 0.9)
  return (
    <group>
      <mesh geometry={geometry} renderOrder={-1}>
        <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} toneMapped={false} depthWrite={false} />
      </mesh>
      <mesh position={sunPos} onUpdate={(m) => m.lookAt(0, 0, 0)}>
        <circleGeometry args={[16, 10]} />
        <meshBasicMaterial color={sun} fog={false} toneMapped={false} />
      </mesh>
      <mesh position={sunPos.clone().multiplyScalar(1.01)} onUpdate={(m) => m.lookAt(0, 0, 0)}>
        <circleGeometry args={[42, 10]} />
        <meshBasicMaterial color={sun} fog={false} toneMapped={false} transparent opacity={0.25} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  )
}

const SAND = '#e8d39b'
const GRASS = '#5a9e4b'
const GRASS_DARK = '#3f7f3c'
const ROCK = '#8b8f83'
const TRUNK = '#8a5a34'
const LEAF = '#3c9a46'

/** One island: a jittered lathe hill coloured by height, plus palms on the beach. */
function islandGeometry(seed: number, radius: number, height: number, palms: number, spire = false): THREE.BufferGeometry {
  const r = rand(seed)
  const profile = spire
    ? [[radius * 1.05, -3], [radius, 0.5], [radius * 0.78, 0.8], [radius * 0.55, height * 0.35], [radius * 0.35, height * 0.75], [radius * 0.12, height], [0, height * 1.02]]
    : [[radius * 1.05, -3], [radius, 0.5], [radius * 0.82, 0.85], [radius * 0.62, height * 0.35], [radius * 0.38, height * 0.8], [radius * 0.12, height], [0, height * 1.03]]
  const lathe = new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    11,
  )
  // Jitter by position, so the seam's duplicate vertices move together and the hill stays closed.
  const pos = lathe.attributes.position
  const offsets = new Map<string, [number, number, number]>()
  for (let i = 0; i < pos.count; i++) {
    // Rounded to whole numbers (and -0 folded into 0), so the two sides of the seam share a key.
    const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => Math.round(v * 1000) + 0).join()
    let o = offsets.get(key)
    if (!o) {
      const y = pos.getY(i)
      const amount = y < 1 ? 0.06 : 0.18
      o = [(r() - 0.5) * radius * amount, y > 1 ? (r() - 0.5) * height * 0.15 : 0, (r() - 0.5) * radius * amount]
      offsets.set(key, o)
    }
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2])
  }
  const hill = lathe.toNonIndexed()
  lathe.dispose()
  // Colour each face by its height: sand at the waterline, grass, then bare rock at the top.
  const hp = hill.attributes.position
  const col = new Float32Array(hp.count * 3)
  const c = new THREE.Color()
  for (let f = 0; f < hp.count; f += 3) {
    const y = (hp.getY(f) + hp.getY(f + 1) + hp.getY(f + 2)) / 3
    c.set(y < 1.1 ? SAND : y < height * (spire ? 0.45 : 0.7) ? (f % 2 ? GRASS : GRASS_DARK) : ROCK)
    for (let v = 0; v < 3; v++) col.set([c.r, c.g, c.b], (f + v) * 3)
  }
  hill.setAttribute('color', new THREE.BufferAttribute(col, 3))
  hill.deleteAttribute('uv')
  hill.deleteAttribute('normal')

  const parts: [THREE.BufferGeometry, string][] = []
  for (let i = 0; i < palms; i++) {
    const a = (i / palms) * Math.PI * 2 + r() * 0.6
    const d = radius * (0.72 + r() * 0.12)
    const tilt = 0.18 + r() * 0.2
    const h = 3 + r() * 1.5
    const base = move(Math.cos(a) * d, 0.7, Math.sin(a) * d).multiply(new THREE.Matrix4().makeRotationY(-a)).multiply(new THREE.Matrix4().makeRotationZ(-tilt))
    const trunk = new THREE.CylinderGeometry(0.14, 0.22, h, 5)
    trunk.translate(0, h / 2, 0)
    parts.push([at(trunk, base.clone()), TRUNK])
    for (let k = 0; k < 5; k++) {
      const leaf = new THREE.ConeGeometry(0.45, 2.2, 3)
      leaf.scale(1, 1, 0.25)
      leaf.translate(0, 1.1, 0)
      const m = base
        .clone()
        .multiply(move(0, h, 0))
        .multiply(new THREE.Matrix4().makeRotationY((k / 5) * Math.PI * 2 + r()))
        .multiply(new THREE.Matrix4().makeRotationX(1.25 + r() * 0.3))
      parts.push([at(leaf, m), LEAF])
    }
  }
  if (!parts.length) return hill
  const palmsGeo = mergeColored(parts)
  palmsGeo.deleteAttribute('normal')
  const all = new THREE.BufferGeometry()
  const merge = (name: string) => {
    const a = hill.attributes[name].array as Float32Array
    const b = palmsGeo.attributes[name].array as Float32Array
    const out = new Float32Array(a.length + b.length)
    out.set(a)
    out.set(b, a.length)
    all.setAttribute(name, new THREE.BufferAttribute(out, 3))
  }
  merge('position')
  merge('color')
  all.computeVertexNormals()
  hill.dispose()
  palmsGeo.dispose()
  return all
}

const ISLANDS: Island[] = [
  { seed: 3, x: -42, z: -34, radius: 15, height: 8, palms: 5 },
  { seed: 11, x: 52, z: 6, radius: 10, height: 5.5, palms: 3 },
  { seed: 19, x: -6, z: 58, radius: 7, height: 13, palms: 1, spire: true },
]
const ROCKS: Rock[] = [
  [20, -46, 2.2],
  [26, -50, 1.3],
  [-70, 18, 2.8],
  [8, 22, 1.2],
  [64, -30, 1.8],
]

const CLOUD_FIELD: CloudField = { count: 11, spread: 150, height: [30, 52] }

function Islands({ islands, rocks }: { islands: Island[]; rocks: Rock[] }) {
  const geometry = useMemo(() => {
    const parts = islands.map((i) => {
      const g = islandGeometry(i.seed, i.radius, i.height, i.palms, i.spire)
      g.translate(i.x, 0, i.z)
      return g
    })
    const rockParts = rocks.map(([x, z, s], i) => {
      const g = new THREE.IcosahedronGeometry(s, 0)
      g.scale(1, 0.8, 1.2)
      g.rotateY(i)
      g.translate(x, s * 0.25, z)
      return [g, ROCK] as [THREE.BufferGeometry, string]
    })
    const rockGeo = mergeColored(rockParts)
    const all = [...parts, rockGeo]
    const out = new THREE.BufferGeometry()
    for (const name of ['position', 'color']) {
      const arrays = all.map((g) => g.attributes[name].array as Float32Array)
      const total = new Float32Array(arrays.reduce((n, a) => n + a.length, 0))
      let o = 0
      for (const a of arrays) {
        total.set(a, o)
        o += a.length
      }
      out.setAttribute(name, new THREE.BufferAttribute(total, 3))
    }
    out.computeVertexNormals()
    all.forEach((g) => g.dispose())
    return out
  }, [islands, rocks])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={0.9} side={THREE.DoubleSide} />
    </mesh>
  )
}

/** Faceted cloud clusters drifting slowly across the sky, wrapping around at the edge. */
function Clouds({ color, field, follow }: { color: string; field: CloudField; follow?: RefObject<THREE.Vector3> }) {
  const { count, spread } = field
  const [low, high] = field.height
  const clouds = useMemo(() => {
    const r = rand(42)
    return Array.from({ length: count }, (_, i) => {
      const puffs = Array.from({ length: 4 + Math.floor(r() * 4) }, () => {
        const g = new THREE.IcosahedronGeometry(2.5 + r() * 3, 0)
        g.translate((r() - 0.5) * 12, (r() - 0.3) * 2.5, (r() - 0.5) * 6)
        return g
      })
      const geo = mergeColored(puffs.map((g) => [g, '#ffffff']))
      geo.scale(1, 0.7, 1)
      const a = (i / count) * Math.PI * 2 + r()
      const d = spread * (1 / 3 + r() * 0.6)
      return { geo, x: Math.cos(a) * d, y: low + r() * (high - low), z: Math.sin(a) * d, speed: 1 + r() * 1.5 }
    })
  }, [count, spread, low, high])
  useEffect(() => () => clouds.forEach((c) => c.geo.dispose()), [clouds])
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1, emissive: color, emissiveIntensity: 0.25 }), [color])
  useEffect(() => () => material.dispose(), [material])

  const group = useMemo(() => new THREE.Group(), [])
  useLayoutEffect(() => {
    const meshes = clouds.map((c) => {
      const m = new THREE.Mesh(c.geo, material)
      m.position.set(c.x, c.y, c.z)
      return m
    })
    group.add(...meshes)
    return () => {
      group.remove(...meshes)
    }
  }, [clouds, material, group])

  useFrame((_, dt) => {
    group.children.forEach((m, i) => {
      m.position.x += clouds[i].speed * Math.min(dt, 0.1)
      // Past the edge, come back in on the other side.
      const cx = follow?.current?.x ?? 0
      const cz = follow?.current?.z ?? 0
      m.position.x -= Math.round((m.position.x - cx) / (spread * 2)) * spread * 2
      m.position.z -= Math.round((m.position.z - cz) / (spread * 2)) * spread * 2
    })
  })
  return <primitive object={group} />
}

/** The strike jet circling the islands, banking into the turn, firing missiles and cannon bursts ahead. */
function Patrol({ fireEvery, guns }: { fireEvery: number; guns: boolean }) {
  const scene = useThree((s) => s.scene)
  const jet = useMemo(() => createStrikeJet({ reload: 0.8 }), [])
  const missiles = useMemo(() => createMissileSystem(scene, { scale: 1.2 }), [scene])
  const tracers = useMemo(() => createTracerSystem(scene, { length: 2 }), [scene])
  useEffect(
    () => () => {
      jet.dispose()
      missiles.dispose()
      tracers.dispose()
    },
    [jet, missiles, tracers],
  )

  const s = useMemo(
    () => ({
      holder: new THREE.Group(),
      now: new THREE.Vector3(),
      ahead: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      p: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      lastMissile: 0,
      lastShot: 0,
    }),
    [],
  )
  useLayoutEffect(() => {
    s.holder.add(jet.group)
    return () => {
      s.holder.remove(jet.group)
    }
  }, [s, jet])

  const RADIUS = 42
  const ANGULAR = 0.28
  const path = (t: number, out: THREE.Vector3) =>
    out.set(Math.cos(t * ANGULAR) * RADIUS, 16 + Math.sin(t * 0.6) * 2.5, Math.sin(t * ANGULAR) * RADIUS * 0.8)

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime
    const dt = Math.min(delta, 0.1)
    path(t, s.now)
    path(t + 0.05, s.ahead)
    s.vel.subVectors(s.ahead, s.now).divideScalar(0.05)
    s.holder.position.copy(s.now)
    s.holder.lookAt(s.p.copy(s.now).multiplyScalar(2).sub(s.ahead)) // nose (-Z) along the path
    jet.group.rotation.z = -0.45 // bank into the turn
    jet.update(t, 1.2)

    if (fireEvery > 0 && t - s.lastMissile >= fireEvery && jet.fire(t)) {
      s.lastMissile = t
      missiles.launch(t, jet.muzzle.getWorldPosition(s.p), jet.muzzle.getWorldQuaternion(s.q), s.vel)
    }
    if (guns && t % 2.2 < 0.5 && t - s.lastShot > 0.07) {
      s.lastShot = t
      tracers.fire(t, jet.gun.getWorldPosition(s.p), jet.gun.getWorldQuaternion(s.q), s.vel)
    }
    missiles.update(t, dt)
    tracers.update(t, dt)
  })

  return <primitive object={s.holder} />
}
