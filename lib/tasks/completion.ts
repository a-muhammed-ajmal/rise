// Completing, undoing and reopening tasks. The one path for the app and the
// assistant, so a repeating task gets its next occurrence whoever completes it.
//
// Each occurrence is a task of its own: the finished one keeps its place and
// its time on the Done tab, and the next one is a new row. The next row's id is
// derived from the finished task's id, so a task has at most one next
// occurrence, however often or from however many devices it is completed, and
// an undo knows which row to take back.
//
// The assistant's MCP path uses a service-role client that bypasses RLS, so
// every query here filters by user_id itself.

import type { SupabaseClient } from "@supabase/supabase-js";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { hydrateTask } from "@/lib/data/tasks";
import {
  display12h,
  formatRelativeDate,
  isPastDeadline,
  toDubaiDateTime,
  todayISO,
} from "@/lib/format";
import { nextOccurrence } from "@/lib/recurrence";
import type { Database, Task, TaskStatus } from "@/lib/types/database";

type Client = SupabaseClient<Database>;
type NextRow = Database["public"]["Tables"]["tasks"]["Insert"] & { id: string };
type Occurrence = Pick<
  Task,
  "id" | "title" | "due_date" | "due_time" | "reminder"
>;

export type RestoreEntry = { id: string; status: TaskStatus };

/** The occurrence that follows a completed one, and when it happens. */
export type NextTask = {
  id: string;
  title: string;
  date: string;
  time: string | null;
};

export type Completion = {
  completed: { id: string; title: string }[];
  next: NextTask[];
};

const DAY_MS = 86_400_000;

/** When a task happens: its due date, or else its reminder; null with neither. */
function toNextTask(task: Occurrence): NextTask | null {
  const { id, title } = task;
  if (task.due_date) {
    return { id, title, date: task.due_date, time: task.due_time };
  }
  return task.reminder
    ? { id, title, ...toDubaiDateTime(new Date(task.reminder)) }
    : null;
}

const toNextTasks = (tasks: Occurrence[]): NextTask[] =>
  tasks.map(toNextTask).filter((next) => next !== null);

/** "Tomorrow at 9:00 PM", "03/01/2027". */
export function nextTaskLabel({ date, time }: NextTask): string {
  const day = formatRelativeDate(date);
  return time ? `${day} at ${display12h(time)}` : day;
}

/**
 * The id of a task's next occurrence: a version 5 UUID of "next-occurrence" in
 * the task's own namespace. In SQL: uuid_generate_v5(id, 'next-occurrence').
 */
