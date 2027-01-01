import type { SupabaseClient } from "@supabase/supabase-js";
import type { DeletableEntity } from "@/lib/ai/deletable";
import { recordLabel } from "@/lib/records/label";
import type { Database } from "@/lib/types/database";

// Search across the whole app. The search box (Ctrl/Cmd + K) and the assistant's
// search_data tool both use it, so they always find the same things.

export const SEARCH_KINDS = [
  "task",
  "project",
  "contact",
  "note",
  "goal",
  "transaction",
  "debt",
  "habit",
  "link",
  "document",
  "journal_entry",
] as const satisfies readonly DeletableEntity[];

export type SearchKind = (typeof SEARCH_KINDS)[number];

export type SearchHit = {
  kind: SearchKind;
  id: string;
  title: string;
  /** Second line: what helps to tell two similar records apart. */
  detail: string | null;
  /** True when the words are in the title, not only in the text. */
  inTitle: boolean;
};

export const MIN_SEARCH_LENGTH = 2;
const MAX_SEARCH_WORDS = 6;
const MAX_SEARCH_LENGTH = 100;

/** The words to look for. Every one has to be found, in any order. */
export function searchWords(text: string): string[] {
  return text
    .slice(0, MAX_SEARCH_LENGTH)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_SEARCH_WORDS);
}

/** LIKE reads % and _ as wildcards; this makes them ordinary characters. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&");
}

/**
 * A PostgREST `or` filter that finds `word` in any of `columns`.
 *
 * Two layers of escaping, both needed: LIKE reads % and _ as wildcards, and
 * PostgREST ends an unquoted value at a comma or a bracket. Without them "50%"
 * matches everything and "Smith, John" is a malformed request.
 */
export function containsFilter(columns: readonly string[], word: string): string {
  const pattern = `%${escapeLike(word)}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
  return columns.map((column) => `${column}.ilike.${quoted}`).join(",");
}

const COLUMNS = {
  task: ["title", "description"],
  project: ["name", "description"],
  contact: ["name", "company", "email", "phone", "notes"],
  note: ["title", "content"],
  goal: ["title", "description"],
  transaction: ["description", "category"],
  debt: ["creditor", "description"],
  habit: ["name", "description"],
  link: ["title", "url", "description"],
  document: ["name", "notes"],
  journal_entry: ["content"],
} as const satisfies Record<SearchKind, readonly string[]>;

/**
 * Runs one kind's search. Written out per table, not built from a name, so the
 * selected columns keep their types. `userId` is always filtered: the MCP path
 * uses a service-role client that Row Level Security does not limit.
 */
function searchKind(supabase: SupabaseClient<Database>, kind: SearchKind, userId: string) {
  switch (kind) {
    case "task":
      return supabase
        .from("tasks")
        .select("id, title, description, status, priority, due_date")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
    case "project":
      return supabase
        .from("projects")
        .select("id, name, description, status")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
    case "contact":
      return supabase
        .from("contacts")
        .select("id, name, company, email, phone, type")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("name");
    case "note":
      return supabase
        .from("notes")
        .select("id, title, content")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
    case "goal":
      return supabase
        .from("goals")
        .select("id, title, description, progress, status")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false });
    case "transaction":
      return supabase
        .from("transactions")
        .select("id, type, amount, category, description, date")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("date", { ascending: false });
    case "debt":
      return supabase
        .from("debts")
        .select("id, creditor, type, amount, description, due_date, paid_at")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
    case "habit":
      return supabase
        .from("habits")
        .select("id, name, description, active")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("name");
    case "link":
      return supabase
        .from("links")
        .select("id, title, url, description")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
    case "document":
      return supabase
        .from("documents")
        .select("id, name, file_type, notes")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
    case "journal_entry":
      return supabase
        .from("journal_entries")
        .select("id, date, content, mood")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("date", { ascending: false });
  }
}

/** Live records of one kind that contain every word, newest or A–Z first. */
export async function findRecords(
  supabase: SupabaseClient<Database>,
  kind: SearchKind,
  options: { text: string; userId: string; limit: number },
): Promise<readonly { id: string }[]> {
  let query = searchKind(supabase, kind, options.userId);
  for (const word of searchWords(options.text)) query = query.or(containsFilter(COLUMNS[kind], word));
  const { data, error } = await query.limit(options.limit);
  if (error) throw new Error(error.message);
  return data ?? [];
}

const TEXT_COLUMNS = ["company", "email", "url", "content", "description", "notes", "phone"] as const;
const DETAIL_LENGTH = 90;

/** The piece of a record's text around the first word found, on one line. */
function detailOf(record: object, words: readonly string[]): string | null {
  const texts = new Map<string, string>(
    Object.entries(record).flatMap(([key, value]) =>
      typeof value === "string" && value.trim() ? [[key, value.replace(/\s+/g, " ").trim()]] : [],
    ),
  );
  let fallback: string | null = null;
  for (const column of TEXT_COLUMNS) {
    const text = texts.get(column);
    if (!text) continue;
    fallback ??= text.slice(0, DETAIL_LENGTH);
    const at = words
      .map((word) => text.toLowerCase().indexOf(word.toLowerCase()))
      .filter((index) => index >= 0)
      .sort((a, b) => a - b)[0];
    if (at === undefined) continue;
    const from = at > 30 ? text.indexOf(" ", at - 30) + 1 : 0;
    const piece = text.slice(from, from + DETAIL_LENGTH);
    return `${from > 0 ? "…" : ""}${piece}${from + DETAIL_LENGTH < text.length ? "…" : ""}`;
  }
  return fallback;
}

/** Everything that matches, best first: title matches, then the order of kinds. */
export async function searchEverything(
  supabase: SupabaseClient<Database>,
  options: {
    text: string;
    userId: string;
    kinds?: readonly SearchKind[];
    perKind?: number;
  },
): Promise<SearchHit[]> {
  const words = searchWords(options.text);
  if (words.join("").length < MIN_SEARCH_LENGTH) return [];

  const found = await Promise.all(
    (options.kinds ?? SEARCH_KINDS).map(async (kind) => {
      const records = await findRecords(supabase, kind, {
        text: options.text,
        userId: options.userId,
        limit: options.perKind ?? 5,
      });
      return records.map((record): SearchHit => {
        const title = recordLabel(kind, record);
        const lowerTitle = title.toLowerCase();
        return {
          kind,
          id: record.id,
          title,
          detail: detailOf(record, words),
          inTitle: words.every((word) => lowerTitle.includes(word.toLowerCase())),
        };
      });
    }),
  );
  // sort() is stable, so records keep the order of their kind within each half.
  return found.flat().sort((a, b) => Number(b.inTitle) - Number(a.inTitle));
}
