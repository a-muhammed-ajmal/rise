import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => ({ state: { value: {} as Record<string, unknown> } }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/hooks/use-push-subscription", () => ({
  usePushSubscription: () => push.state.value,
}));
vi.mock("sonner", () => ({ toast }));

import { NotificationSettings } from "../notification-settings";

const actions = {
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  changeReminderTypes: vi.fn(),
  sendTest: vi.fn(),
};

function show(over: Record<string, unknown> = {}, scheduler: unknown = null) {
  push.state.value = {
    permission: "granted",
    subscribed: true,
    reminderTypes: ["task_due", "habit_nudge"],
    loading: false,
    checking: false,
    ...actions,
    ...over,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: scheduler !== null, json: async () => scheduler }),
  );
  return render(<NotificationSettings />);
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("NotificationSettings", () => {
  it("offers to turn reminders on, and nothing else, while they are off", () => {
    show({ subscribed: false, permission: "default" });
    expect(screen.getByText("Off for this device")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(actions.subscribe).toHaveBeenCalled();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: "Send a test" })).toBeNull();
  });

  it("explains a block, and a browser without notifications", () => {
    const { unmount } = show({ subscribed: false, permission: "denied" });
    expect(screen.getByText(/Blocked/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on" })).toHaveProperty("disabled", true);
    unmount();
    show({ subscribed: false, permission: "unsupported" });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows and changes what this device receives", () => {
    show();
    expect(screen.getByRole("switch", { name: "Tasks" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch", { name: "Debts" }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("switch", { name: "Debts" }));
    expect(actions.changeReminderTypes).toHaveBeenLastCalledWith([
      "task_due",
      "habit_nudge",
      "debt_due",
    ]);
  });

  it("turns one kind off", () => {
    show();
    fireEvent.click(screen.getByRole("switch", { name: "Tasks" }));
    expect(actions.changeReminderTypes).toHaveBeenCalledWith(["habit_nudge"]);
  });

  it("sends a test and passes on the reason when it fails", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Send a test" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Test sent. It should pop up within a few seconds"));
    actions.sendTest.mockRejectedValue(new Error("This device is no longer registered."));
    fireEvent.click(screen.getByRole("button", { name: "Send a test" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("This device is no longer registered."),
    );
  });

  it("says when a change could not be saved", async () => {
    actions.changeReminderTypes.mockRejectedValue(new Error("offline"));
    actions.unsubscribe.mockRejectedValue(new Error("offline"));
    show();
    fireEvent.click(screen.getByRole("switch", { name: "Tasks" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
  });

  it.each([
    [{ state: "running", lastRunAt: "2026-12-26T13:00:00Z" }, /Last check 5:00 PM/],
    [{ state: "stopped", lastRunAt: "2026-12-20T13:00:00Z" }, /Reminders have stopped.*5:00 PM/],
    [{ state: "stopped", lastRunAt: null }, /has not run yet/],
    [{ state: "not_set_up", lastRunAt: null }, /not being sent yet/],
  ])("reports the scheduler: %o", async (scheduler, text) => {
    const { container } = show({}, scheduler);
    await waitFor(() => expect(container.textContent).toMatch(text));
  });

  it("says nothing about the scheduler when it cannot tell", async () => {
    const { container } = show({}, { state: "odd" });
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/push/status"));
    expect(container.textContent).not.toMatch(/Last check|have stopped|not being sent/);
  });

  it("asks for the app to be installed, on Android in a browser tab only", () => {
    const { unmount } = show();
    expect(screen.queryByText(/Install RISE first/)).toBeNull();
    unmount();
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: false }));
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 16)");
    show();
    expect(screen.getByText(/Install RISE first/)).toBeTruthy();
  });

  it("explains where the tone and pop-up are set", () => {
    show();
    expect(screen.getByText("Samsung")).toBeTruthy();
    expect(screen.getByText("Show as pop-up")).toBeTruthy();
    expect(screen.getByText("Pop on screen")).toBeTruthy();
  });
});
