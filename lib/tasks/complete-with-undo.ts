// Completing a task from any list shows a toast with Undo. Shared by the Tasks
// page (single and bulk), Home, Projects and the task popup, so the wording
// and the undo rules are the same everywhere.

import { toast } from "sonner";
import { truncateLabel } from "@/lib/format";
import type { Task, TaskStatus } from "@/lib/types/database";

/** Long enough to reach Undo on a phone; sonner's default is 4 s. */
export const UNDO_TOAST_MS = 6000;

export type RestoreEntry = { id: string; status: TaskStatus };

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
  complete: (ids: string[]) => Promise<void>;
  restore: (entries: RestoreEntry[]) => Promise<void>;
  /** Runs after a completion and after an undo, e.g. to recount progress. */
  onChange?: () => void;
};

/**
 * Completes the tasks, then offers Undo for UNDO_TOAST_MS. Undo restores each
 * task's previous status and clears its completion time. Errors become toasts.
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

  try {
    await complete([...ids]);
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
      duration: UNDO_TOAST_MS,
      action: { label: "Undo", onClick: () => void undo() },
      // sonner's action button is 24px tall; Undo is the one a thumb needs.
      classNames: { actionButton: "min-h-11 px-3" },
    },
  );
  return true;
}
