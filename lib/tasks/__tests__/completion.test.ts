// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";
import type { Database } from "@/lib/types/database";
import { completeTasks, nextTaskId, nextTaskLabel, restoreTasks } from "../completion";

type TaskUpdate = Database["public"]["Tables"]["tasks"]["Update"];

const USER = "user-1";
const TASK = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const OTHER = "123e4567-e89b-12d3-a456-426614174000";
/** uuid5(TASK, "next-occurrence"), computed with Python's uuid module. */
const NEXT = "6491c57e-494d-56d7-a64f-8e8feb54cf3f";

const dubai = (text: string) => new Date(`${text.replace(" ", "T")}+04:00`);

const task = (over: Row = {}): Row => ({
  id: TASK,
  user_id: USER,
  title: "Take medicine",
  description: "With water",
  status: "in_progress",
  priority: "P1",
  due_date: "2026-12-26",
  due_time: "21:00:00",
  completed_at: null,
  is_focus: true,
  focus_date: "2026-12-26",
  is_starred: true,
  labels: ["health"],
  subtasks: [{ id: "s1", title: "Pill", done: true }],
  attachments: [],
  recurrence: "FREQ=DAILY",
  reminder: dubai("2026-12-26 20:45").toISOString(),
  estimated_time: 5,
  project_id: "p1",
  area: "health",
  deleted_at: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  ...over,
});

const db = (...tasks: Row[]) => new FakeAdmin({ tasks });
const byId = (admin: FakeAdmin, id: string) =>
  admin.rows("tasks").find((row) => row.id === id);
const complete = (admin: FakeAdmin, ...ids: string[]) =>
  completeTasks(admin.client, ids, USER);
const undo = (admin: FakeAdmin, id = TASK) =>
  restoreTasks(admin.client, [{ id, status: "in_progress" }], USER);

const edit = (admin: FakeAdmin, id: string, change: TaskUpdate) =>
  admin.client.from("tasks").update(change).eq("id", id);

/** Completes a one-task database and returns the row that follows, if any. */
async function follow(over: Row): Promise<Row | undefined> {
  const admin = db(task(over));
  await complete(admin, TASK);
  return byId(admin, NEXT);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: dubai("2026-12-26 20:50") });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("completeTasks", () => {
  it("adds the next occurrence of a repeating task", async () => {
    const admin = db(task());
    await expect(complete(admin, TASK)).resolves.toEqual({
      completed: [expect.objectContaining({ id: TASK, title: "Take medicine" })],
      next: [
        { id: NEXT, title: "Take medicine", date: "2026-12-27", time: "21:00:00" },
      ],
    });
    // The finished one stays on its own day for the Done tab.
    expect(byId(admin, TASK)).toMatchObject({
      status: "done",
      completed_at: new Date().toISOString(),
      due_date: "2026-12-26",
    });
    expect(byId(admin, NEXT)).toMatchObject({
      user_id: USER,
      title: "Take medicine",
      description: "With water",
      status: "todo",
      completed_at: null,
      priority: "P1",
      due_date: "2026-12-27",
      due_time: "21:00:00",
      reminder: dubai("2026-12-27 20:45").toISOString(),
      recurrence: "FREQ=DAILY",
      is_focus: false,
      focus_date: null,
      is_starred: true,
      labels: ["health"],
      subtasks: [{ id: "s1", title: "Pill", done: false }],
      estimated_time: 5,
      project_id: "p1",
      area: "health",
      deleted_at: null,
    });
  });

  it("only completes a task that does not repeat", async () => {
    const admin = db(task({ recurrence: null }));
    await expect(complete(admin, TASK)).resolves.toMatchObject({ next: [] });
    expect(admin.rows("tasks")).toHaveLength(1);
  });

  it("adds one occurrence however often it is completed", async () => {
    const admin = db(task());
    await Promise.all([complete(admin, TASK), complete(admin, TASK)]);
    await expect(complete(admin, TASK)).resolves.toEqual({ completed: [], next: [] });
    expect(admin.rows("tasks")).toHaveLength(2);
  });

  it("completes several at once, each with its own next one", async () => {
    const admin = db(
      task(),
      task({ id: OTHER, title: "Pay rent", recurrence: "FREQ=MONTHLY" }),
      task({ id: "plain", recurrence: null }),
    );
    const { completed, next } = await complete(admin, TASK, OTHER, "plain");
    expect(completed).toHaveLength(3);
    expect(next.map(({ title, date }) => [title, date])).toEqual([
      ["Take medicine", "2026-12-27"],
      ["Pay rent", "2027-01-26"],
    ]);
  });

  it("leaves done, deleted and other people's tasks alone", async () => {
    const rows = [
      task({ id: "done", status: "done", completed_at: "2026-12-25T10:00:00.000Z" }),
      task({ id: "gone", deleted_at: "2026-12-25T10:00:00.000Z" }),
      task({ id: "theirs", user_id: "user-2" }),
    ];
    const admin = db(...structuredClone(rows));
    await expect(complete(admin, "done", "gone", "theirs")).resolves.toEqual({
      completed: [],
      next: [],
    });
    expect(admin.rows("tasks")).toEqual(rows);
  });
});

