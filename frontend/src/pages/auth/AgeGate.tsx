import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/Button'
import { TextField } from '../../components/TextField'
import { MIN_AGE, recordAgeGate } from '../../lib/ageGate'
import styles from './AuthPage.module.css'

/**
 * Asks for a date of birth before any email or profile is taken. A neutral question (it doesn't say what age is needed),
 * so it doesn't invite a made-up answer. Calls onPass when old enough; otherwise shows the "ask a parent" screen.
 */
export function AgeGate({ blocked, onPass, onBack }: { blocked: boolean; onPass: () => void; onBack: () => void }) {
  const [birthDate, setBirthDate] = useState('')
  const [error, setError] = useState('')
  const [failed, setFailed] = useState(blocked)

  function submit(event: FormEvent) {
    event.preventDefault()
    const gate = recordAgeGate(birthDate)
    if (!gate) {
      setError('Enter your date of birth.')
      return
    }
    // The date itself isn't kept: only pass or fail, and when.
    setBirthDate('')
    if (gate.passed) onPass()
    else setFailed(true)
  }

  if (failed) {
    return (
      <>
        <h1 className={styles.title}>Ask a parent or guardian</h1>
        <p className={styles.lede}>
          Board Playable is for people aged {MIN_AGE} and over, so you can’t make a profile here. We haven’t saved any of
          your details.
        </p>
        <p className={styles.lede}>
          {/* Placeholder: a verified parental consent process isn't offered yet, so the flow stops here. */}
          A parent or guardian can contact us about access: see our <Link to="/privacy">Privacy Policy</Link>.
        </p>
        <p className={styles.switch}>
          <Button type="button" variant="quiet" onClick={onBack}>
            Back
          </Button>
        </p>
      </>
    )
  }

  return (
    <>
      <h1 className={styles.title}>Before you start</h1>
      <p className={styles.lede}>
        What’s your date of birth? We only use it to check your age, and don’t keep it. See our{' '}
        <Link to="/privacy">Privacy Policy</Link>.
      </p>
      <form className={styles.form} onSubmit={submit} noValidate>
        <TextField
          id="age-birth-date"
          label="Date of birth"
          type="date"
          name="bday"
          autoComplete="off"
          max={new Date().toISOString().slice(0, 10)}
          value={birthDate}
          onChange={(e) => {
            setBirthDate(e.target.value)
            setError('')
          }}
          error={error || undefined}
        />
        <Button type="submit" block>
          Continue
        </Button>
      </form>
      <p className={styles.switch}>
        <Button type="button" variant="quiet" onClick={onBack}>
          Back
        </Button>
      </p>
    </>
  )
}
