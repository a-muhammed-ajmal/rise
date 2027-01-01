import { describe, expect, it, vi } from "vitest";
import { DELETABLE, DELETABLE_ENTITIES } from "@/lib/ai/deletable";
import { FakeAdmin, type Row } from "@/lib/push/__tests__/fake-admin";
import {
  BIN_PAGE_SIZE,
  emptyBin,
  loadRecycleBin,
  purgeFromBin,
  restoreFromBin,
} from "../recycle-bin";

const gone = (id: string, day: number, fields: Row = {}): Row => ({
  id,
  deleted_at: `2027-01-${String(day).padStart(2, "0")}T08:00:00Z`,
  ...fields,
});

const file = (path: string) => ({ name: "a.pdf", type: "application/pdf", storage_path: path });

/** FakeAdmin plus the one Storage call the bin makes. */
function bin(tables: Record<string, Row[]>, storageError: string | null = null) {
  const db = new FakeAdmin(tables);
  const remove = vi.fn(async () => ({
    data: null,
    error: storageError ? { message: storageError } : null,
  }));
  Object.assign(db, { storage: { from: () => ({ remove }) } });
  return { db, remove };
}

describe("loadRecycleBin", () => {
  it("lists deleted records of every kind, newest first, by name", async () => {
    const { db } = bin({
      tasks: [gone("t", 1, { title: "Old task" }), { id: "live", title: "Live", deleted_at: null }],
      payment_methods: [gone("w", 3, { name: "Cash" })],
      notes: [gone("n", 2, { title: "  " })],
    });
    const { items, truncated } = await loadRecycleBin(db.client);
    expect(items.map(({ entity, label }) => [entity, label])).toEqual([
      ["payment_method", "Cash"],
      ["note", "Untitled note"],
      ["task", "Old task"],
    ]);
    expect(truncated).toEqual([]);
    expect(new Set(db.calls)).toEqual(new Set(DELETABLE_ENTITIES.map((e) => DELETABLE[e].table)));
  });

  it("says when there are more than it lists", async () => {
    const { db } = bin({
      tasks: Array.from({ length: BIN_PAGE_SIZE + 1 }, (_, i) => gone(`t${i}`, 1, { title: `T${i}` })),
    });
    const { items, truncated } = await loadRecycleBin(db.client);
    expect(items).toHaveLength(BIN_PAGE_SIZE);
    expect(truncated).toEqual(["task"]);
  });

  it("fails as a whole when one kind cannot be read", async () => {
    const { db } = bin({});
    db.broken.add("goals");
    await expect(loadRecycleBin(db.client)).rejects.toThrow("goals is unavailable");
  });

  it("works before the wallet and category migration has been run", async () => {
    const { db } = bin({ tasks: [gone("t", 1, { title: "Old task" })] });
    const from = db.from.bind(db);
    vi.spyOn(db, "from").mockImplementation((table) => {
      const query = from(table);
      if (table === "categories" || table === "payment_methods") {
        query.then = (resolve) =>
          Promise.resolve({ data: null, error: { code: "42703", message: "no column" } }).then(resolve);
      }
      return query;
    });
    expect((await loadRecycleBin(db.client)).items).toHaveLength(1);
    expect(await emptyBin(db.client)).toBe(1);
  });
});

describe("restoreFromBin", () => {
  it("brings a deleted record back", async () => {
    const { db } = bin({ goals: [gone("g", 1)] });
    expect(await restoreFromBin(db.client, { entity: "goal", id: "g" })).toBe("restored");
    expect(db.rows("goals")[0].deleted_at).toBeNull();
    expect(await restoreFromBin(db.client, { entity: "goal", id: "g" })).toBe("missing");
  });

  it("says when a live wallet has taken the name, and throws for other failures", async () => {
    const { db } = bin({ payment_methods: [gone("w", 1)] });
    const answer = (code: string) => {
      const query = new FakeAdmin().from("payment_methods");
      query.then = (resolve) =>
        Promise.resolve({ data: null, error: { code, message: "refused" } }).then(resolve);
      vi.spyOn(db, "from").mockReturnValue(query);
      return restoreFromBin(db.client, { entity: "payment_method", id: "w" });
    };
    expect(await answer("23505")).toBe("name_taken");
    await expect(answer("57014")).rejects.toThrow("refused");
  });
});

