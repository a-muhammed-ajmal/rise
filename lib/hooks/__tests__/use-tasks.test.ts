import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor, cleanup } from "@testing-library/react";

const mockChannel = {
  on: vi.fn().mockReturnThis(),
  subscribe: vi.fn().mockReturnThis(),
};

const mockQueryChain = {
  select: vi.fn().mockReturnThis(),
  single: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(),
  neq: vi.fn().mockReturnThis(),
  or: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  range: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(),
  then: vi.fn(),
};

const mockSupabase = {
  from: vi.fn(() => mockQueryChain),
  channel: vi.fn(() => mockChannel),
  removeChannel: vi.fn(),
  auth: {
    getClaims: vi
      .fn()
      .mockResolvedValue({ data: { claims: { sub: "user-123" } }, error: null }),
  },
};

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => mockSupabase,
}));

vi.mock("@/lib/format", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/format")>()),
  todayISO: () => "2026-06-23",
}));

import { useTasks } from "../use-tasks";

function setupQueryResolve(data: unknown) {
  mockQueryChain.then = vi
    .fn()
    .mockImplementation((resolve) => resolve({ data, error: null }));
  Object.defineProperty(mockQueryChain, "then", {
    value: (resolve: (v: unknown) => void) =>
      Promise.resolve({ data, error: null }).then(resolve),
    writable: true,
    configurable: true,
  });
}

describe("useTasks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupQueryResolve([]);
  });

  it("returns initial loading state", () => {
    const { result } = renderHook(() => useTasks("all"));
    expect(result.current.loading).toBe(true);
    expect(result.current.tasks).toEqual([]);
  });

  it("fetches tasks and sets loading to false", async () => {
    const tasks = [
      { id: "t-1", title: "Task 1", status: "todo", priority: "P2" },
      { id: "t-2", title: "Task 2", status: "todo", priority: "P3" },
    ];
    setupQueryResolve(tasks);

    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tasks).toEqual(
      tasks.map((t) => expect.objectContaining(t)),
    );
  });

  it("applies today filter with or clause", async () => {
    setupQueryResolve([]);
    const { result } = renderHook(() => useTasks("today"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockQueryChain.or).toHaveBeenCalled();
  });

  it("applies project filter", async () => {
    setupQueryResolve([]);
    const { result } = renderHook(() => useTasks("project", "proj-1"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockQueryChain.eq).toHaveBeenCalledWith("project_id", "proj-1");
  });

  it("subscribes to realtime changes", async () => {
    setupQueryResolve([]);
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(mockSupabase.channel).toHaveBeenCalledWith(expect.stringContaining("tasks"));
    expect(mockChannel.on).toHaveBeenCalledWith(
      "postgres_changes",
      expect.objectContaining({ event: "*", table: "tasks" }),
      expect.any(Function),
    );
    expect(mockChannel.subscribe).toHaveBeenCalled();
  });

  it("cleans up channel on unmount", async () => {
    setupQueryResolve([]);
    const { result, unmount } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    unmount();
    expect(mockSupabase.removeChannel).toHaveBeenCalledWith(mockChannel);
  });

  it("createTask inserts and refreshes", async () => {
    setupQueryResolve([]);
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.createTask({ title: "New task", priority: "P2" });
    });

    expect(mockSupabase.from).toHaveBeenCalledWith("tasks");
    expect(mockQueryChain.insert).toHaveBeenCalledWith(
      expect.objectContaining({ title: "New task", priority: "P2" }),
    );
  });

  it("completeTask updates status to done and removes from list", async () => {
    const tasks = [
      { id: "t-1", title: "Task 1", status: "todo", priority: "P2" },
    ];
    setupQueryResolve(tasks);
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));

    await act(async () => {
      await result.current.completeTask("t-1");
    });

    expect(mockQueryChain.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "done" }),
    );
    expect(result.current.tasks).toHaveLength(0);
  });

  it("deleteTask removes from list", async () => {
    const tasks = [
      { id: "t-1", title: "Task 1", status: "todo", priority: "P2" },
    ];
    setupQueryResolve(tasks);
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));

    await act(async () => {
      await result.current.deleteTask("t-1");
    });

    expect(mockQueryChain.update).toHaveBeenCalledWith(
      expect.objectContaining({ deleted_at: expect.any(String) }),
    );
    expect(result.current.tasks).toHaveLength(0);
  });

  it("updateTask strips DB-managed fields", async () => {
    setupQueryResolve([]);
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.updateTask("t-1", {
        id: "t-1",
        title: "Updated",
        created_at: "2026-01-01",
        updated_at: "2026-01-02",
      } as never);
    });

    expect(mockQueryChain.update).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Updated" }),
    );
    expect(mockQueryChain.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-1" }),
    );
  });

  it("handles null data from fetch", async () => {
    Object.defineProperty(mockQueryChain, "then", {
      value: (resolve: (v: unknown) => void) =>
        Promise.resolve({ data: null, error: null }).then(resolve),
      writable: true,
      configurable: true,
    });

    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tasks).toEqual([]);
  });

  it("exposes refresh function", async () => {
    setupQueryResolve([]);
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(typeof result.current.refresh).toBe("function");
  });
});

