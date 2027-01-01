"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/types/database";

export type LiveTable = keyof Database["public"]["Tables"];

/** One save often writes several rows. Waiting this long turns them into one refetch. */
export const LIVE_REFRESH_DELAY_MS = 300;
/** A hidden tab or a locked phone drops the socket, so changes may have been missed. */
export const HIDDEN_REFRESH_AFTER_MS = 15_000;

/**
 * Calls `refresh` whenever one of `tables` changes anywhere: another device, the
 * assistant, or an MCP client. Also refetches after the socket reconnects and
 * when the app comes back from the background, because changes made in between
 * are never replayed.
 *
 * The tables must be in the `supabase_realtime` publication (migration
 * 20270101090000). Row Level Security decides which rows are announced.
 */
export function useLiveRefresh(tables: readonly LiveTable[], refresh: () => unknown): void {
  const latestRefresh = useRef(refresh);
  useEffect(() => {
    latestRefresh.current = refresh;
  }, [refresh]);

  // A string, so passing a new array with the same tables does not resubscribe.
  const tableKey = tables.join(",");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => latestRefresh.current(), LIVE_REFRESH_DELAY_MS);
    };

    const supabase = createClient();
    // A fresh name each time: leaving a channel is not instant, and joining the
    // same name again would return the one that is closing.
    let channel = supabase.channel(`live:${tableKey}:${crypto.randomUUID()}`);
    for (const table of tableKey.split(",")) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, schedule);
    }
    let joinedBefore = false;
    channel.subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      if (joinedBefore) schedule();
      joinedBefore = true;
    });

    let hiddenAt: number | null = document.hidden ? Date.now() : null;
    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= HIDDEN_REFRESH_AFTER_MS) schedule();
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      supabase.removeChannel(channel);
    };
  }, [tableKey]);
}
