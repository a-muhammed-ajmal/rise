"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { format } from "date-fns";
import {
  Bell,
  Calendar,
  Check,
  Flag,
  FolderOpen,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DEFAULT_REMINDER_TIME,
  addDaysISO,
  display12h,
  formatRelativeDate,
  reminderToISO,
  toDubaiDateTime,
  todayISO,
} from "@/lib/format";
import {
  changeDueDate,
  moveToProject,
  remindBeforeDue,
  type TaskChange,
} from "@/lib/tasks/bulk-edit";
import { completeWithUndo } from "@/lib/tasks/complete-with-undo";
import type { NextTask, RestoreEntry } from "@/lib/tasks/completion";
import { cn } from "@/lib/utils";
import type { Project, Task } from "@/lib/types/database";
import { DateTimePicker } from "./DateTimePicker";
import { PRIORITY_CONFIG, PRIORITY_MAP } from "./task-constants";

const PRIORITY_NAMES: Record<Task["priority"], string> = {
  P1: "Urgent",
  P2: "High",
  P3: "Medium",
  P4: "Low",
};

const HOUR_MINUTES = 60;
const DAY_MINUTES = 24 * HOUR_MINUTES;

/** "1 task", "3 tasks" */
const taskCount = (n: number) => `${n} task${n !== 1 ? "s" : ""}`;

const menuItem = "min-h-11 gap-2 text-sm";

// Icon over label, so all six actions fit across a phone.
const actionClass =
  "h-12 min-w-0 flex-col gap-0.5 px-0 text-[11px] font-medium md:w-[4.5rem]";

