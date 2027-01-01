import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/ai/memory", () => ({
  storeMemory: vi.fn(),
  retrieveMemories: vi.fn().mockResolvedValue([]),
  retrieveUserFacts: vi.fn().mockResolvedValue([]),
}));

import { createClient } from "@/lib/supabase/server";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";
import { executeTool } from "../execute-tool";

const ME = "user-1";
const CASH = "aaaaaaaa-0000-4000-8000-000000000001";
const BANK = "aaaaaaaa-0000-4000-8000-000000000002";
const OTHERS = "aaaaaaaa-0000-4000-8000-000000000003";
const BINNED = "aaaaaaaa-0000-4000-8000-000000000004";
const FOOD = "bbbbbbbb-0000-4000-8000-000000000001";
const OLD_CATEGORY = "bbbbbbbb-0000-4000-8000-000000000002";

const wallet = (id: string, name: string, over: Row = {}): Row => ({
  id, user_id: ME, name, balance: 100, color: null, is_active: true, display_order: 0, deleted_at: null, ...over,
});
const category = (id: string, name: string, over: Row = {}): Row => ({
  id, user_id: ME, name, type: "expense", deleted_at: null, ...over,
});

let db: FakeAdmin;
const run = (tool: string, input: Record<string, unknown> = {}) =>
  executeTool(tool, input, { supabase: db.client, userId: ME });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = new FakeAdmin({
    payment_methods: [
      wallet(CASH, "Cash"),
      wallet(BANK, "Bank", { display_order: 4 }),
      wallet(OTHERS, "Other user", { user_id: "user-2" }),
      wallet(BINNED, "Binned", { deleted_at: "2026-12-01T00:00:00Z" }),
    ],
    categories: [category(FOOD, "Food"), category(OLD_CATEGORY, "Old", { deleted_at: "2026-12-01T00:00:00Z" })],
  });
});

const row = (table: string, id: string) => db.rows(table).find((candidate) => candidate.id === id);

describe("wallet tools", () => {
  it("lists live wallets of this user only", async () => {
    const result = await run("list_payment_methods");
    expect(result.data).toEqual([
      expect.objectContaining({ id: CASH }),
      expect.objectContaining({ id: BANK }),
    ]);
  });

  it("creates a wallet last in the order, at zero", async () => {
    const result = await run("create_payment_method", { name: "  ADCB ", color: "#0C2443", balance: 9000 });
    expect(result).toMatchObject({ success: true });
    expect(db.rows("payment_methods").at(-1)).toMatchObject({
      name: "ADCB", balance: 0, color: "#0C2443", display_order: 5, user_id: ME,
    });
  });

  it("renames and turns off a wallet without touching its balance", async () => {
    const result = await run("update_payment_method", {
      payment_method_id: CASH, name: "Petty cash", is_active: false, balance: 1,
    });
    expect(result.message).toContain("Petty cash");
    expect(row("payment_methods", CASH)).toMatchObject({ name: "Petty cash", is_active: false, balance: 100 });
  });

  it.each([["another user's", OTHERS], ["a deleted", BINNED]])("refuses %s wallet", async (_case, id) => {
    expect(await run("update_payment_method", { payment_method_id: id, name: "X" })).toEqual({
      success: false, message: "Wallet not found",
    });
    // Money must not reach a wallet nobody can see.
    expect(await run("log_expense", { amount: 5, category: "Food", payment_method_id: id })).toMatchObject({
      success: false,
    });
    expect(db.rows("transactions")).toEqual([]);
  });

  it("deletes and restores a wallet", async () => {
    expect(await run("delete_payment_method", { payment_method_id: CASH })).toMatchObject({ success: true });
    expect(row("payment_methods", CASH)?.deleted_at).toBeTruthy();
    expect(await run("restore_record", { entity: "payment_method", id: CASH })).toMatchObject({ success: true });
    expect(row("payment_methods", CASH)?.deleted_at).toBeNull();
  });
});

describe("category tools", () => {
  it("lists, creates, renames and deletes", async () => {
    expect((await run("list_categories", { type: "expense" })).data).toEqual([
      { id: FOOD, name: "Food", type: "expense" },
    ]);
    expect(await run("create_category", { name: "Travel", type: "expense" })).toMatchObject({ success: true });
    expect((await run("update_category", { category_id: FOOD, name: "Groceries" })).message).toContain(
      '"Food" to "Groceries"',
    );
    expect(await run("delete_category", { category_id: FOOD })).toMatchObject({ success: true });
    expect(row("categories", FOOD)?.deleted_at).toBeTruthy();
  });

  it("does not rename a category in the recycle bin", async () => {
    expect(await run("update_category", { category_id: OLD_CATEGORY, name: "X" })).toEqual({
      success: false, message: "Category not found",
    });
  });
});

describe("wallet and category tool failures", () => {
  const calls: [string, Record<string, unknown>][] = [
    ["create_payment_method", { name: "ADCB" }],
    ["update_payment_method", { payment_method_id: CASH, name: "X" }],
    ["create_category", { name: "Travel", type: "income" }],
    ["update_category", { category_id: FOOD, name: "X" }],
  ];

  it.each(calls)("%s needs a signed-in user", async (tool, input) => {
    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser: () => Promise.resolve({ data: { user: null } }) },
    } as never);
    expect(await executeTool(tool, input)).toEqual({ success: false, message: "Not authenticated" });
  });

  it.each(calls)("%s hides the database error", async (tool, input) => {
    const table = tool.includes("category") ? "categories" : "payment_methods";
    db.failNext.push(`${table}:${tool.startsWith("create") ? "insert" : "update"}`);
    expect(await run(tool, input)).toEqual({
      success: false, message: "Something went wrong. Please try again.",
    });
  });

  it.each(calls)("%s explains a name that is taken", async (tool, input) => {
    const real = db.from.bind(db);
    vi.spyOn(db, "from").mockImplementation((table) => {
      const query = real(table);
      const taken = () => Promise.resolve({ data: null, error: { code: "23505", message: "duplicate" } });
      return { ...query, insert: () => ({ ...query, select: () => ({ ...query, single: taken }) }), update: () => {
        const chain = { ...query, eq: () => chain, select: () => chain, single: taken };
        return chain;
      } } as never;
    });
    const result = await run(tool, input);
    expect(result.success).toBe(false);
    expect(result.message).toContain("already exists");
  });

  it.each([
    ["create_payment_method", { name: " " }],
    ["create_payment_method", { name: "A", color: "red" }],
    ["update_payment_method", { payment_method_id: "x" }],
    ["delete_payment_method", {}],
    ["list_categories", { type: "other" }],
    ["create_category", { name: "A" }],
    ["update_category", { category_id: FOOD }],
    ["delete_category", { category_id: 1 }],
  ])("%s rejects %j", async (tool, input) => {
    expect(await run(tool, input)).toEqual({ success: false, message: "Invalid input for this action." });
  });

  it("says when there is nothing to update", async () => {
    expect((await run("update_payment_method", { payment_method_id: CASH })).message).toBe("Nothing to update.");
  });

  it("reports a failed list", async () => {
    db.broken.add("categories");
    db.broken.add("payment_methods");
    expect((await run("list_categories")).success).toBe(false);
    expect((await run("list_payment_methods")).success).toBe(false);
  });
});
