import { useState } from 'react'
import ModelPreview from './ModelPreview'
import { SeaScene, type SeaSceneProps, type TimeOfDay } from './SeaScene'
import styles from './Studio.module.css'

// Full preview of the sea scene: switch day and sunset, toggle the patrolling jet, its weapons and the clouds, and
// copy the matching JSX.

type Settings = Required<
  Pick<SeaSceneProps, 'timeOfDay' | 'jet' | 'fireEvery' | 'guns' | 'clouds' | 'waveHeight' | 'seaDetail'>
>
const DEFAULTS: Settings = {
  timeOfDay: 'day',
  jet: true,
  fireEvery: 3,
  guns: true,
  clouds: true,
  waveHeight: 0.9,
  seaDetail: 64,
}

function toJsx(s: Settings) {
  const props = (Object.keys(s) as (keyof Settings)[])
    .filter((k) => s[k] !== DEFAULTS[k])
    .map((k) => (typeof s[k] === 'string' ? `${k}="${s[k]}"` : `${k}={${s[k]}}`))
  return props.length ? `<SeaScene ${props.join(' ')} />` : '<SeaScene />'
}

export default function SeaSceneStudio() {
  const [s, setS] = useState<Settings>(DEFAULTS)
  const [copied, setCopied] = useState(false)
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setS((prev) => ({ ...prev, [key]: value }))
  const jsx = toJsx(s)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(jsx)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard can be blocked; the code is still on screen.
    }
  }

  const time = (value: TimeOfDay, label: string) => (
    <button
      onClick={() => set('timeOfDay', value)}
      style={
        s.timeOfDay === value
          ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' }
          : { background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' }
      }
    >
      {label}
    </button>
  )

  return (
    <div className={styles.studio}>
      <div className={styles.view}>
        <ModelPreview interactive distance={90} height={0.3} targetY={14}>
          <SeaScene {...s} />
        </ModelPreview>
        <span className={styles.hint}>Drag to orbit · scroll to zoom</span>
      </div>

      <aside className={styles.panel}>
        <div className={styles.actions}>
          {time('day', 'Day')}
          {time('sunset', 'Sunset')}
        </div>

        <label className={styles.check}>
          <input type="checkbox" checked={s.jet} onChange={(e) => set('jet', e.target.checked)} /> Strike jet patrol
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={s.guns} disabled={!s.jet} onChange={(e) => set('guns', e.target.checked)} /> Cannon
          bursts
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={s.clouds} onChange={(e) => set('clouds', e.target.checked)} /> Clouds
        </label>

        <label className={styles.row}>
          <span>
            Missile every <b>{s.fireEvery ? `${s.fireEvery} s` : 'never'}</b>
          </span>
          <input type="range" min={0} max={8} step={0.5} value={s.fireEvery} disabled={!s.jet} onChange={(e) => set('fireEvery', Number(e.target.value))} />
        </label>
        <label className={styles.row}>
          <span>
            Wave height <b>{s.waveHeight.toFixed(2)}</b>
          </span>
          <input type="range" min={0} max={2.5} step={0.05} value={s.waveHeight} onChange={(e) => set('waveHeight', Number(e.target.value))} />
        </label>
        <label className={styles.row}>
          <span>
            Sea detail <b>{s.seaDetail}</b>
          </span>
          <input type="range" min={24} max={100} step={2} value={s.seaDetail} onChange={(e) => set('seaDetail', Number(e.target.value))} />
        </label>

        <p className={styles.stats}>Sky, sun, sea, 3 islands with palms, rocks, 11 clouds · about 17 draw calls without the jet</p>

        <div className={styles.code}>
          <code>{jsx}</code>
          <div className={styles.actions}>
            <button onClick={copy}>{copied ? 'Copied' : 'Copy code'}</button>
            <button onClick={() => setS(DEFAULTS)}>Reset</button>
          </div>
        </div>
      </aside>
    </div>
  )
}
