import { useState } from 'react'
import { Explosion } from './Explosion'
import ModelPreview from './ModelPreview'
import styles from './Studio.module.css'

// Full preview of the explosion: set it off, loop it, watch it in slow motion, change its size and colours, and copy
// the matching code.

const DEFAULTS = { fire: '#ff7a1a', smoke: '#9599a3', debris: '#757c91' }
type Colours = typeof DEFAULTS
const COLOURS: { key: keyof Colours; label: string }[] = [
  { key: 'fire', label: 'Fire' },
  { key: 'smoke', label: 'Smoke' },
  { key: 'debris', label: 'Debris' },
]

export default function ExplosionStudio() {
  const [colours, setColours] = useState<Colours>(DEFAULTS)
  const [size, setSize] = useState(1)
  const [speed, setSpeed] = useState(1)
  const [loop, setLoop] = useState(true)
  const [ring, setRing] = useState(true)
  const [playKey, setPlayKey] = useState(0)
  const [copied, setCopied] = useState(false)

  const opts = (Object.keys(colours) as (keyof Colours)[])
    .filter((k) => colours[k] !== DEFAULTS[k])
    .map((k) => `${k}: '${colours[k]}'`)
  if (!ring) opts.push('ring: false')
  const system = `createExplosionSystem(scene${opts.length ? `, { ${opts.join(', ')} }` : ''})`
  const code = `${system}.explode(t, position${size === 1 ? '' : `, ${size}`})`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard can be blocked; the code is still on screen.
    }
  }

  return (
    <div className={styles.studio}>
      <div className={styles.view}>
        <ModelPreview interactive distance={11}>
          <Explosion {...colours} ring={ring} size={size} speed={speed} loop={loop} playKey={playKey} />
        </ModelPreview>
        <span className={styles.hint}>Drag to orbit · scroll to zoom</span>
      </div>

      <aside className={styles.panel}>
        <div className={styles.actions}>
          <button onClick={() => setPlayKey((k) => k + 1)}>Explode</button>
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Repeat
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={ring} onChange={(e) => setRing(e.target.checked)} /> Shock ring
        </label>
        <label className={styles.row}>
          <span>
            Playback speed <b>{speed.toFixed(2)}</b>
          </span>
          <input type="range" min={0} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
        </label>
        <label className={styles.row}>
          <span>
            Size <b>{size.toFixed(1)}</b>
          </span>
          <input type="range" min={0.3} max={3} step={0.1} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </label>

        <div className={styles.colours}>
          {COLOURS.map(({ key, label }) => (
            <label key={key}>
              <input type="color" value={colours[key]} onChange={(e) => setColours((c) => ({ ...c, [key]: e.target.value }))} />
              {label}
            </label>
          ))}
        </div>

        <p className={styles.stats}>About 940 triangles · 6 draw calls at most · 2.2 seconds</p>

        <div className={styles.code}>
          <code>{code}</code>
          <div className={styles.actions}>
            <button onClick={copy}>{copied ? 'Copied' : 'Copy code'}</button>
            <button
              onClick={() => {
                setColours(DEFAULTS)
                setSize(1)
                setSpeed(1)
                setRing(true)
              }}
            >
              Reset
            </button>
          </div>
        </div>
      </aside>
    </div>
  )
}
