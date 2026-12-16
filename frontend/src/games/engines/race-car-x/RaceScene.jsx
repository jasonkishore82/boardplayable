import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import Circuit from './circuit/Circuit.jsx'
import { N, TRACK as T, groundAt } from './circuit/track.js'
import { readout, stepRace } from './race.js'

// The race on the circuit: steps the race (race.js) every frame with the player's controls, moves the camera, and
// reports what the screen should show a few times a second.

const SUB = 1 / 240 // physics step (s)

// The camera. chase: behind and above your car. hood: on the bonnet. tv: the trackside cameras, cutting from one to
// the next as you go round, each panning with you (from the circuit's own trackside view).
function Director({ race, input, view, paused, onHud }) {
  const camera = useThree((s) => s.camera)
  const cams = useMemo(() => {
    const list = []
    const p = {}
    for (let i = 20; i < N; i += 62) {
      const pit = T.pitZone(i)
      T.sample(i, pit ? -(T.bR[i] + 3.5) : T.bL[i] + 8, p)
      list.push(new THREE.Vector3(p.x, groundAt(p.x, p.z).y + (pit ? 8 : 6), p.z))
    }
    return list
  }, [])
  const st = useRef({ fresh: true, cam: -1, look: new THREE.Vector3(), want: new THREE.Vector3(), acc: 0, hud: 0 })
  useEffect(() => {
    st.current.fresh = true
    st.current.cam = -1
    camera.fov = view === 'hood' ? 70 : view === 'tv' ? 22 : 60
    camera.near = view === 'hood' ? 0.1 : 0.5
    camera.updateProjectionMatrix()
  }, [view, camera])

  useFrame((_, delta) => {
    const R = race.current
    if (!R) return
    const s = st.current
    const dt = Math.min(delta, 0.1)
    if (!paused) {
      s.acc += dt
      while (s.acc >= SUB) {
        stepRace(R, input.current, SUB)
        s.acc -= SUB
      }
    }
    // the camera
    const p = R.player
    const dx = Math.cos(p.a)
    const dz = Math.sin(p.a)
    const ease = s.fresh ? 1 : 1 - Math.exp(-dt * 7)
    if (view === 'chase') {
      s.want.set(p.x - dx * 9, 3.3, p.z - dz * 9)
      camera.position.lerp(s.want, ease)
      s.want.set(p.x + dx * 10, 1.1, p.z + dz * 10)
      s.look.lerp(s.want, ease)
    } else if (view === 'hood') {
      camera.position.set(p.x + dx * 0.6, 1.25, p.z + dz * 0.6)
      s.look.set(p.x + dx * 30, 0.9, p.z + dz * 30)
    } else {
      // the camera nearest to where you're heading, with some stickiness
      const ahead = s.want.set(p.x + dx * 30, 0, p.z + dz * 30)
      let best = s.cam
      let bd = best < 0 ? Infinity : cams[best].distanceTo(ahead) * 0.8
      cams.forEach((c, i) => {
        const d = c.distanceTo(ahead)
        if (d < bd) (bd = d), (best = i)
      })
      if (best !== s.cam) (s.cam = best), (s.fresh = true)
      camera.position.copy(cams[best])
      s.want.set(p.x, 0.8, p.z)
      s.look.lerp(s.want, s.fresh ? 1 : ease)
    }
    camera.lookAt(s.look)
    s.fresh = false
    // the screen's numbers, ten times a second
    if ((s.hud += dt) > 0.1) {
      s.hud = 0
      onHud(readout(R))
    }
  })
  return null
}

/**
 * race: a ref holding the race (createRace). input: a ref of { throttle, brake, steer }. view: 'chase' | 'hood' |
 * 'tv'. paused stops the clock. onHud gets readout(race) ten times a second.
 */
export default function RaceScene({ race, input, view = 'chase', paused = false, onHud, trees = 0.8 }) {
  return (
    <Canvas shadows dpr={[1, 1.5]} camera={{ position: [150, 150, 250], fov: 60, near: 0.5, far: 20000 }} gl={{ antialias: false, toneMapping: THREE.ACESFilmicToneMapping }}>
      <Circuit race={race} trees={trees} />
      <Director race={race} input={input} view={view} paused={paused} onHud={onHud} />
      <EffectComposer disableNormalPass multisampling={0}>
        <Bloom luminanceThreshold={1.05} luminanceSmoothing={0.3} intensity={0.45} mipmapBlur />
        <Vignette eskil={false} offset={0.2} darkness={0.42} />
        <SMAA />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </Canvas>
  )
}
