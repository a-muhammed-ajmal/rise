import Link from "next/link"
import type { LucideIcon } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { IconTile } from "@/components/ui/icon-tile"
import { cn } from "@/lib/utils"

type StatAccent = "tasks" | "wellness" | "goals" | "finance" | "danger"

// Tailwind can't compile dynamic class names — tones must be static strings.
// The tone class drives the tile's corner glow, border and shadow
// (app/globals.css, "Home accents").
const TONE: Record<StatAccent, string> = {
  tasks: "tone-tasks",
  wellness: "tone-wellness",
  goals: "tone-goals",
  finance: "tone-finance",
  danger: "tone-danger",
}

const CAPTION_TONE = {
  muted: "text-muted-foreground",
  danger: "text-destructive",
} as const

type StatCardProps = {
  href: string
  label: string
  /** Pre-formatted display value, e.g. "4", "2/5", "12,346.00" */
  value: string
  /** The one small line under the value, e.g. "Due today", "AED". Required, so
      every tile has the same four parts at the same height. */
  caption: string
  captionTone?: keyof typeof CAPTION_TONE
  icon: LucideIcon
  accent: StatAccent
  className?: string
}

/**
 * A Home summary tile. Every tile is the same: icon, label, figure, caption,
 * centred on a phone and beside the icon from md. Only the icon and the soft
 * corner glow carry the module's colour.
 */
export function StatCard({
  href,
  label,
  value,
  caption,
  captionTone = "muted",
  icon,
  accent,
  className,
}: StatCardProps) {
  return (
    <Link href={href} className={cn("block h-full min-w-0", className)}>
      <Card
        size="sm"
        className={cn("home-stat h-full cursor-pointer md:py-4", TONE[accent])}
      >
        <CardContent className="flex flex-col items-center gap-2 px-2.5 text-center md:flex-row md:gap-4 md:px-4 md:text-left">
          <IconTile icon={icon} tone={accent} size="md" />
          <div className="home-stat__fit w-full min-w-0 md:flex-1">
            <p className="text-label font-medium text-muted-foreground">
              {label}
            </p>
            <p className="home-stat__value font-semibold tabular-nums text-foreground">
              {value}
            </p>
            {/* Not cn(): tailwind-merge would drop text-label beside a text colour. */}
            <p className={`text-label font-medium ${CAPTION_TONE[captionTone]}`}>
              {caption}
            </p>
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}
