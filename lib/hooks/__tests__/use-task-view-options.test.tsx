import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useTaskViewOptions } from "../use-task-view-options";
import {
  VIEW_OPTIONS_STORAGE_KEY,
  VIEW_OPTIONS_VERSION,
  defaultViewOptions,
} from "@/lib/tasks/view-options";

function stored() {
  const raw = window.localStorage.getItem(VIEW_OPTIONS_STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

describe("useTaskViewOptions", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts from the per-tab defaults", () => {
    const { result } = renderHook(() => useTaskViewOptions());
    expect(result.current.options).toEqual(defaultViewOptions());
  });

  it("restores the stored choice after mount", () => {
    window.localStorage.setItem(
      VIEW_OPTIONS_STORAGE_KEY,
      JSON.stringify({
        version: VIEW_OPTIONS_VERSION,
        all: { sort: "priority", group: "project" },
      }),
    );
    const { result } = renderHook(() => useTaskViewOptions());
    expect(result.current.options.all).toEqual({
      sort: "priority",
      group: "project",
      view: "list",
    });
    expect(result.current.options.today).toEqual(defaultViewOptions().today);
  });

  it("remembers sort and group separately for each tab", () => {
    const { result } = renderHook(() => useTaskViewOptions());
    act(() => result.current.setSort("today", "priority"));
    act(() => result.current.setGroup("all", "due"));
    expect(result.current.options.today).toEqual({
      sort: "priority",
      group: "none",
      view: "list",
    });
    expect(result.current.options.all).toEqual({
      sort: "due_date",
      group: "due",
      view: "list",
    });
    expect(stored().today).toEqual({
      sort: "priority",
      group: "none",
      view: "list",
    });
    expect(stored().all).toEqual({ sort: "due_date", group: "due", view: "list" });
  });

  it("remembers the layout for each tab", () => {
    const { result } = renderHook(() => useTaskViewOptions());
    act(() => result.current.setView("all", "grid"));
    act(() => result.current.setView("completed", "calendar"));
    expect(result.current.options.today.view).toBe("list");
    expect(result.current.options.all.view).toBe("grid");
    expect(result.current.options.completed.view).toBe("calendar");
    expect(stored().all.view).toBe("grid");
    expect(stored().completed.view).toBe("calendar");
  });

  it("restores a stored layout after mount", () => {
    window.localStorage.setItem(
      VIEW_OPTIONS_STORAGE_KEY,
      JSON.stringify({ today: { sort: "due_date", group: "none", view: "grid" } }),
    );
    const { result } = renderHook(() => useTaskViewOptions());
    expect(result.current.options.today.view).toBe("grid");
  });

  it("ignores a choice the tab does not offer", () => {
    const { result } = renderHook(() => useTaskViewOptions());
    act(() => result.current.setSort("today", "completed_at"));
    act(() => result.current.setGroup("completed", "status"));
    expect(result.current.options).toEqual(defaultViewOptions());
    expect(stored()).toBeNull();
  });

  it("resets one tab to its default without touching the others", () => {
    const { result } = renderHook(() => useTaskViewOptions());
    act(() => result.current.setSort("completed", "title"));
    act(() => result.current.setGroup("completed", "project"));
    act(() => result.current.setView("completed", "grid"));
    act(() => result.current.setSort("all", "priority"));
    act(() => result.current.reset("completed"));
    // Reset is for sort and group; the layout has its own control and stays.
    expect(result.current.options.completed).toEqual({
      sort: "due_date",
      group: "none",
      view: "grid",
    });
    expect(result.current.options.all.sort).toBe("priority");
    expect(stored().completed).toEqual({
      sort: "due_date",
      group: "none",
      view: "grid",
    });
  });

  it("keeps working when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useTaskViewOptions());
    expect(result.current.options).toEqual(defaultViewOptions());
    act(() => result.current.setSort("all", "title"));
    expect(result.current.options.all.sort).toBe("title");
  });
});
