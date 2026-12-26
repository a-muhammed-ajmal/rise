// Which reminders are due right now, and what each one says. Pure: rows in,
// notifications out. The queries live in load-due.ts, delivery in dispatch.ts.
//
// Task due times, habit times and calendar dates are Dubai wall-clock values;
// tasks.reminder is an instant.

import {
  addDaysISO,
  display12h,
  dubaiInstant,
  formatAED,
  formatDate,
  toDubaiDateTime,
  truncateLabel,
} from "@/lib/format";
import type {
  Debt,
  Habit,
  Interaction,
  Task,
} from "@/lib/types/database";
import type { PushPayload, PushReminderType } from "./types";

/**
 * How far back each run looks. A run that was missed, late or failed is picked
 * up by the next one; the claim in dispatch.ts keeps anything already sent from
 * going out twice. Wider would deliver reminders too late to be useful.
 */
export const CATCH_UP_MINUTES = 15;

/** When things that have a day but no time are announced. */
export const MORNING_TIME = "08:00";

const MINUTE_MS = 60_000;
const MAX_TITLE = 80;
const MAX_NAMES = 3;

export type DueReminder = {
  type: PushReminderType;
  /** The task it is about; null for a notification covering several records. */
  entityId: string | null;
  /** When it was due — also what makes it unique, so a reschedule fires again. */
  instant: Date;
  payload: PushPayload;
};

export type MinuteRange = {
  date: string;
  /** First and last minute, inclusive, as "HH:MM". */
  from: string;
  to: string;
};

export type DueWindow = {
  start: Date;
  end: Date;
  /** The window in Dubai wall-clock terms; two ranges when it spans midnight. */
  ranges: MinuteRange[];
};

export function dueWindow(now: Date): DueWindow {
  const thisMinute = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  const start = new Date(thisMinute - (CATCH_UP_MINUTES - 1) * MINUTE_MS);
  const first = toDubaiDateTime(start);
  const last = toDubaiDateTime(now);
  const ranges =
    first.date === last.date
      ? [{ date: last.date, from: first.time, to: last.time }]
      : [
          { date: first.date, from: first.time, to: "23:59" },
          { date: last.date, from: "00:00", to: last.time },
        ];
  return { start, end: now, ranges };
}

/** The Dubai day whose morning summary falls in this window, if any. */
export function morningDate(window: DueWindow): string | null {
  const range = window.ranges.find(
    (r) => r.from <= MORNING_TIME && MORNING_TIME <= r.to,
  );
  return range?.date ?? null;
}

function inWindow(instant: Date, window: DueWindow): boolean {
  return instant >= window.start && instant <= window.end;
}

// A record added after the moment has nothing to be reminded of: without this, a
// task created at 5:05 for 5:00 would ring the instant it was saved.
function existedAt(row: { created_at: string }, instant: Date): boolean {
  return new Date(row.created_at) <= instant;
}

function sameMinute(a: Date, b: Date): boolean {
  return Math.floor(a.getTime() / MINUTE_MS) === Math.floor(b.getTime() / MINUTE_MS);
}

