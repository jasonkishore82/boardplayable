import { useState } from 'react'
import { LowPolySea, type LowPolySeaProps } from './LowPolySea'
import ModelPreview from './ModelPreview'
import styles from './Studio.module.css'

// The full preview of the low-poly sea: a large, orbitable view with sliders and colour pickers for every setting,
// and the matching JSX to paste into a game once it looks right.

type Settings = Required<
  Pick<LowPolySeaProps, 'size' | 'segments' | 'waveHeight' | 'speed' | 'seed' | 'deepColor' | 'shallowColor' | 'foamColor'>
>

const DEFAULTS: Settings = {
  size: 40,
  segments: 36,
  waveHeight: 0.8,
  speed: 1,
  seed: 7,
  deepColor: '#0b3a6e',
  shallowColor: '#1f8fbf',
  foamColor: '#cfeffa',
}

const SLIDERS: { key: keyof Settings; label: string; min: number; max: number; step: number }[] = [
  { key: 'size', label: 'Size', min: 10, max: 120, step: 1 },
  { key: 'segments', label: 'Triangles per side', min: 6, max: 80, step: 1 },
  { key: 'waveHeight', label: 'Wave height', min: 0, max: 3, step: 0.05 },
  { key: 'speed', label: 'Speed', min: 0, max: 4, step: 0.05 },
  { key: 'seed', label: 'Seed', min: 1, max: 100, step: 1 },
]

const COLOURS: { key: 'deepColor' | 'shallowColor' | 'foamColor'; label: string }[] = [
  { key: 'deepColor', label: 'Deep' },
  { key: 'shallowColor', label: 'Shallow' },
  { key: 'foamColor', label: 'Foam' },
]

function toJsx(s: Settings) {
  const props = (Object.keys(s) as (keyof Settings)[])
    .filter((k) => s[k] !== DEFAULTS[k])
    .map((k) => (typeof s[k] === 'string' ? `${k}="${s[k]}"` : `${k}={${s[k]}}`))
  return props.length ? `<LowPolySea ${props.join(' ')} />` : '<LowPolySea />'
}

export default function SeaStudio() {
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
      // Clipboard can be blocked; the code is still on screen to select by hand.
    }
  }

  return (
    <div className={styles.studio}>
      <div className={styles.view}>
        <ModelPreview interactive distance={s.size * 0.85}>
          <LowPolySea {...s} />
        </ModelPreview>
        <span className={styles.hint}>Drag to orbit · scroll to zoom</span>
      </div>

      <aside className={styles.panel}>
        {SLIDERS.map(({ key, label, min, max, step }) => (
          <label key={key} className={styles.row}>
            <span>
              {label} <b>{s[key]}</b>
            </span>
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={s[key] as number}
              onChange={(e) => set(key, Number(e.target.value))}
            />
          </label>
        ))}

        <div className={styles.colours}>
          {COLOURS.map(({ key, label }) => (
            <label key={key}>
              <input type="color" value={s[key]} onChange={(e) => set(key, e.target.value)} />
              {label}
            </label>
          ))}
        </div>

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
