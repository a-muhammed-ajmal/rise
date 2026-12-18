import { describe, it, expect, vi, beforeEach } from "vitest";

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

import {
  UNDO_TOAST_MS,
  completeWithUndo,
  statusBeforeComplete,
} from "../complete-with-undo";
import type { TaskStatus } from "@/lib/types/database";

type Row = { id: string; title: string; status: TaskStatus };

const rows: Row[] = [
  { id: "a", title: "Call the bank", status: "in_progress" },
  { id: "b", title: "Buy groceries", status: "todo" },
  { id: "c", title: "Blocked thing", status: "blocked" },
];

/** The Undo button of the last success toast. */
function pressUndo() {
  const options: unknown = toastSuccess.mock.lastCall?.[1];
  const action: unknown =
    typeof options === "object" && options !== null
      ? Reflect.get(options, "action")
      : undefined;
  const onClick: unknown =
    typeof action === "object" && action !== null
      ? Reflect.get(action, "onClick")
      : undefined;
  if (typeof onClick !== "function") throw new Error("no Undo action");
  onClick();
}

/** Lets the undo's awaited restore settle. */
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("statusBeforeComplete", () => {
  it("keeps an open status and turns anything else into To Do", () => {
    expect(statusBeforeComplete("in_progress")).toBe("in_progress");
    expect(statusBeforeComplete("on_hold")).toBe("on_hold");
    expect(statusBeforeComplete("done")).toBe("todo");
    expect(statusBeforeComplete(undefined)).toBe("todo");
  });
});

describe("completeWithUndo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("completes one task and offers Undo with its title", async () => {
    const complete = vi.fn().mockResolvedValue(undefined);
    const restore = vi.fn().mockResolvedValue(undefined);
    const onChange = vi.fn();

    const ok = await completeWithUndo({
      ids: ["a"],
      tasks: rows,
      complete,
      restore,
      onChange,
    });

    expect(ok).toBe(true);
    expect(complete).toHaveBeenCalledWith(["a"]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith(
      "Completed: Call the bank",
      expect.objectContaining({
        duration: UNDO_TOAST_MS,
        action: expect.objectContaining({ label: "Undo" }),
        classNames: { actionButton: "min-h-11 px-3" },
      }),
    );
    expect(restore).not.toHaveBeenCalled();
  });

  it("Undo restores the status the task had and confirms", async () => {
    const restore = vi.fn().mockResolvedValue(undefined);
    const onChange = vi.fn();
    await completeWithUndo({
      ids: ["a"],
      tasks: rows,
      complete: vi.fn().mockResolvedValue(undefined),
      restore,
      onChange,
    });

    pressUndo();
    await flush();

    expect(restore).toHaveBeenCalledWith([{ id: "a", status: "in_progress" }]);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(toastSuccess).toHaveBeenLastCalledWith("Task restored");
  });

  it("bulk: counts the tasks and restores each to its own status", async () => {
    const restore = vi.fn().mockResolvedValue(undefined);
    await completeWithUndo({
      ids: ["a", "b", "c"],
      tasks: rows,
      complete: vi.fn().mockResolvedValue(undefined),
      restore,
    });
    expect(toastSuccess).toHaveBeenCalledWith(
      "3 tasks completed",
      expect.objectContaining({ duration: UNDO_TOAST_MS }),
    );

    pressUndo();
    await flush();
    expect(restore).toHaveBeenCalledWith([
      { id: "a", status: "in_progress" },
      { id: "b", status: "todo" },
      { id: "c", status: "blocked" },
    ]);
    expect(toastSuccess).toHaveBeenLastCalledWith("3 tasks restored");
  });

  it("shortens a long title and falls back when the row is unknown", async () => {
    const long = "x".repeat(60);
    await completeWithUndo({
      ids: ["z"],
      tasks: [{ id: "z", title: long, status: "todo" }],
      complete: vi.fn().mockResolvedValue(undefined),
      restore: vi.fn(),
    });
    expect(toastSuccess.mock.lastCall?.[0]).toBe(
      `Completed: ${"x".repeat(40)}...`,
    );

    const restore = vi.fn().mockResolvedValue(undefined);
    await completeWithUndo({
      ids: ["missing"],
      tasks: rows,
      complete: vi.fn().mockResolvedValue(undefined),
      restore,
    });
    expect(toastSuccess.mock.lastCall?.[0]).toBe("Task completed");
    pressUndo();
    await flush();
    expect(restore).toHaveBeenCalledWith([{ id: "missing", status: "todo" }]);
  });

  it("reports a failed completion and offers no Undo", async () => {
    const onChange = vi.fn();
    const ok = await completeWithUndo({
      ids: ["a"],
      tasks: rows,
      complete: vi.fn().mockRejectedValue(new Error("db down")),
      restore: vi.fn(),
      onChange,
    });
    expect(ok).toBe(false);
    expect(toastError).toHaveBeenCalledWith(
      "Couldn't complete the task. Please try again.",
    );
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();

    await completeWithUndo({
      ids: ["a", "b"],
      tasks: rows,
      complete: vi.fn().mockRejectedValue(new Error("db down")),
      restore: vi.fn(),
    });
    expect(toastError).toHaveBeenLastCalledWith(
      "Couldn't complete the selected tasks. Please try again.",
    );
  });

  it("reports a failed undo", async () => {
    await completeWithUndo({
      ids: ["b"],
      tasks: rows,
      complete: vi.fn().mockResolvedValue(undefined),
      restore: vi.fn().mockRejectedValue(new Error("db down")),
    });
    pressUndo();
    await flush();
    expect(toastError).toHaveBeenCalledWith(
      "Couldn't undo. You can reopen it from the Done tab.",
    );
  });

  it("does nothing for no ids", async () => {
    const complete = vi.fn();
    expect(
      await completeWithUndo({
        ids: [],
        tasks: rows,
        complete,
        restore: vi.fn(),
      }),
    ).toBe(false);
    expect(complete).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});
