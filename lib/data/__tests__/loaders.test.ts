import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isFreshSnapshot,
  SNAPSHOT_MAX_AGE_MS,
  takeSnapshot,
} from "../snapshot";
import {
  loadCategories,
  loadFinanceData,
  loadPaymentMethods,
} from "../finance";
import { PAGE_SIZE } from "../all-rows";
import {
  deleteConversation,
  loadConversationById,
  loadConversationList,
  loadLatestConversation,
  saveConversation,
} from "../conversations";
import {
  loadContacts,
  loadGoalsData,
  loadKnowledgeData,
  loadProfile,
  loadWellnessData,
} from "../modules";
import {
  COMPLETED_PAGE_SIZE,
  countCompletedFocus,
  hydrateTask,
  loadCompletedTasks,
  loadProjects,
  loadTask,
  loadTaskCounts,
  loadTasks,
} from "../tasks";

// ─── Supabase mock ───────────────────────────────────────────────────────────
// Each from() call is one query: its chained calls are recorded, and its result
// is the next one queued for that table.

type Result = { data?: unknown; error?: { message: string } | null; count?: number | null };
type Call = [string, unknown[]];

function mockClient(
  results: Record<string, Result | Result[]>,
  auth?: { user?: unknown; error?: { message: string } | null },
) {
  const queries: { table: string; calls: Call[] }[] = [];
  const used: Record<string, number> = {};
  const next = (table: string): Result => {
    const queued = results[table];
    if (!Array.isArray(queued)) return queued ?? {};
    const i = used[table] ?? 0;
    used[table] = i + 1;
    return queued[Math.min(i, queued.length - 1)];
  };
  const from = vi.fn((table: string) => {
    const entry = { table, calls: [] as Call[] };
    queries.push(entry);
    const result = next(table);
    const settle = () =>
      Promise.resolve({
        data: result.data ?? null,
        error: result.error ?? null,
        count: result.count ?? null,
      });
    const q: Record<string, unknown> = {};
    for (const m of ["select", "insert", "update", "delete", "eq", "neq", "is", "not", "lte", "gte", "or", "order", "limit", "range"]) {
      q[m] = (...args: unknown[]) => {
        entry.calls.push([m, args]);
        return q;
      };
    }
    q.maybeSingle = () => settle();
    q.single = q.maybeSingle;
    q.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      settle().then(resolve, reject);
    return q;
  });
  const client = {
    from,
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: auth?.user ?? null },
        error: auth?.error ?? null,
      }),
    },
  };
  const callsOf = (table: string, n = 0) =>
    queries.filter((q) => q.table === table)[n]?.calls ?? [];
  return { client: client as never, queries, callsOf };
}

const fail = { error: { message: "db down" } };

// ─── Snapshot ────────────────────────────────────────────────────────────────

describe("takeSnapshot", () => {
  afterEach(() => vi.restoreAllMocks());

  it("wraps loaded data with the time it was loaded", async () => {
    const before = Date.now();
    const snap = await takeSnapshot("test", async () => [1, 2]);
    expect(snap?.data).toEqual([1, 2]);
    expect(snap?.loadedAt).toBeGreaterThanOrEqual(before);
  });

  it("returns null and logs when the loader fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const snap = await takeSnapshot("test", async () => {
      throw new Error("boom");
    });
    expect(snap).toBeNull();
    expect(log).toHaveBeenCalledWith("[test] server load failed:", expect.any(Error));
  });
});

describe("isFreshSnapshot", () => {
  const now = 1_000_000;

  it("is fresh within the max age and stale after it", () => {
    expect(isFreshSnapshot({ data: 1, loadedAt: now }, now)).toBe(true);
    expect(isFreshSnapshot({ data: 1, loadedAt: now - SNAPSHOT_MAX_AGE_MS }, now)).toBe(true);
    expect(isFreshSnapshot({ data: 1, loadedAt: now - SNAPSHOT_MAX_AGE_MS - 1 }, now)).toBe(false);
  });

  it("treats a missing snapshot or one from the future as not fresh", () => {
    expect(isFreshSnapshot(null, now)).toBe(false);
    expect(isFreshSnapshot(undefined, now)).toBe(false);
    expect(isFreshSnapshot({ data: 1, loadedAt: now + 5_000 }, now)).toBe(false);
  });
});

