'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Wheel, WheelGroup } from '@/components/ui/wheel-picker'

interface DurationPickerProps {
  value: number // total minutes
  onChange: (minutes: number) => void
  onClose: () => void
}

export function DurationPicker({ value, onChange, onClose }: DurationPickerProps) {
  const [hours, setHours] = useState(() => Math.floor(value / 60))
  const [minutes, setMinutes] = useState(() => value % 60)

  // Steps of five minutes. A length set elsewhere, such as 33 minutes or 30
  // hours, gets its own row so that saving does not change it.
  const [hourChoices] = useState(() => Array.from({ length: Math.max(24, hours + 1) }, (_, i) => i))
  const [minuteChoices] = useState(() =>
    [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), minutes])].sort((a, b) => a - b)
  )

  const headerLabel = (() => {
    if (!hours && !minutes) return '—'
    const parts: string[] = []
    if (hours > 0) parts.push(`${hours}h`)
    if (minutes > 0) parts.push(`${minutes}m`)
    return parts.join(' ')
  })()

  function handleSave() {
    onChange(hours * 60 + minutes)
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Set duration"
      className="w-[calc(100vw-2rem)] max-w-72 overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground"
      onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}
    >
      {/* Header band — matches DateTimePicker style exactly */}
      <div className="border-b border-border bg-[var(--brand-tint)] px-5 pt-4 pb-3">
        <p className="text-xs font-medium text-muted-foreground">Duration</p>
        <p className="mt-0.5 text-2xl font-semibold text-foreground">{headerLabel}</p>
      </div>

      <div className="bg-muted px-5">
        <WheelGroup>
          <Wheel
            label="Hours"
            items={hourChoices.map((h) => `${h} h`)}
            value={hours}
            onChange={setHours}
            loop
            className="w-24"
          />
          <Wheel
            label="Minutes"
            items={minuteChoices.map((m) => `${m} min`)}
            value={minuteChoices.indexOf(minutes)}
            onChange={(i) => setMinutes(minuteChoices[i])}
            loop
            className="w-24"
          />
        </WheelGroup>
      </div>

      {/* Footer — matches DateTimePicker footer exactly */}
      <div className="grid grid-cols-2 gap-2 border-t border-border bg-muted/40 px-4 py-3">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" onClick={handleSave}>
          Save
        </Button>
      </div>
    </div>
  )
}
