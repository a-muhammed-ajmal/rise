import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DELETABLE,
  DELETABLE_ENTITIES,
  type DeletableEntity,
} from "@/lib/ai/deletable";
import { displayValue, recordLabel } from "@/lib/records/label";
import { attachmentPath, TASK_ATTACHMENT_BUCKET } from "@/lib/task-attachments";
import type { Database } from "@/lib/types/database";

// Settings → Recycle bin. The assistant's list_deleted / restore_record /
// purge_record tools work on the same rows; this is the same bin with a screen.

type Client = SupabaseClient<Database>;

export type BinItem = {
  entity: DeletableEntity;
  id: string;
  label: string;
  deletedAt: string;
};

export type RecycleBin = {
  /** Newest deletion first. */
  items: BinItem[];
  /** Kinds of record with more in the bin than are listed. */
  truncated: DeletableEntity[];
};

/** Most records of one kind the screen lists. Emptying the bin removes all of them. */
export const BIN_PAGE_SIZE = 100;

/** Postgres: column does not exist. */
const UNDEFINED_COLUMN = "42703";

/**
 * True for a table that has no `deleted_at` yet: the app was deployed before
 * migration 20270101090000 was run. Nothing of that kind can be in the bin.
 */
function hasNoBin(error: { code?: string } | null): boolean {
  return error?.code === UNDEFINED_COLUMN;
}

export async function loadRecycleBin(supabase: Client): Promise<RecycleBin> {
  const perEntity = await Promise.all(
    DELETABLE_ENTITIES.map(async (entity) => {
      const { data, error } = await supabase
        .from(DELETABLE[entity].table)
        .select("*")
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false })
        .limit(BIN_PAGE_SIZE + 1);
      if (hasNoBin(error)) return { entity, items: [], truncated: false };
      if (error) throw new Error(error.message);
      const rows: readonly unknown[] = data ?? [];
      const items = rows.slice(0, BIN_PAGE_SIZE).flatMap((row): BinItem[] => {
        const id = displayValue(row, "id");
        const deletedAt = displayValue(row, "deleted_at");
        return id && deletedAt ? [{ entity, id, deletedAt, label: recordLabel(entity, row) }] : [];
      });
      return { entity, items, truncated: rows.length > BIN_PAGE_SIZE };
    }),
  );

  return {
    items: perEntity
      .flatMap((kind) => kind.items)
      .sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt)),
    truncated: perEntity.filter((kind) => kind.truncated).map((kind) => kind.entity),
  };
}

export type RestoreOutcome = "restored" | "name_taken" | "missing";

export async function restoreFromBin(
  supabase: Client,
  item: Pick<BinItem, "entity" | "id">,
): Promise<RestoreOutcome> {
  const { data, error } = await supabase
    .from(DELETABLE[item.entity].table)
    .update({ deleted_at: null })
    .eq("id", item.id)
    .not("deleted_at", "is", null)
    .select("id");
  // Live wallets and categories have unique names.
  if (error?.code === "23505") return "name_taken";
  if (error) throw new Error(error.message);
  return data?.length ? "restored" : "missing";
}

/**
 * Deletes the files attached to tasks that are about to be destroyed. A file
 * that cannot be removed is left behind rather than keeping the task.
 */
export async function removeTaskFiles(supabase: Client, taskRows: readonly unknown[]): Promise<void> {
  const paths = taskRows.flatMap((row) => {
    const attachments = row && typeof row === "object" && "attachments" in row ? row.attachments : null;
    if (!Array.isArray(attachments)) return [];
    return attachments.flatMap((attachment: unknown) => {
      if (!attachment || typeof attachment !== "object") return [];
      const path = attachmentPath({
        name: displayValue(attachment, "name") ?? "",
        type: displayValue(attachment, "type") ?? "",
        url: displayValue(attachment, "url") ?? undefined,
        storage_path: displayValue(attachment, "storage_path") ?? undefined,
      });
      return path ? [path] : [];
    });
  });
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from(TASK_ATTACHMENT_BUCKET).remove(paths);
  if (error) console.error("[recycle-bin] attached files were not removed:", error.message);
}

/**
 * Destroys records for good. Only what is already in the bin can go, whatever
 * ids are passed. `null` ids means everything of that kind.
 */
async function purge(supabase: Client, entity: DeletableEntity, ids: string[] | null): Promise<number> {
  const table = DELETABLE[entity].table;
  if (entity === "task") {
    const tasks = supabase.from("tasks").select("attachments").not("deleted_at", "is", null);
    const { data } = await (ids ? tasks.in("id", ids) : tasks);
    await removeTaskFiles(supabase, data ?? []);
  }
  const removal = supabase.from(table).delete().not("deleted_at", "is", null);
  const { data, error } = await (ids ? removal.in("id", ids) : removal).select("id");
  if (hasNoBin(error)) return 0;
  if (error) throw new Error(error.message);
  return data?.length ?? 0;
}

export async function purgeFromBin(
  supabase: Client,
  item: Pick<BinItem, "entity" | "id">,
): Promise<boolean> {
  return (await purge(supabase, item.entity, [item.id])) > 0;
}

export async function emptyBin(supabase: Client): Promise<number> {
  let removed = 0;
  // One kind at a time: purging a goal also takes its milestones, and two
  // deletes racing over the same rows would make the count wrong.
  for (const entity of DELETABLE_ENTITIES) removed += await purge(supabase, entity, null);
  return removed;
}
