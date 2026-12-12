import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { SeaScene, type CloudField, type TimeOfDay } from '../../../features/assets/models/SeaScene'
import { Battle, ISLANDS, ROCKS, type BattleEvent, type Controls, type Hud } from './battle'
import { drawOverlay } from './overlay'

// The 3D side of the dogfight: the sea scene, kept around the player as they fly, the battle on top of it, and the
// camera behind the jet. Inputs come in through `controls`; what the screen shows goes out through `onHud`.

const FOG: [number, number] = [80, 350]
const CLOUDS: CloudField = { count: 22, spread: 340, height: [58, 105] }

type Props = {
  controls: RefObject<Controls>
  paused: RefObject<boolean>
  battleRef: RefObject<Battle | null>
  overlayRef: RefObject<HTMLCanvasElement | null>
  timeOfDay: TimeOfDay
  onHud: (hud: Hud) => void
  onEvent: (e: BattleEvent) => void
}

export default function DogfightScene(props: Props) {
  const follow = useRef(new THREE.Vector3())
  return (
    <Canvas dpr={[1, 1.75]} camera={{ fov: 60, near: 0.5, far: 1000, position: [20, 48, 140] }}>
      <hemisphereLight args={['#e6f6ff', '#0b2a4a', 0.8]} />
      <directionalLight position={[10, 20, 8]} intensity={1.6} />
      <SeaScene
        timeOfDay={props.timeOfDay}
        jet={false}
        seaSize={420}
        seaDetail={76}
        waveHeight={1.1}
        fog={FOG}
        islands={ISLANDS}
        rocks={ROCKS}
        cloudField={CLOUDS}
        follow={follow}
      />
      <Flight {...props} follow={follow} />
    </Canvas>
  )
}

function Flight({ controls, paused, battleRef, overlayRef, onHud, onEvent, follow }: Props & { follow: RefObject<THREE.Vector3> }) {
  const scene = useThree((s) => s.scene)
  const callbacks = useRef({ onHud, onEvent })
  callbacks.current = { onHud, onEvent }

  useEffect(() => {
    const battle = new Battle((e) => callbacks.current.onEvent(e))
    battleRef.current = battle
    scene.add(battle.root)
    callbacks.current.onHud(battle.hud())
    return () => {
      scene.remove(battle.root)
      battle.dispose()
      battleRef.current = null
    }
  }, [scene, battleRef])

  const shown = useRef('')
  const cam = useRef({ eye: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), phase: '' })

  useFrame(({ camera, size }, delta) => {
    const battle = battleRef.current
    if (!battle) return
    const dt = paused.current ? 0 : Math.min(delta, 0.05)
    if (dt) {
      battle.update(dt, controls.current)
      controls.current.missile = false // one press, one missile
    }
    follow.current.copy(battle.pos)
    if (dt || cam.current.phase !== battle.phase) moveCamera(camera as THREE.PerspectiveCamera, battle, dt, size.width / size.height)
    if (overlayRef.current) drawOverlay(overlayRef.current, camera, battle)

    // Tell React only when something it shows has changed.
    const hud = battle.hud()
    const key = JSON.stringify(hud)
    if (key !== shown.current) {
      shown.current = key
      callbacks.current.onHud(hud)
    }
  })

  function moveCamera(camera: THREE.PerspectiveCamera, b: Battle, dt: number, aspect: number) {
    const c = cam.current
    const cut = c.phase !== b.phase && b.phase !== 'over'
    c.phase = b.phase
    let fov = 60
    if (b.phase === 'menu') {
      // Circle the jet, keeping it to the right of the menu card on wide screens.
      const a = b.time * 0.18 + 0.6 - b.yaw
      c.eye.set(Math.sin(a) * 19, 5, Math.cos(a) * 19).add(b.pos)
      c.look.copy(b.pos)
      c.up.set(0, 1, 0)
      if (aspect > 1.2) {
        c.look.x -= Math.cos(a) * 6
        c.look.z += Math.sin(a) * 6
      }
    } else if (b.phase === 'flying') {
      const eye = v1.copy(b.forward).multiplyScalar(-17).add(b.pos)
      eye.y += 5.2
      const look = v2.copy(b.forward).multiplyScalar(45).add(b.pos)
      look.y += 2.5
      // Follow the jet's movement exactly and its turning loosely, so the view is steady but the jet still leans in it.
      if (cut) {
        c.eye.copy(eye)
        c.look.copy(look)
      } else {
        c.eye.addScaledVector(b.vel, dt).lerp(eye, 1 - Math.exp(-6 * dt))
        c.look.addScaledVector(b.vel, dt).lerp(look, 1 - Math.exp(-10 * dt))
      }
      c.eye.y = Math.max(c.eye.y, 3.5)
      c.up.set(Math.sin(-b.bank * 0.22), 1, 0).applyAxisAngle(Y, b.yaw)
      fov = b.boosting ? 72 : 60
    }
    camera.position.copy(c.eye)
    camera.up.copy(c.up).normalize()
    // A short shake when hit, and a longer one when shot down.
    const shake = Math.max(0, 1 - (b.time - b.hurtAt) / (b.phase === 'over' ? 0.9 : 0.3)) * (b.phase === 'over' ? 1.6 : 0.5)
    if (shake > 0 && b.phase !== 'menu') {
      camera.position.x += Math.sin(b.time * 91) * shake
      camera.position.y += Math.sin(b.time * 73) * shake
    }
    camera.lookAt(c.look)
    const next = THREE.MathUtils.lerp(camera.fov, fov, cut ? 1 : 1 - Math.exp(-4 * dt))
    if (Math.abs(next - camera.fov) > 0.01) {
      camera.fov = next
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()
  }

  return null
}

const Y = new THREE.Vector3(0, 1, 0)
const v1 = new THREE.Vector3()
const v2 = new THREE.Vector3()