function ActionMenu({
  icon,
  label,
  disabled,
  children,
}: {
  icon: ReactNode;
  label: string;
  disabled: boolean;
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          actionClass,
        )}
      >
        {icon}
        {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="center"
        side="top"
        className="w-56 max-h-[min(var(--available-height),22rem)]"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface TaskToolbarProps {
  /** The list on screen; the selection is looked up in it. */
  tasks: Task[];
  selectedIds: ReadonlySet<string>;
  projects: Project[];
  /** Left out where some of the list is not on screen (calendar). */
  onSelectAll?: () => void;
  /** Empties the selection, after tasks were completed, reopened or deleted. */
  onClear: () => void;
  /** Leaves selection mode. */
  onExit: () => void;
  onComplete: (ids: string[]) => Promise<NextTask[]>;
  onRestore: (entries: RestoreEntry[]) => Promise<number>;
  onUpdate: (changes: readonly TaskChange[]) => Promise<void>;
  onDelete: (ids: string[]) => Promise<void>;
  /** Runs after tasks were completed or put back, e.g. to recount progress. */
  onStatusChange?: () => void;
}

/**
 * Floating bulk-action bar, shown while tasks are selected: the count on one
 * row and the actions on the next, above the bottom navigation on phones.
 * Edits keep the selection, so several can follow each other.
 */
export function TaskToolbar({
  tasks,
  selectedIds,
  projects,
  onSelectAll,
  onClear,
  onExit,
  onComplete,
  onRestore,
  onUpdate,
  onDelete,
  onStatusChange,
}: TaskToolbarProps) {
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [picker, setPicker] = useState<"date" | "reminder" | null>(null);

  // Looked up in the list, so a task that has left it is never changed unseen.
  const selected = tasks.filter((task) => selectedIds.has(task.id));
  if (selected.length === 0) return null;

  const ids = selected.map((task) => task.id);
  const count = taskCount(selected.length);
  const allDone = selected.every((task) => task.status === "done");
  const today = todayISO();

  async function run(action: () => Promise<void>, failure: string) {
    setSaving(true);
    try {
      await action();
    } catch (error) {
      console.error("[tasks] bulk action failed:", error);
      toast.error(failure);
    } finally {
      setSaving(false);
    }
  }

  function edit(
    changes: readonly TaskChange[],
    message: string,
    description?: string,
  ) {
    void run(async () => {
      await onUpdate(changes);
      toast.success(message, { description });
    }, "Couldn't update all the selected tasks. Please try again.");
  }

  async function complete() {
    setSaving(true);
    const done = await completeWithUndo({
      ids,
      tasks: selected,
      complete: onComplete,
      restore: onRestore,
      onChange: onStatusChange,
    });
    setSaving(false);
    if (done) onClear();
  }

  function reopen() {
    void run(async () => {
      await onRestore(ids.map((id) => ({ id, status: "todo" })));
      onStatusChange?.();
      onClear();
      toast.success(`${count} reopened`);
    }, "Couldn't reopen the selected tasks. Please try again.");
  }

  function remove() {
    void run(async () => {
      await onDelete(ids);
      onClear();
      toast.success(`${count} moved to the recycle bin`);
    }, "Couldn't delete the selected tasks. Please try again.");
  }

  function setDate(date: string | null) {
    edit(
      changeDueDate(selected, date),
      date
        ? `${count} moved to ${formatRelativeDate(date)}`
        : `Due date removed from ${count}`,
    );
  }

  function remindBefore(minutes: number) {
    const { changes, skipped } = remindBeforeDue(selected, minutes);
    const why = "no due date, or that time has passed";
    if (changes.length === 0) {
      toast.error("No reminder set", { description: `Reason: ${why}.` });
      return;
    }
    edit(
      changes,
      `Reminder set for ${taskCount(selected.length - skipped)}`,
      skipped > 0 ? `${skipped} skipped: ${why}.` : doneNote,
    );
  }

  /** Saves one reminder time for every selected task. False when it has passed. */
  function remindAt(date: string, time: string): boolean {
    const reminder = reminderToISO(date, time);
    if (!reminder || new Date(reminder) <= new Date()) {
      toast.error("That time has already passed. Pick a later one.");
      return false;
    }
    const at = toDubaiDateTime(new Date(reminder));
    edit(
      [{ ids, patch: { reminder } }],
      `Reminder set for ${count}: ${formatRelativeDate(at.date)} at ${display12h(at.time)}`,
      doneNote,
    );
    return true;
  }

  // The reminder job leaves completed tasks out.
  const doneNote = allDone
    ? "Completed tasks ring only after you reopen them."
    : undefined;

  function setProject(project: Project | null) {
    edit(
      moveToProject(ids, project),
      project
        ? `${count} moved to ${project.name}`
        : `${count} removed from their project`,
    );
  }

  function handlePicked(picked: Date, hasTime: boolean) {
    const date = format(picked, "yyyy-MM-dd");
    if (picker === "date") setDate(date);
    else if (!remindAt(date, hasTime ? format(picked, "HH:mm") : "")) return;
    setPicker(null);
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className={cn(
          "fixed z-50 left-3 right-3 bottom-[calc(88px+env(safe-area-inset-bottom))]",
          "md:left-1/2 md:right-auto md:bottom-6 md:-translate-x-1/2",
          "flex flex-col gap-1 p-1.5 rounded-2xl",
          "bg-card border border-border shadow-popup",
          "animate-in slide-in-from-bottom-4 duration-200",
        )}
      >
        <div className="flex items-center gap-1">
          <span
            className="px-2 text-xs font-semibold text-foreground tabular-nums whitespace-nowrap"
            aria-live="polite"
          >
            {selected.length} selected
          </span>
          {onSelectAll && selected.length < tasks.length && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="px-2 text-xs text-[var(--brand-text)]"
              onClick={onSelectAll}
            >
              Select all ({tasks.length})
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto"
            onClick={onExit}
            aria-label="Clear selection"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="grid grid-cols-6 md:flex">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={actionClass}
            disabled={saving}
            onClick={() => (allDone ? reopen() : void complete())}
          >
            {allDone ? (
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Check
                className="w-4 h-4 text-[var(--color-success)]"
                aria-hidden="true"
              />
            )}
            {allDone ? "Reopen" : "Complete"}
          </Button>

          <ActionMenu
            icon={<Flag className="w-4 h-4" aria-hidden="true" />}
            label="Priority"
            disabled={saving}
          >
            {PRIORITY_MAP.map(({ value }) => (
              <DropdownMenuItem
                key={value}
                className={menuItem}
                onClick={() =>
                  edit(
                    [{ ids, patch: { priority: value } }],
                    `${count} set to ${value} – ${PRIORITY_NAMES[value]}`,
                  )
                }
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: PRIORITY_CONFIG[value].color }}
                  aria-hidden="true"
                />
                {value} – {PRIORITY_NAMES[value]}
              </DropdownMenuItem>
            ))}
          </ActionMenu>

          <ActionMenu
            icon={<Calendar className="w-4 h-4" aria-hidden="true" />}
            label="Date"
            disabled={saving}
          >
            <DropdownMenuItem
              className={menuItem}
              onClick={() => setDate(today)}
            >
              Today
            </DropdownMenuItem>
            <DropdownMenuItem
              className={menuItem}
              onClick={() => setDate(addDaysISO(today, 1))}
            >
              Tomorrow
            </DropdownMenuItem>
            <DropdownMenuItem
              className={menuItem}
              onClick={() => setDate(addDaysISO(today, 7))}
            >
              In 7 days
            </DropdownMenuItem>
            <DropdownMenuItem
              className={menuItem}
              onClick={() => setPicker("date")}
            >
              Pick a date…
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={menuItem}
              onClick={() => setDate(null)}
            >
              Remove date
            </DropdownMenuItem>
          </ActionMenu>

          <ActionMenu
            icon={<Bell className="w-4 h-4" aria-hidden="true" />}
            label="Reminder"
            disabled={saving}
          >
            <DropdownMenuItem
              className={menuItem}
              onClick={() => remindBefore(HOUR_MINUTES)}
            >
              1 hour before due
            </DropdownMenuItem>
            <DropdownMenuItem
              className={menuItem}
              onClick={() => remindBefore(DAY_MINUTES)}
            >
              1 day before due
            </DropdownMenuItem>
            <DropdownMenuItem
              className={menuItem}
              onClick={() =>
                remindAt(addDaysISO(today, 1), DEFAULT_REMINDER_TIME)
              }
            >
              Tomorrow at {display12h(DEFAULT_REMINDER_TIME)}
            </DropdownMenuItem>
            <DropdownMenuItem
              className={menuItem}
              onClick={() => setPicker("reminder")}
            >
              Pick date and time…
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={menuItem}
              onClick={() =>
                edit(
                  [{ ids, patch: { reminder: null } }],
                  `Reminder removed from ${count}`,
                )
              }
            >
              Remove reminder
            </DropdownMenuItem>
          </ActionMenu>

          <ActionMenu
            icon={<FolderOpen className="w-4 h-4" aria-hidden="true" />}
            label="Project"
            disabled={saving}
          >
            {projects.map((project) => (
              <DropdownMenuItem
                key={project.id}
                className={menuItem}
                onClick={() => setProject(project)}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: project.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{project.name}</span>
              </DropdownMenuItem>
            ))}
            {projects.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem
              className={menuItem}
              onClick={() => setProject(null)}
            >
              No project
            </DropdownMenuItem>
          </ActionMenu>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={cn(actionClass, "text-destructive hover:text-destructive")}
            disabled={saving}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Delete
          </Button>
        </div>
      </div>

      {picker &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[200] bg-black/20"
              onClick={() => setPicker(null)}
            />
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[201]">
              <DateTimePicker
                mode={picker === "date" ? "date" : "datetime"}
                // Local midnight of the Dubai day: the picker reads local parts.
                initialDate={
                  new Date(
                    `${addDaysISO(today, 1)}T${DEFAULT_REMINDER_TIME}:00`,
                  )
                }
                hasInitialTime={picker === "reminder"}
                minDate={
                  picker === "reminder"
                    ? new Date(`${today}T00:00:00`)
                    : undefined
                }
                onSave={handlePicked}
                onCancel={() => setPicker(null)}
              />
            </div>
          </>,
          document.body,
        )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${count}?`}
        description={
          selected.length === 1
            ? "It will move to the recycle bin and can be restored."
            : "They will move to the recycle bin and can be restored."
        }
        confirmLabel="Delete"
        onConfirm={remove}
      />
    </>
  );
}
