import type { ElementType } from "react"

import { cn } from "@/lib/utils"

export type Tone =
  | "tasks"
  | "finance"
  | "wellness"
  | "goals"
  | "knowledge"
  | "crm"
  | "brand"
  | "info"
  | "danger"
  | "success"
  | "neutral"

// Tailwind and the stylesheet need static class strings. Each class sets
// --tone, --tone-tint and --tone-fill (app/globals.css, "Tones").
export const TONE_CLASS: Record<Tone, string> = {
  tasks: "tone-tasks",
  finance: "tone-finance",
  wellness: "tone-wellness",
  goals: "tone-goals",
  knowledge: "tone-knowledge",
  crm: "tone-crm",
  brand: "tone-brand",
  info: "tone-info",
  danger: "tone-danger",
  success: "tone-success",
  neutral: "tone-neutral",
}

const SIZE = {
  /** Card headers and list rows */
  sm: "size-7 rounded-[9px] [&_svg]:size-4",
  /** Page and dialog headers */
  md: "size-9 rounded-[11px] [&_svg]:size-[18px]",
  /** Launcher tiles */
  lg: "size-11 rounded-[14px] [&_svg]:size-[22px]",
  /** Empty states and confirmations */
  xl: "icon-tile--halo size-14 rounded-[18px] [&_svg]:size-7",
} as const

type IconTileProps = {
  icon: ElementType
  tone: Tone
  size?: keyof typeof SIZE
  /** "solid" is a white icon on the module's colour; "soft" is the colour on its tint. */
  variant?: "solid" | "soft"
  className?: string
}

/** A section, page, dialog or launcher icon. Decorative: the label beside it names it. */
export function IconTile({
  icon: Icon,
  tone,
  size = "sm",
  variant = "solid",
  className,
}: IconTileProps) {
  return (
    <span
      data-slot="icon-tile"
      aria-hidden="true"
      className={cn(
        "icon-tile",
        TONE_CLASS[tone],
        variant === "soft" && "icon-tile--soft",
        SIZE[size],
        className
      )}
    >
      <Icon />
    </span>
  )
}
