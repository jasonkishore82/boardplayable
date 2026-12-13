import { useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { bpt } from '../../lib/bpt'
import styles from './BankPage.module.css'
import { stroke } from './icons'
import { useBankCall } from './useBankCall'

/** One PIN typed into four boxes, as banking apps ask for one. A real input lies over the boxes, so typing, pasting
 *  and the phone's number pad all work, and `onFull` runs once the fourth digit is in. */
export function PinBoxes({
  label,
  value,
  onChange,
  onFull,
  error,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onFull?: (value: string) => void
  error?: string
}) {
  return (
    <div className={styles.pin}>
      <label htmlFor="pin-entry" className={styles.pinLabel}>
        {label}
      </label>
      <div className={styles.pinBoxes}>
        <input
          id="pin-entry"
          className={styles.pinInput}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          autoFocus
          value={value}
          onChange={(e) => {
            const next = e.target.value.replace(/\D/g, '').slice(0, 4)
            onChange(next)
            if (next.length === 4) onFull?.(next)
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'pin-entry-error' : undefined}
        />
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={styles.pinBox} data-filled={i < value.length || undefined} data-next={i === value.length || undefined} />
        ))}
      </div>
      {error && (
        <p id="pin-entry-error" className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

type Step = 'set' | 'change' | 'remove'
type Ask = 'current' | 'new' | 'again'

const STEPS: Record<Step, { title: string; asks: Ask[] }> = {
  set: { title: 'Set up a PIN', asks: ['new', 'again'] },
  change: { title: 'Change your PIN', asks: ['current', 'new', 'again'] },
  remove: { title: 'Remove your PIN', asks: ['current'] },
}

const ASKS: Record<Ask, string> = {
  current: 'Enter your current PIN',
  new: 'Choose a new 4-digit PIN',
  again: 'Enter the new PIN again',
}

const icon = (d: string) => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={d} {...stroke} />
  </svg>
)

const SHIELD = 'M12 3.5 19 6v5.5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6z'
const ICONS = {
  lock: 'M6 10.5h12V20H6zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5',
  change: 'M5 9h11.5M13 5.5 16.5 9 13 12.5M19 15H7.5M11 11.5 7.5 15 11 18.5',
  remove: 'M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13',
  set: 'M12 5v14M5 12h14',
}

/** The PIN: whether it is on, then each thing that can be done with it as a row, with its steps opening in place of
 *  the rows. */
export function Security({ hasPin }: { hasPin: boolean }) {
  const [step, setStep] = useState<Step | null>(null)
  const [done, setDone] = useState('')
  const lock = useBankCall()

  function open(next: Step) {
    setDone('')
    setStep(next)
  }

  return (
    <div className={styles.security}>
      <div className={styles.shield}>
        <span className={styles.shieldIcon} data-on={hasPin || undefined}>
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={SHIELD} {...stroke} />
            {hasPin && <path d="M9 12l2 2 4-4" {...stroke} />}
          </svg>
        </span>
        <p className={styles.shieldTitle}>{hasPin ? 'PIN is on' : 'PIN is off'}</p>
        <p className={styles.note}>
          {hasPin
            ? 'Needed to move BPT and to see your bank and savings. The bank locks after 5 minutes without use.'
            : 'A 4-digit PIN stops anyone else on this device from moving your BPT.'}
        </p>
      </div>

      {done && (
        <p className={styles.done} role="status">
          {done}
        </p>
      )}

      {step ? (
        <PinSteps
          step={step}
          onCancel={() => setStep(null)}
          onDone={(message) => {
            setStep(null)
            setDone(message)
          }}
        />
      ) : (
        <ul className={styles.rows}>
          {hasPin ? (
            <>
              <Row icon={ICONS.lock} title="Lock now" detail="Asks for your PIN next time" busy={lock.busy} onClick={() => void lock.run(bpt.lock)} />
              <Row icon={ICONS.change} title="Change PIN" detail="Choose different digits" onClick={() => open('change')} />
              <Row icon={ICONS.remove} title="Remove PIN" detail="The bank opens without one" danger onClick={() => open('remove')} />
            </>
          ) : (
            <Row icon={ICONS.set} title="Set up PIN" detail="Asked before any BPT move" onClick={() => open('set')} />
          )}
        </ul>
      )}
    </div>
  )
}

function Row({
  icon: d,
  title,
  detail,
  danger,
  busy,
  onClick,
}: {
  icon: string
  title: string
  detail: string
  danger?: boolean
  busy?: boolean
  onClick: () => void
}) {
  return (
    <li>
      <button type="button" className={styles.row} data-danger={danger || undefined} disabled={busy} onClick={onClick}>
        <span className={styles.rowIcon}>{icon(d)}</span>
        <span className={styles.rowText}>
          <span className={styles.rowTitle}>{title}</span>
          <span className={styles.note}>{detail}</span>
        </span>
        <svg className={styles.rowChevron} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M9 5l7 7-7 7" {...stroke} />
        </svg>
      </button>
    </li>
  )
}

/** Asks for one PIN at a time and moves on by itself once it is full. Removing still waits for its button. */
function PinSteps({ step, onCancel, onDone }: { step: Step; onCancel: () => void; onDone: (message: string) => void }) {
  const { title, asks } = STEPS[step]
  const [at, setAt] = useState(0)
  const [typed, setTyped] = useState<Record<Ask, string>>({ current: '', new: '', again: '' })
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const { busy, run } = useBankCall()
  const ask = asks[at]

  function restart(message: string, from: Ask) {
    setError(message)
    setValue('')
    setAt(asks.indexOf(from))
  }

  async function finish(all: Record<Ask, string>) {
    if (step === 'remove') {
      const failed = await run(() => bpt.removePin(all.current))
      return failed ? restart(failed, 'current') : onDone('Your PIN is removed. The bank opens without one.')
    }
    if (all.new !== all.again) return restart('The two PINs are not the same. Choose a new PIN.', 'new')
    const failed = await run(() => bpt.setPin(all.new, step === 'change' ? all.current : undefined))
    if (failed) return restart(failed, asks[0])
    onDone(step === 'change' ? 'Your PIN is changed.' : 'Your PIN is set.')
  }

  function next(pin: string) {
    const all = { ...typed, [ask]: pin }
    setTyped(all)
    if (at < asks.length - 1) {
      setAt(at + 1)
      setValue('')
      return
    }
    if (step !== 'remove') void finish(all)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (value.length === 4) void finish({ ...typed, [ask]: value })
  }

  return (
    <form className={styles.pinSteps} onSubmit={submit} noValidate>
      <p className={styles.pinStepsHead}>
        <span className={styles.rowTitle}>{title}</span>
        {asks.length > 1 && (
          <span className={styles.note}>
            Step {at + 1} of {asks.length}
          </span>
        )}
      </p>
      <PinBoxes
        key={ask}
        label={ASKS[ask]}
        value={value}
        onChange={(v) => {
          setValue(v)
          setError('')
        }}
        onFull={next}
        error={error || undefined}
      />
      <div className={styles.pinStepsActions}>
        {step === 'remove' && (
          <Button type="submit" variant="danger" block loading={busy} disabled={value.length !== 4}>
            Remove PIN
          </Button>
        )}
        {busy && step !== 'remove' && <p className={styles.note}>Saving your PIN.</p>}
        <Button type="button" variant="quiet" block onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
