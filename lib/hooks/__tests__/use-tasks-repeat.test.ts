import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";

const TASK = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const OTHER = "123e4567-e89b-12d3-a456-426614174000";

const state = vi.hoisted(() => {
  const signedIn: { userId: string | null } = { userId: "user-1" };
  return { ...signedIn, client: {} };
});
vi.mock("@/lib/supabase/client", () => ({ createClient: () => state.client }));
vi.mock("@/lib/supabase/current-user", () => ({
  currentUserId: () => Promise.resolve(state.userId),
}));

import { useTasks } from "../use-tasks";

const task = (over: Row = {}): Row => ({
  id: TASK,
  user_id: "user-1",
  title: "Take medicine",
  status: "in_progress",
  due_date: "2026-12-26",
  due_time: "21:00:00",
  completed_at: null,
  recurrence: "FREQ=DAILY",
  reminder: null,
  deleted_at: null,
  ...over,
});

/** The hook on an in-memory table holding `tasks`, once it has loaded. */
async function open(...tasks: Row[]) {
  const admin = new FakeAdmin({ tasks });
  const channel = { on: () => channel, subscribe: () => channel };
  state.client = Object.assign(admin, {
    channel: () => channel,
    removeChannel: () => {},
  });
  const { result } = renderHook(() => useTasks("all"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  const dates = () => result.current.tasks.map((t) => t.due_date);
  return { admin, result, dates };
}

beforeEach(() => {
  state.userId = "user-1";
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useTasks with repeating tasks", () => {
  it("replaces a completed task with its next occurrence, and Undo reverses it", async () => {
    const { result, dates } = await open(task());
    await act(async () => {
      await expect(result.current.completeTask(TASK)).resolves.toEqual([
        expect.objectContaining({ date: "2026-12-27", time: "21:00:00" }),
      ]);
    });
    await waitFor(() => expect(dates()).toEqual(["2026-12-27"]));

    await act(async () => {
      await expect(
        result.current.restoreTasks([{ id: TASK, status: "in_progress" }]),
      ).resolves.toBe(1);
    });
    expect(dates()).toEqual(["2026-12-26"]);
    expect(result.current.tasks[0].status).toBe("in_progress");
  });

  it("bulk completes, adding a next one only for those that repeat", async () => {
    const { result, dates } = await open(task(), task({ id: OTHER, recurrence: null }));
    await act(async () => {
      await expect(result.current.bulkComplete([TASK, OTHER])).resolves.toHaveLength(1);
    });
    await waitFor(() => expect(dates()).toEqual(["2026-12-27"]));
  });

  it("reopening from the Done tab takes the next occurrence back", async () => {
    const { result, dates } = await open(task());
    await act(async () => {
      await result.current.completeTask(TASK);
    });
    await act(async () => {
      await expect(result.current.reopenTask(TASK)).resolves.toBe(1);
    });
    expect(dates()).toEqual(["2026-12-26"]);
    expect(result.current.tasks[0].status).toBe("todo");
  });

  it("keeps the task in the list when completing it fails", async () => {
    const { admin, result, dates } = await open(task());
    admin.failNext.push("tasks:upsert");
    await act(async () => {
      await expect(result.current.completeTask(TASK)).rejects.toThrow("unavailable");
    });
    expect(dates()).toEqual(["2026-12-26"]);
  });

  it("does not put one project's tasks into another project's list", async () => {
    const { admin } = await open(
      task({ project_id: "a" }),
      task({ id: OTHER, title: "In B", project_id: "b", recurrence: null }),
    );
    const { result, rerender } = renderHook(
      ({ projectId }) => useTasks("project", projectId),
      { initialProps: { projectId: "a" } },
    );
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));
    // Completed in A, and the answer arrives while B is open.
    const { completeTask } = result.current;
    rerender({ projectId: "b" });
    await waitFor(() => expect(result.current.tasks[0]?.title).toBe("In B"));
    await act(async () => {
      await completeTask(TASK);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current.tasks.map((t) => t.title)).toEqual(["In B"]);
    expect(admin.rows("tasks")).toHaveLength(3);
  });

  it("changes nothing without a session", async () => {
    const { admin, result } = await open(task());
    state.userId = null;
    await act(async () => {
      await expect(result.current.completeTask(TASK)).rejects.toThrow("Not signed in");
      await expect(result.current.reopenTask(TASK)).rejects.toThrow("Not signed in");
    });
    expect(admin.rows("tasks")).toEqual([task()]);
  });
});
