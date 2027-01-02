'use client'

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Clock, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Wheel, WheelGroup } from '@/components/ui/wheel-picker'
import { cn } from '@/lib/utils'

interface DateTimePickerProps {
  initialDate?: Date
  hasInitialTime?: boolean
  onSave: (date: Date, hasTime: boolean) => void
  onCancel: () => void
  mode?: 'date' | 'time' | 'datetime'
  minDate?: Date
  maxDate?: Date
  disabledDates?: Date[]
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

function getFirstWeekday(year: number, month: number) {
  const day = new Date(year, month, 1).getDay()
  return day === 0 ? 6 : day - 1
}

function normalizeDate(date: Date) {
  const next = new Date(date)
  next.setHours(0, 0, 0, 0)
  return next
}

function isDateDisabled(date: Date, minDate?: Date, maxDate?: Date, disabledDates: Date[] = []) {
  const normalized = normalizeDate(date)
  if (minDate && normalized < normalizeDate(minDate)) return true
  if (maxDate && normalized > normalizeDate(maxDate)) return true
  return disabledDates.some((d) => normalizeDate(d).getTime() === normalized.getTime())
}

// 12 comes first, as on a clock: index 0 is 12, index 1 is 1.
const HOURS = Array.from({ length: 12 }, (_, i) => String(i || 12).padStart(2, '0'))
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))
const MERIDIEMS = ['AM', 'PM']

/** A time added from scratch starts on a full hour, not at 12:33. */
function startingTime(date: Date, exact: boolean) {
  const hour = date.getHours()
  const minute = date.getMinutes()
  if (exact || minute === 0) return { hour, minute }
  return { hour: Math.min(hour + 1, 23), minute: 0 }
}

function safeDate(d: Date | undefined | null): Date {
  if (d instanceof Date && !isNaN(d.getTime())) return d
  return new Date()
}

type DateView = 'calendar' | 'year'