describe("useTasks with a server snapshot", () => {
  const serverTask = {
    id: "t-srv",
    title: "From the server",
    status: "todo",
    is_completed: false,
    labels: [],
    subtasks: [],
    attachments: [],
  };

  function snapshot(
    filter: "today" | "all",
    loadedAt: number = Date.now(),
  ) {
    return {
      data: { filter, projectId: null, tasks: [serverTask] },
      loadedAt,
    } as never;
  }

  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    setupQueryResolve([]);
  });

  it("captures the snapshot once, so an inline snapshot does not refetch every render", async () => {
    const { rerender } = renderHook(() =>
      useTasks("all", undefined, snapshot("today")),
    );
    await waitFor(() => expect(mockSupabase.from).toHaveBeenCalledTimes(1));
    rerender();
    rerender();
    expect(mockSupabase.from).toHaveBeenCalledTimes(1);
  });

  it("renders a fresh snapshot for its own view without fetching", () => {
    const { result } = renderHook(() =>
      useTasks("today", undefined, snapshot("today")),
    );
    expect(result.current.loading).toBe(false);
    expect(result.current.tasks).toEqual([serverTask]);
    expect(mockSupabase.from).not.toHaveBeenCalled();
    // Realtime still subscribes, so later changes keep arriving.
    expect(mockSupabase.channel).toHaveBeenCalled();
  });

  it("fetches when the snapshot is stale", async () => {
    renderHook(() =>
      useTasks("today", undefined, snapshot("today", Date.now() - 60_000)),
    );
    await waitFor(() => expect(mockSupabase.from).toHaveBeenCalledWith("tasks"));
  });

  it("fetches when the snapshot answers a different view", async () => {
    renderHook(() => useTasks("all", undefined, snapshot("today")));
    await waitFor(() => expect(mockSupabase.from).toHaveBeenCalledWith("tasks"));
  });

  it("refetches on returning to the snapshot's view instead of trusting it again", async () => {
    const snap = snapshot("today");
    const { rerender } = renderHook(
      ({ filter }: { filter: "today" | "all" }) => useTasks(filter, undefined, snap),
      { initialProps: { filter: "today" } },
    );
    expect(mockSupabase.from).not.toHaveBeenCalled();

    rerender({ filter: "all" });
    await waitFor(() => expect(mockSupabase.from).toHaveBeenCalledTimes(1));

    rerender({ filter: "today" });
    await waitFor(() => expect(mockSupabase.from).toHaveBeenCalledTimes(2));
    expect(mockQueryChain.or).toHaveBeenCalled();
  });
});

function setupQueryError(message: string) {
  Object.defineProperty(mockQueryChain, "then", {
    value: (resolve: (v: unknown) => void) =>
      Promise.resolve({ data: null, error: { message } }).then(resolve),
    writable: true,
    configurable: true,
  });
}

function doneRows(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `d-${i}`,
    title: `Done ${i}`,
    status: "done",
    completed_at: "2026-06-23T08:00:00Z",
  }));
}

