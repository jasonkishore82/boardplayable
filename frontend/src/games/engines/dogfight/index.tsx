import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import type { TimeOfDay } from '../../../features/assets/models/SeaScene'
import { PhonePanel } from '../../controller/PhonePanel'
import { usePhoneController, type ControllerHandlers } from '../../controller/usePhoneController'
import type { GameEngineProps } from '../../registry'
import { BackArrow } from '../../room/BackArrow'
import { createAudio, type DogfightAudio } from './audio'
import { MAX_HP, MAX_MISSILES, type Battle, type BattleEvent, type Hud } from './battle'
import DogfightScene from './DogfightScene'
import styles from './Dogfight.module.css'
import { useControls } from './useControls'

// Dogfight: the strike jet against waves of drones and fighters over the low-poly sea. Single player, endless, with
// the best score kept on this device. battle.ts holds the rules, DogfightScene.tsx the 3D view, overlay.ts the sights
// and radar; this file is the screen around them: menu, gauges, pause and the result. With the dev server's relay
// running, a phone can be the stick (controllers/dogfight.html); the menu shows the code to scan.

const BEST_KEY = 'bp-dogfight-best'
const TIME_KEY = 'bp-dogfight-time'
const MUTE_KEY = 'bp-dogfight-muted'

function load(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable */
  }
}

const EMPTY: Hud = {
  phase: 'menu',
  hp: MAX_HP,
  missiles: MAX_MISSILES,
  score: 0,
  kills: 0,
  wave: 0,
  left: 0,
  boosting: false,
  strayed: false,
  locked: false,
}

const KEY_ROWS: [keys: string[], action: string][] = [
  [['Mouse', 'WASD'], 'Steer'],
  [['Click', 'Space'], 'Cannon'],
  [['Right click', 'E'], 'Missile'],
  [['Shift'], 'Boost'],
  [['P', 'Esc'], 'Pause'],
]
const TOUCH_ROWS: [keys: string[], action: string][] = [
  [['Drag'], 'Steer, from wherever your finger lands'],
  [['Fire'], 'Hold for the cannon'],
  [['Missile'], 'Wait for the red lock first'],
  [['Boost'], 'Hold to go faster'],
]
const PHONE_ROWS: [keys: string[], action: string][] = [
  [['Lean'], 'Turn left or right'],
  [['Tip'], 'Away from you to dive, toward you to climb'],
  [['Buzz'], 'Locked on: launch a missile'],
]
/** What the phone feels. */
const BUZZ: Partial<Record<BattleEvent, string>> = { lock: 'tap', boom: 'tap', hurt: 'double', clear: 'triple', over: 'long' }

