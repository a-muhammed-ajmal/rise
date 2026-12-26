// Completing a task from any list shows a toast with Undo. Shared by the Tasks
// page (single and bulk), Home, Projects and the task popup, so the wording
// and the undo rules are the same everywhere.

import { toast } from "sonner";
import { truncateLabel } from "@/lib/format";
import {
  nextTaskLabel,
  type NextTask,
  type RestoreEntry,
} from "@/lib/tasks/completion";
import type { Task, TaskStatus } from "@/lib/types/database";

/** Long enough to reach Undo on a phone; sonner's default is 4 s. */
export const UNDO_TOAST_MS = 6000;

/** The status Undo puts back: the open status it had, or To Do. */
export function statusBeforeComplete(
  status: TaskStatus | undefined,
): TaskStatus {
  return status && status !== "done" ? status : "todo";
}

export type CompleteWithUndoOptions = {
  ids: readonly string[];
  /** Rows the ids come from: their titles and statuses before completing. */
  tasks: readonly Pick<Task, "id" | "title" | "status">[];
  /** Resolves to the next occurrence of the tasks that repeat. */
  complete: (ids: string[]) => Promise<NextTask[]>;
  restore: (entries: RestoreEntry[]) => Promise<unknown>;
  /** Runs after a completion and after an undo, e.g. to recount progress. */
  onChange?: () => void;
};

/** Second line of the toast: when a repeating task comes back. */
function repeatNote(next: NextTask[], single: boolean): string | undefined {
  if (next.length === 0) return undefined;
  if (single) return `Next: ${nextTaskLabel(next[0])}`;
  return next.length === 1
    ? "1 repeats, and its next one was added"
    : `${next.length} repeat, and their next ones were added`;
}

/**
 * Completes the tasks, then offers Undo for UNDO_TOAST_MS. Undo restores each
 * task's previous status, clears its completion time and takes back the next
 * occurrence of one that repeats. Errors become toasts.
 * Resolves true when the completion was saved.
 */
export async function completeWithUndo({
  ids,
  tasks,
  complete,
  restore,
  onChange,
}: CompleteWithUndoOptions): Promise<boolean> {
  if (ids.length === 0) return false;
  const single = ids.length === 1;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const entries: RestoreEntry[] = ids.map((id) => ({
    id,
    status: statusBeforeComplete(byId.get(id)?.status),
  }));

  let next: NextTask[];
  try {
    next = await complete([...ids]);
  } catch (error) {
    console.error("[tasks] complete failed:", error);
    toast.error(
      single
        ? "Couldn't complete the task. Please try again."
        : "Couldn't complete the selected tasks. Please try again.",
    );
    return false;
  }
  onChange?.();

  async function undo() {
    try {
      await restore(entries);
      onChange?.();
      toast.success(single ? "Task restored" : `${ids.length} tasks restored`);
    } catch (error) {
      console.error("[tasks] undo failed:", error);
      toast.error("Couldn't undo. You can reopen it from the Done tab.");
    }
  }

  const title = single ? byId.get(ids[0])?.title : undefined;
  toast.success(
    title
      ? `Completed: ${truncateLabel(title, 40)}`
      : single
        ? "Task completed"
        : `${ids.length} tasks completed`,
    {
      description: repeatNote(next, single),
      duration: UNDO_TOAST_MS,
      action: { label: "Undo", onClick: () => void undo() },
      // sonner's action button is 24px tall; Undo is the one a thumb needs.
      classNames: { actionButton: "min-h-11 px-3" },
    },
  );
  return true;
}
