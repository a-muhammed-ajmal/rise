// What to call a record of any kind, in words a person recognises. Shared by the
// recycle bin, search, the assistant's approval card and the AI tool messages,
// so the same row never has two names.
import { DELETABLE, type DeletableEntity } from "@/lib/ai/deletable";
import { formatAED, formatDate, formatDateTime } from "@/lib/format";

/**
 * Reads one column off a row whose exact type is not known statically.
 *
 * Callers pick their table at runtime, so the row is a union of 19 Row types and
 * `row[column]` will not typecheck. Object.entries keeps this honest without a
 * type assertion (banned — see CLAUDE.md).
 */
export function displayValue(row: unknown, column: string): string | null {
  if (!row || typeof row !== "object") return null;
  for (const [key, value] of Object.entries(row)) {
    if (key !== column) continue;
    if (value === null || value === undefined) return null;
    return typeof value === "string" ? value : String(value);
  }
  return null;
}

function joined(...parts: (string | null | undefined)[]): string {
  return parts.filter((part): part is string => Boolean(part?.trim())).join(" · ");
}

function money(row: unknown): string | null {
  const amount = Number(displayValue(row, "amount"));
  return Number.isFinite(amount) ? formatAED(amount) : null;
}

/** "Lunch · AED 45.00 · 01/01/2027", "Ship it", "Journal for 31/12/2026" */
export function recordLabel(entity: DeletableEntity, row: unknown): string {
  const meta = DELETABLE[entity];
  const value = displayValue(row, meta.display);
  switch (entity) {
    case "transaction": {
      const date = displayValue(row, "date");
      return joined(value || displayValue(row, "category"), money(row), date && formatDate(date));
    }
    case "debt":
    case "budget":
      return joined(value, money(row)) || meta.label;
    case "habit_log":
    case "journal_entry":
      return value ? formatDate(value) : meta.label;
    case "focus_session":
      return value ? formatDateTime(value) : meta.label;
    case "interaction":
    case "review": {
      const date = displayValue(row, "date") ?? displayValue(row, "created_at");
      const kind = value ? value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ") : null;
      return joined(kind, date && formatDate(date)) || meta.label;
    }
    default:
      return value?.trim() || `Untitled ${meta.label.toLowerCase()}`;
  }
}
