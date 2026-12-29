'use client'

import { useState } from 'react'
import { ChevronUp, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface DurationPickerProps {
  value: number // total minutes
  onChange: (minutes: number) => void
  onClose: () => void
}

export function DurationPicker({ value, onChange, onClose }: DurationPickerProps) {
  const [hours, setHours] = useState(() => Math.floor(value / 60))
  const [minutes, setMinutes] = useState(() => {
    const m = value % 60
    return Math.round(m / 5) * 5 % 60
  })

  const headerLabel = (() => {
    if (!hours && !minutes) return '—'
    const parts: string[] = []
    if (hours > 0) parts.push(`${hours}h`)
    if (minutes > 0) parts.push(`${minutes}m`)
    return parts.join(' ')
  })()

  function adjustHours(delta: number) {
    setHours(h => Math.max(0, Math.min(23, h + delta)))
  }

  function adjustMinutes(delta: number) {
    setMinutes(m => {
      const next = m + delta * 5
      if (next < 0) return 55
      if (next >= 60) return 0
      return next
    })
  }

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

      {/* Hour / minute spinners */}
      <div className="flex items-start justify-center gap-6 px-4 py-5">
        {/* Hours */}
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => adjustHours(1)}
            className="w-11 h-11 flex items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground active:scale-95 transition-[color,background-color,transform]"
            aria-label="Increase hours"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <span className="text-3xl font-semibold tabular-nums w-12 text-center">
            {hours.toString().padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => adjustHours(-1)}
            className="w-11 h-11 flex items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground active:scale-95 transition-[color,background-color,transform]"
            aria-label="Decrease hours"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
          <span className="text-xs text-muted-foreground font-medium mt-0.5">hours</span>
        </div>

        <span className="text-2xl font-semibold text-muted-foreground mt-13">:</span>

        {/* Minutes */}
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => adjustMinutes(1)}
            className="w-11 h-11 flex items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground active:scale-95 transition-[color,background-color,transform]"
            aria-label="Increase minutes"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <span className="text-3xl font-semibold tabular-nums w-12 text-center">
            {minutes.toString().padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => adjustMinutes(-1)}
            className="w-11 h-11 flex items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground active:scale-95 transition-[color,background-color,transform]"
            aria-label="Decrease minutes"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
          <span className="text-xs text-muted-foreground font-medium mt-0.5">minutes</span>
        </div>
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
