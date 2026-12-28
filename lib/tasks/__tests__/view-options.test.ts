import { describe, it, expect } from "vitest";
import {
  TAB_VIEW_CONFIG,
  TASK_TABS,
  VIEW_OPTIONS_VERSION,
  activeViewOptionCount,
  completedBucket,
  countOverdue,
  defaultViewOptions,
  dueBucket,
  groupTasks,
  isTaskGroup,
  isTaskSort,
  isTaskTab,
  isTaskViewMode,
  parseViewOptions,
  serializeViewOptions,
  sortTasks,
  type ViewTask,
} from "../view-options";

const TODAY = "2026-06-23";

let n = 0;
function task(
  over: Partial<ViewTask> & { id?: string } = {},
): ViewTask & { id: string } {
  n += 1;
  return {
    id: over.id ?? `t${n}`,
    title: `Task ${n}`,
    priority: "P4",
    status: "todo",
    due_date: null,
    due_time: null,
    created_at: "2026-06-01T08:00:00Z",
    completed_at: null,
    estimated_time: null,
    project_id: null,
    labels: [],
    ...over,
  };
}
const ids = (tasks: { id: string }[]) => tasks.map((t) => t.id);
const noProjects = new Map<string, string>();

describe("tab configuration", () => {
  it("offers each tab's default among its own options", () => {
    for (const tab of TASK_TABS) {
      const { sorts, groups, defaults } = TAB_VIEW_CONFIG[tab];
      expect(sorts).toContain(defaults.sort);
      expect(groups).toContain(defaults.group);
    }
  });

  it("defaults every tab to due date, not grouped", () => {
    for (const tab of TASK_TABS) {
      expect(TAB_VIEW_CONFIG[tab].defaults).toEqual({
        sort: "due_date",
        group: "none",
        view: "list",
      });
    }
  });

  it("never offers a grouping where every task would land in one section", () => {
    expect(TAB_VIEW_CONFIG.completed.groups).not.toContain("status");
    expect(TAB_VIEW_CONFIG.completed.groups).not.toContain("due");
    expect(TAB_VIEW_CONFIG.today.groups).not.toContain("completed");
    expect(TAB_VIEW_CONFIG.all.groups).not.toContain("completed");
  });

  it("offers completion order only on Done", () => {
    expect(TAB_VIEW_CONFIG.completed.sorts).toContain("completed_at");
    expect(TAB_VIEW_CONFIG.today.sorts).not.toContain("completed_at");
    expect(TAB_VIEW_CONFIG.all.sorts).not.toContain("completed_at");
  });

  it("returns a fresh copy of the defaults each time", () => {
    const a = defaultViewOptions();
    a.today.sort = "priority";
    expect(defaultViewOptions().today.sort).toBe("due_date");
  });
});

describe("type guards", () => {
  it("accepts the three layouts and nothing else", () => {
    for (const v of ["list", "grid", "calendar"]) {
      expect(isTaskViewMode(v)).toBe(true);
    }
    for (const v of ["board", "List", "", null, undefined, 1, {}]) {
      expect(isTaskViewMode(v)).toBe(false);
    }
  });

  it("accepts known values and rejects others", () => {
    expect(isTaskTab("today")).toBe(true);
    expect(isTaskTab("project")).toBe(false);
    expect(isTaskSort("priority")).toBe(true);
    expect(isTaskSort("estimated")).toBe(true);
    expect(isTaskSort("nope")).toBe(false);
    expect(isTaskSort(3)).toBe(false);
    expect(isTaskGroup("label")).toBe(true);
    expect(isTaskGroup("tag")).toBe(false);
  });

  // Regression guard: an `in` check lets inherited names through.
  it("rejects inherited object property names", () => {
    expect(isTaskSort("toString")).toBe(false);
    expect(isTaskGroup("constructor")).toBe(false);
  });
});

describe("activeViewOptionCount", () => {
  it("is 0 at the tab default", () => {
    expect(
      activeViewOptionCount("today", { sort: "due_date", group: "none" }),
    ).toBe(0);
    expect(
      activeViewOptionCount("completed", { sort: "due_date", group: "none" }),
    ).toBe(0);
  });

  it("counts a changed sort and a changed group", () => {
    expect(
      activeViewOptionCount("all", { sort: "priority", group: "none" }),
    ).toBe(1);
    expect(
      activeViewOptionCount("all", { sort: "priority", group: "project" }),
    ).toBe(2);
  });

  it("counts completion order on Done as a change from the default", () => {
    expect(
      activeViewOptionCount("completed", {
        sort: "completed_at",
        group: "none",
      }),
    ).toBe(1);
  });

  it("ignores grouping where it has no effect", () => {
    expect(
      activeViewOptionCount(
        "all",
        { sort: "due_date", group: "project" },
        { grouping: false },
      ),
    ).toBe(0);
  });
});

