import Link from "next/link"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StatAccent = "tasks" | "wellness" | "goals"

// Tailwind can't compile dynamic class names — tones must be static strings.
// The tone class drives the tile's background, border and icon colour
// (app/globals.css, "Home accents").
const TONE: Record<StatAccent, string> = {
  tasks: "tone-tasks",
  wellness: "tone-wellness",
  goals: "tone-goals",
}

type StatCardProps = {
  href: string
  label: string
  /** Pre-formatted figure, e.g. "2/5", "11" */
  value: string
  icon: LucideIcon
  accent: StatAccent
}

/**
 * A Home summary tile: icon and label on one line, the figure under them, and
 * nothing else. Every tile is the same shape; only the colour differs.
 */
export function StatCard({ href, label, value, icon: Icon, accent }: StatCardProps) {
  return (
    <Link
      href={href}
      className={cn(
        "home-stat flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2.5 md:flex-row md:justify-between md:gap-3 md:px-4 md:py-3",
        TONE[accent],
      )}
    >
      <span className="flex items-center gap-1.5 text-label font-medium whitespace-nowrap text-foreground/75">
        <Icon className="home-stat__icon size-4 shrink-0" aria-hidden="true" />
        {label}
      </span>
      <span className="text-base leading-tight font-semibold tabular-nums text-foreground">
        {value}
      </span>
    </Link>
  )
}