export default function Dogfight(_: GameEngineProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const battleRef = useRef<Battle | null>(null)
  const [hud, setHud] = useState<Hud>(EMPTY)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(() => (load(TIME_KEY) === 'sunset' ? 'sunset' : 'day'))
  const [muted, setMuted] = useState(() => load(MUTE_KEY) === '1')
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches)
  const [best, setBest] = useState(() => Number(load(BEST_KEY)) || 0)
  const [record, setRecord] = useState(false)
  const [banner, setBanner] = useState<{ id: number; title: string; note: string } | null>(null)
  const [hurt, setHurt] = useState(0) // bumps to replay the red flash

  const flying = hud.phase === 'flying'
  const { controls, hold, missile, steerPhone, sky } = useControls(flying && !paused, stageRef)
  const phoneHandlers = useRef<ControllerHandlers>({})
  const ctrl = usePhoneController('dogfight', phoneHandlers)
  const { send } = ctrl
  const [phoneLost, setPhoneLost] = useState(false)

  // ---- sound ----
  const audio = useRef<DogfightAudio | null>(null)
  useEffect(
    () => () => {
      audio.current?.dispose()
      audio.current = null
    },
    [],
  )
  useEffect(() => {
    audio.current?.setMuted(muted)
    save(MUTE_KEY, muted ? '1' : '0')
  }, [muted])

  const onEvent = (e: BattleEvent) => {
    audio.current?.play(e)
    if (BUZZ[e]) send({ type: 'haptic', pattern: BUZZ[e] })
    const battle = battleRef.current
    if (!battle) return
    if (e === 'hurt') setHurt((n) => n + 1)
    else if (e === 'wave') setBanner({ id: battle.time, title: `Wave ${battle.wave}`, note: `${battle.foes.length} enemies` })
    else if (e === 'clear') setBanner({ id: battle.time, title: 'Wave cleared', note: `+${200 * battle.wave} · repaired and rearmed` })
    else if (e === 'over') {
      setBanner(null)
      setRecord(battle.score > best)
      if (battle.score > best) {
        setBest(battle.score)
        save(BEST_KEY, String(battle.score))
      }
    }
  }

  // ---- game flow ----
  const start = useCallback(() => {
    if (!battleRef.current) return
    audio.current ??= createAudio() // browsers only allow sound after a click or a key press
    audio.current?.setMuted(muted)
    setPaused(false)
    setBanner(null)
    battleRef.current.start()
    send({ type: 'calibrate' }) // however the phone is held now is level
  }, [muted, send])
  const resume = useCallback(() => {
    setPaused(false)
    send({ type: 'calibrate' })
  }, [send])
  const toMenu = useCallback(() => {
    setPaused(false)
    setBanner(null)
    battleRef.current?.toMenu()
  }, [])
  const chooseTime = (t: TimeOfDay) => {
    setTimeOfDay(t)
    save(TIME_KEY, t)
  }

  // The result card waits for the explosion.
  const [result, setResult] = useState(false)
  useEffect(() => {
    setResult(false)
    if (hud.phase !== 'over') return
    const id = window.setTimeout(() => setResult(true), 1600)
    return () => window.clearTimeout(id)
  }, [hud.phase])

  // ---- the phone ----
  phoneHandlers.current = {
    onTilt: (x, y) => {
      if (flying && !paused) steerPhone(x, y)
    },
    onAction: (action) => {
      if (action === 'primary') {
        if (hud.phase === 'menu' || result) start()
        else if (flying && paused) resume()
      } else if (action === 'menu') {
        if (paused || result) toMenu()
      } else if (!flying || paused) return
      else if (action === 'pause') setPaused(true)
      else if (action === 'missile') missile()
      else if (action === 'fire-on' || action === 'fire-off') hold('phone-fire', action === 'fire-on')
      else if (action === 'boost-on' || action === 'boost-off') hold('phone-boost', action === 'boost-on')
    },
  }
  const phoneMode = hud.phase === 'over' ? (result ? 'over' : 'down') : flying && paused ? 'paused' : hud.phase
  useEffect(() => {
    if (!ctrl.phones) return
    const { hp, missiles, locked, score, wave, left } = hud
    send({ type: 'state', mode: phoneMode, hp, missiles, rack: MAX_MISSILES, locked, score, best, wave, left })
  }, [hud, phoneMode, best, ctrl.phones, send])
  // The phone goes quiet mid-fight (locked, or out of Wi-Fi): wait until someone is flying again.
  const wasReady = useRef(false)
  useEffect(() => {
    if (wasReady.current && !ctrl.ready && flying && !paused) {
      setPaused(true)
      setPhoneLost(true)
    } else if (ctrl.ready || !paused) setPhoneLost(false)
    wasReady.current = ctrl.ready
  }, [ctrl.ready, flying, paused])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (flying && (e.code === 'KeyP' || e.code === 'Escape')) {
        if (paused) resume()
        else setPaused(true)
      } else if (e.code === 'Enter' && (hud.phase === 'menu' || result) && !(e.target instanceof HTMLAnchorElement)) {
        e.preventDefault()
        start()
      }
    }
    // Looking away pauses the fight.
    const onHide = () => flying && setPaused(true)
    const onVisibility = () => document.hidden && onHide()
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', onHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', onHide)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [flying, paused, hud.phase, result, start, resume])

  const holdButton = (key: 'fire' | 'boost') => {
    const off = () => hold(key, false)
    return {
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        hold(key, true)
      },
      onPointerUp: off,
      onPointerCancel: off,
      onLostPointerCapture: off,
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    }
  }

  const soundButton = (
    <button type="button" className={styles.round} onClick={() => setMuted((m) => !m)} aria-pressed={muted} aria-label="Mute sound" title={muted ? 'Sound off' : 'Sound on'}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 10v4h3.5L12 18V6L7.5 10z" fill="currentColor" />
        <path d={muted ? 'M16 9.5l5 5M21 9.5l-5 5' : 'M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10'} />
      </svg>
    </button>
  )

  // Rendered into <body>, so the app's top bar and dock don't draw over the game.
  return createPortal(
    <div className={styles.app}>
      <div className={styles.stage} ref={stageRef} data-flying={flying && !paused ? '' : undefined} {...sky}>
        <DogfightScene
          controls={controls}
          paused={pausedRef}
          battleRef={battleRef}
          overlayRef={overlayRef}
          timeOfDay={timeOfDay}
          onHud={setHud}
          onEvent={onEvent}
        />
        <canvas ref={overlayRef} className={styles.overlay} aria-hidden="true" />
      </div>
      {hurt > 0 && flying && <div key={hurt} className={styles.hurt} />}

      {flying && (
        <>
          <div className={styles.score}>
            <b>{hud.score.toLocaleString()}</b>
            <span>
              {hud.wave ? `Wave ${hud.wave} · ${hud.left} left` : 'Get ready'}
            </span>
          </div>
          <div className={styles.corner}>
            {soundButton}
            <button type="button" className={styles.round} onClick={() => setPaused(true)} aria-label="Pause">
              ❚❚
            </button>
          </div>
          <div className={styles.status}>
            <div className={styles.hull} data-low={hud.hp <= 30 ? '' : undefined}>
              <span>Hull</span>
              <div role="meter" aria-label="Hull" aria-valuemin={0} aria-valuemax={MAX_HP} aria-valuenow={hud.hp}>
                <i style={{ width: `${hud.hp}%` }} />
              </div>
              <b>{hud.hp}</b>
            </div>
            <div className={styles.rack} role="img" aria-label={`${hud.missiles} of ${MAX_MISSILES} missiles`}>
              <span>Missiles</span>
              {Array.from({ length: MAX_MISSILES }, (_, i) => (
                <i key={i} data-loaded={i < hud.missiles ? '' : undefined} />
              ))}
            </div>
          </div>
          {banner && !paused && (
            <div key={banner.id} className={styles.banner} role="status">
              <b>{banner.title}</b>
              <span>{banner.note}</span>
            </div>
          )}
          {hud.strayed && !paused && <div className={styles.warning}>Leaving the battle. Turning back.</div>}
          {touch && !paused && (
            <div className={styles.pads}>
              <button type="button" className={styles.pad} {...holdButton('boost')}>
                Boost
              </button>
              <button type="button" className={styles.pad} data-lock={hud.locked ? '' : undefined} onPointerDown={missile} onContextMenu={(e) => e.preventDefault()}>
                Missile
              </button>
              <button type="button" className={[styles.pad, styles.firePad].join(' ')} {...holdButton('fire')}>
                Fire
              </button>
            </div>
          )}
        </>
      )}

      {flying && paused && (
        <div className={styles.cover}>
          <div className={styles.card} role="dialog" aria-label="Paused">
            <h2>Paused</h2>
            {phoneLost && <p className={styles.note}>The phone stopped sending. Wake it up, or resume with the mouse.</p>}
            <button type="button" className={styles.main} onClick={resume} autoFocus>
              Resume
            </button>
            <button type="button" className={styles.ghost} onClick={start}>
              Restart
            </button>
            <button type="button" className={styles.ghost} onClick={toMenu}>
              Menu
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className={styles.cover}>
          <div className={styles.card} role="dialog" aria-label="Shot down">
            <h2>Shot down</h2>
            <p className={styles.total}>{hud.score.toLocaleString()}</p>
            <p className={styles.note}>{record ? 'New best score' : best > 0 ? `Best ${best.toLocaleString()}` : 'No enemies hit this time'}</p>
            <dl className={styles.facts}>
              <div>
                <dt>Wave</dt>
                <dd>{hud.wave}</dd>
              </div>
              <div>
                <dt>Shot down</dt>
                <dd>{hud.kills}</dd>
              </div>
            </dl>
            <button type="button" className={styles.main} onClick={start}>
              Fly again
            </button>
            <button type="button" className={styles.ghost} onClick={toMenu}>
              Menu
            </button>
          </div>
        </div>
      )}

      {hud.phase === 'menu' && (
        <div className={[styles.cover, styles.menu].join(' ')}>
          <Link to="/games" className={styles.leave}>
            <BackArrow /> Games
          </Link>
          <div className={styles.corner}>{soundButton}</div>
          <div className={styles.card}>
            <h1>Dogfight</h1>
            <p className={styles.note}>Shoot down every wave of drones and fighters. Each one brings more.</p>
            <div className={styles.times} role="group" aria-label="Time of day">
              {(['day', 'sunset'] as const).map((t) => (
                <button key={t} type="button" aria-pressed={timeOfDay === t} onClick={() => chooseTime(t)}>
                  <i data-time={t} />
                  {t === 'day' ? 'Day' : 'Sunset'}
                </button>
              ))}
            </div>
            <button type="button" className={styles.main} onClick={start}>
              Take off
            </button>
            {best > 0 && <p className={styles.note}>Best {best.toLocaleString()}</p>}
            {!touch && (
              <PhonePanel
                ctrl={ctrl}
                compact
                gameName="Dogfight"
                linked={
                  <>
                    Phone linked. Press <b>Take off</b> on either screen.
                  </>
                }
              />
            )}
            <dl className={styles.keys}>
              {(touch ? TOUCH_ROWS : ctrl.ready ? PHONE_ROWS : KEY_ROWS).map(([keys, action]) => (
                <div key={action}>
                  <dt>
                    {keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </dt>
                  <dd>{action}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}
