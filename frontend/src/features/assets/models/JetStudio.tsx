import { useState } from 'react'
import { FighterJet } from './FighterJet'
import ModelPreview from './ModelPreview'
import styles from './Studio.module.css'

// Full preview of the Free Flight jet: orbit it, change its colours, push the afterburner, and copy the matching
// createJet() call for the game.

const DEFAULTS = {
  hull: '#c9d1db',
  trim: '#e2483d',
  dark: '#2a3340',
  canopy: '#3fb4e6',
  flame: '#ffae42',
}
type Colours = typeof DEFAULTS

const COLOURS: { key: keyof Colours; label: string }[] = [
  { key: 'hull', label: 'Hull' },
  { key: 'trim', label: 'Trim' },
  { key: 'dark', label: 'Dark' },
  { key: 'canopy', label: 'Canopy' },
  { key: 'flame', label: 'Flame' },
]

function toCode(c: Colours, exhaustLight: boolean) {
  const opts = (Object.keys(c) as (keyof Colours)[])
    .filter((k) => c[k] !== DEFAULTS[k])
    .map((k) => `${k}: '${c[k]}'`)
  if (exhaustLight) opts.push('exhaustLight: true')
  return opts.length ? `createJet({ ${opts.join(', ')} })` : 'createJet()'
}

export default function JetStudio() {
  const [colours, setColours] = useState<Colours>(DEFAULTS)
  const [boost, setBoost] = useState(1)
  const [bank, setBank] = useState(true)
  const [exhaustLight, setExhaustLight] = useState(false)
  const [copied, setCopied] = useState(false)
  const code = toCode(colours, exhaustLight)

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
          <FighterJet {...colours} boost={boost} bank={bank} exhaustLight={exhaustLight} />
        </ModelPreview>
        <span className={styles.hint}>Drag to orbit · scroll to zoom</span>
      </div>

      <aside className={styles.panel}>
        <label className={styles.row}>
          <span>
            Afterburner <b>{boost.toFixed(2)}</b>
          </span>
          <input type="range" min={0} max={2} step={0.05} value={boost} onChange={(e) => setBoost(Number(e.target.value))} />
        </label>

        <label className={styles.check}>
          <input type="checkbox" checked={bank} onChange={(e) => setBank(e.target.checked)} /> Gentle banking
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={exhaustLight} onChange={(e) => setExhaustLight(e.target.checked)} /> Exhaust
          light
        </label>

        <div className={styles.colours}>
          {COLOURS.map(({ key, label }) => (
            <label key={key}>
              <input
                type="color"
                value={colours[key]}
                onChange={(e) => setColours((c) => ({ ...c, [key]: e.target.value }))}
              />
              {label}
            </label>
          ))}
        </div>

        <p className={styles.stats}>About 370 triangles · 5 draw calls · no textures</p>

        <div className={styles.code}>
          <code>{code}</code>
          <div className={styles.actions}>
            <button onClick={copy}>{copied ? 'Copied' : 'Copy code'}</button>
            <button
              onClick={() => {
                setColours(DEFAULTS)
                setBoost(1)
                setExhaustLight(false)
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
