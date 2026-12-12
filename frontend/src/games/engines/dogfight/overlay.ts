import * as THREE from 'three'
import { LOCK_TIME, type Battle } from './battle'

// The combat display, drawn each frame on a 2D canvas over the 3D view: the gun sight, a box on every enemy in view,
// the missile lock closing on its target, arrows at the edge of the screen for enemies out of view, and the radar.

const LINE = 'rgba(235, 246, 255, 0.92)'
const SHADE = 'rgba(8, 18, 34, 0.45)'
const FOE = '#ff8a3c'
const LOCK = '#ff3b3b'
const RADAR_RANGE = 380

const v = new THREE.Vector3()

/** Screen position of a world point. `behind` when it is at the camera's back. */
function project(p: THREE.Vector3, camera: THREE.Camera, w: number, h: number) {
  const z = v.copy(p).applyMatrix4(camera.matrixWorldInverse).z
  v.copy(p).project(camera)
  return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, behind: z > 0 }
}

export function drawOverlay(canvas: HTMLCanvasElement, camera: THREE.Camera, battle: Battle) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  if (battle.phase !== 'flying') return
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  /** Stroke the current path twice, a dark edge under the colour, so it shows on bright sky and dark sea alike. */
  const stroke = (colour: string, width = 2) => {
    ctx.strokeStyle = SHADE
    ctx.lineWidth = width + 2.5
    ctx.stroke()
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.stroke()
  }
  const corners = (x: number, y: number, r: number, arm: number) => {
    ctx.beginPath()
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.moveTo(x + sx * r, y + sy * (r - arm))
      ctx.lineTo(x + sx * r, y + sy * r)
      ctx.lineTo(x + sx * (r - arm), y + sy * r)
    }
  }

  for (const f of battle.foes) {
    const s = project(f.pos, camera, w, h)
    const dist = f.pos.distanceTo(battle.pos)
    const isTarget = f === battle.target
    const seen = !s.behind && s.x > 24 && s.x < w - 24 && s.y > 24 && s.y < h - 24
    if (seen) {
      const r = Math.min(60, Math.max(11, (f.kind === 'drone' ? 1500 : 2600) / dist))
      corners(s.x, s.y, r, r * 0.45)
      stroke(isTarget && battle.locked ? LOCK : FOE, 2)
      if (isTarget) {
        // A diamond shrinks onto the target while the lock builds.
        const k = Math.min(1, battle.lockHeld / LOCK_TIME)
        const d = r * (1.5 + (1 - k) * 2.2)
        ctx.beginPath()
        ctx.moveTo(s.x, s.y - d)
        ctx.lineTo(s.x + d, s.y)
        ctx.lineTo(s.x, s.y + d)
        ctx.lineTo(s.x - d, s.y)
        ctx.closePath()
        stroke(battle.locked ? LOCK : LINE, battle.locked ? 2.5 : 1.5)
        ctx.font = '700 12px "Fira Sans", sans-serif'
        ctx.textAlign = 'center'
        ctx.lineWidth = 3
        ctx.strokeStyle = SHADE
        const label = battle.locked ? `LOCK ${Math.round(dist)} m` : `${Math.round(dist)} m`
        ctx.strokeText(label, s.x, s.y + d + 16)
        ctx.fillStyle = battle.locked ? '#ffd9d9' : LINE
        ctx.fillText(label, s.x, s.y + d + 16)
      }
    } else {
      // Out of view: an arrow on an oval round the middle, pointing the way to turn.
      let dx = s.x - w / 2
      let dy = s.y - h / 2
      if (s.behind) {
        dx = -dx
        dy = -dy
      }
      const a = Math.atan2(dy, dx)
      const x = w / 2 + Math.cos(a) * Math.min(w * 0.4, h * 0.62)
      const y = h / 2 + Math.sin(a) * h * 0.36
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(a)
      ctx.beginPath()
      ctx.moveTo(12, 0)
      ctx.lineTo(-6, -8)
      ctx.lineTo(-6, 8)
      ctx.closePath()
      ctx.globalAlpha = dist < 120 ? 1 : 0.65
      stroke(FOE, 1)
      ctx.fillStyle = FOE
      ctx.fill()
      ctx.restore()
    }
  }

  // Gun sight: where the nose points. It ticks outward when a round lands.
  const sight = project(v.copy(battle.forward).multiplyScalar(160).add(battle.pos).clone(), camera, w, h)
  const hit = Math.max(0, 1 - (battle.time - battle.hitAt) / 0.18)
  ctx.beginPath()
  ctx.arc(sight.x, sight.y, 17, 0, Math.PI * 2)
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.moveTo(sight.x + x * 11, sight.y + y * 11)
    ctx.lineTo(sight.x + x * 24, sight.y + y * 24)
  }
  stroke(LINE, 1.8)
  if (hit) {
    ctx.beginPath()
    for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      ctx.moveTo(sight.x + x * 22, sight.y + y * 22)
      ctx.lineTo(sight.x + x * 31, sight.y + y * 31)
    }
    ctx.globalAlpha = hit
    stroke('#ffffff', 3)
    ctx.globalAlpha = 1
  }

  drawRadar(ctx, w, battle)
}

/** A round map with the player in the middle, facing up. */
function drawRadar(ctx: CanvasRenderingContext2D, w: number, battle: Battle) {
  const r = w < 640 ? 42 : 62
  const cx = w - r - 18
  const cy = 76 + r
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(8, 20, 38, 0.55)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, r / 2, 0, Math.PI * 2)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
  ctx.stroke()

  const sin = Math.sin(battle.yaw)
  const cos = Math.cos(battle.yaw)
  for (const f of battle.foes) {
    const dx = f.pos.x - battle.pos.x
    const dz = f.pos.z - battle.pos.z
    let x = (dx * cos - dz * sin) / RADAR_RANGE
    let y = (dx * sin + dz * cos) / RADAR_RANGE
    const out = Math.hypot(x, y)
    if (out > 0.92) {
      x *= 0.92 / out
      y *= 0.92 / out
    }
    ctx.beginPath()
    ctx.arc(cx + x * r, cy + y * r, f.kind === 'fighter' ? 4.2 : 2.8, 0, Math.PI * 2)
    ctx.fillStyle = f === battle.target && battle.locked ? LOCK : FOE
    ctx.fill()
  }
  ctx.beginPath()
  ctx.moveTo(cx, cy - 6)
  ctx.lineTo(cx + 4.5, cy + 5)
  ctx.lineTo(cx - 4.5, cy + 5)
  ctx.closePath()
  ctx.fillStyle = '#ffffff'
  ctx.fill()
}