// ─── Finance ─────────────────────────────────────────────────────────────────

describe("loadFinanceData", () => {
  it("loads transactions, current budgets and debts", async () => {
    const { client, callsOf } = mockClient({
      transactions: { data: [{ id: "t1" }] },
      budgets: { data: [{ id: "b1" }] },
      debts: { data: [{ id: "d1" }] },
    });

    const data = await loadFinanceData(client);

    expect(data).toEqual({
      transactions: [{ id: "t1" }],
      budgets: [{ id: "b1" }],
      debts: [{ id: "d1" }],
    });
    expect(callsOf("transactions")).toContainEqual(["is", ["deleted_at", null]]);
    // Budgets are standing settings: none is dropped because its month ended.
    expect(callsOf("budgets")).toContainEqual(["is", ["deleted_at", null]]);
    expect(callsOf("budgets").some(([method]) => method === "gte" || method === "lte")).toBe(false);
    expect(callsOf("debts")).toContainEqual(["order", ["created_at", { ascending: false }]]);
  });

  it("pages through transactions until a short page", async () => {
    const fullPage = Array.from({ length: PAGE_SIZE }, (_, i) => ({ id: `t${i}` }));
    const { client, callsOf } = mockClient({
      transactions: [{ data: fullPage }, { data: [{ id: "last" }] }],
      budgets: { data: [] },
      debts: { data: [] },
    });

    const data = await loadFinanceData(client);

    expect(data.transactions).toHaveLength(PAGE_SIZE + 1);
    expect(callsOf("transactions", 0)).toContainEqual(["range", [0, PAGE_SIZE - 1]]);
    expect(callsOf("transactions", 1)).toContainEqual([
      "range",
      [PAGE_SIZE, 2 * PAGE_SIZE - 1],
    ]);
  });

  it.each(["transactions", "budgets", "debts"])("throws when %s fails", async (table) => {
    const { client } = mockClient({
      transactions: { data: [] },
      budgets: { data: [] },
      debts: { data: [] },
      [table]: fail,
    });
    await expect(loadFinanceData(client)).rejects.toThrow("db down");
  });

  it("treats null rows as empty lists", async () => {
    const { client } = mockClient({});
    expect(await loadFinanceData(client)).toEqual({
      transactions: [],
      budgets: [],
      debts: [],
    });
  });
});

describe("loadPaymentMethods / loadCategories", () => {
  it("loads wallets in display order", async () => {
    const { client, callsOf } = mockClient({ payment_methods: { data: [{ id: "w1" }] } });
    expect(await loadPaymentMethods(client)).toEqual([{ id: "w1" }]);
    expect(callsOf("payment_methods")).toContainEqual(["order", ["display_order", { ascending: true }]]);
  });

  it("loads categories by name", async () => {
    const { client, callsOf } = mockClient({ categories: { data: [{ id: "c1" }] } });
    expect(await loadCategories(client)).toEqual([{ id: "c1" }]);
    expect(callsOf("categories")).toContainEqual(["order", ["name", { ascending: true }]]);
  });

  it("throws on a query error and returns [] for null rows", async () => {
    await expect(loadPaymentMethods(mockClient({ payment_methods: fail }).client)).rejects.toThrow("db down");
    await expect(loadCategories(mockClient({ categories: fail }).client)).rejects.toThrow("db down");
    expect(await loadPaymentMethods(mockClient({}).client)).toEqual([]);
    expect(await loadCategories(mockClient({}).client)).toEqual([]);
  });
});

// ─── CRM / Goals / Knowledge / Wellness ──────────────────────────────────────

describe("loadContacts", () => {
  it("loads live contacts by name", async () => {
    const { client, callsOf } = mockClient({ contacts: { data: [{ id: "c1" }] } });
    expect(await loadContacts(client)).toEqual([{ id: "c1" }]);
    expect(callsOf("contacts")).toEqual([
      ["select", ["*"]],
      ["is", ["deleted_at", null]],
      ["order", ["name"]],
    ]);
  });

  it("throws on error and returns [] for null rows", async () => {
    await expect(loadContacts(mockClient({ contacts: fail }).client)).rejects.toThrow("db down");
    expect(await loadContacts(mockClient({}).client)).toEqual([]);
  });
});

