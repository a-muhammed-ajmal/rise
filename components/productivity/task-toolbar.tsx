"use client";

import { Check, ChevronDown, Flag, Trash2, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { PRIORITY_MAP, PRIORITY_CONFIG } from "./task-constants";
import type { Task } from "@/lib/types/database";

const PRIORITY_NAMES: Record<Task["priority"], string> = {
  P1: "Urgent",
  P2: "High",
  P3: "Medium",
  P4: "Low",
};

interface TaskToolbarProps {
  selectedCount: number;
  totalCount: number;
  onSelectAll: () => void;
  onComplete: () => void;
  onDelete: () => void;
  onSetPriority: (priority: Task["priority"]) => void;
  onClearSelection: () => void;
  /** False on the Done tab, where the selection is already complete. */
  canComplete?: boolean;
}

/**
 * Floating bulk-action bar. On phones it spans the width just above the bottom
 * navigation (and its safe area), with the count on one row and labelled
 * 44px actions on the next; from md it is one centred row near the bottom.
 */
export function TaskToolbar({
  selectedCount,
  totalCount,
  onSelectAll,
  onComplete,
  onDelete,
  onSetPriority,
  onClearSelection,
  canComplete = true,
}: TaskToolbarProps) {
  if (selectedCount === 0) return null;

  const allSelected = selectedCount === totalCount;
  const action = "flex-1 gap-1.5 px-3 text-xs md:flex-none";

  return (
    <div
      role="toolbar"
      aria-label="Bulk actions"
      className={cn(
        "fixed z-50 left-3 right-3 bottom-[calc(88px+env(safe-area-inset-bottom))]",
        "md:left-1/2 md:right-auto md:bottom-6 md:-translate-x-1/2",
        "flex flex-col gap-1 p-1.5 rounded-2xl md:flex-row md:items-center",
        "bg-card border border-border shadow-popup",
        "animate-in slide-in-from-bottom-4 duration-200",
      )}
    >
      {/* Count + select all (+ close on phones) */}
      <div className="flex items-center gap-1">
        <span
          className="px-2 text-xs font-semibold text-foreground tabular-nums whitespace-nowrap"
          aria-live="polite"
        >
          {selectedCount} selected
        </span>
        {!allSelected && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="px-2 text-xs text-[var(--brand-text)]"
            onClick={onSelectAll}
          >
            Select all ({totalCount})
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ml-auto md:hidden"
          onClick={onClearSelection}
          aria-label="Clear selection"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      <div
        className="hidden md:block w-px h-5 bg-border shrink-0"
        aria-hidden="true"
      />

      {/* Actions */}
      <div className="flex items-center gap-1">
        {canComplete && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={action}
            onClick={onComplete}
          >
            <Check
              className="w-4 h-4 text-[var(--color-success)]"
              aria-hidden="true"
            />
            Complete
          </Button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              action,
            )}
          >
            <Flag className="w-4 h-4" aria-hidden="true" />
            Priority
            <ChevronDown className="w-3 h-3" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" side="top">
            {PRIORITY_MAP.map((p) => (
              <DropdownMenuItem
                key={p.value}
                onClick={() => onSetPriority(p.value)}
                className="min-h-11 gap-2 text-xs"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: PRIORITY_CONFIG[p.value].color }}
                  aria-hidden="true"
                />
                {p.value} – {PRIORITY_NAMES[p.value]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className={cn(action, "text-destructive hover:text-destructive")}
          onClick={onDelete}
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          Delete
        </Button>

        <div
          className="hidden md:block w-px h-5 bg-border shrink-0"
          aria-hidden="true"
        />

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="hidden md:inline-flex"
          onClick={onClearSelection}
          aria-label="Clear selection"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
