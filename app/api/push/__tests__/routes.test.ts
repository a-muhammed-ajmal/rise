// @vitest-environment node
import { createHash } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  userClient: { value: null as unknown },
  serviceClient: { value: null as unknown },
  sendPush: vi.fn(),
  vapid: { value: null as unknown },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mocks.userClient.value,
}));
vi.mock("@/lib/supabase/admin", () => ({
  getServiceRoleClient: () => mocks.serviceClient.value,
}));
vi.mock("@/lib/push/send", () => ({
  sendPush: mocks.sendPush,
  getVapidDetails: () => mocks.vapid.value,
}));

import { __resetRateLimits } from "@/lib/rate-limit";
import { POST as dispatch } from "../dispatch/route";
import { GET as status } from "../status/route";
import { POST as subscribe } from "../subscribe/route";
import { POST as test } from "../test/route";
import { POST as unsubscribe } from "../unsubscribe/route";

const USER = "user-1";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";
const TOKEN = "a".repeat(64);
const KEYS = { p256dh: "new-p", auth: "new-a" };
const ALL = ["task_due", "habit_nudge", "crm_followup", "debt_due"];

let db: FakeAdmin;

const device = (over: Row = {}): Row => ({
  id: "phone",
  user_id: USER,
  endpoint: ENDPOINT,
  p256dh: "p",
  auth: "a",
  reminder_types: ["habit_nudge"],
  created_at: "2026-01-01T00:00:00Z",
  ...over,
});
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://rise.test/api/push", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  __resetRateLimits();
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = new FakeAdmin({
    push_dispatch_state: [
      { id: true, token_hash: createHash("sha256").update(TOKEN).digest("hex"), last_run_at: null },
    ],
  });
  mocks.getUser.mockResolvedValue({ data: { user: { id: USER } } });
  mocks.userClient.value = {
    auth: { getUser: mocks.getUser },
    from: (table: string) => db.from(table),
  };
  mocks.serviceClient.value = db;
  mocks.vapid.value = { subject: "s", publicKey: "p", privateKey: "k" };
  mocks.sendPush.mockResolvedValue({ status: "sent", httpStatus: 201 });
});
afterEach(() => vi.useRealTimers());

describe("every device route", () => {
  it.each([
    ["subscribe", () => subscribe(post({}))],
    ["unsubscribe", () => unsubscribe(post({}))],
    ["test", () => test(post({}))],
    ["status", () => status()],
  ])("%s needs a signed-in user", async (_name, call) => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect((await call()).status).toBe(401);
    expect(db.calls).toEqual([]);
  });
});

describe("POST /api/push/subscribe", () => {
  const save = (over = {}) => subscribe(post({ endpoint: ENDPOINT, keys: KEYS, ...over }));

  it("registers a new device for everything", async () => {
    const response = await save();
    await expect(response.json()).resolves.toEqual({ success: true, reminderTypes: ALL });
    expect(db.rows("push_subscriptions")).toEqual([
      expect.objectContaining({ user_id: USER, endpoint: ENDPOINT, ...KEYS, reminder_types: ALL }),
    ]);
  });

  it("refreshes a known device without touching its choices", async () => {
    db.rows("push_subscriptions").push(device());
    const response = await save();
    await expect(response.json()).resolves.toMatchObject({ reminderTypes: ["habit_nudge"] });
    expect(db.rows("push_subscriptions")).toEqual([
      expect.objectContaining({ id: "phone", ...KEYS, reminder_types: ["habit_nudge"] }),
    ]);
  });

  it("saves a new choice, including none", async () => {
    db.rows("push_subscriptions").push(device());
    await save({ reminderTypes: ["task_due"] });
    expect(db.rows("push_subscriptions")[0].reminder_types).toEqual(["task_due"]);
    await save({ reminderTypes: [] });
    expect(db.rows("push_subscriptions")[0].reminder_types).toEqual([]);
  });

  it("tells a device it no longer knows, instead of adding a dead address again", async () => {
    expect((await save({ onlyIfKnown: true })).status).toBe(404);
    expect(db.rows("push_subscriptions")).toEqual([]);
    db.rows("push_subscriptions").push(device());
    expect((await save({ onlyIfKnown: true })).status).toBe(200);
  });

  it("never changes another account's device", async () => {
    db.rows("push_subscriptions").push(device({ user_id: "user-2" }));
    await save();
    expect(db.rows("push_subscriptions")[0]).toEqual(device({ user_id: "user-2" }));
  });

  it.each([
    ["an address that is not a push service", { endpoint: "https://intranet.test/x" }],
    ["missing keys", { keys: undefined }],
    ["an unknown reminder type", { reminderTypes: ["daily_digest"] }],
  ])("refuses %s", async (_label, over) => {
    expect((await save(over)).status).toBe(400);
    expect(db.calls).toEqual([]);
  });

  it("refuses a body that is not JSON", async () => {
    expect((await subscribe(post("nope"))).status).toBe(400);
  });

  it("reports a failed save, and a server without its key", async () => {
    db.broken.add("push_subscriptions");
    expect((await save()).status).toBe(500);
    mocks.serviceClient.value = null;
    expect((await save()).status).toBe(503);
  });
});

