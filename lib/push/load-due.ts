// Reads what could be due in the current window. Runs with the service-role
// client, which bypasses RLS: every query carries .eq("user_id") and skips the
// recycle bin itself.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import {
  debtReminder,
  followUpReminder,
  habitReminders,
  habitsDue,
  morningDate,
  taskReminders,
  untimedTaskReminder,
  type DueReminder,
  type DueWindow,
  type FollowUpRow,
  type HabitRow,
  type TaskRow,
} from "./reminders";
import type { PushReminderType } from "./types";

type Admin = SupabaseClient<Database>;

const TASK_COLUMNS = "id, title, due_date, due_time, reminder, created_at";

function rowsOrThrow<T>(
  what: string,
  result: { data: T[] | null; error: { message: string } | null },
): T[] {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data ?? [];
}

async function loadTaskReminders(
  admin: Admin,
  userId: string,
  window: DueWindow,
): Promise<DueReminder[]> {
  const openTasks = () =>
    admin
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .is("completed_at", null)
      .neq("status", "done");
  const morning = morningDate(window);

  const [byReminder, untimed, ...byDueTime] = await Promise.all([
    openTasks()
      .gte("reminder", window.start.toISOString())
      .lte("reminder", window.end.toISOString()),
    morning
      ? openTasks().eq("due_date", morning).is("due_time", null)
      : Promise.resolve({ data: null, error: null }),
    ...window.ranges.map((range) =>
      openTasks()
        .eq("due_date", range.date)
        .gte("due_time", range.from)
        .lte("due_time", range.to),
    ),
  ]);

  // A task can match on its reminder and on its due time.
  const timed = new Map<string, TaskRow>();
  for (const result of [byReminder, ...byDueTime]) {
    for (const task of rowsOrThrow("tasks", result)) timed.set(task.id, task);
  }
  const summary = morning
    ? untimedTaskReminder(rowsOrThrow("untimed tasks", untimed), morning)
    : null;
  return [
    ...taskReminders([...timed.values()], window),
    ...(summary ? [summary] : []),
  ];
}

async function loadHabitReminders(
  admin: Admin,
  userId: string,
  window: DueWindow,
): Promise<DueReminder[]> {
  const activeHabits = () =>
    admin
      .from("habits")
      .select("id, name, target_days, reminder_time, created_at")
      .eq("user_id", userId)
      .eq("active", true)
      .is("deleted_at", null);

  const results = await Promise.all([
    ...window.ranges.map((range) =>
      activeHabits()
        .gte("reminder_time", range.from)
        .lte("reminder_time", range.to),
    ),
    // Habits without a time are announced with the morning reminders.
    ...(morningDate(window) ? [activeHabits().is("reminder_time", null)] : []),
  ]);
  const habits: HabitRow[] = results.flatMap((r) => rowsOrThrow("habits", r));
  const due = habitsDue(habits, window);
  if (due.length === 0) return [];

  const logged = rowsOrThrow(
    "habit logs",
    await admin
      .from("habit_logs")
      .select("habit_id, logged_date")
      .eq("user_id", userId)
      .eq("completed", true)
      .is("deleted_at", null)
      .in("habit_id", [...new Set(due.map((d) => d.habit.id))])
      .in("logged_date", [...new Set(due.map((d) => d.date))]),
  );
  const done = new Set(logged.map((l) => `${l.habit_id}|${l.logged_date}`));
  return habitReminders(due.filter((d) => !done.has(`${d.habit.id}|${d.date}`)));
}

async function loadFollowUpReminder(
  admin: Admin,
  userId: string,
  date: string,
): Promise<DueReminder[]> {
  const interactions = rowsOrThrow(
    "follow-ups",
    await admin
      .from("interactions")
      .select("id, contact_id, created_at")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .eq("follow_up_date", date),
  );
  if (interactions.length === 0) return [];
  const contacts = rowsOrThrow(
    "contacts",
    await admin
      .from("contacts")
      .select("id, name")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .in("id", [...new Set(interactions.map((i) => i.contact_id))]),
  );
  const names = new Map(contacts.map((c) => [c.id, c.name]));
  // A follow-up whose contact was deleted is dropped.
  const rows = interactions.flatMap((i): FollowUpRow[] => {
    const contactName = names.get(i.contact_id);
    return contactName
      ? [{ id: i.id, created_at: i.created_at, contactName }]
      : [];
  });
  const reminder = followUpReminder(rows, date);
  return reminder ? [reminder] : [];
}

async function loadDebtReminder(
  admin: Admin,
  userId: string,
  date: string,
): Promise<DueReminder[]> {
  const debts = rowsOrThrow(
    "debts",
    await admin
      .from("debts")
      .select("id, creditor, type, amount, created_at")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .is("paid_at", null)
      .eq("due_date", date),
  );
  const reminder = debtReminder(debts, date);
  return reminder ? [reminder] : [];
}

/**
 * Everything due for one user. A module whose query fails is logged and left
 * out, so a problem with debts can never silence a task.
 */
export async function loadDueReminders(
  admin: Admin,
  userId: string,
  wanted: ReadonlySet<PushReminderType>,
  window: DueWindow,
): Promise<{ reminders: DueReminder[]; failedLoads: number }> {
  const morning = morningDate(window);
  const loads: Promise<DueReminder[]>[] = [];
  if (wanted.has("task_due")) {
    loads.push(loadTaskReminders(admin, userId, window));
  }
  if (wanted.has("habit_nudge")) {
    loads.push(loadHabitReminders(admin, userId, window));
  }
  if (morning && wanted.has("crm_followup")) {
    loads.push(loadFollowUpReminder(admin, userId, morning));
  }
  if (morning && wanted.has("debt_due")) {
    loads.push(loadDebtReminder(admin, userId, morning));
  }

  const settled = await Promise.allSettled(loads);
  let failedLoads = 0;
  const reminders = settled.flatMap((result) => {
    if (result.status === "fulfilled") return result.value;
    failedLoads += 1;
    console.error("[push] could not load reminders:", result.reason);
    return [];
  });
  return { reminders, failedLoads };
}
