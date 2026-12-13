import { describe, expect, it } from 'vitest'
import { dayLabel, rangeOf } from './period'

const now = new Date(2026, 11, 13, 15, 30)

describe('rangeOf', () => {
  it('counts today as the first of the days', () => {
    expect(rangeOf('7', '', '', now)).toEqual({ start: new Date(2026, 11, 7).getTime(), end: null })
  })

  it('takes in the whole of both days of a custom range', () => {
    expect(rangeOf('custom', '2026-12-01', '2026-12-05', now)).toEqual({
      start: new Date(2026, 11, 1).getTime(),
      end: new Date(2026, 11, 6).getTime(),
    })
  })

  it('leaves out a limit that is not filled in', () => {
    expect(rangeOf('custom', '', '2026-12-05', now).start).toBeNull()
    expect(rangeOf('all', '2026-12-01', '2026-12-05', now)).toEqual({ start: null, end: null })
  })
})

describe('dayLabel', () => {
  it('names today and yesterday', () => {
    expect(dayLabel(new Date(2026, 11, 13, 1).getTime(), now)).toBe('Today')
    expect(dayLabel(new Date(2026, 11, 12, 23).getTime(), now)).toBe('Yesterday')
  })
})
