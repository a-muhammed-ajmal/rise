import { describe, it, expect } from "vitest";
import { DELETABLE_ENTITIES } from "@/lib/ai/deletable";
import { displayValue, recordLabel } from "../label";

describe("recordLabel", () => {
  it("uses the display column", () => {
    expect(recordLabel("task", { title: "Ship it" })).toBe("Ship it");
    expect(recordLabel("payment_method", { name: "ADCB" })).toBe("ADCB");
  });

  it("describes money records with their amount", () => {
    expect(recordLabel("transaction", { description: "Lunch", amount: 45, date: "2027-01-01" })).toMatch(
      /^Lunch · .*45\.00 · 01\/01\/2027$/,
    );
    expect(recordLabel("transaction", { description: null, category: "Food", amount: 5 })).toMatch(/^Food · /);
    expect(recordLabel("debt", { creditor: "Ahmed", amount: 50 })).toMatch(/^Ahmed · .*50\.00$/);
    expect(recordLabel("budget", { category: "Food", amount: 900 })).toMatch(/^Food · .*900\.00$/);
  });

  it("writes dates the way the app does", () => {
    expect(recordLabel("journal_entry", { date: "2026-12-31" })).toBe("31/12/2026");
    expect(recordLabel("habit_log", { logged_date: "2026-12-31" })).toBe("31/12/2026");
    expect(recordLabel("interaction", { type: "phone_call", date: "2026-12-31" })).toBe("Phone call · 31/12/2026");
    expect(recordLabel("focus_session", { started_at: "2026-12-31T08:00:00Z" })).toMatch(/31\/12\/2026.*12:00/);
  });

  it("always answers with words, even for an empty row", () => {
    for (const entity of DELETABLE_ENTITIES) {
      if (entity === "transaction") continue;
      expect(recordLabel(entity, {}), entity).toMatch(/[a-z]/i);
    }
  });
});

describe("displayValue", () => {
  it("reads own values only", () => {
    expect(displayValue({ a: 1 }, "a")).toBe("1");
    expect(displayValue({ a: null }, "a")).toBeNull();
    expect(displayValue({}, "toString")).toBeNull();
    expect(displayValue(null, "a")).toBeNull();
  });
});