export const DateTimePicker = ({
  initialDate,
  hasInitialTime = false,
  onSave,
  onCancel,
  mode = 'datetime',
  minDate,
  maxDate,
  disabledDates = [],
}: DateTimePickerProps) => {
  const showDateSection = mode !== 'time'
  const showTimeSection = mode !== 'date'

  const [timeEnabled, setTimeEnabled] = useState(mode === 'time' || hasInitialTime)
  const [dateView, setDateView] = useState<DateView>('calendar')
  const [selected, setSelected] = useState<Date>(() => safeDate(initialDate))
  const [viewMonth, setViewMonth] = useState(selected.getMonth())
  const [viewYear, setViewYear] = useState(selected.getFullYear())
  // 24-hour clock. The wheels show it as hour, minute and AM/PM.
  const [time, setTime] = useState(() => startingTime(selected, timeEnabled))
  const isPM = time.hour >= 12

  const daysInMonth = getDaysInMonth(viewYear, viewMonth)
  const firstWeekday = getFirstWeekday(viewYear, viewMonth)
  const today = new Date()
  const yearOptions = useMemo(() => Array.from({ length: 15 }, (_, i) => viewYear - 2 + i), [viewYear])

  const weekdayLabel = selected.toLocaleDateString('en-US', { weekday: 'short' })
  const monthShort = selected.toLocaleDateString('en-US', { month: 'short' })

  function handleSelectDate(day: number) {
    const next = new Date(selected)
    next.setFullYear(viewYear, viewMonth, day)
    if (isDateDisabled(next, minDate, maxDate, disabledDates)) return
    setSelected(next)
  }

  function handleSelectYear(year: number) {
    setViewYear(year)
    const next = new Date(selected)
    next.setFullYear(year)
    setSelected(next)
    setDateView('calendar')
  }

  function handleSave() {
    const final = new Date(selected)
    const effectiveHasTime = showTimeSection && timeEnabled
    if (effectiveHasTime) {
      final.setHours(time.hour, time.minute, 0, 0)
    } else {
      final.setHours(0, 0, 0, 0)
    }
    onSave(final, effectiveHasTime)
  }

  const navBtnCls = 'tap-target flex items-center justify-center rounded-full border border-border transition hover:border-[var(--border-focus)] hover:bg-[var(--brand-tint)]'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose date and time"
      className="w-[calc(100vw-2rem)] max-w-[22rem] overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground"
      onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}
    >
      {/* ── DATE SECTION ─────────────────────────────── */}
      {showDateSection && (
        <>
          {/* Date header — brand-tint background, visually distinct but not dark */}
          <div className="bg-[var(--brand-tint)] border-b border-border px-5 pt-4 pb-3">
            <button
              type="button"
              onClick={() => setDateView(v => v === 'calendar' ? 'year' : 'calendar')}
              className="group flex items-baseline gap-2"
              aria-label="Tap to change year"
            >
              <span className={cn(
                'text-2xl font-semibold transition-colors',
                dateView === 'year' ? 'text-muted-foreground' : 'text-foreground group-hover:text-[var(--brand-text)]'
              )}>
                {weekdayLabel}, {selected.getDate()} {monthShort}
              </span>
              <span className={cn(
                'text-sm font-medium transition-colors',
                dateView === 'year' ? 'text-[var(--brand-text)]' : 'text-muted-foreground'
              )}>
                {viewYear}
              </span>
            </button>
          </div>

          {dateView === 'calendar' ? (
            <div className="px-4 py-3">
              {/* Month nav */}
              <div className="mb-2 flex items-center justify-between">
                <button type="button" aria-label="Previous month" className={navBtnCls}
                  onClick={() => {
                    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1) }
                    else setViewMonth(m => m - 1)
                  }}
                >
                  <ChevronLeft size={18} />
                </button>
                <p className="text-sm font-semibold text-foreground">{MONTHS[viewMonth]} {viewYear}</p>
                <button type="button" aria-label="Next month" className={navBtnCls}
                  onClick={() => {
                    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1) }
                    else setViewMonth(m => m + 1)
                  }}
                >
                  <ChevronRight size={18} />
                </button>
              </div>

              {/* Weekday headers */}
              <div className="grid grid-cols-7 mb-1">
                {WEEKDAYS.map((day, i) => (
                  <div key={`${day}-${i}`} className="py-1 text-center text-xs font-medium text-muted-foreground">{day}</div>
                ))}
              </div>

              {/* Days grid */}
              <div className="grid grid-cols-7">
                {Array.from({ length: firstWeekday }).map((_, i) => <div key={`e-${i}`} />)}
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                  const isSelected = selected.getDate() === day && selected.getMonth() === viewMonth && selected.getFullYear() === viewYear
                  const isToday = today.getDate() === day && today.getMonth() === viewMonth && today.getFullYear() === viewYear
                  const disabled = isDateDisabled(new Date(viewYear, viewMonth, day), minDate, maxDate, disabledDates)
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-label={`${MONTHS[viewMonth]} ${day}, ${viewYear}`}
                      onClick={() => handleSelectDate(day)}
                      disabled={disabled}
                      className={cn(
                        'tap-target mx-auto rounded-full text-sm font-medium transition active:scale-95',
                        disabled && 'cursor-not-allowed opacity-40',
                        isSelected ? 'mark-pop bg-[var(--brand-action)] font-semibold text-white' :
                        isToday ? 'font-semibold text-[var(--brand-text)] ring-1 ring-inset ring-[var(--brand)]' :
                        'text-foreground hover:bg-[var(--brand-tint)]'
                      )}
                    >
                      {day}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="max-h-60 divide-y divide-border overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
              {yearOptions.map((year) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => handleSelectYear(year)}
                  className={cn(
                    'w-full px-6 py-3 text-left transition hover:bg-accent',
                    year === viewYear ? 'text-xl font-semibold text-[var(--brand-text)]' : 'text-base font-medium text-foreground/70'
                  )}
                >
                  {year}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── TIME SECTION ────────────────────────────── */}
      {showTimeSection && (
        <div className="border-t border-border">
          {!timeEnabled ? (
            <button
              type="button"
              onClick={() => setTimeEnabled(true)}
              className="flex w-full items-center gap-2 px-5 py-3 text-sm font-medium text-muted-foreground transition-colors hover:text-[var(--brand-text)]"
            >
              <Clock size={15} />
              Add time
            </button>
          ) : (
            <div className="relative bg-muted px-14">
              <WheelGroup>
                <Wheel
                  label="Hour"
                  items={HOURS}
                  value={time.hour % 12}
                  onChange={(i) => setTime((t) => ({ ...t, hour: i + (t.hour >= 12 ? 12 : 0) }))}
                  loop
                />
                <Wheel
                  label="Minute"
                  items={MINUTES}
                  value={time.minute}
                  onChange={(minute) => setTime((t) => ({ ...t, minute }))}
                  loop
                  notchStep={5}
                />
                <Wheel
                  label="AM or PM"
                  items={MERIDIEMS}
                  value={isPM ? 1 : 0}
                  onChange={(i) => setTime((t) => ({ ...t, hour: (t.hour % 12) + i * 12 }))}
                />
              </WheelGroup>
              {/* Remove time */}
              <button
                type="button"
                onClick={() => setTimeEnabled(false)}
                className="absolute top-1/2 right-2 -translate-y-1/2 tap-target flex items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
                aria-label="Remove time"
              >
                <X size={16} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="grid grid-cols-2 gap-2 border-t border-border bg-muted/40 px-4 py-3">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" onClick={handleSave}>
          Save
        </Button>
      </div>
    </div>
  )
}

export default DateTimePicker
