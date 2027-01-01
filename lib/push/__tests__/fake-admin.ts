// An in-memory stand-in for the Supabase client. It applies the filters it
// is given, so a test fails when a query forgets user_id or deleted_at instead
// of only when a call is missing, and it enforces the claim's unique index.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

export type Row = Record<string, unknown>;
type Result = {
  data: unknown;
  error: { code?: string; message: string } | null;
  count?: number;
};
type Filter = (row: Row) => boolean;

const comparable = (value: unknown): string => String(value);
// Postgres compares instants, whatever offset each one is written with.
const atLeast = (value: unknown, bound: string): boolean =>
  bound.includes("T")
    ? Date.parse(comparable(value)) >= Date.parse(bound)
    : comparable(value) >= bound;

/** LIKE, any case: % and _ are wildcards unless a backslash stands before them. */
function ilike(column: string, pattern: string): Filter {
  const source = pattern.replace(/\\(.)|[%_]|[.*+?^${}()|[\]]/g, (match, escaped?: string) => {
    if (escaped) return escaped.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (match === "%") return ".*";
    return match === "_" ? "." : `\\${match}`;
  });
  const expression = new RegExp(`^${source}$`, "is");
  return (row) => row[column] != null && expression.test(comparable(row[column]));
}

function parseOr(expression: string): Filter {
  // Only the shapes the app writes: a.op.value and and(a.op.value,…).
  const parts =
    expression.match(/and\([^)]*\)|\w+\.ilike\."(?:\\.|[^"\\])*"|[^,]+/g) ?? [];
  const single = (text: string): Filter => {
    const contains = /^(\w+)\.ilike\."(.*)"$/.exec(text);
    if (contains) return ilike(contains[1], contains[2].replace(/\\(.)/g, "$1"));
    const [column, op, ...rest] = text.split(".");
    const value = rest.join(".");
    if (op === "eq") return (row) => comparable(row[column]) === value;
    if (op === "lt") {
      return (row) => row[column] !== null && !atLeast(row[column], value);
    }
    if (text.endsWith(".is.null")) {
      const column = text.slice(0, -".is.null".length);
      return (row) => row[column] === null;
    }
    throw new Error(`Unsupported filter: ${text}`);
  };
  const filters = parts.map((part): Filter => {
    if (!part.startsWith("and(")) return single(part);
    const all = part.slice(4, -1).split(",").map(single);
    return (row) => all.every((filter) => filter(row));
  });
  return (row) => filters.some((filter) => filter(row));
}

export class FakeAdmin {
  readonly tables: Record<string, Row[]>;
  /** Tables whose every query fails. */
  readonly broken = new Set<string>();
  /** Tables whose next query fails, once per entry: "tasks" or "tasks:update". */
  readonly failNext: string[] = [];
  /** Which tables were read or written, in order. */
  readonly calls: string[] = [];
  private nextId = 1;
  private lastStamp = 0;

  constructor(tables: Record<string, Row[]> = {}) {
    this.tables = tables;
  }

  get client(): SupabaseClient<Database> {
    return this as never;
  }

  /** now() of a new transaction: later than the last one, on a frozen clock too. */
  private stamp(): string {
    this.lastStamp = Math.max(Date.now(), this.lastStamp + 1);
    return new Date(this.lastStamp).toISOString();
  }

  rows(table: string): Row[] {
    this.tables[table] ??= [];
    return this.tables[table];
  }

