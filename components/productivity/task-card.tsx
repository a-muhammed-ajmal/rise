"use client";

import { memo } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
} from "lucide-react";
import type { Task } from "@/lib/types/database";
import {
  formatRelativeDate,
  display12h,
  isPastDeadline,
  toDubaiISODate,
  truncateLabel,
} from "@/lib/format";
import { AREA_META, areaTint } from "@/lib/area-colors";
import { cn } from "@/lib/utils";
import { PRIORITY_CONFIG } from "./task-constants";

interface TaskCardProps {
  task: Task;
  onComplete: (id: string) => void;
  /** Reopens a completed task. Without it a completed task's check is read-only. */
  onReopen?: (id: string) => void;
  onOpenDetail: (task: Task) => void;
  /** Name of the task's project, resolved by the parent. Shown on the meta row. */
  projectName?: string | null;
  // Retained for caller compatibility; secondary actions now live in the task popup.
  onUpdate?: (id: string, data: Partial<Task>) => Promise<void>;
  onDelete?: (id: string) => void;
  onDuplicate?: (id: string) => void;
  onStar?: (id: string) => void;
  showMenu?: boolean;
  // Bulk selection
  bulkMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
  // View variant
  view?: "list" | "grid";
}

/** Dubai calendar day a completed task was finished, or null. */
function completedDay(completedAt: string | null): string | null {
  if (!completedAt) return null;
  const at = new Date(completedAt);
  return Number.isNaN(at.getTime()) ? null : toDubaiISODate(at);
}

