// What a gated tool call is really about, read from the database.
//
// The confirmation card used to show only what the model wrote ("Delete task:
// Dentist") next to an id the user cannot read. If the two ever disagree, the
// user approves the wrong thing. So the card shows these names instead: they
// come from the rows the ids point at, and only from rows the user owns.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import {
  DELETABLE,
  DELETE_TOOL_TARGETS,
  isDeletableEntity,
  type DeletableEntity,
} from "@/lib/ai/deletable";
import { displayValue, recordLabel } from "@/lib/records/label";

/** Longest list of names one card shows. */
export const MAX_APPROVAL_RECORDS = 10;

type Reference = {
  entity: DeletableEntity;
  ids: string[];
  /** A delete must find live rows; restore and purge must find deleted ones. */
  state: "live" | "deleted";
  /** Every id has to exist (a transfer needs both wallets), not just one. */
  requireAll?: boolean;
};

export type ApprovalTarget = {
  /** False when the call names a row that is missing or is not the user's. */
  found: boolean;
  /** Names of the records it acts on, in the order the call gave them. */
  records: string[];
};

function idsOf(...values: unknown[]): string[] {
  return values.flat().filter((value): value is string => typeof value === "string" && value !== "");
}

function referenceFor(toolName: string, args: Record<string, unknown>): Reference | null {
  const target = Object.hasOwn(DELETE_TOOL_TARGETS, toolName) ? DELETE_TOOL_TARGETS[toolName] : null;
  if (target) {
    return {
      entity: target.ownershipEntity ?? target.entity,
      ids: idsOf(args[target.idArg]),
      state: "live",
    };
  }
  switch (toolName) {
    case "restore_record":
    case "purge_record":
      return isDeletableEntity(args.entity)
        ? { entity: args.entity, ids: idsOf(args.id), state: "deleted" }
        : null;
    case "bulk_delete_records":
      return isDeletableEntity(args.entity)
        ? { entity: args.entity, ids: idsOf(args.ids), state: "live" }
        : null;
    case "bulk_complete_tasks":
    case "bulk_update_task_priority":
      return { entity: "task", ids: idsOf(args.task_ids), state: "live" };
    case "update_transaction":
      return { entity: "transaction", ids: idsOf(args.transaction_id), state: "live" };
    case "update_debt":
      return { entity: "debt", ids: idsOf(args.debt_id), state: "live" };
    case "create_transfer":
      return {
        entity: "payment_method",
        ids: idsOf(args.from_payment_method_id, args.to_payment_method_id),
        state: "live",
        requireAll: true,
      };
    case "create_adjustment":
    case "log_expense":
    case "log_income":
      return { entity: "payment_method", ids: idsOf(args.payment_method_id), state: "live" };
    default:
      return null;
  }
}

export async function findApprovalTarget(
  supabase: SupabaseClient<Database>,
  toolName: string,
  args: Record<string, unknown>,
  userId: string,
): Promise<ApprovalTarget> {
  const reference = referenceFor(toolName, args);
  // Nothing to look up: the tool creates something, or its own schema rejects it.
  if (!reference || reference.ids.length === 0) return { found: true, records: [] };

  const { data, error } = await supabase
    .from(DELETABLE[reference.entity].table)
    .select("*")
    .eq("user_id", userId)
    .in("id", reference.ids);
  if (error) return { found: false, records: [] };

  const wanted: unknown[] = [];
  const rows: readonly unknown[] = data ?? [];
  for (const id of new Set(reference.ids)) {
    const row = rows.find((candidate) => displayValue(candidate, "id") === id);
    if (!row) continue;
    const isDeleted = displayValue(row, "deleted_at") !== null;
    if (isDeleted === (reference.state === "deleted")) wanted.push(row);
  }

  const found = reference.requireAll
    ? wanted.length === new Set(reference.ids).size
    : wanted.length > 0;
  const names = wanted.map((row) => recordLabel(reference.entity, row));
  const hidden = names.length - MAX_APPROVAL_RECORDS;
  return {
    found,
    records: hidden > 0 ? [...names.slice(0, MAX_APPROVAL_RECORDS), `and ${hidden} more`] : names,
  };
}
