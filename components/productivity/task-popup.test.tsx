import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { hydrateTask } from "@/lib/data/tasks";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";
import type { Database } from "@/lib/types/database";

const state = vi.hoisted(() => ({ client: {} }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/hooks/use-is-desktop", () => ({ useIsDesktop: () => true }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => state.client }));
vi.mock("@/lib/supabase/current-user", () => ({
  currentUserId: () => Promise.resolve("user-1"),
}));

import { TaskPopup } from "./task-popup";

const TASK = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const NEXT = "6491c57e-494d-56d7-a64f-8e8feb54cf3f";

const stored: Database["public"]["Tables"]["tasks"]["Row"] = {
  id: TASK,
  user_id: "user-1",
  title: "Take medicine",
  description: null,
  status: "todo",
  priority: "P1",
  due_date: "2026-12-26",
  due_time: "21:00:00",
  completed_at: null,
  is_focus: false,
  focus_date: null,
  is_starred: false,
  labels: [],
  subtasks: [],
  attachments: [],
  recurrence: "FREQ=DAILY",
  reminder: null,
  estimated_time: null,
  project_id: null,
  area: "default",
  deleted_at: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

/** The popup on an in-memory table that holds one task. */
function open(over: Partial<typeof stored> = {}) {
  const row = { ...stored, ...over };
  const admin = new FakeAdmin({ tasks: [{ ...row }] });
  const channel = { on: () => channel, subscribe: () => channel };
  state.client = Object.assign(admin, {
    channel: () => channel,
    removeChannel: () => {},
  });
  const onClose = vi.fn();
  render(
    <TaskPopup task={hydrateTask(row)} projects={[]} onClose={onClose} onCreate={vi.fn()} />,
  );
  const find = (id: string): Row | undefined =>
    admin.rows("tasks").find((task) => task.id === id);
  return { admin, onClose, find };
}
const tapCheck = () =>
  fireEvent.click(screen.getByRole("button", { name: /mark complete|reopen task/i }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("completing a task in the popup", () => {
  it("ignores a second tap, so the next occurrence stays", async () => {
    const { onClose, find } = open();
    tapCheck();
    tapCheck();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(find(TASK)?.status).toBe("done");
    expect(find(NEXT)).toMatchObject({ status: "todo", deleted_at: null });
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(
      "Completed: Take medicine",
      expect.objectContaining({ description: "Next: Tomorrow at 9:00 PM" }),
    );
  });

  it("saves a repeat that was just set, and uses it", async () => {
    const { onClose, find } = open({ recurrence: null });
    fireEvent.click(screen.getByRole("button", { name: "Set repeat" }));
    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    expect(screen.getByText(/the next one is added for you/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    tapCheck();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(find(TASK)).toMatchObject({ status: "done", recurrence: "FREQ=DAILY" });
    expect(find(NEXT)).toMatchObject({ status: "todo", due_date: "2026-12-27" });
  });

  it("writes nothing but the completion when nothing was changed", async () => {
    const { admin, onClose, find } = open({ recurrence: null, title: "Old name " });
    const before = admin.calls.length;
    tapCheck();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(find(TASK)).toMatchObject({ status: "done", title: "Old name " });
    // Read the open task, then complete it (and the popup's own first load).
    expect(admin.calls.length - before).toBeLessThanOrEqual(3);
  });

  it("keeps the task open when the changes cannot be saved", async () => {
    const { admin, onClose, find } = open();
    fireEvent.change(screen.getByPlaceholderText("What needs to be done?"), {
      target: { value: "Take vitamins" },
    });
    admin.failNext.push("tasks:update");
    tapCheck();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(find(TASK)?.status).toBe("todo");
    expect(onClose).not.toHaveBeenCalled();

    // Nothing is lost: the next tap saves them and completes the task.
    await waitFor(() => screen.getByRole("button", { name: "Mark complete" }));
    tapCheck();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(find(NEXT)?.title).toBe("Take vitamins");
  });
});

describe("completing after the popup itself has saved something", () => {
  it("also saves a change back to how the task was when it was opened", async () => {
    const { admin, onClose, find } = open({ recurrence: null });
    fireEvent.click(screen.getByRole("button", { name: "Set repeat" }));
    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    // The repeat is saved, but the task is not completed.
    admin.failNext.push("tasks:upsert");
    tapCheck();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(find(TASK)).toMatchObject({ status: "todo", recurrence: "FREQ=DAILY" });

    fireEvent.click(screen.getByRole("button", { name: "Clear repeat" }));
    await waitFor(() => screen.getByRole("button", { name: "Mark complete" }));
    tapCheck();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(find(TASK)).toMatchObject({ status: "done", recurrence: null });
    expect(find(NEXT)).toBeUndefined();
  });
});

describe("reopening a task in the popup", () => {
  it("offers it for a finished task without a completion time", async () => {
    // The assistant used to leave completed_at out.
    const { find } = open({ status: "done", completed_at: null });
    fireEvent.click(screen.getByRole("button", { name: "Reopen task" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(find(TASK)?.status).toBe("todo");
  });


  it("says when the next occurrence was removed, or that it failed", async () => {
    const done = { status: "done", completed_at: "2026-12-26T11:00:00.000Z" } as const;
    const { admin, find } = open(done);
    admin.rows("tasks").push({ ...stored, id: NEXT, due_date: "2026-12-27" });
    admin.failNext.push("tasks:update");
    tapCheck();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    tapCheck();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Task reopened", {
        description: "Its next occurrence was removed.",
      }),
    );
    expect(find(TASK)).toMatchObject({ status: "todo", completed_at: null });
    expect(find(NEXT)?.deleted_at).not.toBeNull();
  });
});
