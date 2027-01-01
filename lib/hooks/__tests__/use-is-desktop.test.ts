import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { useIsDesktop } from "../use-is-desktop";

function setup(matches: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches,
    addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
  };
  const matchMedia = vi.fn(() => query);
  vi.stubGlobal("matchMedia", matchMedia);
  const resize = (next: boolean) => {
    query.matches = next;
    act(() => listeners.forEach((listener) => listener()));
  };
  return { listeners, matchMedia, resize };
}

afterEach(() => vi.unstubAllGlobals());

describe("useIsDesktop", () => {
  it("follows the md breakpoint", () => {
    const { matchMedia, resize } = setup(true);
    const { result } = renderHook(() => useIsDesktop());
    expect(matchMedia).toHaveBeenCalledWith("(min-width: 768px)");
    expect(result.current).toBe(true);
    resize(false);
    expect(result.current).toBe(false);
  });

  it("stops listening on unmount", () => {
    const { listeners } = setup(false);
    const { unmount } = renderHook(() => useIsDesktop());
    expect(listeners.size).toBeGreaterThan(0);
    unmount();
    expect(listeners.size).toBe(0);
  });

  it("assumes mobile on the server, where there is no window", () => {
    const Probe = () => createElement("i", null, String(useIsDesktop()));
    expect(renderToString(createElement(Probe))).toBe("<i>false</i>");
  });
});
