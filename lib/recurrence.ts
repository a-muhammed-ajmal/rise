// Recurrence engine for tasks — parses / formats a subset of iCal RRULE and
// computes the next due date for spawn-on-complete. Pure and dependency-light
// (date-fns only) so it is fully unit-testable.
//
// Supported rule grammar (semicolon-delimited RRULE parts):
//   FREQ=DAILY|WEEKLY|MONTHLY|YEARLY   (required)
//   INTERVAL=<n>                        (optional, default 1)
//   BYDAY=MO,TU,...                     (optional, only meaningful for WEEKLY)
//   UNTIL=YYYYMMDD                       (optional, inclusive end date)
//   COUNT=<n>                            (optional, remaining occurrences)
//   BYMONTHDAY=<n>                      (MONTHLY/YEARLY; written by nextOccurrence
//                                        only, when a month was too short for the
//                                        day: the 31st returns after 28 February)
//
// Examples:
//   Daily          → "FREQ=DAILY"
//   Weekdays       → "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"
//   Bi-weekly M/W  → "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE"
//   Monthly, 6×    → "FREQ=MONTHLY;COUNT=6"

import {
  addDays,
  addWeeks,
  addMonths,
  parseISO,
  format,
  getDaysInMonth,
  isAfter,
  isLastDayOfMonth,
  isValid,
  setDate,
  startOfWeek,
  getDay,
} from 'date-fns'

export type Weekday = 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU'
export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'

export interface RecurrenceSpec {
  freq: Frequency
  /** How many freq-units between occurrences (≥ 1). */
  interval: number
  /** WEEKLY only: which weekdays. Empty means "same weekday as the start date". */
  byday: Weekday[]
  /** Inclusive end date 'YYYY-MM-DD', or null for no end. */
  until: string | null
  /** Remaining occurrence count, or null for unbounded. */
  count: number | null
  /** MONTHLY / YEARLY: the day to return to after a month too short for it. */
  monthDay?: number
}

/** Monday-first weekday order (matches the app's calendars). */
export const WEEKDAYS: Weekday[] = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

const WEEKDAY_LABEL: Record<Weekday, string> = {
  MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat', SU: 'Sun',
}

// getDay(): 0=Sun … 6=Sat
const DOW_TO_WEEKDAY: Weekday[] = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

/** The Weekday of a 'YYYY-MM-DD' date. */
export function weekdayOf(dateISO: string): Weekday {
  return DOW_TO_WEEKDAY[getDay(parseISO(dateISO))]
}

// ─── Parse / format ──────────────────────────────────────────────────────────

export const FREQUENCIES: readonly Frequency[] = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'YEARLY',
]

export function isFrequency(value: unknown): value is Frequency {
  return typeof value === 'string' && FREQUENCIES.some((freq) => freq === value)
}

export function isWeekday(value: unknown): value is Weekday {
  return typeof value === 'string' && WEEKDAYS.some((day) => day === value)
}

/** Parse an RRULE string into a spec, or null if absent/invalid. */
export function parseRule(rule: string | null | undefined): RecurrenceSpec | null {
  if (!rule) return null
  const parts = new Map<string, string>()
  for (const seg of rule.split(';')) {
    const [k, v] = seg.split('=')
    if (k && v) parts.set(k.trim().toUpperCase(), v.trim())
  }
  const freqRaw = parts.get('FREQ')?.toUpperCase()
  if (!isFrequency(freqRaw)) return null

  const intervalRaw = parseInt(parts.get('INTERVAL') ?? '1', 10)
  const interval = Number.isFinite(intervalRaw) && intervalRaw >= 1 ? intervalRaw : 1

  const byday = (parts.get('BYDAY') ?? '')
    .split(',')
    .map((d) => d.trim().toUpperCase())
    .filter(isWeekday)

  const untilRaw = parts.get('UNTIL')
  const until = untilRaw && /^\d{8}/.test(untilRaw)
    ? `${untilRaw.slice(0, 4)}-${untilRaw.slice(4, 6)}-${untilRaw.slice(6, 8)}`
    : null

  const countRaw = parts.get('COUNT')
  const countNum = countRaw ? parseInt(countRaw, 10) : NaN
  const count = Number.isFinite(countNum) && countNum >= 1 ? countNum : null

  const monthDayNum = parseInt(parts.get('BYMONTHDAY') ?? '', 10)
  const monthDay = monthDayNum >= 1 && monthDayNum <= 31 ? monthDayNum : undefined

  return { freq: freqRaw, interval, byday, until, count, monthDay }
}