describe("loadGoalsData", () => {
  it("loads goals, recent entries and today's entry", async () => {
    const { client, callsOf } = mockClient({
      goals: { data: [{ id: "g1" }] },
      journal_entries: [{ data: [{ id: "e1" }] }, { data: { id: "today" } }],
    });

    expect(await loadGoalsData(client, "2026-06-23")).toEqual({
      goals: [{ id: "g1" }],
      entries: [{ id: "e1" }],
      todayEntry: { id: "today" },
    });
    expect(callsOf("journal_entries", 0)).toContainEqual(["limit", [30]]);
    expect(callsOf("journal_entries", 1)).toContainEqual(["eq", ["date", "2026-06-23"]]);
  });

  it("returns empty lists and no entry for null rows", async () => {
    expect(await loadGoalsData(mockClient({}).client, "2026-06-23")).toEqual({
      goals: [],
      entries: [],
      todayEntry: null,
    });
  });

  it.each([
    [{ goals: fail }],
    [{ journal_entries: [fail, {}] }],
    [{ journal_entries: [{}, fail] }],
  ])("throws when any of the three queries fails", async (results) => {
    await expect(loadGoalsData(mockClient(results).client, "2026-06-23")).rejects.toThrow("db down");
  });
});

describe("loadKnowledgeData", () => {
  it("loads notes by last edit and links by creation", async () => {
    const { client, callsOf } = mockClient({
      notes: { data: [{ id: "n1" }] },
      links: { data: [{ id: "l1" }] },
    });
    expect(await loadKnowledgeData(client)).toEqual({ notes: [{ id: "n1" }], links: [{ id: "l1" }] });
    expect(callsOf("notes")).toContainEqual(["order", ["updated_at", { ascending: false }]]);
    expect(callsOf("links")).toContainEqual(["order", ["created_at", { ascending: false }]]);
  });

  it("throws on error and returns [] for null rows", async () => {
    await expect(loadKnowledgeData(mockClient({ notes: fail }).client)).rejects.toThrow("db down");
    await expect(loadKnowledgeData(mockClient({ links: fail }).client)).rejects.toThrow("db down");
    expect(await loadKnowledgeData(mockClient({}).client)).toEqual({ notes: [], links: [] });
  });
});

describe("loadWellnessData", () => {
  it("loads active habits and the last 30 days of logs", async () => {
    const { client, callsOf } = mockClient({
      habits: { data: [{ id: "h1" }] },
      habit_logs: { data: [{ id: "l1" }] },
    });
    expect(await loadWellnessData(client, "2026-06-23")).toEqual({
      habits: [{ id: "h1" }],
      logs: [{ id: "l1" }],
    });
    expect(callsOf("habits")).toContainEqual(["eq", ["active", true]]);
    expect(callsOf("habit_logs")).toContainEqual(["gte", ["logged_date", "2026-05-24"]]);
  });

  it("throws on error and returns [] for null rows", async () => {
    await expect(loadWellnessData(mockClient({ habits: fail }).client, "2026-06-23")).rejects.toThrow("db down");
    await expect(loadWellnessData(mockClient({ habit_logs: fail }).client, "2026-06-23")).rejects.toThrow("db down");
    expect(await loadWellnessData(mockClient({}).client, "2026-06-23")).toEqual({ habits: [], logs: [] });
  });
});

// ─── Settings / Assistant ────────────────────────────────────────────────────

describe("loadProfile", () => {
  afterEach(() => vi.restoreAllMocks());

  const user = {
    id: "u1",
    email: "me@example.com",
    user_metadata: { full_name: "Account Name", avatar_url: "https://img/a.png" },
  };

  it("prefers the profile's display name and reads the avatar from metadata", async () => {
    const { client } = mockClient({ user_profile: { data: { display_name: "Chosen Name" } } }, { user });
    expect(await loadProfile(client)).toEqual({
      email: "me@example.com",
      displayName: "Chosen Name",
      avatarUrl: "https://img/a.png",
    });
  });

  it("falls back to the account name, and to blanks", async () => {
    expect(await loadProfile(mockClient({}, { user }).client)).toMatchObject({ displayName: "Account Name" });
    expect(
      await loadProfile(mockClient({}, { user: { id: "u1", user_metadata: { full_name: 7 } } }).client),
    ).toEqual({ email: null, displayName: "", avatarUrl: null });
  });

  it("logs a failed profile read but still returns the account details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const profile = await loadProfile(mockClient({ user_profile: fail }, { user }).client);
    expect(profile.displayName).toBe("Account Name");
    expect(log).toHaveBeenCalled();
  });

  it("throws when the user cannot be read", async () => {
    await expect(loadProfile(mockClient({}, { error: { message: "jwt expired" } }).client)).rejects.toThrow("jwt expired");
    await expect(loadProfile(mockClient({}).client)).rejects.toThrow("Not signed in");
  });
});

