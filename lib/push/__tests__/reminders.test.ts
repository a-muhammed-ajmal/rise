import { describe, expect, it } from "vitest";
import {
  debtReminder,
  dueWindow,
  followUpReminder,
  habitReminders,
  habitsDue,
  morningDate,
  taskDueLabel,
  taskReminders,
  untimedTaskReminder,
  type HabitRow,
  type TaskRow,
} from "../reminders";

const LONG_AGO = "2026-01-01T00:00:00Z";

/** A Dubai wall-clock moment. */
const dubai = (text: string) => new Date(`${text.replace(" ", "T")}+04:00`);

const task = (over: Partial<TaskRow> = {}): TaskRow => ({
  id: "11111111-2222-3333-4444-555555555555",
  title: "Call the bank",
  due_date: "2026-12-26",
  due_time: "17:00:00",
  reminder: null,
  created_at: LONG_AGO,
  ...over,
});

const habit = (over: Partial<HabitRow> = {}): HabitRow => ({
  id: "h1",
  name: "Fajr",
  target_days: [0, 1, 2, 3, 4, 5, 6],
  reminder_time: "06:30:00",
  created_at: LONG_AGO,
  ...over,
});

describe("dueWindow", () => {
  it("covers this minute and the 14 before it, in Dubai time", () => {
    const window = dueWindow(dubai("2026-12-26 17:00:20"));
    expect(window.start).toEqual(dubai("2026-12-26 16:46:00"));
    expect(window.ranges).toEqual([
      { date: "2026-12-26", from: "16:46", to: "17:00" },
    ]);
  });

  it("splits at midnight in Dubai, not at midnight UTC", () => {
    expect(dueWindow(dubai("2026-12-27 00:05:00")).ranges).toEqual([
      { date: "2026-12-26", from: "23:51", to: "23:59" },
      { date: "2026-12-27", from: "00:00", to: "00:05" },
    ]);
    // 04:00 Dubai is 00:00 UTC: one day, one range.
    expect(dueWindow(dubai("2026-12-27 04:05:00")).ranges).toHaveLength(1);
  });

  it("holds the morning reminders only from 8:00 to 8:14", () => {
    const at = (time: string) => morningDate(dueWindow(dubai(`2026-12-26 ${time}`)));
    expect(at("07:59:59")).toBeNull();
    expect(at("08:00:00")).toBe("2026-12-26");
    expect(at("08:14:59")).toBe("2026-12-26");
    expect(at("08:15:00")).toBeNull();
  });
});

