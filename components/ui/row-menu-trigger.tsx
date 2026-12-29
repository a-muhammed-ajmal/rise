import type { ComponentProps } from "react";
import { MoreVertical } from "lucide-react";

import { DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type RowMenuTriggerProps = Omit<
  ComponentProps<typeof DropdownMenuTrigger>,
  "className" | "children" | "aria-label"
> & {
  /** Accessible name, e.g. "Options for Read 20 pages" */
  label: string;
  className?: string;
};

/** The ⋮ button of a card or a row. Always visible: a phone has no hover to reveal it. */
export function RowMenuTrigger({
  label,
  className,
  ...props
}: RowMenuTriggerProps) {
  return (
    <DropdownMenuTrigger
      aria-label={label}
      className={cn(
        "hit-area inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-accent data-popup-open:text-accent-foreground",
        className,
      )}
      {...props}
    >
      <MoreVertical className="size-4" aria-hidden="true" />
    </DropdownMenuTrigger>
  );
}
