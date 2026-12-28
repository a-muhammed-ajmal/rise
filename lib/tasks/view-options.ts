// Sort, group and per-tab defaults for the Tasks page. Pure and UI-agnostic so
// the ordering rules are unit-tested. Dates are Dubai calendar days
// ("yyyy-MM-dd" — pass todayISO() as `today`), so string order is date order.

import { addDaysISO, toDubaiISODate } from "@/lib/format";
import { isOverdueTask } from "@/lib/home";
import type { Task, TaskPriority, TaskStatus } from "@/lib/types/database";

export type TaskTab = "today" | "all" | "completed";
export type TaskSort =
  | "due_date"
  | "priority"
  | "created_at"
  | "title"
  | "estimated"
  | "completed_at";
export type TaskGroup =
  | "none"
  | "due"
  | "completed"
  | "priority"
  | "project"
  | "status"
  | "label";

export type TaskViewMode = "list" | "grid" | "calendar";

export type TabViewOptions = {
  sort: TaskSort;
  group: TaskGroup;
  view: TaskViewMode;
};
export type TaskViewOptions = Record<TaskTab, TabViewOptions>;

/** The fields the sort and group rules read. */
export type ViewTask = Pick<
  Task,
  | "title"
  | "priority"
  | "status"
  | "due_date"
  | "due_time"
  | "created_at"
  | "completed_at"
  | "estimated_time"
  | "project_id"
  | "labels"
>;

export const TASK_TABS: readonly TaskTab[] = ["today", "all", "completed"];

export const VIEW_MODES: readonly TaskViewMode[] = ["list", "grid", "calendar"];

export const SORT_LABELS: Record<TaskSort, string> = {
  due_date: "Due date",
  priority: "Priority",
  created_at: "Date added",
  title: "Title (A–Z)",
  estimated: "Duration",
  completed_at: "Completed",
};

export const GROUP_LABELS: Record<TaskGroup, string> = {
  none: "None",
  due: "Due date",
  completed: "Completed date",
  priority: "Priority",
  project: "Project",
  status: "Status",
  label: "Label",
};

type TabViewConfig = {
  sorts: readonly TaskSort[];
  groups: readonly TaskGroup[];
  defaults: TabViewOptions;
};

/**
 * What each tab can be sorted and grouped by. Every tab starts sorted by due
 * date and not grouped. Today is what is due now, so "Date added" is left out;
 * Done can also be ordered by completion, and has no Status grouping because
 * every row there has the same status.
 */
export const TAB_VIEW_CONFIG: Record<TaskTab, TabViewConfig> = {
  today: {
    sorts: ["due_date", "priority", "estimated", "title"],
    groups: ["none", "due", "priority", "project", "status", "label"],
    defaults: { sort: "due_date", group: "none", view: "list" },
  },
  all: {
    sorts: ["due_date", "priority", "created_at", "estimated", "title"],
    groups: ["none", "due", "priority", "project", "status", "label"],
    defaults: { sort: "due_date", group: "none", view: "list" },
  },
  completed: {
    sorts: ["due_date", "completed_at", "priority", "title"],
    groups: ["none", "completed", "priority", "project", "label"],
    defaults: { sort: "due_date", group: "none", view: "list" },
  },
};

export function isTaskTab(value: unknown): value is TaskTab {
  return value === "today" || value === "all" || value === "completed";
}

export function isTaskSort(value: unknown): value is TaskSort {
  return typeof value === "string" && Object.hasOwn(SORT_LABELS, value);
}

export function isTaskGroup(value: unknown): value is TaskGroup {
  return typeof value === "string" && Object.hasOwn(GROUP_LABELS, value);
}

export function isTaskViewMode(value: unknown): value is TaskViewMode {
  return value === "list" || value === "grid" || value === "calendar";
}

export function defaultViewOptions(): TaskViewOptions {
  return {
    today: { ...TAB_VIEW_CONFIG.today.defaults },
    all: { ...TAB_VIEW_CONFIG.all.defaults },
    completed: { ...TAB_VIEW_CONFIG.completed.defaults },
  };
}

/**
 * How many choices differ from the tab's default — the number shown on the
 * Sort control. Grouping is not counted where it has no effect (calendar).
 */
export function activeViewOptionCount(
  tab: TaskTab,
  options: Pick<TabViewOptions, "sort" | "group">,
  { grouping = true }: { grouping?: boolean } = {},
): number {
  const { defaults } = TAB_VIEW_CONFIG[tab];
  let count = options.sort !== defaults.sort ? 1 : 0;
  if (grouping && options.group !== defaults.group) count += 1;
  return count;
}

// ── Sorting ──────────────────────────────────────────────────────────────────

const PRIORITY_RANK: Record<TaskPriority, number> = {
  P1: 0,
  P2: 1,
  P3: 2,
  P4: 3,
};