describe("taskReminders", () => {
  it("fires in the minute the task is due and says when", () => {
    const [reminder, ...rest] = taskReminders(
      [task()],
      dueWindow(dubai("2026-12-26 17:00:01")),
    );
    expect(rest).toEqual([]);
    expect(reminder.instant).toEqual(dubai("2026-12-26 17:00:00"));
    expect(reminder.payload).toEqual({
      title: "Call the bank",
      body: "Due today at 5:00 PM",
      url: "/productivity?task=11111111-2222-3333-4444-555555555555",
      tag: "task-11111111-2222-3333-4444-555555555555",
      timestamp: dubai("2026-12-26 17:00:00").getTime(),
    });
  });

  it("does not fire early, or after the catch-up window", () => {
    const at = (time: string) =>
      taskReminders([task()], dueWindow(dubai(`2026-12-26 ${time}`)));
    expect(at("16:59:59")).toEqual([]);
    expect(at("17:14:59")).toHaveLength(1);
    expect(at("17:15:00")).toEqual([]);
  });

  it("fires at the reminder and names the later due time", () => {
    const [reminder] = taskReminders(
      [
        task({
          due_date: "2026-12-27",
          reminder: dubai("2026-12-26 09:15:00").toISOString(),
        }),
      ],
      dueWindow(dubai("2026-12-26 09:15:02")),
    );
    expect(reminder.payload.body).toBe("Due tomorrow at 5:00 PM");
    expect(reminder.instant).toEqual(dubai("2026-12-26 09:15:00"));
  });

  it("sends one notification when the reminder is the due time", () => {
    const reminders = taskReminders(
      [task({ reminder: dubai("2026-12-26 17:00:00").toISOString() })],
      dueWindow(dubai("2026-12-26 17:00:01")),
    );
    expect(reminders).toHaveLength(1);
  });

  it("sends both when they are different minutes", () => {
    const reminders = taskReminders(
      [task({ reminder: dubai("2026-12-26 16:55:00").toISOString() })],
      dueWindow(dubai("2026-12-26 17:00:01")),
    );
    expect(reminders.map((r) => r.instant)).toEqual([
      dubai("2026-12-26 16:55:00"),
      dubai("2026-12-26 17:00:00"),
    ]);
  });

  it("ignores a task created after the moment it names", () => {
    const late = task({ created_at: dubai("2026-12-26 17:05:00").toISOString() });
    expect(
      taskReminders([late], dueWindow(dubai("2026-12-26 17:05:01"))),
    ).toEqual([]);
  });

  it("skips values that are not dates", () => {
    const broken = task({ reminder: "nonsense", due_time: "99:99" });
    expect(
      taskReminders([broken], dueWindow(dubai("2026-12-26 17:00:01"))),
    ).toEqual([]);
  });

  it("shortens a long title", () => {
    const [reminder] = taskReminders(
      [task({ title: "x".repeat(500) })],
      dueWindow(dubai("2026-12-26 17:00:01")),
    );
    expect(reminder.payload.title.length).toBeLessThan(100);
  });
});

describe("taskDueLabel", () => {
  const today = "2026-12-26";
  it.each([
    [{ due_date: null, due_time: null }, "Reminder"],
    [{ due_date: "2026-12-26", due_time: null }, "Due today"],
    [{ due_date: "2026-12-27", due_time: "09:30" }, "Due tomorrow at 9:30 AM"],
    [{ due_date: "2026-12-30", due_time: null }, "Due 30/12/2026"],
    [{ due_date: "2026-12-24", due_time: "12:00" }, "Was due 24/12/2026 at 12:00 PM"],
  ])("%o reads %s", (value, label) => {
    expect(taskDueLabel(value, today)).toBe(label);
  });
});

describe("untimedTaskReminder", () => {
  const date = "2026-12-26";
  it("names a single task and opens it", () => {
    const reminder = untimedTaskReminder([task({ due_time: null })], date);
    expect(reminder?.payload).toMatchObject({
      title: "Call the bank",
      body: "Due today",
      url: "/productivity?task=11111111-2222-3333-4444-555555555555",
    });
    expect(reminder?.instant).toEqual(dubai("2026-12-26 08:00:00"));
  });

  it("puts several in one notification", () => {
    const rows = ["A", "B", "C", "D", "E"].map((title, i) =>
      task({ id: `t${i}`, title, due_time: null }),
    );
    expect(untimedTaskReminder(rows, date)?.payload).toMatchObject({
      title: "5 tasks due today",
      body: "A, B, C and 2 more",
      url: "/productivity",
    });
  });

  it("leaves out timed tasks, other days and tasks added since", () => {
    expect(
      untimedTaskReminder(
        [
          task(),
          task({ due_time: null, due_date: "2026-12-27" }),
          task({
            due_time: null,
            created_at: dubai("2026-12-26 08:01:00").toISOString(),
          }),
        ],
        date,
      ),
    ).toBeNull();
  });
});

it("leaves a date-only task out of the morning list when its own reminder is at 8:00", () => {
  const at = (time: string) => dubai(`2026-12-26 ${time}`).toISOString();
  const remind = (reminder: string) =>
    untimedTaskReminder([task({ due_time: null, reminder })], "2026-12-26");
  expect(remind(at("08:00:00"))).toBeNull();
  expect(remind(at("09:00:00"))).not.toBeNull();
});