  from(table: string) {
    this.calls.push(table);
    const filters: Filter[] = [];
    let action: "select" | "insert" | "upsert" | "update" | "delete" = "select";
    let values: Row = {};
    let newRows: Row[] = [];
    let [skip, max] = [0, Infinity];
    const orders: { column: string; ascending: boolean }[] = [];
    const inOrder = (a: Row, b: Row): number => {
      for (const { column, ascending } of orders) {
        const [x, y] = [comparable(a[column]), comparable(b[column])];
        if (x !== y) return x < y === ascending ? -1 : 1;
      }
      return 0;
    };

    const run = (): Result => {
      const failing = this.failNext.findIndex(
        (entry) => entry === table || entry === `${table}:${action}`,
      );
      if (failing >= 0) this.failNext.splice(failing, 1);
      if (failing >= 0 || this.broken.has(table)) {
        return { data: null, error: { message: `${table} is unavailable` } };
      }
      const rows = this.rows(table);
      if (action === "insert") {
        const row = { entity_id: null, ...values, id: `row-${this.nextId++}` };
        if (table === "push_notification_log" && rows.some((r) => sameClaim(r, row))) {
          return { data: null, error: { code: "23505", message: "duplicate key" } };
        }
        rows.push(row);
        return { data: [row], error: null };
      }
      if (action === "upsert") {
        // ON CONFLICT (id) DO NOTHING: only the rows that went in come back.
        const now = this.stamp();
        const inserted = newRows
          .filter((row) => !rows.some((r) => r.id === row.id))
          .map((row): Row => ({ created_at: now, updated_at: now, ...row }));
        rows.push(...inserted);
        return { data: inserted, error: null };
      }
      const matches = rows.filter((row) => filters.every((f) => f(row)));
      if (action === "update") {
        // Like the tasks_updated_at trigger.
        const now = this.stamp();
        for (const row of matches) {
          Object.assign(row, "updated_at" in row && { updated_at: now }, values);
        }
      }
      if (action === "delete") {
        this.tables[table] = rows.filter((row) => !matches.includes(row));
      }
      const page = matches.sort(inOrder).slice(skip, skip + max);
      return { data: page, error: null, count: matches.length };
    };
    const first = (): Result => {
      const { data, error } = run();
      return { data: Array.isArray(data) ? (data[0] ?? null) : null, error };
    };

    const query = {
      select: () => query,
      insert: (row: Row) => {
        action = "insert";
        values = row;
        return query;
      },
      update: (row: Row) => {
        action = "update";
        values = row;
        return query;
      },
      upsert: (
        list: Row[],
        options: { onConflict: string; ignoreDuplicates: boolean },
      ) => {
        if (options.onConflict !== "id" || !options.ignoreDuplicates) {
          throw new Error("Only ON CONFLICT (id) DO NOTHING is supported");
        }
        action = "upsert";
        newRows = list;
        return query;
      },
      delete: () => {
        action = "delete";
        return query;
      },
      order: (column: string, { ascending = true } = {}) => {
        orders.push({ column, ascending });
        return query;
      },
      limit: (count: number) => {
        max = count;
        return query;
      },
      range: (from: number, to: number) => {
        [skip, max] = [from, to - from + 1];
        return query;
      },
      eq: (column: string, value: unknown) => add((r) => r[column] === value),
      neq: (column: string, value: unknown) => add((r) => r[column] !== value),
      is: (column: string, value: null) => add((r) => (r[column] ?? null) === value),
      not: (column: string, op: "is", value: null) =>
        add((r) => op === "is" && (r[column] ?? null) !== value),
      in: (column: string, list: unknown[]) => add((r) => list.includes(r[column])),
      gte: (column: string, value: string) =>
        add((r) => r[column] != null && atLeast(r[column], value)),
      lt: (column: string, value: string) =>
        add((r) => r[column] != null && !atLeast(r[column], value)),
      lte: (column: string, value: string) =>
        add((r) => r[column] != null && comparable(r[column]).slice(0, value.length) <= value),
      or: (expression: string) => add(parseOr(expression)),
      single: () => Promise.resolve(first()),
      maybeSingle: () => Promise.resolve(first()),
      then: <T>(resolve: (result: Result) => T) => Promise.resolve(run()).then(resolve),
    };
    const add = (filter: Filter) => {
      filters.push(filter);
      return query;
    };
    return query;
  }
}

function sameClaim(a: Row, b: Row): boolean {
  return ["user_id", "subscription_id", "reminder_type", "entity_id", "dedup_key"].every(
    (column) => (a[column] ?? null) === (b[column] ?? null),
  );
}