export async function nextTaskId(taskId: string): Promise<string> {
  const name = new TextEncoder().encode("next-occurrence");
  const bytes = new Uint8Array(16 + name.length);
  bytes.set(
    (taskId.replace(/-/g, "").match(/../g) ?? []).map((hex) => parseInt(hex, 16)),
  );
  bytes.set(name, 16);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes));
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash.slice(0, 16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/**
 * The next occurrence of a repeating task, or null when it does not repeat or
 * this was the last one.
 *
 * It is the first one that is not overdue already, so a daily task completed
 * three days late comes back once, at a time that can still ring. Occurrences
 * skipped that way count toward "ends after N".
 */
export function buildNextTask(task: Task, id: string): NextRow | null {
  // Without a due date the repeat runs from the reminder, or else from today.
  const current = toNextTask(task);
  const from = current?.date ?? todayISO();
  const time = current?.time ?? null;

  let step = nextOccurrence(task.recurrence, from);
  while (step && isPastDeadline(step.date, time)) {
    step = nextOccurrence(step.rule, step.date);
  }
  if (!step) return null;

  const days = differenceInCalendarDays(parseISO(step.date), parseISO(from));
  return {
    id,
    user_id: task.user_id,
    title: task.title,
    description: task.description,
    status: "todo",
    priority: task.priority,
    // A task that only has a reminder stays that way.
    due_date: task.due_date || !task.reminder ? step.date : null,
    due_time: task.due_time,
    completed_at: null,
    project_id: task.project_id,
    area: task.area,
    labels: task.labels,
    subtasks: task.subtasks.map((subtask) => ({ ...subtask, done: false })),
    attachments: task.attachments,
    estimated_time: task.estimated_time,
    recurrence: step.rule,
    // Moved by whole days; Dubai has no DST, so the time of day stays.
    reminder: task.reminder
      ? new Date(Date.parse(task.reminder) + days * DAY_MS).toISOString()
      : null,
    is_starred: task.is_starred,
    is_focus: false,
    focus_date: null,
    deleted_at: null,
  };
}

/** Saves the next occurrences of the tasks that repeat, and returns them. */
async function addNextTasks(
  supabase: Client,
  tasks: Task[],
  userId: string,
): Promise<NextTask[]> {
  const built = await Promise.all(
    tasks
      .filter((task) => task.recurrence)
      .map(async (task) => buildNextTask(task, await nextTaskId(task.id))),
  );
  const rows = built.filter((row) => row !== null);
  if (rows.length === 0) return [];
  const ids = rows.map(({ id }) => id);

  const insert = async () => {
    const { data, error } = await supabase
      .from("tasks")
      .upsert(rows, { onConflict: "id", ignoreDuplicates: true })
      .select("id, title, due_date, due_time, reminder");
    if (error) throw new Error(error.message);
    return data;
  };
  const added = await insert();
  if (added.length === rows.length) return toNextTasks(added);

  // Some are there from an earlier completion of the same task. One in the
  // recycle bin makes way for a new one, a real delete because the id is the
  // same. An open one stays as the user has it, and a done one stays done: the
  // series has moved on.
  const { error: deleteError } = await supabase
    .from("tasks")
    .delete()
    .in("id", ids)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .neq("status", "done");
  if (deleteError) throw new Error(deleteError.message);
  await insert();
  const { data: open, error } = await supabase
    .from("tasks")
    .select("id, title, due_date, due_time, reminder")
    .in("id", ids)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .neq("status", "done");
  if (error) throw new Error(error.message);
  return toNextTasks(open);
}

/**
 * Moves the next occurrence of tasks that are open again to the recycle bin,
 * and returns how many were moved. Only one that nobody has changed since it
 * was added: an edited or finished one is the user's own by now, and stays.
 */
export async function removeNextTasks(
  supabase: Client,
  taskIds: readonly string[],
  userId: string,
): Promise<number> {
  const { data: open, error } = await supabase
    .from("tasks")
    .select("id, created_at, updated_at")
    .in("id", await Promise.all(taskIds.map(nextTaskId)))
    .eq("user_id", userId)
    .is("deleted_at", null)
    .neq("status", "done");
  if (error) throw new Error(error.message);
  // Both are set by the insert, and a trigger moves updated_at on every change.
  const unchanged = open.filter((task) => task.updated_at === task.created_at);
  if (unchanged.length === 0) return 0;

  const { data: removed, error: removeError } = await supabase
    .from("tasks")
    .update({ deleted_at: new Date().toISOString() })
    .in(
      "id",
      unchanged.map(({ id }) => id),
    )
    .eq("user_id", userId)
    .is("deleted_at", null)
    .neq("status", "done")
    .select("id");
  if (removeError) throw new Error(removeError.message);
  return removed.length;
}

/**
 * Completes the open tasks among `ids` and adds the next occurrence of those
 * that repeat. Tasks that are done, deleted or not the user's are skipped.
 *
 * The next occurrence is saved first. If the app closes between the two steps
 * the task is simply still open, and completing it again finds the row; the
 * other way round, the repeat would end without a word.
 */
export async function completeTasks(
  supabase: Client,
  ids: readonly string[],
  userId: string,
): Promise<Completion> {
  const { data: rows, error } = await supabase
    .from("tasks")
    .select("*")
    .in("id", [...ids])
    .eq("user_id", userId)
    .is("deleted_at", null)
    .neq("status", "done");
  if (error) throw new Error(error.message);
  if (rows.length === 0) return { completed: [], next: [] };

  const next = await addNextTasks(supabase, rows.map(hydrateTask), userId);
  const { data: completed, error: completeError } = await supabase
    .from("tasks")
    .update({ status: "done", completed_at: new Date().toISOString() })
    .in(
      "id",
      rows.map(({ id }) => id),
    )
    .eq("user_id", userId)
    .is("deleted_at", null)
    .neq("status", "done")
    .select("id, title");
  // The next occurrence stays, even though the task may still be open: a lost
  // answer looks the same as a failure, and then this is all that is left of
  // the series. Completing the task again reuses it.
  if (completeError) throw new Error(completeError.message);
  return { completed, next };
}

/**
 * Undoes completions: each task gets the given open status and loses its
 * completion time, and the next occurrence it led to is taken back. Returns how
 * many were. One update per status, since a bulk completion can span several.
 * A task deleted since is left alone, or its live next one would go with it.
 */
export async function restoreTasks(
  supabase: Client,
  entries: readonly RestoreEntry[],
  userId: string,
): Promise<number> {
  const byStatus = new Map<TaskStatus, string[]>();
  for (const { id, status } of entries) {
    byStatus.set(status, [...(byStatus.get(status) ?? []), id]);
  }
  const reopened: string[] = [];
  for (const [status, ids] of byStatus) {
    const { data, error } = await supabase
      .from("tasks")
      .update({ status, completed_at: null })
      .in("id", ids)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .select("id");
    if (error) throw new Error(error.message);
    reopened.push(...data.map(({ id }) => id));
  }
  // All of them, since the repeat may have been switched off after completing.
  // The tasks are open again, which is what was asked for. A next occurrence
  // left behind does no harm: completing the task again reuses it.
  return removeNextTasks(supabase, reopened, userId).catch((error) => {
    console.error("[tasks] next occurrence not removed:", error);
    return 0;
  });
}