/** Serialize a spec back to an RRULE string. */
export function formatRule(spec: RecurrenceSpec): string {
  const parts = [`FREQ=${spec.freq}`]
  if (spec.interval > 1) parts.push(`INTERVAL=${spec.interval}`)
  if (spec.freq === 'WEEKLY' && spec.byday.length > 0) {
    // Emit in canonical Monday-first order.
    const ordered = WEEKDAYS.filter((d) => spec.byday.includes(d))
    parts.push(`BYDAY=${ordered.join(',')}`)
  }
  if (spec.monthDay && (spec.freq === 'MONTHLY' || spec.freq === 'YEARLY')) {
    parts.push(`BYMONTHDAY=${spec.monthDay}`)
  }
  if (spec.until) parts.push(`UNTIL=${spec.until.replace(/-/g, '')}`)
  if (spec.count != null) parts.push(`COUNT=${spec.count}`)
  return parts.join(';')
}

/**
 * Whether a rule repeats exactly as it says. parseRule drops the parts it does
 * not know, so that a stored rule still repeats; a new rule with such a part
 * (the first Monday, the last day of the month) would land on other days than
 * was asked, so it should be refused instead.
 */
export function isSupportedRule(rule: string, dueDate?: string | null): boolean {
  const spec = parseRule(rule)
  if (!spec) return false
  const kept = formatRule(spec).split(';')
  const exact = rule
    .split(';')
    .filter((part) => part.trim())
    .every((part) => {
      const [key, value = ''] = part.split('=').map((text) => text.trim().toUpperCase())
      switch (key) {
        case 'INTERVAL':
          return value === String(spec.interval)
        case 'BYDAY':
          return spec.freq === 'WEEKLY' && value.split(',').length === spec.byday.length
        case 'UNTIL':
          return /^\d{8}(T\d{6}Z?)?$/.test(value) && isValid(parseISO(spec.until ?? ''))
        default:
          return kept.includes(`${key}=${value}`)
      }
    })
  // Monthly and yearly rules run on the due date's day, so a day of the month
  // is right only next to a due date on that day.
  const sameDay =
    !spec.monthDay ||
    (!!dueDate && seriesDay(parseISO(dueDate), spec.monthDay) === spec.monthDay)
  return exact && sameDay
}

// ─── Human description ───────────────────────────────────────────────────────

const WEEKDAY_SET = new Set(['MO', 'TU', 'WE', 'TH', 'FR'])

