import { describe, it, expect, beforeEach } from "vitest";
import { FakeAdmin } from "@/lib/push/__tests__/fake-admin";
import { MAX_APPROVAL_RECORDS, findApprovalTarget } from "../approval-target";

const ME = "user-1";
const base = { user_id: ME, deleted_at: null };
let db: FakeAdmin;

beforeEach(() => {
  db = new FakeAdmin({
    tasks: [
      { ...base, id: "t1", title: "Call the bank" },
      { ...base, id: "t2", title: "Renew visa" },
      { ...base, id: "t3", title: "Binned", deleted_at: "2026-12-01T00:00:00Z" },
      { ...base, id: "t4", title: "Not mine", user_id: "user-2" },
    ],
    habits: [{ ...base, id: "h1", name: "Gym" }],
    payment_methods: [
      { ...base, id: "w1", name: "Cash" },
      { ...base, id: "w2", name: "ADCB" },
      { ...base, id: "w3", name: "Closed", deleted_at: "2026-12-01T00:00:00Z" },
    ],
    transactions: [
      { ...base, id: "x1", description: "Lunch", category: "Food", amount: 45, date: "2027-01-01" },
    ],
  });
});

const find = (tool: string, args: Record<string, unknown>) =>
  findApprovalTarget(db.client, tool, args, ME);

describe("findApprovalTarget", () => {
  it("names the row the id points at, not what the model called it", async () => {
    expect(await find("delete_task", { task_id: "t1", task_title: "Renew visa" })).toEqual({
      found: true,
      records: ["Call the bank"],
    });
  });

  it.each([
    ["another user's row", "t4"],
    ["a row already in the recycle bin", "t3"],
    ["an unknown id", "nope"],
  ])("refuses to delete %s", async (_case, id) => {
    expect(await find("delete_task", { task_id: id })).toEqual({ found: false, records: [] });
  });

  it("checks the parent habit for delete_habit_log", async () => {
    expect((await find("delete_habit_log", { habit_id: "h1" })).records).toEqual(["Gym"]);
  });

  it("finds only deleted rows for restore and purge", async () => {
    expect((await find("purge_record", { entity: "task", id: "t3" })).records).toEqual(["Binned"]);
    expect((await find("restore_record", { entity: "task", id: "t1" })).found).toBe(false);
  });

  it("lists every task of a bulk action and skips what is not the user's", async () => {
    expect(await find("bulk_complete_tasks", { task_ids: ["t2", "t1", "t4"] })).toEqual({
      found: true,
      records: ["Renew visa", "Call the bank"],
    });
    expect((await find("bulk_delete_records", { entity: "task", ids: ["t1"] })).records).toEqual([
      "Call the bank",
    ]);
  });

  it("shortens a long list", async () => {
    const ids = Array.from({ length: MAX_APPROVAL_RECORDS + 3 }, (_, i) => `n${i}`);
    db.tables.tasks = ids.map((id) => ({ ...base, id, title: id }));
    const { records } = await find("bulk_update_task_priority", { task_ids: ids });
    expect(records).toHaveLength(MAX_APPROVAL_RECORDS + 1);
    expect(records.at(-1)).toBe("and 3 more");
  });

  it("needs both wallets for a transfer, in the order given", async () => {
    expect(
      (await find("create_transfer", { from_payment_method_id: "w2", to_payment_method_id: "w1" })).records,
    ).toEqual(["ADCB", "Cash"]);
    expect(
      (await find("create_transfer", { from_payment_method_id: "w2", to_payment_method_id: "w3" })).found,
    ).toBe(false);
  });

  it("names the wallet of an expense and allows one without a wallet", async () => {
    expect((await find("log_expense", { payment_method_id: "w1" })).records).toEqual(["Cash"]);
    expect(await find("log_expense", { amount: 900 })).toEqual({ found: true, records: [] });
  });

  it("shows the amount and date of a transaction", async () => {
    const { records } = await find("update_transaction", { transaction_id: "x1" });
    expect(records[0]).toMatch(/^Lunch · .*45\.00 · 01\/01\/2027$/);
  });

  it("leaves tools without a target, and malformed input, to their own checks", async () => {
    for (const [tool, args] of [
      ["forget_user_fact", { key: "city" }],
      ["create_task", { title: "x" }],
      ["delete_task", {}],
      ["delete_task", { task_id: 7 }],
      ["purge_record", { entity: "toString", id: "t1" }],
      ["bulk_delete_records", { entity: "nope", ids: ["t1"] }],
      ["toString", {}],
    ] as const) {
      expect(await find(tool, args)).toEqual({ found: true, records: [] });
    }
    expect(db.calls).toEqual([]);
  });

  it("does not show a card when the lookup fails", async () => {
    db.broken.add("debts");
    expect(await find("update_debt", { debt_id: "d1" })).toEqual({ found: false, records: [] });
  });
});