describe("sortTasks — due date", () => {
  it("orders by date, overdue first and undated last", () => {
    const tasks = [
      task({ id: "none", due_date: null }),
      task({ id: "later", due_date: "2026-07-01" }),
      task({ id: "overdue", due_date: "2026-06-20" }),
      task({ id: "today", due_date: TODAY }),
    ];
    expect(ids(sortTasks(tasks, "due_date"))).toEqual([
      "overdue",
      "today",
      "later",
      "none",
    ]);
  });

  it("puts timed tasks first on the same day, in time order", () => {
    const tasks = [
      task({ id: "untimed", due_date: TODAY }),
      task({ id: "evening", due_date: TODAY, due_time: "19:00:00" }),
      task({ id: "morning", due_date: TODAY, due_time: "09:00:00" }),
    ];
    expect(ids(sortTasks(tasks, "due_date"))).toEqual([
      "morning",
      "evening",
      "untimed",
    ]);
  });

  it("breaks a same-day tie by priority, then newest added", () => {
    const tasks = [
      task({
        id: "p4-new",
        due_date: TODAY,
        priority: "P4",
        created_at: "2026-06-10T00:00:00Z",
      }),
      task({
        id: "p1",
        due_date: TODAY,
        priority: "P1",
        created_at: "2026-06-01T00:00:00Z",
      }),
      task({
        id: "p4-old",
        due_date: TODAY,
        priority: "P4",
        created_at: "2026-06-02T00:00:00Z",
      }),
    ];
    expect(ids(sortTasks(tasks, "due_date"))).toEqual([
      "p1",
      "p4-new",
      "p4-old",
    ]);
  });

  it("orders undated tasks newest added first", () => {
    const tasks = [
      task({ id: "old", created_at: "2026-01-01T00:00:00Z" }),
      task({ id: "new", created_at: "2026-06-01T00:00:00Z" }),
    ];
    expect(ids(sortTasks(tasks, "due_date"))).toEqual(["new", "old"]);
  });

  it("runs latest first on Done, undated last, ties by newest completion", () => {
    const tasks = [
      task({ id: "none", completed_at: "2026-06-23T10:00:00Z" }),
      task({ id: "old", due_date: "2026-06-01" }),
      task({
        id: "today-early",
        due_date: TODAY,
        completed_at: "2026-06-23T05:00:00Z",
      }),
      task({
        id: "today-late",
        due_date: TODAY,
        completed_at: "2026-06-23T09:00:00Z",
      }),
    ];
    expect(ids(sortTasks(tasks, "due_date", "completed"))).toEqual([
      "today-late",
      "today-early",
      "old",
      "none",
    ]);
    // The other tabs keep the most overdue on top.
    expect(ids(sortTasks(tasks, "due_date", "today"))[0]).toBe("old");
  });

  it("does not mutate the input", () => {
    const tasks = [
      task({ id: "b", due_date: "2026-07-01" }),
      task({ id: "a", due_date: TODAY }),
    ];
    sortTasks(tasks, "due_date");
    expect(ids(tasks)).toEqual(["b", "a"]);
  });
});