describe("loadLatestConversation", () => {
  it("loads the most recent conversation for the user", async () => {
    const { client, callsOf } = mockClient({ ai_conversations: { data: { id: "c1", messages: [] } } });
    expect(await loadLatestConversation(client, "u1")).toEqual({ id: "c1", messages: [] });
    expect(callsOf("ai_conversations")).toContainEqual(["eq", ["user_id", "u1"]]);
    expect(callsOf("ai_conversations")).toContainEqual(["order", ["updated_at", { ascending: false }]]);
  });

  it("returns null when there is none and throws on error", async () => {
    expect(await loadLatestConversation(mockClient({}).client, "u1")).toBeNull();
    await expect(loadLatestConversation(mockClient({ ai_conversations: fail }).client, "u1")).rejects.toThrow("db down");
  });
});

describe("loadConversationList", () => {
  it("lists newest first with a title from the first user message, skipping empty chats", async () => {
    const { client, callsOf } = mockClient({
      ai_conversations: {
        data: [
          { id: "c1", updated_at: "2026-12-14T08:00:00Z", messages: [{ role: "user", content: "Plan my week" }] },
          { id: "c2", updated_at: "2026-12-13T08:00:00Z", messages: [] },
        ],
      },
    });
    expect(await loadConversationList(client, "u1")).toEqual([
      { id: "c1", updatedAt: "2026-12-14T08:00:00Z", title: "Plan my week" },
    ]);
    expect(callsOf("ai_conversations")).toContainEqual(["eq", ["user_id", "u1"]]);
    expect(callsOf("ai_conversations")).toContainEqual(["order", ["updated_at", { ascending: false }]]);
  });

  it("returns an empty list with no rows and throws on error", async () => {
    expect(await loadConversationList(mockClient({}).client, "u1")).toEqual([]);
    await expect(loadConversationList(mockClient({ ai_conversations: fail }).client, "u1")).rejects.toThrow("db down");
  });
});

describe("loadConversationById", () => {
  it("scopes the lookup to the user", async () => {
    const { client, callsOf } = mockClient({ ai_conversations: { data: { id: "c1", messages: [] } } });
    expect(await loadConversationById(client, "u1", "c1")).toEqual({ id: "c1", messages: [] });
    expect(callsOf("ai_conversations")).toContainEqual(["eq", ["id", "c1"]]);
    expect(callsOf("ai_conversations")).toContainEqual(["eq", ["user_id", "u1"]]);
  });

  it("returns null when missing and throws on error", async () => {
    expect(await loadConversationById(mockClient({}).client, "u1", "c1")).toBeNull();
    await expect(loadConversationById(mockClient({ ai_conversations: fail }).client, "u1", "c1")).rejects.toThrow("db down");
  });
});

describe("saveConversation", () => {
  const chat = { userId: "u1", messages: [] };

  it("saves over the conversation that is open, scoped to the user", async () => {
    const { client, callsOf } = mockClient({ ai_conversations: { data: [{ id: "c1" }] } });
    expect(await saveConversation(client, { ...chat, id: "c1" })).toBe("c1");
    expect(callsOf("ai_conversations")).toContainEqual(["update", [{ messages: [] }]]);
    expect(callsOf("ai_conversations")).toContainEqual(["eq", ["user_id", "u1"]]);
  });

  it("starts a new one when there is none, or it was deleted on another device", async () => {
    const created = { data: { id: "c2" } };
    expect(await saveConversation(mockClient({ ai_conversations: created }).client, { ...chat, id: null })).toBe("c2");
    const { client } = mockClient({ ai_conversations: [{ data: [] }, created] });
    expect(await saveConversation(client, { ...chat, id: "gone" })).toBe("c2");
  });

  it("throws when it is not saved", async () => {
    for (const id of ["c1", null]) {
      const { client } = mockClient({ ai_conversations: fail });
      await expect(saveConversation(client, { ...chat, id })).rejects.toThrow("db down");
    }
  });
});

