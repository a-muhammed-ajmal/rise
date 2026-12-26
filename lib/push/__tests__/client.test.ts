import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  disablePush,
  enablePush,
  hideReminderPrompt,
  isAndroid,
  isInstalledApp,
  isReminderPromptHidden,
  pausePush,
  readChoice,
  saveSubscription,
  sendTestPush,
  syncPush,
} from "../client";

const KEY = "dGVzdA=="; // "test"
const KEY_BYTES = new Uint8Array([116, 101, 115, 116]);

const pushManager = { getSubscription: vi.fn(), subscribe: vi.fn() };
const getRegistration = vi.fn();
let requests: { url: string; body: unknown }[];
let responses: Record<string, { ok: boolean; body: unknown }>;
let known: boolean;

function subscription(endpoint: string, key: Uint8Array | null = KEY_BYTES) {
  return {
    endpoint,
    options: { applicationServerKey: key ? key.buffer : null },
    toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
}

function setPermission(permission: string) {
  vi.stubGlobal("Notification", { permission });
}

beforeEach(() => {
  localStorage.clear();
  requests = [];
  known = true;
  responses = {
    "/api/push/vapid-public-key": { ok: true, body: { publicKey: KEY } },
    "/api/push/subscribe": { ok: true, body: { reminderTypes: ["task_due", "debt_due"] } },
    "/api/push/unsubscribe": { ok: true, body: {} },
    "/api/push/test": { ok: true, body: {} },
  };
  pushManager.getSubscription.mockReset().mockResolvedValue(null);
  pushManager.subscribe.mockReset().mockResolvedValue(subscription("https://push/new"));
  getRegistration.mockReset().mockResolvedValue({ pushManager });
  setPermission("granted");
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", {
    value: { ready: Promise.resolve({ pushManager }), getRegistration },
    configurable: true,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      const sent = init?.body ? JSON.parse(init.body) : undefined;
      requests.push({ url, body: sent });
      if (sent?.onlyIfKnown && !known) return { ok: false, status: 404 };
      const { ok, body } = responses[url];
      return { ok, status: ok ? 200 : 500, json: async () => body };
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

const sentTo = (url: string) => requests.filter((r) => r.url === url).map((r) => r.body);

describe("enablePush", () => {
  it("subscribes with the server's key and saves the device", async () => {
    await expect(enablePush()).resolves.toEqual(["task_due", "debt_due"]);
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: KEY_BYTES,
    });
    expect(sentTo("/api/push/subscribe")).toEqual([
      { endpoint: "https://push/new", keys: { p256dh: "p", auth: "a" } },
    ]);
    expect(readChoice()).toEqual(["task_due", "debt_due"]);
  });

  it("keeps a subscription that already uses the server's key", async () => {
    pushManager.getSubscription.mockResolvedValue(subscription("https://push/old"));
    await enablePush();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(sentTo("/api/push/subscribe")).toMatchObject([{ endpoint: "https://push/old" }]);
  });

  it("keeps a subscription whose key the browser does not report", async () => {
    pushManager.getSubscription.mockResolvedValue(subscription("https://push/old", null));
    await enablePush();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("replaces a subscription made with an old key, keeping the choice", async () => {
    localStorage.setItem("rise-push-types", "habit_nudge");
    const old = subscription("https://push/old", new Uint8Array([1, 2, 3, 4]));
    pushManager.getSubscription.mockResolvedValue(old);
    await enablePush();
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(sentTo("/api/push/subscribe")).toEqual([
      {
        endpoint: "https://push/new",
        keys: { p256dh: "p", auth: "a" },
        reminderTypes: ["habit_nudge"],
      },
    ]);
  });

  it("replaces a subscription the server dropped as dead, keeping the choice", async () => {
    known = false;
    localStorage.setItem("rise-push-types", "task_due");
    const dead = subscription("https://push/dead");
    pushManager.getSubscription.mockResolvedValue(dead);
    await enablePush();
    expect(dead.unsubscribe).toHaveBeenCalled();
    expect(sentTo("/api/push/subscribe")).toEqual([
      expect.objectContaining({ endpoint: "https://push/dead", onlyIfKnown: true }),
      {
        endpoint: "https://push/new",
        keys: { p256dh: "p", auth: "a" },
        reminderTypes: ["task_due"],
      },
    ]);
  });

  it("keeps the subscription when the server merely fails", async () => {
    const existing = subscription("https://push/old");
    pushManager.getSubscription.mockResolvedValue(existing);
    responses["/api/push/subscribe"].ok = false;
    await expect(enablePush()).rejects.toThrow("Could not save");
    expect(existing.unsubscribe).not.toHaveBeenCalled();
  });

  it("registers once when Settings and the sync ask together", async () => {
    await Promise.all([enablePush(), enablePush()]);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
    await enablePush();
    expect(pushManager.subscribe).toHaveBeenCalledTimes(2);
  });

  it("fails without a key or when the server refuses", async () => {
    responses["/api/push/vapid-public-key"] = { ok: false, body: { error: "x" } };
    await expect(enablePush()).rejects.toThrow("public key");
    responses["/api/push/vapid-public-key"] = { ok: true, body: { publicKey: KEY } };
    responses["/api/push/subscribe"] = { ok: false, body: {} };
    await expect(enablePush()).rejects.toThrow("Could not save");
    expect(readChoice()).toBeNull();
  });
});

it("saveSubscription ignores reminder types it does not know", async () => {
  responses["/api/push/subscribe"].body = { reminderTypes: ["task_due", "other"] };
  const sub = subscription("https://push/x") as never;
  await expect(saveSubscription(sub, ["task_due"])).resolves.toEqual(["task_due"]);
  responses["/api/push/subscribe"].body = {};
  await expect(saveSubscription(sub)).resolves.toEqual([]);
});

describe("syncPush", () => {
  it("does nothing on a device that never turned reminders on", async () => {
    await expect(syncPush()).resolves.toBeNull();
    expect(requests).toEqual([]);
  });

  it("does nothing without permission or support", async () => {
    localStorage.setItem("rise-push-types", "task_due");
    setPermission("default");
    await expect(syncPush()).resolves.toBeNull();
    vi.stubGlobal("Notification", undefined);
    Reflect.deleteProperty(window, "Notification");
    await expect(syncPush()).resolves.toBeNull();
    expect(requests).toEqual([]);
  });

  it("registers again when the browser dropped the subscription", async () => {
    localStorage.setItem("rise-push-types", "task_due");
    await expect(syncPush()).resolves.toEqual(["task_due", "debt_due"]);
    expect(pushManager.subscribe).toHaveBeenCalled();
  });

  it("picks up a device subscribed before this version", async () => {
    pushManager.getSubscription.mockResolvedValue(subscription("https://push/old"));
    await expect(syncPush()).resolves.toEqual(["task_due", "debt_due"]);
    // The server's own choice stands; the sync must not send one.
    expect(sentTo("/api/push/subscribe")).toEqual([
      { endpoint: "https://push/old", keys: { p256dh: "p", auth: "a" }, onlyIfKnown: true },
    ]);
  });
});

describe("turning reminders off", () => {
  it("disablePush removes the device and forgets the choice", async () => {
    localStorage.setItem("rise-push-types", "task_due");
    const sub = subscription("https://push/old");
    pushManager.getSubscription.mockResolvedValue(sub);
    await disablePush();
    expect(sentTo("/api/push/unsubscribe")).toEqual([{ endpoint: "https://push/old" }]);
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(readChoice()).toBeNull();
    expect(isReminderPromptHidden()).toBe(true); // Home must not ask again
  });

  it("disablePush keeps everything when the server refuses", async () => {
    localStorage.setItem("rise-push-types", "task_due");
    const sub = subscription("https://push/old");
    pushManager.getSubscription.mockResolvedValue(sub);
    responses["/api/push/unsubscribe"].ok = false;
    await expect(disablePush()).rejects.toThrow("Could not remove");
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    expect(readChoice()).toEqual(["task_due"]);
    expect(isReminderPromptHidden()).toBe(false);
  });

  it("disablePush waits for a registration in progress, which would undo it", async () => {
    const order: string[] = [];
    const made = subscription("https://push/new");
    made.unsubscribe.mockImplementation(async () => {
      order.push("cancelled");
      return true;
    });
    pushManager.subscribe.mockImplementation(async () => {
      order.push("made");
      pushManager.getSubscription.mockResolvedValue(made);
      return made;
    });
    await Promise.all([enablePush(), disablePush()]);
    expect(order).toEqual(["made", "cancelled"]);
    expect(readChoice()).toBeNull();
  });

  it("pausePush stops every device but remembers the choice for next sign-in", async () => {
    localStorage.setItem("rise-push-types", "task_due");
    const sub = subscription("https://push/old");
    pushManager.getSubscription.mockResolvedValue(sub);
    await pausePush();
    expect(sentTo("/api/push/unsubscribe")).toEqual([{ everyDevice: true }]);
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(readChoice()).toEqual(["task_due"]);
  });

  it("pausePush stops this device even when the server cannot be reached", async () => {
    const sub = subscription("https://push/old");
    pushManager.getSubscription.mockResolvedValue(sub);
    responses["/api/push/unsubscribe"].ok = false;
    await expect(pausePush()).rejects.toThrow("Could not remove");
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it("pausePush works from a device that has no reminders itself", async () => {
    getRegistration.mockResolvedValue(undefined);
    await pausePush();
    setPermission("denied");
    await pausePush();
    expect(sentTo("/api/push/unsubscribe")).toHaveLength(2);
  });
});

describe("sendTestPush", () => {
  it("asks for a test on this device", async () => {
    pushManager.getSubscription.mockResolvedValue(subscription("https://push/old"));
    await sendTestPush();
    expect(sentTo("/api/push/test")).toEqual([{ endpoint: "https://push/old" }]);
  });

  it("says it could not be sent when there is no connection", async () => {
    pushManager.getSubscription.mockResolvedValue(subscription("https://push/old"));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(sendTestPush()).rejects.toThrow("The test could not be sent");
  });

  it("passes on the server's explanation", async () => {
    await expect(sendTestPush()).rejects.toThrow("Turn notifications on first");
    pushManager.getSubscription.mockResolvedValue(subscription("https://push/old"));
    responses["/api/push/test"] = { ok: false, body: { error: "Not registered" } };
    await expect(sendTestPush()).rejects.toThrow("Not registered");
    responses["/api/push/test"] = { ok: false, body: null };
    await expect(sendTestPush()).rejects.toThrow("Please try again");
  });
});

describe("what Home needs to know to offer reminders", () => {
  it("may offer again once reminders were turned back on", async () => {
    await disablePush();
    expect(isReminderPromptHidden()).toBe(true);
    await enablePush();
    expect(isReminderPromptHidden()).toBe(false);
  });

  it("leaves nothing behind when turning on fails, so No thanks holds", async () => {
    const made = subscription("https://push/new");
    pushManager.subscribe.mockResolvedValue(made);
    responses["/api/push/subscribe"].ok = false;
    await expect(enablePush()).rejects.toThrow("Could not save");
    expect(made.unsubscribe).toHaveBeenCalled();
    made.unsubscribe.mockRejectedValue(new Error("offline"));
    await expect(enablePush()).rejects.toThrow("Could not save");
  });

  it("remembers that the offer was refused", () => {
    expect(isReminderPromptHidden()).toBe(false);
    hideReminderPrompt();
    expect(isReminderPromptHidden()).toBe(true);
  });

  it("knows an Android phone and an installed app", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(display-mode: standalone)",
    }));
    expect(isInstalledApp()).toBe(true);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(isInstalledApp()).toBe(false);

    const agent = vi.spyOn(navigator, "userAgent", "get");
    agent.mockReturnValue("Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0.0.0 Mobile");
    expect(isAndroid()).toBe(true);
    agent.mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0");
    expect(isAndroid()).toBe(false);
    agent.mockRestore();
  });
});

it("carries on when storage is blocked", async () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
  expect(readChoice()).toBeNull();
  await expect(enablePush()).resolves.toEqual(["task_due", "debt_due"]);
  await expect(disablePush()).resolves.toBeUndefined();
  expect(() => hideReminderPrompt()).not.toThrow();
  expect(isReminderPromptHidden()).toBe(false);
});
