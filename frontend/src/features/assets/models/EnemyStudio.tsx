import { useState } from 'react'
import { EnemyCraft } from './EnemyCraft'
import ModelPreview from './ModelPreview'
import styles from './Studio.module.css'

// Full preview of an enemy aircraft: orbit it, run its guns, land a hit, blow it up, change its colours, and copy the
// matching create call. One studio serves both the drone and the fighter.

const DEFAULTS = { hull: '#757c91', dark: '#3f4454', glow: '#ff7a1a' }
type Colours = typeof DEFAULTS
const COLOURS: { key: keyof Colours; label: string }[] = [
  { key: 'hull', label: 'Hull' },
  { key: 'dark', label: 'Dark' },
  { key: 'glow', label: 'Glow' },
]

const INFO = {
  drone: { call: 'createEnemyDrone', distance: 5.5, stats: 'About 570 triangles · 6 draw calls · no textures' },
  fighter: { call: 'createEnemyFighter', distance: 12, stats: 'About 540 triangles · 5 draw calls · no textures' },
}

export default function EnemyStudio({ kind }: { kind: 'drone' | 'fighter' }) {
  const info = INFO[kind]
  const [colours, setColours] = useState<Colours>(DEFAULTS)
  const [boost, setBoost] = useState(1)
  const [bank, setBank] = useState(true)
  const [guns, setGuns] = useState(false)
  const [hitKey, setHitKey] = useState(0)
  const [destroyKey, setDestroyKey] = useState(0)
  const [copied, setCopied] = useState(false)

  const opts = (Object.keys(colours) as (keyof Colours)[])
    .filter((k) => colours[k] !== DEFAULTS[k])
    .map((k) => `${k}: '${colours[k]}'`)
  const code = opts.length ? `${info.call}({ ${opts.join(', ')} })` : `${info.call}()`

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
        <ModelPreview interactive distance={info.distance}>
          <EnemyCraft kind={kind} {...colours} boost={boost} bank={bank} guns={guns} hitKey={hitKey} destroyKey={destroyKey} />
        </ModelPreview>
        <span className={styles.hint}>Drag to orbit · scroll to zoom</span>
      </div>

      <aside className={styles.panel}>
        <div className={styles.actions}>
          <button onClick={() => setDestroyKey((k) => k + 1)}>Destroy</button>
          <button onClick={() => setHitKey((k) => k + 1)}>Hit</button>
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={guns} onChange={(e) => setGuns(e.target.checked)} /> Fire guns
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={bank} onChange={(e) => setBank(e.target.checked)} /> Gentle banking
        </label>
        <label className={styles.row}>
          <span>
            Engine power <b>{boost.toFixed(2)}</b>
          </span>
          <input type="range" min={0} max={2} step={0.05} value={boost} onChange={(e) => setBoost(Number(e.target.value))} />
        </label>

        <div className={styles.colours}>
          {COLOURS.map(({ key, label }) => (
            <label key={key}>
              <input type="color" value={colours[key]} onChange={(e) => setColours((c) => ({ ...c, [key]: e.target.value }))} />
              {label}
            </label>
          ))}
        </div>

        <p className={styles.stats}>{info.stats}</p>

        <div className={styles.code}>
          <code>{code}</code>
          <div className={styles.actions}>
            <button onClick={copy}>{copied ? 'Copied' : 'Copy code'}</button>
            <button
              onClick={() => {
                setColours(DEFAULTS)
                setBoost(1)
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
