import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { PhonePanel } from '../../controller/PhonePanel'
import { usePhoneController, type ControllerHandlers } from '../../controller/usePhoneController'
import { BackArrow } from '../../room/BackArrow'
import type { GameEngineProps } from '../../registry'
import { DIFFICULTY, TEAM_COLORS, createRace, resetPlayer, type Difficulty } from './race'
import RaceScene, { type Race, type RaceInput, type RaceView, type Readout } from './RaceScene'
import styles from './RaceCarX.module.css'

// Race Car X: you against up to eleven computer cars on a low-poly circuit (the circuit and its venue are from the
// dimensions-ui RacingCircuitModel). Pick your car's colour, the laps, the field and how quick they are; then wait
// for the lights. Arrow keys or WASD to drive, the pedals on a touch screen, or a phone held like a steering wheel
// (controllers/race-car-x.html, through the dev server's relay and the QR code on the menu).

const VIEWS: { id: RaceView; name: string }[] = [
  { id: 'chase', name: 'Chase' },
  { id: 'hood', name: 'Bonnet' },
  { id: 'tv', name: 'TV' },
]
const PAINT = [...TEAM_COLORS, '#f4f2ee', '#1c1d22', '#ff4fa0', '#38c6d9']
const LAPS = [1, 3, 5]
const FIELDS = [3, 7, 11]
const SETUP_KEY = 'bp-race-car-x'

type Setup = { color: string; laps: number; opponents: number; difficulty: Difficulty }
const DEFAULT: Setup = { color: '#e23b2e', laps: 3, opponents: 7, difficulty: 'medium' }

function loadSetup(): Setup {
  try {
    const s = JSON.parse(localStorage.getItem(SETUP_KEY) || 'null') as Partial<Setup> | null
    if (!s) return DEFAULT
    return {
      color: typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : DEFAULT.color,
      laps: LAPS.includes(s.laps as number) ? (s.laps as number) : DEFAULT.laps,
      opponents: FIELDS.includes(s.opponents as number) ? (s.opponents as number) : DEFAULT.opponents,
      difficulty: s.difficulty && s.difficulty in DIFFICULTY ? s.difficulty : DEFAULT.difficulty,
    }
  } catch {
    return DEFAULT
  }
}

function saveSetup(s: Setup) {
  try {
    localStorage.setItem(SETUP_KEY, JSON.stringify(s))
  } catch {
    /* storage unavailable */
  }
}

