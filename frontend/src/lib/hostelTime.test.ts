import { describe, it, expect } from 'vitest'
import { hostelToday } from './hostelTime'

describe('hostelToday', () => {
  it('uses India time, not UTC, just after midnight', () => {
    // 19:00 UTC on Tuesday 22 Dec is 00:30 on Wednesday 23 Dec in India.
    expect(hostelToday(new Date('2026-12-22T19:00:00Z'))).toEqual({ date: '2026-12-23', dayIndex: 2 })
  })

  it('stays on the same day until midnight in India', () => {
    // 18:29 UTC is 23:59 in India.
    expect(hostelToday(new Date('2026-12-22T18:29:00Z'))).toEqual({ date: '2026-12-22', dayIndex: 1 })
  })

  it('maps Sunday to the last slot', () => {
    expect(hostelToday(new Date('2026-12-27T06:00:00Z')).dayIndex).toBe(6)
  })
})