describe("deleting for good", () => {
  it("removes only what is in the bin", async () => {
    const { db } = bin({ notes: [gone("n", 1), { id: "live", deleted_at: null }] });
    expect(await purgeFromBin(db.client, { entity: "note", id: "live" })).toBe(false);
    expect(await purgeFromBin(db.client, { entity: "note", id: "n" })).toBe(true);
    expect(db.rows("notes").map(({ id }) => id)).toEqual(["live"]);
  });

  it("takes a task's attached files with it", async () => {
    const files = [{ name: "a.pdf", type: "application/pdf", storage_path: "user-1/a.pdf" }, null, { name: "b" }];
    const { db, remove } = bin({ tasks: [gone("t", 1, { attachments: files })] });
    expect(await purgeFromBin(db.client, { entity: "task", id: "t" })).toBe(true);
    expect(remove).toHaveBeenCalledExactlyOnceWith(["user-1/a.pdf"]);
  });

  it("keeps the files when the task could not be deleted", async () => {
    const { db, remove } = bin({ tasks: [gone("t", 1, { attachments: [file("user-1/a.pdf")] })] });
    db.failNext.push("tasks:delete");
    await expect(purgeFromBin(db.client, { entity: "task", id: "t" })).rejects.toThrow("tasks is unavailable");
    expect(db.rows("tasks")).toHaveLength(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it("keeps a file that another occurrence of a repeating task still uses", async () => {
    const { db, remove } = bin({
      tasks: [
        gone("done", 1, { attachments: [file("user-1/shared.pdf"), file("user-1/own.pdf")] }),
        { id: "next", deleted_at: null, attachments: [file("user-1/shared.pdf")] },
      ],
    });
    expect(await emptyBin(db.client)).toBe(1);
    expect(remove).toHaveBeenCalledExactlyOnceWith(["user-1/own.pdf"]);

    db.rows("tasks")[0].deleted_at = "2027-01-02T08:00:00Z";
    expect(await emptyBin(db.client)).toBe(1);
    expect(remove).toHaveBeenLastCalledWith(["user-1/shared.pdf"]);
  });

  it("keeps the files when it cannot tell whether another task uses them", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, remove } = bin({ tasks: [gone("t", 1, { attachments: [file("user-1/a.pdf")] })] });
    db.failNext.push("tasks:select");
    expect(await purgeFromBin(db.client, { entity: "task", id: "t" })).toBe(true);
    expect(remove).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.any(String), "tasks is unavailable");
  });

  it("still deletes the task when its files cannot be removed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, remove } = bin({ tasks: [gone("t", 1, { attachments: [file("u/a")] })] }, "storage is down");
    expect(await purgeFromBin(db.client, { entity: "task", id: "t" })).toBe(true);
    expect(db.rows("tasks")).toHaveLength(0);
    expect(remove).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(expect.any(String), "storage is down");
  });

  it("empties every kind and leaves live records alone", async () => {
    const { db } = bin({
      tasks: [gone("t", 1, { attachments: [] }), { id: "live", deleted_at: null }],
      goals: [gone("g", 1)],
      categories: [gone("c", 1)],
    });
    expect(await emptyBin(db.client)).toBe(3);
    expect(db.rows("tasks")).toHaveLength(1);
  });

  it("throws when the database refuses", async () => {
    const { db } = bin({ goals: [gone("g", 1)] });
    db.broken.add("goals");
    await expect(emptyBin(db.client)).rejects.toThrow("goals is unavailable");
  });
});
