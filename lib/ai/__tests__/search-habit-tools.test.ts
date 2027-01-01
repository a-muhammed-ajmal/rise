import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeTool } from "@/lib/ai/execute-tool";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const ME = "user-1";
let db: FakeAdmin;
const run = (name: string, input: Record<string, unknown>) =>
  executeTool(name, input, { supabase: db.client, userId: ME });
const mine = (fields: Row): Row => ({ user_id: ME, deleted_at: null, active: true, ...fields });

beforeEach(() => {
  db = new FakeAdmin();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("search_data", () => {
  it("finds transactions and projects too, and only the user's own", async () => {
    db.tables.transactions = [
      mine({ id: "x", description: "Rent January", category: "Housing" }),
      mine({ id: "y", description: "Rent", user_id: "someone-else" }),
    ];
    db.tables.projects = [mine({ id: "p", name: "Rent out the flat" })];
    const result = await run("search_data", { query: "rent" });
    expect(result.message).toBe('Found 2 results for "rent"');
    expect(result.data).toMatchObject({ transactions: [{ id: "x" }], projects: [{ id: "p" }], tasks: [] });
  });

  it("says it failed instead of finding nothing", async () => {
    db.broken.add("contacts");
    expect(await run("search_data", { query: "rent" })).toMatchObject({ success: false });
  });
});

describe("log_habit", () => {
  const upsert = vi.fn(async () => ({ error: null }));
  const withHabits = (...names: string[]) => {
    upsert.mockClear();
    db.tables.habits = names.map((name) => mine({ id: `id-${name}`, name }));
    const from = db.from.bind(db);
    vi.spyOn(db, "from").mockImplementation((table) => {
      const query = from(table);
      return Object.assign(query, {
        ilike: (column: string, pattern: string) => query.or(`${column}.ilike."${pattern}"`),
        ...(table === "habit_logs" && { upsert }),
      });
    });
  };

  it("takes the exact name over a longer one that contains it", async () => {
    withHabits("Evening read", "Read", "Read Quran");
    expect(await run("log_habit", { habit_name: "read" })).toMatchObject({ success: true });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ habit_id: "id-Read" }), expect.anything());
  });

  it("asks which one when several match and none exactly", async () => {
    withHabits("Morning walk", "Evening walk");
    const result = await run("log_habit", { habit_name: "walk" });
    expect(result.success).toBe(false);
    expect(result.message).toContain("Evening walk, Morning walk");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("still accepts part of a name when only one matches", async () => {
    withHabits("Morning walk", "Read");
    expect(await run("log_habit", { habit_name: "walk" })).toMatchObject({ success: true });
  });

  it("reports a failed lookup as a failure, not as no such habit", async () => {
    withHabits("Read");
    db.broken.add("habits");
    const result = await run("log_habit", { habit_name: "read" });
    expect(result.success).toBe(false);
    expect(result.message).not.toContain("No habit found");
  });
});

describe("list_habits", () => {
  it("reports a failed read instead of an empty list", async () => {
    db.broken.add("habit_logs");
    expect(await run("list_habits", {})).toMatchObject({ success: false });
  });
});