describe("deleteConversation", () => {
  it("deletes only the caller's row", async () => {
    const { client, callsOf } = mockClient({ ai_conversations: {} });
    await deleteConversation(client, "u1", "c1");
    expect(callsOf("ai_conversations")).toContainEqual(["delete", []]);
    expect(callsOf("ai_conversations")).toContainEqual(["eq", ["id", "c1"]]);
    expect(callsOf("ai_conversations")).toContainEqual(["eq", ["user_id", "u1"]]);
  });

  it("throws on error", async () => {
    await expect(deleteConversation(mockClient({ ai_conversations: fail }).client, "u1", "c1")).rejects.toThrow("db down");
  });
});

// ─── Tasks / Projects ────────────────────────────────────────────────────────

describe("hydrateTask", () => {
  it("derives is_completed and normalises JSON array columns", () => {
    const row = {
      id: "t1",
      completed_at: "2026-06-23T10:00:00Z",
      labels: null,
      subtasks: "bad",
      attachments: [{ name: "a" }],
    } as never;
    expect(hydrateTask(row)).toMatchObject({
      is_completed: true,
      labels: [],
      subtasks: [],
      attachments: [{ name: "a" }],
    });
    expect(hydrateTask({ id: "t2", completed_at: null } as never).is_completed).toBe(false);
  });
});

describe("loadTasks", () => {
  const today = "2026-06-23";

  it("today: open tasks due today or overdue", async () => {
    const { client, callsOf } = mockClient({ tasks: { data: [{ id: "t1", completed_at: null }] } });
    const tasks = await loadTasks(client, "today", today);
    expect(tasks[0]).toMatchObject({ id: "t1", is_completed: false });
    expect(callsOf("tasks")).toContainEqual(["neq", ["status", "done"]]);
    expect(callsOf("tasks")).toContainEqual(["or", [`due_date.eq.${today},due_date.lt.${today}`]]);
  });

  it("completed: done tasks only", async () => {
    const { client, callsOf } = mockClient({ tasks: { data: [] } });
    await loadTasks(client, "completed", today);
    expect(callsOf("tasks")).toContainEqual(["eq", ["status", "done"]]);
    expect(callsOf("tasks").some(([m]) => m === "neq")).toBe(false);
  });

  it("project: filters by project id when one is given", async () => {
    const withId = mockClient({ tasks: { data: [] } });
    await loadTasks(withId.client, "project", today, "p1");
    expect(withId.callsOf("tasks")).toContainEqual(["eq", ["project_id", "p1"]]);

    const withoutId = mockClient({ tasks: { data: [] } });
    await loadTasks(withoutId.client, "project", today);
    expect(withoutId.callsOf("tasks").some(([m, args]) => m === "eq" && args[0] === "project_id")).toBe(false);
  });

  it("all: every open task, no date filter", async () => {
    const { client, callsOf } = mockClient({ tasks: {} });
    expect(await loadTasks(client, "all", today)).toEqual([]);
    expect(callsOf("tasks").some(([m]) => m === "or")).toBe(false);
  });

  it("throws on error", async () => {
    await expect(loadTasks(mockClient({ tasks: fail }).client, "all", today)).rejects.toThrow("db down");
  });
});

describe("loadCompletedTasks", () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `d${i}`, completed_at: "2026-06-23T08:00:00Z" }));

  it("loads live done tasks, newest completion first, one row past the page", async () => {
    const { client, callsOf } = mockClient({ tasks: { data: rows(3) } });
    const page = await loadCompletedTasks(client, 10);
    expect(page.tasks).toHaveLength(3);
    expect(page.tasks[0]).toMatchObject({ id: "d0", is_completed: true });
    expect(page.hasMore).toBe(false);
    const calls = callsOf("tasks");
    expect(calls).toContainEqual(["is", ["deleted_at", null]]);
    expect(calls).toContainEqual(["eq", ["status", "done"]]);
    expect(calls).toContainEqual(["order", ["completed_at", { ascending: false, nullsFirst: false }]]);
    expect(calls).toContainEqual(["order", ["created_at", { ascending: false }]]);
    expect(calls).toContainEqual(["range", [0, 10]]);
  });

  it("reports more when the extra row comes back, and drops it", async () => {
    const { client } = mockClient({ tasks: { data: rows(4) } });
    const page = await loadCompletedTasks(client, 3);
    expect(page.tasks.map((t) => t.id)).toEqual(["d0", "d1", "d2"]);
    expect(page.hasMore).toBe(true);
  });

  it("defaults to one page", async () => {
    const { client, callsOf } = mockClient({ tasks: {} });
    expect(await loadCompletedTasks(client)).toEqual({ tasks: [], hasMore: false });
    expect(callsOf("tasks")).toContainEqual(["range", [0, COMPLETED_PAGE_SIZE]]);
  });

  it("throws on error", async () => {
    await expect(loadCompletedTasks(mockClient({ tasks: fail }).client)).rejects.toThrow("db down");
  });
});