describe("the next occurrence", () => {
  it("comes once and not overdue when the task is completed late", async () => {
    // Due on the 23rd at 21:00, completed on the 26th at 20:50: tonight's is
    // still ahead.
    const tonight = await follow({
      due_date: "2026-12-23",
      reminder: dubai("2026-12-23 20:45").toISOString(),
    });
    expect(tonight).toMatchObject({
      due_date: "2026-12-26",
      reminder: dubai("2026-12-26 20:45").toISOString(),
    });
    vi.setSystemTime(dubai("2026-12-26 21:10"));
    expect(await follow({ due_date: "2026-12-23" })).toMatchObject({
      due_date: "2026-12-27",
    });
  });

  it("comes after the task's own date when it is completed early", async () => {
    expect(await follow({ due_date: "2026-12-30" })).toMatchObject({
      due_date: "2026-12-31",
    });
  });

  it("uses the Dubai day around midnight", async () => {
    // 22:30 UTC on the 26th is 02:30 on the 27th in Dubai.
    vi.setSystemTime(new Date("2026-12-26T22:30:00Z"));
    expect(
      await follow({ due_date: "2026-12-25", due_time: null }),
    ).toMatchObject({ due_date: "2026-12-27" });
  });

  it("ends after the last of N", async () => {
    const admin = db(task({ recurrence: "FREQ=DAILY;COUNT=3" }));
    let open: string | undefined = TASK;
    let completed = 0;
    while (open) {
      const result: Awaited<ReturnType<typeof complete>> = await complete(admin, open);
      completed += 1;
      open = result.next[0]?.id;
    }
    expect(completed).toBe(3);
    expect(admin.rows("tasks").map((row) => row.due_date)).toEqual([
      "2026-12-26",
      "2026-12-27",
      "2026-12-28",
    ]);
  });

  it("counts occurrences missed by completing late", async () => {
    vi.setSystemTime(dubai("2026-12-28 12:00"));
    expect(await follow({ recurrence: "FREQ=DAILY;COUNT=5" })).toMatchObject({
      due_date: "2026-12-28",
      recurrence: "FREQ=DAILY;COUNT=3",
    });
    expect(await follow({ recurrence: "FREQ=DAILY;COUNT=2" })).toBeUndefined();
  });

  it("ends on the end date", async () => {
    expect(await follow({ recurrence: "FREQ=DAILY;UNTIL=20261227" })).toBeDefined();
    expect(await follow({ recurrence: "FREQ=DAILY;UNTIL=20261226" })).toBeUndefined();
  });

  it("returns to the 31st after a short month", async () => {
    const admin = db(
      task({ due_date: "2027-01-31", recurrence: "FREQ=MONTHLY", reminder: null }),
    );
    const { next } = await complete(admin, TASK);
    const { next: after } = await complete(admin, next[0].id);
    expect([next[0].date, after[0].date]).toEqual(["2027-02-28", "2027-03-31"]);
  });

  it("runs from the reminder, or from today, without a due date", async () => {
    const undated = { due_date: null, due_time: null };
    expect(await follow(undated)).toMatchObject({
      due_date: null,
      reminder: dubai("2026-12-27 20:45").toISOString(),
    });
    expect(await follow({ ...undated, reminder: null })).toMatchObject({
      due_date: "2026-12-27",
      reminder: null,
    });
  });
});

