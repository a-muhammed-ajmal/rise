import type { ElementType, ReactNode } from "react"

import { IconTile, type Tone } from "@/components/ui/icon-tile"
import { cn } from "@/lib/utils"

type EmptyStateProps = {
  icon: ElementType
  tone: Tone
  /** Short heading; leave out when one sentence says it all. */
  title?: string
  children: ReactNode
  actions?: ReactNode
  className?: string
}

/** What a list shows when it has nothing in it. */
export function EmptyState({ icon, tone, title, children, actions, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-1.5 px-4 py-14 text-center", className)}>
      <IconTile icon={icon} tone={tone} size="xl" className="mb-5" />
      {title && <p className="text-sm font-semibold text-foreground">{title}</p>}
      <p className="max-w-xs text-sm text-muted-foreground">{children}</p>
      {actions && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-3">{actions}</div>
      )}
    </div>
  )
}