/** Short human label, e.g. "Every 2 weeks on Mon, Wed · ends after 5". */
export function describeRecurrence(rule: string | null | undefined): string {
  const spec = parseRule(rule)
  if (!spec) return 'None'

  let base: string
  if (spec.freq === 'WEEKLY' && spec.byday.length === 5 && spec.byday.every((d) => WEEKDAY_SET.has(d))) {
    base = 'Weekdays'
  } else if (spec.interval === 1) {
    base = { DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly', YEARLY: 'Yearly' }[spec.freq]
  } else {
    const unit = { DAILY: 'days', WEEKLY: 'weeks', MONTHLY: 'months', YEARLY: 'years' }[spec.freq]
    base = `Every ${spec.interval} ${unit}`
  }

  if (spec.freq === 'WEEKLY' && spec.byday.length > 0 && base !== 'Weekdays') {
    const days = WEEKDAYS.filter((d) => spec.byday.includes(d)).map((d) => WEEKDAY_LABEL[d])
    base += ` on ${days.join(', ')}`
  }

  if (spec.count != null) base += ` · ends after ${spec.count}`
  else if (spec.until) base += ` · until ${spec.until}`
  return base
}

// ─── Next occurrence ─────────────────────────────────────────────────────────

/** The next chosen weekday of the same week, or the first one `interval` weeks on. */
function nextWeeklyByday(from: Date, interval: number, byday: Weekday[]): Date {
  const weekStart = startOfWeek(from, { weekStartsOn: 1 })
  const days = WEEKDAYS.flatMap((day, index) => (byday.includes(day) ? [index] : []))
  const today = WEEKDAYS.indexOf(DOW_TO_WEEKDAY[getDay(from)])
  const later = days.find((index) => index > today)
  return later !== undefined
    ? addDays(weekStart, later)
    : addDays(addWeeks(weekStart, interval), days[0])
}

/**
 * The day of the month a series runs on. `monthDay` counts only while the date
 * sits at the end of a month too short for it; once the user has moved the task
 * to another day, that day is the series' day.
 */
function seriesDay(from: Date, monthDay: number | undefined): number {
  const day = from.getDate()
  return monthDay && monthDay > day && isLastDayOfMonth(from) ? monthDay : day
}

function stepMonths(from: Date, months: number, monthDay: number | undefined): Date {
  const month = addMonths(from, months)
  return setDate(month, Math.min(seriesDay(from, monthDay), getDaysInMonth(month)))
}

/**
 * The next due date strictly after `fromISO` ('YYYY-MM-DD'), honoring FREQ,
 * INTERVAL, BYDAY and UNTIL. Returns 'YYYY-MM-DD', or null if the rule has no
 * further occurrence (past UNTIL, or not recurring).
 *
 * COUNT is NOT applied here — the caller decrements it via {@link decrementCount}
 * as instances are spawned.
 */
export function nextDueDate(rule: string | null | undefined, fromISO: string): string | null {
  const spec = parseRule(rule)
  if (!spec) return null
  const from = parseISO(fromISO)

  let next: Date
  switch (spec.freq) {
    case 'DAILY':
      next = addDays(from, spec.interval)
      break
    case 'WEEKLY':
      next = spec.byday.length > 0
        ? nextWeeklyByday(from, spec.interval, spec.byday)
        : addWeeks(from, spec.interval)
      break
    case 'MONTHLY':
      next = stepMonths(from, spec.interval, spec.monthDay)
      break
    case 'YEARLY':
      next = stepMonths(from, 12 * spec.interval, spec.monthDay)
      break
  }

  // An absurd interval runs off the end of the calendar.
  if (!isValid(next) || next.getFullYear() > 9999) return null
  if (spec.until && isAfter(next, parseISO(spec.until))) return null
  return format(next, 'yyyy-MM-dd')
}

/**
 * Returns the rule with COUNT decremented by one, or null if that would exhaust
 * it (COUNT was 1). Rules without a COUNT are returned unchanged.
 */
export function decrementCount(rule: string | null | undefined): string | null {
  const spec = parseRule(rule)
  if (!spec) return null
  if (spec.count == null) return formatRule(spec)
  if (spec.count <= 1) return null
  return formatRule({ ...spec, count: spec.count - 1 })
}

/**
 * The occurrence after `fromISO` and the rule it carries on with, or null when
 * the series does not repeat or ends here (COUNT or UNTIL).
 */
export function nextOccurrence(
  rule: string | null | undefined,
  fromISO: string,
): { date: string; rule: string } | null {
  const date = nextDueDate(rule, fromISO)
  const rest = parseRule(decrementCount(rule))
  if (!date || !rest) return null
  const day = seriesDay(parseISO(fromISO), rest.monthDay)
  // Written down only when the month cut the day short, so that a normal rule
  // stays as the user made it.
  const monthDay = day > parseISO(date).getDate() ? day : undefined
  return { date, rule: formatRule({ ...rest, monthDay }) }
}
