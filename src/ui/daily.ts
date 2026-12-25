import { decreeFor, DECREES } from '../engine/decrees'
import { dailySeed, loadDailyRaw, type DailyBest } from './prefs'

// The daily's record: the best of each day, a fortnight deep, and the streak.

const LOG_KEY = 'spirefall-daily-log'
const DAY_MS = 86_400_000
export const DAYS_SHOWN = 14

export interface DailyEntry {
  waves: number
  won: boolean
}
export type DailyLog = Record<string, DailyEntry>

const DATE = /^\d{4}-\d{2}-\d{2}$/

export const today = (): string => dailySeed().slice('daily-'.length)
export const dayBefore = (date: string, days = 1): string => new Date(Date.parse(date) - days * DAY_MS).toISOString().slice(0, 10)

/** The best of a day stands; only a better showing replaces it, and a win is never lost. */
export function withResult(log: DailyLog, date: string, waves: number, won: boolean): DailyLog {
  const prior = log[date]
  const oldest = dayBefore(date, DAYS_SHOWN - 1)
  const kept = Object.fromEntries(Object.entries(log).filter(([day]) => day >= oldest))
  return { ...kept, [date]: { waves: Math.max(waves, prior?.waves ?? 0), won: won || (prior?.won ?? false) } }
}

/** Oldest first, ending on `date`; a day not played is null. */
export function lastDays(log: DailyLog, date: string): { date: string; entry: DailyEntry | null }[] {
  return Array.from({ length: DAYS_SHOWN }, (_, i) => {
    const day = dayBefore(date, DAYS_SHOWN - 1 - i)
    return { date: day, entry: log[day] ?? null }
  })
}

/** The chain as it stands: alive if its last link is today or yesterday. */
export function liveStreak(raw: DailyBest | null, date: string): number {
  return raw && (raw.date === date || raw.date === dayBefore(date)) ? (raw.streak ?? 1) : 0
}

/** Whole hours and minutes until the next one. */
export function untilNext(now: number): string {
  const minutes = Math.ceil((DAY_MS - (now % DAY_MS)) / 60_000)
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`
}

export function shareText(date: string, entry: DailyEntry, streak: number, url: string): string {
  const decree = decreeFor(`daily-${date}`)
  const bar = Array.from({ length: 8 }, (_, i) => (entry.waves >= (i + 1) * 3 ? '🟩' : '⬛')).join('')
  return [
    `Spirefall daily ${date}${decree ? ` · ${DECREES[decree].name}` : ''}`,
    `${bar} ${entry.won ? 'the Spire stands' : `wave ${entry.waves}`}${streak > 1 ? ` · ${streak}-day streak` : ''}`,
    url,
  ].join('\n')
}

export function loadDailyLog(): DailyLog {
  const log: DailyLog = {}
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LOG_KEY) ?? '{}')
    for (const [day, entry] of Object.entries(raw as Record<string, Partial<DailyEntry> | null>)) {
      if (DATE.test(day) && Number.isInteger(entry?.waves) && entry!.waves! >= 0) log[day] = { waves: entry!.waves!, won: entry!.won === true }
    }
  } catch {
    // An unreadable log starts again.
  }
  // The record from before there was a log.
  const best = loadDailyRaw()
  if (best && DATE.test(best.date) && !log[best.date]) log[best.date] = { waves: best.waves, won: best.waves >= 24 }
  return log
}

export function saveDailyResult(date: string, waves: number, won: boolean): void {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(withResult(loadDailyLog(), date, waves, won)))
  } catch {
    // unsaved is fine
  }
}
