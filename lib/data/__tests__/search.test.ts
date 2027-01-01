import { describe, expect, it } from "vitest";
import { FakeAdmin } from "@/lib/push/__tests__/fake-admin";
import {
  containsFilter,
  escapeLike,
  findRecords,
  SEARCH_KINDS,
  searchEverything,
  searchWords,
} from "../search";

const ME = "user-1";
const row = (fields: Record<string, unknown>) => ({
  user_id: ME,
  deleted_at: null,
  updated_at: "2027-01-01T00:00:00Z",
  created_at: "2027-01-01T00:00:00Z",
  ...fields,
});

function admin(tables: ConstructorParameters<typeof FakeAdmin>[0]) {
  return new FakeAdmin(tables);
}

describe("searchWords", () => {
  it("splits on spaces and keeps at most six words", () => {
    expect(searchWords("  call   Ahmed ")).toEqual(["call", "Ahmed"]);
    expect(searchWords("a b c d e f g h")).toHaveLength(6);
    expect(searchWords("   ")).toEqual([]);
  });
});

describe("containsFilter", () => {
  it("makes wildcards, quotes and commas ordinary characters", () => {
    expect(escapeLike("50%_\\")).toBe("50\\%\\_\\\\");
    expect(containsFilter(["a", "b"], "x,y")).toBe('a.ilike."%x,y%",b.ilike."%x,y%"');
    expect(containsFilter(["a"], "50%")).toBe('a.ilike."%50\\\\%%"');
    expect(containsFilter(["a"], 'say "hi"')).toBe('a.ilike."%say \\"hi\\"%"');
  });
});

describe("findRecords", () => {
  it("needs every word, in any column and any order", async () => {
    const db = admin({
      contacts: [
        row({ id: "1", name: "Ahmed Ali", company: "Nova Trading" }),
        row({ id: "2", name: "Ahmed Khan", company: "Blue" }),
      ],
    });
    const find = (text: string) => findRecords(db.client, "contact", { text, userId: ME, limit: 5 });
    expect(await find("nova ahmed")).toEqual([expect.objectContaining({ id: "1" })]);
    expect(await find("ahmed")).toHaveLength(2);
    expect(await find("%")).toHaveLength(0);
  });

  it("never returns deleted records or another user's", async () => {
    const db = admin({
      notes: [
        row({ id: "1", title: "Plan", content: "" }),
        row({ id: "2", title: "Plan", content: "", deleted_at: "2027-01-01T00:00:00Z" }),
        row({ id: "3", title: "Plan", content: "", user_id: "someone-else" }),
      ],
    });
    const found = await findRecords(db.client, "note", { text: "plan", userId: ME, limit: 5 });
    expect(found.map(({ id }) => id)).toEqual(["1"]);
  });

  it("throws when the database cannot answer", async () => {
    const db = admin({});
    db.broken.add("tasks");
    await expect(findRecords(db.client, "task", { text: "x", userId: ME, limit: 5 })).rejects.toThrow(
      "tasks is unavailable",
    );
  });
});

describe("searchEverything", () => {
  it("looks in every kind of record", async () => {
    const db = admin({});
    await searchEverything(db.client, { text: "rent", userId: ME });
    expect(new Set(db.calls).size).toBe(SEARCH_KINDS.length);
  });

  it("puts title matches first and shows the text around a match", async () => {
    const filler = "Long opening words about something else entirely, ".repeat(3);
    const db = admin({
      tasks: [row({ id: "t", title: "Call the bank", description: `${filler}then ask about rent today` })],
      notes: [row({ id: "n", title: "Rent contract", content: "Signed\n\nin March" })],
      transactions: [
        row({ id: "x", type: "expense", amount: 4500, category: "Rent", description: null, date: "2027-01-01" }),
      ],
    });
    const hits = await searchEverything(db.client, { text: "rent", userId: ME });
    expect(hits.map(({ id }) => id)).toEqual(["n", "x", "t"]);
    expect(hits[0]).toMatchObject({ kind: "note", title: "Rent contract", detail: "Signed in March" });
    expect(hits[1].title).toContain("4,500.00");
    expect(hits[2].detail).toMatch(/^….*rent today$/);
  });

  it("does not ask the database for a single letter", async () => {
    const db = admin({});
    expect(await searchEverything(db.client, { text: "r", userId: ME })).toEqual([]);
    expect(db.calls).toEqual([]);
  });

  it("can be limited to some kinds", async () => {
    const db = admin({});
    await searchEverything(db.client, { text: "rent", userId: ME, kinds: ["task"] });
    expect(db.calls).toEqual(["tasks"]);
  });
});