describe("restoreTasks", () => {
  it("reopens the task and takes its next occurrence back", async () => {
    const admin = db(task());
    await complete(admin, TASK);
    await expect(undo(admin)).resolves.toBe(1);
    expect(byId(admin, TASK)).toMatchObject({
      status: "in_progress",
      completed_at: null,
      deleted_at: null,
    });
    expect(byId(admin, NEXT)?.deleted_at).not.toBeNull();
  });

  it("adds a new one, up to date, when the task is completed again", async () => {
    // Twice over: the one that comes back can be taken back again.
    const admin = db(task());
    for (const title of ["First name", "Second name"]) {
      await edit(admin, TASK, { title });
      await complete(admin, TASK);
      expect(byId(admin, NEXT)).toMatchObject({ title, deleted_at: null });
      await expect(undo(admin)).resolves.toBe(1);
    }
    expect(admin.rows("tasks")).toHaveLength(2);
  });

  it("uses changes that were made to the finished task before reopening it", async () => {
    const admin = db(task({ recurrence: "FREQ=WEEKLY" }));
    await complete(admin, TASK);
    await edit(admin, TASK, { recurrence: "FREQ=DAILY", title: "Every day" });
    await undo(admin);
    await expect(complete(admin, TASK)).resolves.toMatchObject({
      next: [{ title: "Every day", date: "2026-12-27" }],
    });
    expect(byId(admin, NEXT)?.recurrence).toBe("FREQ=DAILY");
  });

  it("keeps a next occurrence the user has changed, and reuses it", async () => {
    const admin = db(task({ recurrence: "FREQ=WEEKLY" }));
    await complete(admin, TASK);
    const change = { title: "Ask the doctor", due_date: "2026-12-30", due_time: "22:00:00" };
    await edit(admin, NEXT, change);
    await expect(undo(admin)).resolves.toBe(0);
    await expect(complete(admin, TASK)).resolves.toMatchObject({
      next: [{ id: NEXT, title: "Ask the doctor", date: "2026-12-30", time: "22:00:00" }],
    });
    expect(byId(admin, NEXT)).toMatchObject({ ...change, deleted_at: null });
  });

  it("keeps a last occurrence that was postponed past the end of the series", async () => {
    const admin = db(task({ recurrence: "FREQ=DAILY;COUNT=2" }));
    await complete(admin, TASK);
    await edit(admin, NEXT, { due_date: "2027-01-05" });
    vi.setSystemTime(dubai("2026-12-30 12:00"));
    await undo(admin);
    await complete(admin, TASK);
    expect(byId(admin, NEXT)).toMatchObject({ due_date: "2027-01-05", deleted_at: null });
  });

  it("adds a new one if the user had deleted it", async () => {
    // Completed by mistake, undone by hand, then completed for real.
    const admin = db(task());
    await complete(admin, TASK);
    await edit(admin, NEXT, { deleted_at: "2026-12-26T17:00:00.000Z" });
    await undo(admin);
    await expect(complete(admin, TASK)).resolves.toMatchObject({ next: [{ id: NEXT }] });
    expect(byId(admin, NEXT)?.deleted_at).toBeNull();
  });

  it("takes it back when the repeat was switched off after completing", async () => {
    const admin = db(task());
    await complete(admin, TASK);
    await edit(admin, TASK, { recurrence: null });
    await expect(undo(admin)).resolves.toBe(1);
  });

  it("puts back a task and its next occurrence that were completed together", async () => {
    const admin = db(task());
    await complete(admin, TASK);
    await complete(admin, NEXT);
    await undo(admin);
    await undo(admin, NEXT);
    await complete(admin, TASK, NEXT);
    await restoreTasks(
      admin.client,
      [
        { id: TASK, status: "todo" },
        { id: NEXT, status: "todo" },
      ],
      USER,
    );
    for (const id of [TASK, NEXT]) {
      expect(byId(admin, id)).toMatchObject({ status: "todo", deleted_at: null });
    }
  });

  it("does not restart the series from an older task, even if a later one was deleted", async () => {
    const admin = db(task());
    await complete(admin, TASK);
    await complete(admin, NEXT);
    Object.assign(byId(admin, NEXT) ?? {}, { deleted_at: "2026-12-26T17:00:00.000Z" });
    await undo(admin);
    await expect(complete(admin, TASK)).resolves.toMatchObject({ next: [] });
    expect(byId(admin, NEXT)).toMatchObject({ status: "done" });
    expect(admin.rows("tasks").filter((row) => row.status === "todo")).toHaveLength(1);
  });

  it("leaves the series alone when the task is in the recycle bin", async () => {
    // A Done tab that has not heard of the deletion still offers to reopen it.
    const admin = db(task());
    await complete(admin, TASK);
    Object.assign(byId(admin, TASK) ?? {}, { deleted_at: "2026-12-26T17:00:00.000Z" });
    await expect(undo(admin)).resolves.toBe(0);
    expect(byId(admin, TASK)?.status).toBe("done");
    expect(byId(admin, NEXT)?.deleted_at).toBeNull();
  });

  it("keeps a next occurrence that is done already", async () => {
    const admin = db(task());
    await complete(admin, TASK);
    await complete(admin, NEXT);
    await expect(undo(admin)).resolves.toBe(0);
    expect(byId(admin, NEXT)).toMatchObject({ status: "done", deleted_at: null });
    // Completing the old one again does not restart the series.
    await expect(complete(admin, TASK)).resolves.toMatchObject({ next: [] });
    expect(admin.rows("tasks")).toHaveLength(3);
  });

  it("gives each task its own status and removes nothing else", async () => {
    const admin = db(
      task({ recurrence: null, status: "done" }),
      task({ id: OTHER, recurrence: null, status: "done" }),
      task({ id: "theirs", user_id: "user-2", status: "done" }),
    );
    await expect(
      restoreTasks(
        admin.client,
        [
          { id: TASK, status: "blocked" },
          { id: OTHER, status: "todo" },
          { id: "theirs", status: "todo" },
        ],
        USER,
      ),
    ).resolves.toBe(0);
    expect(admin.rows("tasks").map((row) => row.status)).toEqual([
      "blocked",
      "todo",
      "done",
    ]);
  });
});

