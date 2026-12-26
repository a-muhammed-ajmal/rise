import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  currentSubscription: vi.fn(),
  disablePush: vi.fn(),
  enablePush: vi.fn(),
  isPushSupported: vi.fn(),
  readChoice: vi.fn(),
  saveSubscription: vi.fn(),
  sendTestPush: vi.fn(),
  syncPush: vi.fn(),
}));
vi.mock("@/lib/push/client", () => client);

import { usePushSubscription } from "../use-push-subscription";

const SUBSCRIPTION = { endpoint: "https://push/x" };

function setPermission(permission: string, answer = "granted") {
  vi.stubGlobal("Notification", {
    permission,
    requestPermission: vi.fn().mockResolvedValue(answer),
  });
}

async function mount() {
  const view = renderHook(() => usePushSubscription());
  await act(async () => {});
  return view.result;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  setPermission("default");
  client.isPushSupported.mockReturnValue(true);
  client.syncPush.mockResolvedValue(null);
  client.currentSubscription.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("usePushSubscription", () => {
  it("starts off on a device that never turned reminders on", async () => {
    const result = await mount();
    expect(result.current).toMatchObject({
      permission: "default",
      subscribed: false,
      loading: false,
      checking: false,
    });
  });

  it("shows what this device is set to receive", async () => {
    setPermission("granted");
    client.syncPush.mockResolvedValue(["task_due"]);
    const result = await mount();
    expect(result.current).toMatchObject({
      permission: "granted",
      subscribed: true,
      reminderTypes: ["task_due"],
      checking: false,
    });
  });

  it("says it is checking until the answer is in", async () => {
    setPermission("granted");
    let answer: (types: string[]) => void = () => {};
    client.syncPush.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const result = await mount();
    expect(result.current).toMatchObject({ checking: true, subscribed: false });
    await act(async () => answer(["task_due"]));
    expect(result.current).toMatchObject({ checking: false, subscribed: true });
  });

  it("falls back to the last known choice offline", async () => {
    setPermission("granted");
    client.syncPush.mockRejectedValue(new Error("offline"));
    client.currentSubscription.mockResolvedValue(SUBSCRIPTION);
    client.readChoice.mockReturnValue(["habit_nudge"]);
    const result = await mount();
    expect(result.current).toMatchObject({
      subscribed: true,
      reminderTypes: ["habit_nudge"],
      checking: false,
    });
  });

  it("is off when the sync fails and nothing is subscribed", async () => {
    client.syncPush.mockRejectedValue(new Error("offline"));
    expect((await mount()).current.subscribed).toBe(false);
  });

  it("is unsupported without the browser APIs, and subscribing does nothing", async () => {
    client.isPushSupported.mockReturnValue(false);
    const result = await mount();
    expect(result.current.permission).toBe("unsupported");
    await act(async () => {
      await expect(result.current.subscribe()).resolves.toBe(false);
    });
    expect(client.enablePush).not.toHaveBeenCalled();
    expect(client.syncPush).not.toHaveBeenCalled();
  });

  it("subscribes once permission is given", async () => {
    client.enablePush.mockResolvedValue(["task_due", "debt_due"]);
    const result = await mount();
    await act(async () => {
      await expect(result.current.subscribe()).resolves.toBe(true);
    });
    expect(result.current).toMatchObject({
      permission: "granted",
      subscribed: true,
      reminderTypes: ["task_due", "debt_due"],
      loading: false,
    });
  });

  it("stops when permission is refused", async () => {
    setPermission("default", "denied");
    const result = await mount();
    await act(async () => {
      await expect(result.current.subscribe()).resolves.toBe(false);
    });
    expect(result.current).toMatchObject({ permission: "denied", subscribed: false });
    expect(client.enablePush).not.toHaveBeenCalled();
  });

  it("stays off, and says why, when saving the device fails", async () => {
    client.enablePush.mockRejectedValue(new Error("Could not save"));
    const result = await mount();
    await act(async () => {
      await expect(result.current.subscribe()).rejects.toThrow("Could not save");
    });
    expect(result.current).toMatchObject({ subscribed: false, loading: false });
  });

  it("notices notifications allowed or blocked in the phone's settings meanwhile", async () => {
    setPermission("denied");
    const result = await mount();
    const comeBack = () =>
      act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });

    client.syncPush.mockResolvedValue(["task_due"]);
    await comeBack();
    expect(client.syncPush).toHaveBeenCalledTimes(1); // nothing changed

    setPermission("granted");
    await comeBack();
    expect(result.current).toMatchObject({ permission: "granted", subscribed: true });

    setPermission("denied");
    client.syncPush.mockResolvedValue(null);
    await comeBack();
    expect(result.current).toMatchObject({ permission: "denied", subscribed: false });
  });

  it("does not start over because of a permission change it asked for", async () => {
    const result = await mount();
    client.enablePush.mockImplementation(async () => {
      setPermission("granted"); // what the browser reports once it is allowed
      document.dispatchEvent(new Event("visibilitychange"));
      return ["task_due"];
    });
    await act(async () => {
      await result.current.subscribe();
    });
    expect(client.syncPush).toHaveBeenCalledTimes(1); // only when it mounted
    expect(result.current).toMatchObject({ permission: "granted", subscribed: true });
  });

  it("unsubscribes", async () => {
    client.syncPush.mockResolvedValue(["task_due"]);
    const result = await mount();
    await act(async () => result.current.unsubscribe());
    expect(client.disablePush).toHaveBeenCalled();
    expect(result.current).toMatchObject({ subscribed: false, loading: false });
  });

  it("saves a new choice, and puts the old one back when that fails", async () => {
    client.syncPush.mockResolvedValue(["task_due", "habit_nudge"]);
    client.currentSubscription.mockResolvedValue(SUBSCRIPTION);
    client.saveSubscription.mockResolvedValueOnce(["task_due"]);
    const result = await mount();
    await act(async () => result.current.changeReminderTypes(["task_due"]));
    expect(client.saveSubscription).toHaveBeenCalledWith(SUBSCRIPTION, ["task_due"]);
    expect(result.current.reminderTypes).toEqual(["task_due"]);

    client.saveSubscription.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await expect(result.current.changeReminderTypes([])).rejects.toThrow("offline");
    });
    await waitFor(() => expect(result.current.reminderTypes).toEqual(["task_due"]));

    client.currentSubscription.mockResolvedValue(null);
    await act(async () => {
      await expect(result.current.changeReminderTypes([])).rejects.toThrow("not subscribed");
    });
  });
});
