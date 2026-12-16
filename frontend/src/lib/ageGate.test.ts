import { describe, expect, it } from 'vitest'
import { ageOn } from './ageGate'

describe('ageOn', () => {
  const today = new Date(2026, 11, 16) // 16 December 2026

  it('counts a birthday that has passed this year', () => {
    expect(ageOn('2008-12-16', today)).toBe(18)
    expect(ageOn('2008-01-01', today)).toBe(18)
  })

  it('does not count a birthday still to come', () => {
    expect(ageOn('2008-12-17', today)).toBe(17)
    expect(ageOn('2013-12-31', today)).toBe(12)
  })

  it('rejects dates that are invalid, in the future or absurd', () => {
    expect(ageOn('', today)).toBeNull()
    expect(ageOn('2001-02-30', today)).toBeNull()
    expect(ageOn('2030-01-01', today)).toBeNull()
    expect(ageOn('1800-01-01', today)).toBeNull()
  })
})