describe("when the database fails", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("leaves the task open if the next occurrence cannot be saved", async () => {
    for (const step of ["tasks:select", "tasks:upsert"]) {
      const admin = db(task());
      admin.failNext.push(step);
      await expect(complete(admin, TASK)).rejects.toThrow("unavailable");
      expect(admin.rows("tasks")).toEqual([task()]);
    }
  });

  it("keeps the next occurrence when it cannot tell whether the task was completed", async () => {
    // A lost answer looks like a failure, though the task was completed.
    const admin = db(task());
    const from = admin.from.bind(admin);
    vi.spyOn(admin, "from").mockImplementation((table) => {
      const query = from(table);
      const update = query.update;
      query.update = (values) => {
        Object.assign(byId(admin, TASK) ?? {}, values);
        admin.failNext.push("tasks:update");
        return update(values);
      };
      return query;
    });
    await expect(complete(admin, TASK)).rejects.toThrow("unavailable");
    expect(byId(admin, TASK)?.status).toBe("done");
    expect(byId(admin, NEXT)).toMatchObject({ status: "todo", deleted_at: null });
  });

  it("reuses that occurrence when the task is completed again", async () => {
    const admin = db(task());
    admin.failNext.push("tasks:update");
    await expect(complete(admin, TASK)).rejects.toThrow("unavailable");
    expect(byId(admin, TASK)?.status).toBe("in_progress");
    await expect(complete(admin, TASK)).resolves.toMatchObject({
      completed: [{ id: TASK }],
      next: [{ id: NEXT, date: "2026-12-27" }],
    });
    expect(admin.rows("tasks")).toHaveLength(2);
  });

  it("leaves the task open if the one in the recycle bin cannot be replaced", async () => {
    for (const step of ["tasks:delete", "tasks:select", "tasks:upsert"]) {
      const admin = db(task());
      await complete(admin, TASK);
      await undo(admin);
      const from = admin.from.bind(admin);
      let calls = 0;
      vi.spyOn(admin, "from").mockImplementation((table) => {
        calls += 1;
        // After the first read and the first insert.
        if (calls === 3) admin.failNext.push(step);
        return from(table);
      });
      await expect(complete(admin, TASK), step).rejects.toThrow("unavailable");
      expect(byId(admin, TASK)?.status).toBe("in_progress");
    }
  });

  it("undo fails only when the task itself cannot be reopened", async () => {
    const admin = db(task());
    await complete(admin, TASK);
    admin.failNext.push("tasks:update");
    await expect(undo(admin)).rejects.toThrow("unavailable");

    for (const step of ["tasks:select", "tasks:update"]) {
      const from = admin.from.bind(admin);
      let calls = 0;
      const spy = vi.spyOn(admin, "from").mockImplementation((table) => {
        calls += 1;
        // After the update that reopens the task.
        if (calls === 2) admin.failNext.push(step);
        return from(table);
      });
      await expect(undo(admin), step).resolves.toBe(0);
      spy.mockRestore();
      expect(byId(admin, TASK)?.status).toBe("in_progress");
      expect(byId(admin, NEXT)?.deleted_at).toBeNull();
    }
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});

describe("nextTaskId", () => {
  it("is a version 5 UUID of the task's id", async () => {
    await expect(nextTaskId(TASK)).resolves.toBe(NEXT);
    await expect(nextTaskId(OTHER)).resolves.toBe(
      "62c27b55-ab2e-55e6-8992-6ff2a12d13f7",
    );
  });
});

describe("nextTaskLabel", () => {
  it("names the day and the time", () => {
    const next = { id: NEXT, title: "x", date: "2026-12-27", time: "21:00:00" };
    expect(nextTaskLabel(next)).toBe("Tomorrow at 9:00 PM");
    expect(nextTaskLabel({ ...next, date: "2027-01-31", time: null })).toBe("31/01/2027");
  });
});
