import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  friendlyApiError,
  friendlyAuthError,
  normalizeCode,
  validateCode,
  validateEmail,
  validatePassword,
  validateUsername,
  type Errors,
  type Field,
} from '../../auth/validation'
import { Button } from '../../components/Button'
import { TextField } from '../../components/TextField'
import { BrandMark } from '../../components/BrandMark'
import { Wordmark } from '../../components/Wordmark'
import { ageGatePassed, readAgeGate } from '../../lib/ageGate'
import { authBackend } from '../../lib/auth'
import { env } from '../../lib/env'
import { ApiError } from '../../lib/http'
import { LegalFooter } from '../legal/LegalPage'
import { AgeGate } from './AgeGate'
import styles from './AuthPage.module.css'


// reset: forgot password, enter the email. reset-code: enter the emailed code and a new password.
type Mode = 'sign-in' | 'sign-up' | 'reset' | 'reset-code' | 'verify'

const RESEND_SECONDS = 30

const COPY: Record<Mode, { title: string; lede: string; submit: string }> = {
  'sign-in': { title: 'Sign in', lede: '', submit: 'Sign in' },
  'sign-up': { title: 'Create account', lede: 'We’ll email you a 6-digit code to confirm your address.', submit: 'Send code' },
  verify: { title: 'Check your email', lede: '', submit: 'Confirm email' },
  reset: { title: 'Reset password', lede: 'We’ll email you a 6-digit code so you can choose a new password.', submit: 'Send code' },
  'reset-code': { title: 'Choose a new password', lede: '', submit: 'Save password' },
}