describe("useTasks on the Done tab (paged)", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    setupQueryResolve([]);
  });

  it("loads one page of the newest completions and says there are more", async () => {
    setupQueryResolve(doneRows(51));
    const { result } = renderHook(() => useTasks("completed"));
    await waitFor(() => expect(result.current.tasks).toHaveLength(50));
    expect(result.current.hasMore).toBe(true);
    expect(mockQueryChain.range).toHaveBeenCalledWith(0, 50);
    expect(mockQueryChain.order).toHaveBeenCalledWith("completed_at", {
      ascending: false,
      nullsFirst: false,
    });
  });

  it("loadMore fetches the next page and clears hasMore at the end", async () => {
    setupQueryResolve(doneRows(51));
    const { result } = renderHook(() => useTasks("completed"));
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    setupQueryResolve(doneRows(60));
    await act(async () => {
      await result.current.loadMore();
    });
    expect(mockQueryChain.range).toHaveBeenLastCalledWith(0, 100);
    expect(result.current.tasks).toHaveLength(60);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.loadingMore).toBe(false);
  });

  it("loadMore throws on a failed load and keeps the rows shown", async () => {
    setupQueryResolve(doneRows(51));
    const { result } = renderHook(() => useTasks("completed"));
    await waitFor(() => expect(result.current.tasks).toHaveLength(50));

    setupQueryError("db down");
    await act(async () => {
      await expect(result.current.loadMore()).rejects.toThrow("db down");
    });
    expect(result.current.tasks).toHaveLength(50);
    expect(result.current.loadingMore).toBe(false);
  });

  it("loadMore does nothing outside the Done tab", async () => {
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.loadMore();
    });
    expect(mockQueryChain.range).not.toHaveBeenCalled();
    expect(result.current.hasMore).toBe(false);
  });

  it("drops a Done page that arrives after switching tabs", async () => {
    let release: (v: unknown) => void = () => {};
    const pending = new Promise((r) => {
      release = r;
    });
    Object.defineProperty(mockQueryChain, "then", {
      value: (resolve: (v: unknown) => void) => pending.then(resolve),
      writable: true,
      configurable: true,
    });
    const { result, rerender } = renderHook(
      ({ filter }: { filter: "completed" | "all" }) => useTasks(filter),
      { initialProps: { filter: "completed" } },
    );

    const open = [{ id: "o-1", title: "Open", status: "todo" }];
    setupQueryResolve(open);
    rerender({ filter: "all" });
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));

    await act(async () => {
      release({ data: doneRows(3), error: null });
      await pending;
    });
    expect(result.current.tasks.map((t) => t.id)).toEqual(["o-1"]);
  });
});

describe("useTasks restoreTasks (undo a completion)", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    setupQueryResolve([]);
  });

  it("puts each task back to its own status, one update per status", async () => {
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.clearAllMocks();

    await act(async () => {
      await result.current.restoreTasks([
        { id: "a", status: "in_progress" },
        { id: "b", status: "todo" },
        { id: "c", status: "in_progress" },
      ]);
    });

    expect(mockQueryChain.update).toHaveBeenCalledTimes(2);
    expect(mockQueryChain.update).toHaveBeenCalledWith({
      status: "in_progress",
      completed_at: null,
    });
    expect(mockQueryChain.update).toHaveBeenCalledWith({
      status: "todo",
      completed_at: null,
    });
    expect(mockQueryChain.in).toHaveBeenCalledWith("id", ["a", "c"]);
    expect(mockQueryChain.in).toHaveBeenCalledWith("id", ["b"]);
    // Then the list is refetched so the tasks reappear.
    expect(mockQueryChain.select).toHaveBeenCalled();
  });

  it("does nothing for an empty list", async () => {
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.clearAllMocks();
    await act(async () => {
      await result.current.restoreTasks([]);
    });
    expect(mockQueryChain.update).not.toHaveBeenCalled();
  });

  it("throws when the update fails", async () => {
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    setupQueryError("db down");
    await act(async () => {
      await expect(
        result.current.restoreTasks([{ id: "a", status: "todo" }]),
      ).rejects.toThrow("db down");
    });
  });
});

describe("useTasks bulkUpdate", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    setupQueryResolve([]);
  });

  it("saves each change to its own tasks, skips deleted ones, then refetches", async () => {
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.clearAllMocks();

    await act(async () => {
      await result.current.bulkUpdate([
        { ids: ["a", "b"], patch: { due_date: "2026-06-24" } },
        { ids: ["c"], patch: { priority: "P1" } },
      ]);
    });

    expect(mockQueryChain.update).toHaveBeenCalledTimes(2);
    expect(mockQueryChain.update).toHaveBeenCalledWith({
      due_date: "2026-06-24",
    });
    expect(mockQueryChain.update).toHaveBeenCalledWith({ priority: "P1" });
    expect(mockQueryChain.in).toHaveBeenCalledWith("id", ["a", "b"]);
    expect(mockQueryChain.in).toHaveBeenCalledWith("id", ["c"]);
    expect(mockQueryChain.is).toHaveBeenCalledWith("deleted_at", null);
    expect(mockQueryChain.select).toHaveBeenCalled();
  });

  it("throws when a change is not saved, after refetching what was", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useTasks("all"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.clearAllMocks();
    setupQueryError("db down");
    await act(async () => {
      await expect(
        result.current.bulkUpdate([{ ids: ["a"], patch: { priority: "P1" } }]),
      ).rejects.toThrow("db down");
    });
    expect(mockQueryChain.select).toHaveBeenCalled();
  });
});
