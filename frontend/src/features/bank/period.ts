// The stretch of time the Activity list shows, in the player's own time zone.

export type Period = '7' | '30' | '90' | 'all' | 'custom'

export const PERIODS: { id: Period; label: string }[] = [
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: 'all', label: 'All' },
  { id: 'custom', label: 'Custom' },
]

/** Midnight at the start of the day `days` after the day of `at`. */
function dayStart(at: Date, days = 0): Date {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() + days)
}

/** A date input's value ("2026-12-13") as that day's midnight here, or null when it is empty. */
export function parseDay(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

/** A date as a date input's value. */
export function dayValue(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

/** [start, end) in ms, null for no limit. "7 days" is today and the 6 days before it. A custom range takes in the
 *  whole of both days it names. */
export function rangeOf(period: Period, from: string, to: string, now: Date): { start: number | null; end: number | null } {
  if (period === 'all') return { start: null, end: null }
  if (period === 'custom') {
    const start = parseDay(from)
    const last = parseDay(to)
    return { start: start?.getTime() ?? null, end: last ? dayStart(last, 1).getTime() : null }
  }
  return { start: dayStart(now, 1 - Number(period)).getTime(), end: null }
}

/** The heading over a day's moves. */
export function dayLabel(at: number, now: Date): string {
  const day = dayStart(new Date(at)).getTime()
  if (day === dayStart(now).getTime()) return 'Today'
  if (day === dayStart(now, -1).getTime()) return 'Yesterday'
  return new Date(at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}
