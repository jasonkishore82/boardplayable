import { useState } from 'react'
import ModelPreview from './ModelPreview'
import { StrikeJet } from './StrikeJet'
import styles from './Studio.module.css'

// Full preview of the strike jet: orbit it, fire the launch tube, run the cannon, change colours, and copy the
// matching createStrikeJet() call.

const DEFAULTS = {
  hull: '#b7c0cc',
  trim: '#e2483d',
  dark: '#3a4453',
  canopy: '#e0a23a',
  flame: '#ffae42',
  launcher: '#5ff3ff',
}
type Colours = typeof DEFAULTS

const COLOURS: { key: keyof Colours; label: string }[] = [
  { key: 'hull', label: 'Hull' },
  { key: 'trim', label: 'Trim' },
  { key: 'dark', label: 'Dark' },
  { key: 'canopy', label: 'Canopy' },
  { key: 'flame', label: 'Flame' },
  { key: 'launcher', label: 'Tube' },
]

function toCode(c: Colours, reload: number) {
  const opts = (Object.keys(c) as (keyof Colours)[]).filter((k) => c[k] !== DEFAULTS[k]).map((k) => `${k}: '${c[k]}'`)
  if (reload !== 1.4) opts.push(`reload: ${reload}`)
  return opts.length ? `createStrikeJet({ ${opts.join(', ')} })` : 'createStrikeJet()'
}

export default function StrikeJetStudio() {
  const [colours, setColours] = useState<Colours>(DEFAULTS)
  const [boost, setBoost] = useState(1)
  const [reload, setReload] = useState(1.4)
  const [bank, setBank] = useState(false)
  const [autoFire, setAutoFire] = useState(false)
  const [guns, setGuns] = useState(false)
  const [fireKey, setFireKey] = useState(0)
  const [copied, setCopied] = useState(false)
  const code = toCode(colours, reload)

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
        <ModelPreview interactive distance={13}>
          <StrikeJet
            {...colours}
            reload={reload}
            boost={boost}
            bank={bank}
            fireKey={fireKey}
            autoFire={autoFire ? reload : 0}
            guns={guns}
          />
        </ModelPreview>
        <span className={styles.hint}>Drag to orbit · scroll to zoom</span>
      </div>

      <aside className={styles.panel}>
        <div className={styles.actions}>
          <button onClick={() => setFireKey((k) => k + 1)}>Fire missile</button>
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={autoFire} onChange={(e) => setAutoFire(e.target.checked)} /> Keep firing
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={guns} onChange={(e) => setGuns(e.target.checked)} /> Cannon bursts
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={bank} onChange={(e) => setBank(e.target.checked)} /> Gentle banking
        </label>

        <label className={styles.row}>
          <span>
            Afterburner <b>{boost.toFixed(2)}</b>
          </span>
          <input type="range" min={0} max={2} step={0.05} value={boost} onChange={(e) => setBoost(Number(e.target.value))} />
        </label>
        <label className={styles.row}>
          <span>
            Reload <b>{reload.toFixed(1)} s</b>
          </span>
          <input type="range" min={0.3} max={4} step={0.1} value={reload} onChange={(e) => setReload(Number(e.target.value))} />
        </label>

        <div className={styles.colours} style={{ flexWrap: 'wrap' }}>
          {COLOURS.map(({ key, label }) => (
            <label key={key}>
              <input type="color" value={colours[key]} onChange={(e) => setColours((c) => ({ ...c, [key]: e.target.value }))} />
              {label}
            </label>
          ))}
        </div>

        <p className={styles.stats}>About 1,600 triangles · 10 draw calls · no textures</p>

        <div className={styles.code}>
          <code>{code}</code>
          <div className={styles.actions}>
            <button onClick={copy}>{copied ? 'Copied' : 'Copy code'}</button>
            <button
              onClick={() => {
                setColours(DEFAULTS)
                setBoost(1)
                setReload(1.4)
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
