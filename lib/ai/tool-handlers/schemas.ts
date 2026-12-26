// Input schemas shared by more than one tool-handler module. Schemas used by
// a single module live in that module.
import { z } from "zod";
import { DEFAULT_REMINDER_TIME } from "@/lib/format";

export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const taskAreas = [
  "personal",
  "professional",
  "financial",
  "wellness",
  "relationship",
  "vision",
  "legal",
  "default",
] as const;

// ─── New input schemas ────────────────────────────────────────────────────────
export const uuid = z.string().uuid();

export const isoDatetime = z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.Z+\-]+)?$/);

/**
 * A reminder as an unambiguous instant. The model often leaves the offset out
 * ("2026-12-26T15:00:00"), and Postgres reads such a value as UTC — four hours
 * late in Dubai. No offset means Dubai time; a bare date means 9:00 AM there.
 * A value that already names its zone is kept exactly as given.
 */
export const reminderDatetime = isoDatetime.transform((value) => {
  const [date, time] = value.split("T");
  if (!time) return `${date}T${DEFAULT_REMINDER_TIME}:00+04:00`;
  return /(Z|[+-]\d{2}(:?\d{2})?)$/.test(time) ? value : `${value}+04:00`;
});

export const ByIdInput = z.object({ id: uuid });

// Transactions
export const offsetInput = z.number().int().nonnegative().max(10_000).optional();
