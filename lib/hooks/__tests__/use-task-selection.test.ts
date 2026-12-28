import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useTaskSelection } from "../use-task-selection";

describe("useTaskSelection", () => {
  it("ticks and unticks tasks", () => {
    const { result } = renderHook(() => useTaskSelection());
    act(() => result.current.start());
    act(() => result.current.toggle("a"));
    act(() => result.current.toggle("b"));
    act(() => result.current.toggle("a"));
    expect(result.current.selecting).toBe(true);
    expect([...result.current.selectedIds]).toEqual(["b"]);
  });

  it("clear keeps selection mode on; exit leaves it", () => {
    const { result } = renderHook(() => useTaskSelection());
    act(() => result.current.start());
    act(() => result.current.selectAll(["a", "b"]));
    act(() => result.current.clear());
    expect(result.current.selecting).toBe(true);
    expect(result.current.selectedIds.size).toBe(0);

    act(() => result.current.selectAll(["a", "b"]));
    act(() => result.current.exit());
    expect(result.current.selecting).toBe(false);
    expect(result.current.selectedIds.size).toBe(0);
  });
});
