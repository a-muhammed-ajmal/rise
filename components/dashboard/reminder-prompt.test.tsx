import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => ({
  hidden: false,
  android: true,
  installed: true,
  supported: true,
  choice: null as string[] | null,
  hide: vi.fn(),
}));
vi.mock("@/lib/push/client", () => ({
  hideReminderPrompt: push.hide,
  isAndroid: () => push.android,
  isInstalledApp: () => push.installed,
  isPushSupported: () => push.supported,
  isReminderPromptHidden: () => push.hidden,
  readChoice: () => push.choice,
}));

const hook = vi.hoisted(() => ({
  state: { permission: "default", subscribed: false, checking: false },
  subscribe: vi.fn(),
  sendTest: vi.fn(),
}));
vi.mock("@/lib/hooks/use-push-subscription", () => ({
  usePushSubscription: () => ({
    ...hook.state,
    subscribe: hook.subscribe,
    sendTest: hook.sendTest,
  }),
}));

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { ReminderPrompt } from "./reminder-prompt";

const card = () => screen.queryByLabelText("Reminders on this phone");
const turnOn = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Turn on reminders" }));
  });

beforeEach(() => {
  Object.assign(push, {
    hidden: false,
    android: true,
    installed: true,
    supported: true,
    choice: null,
  });
  push.hide.mockReset();
  hook.state = { permission: "default", subscribed: false, checking: false };
  // As the real hook: the device is on before the test goes out.
  hook.subscribe.mockReset().mockImplementation(async () => {
    hook.state = { permission: "granted", subscribed: true, checking: false };
    return true;
  });
  hook.sendTest.mockReset().mockResolvedValue(undefined);
  toastError.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("Notification", { permission: "default" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ReminderPrompt", () => {
  it("offers to turn reminders on, then sends a test at once", async () => {
    render(<ReminderPrompt />);
    expect(screen.getByText("Reminders are off on this phone")).toBeTruthy();
    await turnOn();
    expect(hook.subscribe).toHaveBeenCalledTimes(1);
    expect(hook.sendTest).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Reminders are on for this phone")).toBeTruthy();
    expect(screen.getByText(/A test is on its way/)).toBeTruthy();
    expect(screen.getByText("If nothing appears")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(card()).toBeNull();
    expect(push.hide).not.toHaveBeenCalled();
  });

  it.each([
    ["on a computer", () => (push.android = false)],
    ["where notifications cannot work", () => (push.supported = false)],
    ["after No thanks", () => (push.hidden = true)],
    [
      "where reminders are already on",
      () => {
        push.choice = ["task_due"];
        vi.stubGlobal("Notification", { permission: "granted" });
      },
    ],
  ])("shows nothing %s", (_, arrange) => {
    arrange();
    render(<ReminderPrompt />);
    expect(card()).toBeNull();
  });

  it("waits until this phone's state is known, and leaves when it is on", () => {
    vi.stubGlobal("Notification", { permission: "granted" });
    hook.state = { permission: "granted", subscribed: false, checking: true };
    const { rerender } = render(<ReminderPrompt />);
    expect(card()).toBeNull();
    hook.state = { permission: "granted", subscribed: true, checking: false };
    rerender(<ReminderPrompt />);
    expect(card()).toBeNull();
  });

  it("appears when the phone withdraws permission after Home has loaded", async () => {
    push.choice = ["task_due"];
    vi.stubGlobal("Notification", { permission: "granted" });
    render(<ReminderPrompt />);
    expect(card()).toBeNull();
    vi.stubGlobal("Notification", { permission: "default" });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByText("Reminders are off on this phone")).toBeTruthy();
  });

  it("says how to unblock a phone that had reminders on before", () => {
    push.choice = ["task_due"];
    vi.stubGlobal("Notification", { permission: "denied" });
    hook.state = { permission: "denied", subscribed: false, checking: false };
    const { unmount } = render(<ReminderPrompt />);
    expect(screen.getByText("This phone is blocking reminders")).toBeTruthy();
    expect(screen.getByText(/Apps → RISE → Notifications/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Turn on reminders" })).toBeNull();
    unmount();

    push.installed = false;
    render(<ReminderPrompt />);
    expect(screen.getByText(/icon beside the web address/)).toBeTruthy();
  });

  it("stays, and sends no test, when permission is not given", async () => {
    hook.subscribe.mockResolvedValue(false);
    render(<ReminderPrompt />);
    await turnOn();
    expect(hook.sendTest).not.toHaveBeenCalled();
    expect(screen.getByText("Reminders are off on this phone")).toBeTruthy();
  });

  it("lets the user try again when saving the phone fails", async () => {
    hook.subscribe.mockRejectedValue(new Error("Could not save"));
    render(<ReminderPrompt />);
    await turnOn();
    expect(toastError).toHaveBeenCalledWith(
      "Could not turn reminders on. Please try again",
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Turn on reminders" }),
      ).toHaveProperty("disabled", false),
    );
  });

  it("does not claim reminders work when the test could not be sent", async () => {
    hook.sendTest.mockRejectedValue(
      new Error("This device is not registered. Turn notifications off and on again"),
    );
    render(<ReminderPrompt />);
    await turnOn();
    expect(screen.getByText("The test did not go through")).toBeTruthy();
    expect(
      screen.getByText(/Turn notifications off and on again\. You can send another/),
    ).toBeTruthy();
    expect(screen.queryByText(/Reminders are on/)).toBeNull();
    expect(screen.queryByText("If nothing appears")).toBeNull();
    cleanup();

    hook.state = { permission: "default", subscribed: false, checking: false };
    hook.sendTest.mockRejectedValue(new Error("Too many requests."));
    render(<ReminderPrompt />);
    await turnOn();
    expect(screen.getByText(/^Too many requests\. You can/)).toBeTruthy();
    cleanup();

    hook.state = { permission: "default", subscribed: false, checking: false };
    hook.sendTest.mockRejectedValue("odd");
    render(<ReminderPrompt />);
    await turnOn();
    expect(screen.getByText(/^The test could not be sent\./)).toBeTruthy();
  });

  it("remembers No thanks", () => {
    render(<ReminderPrompt />);
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    expect(push.hide).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
  });
});
