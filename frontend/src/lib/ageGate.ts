// The age check shown before anyone gives an email or makes a profile (guest or account).
//
// The minimum age is 18 everywhere: India's DPDP Act treats everyone under 18 as a child (verifiable parental consent
// needed), which also covers COPPA (under 13, US) and the GDPR's ages of digital consent (13 to 16, EU).
//
// The birth date is used once to work out the answer and then forgotten. Only the answer (passed or not) and when it was
// given are kept, on this device, never with an email address.

export const MIN_AGE = 18

const KEY = 'bp_age_gate'
/** A failed check is remembered for a day, so going back and picking an older date doesn't get past it at once. */
const FAIL_HOLD_MS = 24 * 60 * 60 * 1000

export type AgeGate = { passed: boolean; at: number }

export function readAgeGate(now = Date.now()): AgeGate | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const gate = JSON.parse(raw) as AgeGate
    if (typeof gate?.passed !== 'boolean' || typeof gate.at !== 'number') return null
    if (!gate.passed && now - gate.at > FAIL_HOLD_MS) return null
    return gate
  } catch {
    return null
  }
}

/** Full years between a birth date (YYYY-MM-DD) and `today`, or null when the date isn't a real past date. */
export function ageOn(birthDate: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const born = new Date(y, mo - 1, d)
  if (born.getFullYear() !== y || born.getMonth() !== mo - 1 || born > today || y < today.getFullYear() - 120) return null
  let age = today.getFullYear() - y
  if (today.getMonth() < mo - 1 || (today.getMonth() === mo - 1 && today.getDate() < d)) age -= 1
  return age
}

/** Checks a birth date, remembers only pass or fail with the time, and returns the result. Null for an invalid date. */
export function recordAgeGate(birthDate: string, now = new Date()): AgeGate | null {
  const age = ageOn(birthDate, now)
  if (age === null) return null
  const gate: AgeGate = { passed: age >= MIN_AGE, at: now.getTime() }
  try {
    localStorage.setItem(KEY, JSON.stringify(gate))
  } catch {
    // Storage blocked: the answer still holds for this visit.
  }
  return gate
}

export function ageGatePassed(): boolean {
  return readAgeGate()?.passed === true
}
