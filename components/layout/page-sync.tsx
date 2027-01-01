"use client";

import { useEffect, useEffectEvent, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { isFreshSnapshot } from "@/lib/data/snapshot";
import { useLiveRefresh, type LiveTable } from "@/lib/hooks/use-live-refresh";

/**
 * Keeps a server-rendered page (Home, Analytics) current: it reloads when another
 * device or the assistant changes one of `tables`, and when the page is opened
 * from the Router Cache, which can be minutes old. Parts that could not be loaded
 * are named here, so a failure never looks like an empty list.
 */
export function PageSync({
  tables,
  loadedAt,
  failed = [],
}: {
  tables: readonly LiveTable[];
  loadedAt: number;
  failed?: readonly string[];
}) {
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  const reload = () => startLoading(() => router.refresh());
  useLiveRefresh(tables, reload);

  const reloadIfOld = useEffectEvent(() => {
    if (!isFreshSnapshot({ data: null, loadedAt })) reload();
  });
  // Once per visit: a device whose clock is wrong must not reload forever.
  useEffect(() => reloadIfOld(), []);

  if (failed.length === 0) return null;
  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm shadow-card"
    >
      <AlertTriangle
        className="size-4 shrink-0 text-[var(--color-warning)]"
        aria-hidden="true"
      />
      <p className="min-w-0 flex-1">Couldn&apos;t load: {failed.join(", ")}.</p>
      <Button variant="outline" size="sm" disabled={loading} onClick={reload}>
        {loading ? "Loading…" : "Try again"}
      </Button>
    </div>
  );
}
