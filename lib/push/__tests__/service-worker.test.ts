// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (event: Record<string, unknown>) => void;

const SOURCE = readFileSync(path.resolve("public/sw.js"), "utf8");
const ORIGIN = "https://rise.test";

let handlers: Record<string, Handler>;
const showNotification = vi.fn();
const matchAll = vi.fn();
const openWindow = vi.fn();

beforeEach(() => {
  handlers = {};
  showNotification.mockReset().mockResolvedValue(undefined);
  matchAll.mockReset().mockResolvedValue([]);
  openWindow.mockReset().mockResolvedValue(null);
  const self = {
    addEventListener: (name: string, handler: Handler) => {
      handlers[name] = handler;
    },
    registration: { showNotification },
    clients: { matchAll, openWindow, claim: vi.fn() },
    location: { origin: ORIGIN },
    skipWaiting: vi.fn(),
  };
  new Function("self", "caches", SOURCE)(self, {});
});

async function fire(name: string, event: Record<string, unknown>) {
  const pending: Promise<unknown>[] = [];
  handlers[name]({ ...event, waitUntil: (p: Promise<unknown>) => pending.push(p) });
  await Promise.all(pending);
}
const push = (json: () => unknown) => fire("push", { data: { json } });
const tap = async (url?: string) => {
  const close = vi.fn();
  await fire("notificationclick", { notification: { close, data: { url } } });
  expect(close).toHaveBeenCalled();
};

describe("push", () => {
  it("shows the reminder so that it sounds every time", async () => {
    await push(() => ({
      title: "Call the bank",
      body: "Due today at 5:00 PM",
      url: "/productivity?task=1",
      tag: "task-1",
      timestamp: 123,
    }));
    expect(showNotification).toHaveBeenCalledWith("Call the bank", {
      body: "Due today at 5:00 PM",
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      silent: false,
      data: { url: "/productivity?task=1" },
      tag: "task-1",
      renotify: true,
      timestamp: 123,
    });
  });

  it("still shows something when the message cannot be read", async () => {
    await push(() => {
      throw new Error("not JSON");
    });
    await fire("push", { data: null });
    await push(() => ({ title: "" }));
    expect(showNotification).toHaveBeenCalledTimes(3);
    for (const [title, options] of showNotification.mock.calls) {
      expect(title).toBe("RISE reminder");
      // renotify without a tag makes showNotification throw.
      expect(options).not.toHaveProperty("renotify");
      expect(options.data.url).toBe("/");
    }
  });
});

describe("tapping a notification", () => {
  const client = (over = {}) => ({
    focused: false,
    focus: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn().mockResolvedValue({}),
    ...over,
  });

  it("opens RISE when it is closed", async () => {
    await tap("/crm");
    expect(openWindow).toHaveBeenCalledWith(`${ORIGIN}/crm`);
  });

  it("uses the window that is already open", async () => {
    const other = client();
    const active = client({ focused: true });
    matchAll.mockResolvedValue([other, active]);
    await tap("/productivity?task=1");
    expect(active.focus).toHaveBeenCalled();
    expect(active.navigate).toHaveBeenCalledWith(`${ORIGIN}/productivity?task=1`);
    expect(other.navigate).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("looks only at windows it controls, the only ones it can send to a page", async () => {
    await tap("/crm");
    expect(matchAll).toHaveBeenCalledWith({ type: "window" });
  });

  it("never leaves RISE", async () => {
    await tap("https://evil.test/x");
    await tap(undefined);
    expect(openWindow.mock.calls).toEqual([[ORIGIN], [`${ORIGIN}/`]]);
  });
});
