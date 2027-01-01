// The words on the approval card. The user decides from this, so it says what
// will happen in plain language instead of showing the raw tool call.
import { DELETABLE, isDeletableEntity } from "@/lib/ai/deletable";
import { formatAED, formatDate } from "@/lib/format";
import type { PendingApproval } from "./stream";

/** One per tool that can ask for approval. */
export const APPROVAL_TITLES: Record<string, string> = {
  purge_record: "Delete for good",
  bulk_delete_records: "Delete several records",
  forget_user_fact: "Forget a stored fact",
  bulk_complete_tasks: "Complete several tasks",
  bulk_update_task_priority: "Change priority on several tasks",
  update_transaction: "Update transaction",
  update_debt: "Update debt",
  create_transfer: "Transfer between wallets",
  create_adjustment: "Adjust wallet balance",
  log_expense: "Log expense",
  log_income: "Log income",
  delete_task: "Delete task",
  delete_project: "Delete project",
  delete_goal: "Delete goal",
  delete_milestone: "Delete milestone",
  delete_habit: "Delete habit",
  delete_habit_log: "Undo habit log",
  delete_focus_session: "Delete focus session",
  delete_transaction: "Delete transaction",
  delete_budget: "Delete budget",
  delete_debt: "Delete debt",
  delete_payment_method: "Delete wallet",
  delete_category: "Delete category",
  delete_contact: "Delete contact",
  delete_interaction: "Delete interaction",
  delete_note: "Delete note",
  delete_document: "Delete document",
  delete_link: "Delete link",
  delete_journal_entry: "Delete journal entry",
  delete_review: "Delete review",
};

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = new Set(["amount", "balance", "deal_value"]);
/** Names the model wrote itself. The ones read from the database replace them. */
const MODEL_WORDS = /(^|_)(summary|name|title|label)$/;

function words(key: string): string {
  const text = key.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function shown(key: string, value: unknown): string | null {
  if (Array.isArray(value)) {
    return value.flatMap((item) => shown(key, item) ?? []).join(", ") || null;
  }
  if (typeof value === "number") return MONEY.has(key) ? formatAED(value) : String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value !== "string" || !value.trim() || UUID.test(value)) return null;
  if (ISO_DATE.test(value)) return formatDate(value);
  if (key === "entity" && isDeletableEntity(value)) return DELETABLE[value].label;
  return key === "type" ? words(value) : value;
}

export type ApprovalDetails = {
  title: string;
  /** What it acts on. */
  records: string[];
  /** What it sets, one line each. */
  changes: { label: string; value: string }[];
};

export function approvalDetails({ tool, records }: PendingApproval): ApprovalDetails {
  const changes = Object.entries(tool.input).flatMap(([key, value]) => {
    if (key === "confirm") return [];
    if (records.length > 0 && MODEL_WORDS.test(key)) return [];
    const text = shown(key, value);
    return text ? [{ label: words(key), value: text }] : [];
  });
  return {
    title: APPROVAL_TITLES[tool.name] ?? words(tool.name),
    records: tool.name === "create_transfer" && records.length === 2 ? [records.join(" → ")] : records,
    changes,
  };
}
