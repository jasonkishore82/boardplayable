import { useSyncExternalStore } from 'react'
import { ageGatePassed } from './ageGate'

// The player's storage and tracking choice, kept on this device.
//
// Board Playable uses only strictly necessary storage today: the sign-in session, and settings such as the theme, kept
// in local storage. It sets no tracking cookies and loads no analytics, ads, session replay or third-party embeds.
// The default is "necessary only". Anything optional added later must check canLoadAnalytics() before it loads,
// and must never record keystrokes, form fields (email, password) or whole sessions.

const KEY = 'bp_consent'

export type Consent = { analytics: boolean; at: number }

const listeners = new Set<() => void>()
let cached: string | null | undefined

function raw(): string | null {
  if (cached === undefined) {
    try {
      cached = localStorage.getItem(KEY)
    } catch {
      cached = null
    }
  }
  return cached
}

export function readConsent(): Consent | null {
  const value = raw()
  if (!value) return null
  try {
    const c = JSON.parse(value) as Consent
    return typeof c?.analytics === 'boolean' && typeof c.at === 'number' ? c : null
  } catch {
    return null
  }
}

export function saveConsent(analytics: boolean): void {
  cached = JSON.stringify({ analytics, at: Date.now() } satisfies Consent)
  try {
    localStorage.setItem(KEY, cached)
  } catch {
    // Storage blocked: the choice holds for this visit.
  }
  listeners.forEach((listener) => listener())
}

/** Whether optional analytics may load: only after an explicit opt-in, and never for anyone who hasn't passed the
 *  age check (so never for children). Nothing calls this yet because there are no analytics. */
export function canLoadAnalytics(): boolean {
  return readConsent()?.analytics === true && ageGatePassed()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True once the player has made a choice (so the banner can stay hidden). */
export function useConsentChosen(): boolean {
  return useSyncExternalStore(subscribe, () => raw() !== null, () => true)
}