describe("POST /api/push/unsubscribe", () => {
  const devices = () => db.rows("push_subscriptions").map((row) => row.id);
  beforeEach(() => {
    db.rows("push_subscriptions").push(
      device(),
      device({ id: "laptop", endpoint: `${ENDPOINT}2` }),
      device({ id: "other", user_id: "user-2" }),
    );
  });

  it("removes one device", async () => {
    expect((await unsubscribe(post({ endpoint: ENDPOINT }))).status).toBe(200);
    expect(devices()).toEqual(["laptop", "other"]);
  });

  it("removes all of this user's devices, and nobody else's", async () => {
    expect((await unsubscribe(post({ everyDevice: true }))).status).toBe(200);
    expect(devices()).toEqual(["other"]);
  });

  it("removes nothing without saying which", async () => {
    for (const body of [{}, { everyDevice: false }, "nope"]) {
      expect((await unsubscribe(post(body))).status).toBe(400);
    }
    expect(devices()).toHaveLength(3);
  });

  it("reports a failure", async () => {
    db.broken.add("push_subscriptions");
    expect((await unsubscribe(post({ endpoint: ENDPOINT }))).status).toBe(500);
  });
});

describe("POST /api/push/test", () => {
  const send = () => test(post({ endpoint: ENDPOINT }));

  it("sends a sample to this device", async () => {
    db.rows("push_subscriptions").push(device());
    expect((await send()).status).toBe(200);
    expect(mocks.sendPush).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: ENDPOINT }),
      expect.objectContaining({ title: "Test reminder", url: "/settings" }),
      { vapid: mocks.vapid.value },
    );
  });

  it("does not send to another account's device", async () => {
    db.rows("push_subscriptions").push(device({ user_id: "user-2" }));
    expect((await send()).status).toBe(410);
    expect(mocks.sendPush).not.toHaveBeenCalled();
  });

  it("keeps a device that is called gone only once, just after it registered", async () => {
    vi.useFakeTimers();
    try {
      db.rows("push_subscriptions").push(device());
      mocks.sendPush.mockResolvedValueOnce({ status: "gone", httpStatus: 410 });
      const response = send();
      await vi.advanceTimersByTimeAsync(1500);
      expect((await response).status).toBe(200);
      expect(mocks.sendPush).toHaveBeenCalledTimes(2);
      expect(db.rows("push_subscriptions")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("forgets a device that is gone and says what to do", async () => {
    db.rows("push_subscriptions").push(device());
    mocks.sendPush.mockResolvedValue({ status: "gone", httpStatus: 410 });
    const response = await send();
    expect(response.status).toBe(410);
    await expect(response.json()).resolves.toEqual({
      error: expect.stringContaining("Turn notifications off and on"),
    });
    expect(db.rows("push_subscriptions")).toEqual([]);
  });

  it("reports a refusal, bad input, a failed read and missing keys", async () => {
    db.rows("push_subscriptions").push(device());
    mocks.sendPush.mockResolvedValue({ status: "failed", httpStatus: 403, reason: "HTTP 403" });
    expect((await send()).status).toBe(502);
    expect((await test(post("nope"))).status).toBe(400);
    db.broken.add("push_subscriptions");
    expect((await send()).status).toBe(500);
    mocks.vapid.value = null;
    expect((await send()).status).toBe(503);
  });

  it("limits repeated tests", async () => {
    db.rows("push_subscriptions").push(device());
    for (let i = 0; i < 10; i += 1) await send();
    expect((await send()).status).toBe(429);
  });
});

describe("GET /api/push/status", () => {
  it("reports the scheduler", async () => {
    await expect((await status()).json()).resolves.toEqual({ state: "stopped", lastRunAt: null });
  });

  it("is unavailable without the service key", async () => {
    mocks.serviceClient.value = null;
    expect((await status()).status).toBe(503);
  });
});

describe("POST /api/push/dispatch", () => {
  const run = (authorization = `Bearer ${TOKEN}`) =>
    dispatch(post({}, { authorization, "x-forwarded-for": crypto.randomUUID() }));

  it("sends what is due and answers with counts only", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-26T17:00:05+04:00") });
    db.rows("push_subscriptions").push(device({ reminder_types: ALL }));
    db.rows("tasks").push({
      id: "t1", user_id: USER, title: "Private title", status: "todo", due_date: "2026-12-26",
      due_time: "17:00:00", reminder: null, created_at: "2026-01-01T00:00:00Z",
    });
    const response = await run();
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ due: 1, sent: 1, failed: 0, removed: 0 });
    expect(text).not.toContain("Private title");
    expect(db.rows("push_dispatch_state")[0].last_run_at).toBe("2026-12-26T13:00:05.000Z");
  });

  it.each(["", "Bearer short", `Bearer ${"b".repeat(64)}`])(
    "refuses %o without reading any data",
    async (authorization) => {
      const response = await run(authorization);
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
      expect(db.calls).not.toContain("push_subscriptions");
      expect(db.rows("push_dispatch_state")[0].last_run_at).toBeNull();
    },
  );

  it("fails closed before the migration is applied or the server configured", async () => {
    db.broken.add("push_dispatch_state");
    const response = await run();
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Dispatch failed" });
    mocks.vapid.value = null;
    expect((await run()).status).toBe(503);
  });

  it("limits one caller", async () => {
    const call = () =>
      dispatch(post({}, { authorization: "Bearer x", "x-forwarded-for": "203.0.113.9" }));
    for (let i = 0; i < 20; i += 1) expect((await call()).status).toBe(401);
    expect((await call()).status).toBe(429);
  });
});