export function AuthPage() {
  const [mode, setMode] = useState<Mode>('sign-in')
  const [values, setValues] = useState({ email: '', username: '', password: '', code: '' })
  const [errors, setErrors] = useState<Errors>({})
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({})
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  // What the player asked to do while the age check is on screen: nothing (no check), make an account, or play as guest.
  const [ageCheck, setAgeCheck] = useState<'sign-up' | 'guest' | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const lastMode = useRef(mode)
  const wide = useMediaQuery('(min-width: 960px)')

  const fields: Field[] =
    mode === 'sign-up'
      ? ['email']
      : mode === 'reset'
        ? ['email']
        : mode === 'reset-code'
          ? ['code', 'password']
          : mode === 'verify'
            ? ['code']
            : ['email', 'password']

  // Counts down the "Send a new code" button.
  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  // Move focus to the heading when the form changes mode, so screen readers announce it.
  useEffect(() => {
    if (lastMode.current === mode) return
    lastMode.current = mode
    headingRef.current?.focus()
  }, [mode])

  // Local mode: sign-in also takes a username (e.g. the built-in `admin` account).
  const loginByName = mode === 'sign-in' && env.authBackend === 'local'

  function validate(field: Field, value: string): string | undefined {
    if (field === 'email' && loginByName) {
      if (!value.trim()) return 'Enter your email or username.'
      return value.includes('@') ? validateEmail(value) : undefined
    }
    if (field === 'email') return validateEmail(value)
    if (field === 'username') return validateUsername(value)
    if (field === 'code') return validateCode(value)
    // A new password (reset) follows the sign-up rules; signing in only needs something typed.
    return validatePassword(value, mode === 'sign-in' ? 'sign-in' : 'sign-up')
  }

  function update(field: Field, value: string) {
    const next =
      field === 'username' ? value.toLowerCase() : field === 'code' ? normalizeCode(value) : value
    setValues((v) => ({ ...v, [field]: next }))
    if (touched[field]) setErrors((e) => ({ ...e, [field]: validate(field, next) }))
    setFormError('')
  }

  function blur(field: Field) {
    if (!values[field]) return // don't nag on an untouched empty field
    setTouched((t) => ({ ...t, [field]: true }))
    setErrors((e) => ({ ...e, [field]: validate(field, values[field]) }))
  }

  function switchMode(next: Mode) {
    setMode(next)
    setErrors({})
    setTouched({})
    setFormError('')
    setNotice('')
    setValues((v) => ({ ...v, password: '', code: '' }))
  }

  function startVerification(email: string, message: string, next: Mode = 'verify') {
    switchMode(next)
    setNotice(message)
    setCooldown(RESEND_SECONDS)
    setValues((v) => ({ ...v, email }))
  }

  // Asks the API to email a 6-digit code: a sign-up code, or a password-reset code. In local mode it also hands the
  // code back, shown on screen.
  async function sendCode(email: string, purpose: 'sign-up' | 'reset' = 'sign-up'): Promise<string | undefined> {
    if (!authBackend) return undefined
    const { devCode } = purpose === 'reset' ? await authBackend.requestPasswordReset(email) : await authBackend.sendCode(email)
    return devCode
  }

  const devHint = (code?: string) => (code ? ` Local mode: your code is ${code}.` : '')

  function describe(error: unknown): string {
    return error instanceof ApiError
      ? friendlyApiError(error)
      : friendlyAuthError(error as { message?: string })
  }

  async function resendCode() {
    if (!authBackend || cooldown > 0) return
    setFormError('')
    const email = values.email.trim()
    let devCode: string | undefined
    try {
      devCode = await sendCode(email, mode === 'reset-code' ? 'reset' : 'sign-up')
    } catch (error) {
      setFormError(describe(error))
      return
    }
    setCooldown(RESEND_SECONDS)
    setNotice(`We sent a new code to ${email}.${devHint(devCode)}`)
  }

  // No email is asked for and no profile (guest or account) is made until the player has passed the age check.
  function afterAgeCheck(action: 'sign-up' | 'guest') {
    if (!ageGatePassed()) {
      setAgeCheck(action)
      return
    }
    setAgeCheck(null)
    if (action === 'sign-up') switchMode('sign-up')
    else void playAsGuest()
  }

  async function playAsGuest() {
    if (!authBackend || !ageGatePassed()) return
    setLoading(true)
    setFormError('')
    try {
      await authBackend.signInAsGuest()
      // AuthProvider picks up the session and the router sends the guest to Games.
    } catch (error) {
      setFormError(describe(error))
    } finally {
      setLoading(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const nextErrors: Errors = {}
    for (const f of fields) nextErrors[f] = validate(f, values[f])
    setErrors(nextErrors)
    setTouched(Object.fromEntries(fields.map((f) => [f, true])))
    const firstInvalid = fields.find((f) => nextErrors[f])
    if (firstInvalid) {
      document.getElementById(`auth-${firstInvalid}`)?.focus()
      return
    }
    if (!authBackend) return

    setLoading(true)
    setFormError('')
    const email = values.email.trim()

    try {
      if (mode === 'sign-in') {
        try {
          await authBackend.signInWithPassword(email, values.password)
        } catch (error) {
          // Signed up earlier but never entered the code: send a fresh one and continue from there.
          if ((error as { code?: string }).code === 'email_not_confirmed') {
            const devCode = await sendCode(email)
            startVerification(email, `Your email isn’t confirmed yet. We sent a new code to ${email}.${devHint(devCode)}`)
            return
          }
          throw error
        }
        // AuthProvider picks up the session and the router sends the user to Games.
      } else if (mode === 'sign-up') {
        if (!ageGatePassed()) {
          setAgeCheck('sign-up')
          return
        }
        // Step 1: confirm the email. The API emails a 6-digit code and creates the user once it is entered.
        const devCode = await sendCode(email)
        startVerification(email, `We sent a 6-digit code to ${email}.${devHint(devCode)}`)
      } else if (mode === 'verify') {
        await authBackend.verifyCode(email, values.code)
        // Step 2 done. The session is set, and the router sends a new user on to choose a username and password.
      } else if (mode === 'reset') {
        // Forgot password, step 1. The answer is the same whether or not the email has an account.
        const devCode = await sendCode(email, 'reset')
        startVerification(email, `If ${email} has an account, we’ve sent it a 6-digit code.${devHint(devCode)}`, 'reset-code')
      } else {
        // Step 2: the code and the new password. This saves it and signs in, and the router goes on to Games.
        await authBackend.resetPassword(email, values.code, values.password)
      }
    } catch (error) {
      setFormError(describe(error))
    } finally {
      setLoading(false)
    }
  }

  const copy = COPY[mode]

  return (
    <div className={styles.page}>
      {wide && (
        <aside className={styles.stage} aria-hidden="true">
          <BrandMark size={200} />
          <p className={styles.stageName}>BoardPlayable</p>
        </aside>
      )}

      <main className={styles.panel} id="main">
        {!wide && (
          <header className={styles.brand}>
            <Wordmark />
          </header>
        )}

        <div className={styles.formWrap}>
          {ageCheck ? (
            <AgeGate
              blocked={readAgeGate()?.passed === false}
              onPass={() => afterAgeCheck(ageCheck)}
              onBack={() => setAgeCheck(null)}
            />
          ) : (
          <>
          <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
            {copy.title}
          </h1>
          {copy.lede && <p className={styles.lede}>{copy.lede}</p>}
          {mode === 'sign-up' && (
            <p className={styles.lede}>
              By creating an account you agree to our <Link to="/terms">Terms</Link> and{' '}
              <Link to="/privacy">Privacy Policy</Link>. We use your email only to sign you in and keep your progress.
            </p>
          )}

          <form className={styles.form} onSubmit={submit} noValidate key={mode}>
            {mode !== 'verify' && mode !== 'reset-code' && (
              <TextField
                id="auth-email"
                label={loginByName ? 'Email or username' : 'Email'}
                type={loginByName ? 'text' : 'email'}
                name="email"
                autoComplete={loginByName ? 'username' : 'email'}
                inputMode={loginByName ? 'text' : 'email'}
                value={values.email}
                onChange={(e) => update('email', e.target.value)}
                onBlur={() => blur('email')}
                error={errors.email}
              />
            )}

            {(mode === 'verify' || mode === 'reset-code') && (
              <TextField
                id="auth-code"
                label="6-digit code"
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoFocus
                value={values.code}
                onChange={(e) => update('code', e.target.value)}
                onBlur={() => blur('code')}
                error={errors.code}
                hint="Codes expire after 10 minutes."
                trailing={
                  <Button
                    type="button"
                    variant="quiet"
                    className={styles.inlineLink}
                    onClick={resendCode}
                    disabled={cooldown > 0}
                  >
                    {cooldown > 0 ? `Send a new code (${cooldown}s)` : 'Send a new code'}
                  </Button>
                }
              />
            )}

            {(mode === 'sign-in' || mode === 'reset-code') && (
              <TextField
                id="auth-password"
                label={mode === 'reset-code' ? 'New password' : 'Password'}
                type="password"
                name="password"
                autoComplete={mode === 'reset-code' ? 'new-password' : 'current-password'}
                hint={mode === 'reset-code' ? 'At least 8 characters.' : undefined}
                value={values.password}
                onChange={(e) => update('password', e.target.value)}
                onBlur={() => blur('password')}
                error={errors.password}
                trailing={
                  mode === 'sign-in' && (
                    <Button type="button" variant="quiet" className={styles.inlineLink} onClick={() => switchMode('reset')}>
                      Forgot password?
                    </Button>
                  )
                }
              />
            )}

            <div aria-live="polite" className={styles.live}>
              {formError && (
                <p className={styles.formError} role="alert">
                  {formError}
                </p>
              )}
              {notice && !formError && <p className={styles.notice}>{notice}</p>}
            </div>

            <Button type="submit" block loading={loading}>
              {copy.submit}
            </Button>
          </form>

          {(mode === 'sign-in' || mode === 'sign-up') && (
            <div className={styles.guest}>
              <Button type="button" variant="secondary" block loading={loading} onClick={() => afterAgeCheck('guest')}>
                Play as guest
              </Button>
              <p className={styles.guestNote}>No email needed, but you can’t sign back in to a guest profile later.</p>
            </div>
          )}

          <p className={styles.switch}>
            {mode === 'verify' || mode === 'reset-code' ? (
              <>
                Wrong email?{' '}
                <Button type="button" variant="quiet" onClick={() => switchMode(mode === 'verify' ? 'sign-up' : 'reset')}>
                  Start over
                </Button>
              </>
            ) : mode === 'sign-in' ? (
              <>
                No account?{' '}
                <Button type="button" variant="quiet" onClick={() => afterAgeCheck('sign-up')}>
                  Create account
                </Button>
              </>
            ) : (
              <>
                {mode === 'sign-up' && 'Already have an account? '}
                <Button type="button" variant="quiet" onClick={() => switchMode('sign-in')}>
                  {mode === 'sign-up' ? 'Sign in' : 'Back to sign in'}
                </Button>
              </>
            )}
          </p>
          </>
          )}
          <LegalFooter />
        </div>
      </main>

    </div>
  )
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}