export const TaskCard = memo(function TaskCard({
  task,
  onComplete,
  onReopen,
  onOpenDetail,
  projectName,
  bulkMode = false,
  selected = false,
  onToggleSelect,
  view = "list",
}: TaskCardProps) {
  const isCompleted = task.status === "done";
  const isGrid = view === "grid";
  const priorityColor = PRIORITY_CONFIG[task.priority].color;
  const overdue =
    !isCompleted && task.due_date
      ? isPastDeadline(task.due_date, task.due_time)
      : false;
  const doneDay = isCompleted ? completedDay(task.completed_at) : null;
  const area = AREA_META[task.area] ?? AREA_META.default;
  // Completed and bulk-selected states own the surface, so the area tint stands down.
  const tint = isCompleted || selected ? undefined : areaTint(task.area);
  // A completed task's check reopens it — never completes it a second time.
  const canToggleDone = !isCompleted || onReopen !== undefined;
  const showDueDate = !isCompleted && task.due_date !== null;
  const hasMeta = showDueDate || doneDay !== null || Boolean(projectName);

  function handleCheck() {
    if (isCompleted) onReopen?.(task.id);
    else onComplete(task.id);
  }

  // In bulk mode the whole card selects, the way multi-select lists behave;
  // otherwise it opens the shared task popup.
  function handleActivate() {
    if (bulkMode) onToggleSelect?.(task.id);
    else onOpenDetail(task);
  }

  return (
    <div
      className={cn(
        "card-hover flex items-start p-2.5 rounded-lg border border-l-[3px] shadow-card group",
        isGrid ? "flex-col gap-2 min-h-[80px]" : "gap-3",
        isCompleted
          ? "border-border/50 bg-muted/30 opacity-60"
          : selected
            ? "border-primary/60 bg-primary/5"
            : "border-border bg-card",
      )}
      // Inline so the area token also wins over the orange hover border.
      style={{ backgroundColor: tint, borderLeftColor: area.color }}
    >
      {/* Bulk checkbox / Complete button */}
      {bulkMode ? (
        <button
          type="button"
          onClick={() => onToggleSelect?.(task.id)}
          className={cn(
            "relative mt-0.5 w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-colors",
            // Expands the hit area to the 44x44 minimum without changing layout.
            'before:absolute before:inset-[-12px] before:content-[""]',
            selected
              ? "bg-primary border-primary"
              : "border-muted-foreground/40 hover:border-primary",
          )}
          aria-label={selected ? "Deselect task" : "Select task"}
          aria-pressed={selected}
        >
          {selected && (
            <Check
              className="w-3 h-3 text-primary-foreground"
              aria-hidden="true"
            />
          )}
        </button>
      ) : (
        <div className="relative mt-0.5 shrink-0 w-5 h-5">
          <button
            type="button"
            onClick={handleCheck}
            disabled={!canToggleDone}
            className={cn(
              "absolute inset-0 rounded-full border-2 flex items-center justify-center transition-colors",
              // Expands the hit area to the 44x44 minimum without changing layout.
              'before:absolute before:inset-[-12px] before:content-[""]',
              !canToggleDone && "cursor-default",
            )}
            style={
              isCompleted
                ? { backgroundColor: priorityColor, borderColor: priorityColor }
                : { borderColor: priorityColor }
            }
            aria-label={isCompleted ? "Mark task incomplete" : "Complete task"}
          >
            <Check
              className={cn(
                "w-3 h-3 transition-opacity",
                isCompleted
                  ? "opacity-100"
                  : "opacity-0 group-hover:opacity-100",
              )}
              style={{ color: isCompleted ? "#ffffff" : priorityColor }}
              aria-hidden="true"
            />
          </button>
        </div>
      )}

      {/* Content — opens the task popup, or selects in bulk mode */}
      <div
        role="button"
        tabIndex={0}
        aria-pressed={bulkMode ? selected : undefined}
        className={cn(
          "flex-1 min-w-0 cursor-pointer rounded-sm",
          // Reaches into the card's padding so the tap area clears 44px
          // without moving the text.
          isGrid ? "w-full -mb-2.5 pb-2.5" : "-my-2.5 py-2.5",
        )}
        onClick={handleActivate}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleActivate();
          }
        }}
      >
        <p
          className={cn(
            "text-sm font-medium leading-snug break-words",
            isGrid && "line-clamp-3",
            isCompleted && "line-through text-muted-foreground",
          )}
        >
          {task.title}
        </p>

        {/* Subtask progress */}
        {task.subtasks && task.subtasks.length > 0 && (
          <span className="flex items-center gap-1 text-xs mt-0.5 text-muted-foreground">
            <Check className="w-3 h-3" aria-hidden="true" />
            <span className="sr-only">Subtasks done:</span>
            {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
          </span>
        )}

        {/* Meta row — date left and project right in a list; stacked in a grid
            cell, which is too narrow to hold both on one line. 12px throughout. */}
        {hasMeta && (
          <div
            className={cn(
              "mt-1 flex gap-x-2 gap-y-0.5",
              isGrid
                ? "flex-col items-start"
                : "flex-wrap items-center justify-between",
            )}
          >
            {showDueDate && task.due_date ? (
              <span
                className="flex flex-wrap items-center gap-x-1 text-xs min-w-0"
                style={{
                  color: overdue
                    ? "var(--color-danger)"
                    : "var(--color-success)",
                }}
              >
                {/* Overdue gets its own icon and words, not colour alone. */}
                {overdue ? (
                  <AlertCircle
                    className="w-3 h-3 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Calendar className="w-3 h-3 shrink-0" aria-hidden="true" />
                )}
                <span className="sr-only">
                  {overdue ? "Overdue, due" : "Due"}
                </span>
                {formatRelativeDate(task.due_date)}
                {task.due_time && (
                  <span className="flex items-center gap-0.5 whitespace-nowrap">
                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                    {display12h(task.due_time)}
                  </span>
                )}
              </span>
            ) : doneDay ? (
              <span className="flex items-center gap-1 text-xs min-w-0 text-muted-foreground">
                <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                Done {formatRelativeDate(doneDay)}
              </span>
            ) : null}

            {projectName ? (
              <span
                className={cn(
                  "text-xs text-muted-foreground",
                  isGrid ? "max-w-full truncate" : "shrink-0",
                )}
                title={projectName}
              >
                {truncateLabel(projectName)}
              </span>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
});
