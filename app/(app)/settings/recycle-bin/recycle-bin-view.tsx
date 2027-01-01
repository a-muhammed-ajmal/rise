"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader, PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { IconTile } from "@/components/ui/icon-tile";
import { Input } from "@/components/ui/input";
import { DELETABLE } from "@/lib/ai/deletable";
import {
  BIN_PAGE_SIZE,
  emptyBin,
  loadRecycleBin,
  purgeFromBin,
  restoreFromBin,
  type BinItem,
  type RecycleBin,
} from "@/lib/data/recycle-bin";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { formatDateTime } from "@/lib/format";
import { RECORD_ICON } from "@/lib/records/icon";
import { createClient } from "@/lib/supabase/client";

const ROWS_SHOWN = 50;

/** What goes with a record when it is destroyed, said before it happens. */
function purgeWarning(item: BinItem): string {
  const { cascades } = DELETABLE[item.entity];
  const also =
    cascades.length > 0 ? ` Its ${cascades.join(" and ")} go with it.` : "";
  return `"${item.label}" will be gone for good.${also} This cannot be undone.`;
}

export function RecycleBinView({
  initial,
}: {
  initial: ServerSnapshot<RecycleBin> | null;
}) {
  const [bin, setBin] = useState<RecycleBin | null>(initial?.data ?? null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [rowsShown, setRowsShown] = useState(ROWS_SHOWN);
  const [busy, setBusy] = useState(false);
  const [purging, setPurging] = useState<BinItem | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const load = useCallback(async () => {
    try {
      setBin(await loadRecycleBin(createClient()));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (isFreshSnapshot(initial)) return;
    loadRecycleBin(createClient())
      .then(setBin)
      .catch(() => setFailed(true));
  }, [initial]);

  const matching = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const items = bin?.items ?? [];
    if (!wanted) return items;
    return items.filter((item) =>
      `${item.label} ${DELETABLE[item.entity].label}`
        .toLowerCase()
        .includes(wanted),
    );
  }, [bin, search]);

  /** Runs one change, then reloads, so the list always shows what is really there. */
  async function run(change: () => Promise<void>, failure: string) {
    setBusy(true);
    try {
      await change();
    } catch {
      toast.error(failure);
    } finally {
      await load();
      setBusy(false);
    }
  }

  const restore = (item: BinItem) =>
    run(async () => {
      const outcome = await restoreFromBin(createClient(), item);
      if (outcome === "restored") toast.success(`Restored "${item.label}"`);
      else if (outcome === "name_taken") {
        toast.error(
          `"${item.label}" already exists. Rename that one first, then restore this.`,
        );
      } else toast.info("That item is no longer in the recycle bin");
    }, "Could not restore it. Please try again");

  const purge = (item: BinItem) =>
    run(async () => {
      if (await purgeFromBin(createClient(), item))
        toast.success("Deleted for good");
      else toast.info("That item is no longer in the recycle bin");
    }, "Could not delete it. Please try again");

  const empty = () =>
    run(async () => {
      await emptyBin(createClient());
      toast.success("Recycle bin emptied");
    }, "Could not empty the bin. Some items may still be there");

  const isEmpty = bin !== null && bin.items.length === 0;

  return (
    <PageShell className="module-tone tone-brand max-w-3xl">
      <div className="space-y-2">
        <Link
          href="/settings"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Settings
        </Link>
        <PageHeader
          title="Recycle bin"
          icon={<IconTile icon={Trash2} tone="neutral" size="md" />}
          actions={
            bin && !isEmpty ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setConfirmEmpty(true)}
              >
                <Trash2 aria-hidden="true" />
                Empty bin
              </Button>
            ) : undefined
          }
        />
        <p className="text-sm text-muted-foreground">
          Deleted items stay here until you restore them or delete them for
          good.
        </p>
      </div>

      {failed && (
        <Card role="alert">
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">Could not load the recycle bin.</p>
            <Button variant="outline" onClick={() => void load()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      {bin === null && !failed && (
        <p
          role="status"
          className="py-10 text-center text-sm text-muted-foreground"
        >
          Loading…
        </p>
      )}

      {isEmpty && (
        <EmptyState icon={Trash2} tone="neutral" title="Nothing here">
          When you delete something, you can bring it back from here.
        </EmptyState>
      )}

      {bin && !isEmpty && (
        <>
          <Input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setRowsShown(ROWS_SHOWN);
            }}
            placeholder="Find a deleted item"
            aria-label="Find a deleted item"
          />
          {matching.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No deleted item matches that.
            </p>
          ) : (
            <Card className="py-0">
              <ul
                aria-label="Deleted items"
                aria-busy={busy}
                className="divide-y divide-border"
              >
                {matching.slice(0, rowsShown).map((item) => {
                  const { icon, tone } = RECORD_ICON[item.entity];
                  return (
                    <li
                      key={`${item.entity}-${item.id}`}
                      className="flex items-center gap-3 px-4 py-2.5"
                    >
                      <IconTile icon={icon} tone={tone} variant="soft" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {item.label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {DELETABLE[item.entity].label} ·{" "}
                          {formatDateTime(item.deletedAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          aria-label={`Restore ${item.label}`}
                          onClick={() => void restore(item)}
                        >
                          <RotateCcw aria-hidden="true" />
                          <span className="hidden md:inline">Restore</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          className="tone-danger"
                          aria-label={`Delete ${item.label} for good`}
                          onClick={() => setPurging(item)}
                        >
                          <Trash2
                            className="text-[var(--tone)]"
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {matching.length > rowsShown && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => setRowsShown((shown) => shown + ROWS_SHOWN)}
            >
              Show more
            </Button>
          )}
          {bin.truncated.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Only the latest {BIN_PAGE_SIZE} deleted{" "}
              {bin.truncated
                .map((entity) => DELETABLE[entity].plural)
                .join(", ")}{" "}
              are listed.
            </p>
          )}
        </>
      )}

      <ConfirmDialog
        open={purging !== null}
        onOpenChange={(open) => {
          if (!open) setPurging(null);
        }}
        title="Delete for good?"
        description={purging ? purgeWarning(purging) : undefined}
        confirmLabel="Delete for good"
        onConfirm={() => {
          if (purging) void purge(purging);
        }}
      />
      <ConfirmDialog
        open={confirmEmpty}
        onOpenChange={setConfirmEmpty}
        title="Empty the recycle bin?"
        description="Everything in it will be gone for good, attached files included. This cannot be undone."
        confirmLabel="Empty bin"
        onConfirm={() => void empty()}
      />
    </PageShell>
  );
}