describe("habits", () => {
  // 26 December 2026 is a Saturday (6).
  const at = (time: string) => dueWindow(dubai(`2026-12-26 ${time}`));

  it("is due at its own minute", () => {
    expect(habitsDue([habit()], at("06:29:59"))).toEqual([]);
    expect(habitsDue([habit()], at("06:30:00"))).toHaveLength(1);
  });

  it("uses 8:00 AM when the habit has no time", () => {
    const untimed = habit({ reminder_time: null });
    expect(habitsDue([untimed], at("06:30:00"))).toEqual([]);
    expect(habitsDue([untimed], at("08:00:00"))[0].time).toBe("08:00");
  });

  it("follows the weekday in Dubai", () => {
    const on = (days: number[]) => habit({ target_days: days });
    expect(habitsDue([on([6])], at("06:30:00"))).toHaveLength(1);
    expect(habitsDue([on([5])], at("06:30:00"))).toEqual([]);
  });

  it("rings once for habits at the same time and separately otherwise", () => {
    const due = habitsDue(
      [
        habit(),
        habit({ id: "h2", name: "Water" }),
        habit({ id: "h3", name: "Walk", reminder_time: "06:35" }),
      ],
      at("06:35:00"),
    );
    const reminders = habitReminders(due);
    expect(reminders.map((r) => [r.payload.title, r.payload.body])).toEqual([
      ["2 habits for 6:30 AM", "Fajr, Water"],
      ["Walk", "Habit for 6:35 AM"],
    ]);
    expect(new Set(reminders.map((r) => r.payload.tag)).size).toBe(2);
  });

  it("ignores a habit added after its time today", () => {
    const added = habit({ created_at: dubai("2026-12-26 06:31:00").toISOString() });
    expect(habitsDue([added], at("06:32:00"))).toEqual([]);
  });
});

describe("followUpReminder", () => {
  const row = (contactName: string, created_at = LONG_AGO) => ({
    id: contactName,
    contactName,
    created_at,
  });

  it("names one person", () => {
    expect(followUpReminder([row("Sara")], "2026-12-26")?.payload).toMatchObject({
      title: "Follow up with Sara",
      url: "/crm",
    });
  });

  it("counts each person once", () => {
    const reminder = followUpReminder(
      [row("Sara"), row("Sara"), row("Omar")],
      "2026-12-26",
    );
    expect(reminder?.payload).toMatchObject({
      title: "2 follow-ups today",
      body: "Sara, Omar",
    });
  });

  it("is null with nothing to say", () => {
    expect(followUpReminder([], "2026-12-26")).toBeNull();
    expect(
      followUpReminder([row("Sara", "2026-12-26T10:00:00Z")], "2026-12-26"),
    ).toBeNull();
  });
});

describe("debtReminder", () => {
  const debt = (over = {}) => ({
    id: "d1",
    creditor: "Ahmed",
    type: "i_owe" as const,
    amount: 1500,
    created_at: LONG_AGO,
    ...over,
  });
  const text = (value: string | undefined) => value?.replace(/\s/g, " ");

  it("says who pays whom", () => {
    expect(text(debtReminder([debt()], "2026-12-26")?.payload.title)).toBe(
      "Pay Ahmed AED 1,500.00",
    );
    expect(
      text(debtReminder([debt({ type: "they_owe" })], "2026-12-26")?.payload.title),
    ).toBe("Ahmed owes you AED 1,500.00");
  });

  it("lists several without cutting an amount short", () => {
    const long = debt({ creditor: "A very long company name that goes on and on" });
    const payload = debtReminder([long, debt()], "2026-12-26")?.payload;
    expect(payload?.title).toBe("2 debts due today");
    expect(text(payload?.body)).toContain("AED 1,500.00, Pay Ahmed AED 1,500.00");
    expect(payload?.url).toBe("/finance?view=debts");
  });

  it("is null with nothing due", () => {
    expect(debtReminder([], "2026-12-26")).toBeNull();
  });
});
