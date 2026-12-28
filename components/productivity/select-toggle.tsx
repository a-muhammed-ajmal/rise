"use client";

import { CheckSquare, X } from "lucide-react";
import type { useTaskSelection } from "@/lib/hooks/use-task-selection";
import { cn } from "@/lib/utils";

/** Starts and leaves selection mode above a task list. */
export function SelectToggle({
  selection: { selecting, start, exit },
  className,
}: {
  selection: ReturnType<typeof useTaskSelection>;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={selecting ? exit : start}
      className={cn(
        "inline-flex items-center gap-1.5 h-11 px-3 text-xs rounded-md border transition-colors font-medium",
        selecting
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background hover:bg-accent text-foreground",
        className,
      )}
      aria-pressed={selecting}
    >
      {selecting ? (
        <X className="w-4 h-4" aria-hidden="true" />
      ) : (
        <CheckSquare className="w-4 h-4" aria-hidden="true" />
      )}
      {selecting ? "Cancel" : "Select"}
    </button>
  );
}
