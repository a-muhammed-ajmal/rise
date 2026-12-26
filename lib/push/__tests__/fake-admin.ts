// An in-memory stand-in for the service-role client. It applies the filters it
// is given, so a test fails when a query forgets user_id or deleted_at instead
// of only when a call is missing, and it enforces the claim's unique index.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

export type Row = Record<string, unknown>;
type Result = {
  data: unknown;
  error: { code?: string; message: string } | null;
};
type Filter = (row: Row) => boolean;

const comparable = (value: unknown): string => String(value);

function parseOr(expression: string): Filter {
  // Only the two shapes dispatch.ts writes: a.op.value and and(a.op.value,…).
  const parts = expression.match(/and\([^)]*\)|[^,]+/g) ?? [];
  const single = (text: string): Filter => {
    const [column, op, ...rest] = text.split(".");
    const value = rest.join(".");
    if (op === "eq") return (row) => comparable(row[column]) === value;
    if (op === "lt") {
      return (row) => row[column] !== null && comparable(row[column]) < value;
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
  /** Tables whose next query fails, once per entry. */
  readonly failNext: string[] = [];
  /** Which tables were read or written, in order. */
  readonly calls: string[] = [];
  private nextId = 1;

  constructor(tables: Record<string, Row[]> = {}) {
    this.tables = tables;
  }

  get client(): SupabaseClient<Database> {
    return this as never;
  }

  rows(table: string): Row[] {
    this.tables[table] ??= [];
    return this.tables[table];
  }

  from(table: string) {
    this.calls.push(table);
    const filters: Filter[] = [];
    let action: "select" | "insert" | "update" | "delete" = "select";
    let values: Row = {};

    const run = (): Result => {
      const failing = this.failNext.indexOf(table);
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
      const matches = rows.filter((row) => filters.every((f) => f(row)));
      if (action === "update") {
        for (const row of matches) Object.assign(row, values);
      }
      if (action === "delete") {
        this.tables[table] = rows.filter((row) => !matches.includes(row));
      }
      return { data: matches, error: null };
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
      delete: () => {
        action = "delete";
        return query;
      },
      eq: (column: string, value: unknown) => add((r) => r[column] === value),
      neq: (column: string, value: unknown) => add((r) => r[column] !== value),
      is: (column: string, value: null) => add((r) => (r[column] ?? null) === value),
      in: (column: string, list: unknown[]) => add((r) => list.includes(r[column])),
      gte: (column: string, value: string) =>
        add((r) => r[column] != null && comparable(r[column]) >= value),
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