describe("sortTasks — other orders", () => {
  it("priority: P1 first, ties by due date", () => {
    const tasks = [
      task({ id: "p3", priority: "P3" }),
      task({ id: "p1-late", priority: "P1", due_date: "2026-07-01" }),
      task({ id: "p1-soon", priority: "P1", due_date: TODAY }),
      task({ id: "p2", priority: "P2" }),
    ];
    expect(ids(sortTasks(tasks, "priority"))).toEqual([
      "p1-soon",
      "p1-late",
      "p2",
      "p3",
    ]);
  });

  it("date added: newest first", () => {
    const tasks = [
      task({ id: "old", created_at: "2026-01-01T00:00:00Z" }),
      task({ id: "new", created_at: "2026-06-20T00:00:00Z" }),
    ];
    expect(ids(sortTasks(tasks, "created_at"))).toEqual(["new", "old"]);
  });

  it("title: case-insensitive and numeric-aware", () => {
    const tasks = [
      task({ id: "b", title: "banana" }),
      task({ id: "a10", title: "Item 10" }),
      task({ id: "a2", title: "item 2" }),
      task({ id: "A", title: "Apple" }),
    ];
    expect(ids(sortTasks(tasks, "title"))).toEqual(["A", "b", "a2", "a10"]);
  });

  it("duration: shortest first, no estimate last", () => {
    const tasks = [
      task({ id: "none", estimated_time: null }),
      task({ id: "long", estimated_time: 90 }),
      task({ id: "short", estimated_time: 15 }),
    ];
    expect(ids(sortTasks(tasks, "estimated"))).toEqual([
      "short",
      "long",
      "none",
    ]);
  });

  it("completed: newest completion first, none last", () => {
    const tasks = [
      task({ id: "none", status: "done", completed_at: null }),
      task({
        id: "older",
        status: "done",
        completed_at: "2026-06-20T10:00:00Z",
      }),
      task({
        id: "newest",
        status: "done",
        completed_at: "2026-06-23T05:00:00Z",
      }),
    ];
    expect(ids(sortTasks(tasks, "completed_at"))).toEqual([
      "newest",
      "older",
      "none",
    ]);
  });
});

describe("dueBucket", () => {
  it.each([
    [null, "none"],
    ["2026-06-22", "overdue"],
    [TODAY, "today"],
    ["2026-06-24", "tomorrow"],
    ["2026-06-25", "week"],
    ["2026-06-30", "week"],
    ["2026-07-01", "later"],
  ])("%s → %s", (date, bucket) => {
    expect(dueBucket(date, TODAY)).toBe(bucket);
  });
});

describe("completedBucket", () => {
  it.each([
    [null, "none"],
    ["not a date", "none"],
    // 23 June 00:30 in Dubai is still 22 June in UTC.
    ["2026-06-22T20:30:00Z", "today"],
    ["2026-06-22T19:30:00Z", "yesterday"],
    ["2026-06-17T08:00:00Z", "week"],
    ["2026-06-15T08:00:00Z", "earlier"],
  ])("%s → %s", (at, bucket) => {
    expect(completedBucket(at, TODAY)).toBe(bucket);
  });
});

describe("groupTasks", () => {
  it("returns one unlabelled section without grouping, and none for no tasks", () => {
    const tasks = [task({ id: "a" })];
    expect(
      groupTasks(tasks, "none", { projectNames: noProjects, today: TODAY }),
    ).toEqual([{ key: "all", label: "", tasks }]);
    expect(
      groupTasks([], "none", { projectNames: noProjects, today: TODAY }),
    ).toEqual([]);
  });

  it("due date: sections in time order, keeping the list order inside each", () => {
    const tasks = [
      task({ id: "none" }),
      task({ id: "later", due_date: "2026-08-01" }),
      task({ id: "today-2", due_date: TODAY }),
      task({ id: "overdue", due_date: "2026-06-01" }),
      task({ id: "today-1", due_date: TODAY }),
    ];
    const sections = groupTasks(tasks, "due", {
      projectNames: noProjects,
      today: TODAY,
    });
    expect(sections.map((s) => s.label)).toEqual([
      "Overdue",
      "Today",
      "Later",
      "No date",
    ]);
    expect(ids(sections[1].tasks)).toEqual(["today-2", "today-1"]);
  });

  it("completed date: today, yesterday, last 7 days, earlier", () => {
    const tasks = [
      task({ id: "old", status: "done", completed_at: "2026-05-01T08:00:00Z" }),
      task({ id: "y", status: "done", completed_at: "2026-06-22T08:00:00Z" }),
      task({ id: "t", status: "done", completed_at: "2026-06-23T08:00:00Z" }),
      task({ id: "w", status: "done", completed_at: "2026-06-19T08:00:00Z" }),
    ];
    const sections = groupTasks(tasks, "completed", {
      projectNames: noProjects,
      today: TODAY,
    });
    expect(sections.map((s) => s.label)).toEqual([
      "Today",
      "Yesterday",
      "Last 7 days",
      "Earlier",
    ]);
  });

  it("priority: P1 to P4 with names", () => {
    const tasks = [
      task({ priority: "P4" }),
      task({ priority: "P1" }),
      task({ priority: "P3" }),
    ];
    const sections = groupTasks(tasks, "priority", {
      projectNames: noProjects,
      today: TODAY,
    });
    expect(sections.map((s) => s.label)).toEqual([
      "P1 – Urgent",
      "P3 – Medium",
      "P4 – Low",
    ]);
  });

  // Previously sorted alphabetically: Blocked, In Progress, On Hold, To Do.
  it("status: workflow order, not alphabetical", () => {
    const tasks = [
      task({ status: "on_hold" }),
      task({ status: "blocked" }),
      task({ status: "todo" }),
      task({ status: "in_progress" }),
    ];
    const sections = groupTasks(tasks, "status", {
      projectNames: noProjects,
      today: TODAY,
    });
    expect(sections.map((s) => s.label)).toEqual([
      "To Do",
      "In Progress",
      "Blocked",
      "On Hold",
    ]);
  });

  it("project: A–Z, then inactive projects, then no project last", () => {
    const projectNames = new Map([
      ["p-z", "Zebra"],
      ["p-a", "alpha"],
    ]);
    const tasks = [
      task({ project_id: null }),
      task({ project_id: "p-z" }),
      task({ project_id: "p-gone" }),
      task({ project_id: "p-a" }),
    ];
    const sections = groupTasks(tasks, "project", {
      projectNames,
      today: TODAY,
    });
    expect(sections.map((s) => s.label)).toEqual([
      "alpha",
      "Zebra",
      "Inactive project",
      "No project",
    ]);
  });

  it("label: first label only, A–Z, no label last", () => {
    const tasks = [
      task({ id: "none", labels: [] }),
      task({ id: "two", labels: ["work", "admin"] }),
      task({ id: "admin", labels: ["admin"] }),
    ];
    const sections = groupTasks(tasks, "label", {
      projectNames: noProjects,
      today: TODAY,
    });
    expect(sections.map((s) => s.label)).toEqual([
      "#admin",
      "#work",
      "No label",
    ]);
    expect(sections.flatMap((s) => ids(s.tasks)).sort()).toEqual([
      "admin",
      "none",
      "two",
    ]);
  });
});

