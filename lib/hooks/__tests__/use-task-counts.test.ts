import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { Task } from "@/lib/types/database";
import type { TaskCounts } from "@/lib/data/tasks";

const loadTaskCounts = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/data/tasks", () => ({ loadTaskCounts }));

import { useTaskCounts } from "../use-task-counts";

// The hook only looks at which list it is and how long.
const list = (length: number): Task[] => new Array<Task>(length);

type Props = { tasks: Task[]; loading: boolean; initial?: TaskCounts | null };
const open = (props: Props) =>
  renderHook((p: Props) => useTaskCounts(p.tasks, p.loading, p.initial), {
    initialProps: props,
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-30T21:00:00Z") });
  loadTaskCounts.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useTaskCounts", () => {
  it("shows the server's counts without asking again", () => {
    const { result } = open({
      tasks: list(4),
      loading: false,
      initial: { doneToday: 1, open: 11 },
    });
    expect(result.current).toEqual({ doneToday: 1, dueToday: 4, open: 11 });
    expect(loadTaskCounts).not.toHaveBeenCalled();
  });

  it("changes all three figures together when the list changes", async () => {
    let answer: (counts: TaskCounts) => void = () => {};
    loadTaskCounts.mockReturnValue(
      new Promise<TaskCounts>((resolve) => { answer = resolve; }),
    );
    const { result, rerender } = open({
      tasks: list(4),
      loading: false,
      initial: { doneToday: 0, open: 11 },
    });
    rerender({ tasks: list(3), loading: false });
    // Still 0/4 while the answer is on its way, never 0/3.
    expect(result.current).toEqual({ doneToday: 0, dueToday: 4, open: 11 });
    await act(async () => answer({ doneToday: 1, open: 10 }));
    expect(result.current).toEqual({ doneToday: 1, dueToday: 3, open: 10 });
  });

  it("counts for the Dubai day once the list has loaded", async () => {
    loadTaskCounts.mockResolvedValue({ doneToday: 2, open: 5 });
    const { result, rerender } = open({ tasks: list(0), loading: true, initial: null });
    expect(result.current).toBeNull();
    expect(loadTaskCounts).not.toHaveBeenCalled();
    rerender({ tasks: list(1), loading: false });
    await waitFor(() =>
      expect(result.current).toEqual({ doneToday: 2, dueToday: 1, open: 5 }),
    );
    // 21:00 UTC on the 30th is already the 31st in Dubai.
    expect(loadTaskCounts).toHaveBeenCalledWith({}, "2026-12-31");
  });

  it("keeps the last known figures when a read fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    loadTaskCounts.mockRejectedValue(new Error("offline"));
    const { result, rerender } = open({
      tasks: list(4),
      loading: false,
      initial: { doneToday: 0, open: 11 },
    });
    rerender({ tasks: list(3), loading: false });
    await waitFor(() => expect(logged).toHaveBeenCalled());
    expect(result.current).toEqual({ doneToday: 0, dueToday: 4, open: 11 });
  });

  it("ignores an answer for a list that has already been replaced", async () => {
    const answers: ((counts: TaskCounts) => void)[] = [];
    loadTaskCounts.mockImplementation(
      () => new Promise<TaskCounts>((resolve) => { answers.push(resolve); }),
    );
    const { result, rerender } = open({ tasks: list(4), loading: false });
    rerender({ tasks: list(3), loading: false });
    await act(async () => {
      answers[1]({ doneToday: 1, open: 10 });
      answers[0]({ doneToday: 0, open: 11 });
    });
    expect(result.current).toEqual({ doneToday: 1, dueToday: 3, open: 10 });
  });
});