/** Newest first; a missing timestamp sorts last. */
function newestFirst(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return b.localeCompare(a);
}

/**
 * Due date ascending (overdue first, undated last); on the same day timed
 * tasks come first in time order, then higher priority, then newest added.
 */
function compareDue(a: ViewTask, b: ViewTask): number {
  if (a.due_date !== b.due_date) {
    if (!a.due_date) return 1;
    if (!b.due_date) return -1;
    return a.due_date.localeCompare(b.due_date);
  }
  if (a.due_time !== b.due_time) {
    if (!a.due_time) return 1;
    if (!b.due_time) return -1;
    return a.due_time.localeCompare(b.due_time);
  }
  const byPriority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (byPriority !== 0) return byPriority;
  return newestFirst(a.created_at, b.created_at);
}

/**
 * Due date on the Done tab: latest first, so what was just finished is at the
 * top and "Load more" adds at the bottom. Undated last; on the same day the
 * newest completion comes first.
 */
function compareDueLatest(a: ViewTask, b: ViewTask): number {
  return (
    newestFirst(a.due_date, b.due_date) ||
    newestFirst(a.completed_at, b.completed_at) ||
    compareDue(a, b)
  );
}

const COMPARATORS: Record<TaskSort, (a: ViewTask, b: ViewTask) => number> = {
  due_date: compareDue,
  priority: (a, b) =>
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || compareDue(a, b),
  created_at: (a, b) => newestFirst(a.created_at, b.created_at),
  title: (a, b) =>
    a.title.localeCompare(b.title, undefined, {
      sensitivity: "base",
      numeric: true,
    }) || compareDue(a, b),
  // Shortest first; tasks without an estimate last.
  estimated: (a, b) => {
    if (a.estimated_time !== b.estimated_time) {
      if (a.estimated_time === null) return 1;
      if (b.estimated_time === null) return -1;
      return a.estimated_time - b.estimated_time;
    }
    return compareDue(a, b);
  },
  completed_at: (a, b) =>
    newestFirst(a.completed_at, b.completed_at) || compareDue(a, b),
};

export function sortTasks<T extends ViewTask>(
  tasks: readonly T[],
  sort: TaskSort,
  tab: TaskTab = "all",
): T[] {
  const latestFirst = tab === "completed" && sort === "due_date";
  return [...tasks].sort(latestFirst ? compareDueLatest : COMPARATORS[sort]);
}

// ── Grouping ─────────────────────────────────────────────────────────────────

export type TaskSection<T> = { key: string; label: string; tasks: T[] };

const PRIORITY_NAMES: Record<TaskPriority, string> = {
  P1: "P1 – Urgent",
  P2: "P2 – High",
  P3: "P3 – Medium",
  P4: "P4 – Low",
};

const STATUS_ORDER: readonly TaskStatus[] = [
  "todo",
  "in_progress",
  "blocked",
  "on_hold",
  "done",
];
const STATUS_NAMES: Record<TaskStatus, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  blocked: "Blocked",
  on_hold: "On Hold",
  done: "Done",
};

const DUE_BUCKETS = [
  "overdue",
  "today",
  "tomorrow",
  "week",
  "later",
  "none",
] as const;
type DueBucket = (typeof DUE_BUCKETS)[number];
const DUE_NAMES: Record<DueBucket, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  week: "Next 7 days",
  later: "Later",
  none: "No date",
};

/** Which due-date section a task belongs to, measured from `today`. */
export function dueBucket(dueDate: string | null, today: string): DueBucket {
  if (!dueDate) return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  if (dueDate === addDaysISO(today, 1)) return "tomorrow";
  if (dueDate <= addDaysISO(today, 7)) return "week";
  return "later";
}

const COMPLETED_BUCKETS = [
  "today",
  "yesterday",
  "week",
  "earlier",
  "none",
] as const;
type CompletedBucket = (typeof COMPLETED_BUCKETS)[number];
const COMPLETED_NAMES: Record<CompletedBucket, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Last 7 days",
  earlier: "Earlier",
  none: "No completion date",
};

/** Which completion section a task belongs to, on the Dubai calendar. */
export function completedBucket(
  completedAt: string | null,
  today: string,
): CompletedBucket {
  if (!completedAt) return "none";
  const at = new Date(completedAt);
  if (Number.isNaN(at.getTime())) return "none";
  const day = toDubaiISODate(at);
  if (day >= today) return "today";
  if (day === addDaysISO(today, -1)) return "yesterday";
  if (day >= addDaysISO(today, -7)) return "week";
  return "earlier";
}

const NO_PROJECT = "__none__";
const INACTIVE_PROJECT = "__inactive__";
const NO_LABEL = "__none__";

type SectionKey = { key: string; label: string; rank: number };

