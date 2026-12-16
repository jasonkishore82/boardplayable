import { Link } from 'react-router-dom'
import { saveConsent, useConsentChosen } from '../lib/consent'
import { Button } from './Button'
import styles from './ConsentBanner.module.css'

/**
 * Tells first-time visitors what the site stores, and records their choice. Only necessary storage is used, and that is
 * the default: there is nothing optional to opt in to today, so the only choice is "necessary only". If optional
 * analytics are ever added, add an "Allow analytics" button here that calls saveConsent(true), and gate the analytics
 * on canLoadAnalytics() (src/lib/consent.ts).
 */
export function ConsentBanner() {
  const chosen = useConsentChosen()
  if (chosen) return null
  return (
    <div className={styles.banner} role="region" aria-label="Privacy">
      <p className={styles.text}>
        We only store what the site needs to work: your sign-in and settings. No analytics, ads or tracking cookies.{' '}
        <Link to="/privacy">Privacy Policy</Link>
      </p>
      <Button type="button" variant="secondary" onClick={() => saveConsent(false)}>
        OK, necessary only
      </Button>
    </div>
  )
}