describe("countOverdue", () => {
  it("counts open tasks due before today", () => {
    const tasks = [
      task({ due_date: "2026-06-20" }),
      task({ due_date: "2026-06-22", status: "in_progress" }),
      task({ due_date: TODAY }),
      task({ due_date: null }),
      task({ due_date: "2026-06-01", status: "done" }),
    ];
    expect(countOverdue(tasks, TODAY)).toBe(2);
  });
});

describe("parseViewOptions / serializeViewOptions", () => {
  it("falls back to the defaults for nothing, bad JSON or a non-object", () => {
    expect(parseViewOptions(null)).toEqual(defaultViewOptions());
    expect(parseViewOptions("{nope")).toEqual(defaultViewOptions());
    expect(parseViewOptions("42")).toEqual(defaultViewOptions());
    expect(parseViewOptions("null")).toEqual(defaultViewOptions());
  });

  it("round-trips valid choices per tab", () => {
    const options = defaultViewOptions();
    options.today = { sort: "priority", group: "due", view: "grid" };
    options.completed = { sort: "title", group: "project", view: "calendar" };
    expect(parseViewOptions(serializeViewOptions(options))).toEqual(options);
  });

  // An older save holds the old Done default (completed_at) as if it was chosen.
  it("drops the sort and group of a save from before the defaults changed, keeping the layout", () => {
    const parsed = parseViewOptions(
      JSON.stringify({
        all: { sort: "priority", group: "label", view: "grid" },
        completed: { sort: "completed_at", group: "none", view: "list" },
      }),
    );
    expect(parsed.all).toEqual({ sort: "due_date", group: "none", view: "grid" });
    expect(parsed.completed.sort).toBe("due_date");
  });

  it("drops an unknown layout and keeps the rest of the tab", () => {
    const parsed = parseViewOptions(
      JSON.stringify({
        version: VIEW_OPTIONS_VERSION,
        today: { sort: "title", group: "none", view: "board" },
      }),
    );
    expect(parsed.today).toEqual({ sort: "title", group: "none", view: "list" });
  });

  it("drops a choice the tab does not offer, keeping the valid half", () => {
    const parsed = parseViewOptions(
      JSON.stringify({
        version: VIEW_OPTIONS_VERSION,
        today: { sort: "created_at", group: "priority" }, // Date added is not on Today
        completed: { sort: "completed_at", group: "status" }, // no Status on Done
        all: "broken",
      }),
    );
    expect(parsed.today).toEqual({
      sort: "due_date",
      group: "priority",
      view: "list",
    });
    expect(parsed.completed).toEqual({
      sort: "completed_at",
      group: "none",
      view: "list",
    });
    expect(parsed.all).toEqual(TAB_VIEW_CONFIG.all.defaults);
  });
});
