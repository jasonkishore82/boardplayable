import { useCallback, useEffect, useRef, type PointerEvent, type RefObject } from 'react'
import type { Controls } from './battle'

// Keyboard, mouse and touch, turned into one set of controls. The mouse works like a stick: the further the pointer is
// from the middle of the screen, the harder the jet turns. The keyboard takes over while an arrow or WASD key is down.
// On a touch screen, the first finger on the sky becomes the stick, centred where it landed. A linked phone's tilt
// (controllers/dogfight.html) comes before the mouse, for as long as it keeps arriving.

const KEYS: Record<string, [axis: 'x' | 'y', value: number]> = {
  KeyA: ['x', -1],
  ArrowLeft: ['x', -1],
  KeyD: ['x', 1],
  ArrowRight: ['x', 1],
  KeyW: ['y', 1],
  ArrowUp: ['y', 1],
  KeyS: ['y', -1],
  ArrowDown: ['y', -1],
}
const DEAD = 0.08
const TOUCH_REACH = 80
/** A phone silent for this long (ms) has let go of the stick and its buttons. */
const PHONE_QUIET = 400

const curve = (v: number) => {
  const a = Math.abs(v)
  return a < DEAD ? 0 : Math.sign(v) * Math.min(1, (a - DEAD) / (1 - DEAD)) ** 1.35
}

/** The phone page has its own dead zone; this only softens small leans, for aiming. */
const soften = (v: number) => Math.sign(v) * Math.min(1, Math.abs(v)) ** 1.35

export function useControls(active: boolean, stage: RefObject<HTMLElement | null>) {
  const controls = useRef<Controls>({ x: 0, y: 0, fire: false, boost: false, missile: false })
  const held = useRef(new Set<string>())
  const pointer = useRef({ x: 0, y: 0 })
  const stick = useRef<{ id: number; x: number; y: number } | null>(null)

  const phone = useRef<{ x: number; y: number } | null>(null)
  const phoneTimer = useRef<number | undefined>(undefined)

  const refresh = useCallback(() => {
    const keys = held.current
    let x = 0
    let y = 0
    for (const k of keys) {
      const axis = KEYS[k]
      if (axis?.[0] === 'x') x += axis[1]
      else if (axis) y += axis[1]
    }
    const steering = [...keys].some((k) => k in KEYS)
    const hand = phone.current ?? pointer.current
    const c = controls.current
    c.x = steering ? Math.max(-1, Math.min(1, x)) : hand.x
    c.y = steering ? Math.max(-1, Math.min(1, y)) : hand.y
    c.fire = keys.has('Space') || keys.has('mouse') || keys.has('fire') || keys.has('phone-fire')
    c.boost = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('boost') || keys.has('phone-boost')
  }, [])

  /** Hold or let go of a control: a key code, or 'mouse', 'fire', 'boost', 'phone-fire' or 'phone-boost' for the
   *  pointer, the on-screen buttons and the phone's. */
  const hold = useCallback(
    (key: string, on: boolean) => {
      if (on) held.current.add(key)
      else held.current.delete(key)
      refresh()
    },
    [refresh],
  )
  const missile = useCallback(() => {
    controls.current.missile = true
  }, [])

  const dropPhone = useCallback(() => {
    window.clearTimeout(phoneTimer.current)
    phone.current = null
    held.current.delete('phone-fire')
    held.current.delete('phone-boost')
    refresh()
  }, [refresh])
  /** Tilt from a linked phone, each axis -1..1. */
  const steerPhone = useCallback(
    (x: number, y: number) => {
      phone.current = { x: soften(x), y: soften(y) }
      refresh()
      window.clearTimeout(phoneTimer.current)
      phoneTimer.current = window.setTimeout(dropPhone, PHONE_QUIET)
    },
    [refresh, dropPhone],
  )
  useEffect(() => dropPhone, [dropPhone])

  const release = useCallback(() => {
    dropPhone()
    held.current.clear()
    pointer.current = { x: 0, y: 0 }
    stick.current = null
    controls.current.missile = false
    refresh()
  }, [refresh, dropPhone])

  useEffect(() => {
    if (!active) {
      release()
      return
    }
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code in KEYS || e.code === 'Space' || e.code.startsWith('Shift')) {
        e.preventDefault() // no scrolling, and Space must not press a focused button
        hold(e.code, true)
      } else if ((e.code === 'KeyE' || e.code === 'KeyX') && !e.repeat) missile()
    }
    const up = (e: KeyboardEvent) => hold(e.code, false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
    }
  }, [active, hold, missile, release])

  const steerTo = (x: number, y: number) => {
    pointer.current = { x: curve(x), y: curve(y) }
    refresh()
  }

  /** Pointer handlers for the sky itself. */
  const sky = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (!active) return
      if (e.pointerType === 'mouse') {
        e.currentTarget.setPointerCapture(e.pointerId)
        if (e.button === 0) hold('mouse', true)
        else if (e.button === 2) missile()
      } else if (!stick.current) {
        e.currentTarget.setPointerCapture(e.pointerId)
        stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
      }
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (!active) return
      if (e.pointerType === 'mouse') {
        // Pressing a second mouse button while the first is down arrives as a move, not another pointerdown.
        if (e.button === 2 && e.buttons & 2) missile()
        if (e.button === 0) hold('mouse', !!(e.buttons & 1))
        const box = (stage.current ?? e.currentTarget).getBoundingClientRect()
        const reach = Math.min(box.width, box.height) * 0.42
        steerTo((e.clientX - box.left - box.width / 2) / reach, -(e.clientY - box.top - box.height / 2) / reach)
      } else if (stick.current?.id === e.pointerId) {
        steerTo((e.clientX - stick.current.x) / TOUCH_REACH, -(e.clientY - stick.current.y) / TOUCH_REACH)
      }
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      if (e.pointerType === 'mouse') hold('mouse', !!(e.buttons & 1))
      else if (stick.current?.id === e.pointerId) {
        stick.current = null
        steerTo(0, 0)
      }
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      if (e.pointerType === 'mouse') hold('mouse', false)
      else if (stick.current?.id === e.pointerId) {
        stick.current = null
        steerTo(0, 0)
      }
    },
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  }

  return { controls, hold, missile, steerPhone, sky }
}
