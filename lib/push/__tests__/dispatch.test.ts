// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendPush = vi.hoisted(() => vi.fn());
vi.mock("../send", () => ({ sendPush }));

import { completeTasks } from "@/lib/tasks/completion";
import { dispatchDueReminders } from "../dispatch";
import { FakeAdmin, type Row } from "./fake-admin";

const USER = "user-1";
const TASK = "11111111-2222-3333-4444-555555555555";
const LONG_AGO = "2026-01-01T00:00:00.000Z";
const ALL = ["task_due", "habit_nudge", "crm_followup", "debt_due"];
const VAPID = { subject: "mailto:a@example.com", publicKey: "pub", privateKey: "priv" };

const dubai = (text: string) => new Date(`${text.replace(" ", "T")}+04:00`);
const DUE = dubai("2026-12-26 17:00:01");
const MORNING = dubai("2026-12-26 08:00:01");

const device = (over: Row = {}): Row => ({
  id: "phone",
  user_id: USER,
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  p256dh: "p",
  auth: "a",
  reminder_types: ALL,
  created_at: LONG_AGO,
  ...over,
});
const task = (over: Row = {}): Row => ({
  id: TASK,
  user_id: USER,
  title: "Call the bank",
  status: "todo",
  due_date: "2026-12-26",
  due_time: "17:00:00",
  reminder: null,
  completed_at: null,
  deleted_at: null,
  created_at: LONG_AGO,
  ...over,
});
const habit = (over: Row = {}): Row => ({
  id: "h1",
  user_id: USER,
  name: "Read",
  frequency: "daily",
  target_days: [0, 1, 2, 3, 4, 5, 6],
  reminder_time: "17:00:00",
  active: true,
  deleted_at: null,
  created_at: LONG_AGO,
  ...over,
});

const titles = () => sendPush.mock.calls.map(([, payload]) => payload.title);
const run = (admin: FakeAdmin, now = DUE) =>
  dispatchDueReminders(admin.client, VAPID, now);