/** 83.456 -> "1:23.456" */
function clock(t: number | null) {
  if (t === null || !Number.isFinite(t)) return '–'
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return `${m}:${s.toFixed(3).padStart(6, '0')}`
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

// the race's insides, for the few things the screen does to it directly (paint, reset)
type RaceState = { player: { color: string }; paintDirty: boolean }
const inside = (r: Race) => r as unknown as RaceState

export default function RaceCarX(_: GameEngineProps) {
  const [setup, setSetup] = useState<Setup>(loadSetup)
  const [phase, setPhase] = useState<'menu' | 'race'>('menu')
  const [paused, setPaused] = useState(false)
  const [view, setView] = useState<RaceView>('chase')
  const [hud, setHud] = useState<Readout | null>(null)
  const race = useRef<Race | null>(null)
  const input = useRef<RaceInput>({ throttle: 0, brake: 0, steer: 0 })
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

  // On the menu the cars wait on the grid behind it, in the field and colours chosen.
  useEffect(() => {
    if (phase !== 'menu') return
    race.current = createRace({ laps: setup.laps, opponents: setup.opponents, difficulty: setup.difficulty, color: setup.color })
    // (setup.color is left out on purpose: a new colour repaints the waiting car instead of rebuilding the grid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, setup.laps, setup.opponents, setup.difficulty])
  useEffect(() => {
    const r = race.current
    if (!r) return
    inside(r).player.color = setup.color
    inside(r).paintDirty = true
  }, [setup.color])

  const choose = (patch: Partial<Setup>) =>
    setSetup((s) => {
      const next = { ...s, ...patch }
      saveSetup(next)
      return next
    })

  const start = useCallback(() => {
    race.current = createRace({ laps: setup.laps, opponents: setup.opponents, difficulty: setup.difficulty, color: setup.color })
    input.current = { throttle: 0, brake: 0, steer: 0 }
    setHud(null)
    setPaused(false)
    setPhase('race')
  }, [setup])

  const toMenu = useCallback(() => {
    setPhase('menu')
    setPaused(false)
    setHud(null)
  }, [])

  // ---- the phone, held like a steering wheel: x is the wheel (+ right), y the pedals (+1 gas, -1 brake)
  const phoneHandlers = useRef<ControllerHandlers>({})
  const ctrl = usePhoneController('race-car-x', phoneHandlers)
  phoneHandlers.current = {
    onTilt: (x, y) => {
      const i = input.current
      i.steer = -x
      i.throttle = y > 0 ? 1 : 0
      i.brake = y < 0 ? 1 : 0
    },
    onAction: (action) => {
      if (action === 'primary') {
        if (phase === 'menu' || hud?.phase === 'finished') start()
        else setPaused((p) => !p)
      } else if (action === 'view') setView((v) => VIEWS[(VIEWS.findIndex((x) => x.id === v) + 1) % VIEWS.length].id)
      else if (action === 'reset' && race.current) resetPlayer(race.current)
      else if (action === 'menu') toMenu()
    },
  }
  // a phone that stops sending lets go of the wheel and the pedals
  useEffect(() => {
    if (!ctrl.ready) input.current = { throttle: 0, brake: 0, steer: 0 }
  }, [ctrl.ready])
  // the wheel is straight however the phone is held when the race starts (once: ctrl is a new object every render,
  // so it mustn't be a dependency here, or the phone would re-centre ten times a second and never steer)
  const send = ctrl.send
  useEffect(() => {
    if (phase === 'race') send({ type: 'calibrate' })
  }, [phase, send])
  // what the phone shows, and a buzz when the lights go out and at the flag
  const lastPhase = useRef<string | null>(null)
  const phones = ctrl.phones
  useEffect(() => {
    if (!phones) return
    const mode = phase === 'menu' ? 'menu' : (hud?.phase ?? 'grid')
    send({ type: 'state', mode, paused, pos: hud?.position, cars: hud?.cars, lap: hud?.lap, laps: hud?.laps, speed: hud?.speed ?? 0 })
    if (lastPhase.current === 'grid' && mode === 'racing') send({ type: 'haptic', pattern: 'tap' })
    if (lastPhase.current === 'racing' && mode === 'finished') send({ type: 'haptic', pattern: hud?.position === 1 ? 'triple' : 'double' })
    lastPhase.current = mode
  }, [phase, paused, hud, phones, send])

  // ---- keyboard: arrows or WASD drive; V view, R back on track, P pause, M menu
  useEffect(() => {
    const held = new Set<string>()
    const apply = () => {
      const i = input.current
      i.throttle = held.has('ArrowUp') || held.has('KeyW') ? 1 : 0
      i.brake = held.has('ArrowDown') || held.has('KeyS') || held.has('Space') ? 1 : 0
      i.steer = (held.has('ArrowLeft') || held.has('KeyA') ? 1 : 0) - (held.has('ArrowRight') || held.has('KeyD') ? 1 : 0)
    }
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault()
      if (phase === 'menu') {
        if (e.code === 'Enter') start()
        return
      }
      held.add(e.code)
      apply()
      if (e.repeat) return
      if (e.code === 'KeyV') setView((v) => VIEWS[(VIEWS.findIndex((x) => x.id === v) + 1) % VIEWS.length].id)
      else if (e.code === 'KeyR' && race.current) resetPlayer(race.current)
      else if (e.code === 'KeyP' || e.code === 'Escape') setPaused((p) => !p)
      else if (e.code === 'KeyM') toMenu()
    }
    const up = (e: KeyboardEvent) => {
      held.delete(e.code)
      apply()
    }
    const blur = () => {
      held.clear()
      apply()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [phase, start, toMenu])

  // ---- touch: pedals and steering buttons, held down
  const pedal = (key: keyof RaceInput, value: number) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      input.current[key] = value
    },
    onPointerUp: () => (input.current[key] = 0),
    onPointerCancel: () => (input.current[key] = 0),
  })

  const finished = hud?.phase === 'finished'
  const me = hud?.standings.find((s) => s.you)
  const winner = hud?.standings[0]

  return createPortal(
    <div className={styles.app}>
      <div className={styles.stage}>
        <RaceScene race={race} input={input} view={phase === 'menu' ? 'chase' : view} paused={phase === 'menu' || paused} onHud={setHud} />
      </div>

      {phase === 'menu' && (
        <div className={styles.menu}>
          <Link to="/games" className={styles.leave}>
            <BackArrow /> Games
          </Link>
          <div className={styles.panel}>
            <h1 className={styles.title}>
              Race Car <span>X</span>
            </h1>
            <p className={styles.tag}>You start from the back of the grid. Wait for the five red lights to go out, then race.</p>

            <p className={styles.label}>Your car</p>
            <div className={styles.paints} role="radiogroup" aria-label="Car colour">
              {PAINT.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={setup.color === c} aria-label={c} className={styles.paint} style={{ background: c }} onClick={() => choose({ color: c })} />
              ))}
              <label className={styles.custom} title="Any colour">
                <input type="color" value={setup.color} onChange={(e) => choose({ color: e.target.value })} aria-label="Pick any colour" />
                <span style={{ background: setup.color }}>+</span>
              </label>
            </div>

            <div className={styles.grid3}>
              <div>
                <p className={styles.label}>Laps</p>
                <div className={styles.choices}>
                  {LAPS.map((n) => (
                    <button key={n} type="button" aria-pressed={setup.laps === n} onClick={() => choose({ laps: n })}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className={styles.label}>Opponents</p>
                <div className={styles.choices}>
                  {FIELDS.map((n) => (
                    <button key={n} type="button" aria-pressed={setup.opponents === n} onClick={() => choose({ opponents: n })}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <p className={styles.label}>Their pace</p>
            <div className={styles.choices}>
              {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
                <button key={d} type="button" aria-pressed={setup.difficulty === d} onClick={() => choose({ difficulty: d })}>
                  {DIFFICULTY[d].name}
                </button>
              ))}
            </div>

            <button type="button" className={styles.go} onClick={start}>
              Start the race
            </button>
            <p className={styles.keys}>{touch ? 'Hold the pedals and the arrows on screen to drive.' : '↑ ↓ ← → or W A S D to drive · V camera · R back on track · P pause · M menu'}</p>
            {!touch && (
              <PhonePanel
                ctrl={ctrl}
                gameName="Race Car X"
                linked={
                  <>
                    Phone linked. Hold it sideways like a steering wheel, then press <b>Start</b> on your phone.
                  </>
                }
              />
            )}
          </div>
        </div>
      )}

      {phase === 'race' && hud && (
        <>
          <div className={styles.board} aria-live="polite">
            <div className={styles.pos}>
              <b>{hud.position}</b>
              <small>/{hud.cars}</small>
            </div>
            <div className={styles.lines}>
              <span>
                Lap <b>{hud.lap}</b>/{hud.laps}
              </span>
              <span>{clock(hud.lapTime)}</span>
              <span>Best {clock(hud.best)}</span>
            </div>
          </div>

          <div className={styles.corner}>
            <div className={styles.views} role="group" aria-label="Camera">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)}>
                  {v.name}
                </button>
              ))}
            </div>
            <button type="button" className={styles.round} onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>
              {paused ? '▶' : '❚❚'}
            </button>
          </div>

          <div className={styles.speedo}>
            <b>{hud.speed}</b>
            <small>km/h</small>
          </div>

          {hud.phase === 'grid' && (
            <div className={styles.lights} aria-label={`${hud.lights} of 5 lights on`}>
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} data-on={i < hud.lights ? '' : undefined} />
              ))}
            </div>
          )}
          {hud.phase === 'racing' && hud.time < 1.6 && <div className={styles.flash}>GO!</div>}
          {hud.phase === 'racing' && hud.surface !== 'road' && <div className={styles.warn}>{hud.surface === 'gravel' ? 'In the gravel' : 'On the grass'}</div>}

          {touch && !finished && (
            <div className={styles.touch}>
              <div className={styles.pad}>
                <button type="button" aria-label="Steer left" {...pedal('steer', 1)}>
                  ◀
                </button>
                <button type="button" aria-label="Steer right" {...pedal('steer', -1)}>
                  ▶
                </button>
              </div>
              <div className={styles.pad}>
                <button type="button" className={styles.brake} aria-label="Brake" {...pedal('brake', 1)}>
                  Brake
                </button>
                <button type="button" className={styles.gas} aria-label="Accelerate" {...pedal('throttle', 1)}>
                  Gas
                </button>
              </div>
            </div>
          )}

          {paused && !finished && (
            <div className={styles.overlay}>
              <div className={styles.panel}>
                <h2 className={styles.h2}>Paused</h2>
                <button type="button" className={styles.go} onClick={() => setPaused(false)}>
                  Resume
                </button>
                <button type="button" className={styles.ghost} onClick={() => race.current && (resetPlayer(race.current), setPaused(false))}>
                  Back on track
                </button>
                <button type="button" className={styles.ghost} onClick={toMenu}>
                  Menu
                </button>
              </div>
            </div>
          )}

          {finished && me && (
            <div className={styles.overlay}>
              <div className={styles.panel}>
                <h2 className={styles.h2}>{hud.position === 1 ? 'You win!' : `You finished ${ordinal(hud.position)}`}</h2>
                <p className={styles.tag}>
                  {clock(me.finished)} · best lap {clock(hud.best)}
                </p>
                <ol className={styles.results}>
                  {hud.standings.map((s, i) => (
                    <li key={s.name + i} data-you={s.you ? '' : undefined}>
                      <span className={styles.dot} style={{ background: s.color }} />
                      <span>{s.you ? 'You' : s.name}</span>
                      <span>{s.finished === null ? 'racing' : s === winner ? clock(s.finished) : `+${((s.finished ?? 0) - (winner?.finished ?? 0)).toFixed(3)}`}</span>
                    </li>
                  ))}
                </ol>
                <button type="button" className={styles.go} onClick={start}>
                  Race again
                </button>
                <button type="button" className={styles.ghost} onClick={toMenu}>
                  Menu
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>,
    document.body,
  )
}