describe("loadTask", () => {
  it("loads one live task by id", async () => {
    const { client, callsOf } = mockClient({ tasks: { data: { id: "t1", completed_at: "2026-06-23T08:00:00Z" } } });
    expect(await loadTask(client, "t1")).toMatchObject({ id: "t1", is_completed: true });
    expect(callsOf("tasks")).toContainEqual(["is", ["deleted_at", null]]);
    expect(callsOf("tasks")).toContainEqual(["eq", ["id", "t1"]]);
  });

  it("is null when the task is gone, and throws on error", async () => {
    expect(await loadTask(mockClient({}).client, "t1")).toBeNull();
    await expect(loadTask(mockClient({ tasks: fail }).client, "t1")).rejects.toThrow("db down");
  });
});

describe("loadProjects / countCompletedFocus", () => {
  it("loads active projects by name", async () => {
    const { client, callsOf } = mockClient({ projects: { data: [{ id: "p1" }] } });
    expect(await loadProjects(client)).toEqual([{ id: "p1" }]);
    expect(callsOf("projects")).toContainEqual(["eq", ["status", "active"]]);
    expect(await loadProjects(mockClient({}).client)).toEqual([]);
    await expect(loadProjects(mockClient({ projects: fail }).client)).rejects.toThrow("db down");
  });

  it("counts today's completed focus tasks", async () => {
    const { client, callsOf } = mockClient({ tasks: { count: 2 } });
    expect(await countCompletedFocus(client, "2026-06-23")).toBe(2);
    expect(callsOf("tasks")).toContainEqual(["eq", ["focus_date", "2026-06-23"]]);
    expect(callsOf("tasks")).toContainEqual(["gte", ["completed_at", "2026-06-23T00:00:00+04:00"]]);
    expect(await countCompletedFocus(mockClient({}).client, "2026-06-23")).toBe(0);
    await expect(countCompletedFocus(mockClient({ tasks: fail }).client, "2026-06-23")).rejects.toThrow("db down");
  });
});

describe("loadTaskCounts", () => {
  it("counts today's finished tasks and every open one, leaving out deleted ones", async () => {
    const { client, callsOf } = mockClient({ tasks: [{ count: 1 }, { count: 11 }] });
    expect(await loadTaskCounts(client, "2026-06-23")).toEqual({ doneToday: 1, open: 11 });
    const [done, open] = [callsOf("tasks", 0), callsOf("tasks", 1)];
    expect(done).toContainEqual(["is", ["deleted_at", null]]);
    expect(done).toContainEqual(["eq", ["status", "done"]]);
    expect(done).toContainEqual(["lte", ["due_date", "2026-06-23"]]);
    expect(done).toContainEqual(["gte", ["completed_at", "2026-06-23T00:00:00+04:00"]]);
    expect(open).toContainEqual(["is", ["deleted_at", null]]);
    expect(open).toContainEqual(["neq", ["status", "done"]]);
  });

  it("reads a missing count as zero and throws when either query fails", async () => {
    expect(await loadTaskCounts(mockClient({}).client, "2026-06-23")).toEqual({ doneToday: 0, open: 0 });
    await expect(loadTaskCounts(mockClient({ tasks: [fail, { count: 1 }] }).client, "2026-06-23")).rejects.toThrow("db down");
    await expect(loadTaskCounts(mockClient({ tasks: [{ count: 1 }, fail] }).client, "2026-06-23")).rejects.toThrow("db down");
  });
});