/** "A, B, C and 2 more" */
function nameList(names: string[], maxLength = 40): string {
  const shown = names
    .slice(0, MAX_NAMES)
    .map((name) => truncateLabel(name, maxLength));
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} and ${rest} more` : shown.join(", ");
}

// ─── Tasks ───────────────────────────────────────────────────────────────────

export type TaskRow = Pick<
  Task,
  "id" | "title" | "due_date" | "due_time" | "reminder" | "created_at"
>;

/** "Due today at 5:00 PM", "Due tomorrow", "Was due 24/12/2026", "Reminder". */
export function taskDueLabel(
  task: Pick<Task, "due_date" | "due_time">,
  today: string,
): string {
  if (!task.due_date) return "Reminder";
  const at = task.due_time ? ` at ${display12h(task.due_time)}` : "";
  if (task.due_date === today) return `Due today${at}`;
  if (task.due_date === addDaysISO(today, 1)) return `Due tomorrow${at}`;
  const verb = task.due_date < today ? "Was due" : "Due";
  return `${verb} ${formatDate(task.due_date)}${at}`;
}

function taskReminder(task: TaskRow, instant: Date): DueReminder {
  return {
    type: "task_due",
    entityId: task.id,
    instant,
    payload: {
      title: truncateLabel(task.title, MAX_TITLE),
      body: taskDueLabel(task, toDubaiDateTime(instant).date),
      url: `/productivity?task=${task.id}`,
      tag: `task-${task.id}`,
      timestamp: instant.getTime(),
    },
  };
}

/**
 * One notification per task per moment: at its reminder, and at its due time.
 * When both name the same minute only one is sent.
 */
export function taskReminders(tasks: TaskRow[], window: DueWindow): DueReminder[] {
  const due = new Map<string, DueReminder>();
  for (const task of tasks) {
    const moments = [
      task.reminder ? new Date(task.reminder) : null,
      task.due_date && task.due_time
        ? dubaiInstant(task.due_date, task.due_time)
        : null,
    ];
    for (const moment of moments) {
      if (!moment || Number.isNaN(moment.getTime())) continue;
      if (!inWindow(moment, window) || !existedAt(task, moment)) continue;
      const minute = Math.floor(moment.getTime() / MINUTE_MS);
      due.set(`${task.id}|${minute}`, taskReminder(task, moment));
    }
  }
  return [...due.values()];
}

/** The morning notification for tasks due that day with no time of their own. */
export function untimedTaskReminder(
  tasks: TaskRow[],
  date: string,
): DueReminder | null {
  const instant = dubaiInstant(date, MORNING_TIME);
  if (!instant) return null;
  const rows = tasks.filter(
    (t) =>
      t.due_date === date &&
      !t.due_time &&
      existedAt(t, instant) &&
      // Its own reminder at this very minute already announces it.
      !(t.reminder && sameMinute(new Date(t.reminder), instant)),
  );
  if (rows.length === 0) return null;
  const single = rows.length === 1 ? rows[0] : null;
  return {
    type: "task_due",
    entityId: null,
    instant,
    payload: {
      title: single
        ? truncateLabel(single.title, MAX_TITLE)
        : `${rows.length} tasks due today`,
      body: single ? "Due today" : nameList(rows.map((t) => t.title)),
      url: single ? `/productivity?task=${single.id}` : "/productivity",
      tag: "tasks-today",
      timestamp: instant.getTime(),
    },
  };
}

// ─── Habits ──────────────────────────────────────────────────────────────────

export type HabitRow = Pick<
  Habit,
  "id" | "name" | "target_days" | "reminder_time" | "created_at"
>;

function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// By target_days alone, like Home, Wellness and the streaks: `frequency` can say
// "daily" on a habit the assistant limited to a few days.
function isScheduledOn(habit: HabitRow, date: string): boolean {
  return habit.target_days.includes(weekday(date));
}

/**
 * Habits scheduled for the day at a time inside the window (8:00 AM when the
 * habit has none), keyed by the Dubai date they are for. The caller drops the
 * ones already logged before building the notifications.
 */
export function habitsDue(
  habits: HabitRow[],
  window: DueWindow,
): { habit: HabitRow; date: string; time: string }[] {
  return window.ranges.flatMap(({ date, from, to }) =>
    habits.flatMap((habit) => {
      const time = (habit.reminder_time ?? MORNING_TIME).slice(0, 5);
      if (time < from || time > to || !isScheduledOn(habit, date)) return [];
      const instant = dubaiInstant(date, time);
      if (!instant || !existedAt(habit, instant)) return [];
      return [{ habit, date, time }];
    }),
  );
}

/** One notification per time of day, so several habits at 6:30 ring once. */
export function habitReminders(
  due: { habit: HabitRow; date: string; time: string }[],
): DueReminder[] {
  const groups = new Map<string, typeof due>();
  for (const entry of due) {
    const key = `${entry.date} ${entry.time}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups.values()].flatMap((group): DueReminder[] => {
    const { date, time } = group[0];
    const instant = dubaiInstant(date, time);
    if (!instant) return [];
    const names = group.map((g) => g.habit.name);
    const label = display12h(time);
    return [
      {
        type: "habit_nudge",
        entityId: null,
        instant,
        payload: {
          title:
            names.length === 1
              ? truncateLabel(names[0], MAX_TITLE)
              : `${names.length} habits for ${label}`,
          body: names.length === 1 ? `Habit for ${label}` : nameList(names),
          url: "/wellness",
          tag: `habits-${date}-${time.replace(":", "")}`,
          timestamp: instant.getTime(),
        },
      },
    ];
  });
}

// ─── Follow-ups ──────────────────────────────────────────────────────────────

export type FollowUpRow = Pick<Interaction, "id" | "created_at"> & {
  contactName: string;
};

export function followUpReminder(
  followUps: FollowUpRow[],
  date: string,
): DueReminder | null {
  const instant = dubaiInstant(date, MORNING_TIME);
  if (!instant) return null;
  // Two follow-ups with one person on the same day are one call to make.
  const names = [
    ...new Set(
      followUps
        .filter((row) => existedAt(row, instant))
        .map((row) => row.contactName),
    ),
  ];
  if (names.length === 0) return null;
  return {
    type: "crm_followup",
    entityId: null,
    instant,
    payload: {
      title:
        names.length === 1
          ? `Follow up with ${truncateLabel(names[0], 60)}`
          : `${names.length} follow-ups today`,
      body: names.length === 1 ? "Follow-up due today" : nameList(names),
      url: "/crm",
      tag: "follow-ups",
      timestamp: instant.getTime(),
    },
  };
}

// ─── Debts ───────────────────────────────────────────────────────────────────

export type DebtRow = Pick<
  Debt,
  "id" | "creditor" | "type" | "amount" | "created_at"
>;

export function debtReminder(debts: DebtRow[], date: string): DueReminder | null {
  const instant = dubaiInstant(date, MORNING_TIME);
  if (!instant) return null;
  const rows = debts.filter((debt) => existedAt(debt, instant));
  if (rows.length === 0) return null;
  // The name is shortened, never the amount.
  const describe = (debt: DebtRow) => {
    const name = truncateLabel(debt.creditor, 30);
    const amount = formatAED(debt.amount);
    return debt.type === "i_owe"
      ? `Pay ${name} ${amount}`
      : `${name} owes you ${amount}`;
  };
  return {
    type: "debt_due",
    entityId: null,
    instant,
    payload: {
      title:
        rows.length === 1 ? describe(rows[0]) : `${rows.length} debts due today`,
      body: rows.length === 1 ? "Debt due today" : nameList(rows.map(describe), 80),
      url: "/finance?view=debts",
      tag: "debts-today",
      timestamp: instant.getTime(),
    },
  };
}
