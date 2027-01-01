import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const h = vi.hoisted(() => {
  type Channel = {
    name: string;
    tables: string[];
    onChange: () => void;
    onStatus: (status: string) => void;
  };
  const channels: Channel[] = [];
  const removed: unknown[] = [];
  return { channels, removed };
});

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    channel: (name: string) => {
      const state = { name, tables: [] as string[], onChange: () => {}, onStatus: (_: string) => {} };
      h.channels.push(state);
      const channel = {
        on: (_type: string, filter: { table: string }, callback: () => void) => {
          state.tables.push(filter.table);
          state.onChange = callback;
          return channel;
        },
        subscribe: (callback: (status: string) => void) => {
          state.onStatus = callback;
          return channel;
        },
      };
      return channel;
    },
    removeChannel: (channel: unknown) => h.removed.push(channel),
  }),
}));

import {
  HIDDEN_REFRESH_AFTER_MS,
  LIVE_REFRESH_DELAY_MS,
  useLiveRefresh,
  type LiveTable,
} from "../use-live-refresh";

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  h.channels.length = 0;
  h.removed.length = 0;
  setHidden(false);
});
afterEach(() => vi.useRealTimers());

const settle = () => vi.advanceTimersByTime(LIVE_REFRESH_DELAY_MS);

describe("useLiveRefresh", () => {
  it("listens to every table on one channel", () => {
    renderHook(() => useLiveRefresh(["goals", "milestones"], vi.fn()));
    expect(h.channels).toHaveLength(1);
    expect(h.channels[0].tables).toEqual(["goals", "milestones"]);
  });

  it("turns a burst of changes into one refetch", () => {
    const refresh = vi.fn();
    renderHook(() => useLiveRefresh(["tasks"], refresh));
    for (let i = 0; i < 50; i++) h.channels[0].onChange();
    expect(refresh).not.toHaveBeenCalled();
    settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("calls the newest refresh without subscribing again", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      // A new array every render, as an inline list would be.
      ({ refresh }) => useLiveRefresh(["tasks"] satisfies LiveTable[], refresh),
      { initialProps: { refresh: first } },
    );
    rerender({ refresh: second });
    h.channels[0].onChange();
    settle();
    expect(h.channels).toHaveLength(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("refetches after a reconnect but not after the first connect", () => {
    const refresh = vi.fn();
    renderHook(() => useLiveRefresh(["tasks"], refresh));
    h.channels[0].onStatus("SUBSCRIBED");
    settle();
    expect(refresh).not.toHaveBeenCalled();
    h.channels[0].onStatus("CHANNEL_ERROR");
    h.channels[0].onStatus("SUBSCRIBED");
    settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refetches when the app comes back after a while, not after a glance away", () => {
    const refresh = vi.fn();
    renderHook(() => useLiveRefresh(["tasks"], refresh));
    setHidden(true);
    vi.advanceTimersByTime(HIDDEN_REFRESH_AFTER_MS - 1);
    setHidden(false);
    settle();
    expect(refresh).not.toHaveBeenCalled();

    setHidden(true);
    vi.advanceTimersByTime(HIDDEN_REFRESH_AFTER_MS);
    setHidden(false);
    settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("leaves the channel and drops a pending refetch on unmount", () => {
    const refresh = vi.fn();
    const { unmount } = renderHook(() => useLiveRefresh(["tasks"], refresh));
    h.channels[0].onChange();
    unmount();
    settle();
    expect(h.removed).toHaveLength(1);
    expect(refresh).not.toHaveBeenCalled();
  });
});