beforeEach(() => {
  sendPush.mockReset();
  sendPush.mockResolvedValue({ status: "sent", httpStatus: 201 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("dispatchDueReminders", () => {
  it("sends a due task once and records it", async () => {
    const admin = new FakeAdmin({
      push_subscriptions: [device()],
      tasks: [task()],
    });
    await expect(run(admin)).resolves.toEqual({ due: 1, sent: 1, failed: 0, removed: 0 });
    expect(titles()).toEqual(["Call the bank"]);
    // No Topic: a phone that is offline keeps only four of those.
    expect(sendPush.mock.calls[0][2]).toEqual({ vapid: VAPID });
    expect(admin.rows("push_notification_log")).toEqual([
      expect.objectContaining({
        user_id: USER,
        subscription_id: "phone",
        reminder_type: "task_due",
        entity_id: TASK,
        dedup_key: dubai("2026-12-26 17:00:00").toISOString(),
        status: "sent",
        http_status: 201,
        error: null,
      }),
    ]);
  });

  it("does not send again on the following minutes", async () => {
    const admin = new FakeAdmin({ push_subscriptions: [device()], tasks: [task()] });
    await run(admin);
    await run(admin, dubai("2026-12-26 17:01:01"));
    await run(admin, dubai("2026-12-26 17:14:01"));
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it("sends once when two runs overlap", async () => {
    const admin = new FakeAdmin({ push_subscriptions: [device()], tasks: [task()] });
    await Promise.all([run(admin), run(admin)]);
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it("fires again when the task is moved to a new time", async () => {
    const admin = new FakeAdmin({ push_subscriptions: [device()], tasks: [task()] });
    await run(admin);
    admin.rows("tasks")[0].due_time = "17:05:00";
    await run(admin, dubai("2026-12-26 17:05:01"));
    expect(sendPush).toHaveBeenCalledTimes(2);
  });

  it("retries a failed send on the next run, then stops", async () => {
    const admin = new FakeAdmin({ push_subscriptions: [device()], tasks: [task()] });
    sendPush.mockResolvedValueOnce({ status: "failed", httpStatus: 503, reason: "HTTP 503" });
    await expect(run(admin)).resolves.toMatchObject({ sent: 0, failed: 1 });
    expect(admin.rows("push_notification_log")[0]).toMatchObject({
      status: "failed",
      http_status: 503,
      error: "HTTP 503",
    });
    await expect(run(admin, dubai("2026-12-26 17:01:01"))).resolves.toMatchObject({ sent: 1 });
    await run(admin, dubai("2026-12-26 17:02:01"));
    expect(sendPush).toHaveBeenCalledTimes(2);
    expect(admin.rows("push_notification_log")).toHaveLength(1);
  });

  it("takes over a claim whose run died, but not one still in progress", async () => {
    const claimedAt = (sent_at: Date): Row => ({
      id: "claim",
      user_id: USER,
      subscription_id: "phone",
      reminder_type: "task_due",
      entity_id: TASK,
      dedup_key: dubai("2026-12-26 17:00:00").toISOString(),
      status: "pending",
      sent_at: sent_at.toISOString(),
    });
    const later = dubai("2026-12-26 17:03:01");
    const busy = new FakeAdmin({
      push_subscriptions: [device()],
      tasks: [task()],
      push_notification_log: [claimedAt(dubai("2026-12-26 17:02:30"))],
    });
    await run(busy, later);
    expect(sendPush).not.toHaveBeenCalled();

    const dead = new FakeAdmin({
      push_subscriptions: [device()],
      tasks: [task()],
      push_notification_log: [claimedAt(dubai("2026-12-26 17:00:01"))],
    });
    await run(dead, later);
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it("saves the result again when that fails once, so it does not ring twice", async () => {
    const admin = new FakeAdmin({ push_subscriptions: [device()], tasks: [task()] });
    sendPush.mockImplementationOnce(async () => {
      admin.failNext.push("push_notification_log");
      return { status: "sent", httpStatus: 201 };
    });
    await run(admin);
    expect(admin.rows("push_notification_log")[0].status).toBe("sent");
    await run(admin, dubai("2026-12-26 17:03:01"));
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it("says so when the result cannot be saved at all", async () => {
    const admin = new FakeAdmin({ push_subscriptions: [device()], tasks: [task()] });
    sendPush.mockImplementationOnce(async () => {
      admin.broken.add("push_notification_log");
      return { status: "sent", httpStatus: 201 };
    });
    await expect(run(admin)).resolves.toMatchObject({ sent: 1 });
    expect(console.error).toHaveBeenCalledWith(
      "[push] could not record a delivery:",
      expect.any(String),
    );
  });

  it("removes a device the push service no longer knows, and keeps the others", async () => {
    const admin = new FakeAdmin({
      push_subscriptions: [device({ id: "old" }), device()],
      tasks: [task(), task({ id: "t2", title: "Second" })],
    });
    sendPush.mockResolvedValueOnce({ status: "gone", httpStatus: 410 });
    await expect(run(admin)).resolves.toMatchObject({ sent: 2, removed: 1 });
    expect(admin.rows("push_subscriptions").map((s) => s.id)).toEqual(["phone"]);
  });

  it("sends each device only what it asked for", async () => {
    const admin = new FakeAdmin({
      push_subscriptions: [device({ reminder_types: ["habit_nudge"] })],
      tasks: [task()],
      habits: [habit()],
    });
    await run(admin);
    expect(titles()).toEqual(["Read"]);
    expect(admin.calls).not.toContain("tasks");
  });

  it("does not send a new device what was due before it was turned on", async () => {
    const admin = new FakeAdmin({
      push_subscriptions: [device({ created_at: dubai("2026-12-26 17:00:30").toISOString() })],
      tasks: [task()],
    });
    await run(admin, dubai("2026-12-26 17:01:01"));
    expect(sendPush).not.toHaveBeenCalled();
  });

  it.each([
    ["done", { status: "done" }],
    ["completed", { completed_at: LONG_AGO }],
    ["deleted", { deleted_at: LONG_AGO }],
    ["another user's", { user_id: "user-2" }],
  ])("never announces a task that is %s", async (_label, over) => {
    const admin = new FakeAdmin({
      push_subscriptions: [device()],
      tasks: [task(over), task({ ...over, id: "t2", due_time: null })],
    });
    await run(admin);
    await run(admin, MORNING);
    expect(sendPush).not.toHaveBeenCalled();
  });

  it("skips habits that are logged, inactive or deleted", async () => {
    const admin = new FakeAdmin({
      push_subscriptions: [device()],
      habits: [
        habit(),
        habit({ id: "h2", name: "Missed" }),
        habit({ id: "h3", active: false }),
        habit({ id: "h4", deleted_at: LONG_AGO }),
      ],
      habit_logs: [
        { habit_id: "h1", user_id: USER, logged_date: "2026-12-26", completed: true, deleted_at: null },
        { habit_id: "h2", user_id: USER, logged_date: "2026-12-26", completed: false, deleted_at: null },
        { habit_id: "h2", user_id: USER, logged_date: "2026-12-25", completed: true, deleted_at: null },
      ],
    });
    await run(admin);
    expect(titles()).toEqual(["Missed"]);
  });

  it("sends the morning reminders at 8:00, one per kind", async () => {
    const admin = new FakeAdmin({
      push_subscriptions: [device()],
      tasks: [task({ due_time: null }), task({ id: "t2", title: "Two", due_time: null })],
      habits: [habit({ reminder_time: null })],
      interactions: [
        { id: "i1", user_id: USER, contact_id: "c1", follow_up_date: "2026-12-26", deleted_at: null, created_at: LONG_AGO },
        { id: "i2", user_id: USER, contact_id: "gone", follow_up_date: "2026-12-26", deleted_at: null, created_at: LONG_AGO },
      ],
      contacts: [
        { id: "c1", user_id: USER, name: "Sara", deleted_at: null },
        { id: "gone", user_id: USER, name: "Deleted", deleted_at: LONG_AGO },
      ],
      debts: [
        { id: "d1", user_id: USER, creditor: "Ahmed", type: "i_owe", amount: 50, due_date: "2026-12-26", paid_at: null, deleted_at: null, created_at: LONG_AGO },
        { id: "d2", user_id: USER, creditor: "Paid", type: "i_owe", amount: 50, due_date: "2026-12-26", paid_at: LONG_AGO, deleted_at: null, created_at: LONG_AGO },
      ],
    });
    await run(admin, MORNING);
    expect(titles().map((t: string) => t.replace(/\s/g, " "))).toEqual([
      "2 tasks due today",
      "Read",
      "Follow up with Sara",
      "Pay Ahmed AED 50.00",
    ]);
  });

  it("still sends tasks when another module cannot be read", async () => {
    const admin = new FakeAdmin({
      push_subscriptions: [device()],
      tasks: [task()],
    });
    admin.broken.add("habits");
    await expect(run(admin)).resolves.toMatchObject({ sent: 1, failed: 1 });
  });

  it("sends nothing it could not claim", async () => {
    const admin = new FakeAdmin({ push_subscriptions: [device()], tasks: [task()] });
    admin.broken.add("push_notification_log");
    await expect(run(admin)).resolves.toMatchObject({ sent: 0, failed: 1 });
    expect(sendPush).not.toHaveBeenCalled();
  });

  it("reads nothing else when no device is registered", async () => {
    const admin = new FakeAdmin({ tasks: [task()] });
    await expect(run(admin)).resolves.toEqual({ due: 0, sent: 0, failed: 0, removed: 0 });
    expect(admin.calls).toEqual(["push_subscriptions"]);
  });

  it("reports a failure to read the devices", async () => {
    const admin = new FakeAdmin();
    admin.broken.add("push_subscriptions");
    await expect(run(admin)).rejects.toThrow("Could not load devices");
  });

  it("rings again the next day for a daily task that was completed", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: DUE });
    const admin = new FakeAdmin({
      push_subscriptions: [device()],
      tasks: [task({ recurrence: "FREQ=DAILY" })],
    });
    await run(admin);
    await completeTasks(admin.client, [TASK], USER);
    await expect(run(admin)).resolves.toMatchObject({ sent: 0 });

    const tomorrow = dubai("2026-12-27 17:00:01");
    vi.setSystemTime(tomorrow);
    await expect(run(admin, tomorrow)).resolves.toMatchObject({ sent: 1 });
    expect(titles()).toEqual(["Call the bank", "Call the bank"]);
    vi.useRealTimers();
  });
});
