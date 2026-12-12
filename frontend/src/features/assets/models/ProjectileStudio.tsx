import { useState } from 'react'
import ModelPreview from './ModelPreview'
import { ProjectileFlyby } from './Projectile'
import styles from './Studio.module.css'

// Full preview of the projectiles: switch between the missile and the tracer round, tune colours and smoke, and
// copy the matching create call.

const DEFAULTS = {
  body: '#e9edf2',
  nose: '#e2483d',
  fins: '#2a3340',
  flame: '#ffb347',
  smoke: '#f1f3f6',
}
type Colours = typeof DEFAULTS
const COLOURS: { key: keyof Colours; label: string }[] = [
  { key: 'body', label: 'Body' },
  { key: 'nose', label: 'Nose' },
  { key: 'fins', label: 'Fins' },
  { key: 'flame', label: 'Flame' },
  { key: 'smoke', label: 'Smoke' },
]
const TRACER_DEFAULT = '#ffd84a'

export default function ProjectileStudio() {
  const [kind, setKind] = useState<'missile' | 'tracer'>('missile')
  const [colours, setColours] = useState<Colours>(DEFAULTS)
  const [tracer, setTracer] = useState(TRACER_DEFAULT)
  const [smokeLife, setSmokeLife] = useState(1.1)
  const [speed, setSpeed] = useState(1)
  const [copied, setCopied] = useState(false)

  const code =
    kind === 'missile'
      ? (() => {
          const opts = (Object.keys(colours) as (keyof Colours)[])
            .filter((k) => colours[k] !== DEFAULTS[k])
            .map((k) => `${k}: '${colours[k]}'`)
          if (smokeLife !== 1.1) opts.push(`smokeLife: ${smokeLife}`)
          return opts.length ? `createMissile({ ${opts.join(', ')} })` : 'createMissile()'
        })()
      : tracer === TRACER_DEFAULT
        ? 'createTracer()'
        : `createTracer({ color: '${tracer}' })`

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
        <ModelPreview interactive distance={12}>
          <ProjectileFlyby kind={kind} speed={speed} tracerColor={tracer} smokeLife={smokeLife} {...colours} />
        </ModelPreview>
        <span className={styles.hint}>Drag to orbit · scroll to zoom</span>
      </div>

      <aside className={styles.panel}>
        <div className={styles.actions}>
          <button
            onClick={() => setKind('missile')}
            style={kind === 'missile' ? undefined : { background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' }}
          >
            Missile
          </button>
          <button
            onClick={() => setKind('tracer')}
            style={kind === 'tracer' ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' } : undefined}
          >
            Tracer bullet
          </button>
        </div>

        <label className={styles.row}>
          <span>
            Flight speed <b>{speed.toFixed(2)}</b>
          </span>
          <input type="range" min={0} max={3} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
        </label>

        {kind === 'missile' ? (
          <>
            <label className={styles.row}>
              <span>
                Smoke life <b>{smokeLife.toFixed(1)} s</b>
              </span>
              <input type="range" min={0.3} max={3} step={0.1} value={smokeLife} onChange={(e) => setSmokeLife(Number(e.target.value))} />
            </label>
            <div className={styles.colours} style={{ flexWrap: 'wrap' }}>
              {COLOURS.map(({ key, label }) => (
                <label key={key}>
                  <input type="color" value={colours[key]} onChange={(e) => setColours((c) => ({ ...c, [key]: e.target.value }))} />
                  {label}
                </label>
              ))}
            </div>
            <p className={styles.stats}>About 220 triangles plus smoke · 6 draw calls · no textures</p>
          </>
        ) : (
          <>
            <div className={styles.colours}>
              <label>
                <input type="color" value={tracer} onChange={(e) => setTracer(e.target.value)} />
                Glow
              </label>
            </div>
            <p className={styles.stats}>16 triangles · 2 draw calls · fire with createTracerSystem()</p>
          </>
        )}

        <div className={styles.code}>
          <code>{code}</code>
          <div className={styles.actions}>
            <button onClick={copy}>{copied ? 'Copied' : 'Copy code'}</button>
            <button
              onClick={() => {
                setColours(DEFAULTS)
                setTracer(TRACER_DEFAULT)
                setSmokeLife(1.1)
                setSpeed(1)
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