function sectionFor(
  task: ViewTask,
  group: Exclude<TaskGroup, "none">,
  projectNames: ReadonlyMap<string, string>,
  today: string,
): SectionKey {
  switch (group) {
    case "due": {
      const bucket = dueBucket(task.due_date, today);
      return {
        key: bucket,
        label: DUE_NAMES[bucket],
        rank: DUE_BUCKETS.indexOf(bucket),
      };
    }
    case "completed": {
      const bucket = completedBucket(task.completed_at, today);
      return {
        key: bucket,
        label: COMPLETED_NAMES[bucket],
        rank: COMPLETED_BUCKETS.indexOf(bucket),
      };
    }
    case "priority":
      return {
        key: task.priority,
        label: PRIORITY_NAMES[task.priority],
        rank: PRIORITY_RANK[task.priority],
      };
    case "status":
      return {
        key: task.status,
        label: STATUS_NAMES[task.status],
        rank: STATUS_ORDER.indexOf(task.status),
      };
    case "project": {
      if (!task.project_id)
        return { key: NO_PROJECT, label: "No project", rank: 2 };
      const name = projectNames.get(task.project_id);
      // Only active projects are loaded, so an unknown id is an archived or
      // completed project rather than a missing one.
      if (name === undefined)
        return { key: INACTIVE_PROJECT, label: "Inactive project", rank: 1 };
      return { key: task.project_id, label: name, rank: 0 };
    }
    case "label": {
      // A task sits under its first label only, so every task appears once.
      const first = task.labels[0];
      if (!first) return { key: NO_LABEL, label: "No label", rank: 1 };
      return { key: `#${first}`, label: `#${first}`, rank: 0 };
    }
  }
}

/**
 * Splits an already-sorted list into sections, keeping that order inside each.
 * Section order is fixed by kind: due date and completion run in time order,
 * priority P1→P4, status by workflow, and projects and labels A–Z with the
 * "none" section last. Empty sections are never returned.
 */
export function groupTasks<T extends ViewTask>(
  tasks: readonly T[],
  group: TaskGroup,
  {
    projectNames,
    today,
  }: { projectNames: ReadonlyMap<string, string>; today: string },
): TaskSection<T>[] {
  if (group === "none")
    return tasks.length > 0
      ? [{ key: "all", label: "", tasks: [...tasks] }]
      : [];

  const sections = new Map<string, SectionKey & { tasks: T[] }>();
  for (const task of tasks) {
    const section = sectionFor(task, group, projectNames, today);
    const existing = sections.get(section.key);
    if (existing) existing.tasks.push(task);
    else sections.set(section.key, { ...section, tasks: [task] });
  }

  return [...sections.values()]
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.label.localeCompare(b.label, undefined, {
          sensitivity: "base",
          numeric: true,
        }),
    )
    .map(({ key, label, tasks: sectionTasks }) => ({
      key,
      label,
      tasks: sectionTasks,
    }));
}

/** Open tasks due before today. */
export function countOverdue(
  tasks: readonly Pick<Task, "status" | "due_date">[],
  today: string,
): number {
  return tasks.filter(
    (task) => task.status !== "done" && isOverdueTask(task, today),
  ).length;
}

// ── Remembered choices ───────────────────────────────────────────────────────

export const VIEW_OPTIONS_STORAGE_KEY = "rise-task-view-options";

/**
 * Raised when the default sort or group changes. All tabs are saved together,
 * so an older save holds the old defaults next to real choices; its sorts and
 * groups are dropped once and only the layouts are kept.
 */
export const VIEW_OPTIONS_VERSION = 2;

/**
 * Stored choices, validated tab by tab: anything missing, malformed or not
 * offered on that tab falls back to the tab's default.
 */
export function parseViewOptions(raw: string | null): TaskViewOptions {
  const options = defaultViewOptions();
  if (!raw) return options;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return options;
  }
  if (typeof parsed !== "object" || parsed === null) return options;

  const current = Reflect.get(parsed, "version") === VIEW_OPTIONS_VERSION;
  for (const tab of TASK_TABS) {
    const stored: unknown = Reflect.get(parsed, tab);
    if (typeof stored !== "object" || stored === null) continue;
    const sort: unknown = Reflect.get(stored, "sort");
    const group: unknown = Reflect.get(stored, "group");
    const view: unknown = Reflect.get(stored, "view");
    const { sorts, groups } = TAB_VIEW_CONFIG[tab];
    if (current && isTaskSort(sort) && sorts.includes(sort))
      options[tab].sort = sort;
    if (current && isTaskGroup(group) && groups.includes(group))
      options[tab].group = group;
    if (isTaskViewMode(view)) options[tab].view = view;
  }
  return options;
}

export function serializeViewOptions(options: TaskViewOptions): string {
  return JSON.stringify({ version: VIEW_OPTIONS_VERSION, ...options });
}
