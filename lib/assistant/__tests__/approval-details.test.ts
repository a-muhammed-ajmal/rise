import { describe, expect, it } from "vitest";
import { APPROVAL_TITLES, approvalDetails } from "../approval-details";
import type { PendingApproval } from "../stream";
import { APPROVAL_TOOL_NAMES } from "@/lib/ai/tools";

const ID = "0b9f4c1e-8a4b-4f6e-9d55-3c1f5b7a9e20";

function approval(
  name: string,
  input: Record<string, unknown>,
  records: string[] = [],
): PendingApproval {
  return { tool: { id: "call-1", name, input }, token: "token", records };
}

describe("approvalDetails", () => {
  it("has a title for every tool that asks for approval", () => {
    const gated = [...APPROVAL_TOOL_NAMES, "log_expense", "log_income"].flatMap((name) => name ?? []);
    expect(gated.filter((name) => !Object.hasOwn(APPROVAL_TITLES, name))).toEqual([]);
    expect(Object.keys(APPROVAL_TITLES).filter((name) => !gated.includes(name))).toEqual([]);
  });

  it("names the record from the database, not the one the model wrote", () => {
    expect(
      approvalDetails(
        approval("delete_task", { task_id: ID, task_title: "Buy milk" }, ["Renew passport"]),
      ),
    ).toEqual({ title: "Delete task", records: ["Renew passport"], changes: [] });
  });

  it("shows what changes in the app's own formats, without ids or flags", () => {
    const { changes } = approvalDetails(
      approval(
        "update_transaction",
        {
          transaction_id: ID,
          summary: "Lunch",
          amount: 1250.5,
          date: "2026-06-23",
          tags: ["work", "client"],
          description: "",
          confirm: true,
        },
        ["Lunch"],
      ),
    );
    expect(changes).toEqual([
      { label: "Amount", value: expect.stringMatching(/AED\s?1,250\.50/) },
      { label: "Date", value: "23/06/2026" },
      { label: "Tags", value: "work, client" },
    ]);
  });

  it("keeps the model's own words when there is no record to name", () => {
    expect(
      approvalDetails(approval("forget_user_fact", { key: "gym", fact_summary: "Trains at 6 AM" })),
    ).toEqual({
      title: "Forget a stored fact",
      records: [],
      changes: [
        { label: "Key", value: "gym" },
        { label: "Fact summary", value: "Trains at 6 AM" },
      ],
    });
  });

  it("shows a transfer as from → to", () => {
    const { records } = approvalDetails(
      approval("create_transfer", { amount: 100 }, ["Cash", "Emirates NBD"]),
    );
    expect(records).toEqual(["Cash → Emirates NBD"]);
  });

  it("names the kind of record and answers yes or no", () => {
    expect(
      approvalDetails(approval("purge_record", { entity: "payment_method", id: ID }, ["Cash"])).changes,
    ).toEqual([{ label: "Entity", value: expect.stringMatching(/wallet/i) }]);
    expect(
      approvalDetails(approval("update_debt", { type: "owed_to_me", mark_paid: true }, ["Ali"])).changes,
    ).toEqual([
      { label: "Type", value: "Owed to me" },
      { label: "Mark paid", value: "Yes" },
    ]);
  });

  it("still reads well for a tool it does not know", () => {
    expect(approvalDetails(approval("archive_everything", {})).title).toBe("Archive everything");
  });
});
