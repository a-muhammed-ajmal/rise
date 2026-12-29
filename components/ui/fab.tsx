import { Plus } from "lucide-react"

import { cn } from "@/lib/utils"

type FabProps = {
  /** Accessible name, e.g. "Add task" */
  label: string
  onClick: () => void
  tone?: "brand" | "finance"
  /** Also show from the md breakpoint, where pages usually rely on their header button. */
  desktop?: boolean
}

/** The round add button. It floats clear of the bottom navigation and its safe area. */
export function Fab({ label, onClick, tone = "brand", desktop = false }: FabProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "fab fixed right-4 bottom-[calc(80px+env(safe-area-inset-bottom))] z-40 flex size-14 items-center justify-center rounded-full",
        tone === "finance" && "fab--finance",
        desktop ? "md:right-6 md:bottom-6" : "md:hidden"
      )}
    >
      <Plus className="size-6" aria-hidden="true" />
    </button>
  )
}
