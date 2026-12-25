import { describe, expect, it } from 'vitest'
import { DAYS_SHOWN, lastDays, liveStreak, shareText, untilNext, withResult } from '../daily'

describe('the daily record', () => {
  it('keeps the best of a day, never loses a win, and forgets after a fortnight', () => {
    let log = withResult({ '2026-12-01': { waves: 9, won: false }, '2026-12-12': { waves: 9, won: false } }, '2026-12-25', 24, true)
    log = withResult(log, '2026-12-25', 3, false)
    expect(log).toEqual({ '2026-12-12': { waves: 9, won: false }, '2026-12-25': { waves: 24, won: true } })
  })

  it('lays the days out oldest first, across a month end', () => {
    const days = lastDays({ '2026-02-28': { waves: 5, won: false } }, '2026-03-01')
    expect(days).toHaveLength(DAYS_SHOWN)
    expect(days.at(-1)).toEqual({ date: '2026-03-01', entry: null })
    expect(days.at(-2)).toEqual({ date: '2026-02-28', entry: { waves: 5, won: false } })
  })

  it('a streak lives until a whole day is missed', () => {
    const raw = { date: '2026-12-24', waves: 7, streak: 4 }
    expect(liveStreak(raw, '2026-12-24')).toBe(4)
    expect(liveStreak(raw, '2026-12-25')).toBe(4)
    expect(liveStreak(raw, '2026-12-26')).toBe(0)
    expect(liveStreak(null, '2026-12-26')).toBe(0)
  })

  it('counts down to midnight UTC and shares a plain result', () => {
    expect(untilNext(Date.parse('2026-12-25T20:30:00Z'))).toBe('3h 30m')
    expect(untilNext(Date.parse('2026-12-25T23:59:30Z'))).toBe('1m')
    expect(shareText('2026-12-25', { waves: 13, won: false }, 3, 'https://x/')).toBe('Spirefall daily 2026-12-25 · Market Day\n🟩🟩🟩🟩⬛⬛⬛⬛ wave 13 · 3-day streak\nhttps://x/')
  })
})
