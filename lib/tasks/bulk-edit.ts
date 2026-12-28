// What a bulk edit writes to each selected task. Pure: the toolbar picks the
// edit, useTasks.bulkUpdate() saves it.

import { differenceInCalendarDays, parseISO } from "date-fns";
import { DEFAULT_REMINDER_TIME, dubaiInstant } from "@/lib/format";
import type { Project, Task } from "@/lib/types/database";

export type TaskPatch = Partial<
  Pick<
    Task,
    "priority" | "due_date" | "due_time" | "reminder" | "project_id" | "area"
  >
>;

/** One update: every task in `ids` gets the same `patch`. */
export type TaskChange = { ids: string[]; patch: TaskPatch };

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** One change per distinct patch, so tasks that get the same values save together. */
function groupChanges<T extends Pick<Task, "id">>(
  tasks: readonly T[],
  patchFor: (task: T) => TaskPatch | null,
): TaskChange[] {
  const changes = new Map<string, TaskChange>();
  for (const task of tasks) {
    const patch = patchFor(task);
    if (!patch) continue;
    const key = JSON.stringify(patch);
    const existing = changes.get(key);
    if (existing) existing.ids.push(task.id);
    else changes.set(key, { ids: [task.id], patch });
  }
  return [...changes.values()];
}

/**
 * Moves tasks to a day, or takes the day away. Each keeps its own time of day,
 * and a reminder moves by as many days as its task, or it would ring for the
 * old date. Without a date there is no time either; a reminder stays as it is.
 */
export function changeDueDate(
  tasks: readonly Pick<Task, "id" | "due_date" | "reminder">[],
  date: string | null,
): TaskChange[] {
  return groupChanges(tasks, (task) => {
    if (!date) return { due_date: null, due_time: null };
    if (!task.reminder || !task.due_date) return { due_date: date };
    const days = differenceInCalendarDays(
      parseISO(date),
      parseISO(task.due_date),
    );
    // Whole days; Dubai has no DST, so the time of day stays.
    const reminder = new Date(Date.parse(task.reminder) + days * DAY_MS);
    return { due_date: date, reminder: reminder.toISOString() };
  });
}

/**
 * Reminders `minutes` before each task is due; a task with a day but no time
 * counts from 9:00 AM. Tasks without a date, or whose moment has passed, are
 * left alone and counted in `skipped`.
 */
export function remindBeforeDue(
  tasks: readonly Pick<Task, "id" | "due_date" | "due_time">[],
  minutes: number,
  now: Date = new Date(),
): { changes: TaskChange[]; skipped: number } {
  const changes = groupChanges(tasks, (task) => {
    const due = task.due_date
      ? dubaiInstant(task.due_date, task.due_time ?? DEFAULT_REMINDER_TIME)
      : null;
    if (!due) return null;
    const at = new Date(due.getTime() - minutes * MINUTE_MS);
    return at > now ? { reminder: at.toISOString() } : null;
  });
  const saved = changes.reduce((sum, { ids }) => sum + ids.length, 0);
  return { changes, skipped: tasks.length - saved };
}

/**
 * Moves tasks to a project, taking on its area like a single edit does. Without
 * a project they keep their area.
 */
export function moveToProject(
  ids: string[],
  project: Pick<Project, "id" | "category"> | null,
): TaskChange[] {
  return [
    {
      ids,
      patch: project
        ? { project_id: project.id, area: project.category ?? "default" }
        : { project_id: null },
    },
  ];
}
