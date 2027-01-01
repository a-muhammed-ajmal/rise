import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";

const state = vi.hoisted(() => {
  const signedIn: { userId: string | null } = { userId: "user-1" };
  return { ...signedIn, client: {} };
});
vi.mock("@/lib/supabase/client", () => ({ createClient: () => state.client }));
vi.mock("@/lib/supabase/current-user", () => ({
  currentUserId: () => Promise.resolve(state.userId),
}));

import { useTasks } from "../use-tasks";

const task = (id: string, over: Row = {}): Row => ({
  id,
  user_id: "user-1",
  title: `Task ${id}`,
  status: "todo",
  is_focus: false,
  focus_date: null,
  subtasks: [],
  deleted_at: null,
  ...over,
});

async function open(...tasks: Row[]) {
  const admin = new FakeAdmin({ tasks });
  const channel = { on: () => channel, subscribe: () => channel };
  state.client = Object.assign(admin, { channel: () => channel, removeChannel: () => {} });
  const { result } = renderHook(() => useTasks("all"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  const ids = () => result.current.tasks.map(({ id }) => id).sort();
  return { admin, result, ids };
}

beforeEach(() => {
  state.userId = "user-1";
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("focus", () => {
  it("is set for today and cleared again", async () => {
    const { admin, result } = await open(task("a"));
    await act(() => result.current.toggleFocus("a"));
    expect(admin.rows("tasks")[0]).toMatchObject({ is_focus: true, focus_date: "2026-12-26" });
    expect(result.current.tasks[0].is_focus).toBe(true);
    await act(() => result.current.toggleFocus("a"));
    expect(admin.rows("tasks")[0]).toMatchObject({ is_focus: false, focus_date: null });
  });

  it("stays as it was when it is not saved", async () => {
    const { admin, result } = await open(task("a"));
    admin.failNext.push("tasks:update");
    await expect(result.current.toggleFocus("a")).rejects.toThrow("tasks is unavailable");
    expect(result.current.tasks[0].is_focus).toBe(false);
  });
});

describe("deleting", () => {
  it("moves tasks to the recycle bin instead of removing them", async () => {
    const { admin, result, ids } = await open(task("a"), task("b"), task("c"));
    await act(() => result.current.deleteTask("a"));
    await act(() => result.current.bulkDelete(["b"]));
    expect(ids()).toEqual(["c"]);
    expect(admin.rows("tasks").map(({ deleted_at }) => Boolean(deleted_at))).toEqual([true, true, false]);
  });

  it("keeps the tasks on screen when they are not deleted", async () => {
    const { admin, result, ids } = await open(task("a"), task("b"));
    admin.failNext.push("tasks:update", "tasks:update");
    await expect(result.current.deleteTask("a")).rejects.toThrow("tasks is unavailable");
    await expect(result.current.bulkDelete(["a", "b"])).rejects.toThrow("tasks is unavailable");
    expect(ids()).toEqual(["a", "b"]);
  });
});

describe("duplicating", () => {
  it("copies the task without its schedule, focus or steps", async () => {
    const original = task("a", {
      status: "blocked",
      priority: "P1",
      recurrence: "FREQ=DAILY",
      reminder: "2026-12-26T08:00:00Z",
      is_focus: true,
      subtasks: [{ id: "s", title: "Step", done: true }],
    });
    const { admin, result } = await open(original);
    await act(() => result.current.duplicateTask("a"));
    expect(admin.rows("tasks")[1]).toMatchObject({
      title: "Task a (copy)",
      user_id: "user-1",
      status: "blocked",
      priority: "P1",
      recurrence: null,
      reminder: null,
      is_focus: false,
      subtasks: [],
    });
  });

  it("says so when the copy is not saved", async () => {
    const { admin, result } = await open(task("a"));
    admin.failNext.push("tasks:insert");
    await expect(result.current.duplicateTask("a")).rejects.toThrow("tasks is unavailable");
  });
});

it("never reports success after the session has expired", async () => {
  const { admin, result } = await open(task("a"));
  state.userId = null;
  const entry = { id: "a", status: "todo" } as const;
  for (const action of [
    () => result.current.createTask({ title: "New" }),
    () => result.current.duplicateTask("a"),
    () => result.current.bulkComplete(["a"]),
    () => result.current.restoreTasks([entry]),
  ]) {
    await expect(action()).rejects.toThrow("Not signed in");
  }
  expect(admin.rows("tasks")).toHaveLength(1);
});
