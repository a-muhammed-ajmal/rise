"use client";

import { useState, useMemo, useEffect, useRef, type ReactNode } from "react";
import { todayISO } from "@/lib/format";
import { useTasks } from "@/lib/hooks/use-tasks";
import { useProjects } from "@/lib/hooks/use-projects";
import { useTaskViewOptions } from "@/lib/hooks/use-task-view-options";
import {
  countCompletedFocus,
  loadTask,
  type TaskSnapshotData,
} from "@/lib/data/tasks";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import {
  GROUP_LABELS,
  SORT_LABELS,
  TAB_VIEW_CONFIG,
  activeViewOptionCount,
  countOverdue,
  groupTasks,
  isTaskGroup,
  isTaskSort,
  isTaskTab,
  sortTasks,
  type TaskTab,
  type TaskViewMode,
} from "@/lib/tasks/view-options";
import { completeWithUndo } from "@/lib/tasks/complete-with-undo";
import { TaskCard } from "@/components/productivity/task-card";
import { TaskPopup } from "@/components/productivity/task-popup";
import { TaskToolbar } from "@/components/productivity/task-toolbar";
import { TaskCalendar } from "@/components/productivity/task-calendar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Inbox,
  List,
  Loader2,
  Star,
  CheckCircle2,
  LayoutGrid,
  Calendar,
  SlidersHorizontal,
  CheckSquare,
  RotateCcw,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import type { Project, Task } from "@/lib/types/database";

const VIEW_MODE_BUTTONS: Array<{
  mode: TaskViewMode;
  icon: ReactNode;
  label: string;
}> = [
  {
    mode: "list",
    icon: <List className="w-4 h-4" aria-hidden="true" />,
    label: "List view",
  },
  {
    mode: "grid",
    icon: <LayoutGrid className="w-4 h-4" aria-hidden="true" />,
    label: "Grid view",
  },
  {
    mode: "calendar",
    icon: <Calendar className="w-4 h-4" aria-hidden="true" />,
    label: "Calendar view",
  },
];

// Each tab says what it holds and offers the next step when it is empty.
const EMPTY_STATES: Record<TaskTab, { title: string; body: string }> = {
  today: {
    title: "Nothing due today",
    body: "Tasks due today and anything overdue show up here.",
  },
  all: {
    title: "No open tasks",
    body: "Every task you add stays here until you complete it.",
  },
  completed: {
    title: "Nothing completed yet",
    body: "Completed tasks show up here, newest first.",
  },
};

// A removable chip for one active sort or group choice. The pseudo-element
// stretches the tap area to 44px tall without making the chip look bigger.
function OptionChip({
  label,
  clearLabel,
  onClear,
}: {
  label: string;
  clearLabel: string;
  onClear: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="relative inline-flex items-center gap-1 h-8 px-3 rounded-full text-xs font-semibold
                 bg-[var(--mod-tasks-tint)] text-[var(--mod-tasks)]
                 border border-[var(--mod-tasks)]/20 hover:opacity-80 transition-opacity
                 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
      aria-label={clearLabel}
    >
      {label}
      <X className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}

// Loaded for the view's starting state: the Today tab.
export type ProductivityInitial = {
  tasks: ServerSnapshot<TaskSnapshotData> | null;
  projects: ServerSnapshot<Project[]> | null;
  completedFocus: ServerSnapshot<number> | null;
};

export function ProductivityView({
  initial,
}: {
  initial: ProductivityInitial;
}) {
  const [filter, setFilter] = useState<TaskTab>("today");
  const { options, setSort, setGroup, setView, reset } = useTaskViewOptions();
  const tabConfig = TAB_VIEW_CONFIG[filter];
  // Sort, group and layout are remembered per tab.
  const { sort: sortBy, group: groupBy, view } = options[filter];
  // The calendar lays tasks out by day, so grouping has nothing to act on there.
  const groupingApplies = view !== "calendar";
  const effectiveGroup = groupingApplies ? groupBy : "none";
  const activeOptionCount = activeViewOptionCount(filter, options[filter], {
    grouping: groupingApplies,
  });

  const [creatingTask, setCreatingTask] = useState(false);
  // Held as a snapshot, not an id looked up in `tasks`: saving a task that no
  // longer matches the active filter would otherwise unmount the popup
  // mid-save, and the stale id would re-open it on the next tab switch.
  // TaskPopup resolves live data from its own useTasks instance.
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [completedFocusCount, setCompletedFocusCount] = useState(
    initial.completedFocus?.data ?? 0,
  );
  const focusSnapshotConsumed = useRef(false);

  const {
    tasks,
    loading,
    createTask,
    updateTask,
    completeTask,
    reopenTask,
    restoreTasks,
    deleteTask,
    duplicateTask,
    bulkComplete,
    bulkDelete,
    bulkUpdatePriority,
    starTask,
    hasMore,
    loadingMore,
    loadMore,
    refresh,
  } = useTasks(filter, undefined, initial.tasks);

  const { projects } = useProjects(initial.projects);

  const popupOpen = useRef(false);
  useEffect(() => {
    popupOpen.current = creatingTask || detailTask !== null;
  }, [creatingTask, detailTask]);

  // ?task=<id> — a reminder that was tapped, or a copied link — opens that task,
  // which may be on any tab.
  useEffect(() => {
    const url = new URL(window.location.href);
    const taskId = url.searchParams.get("task");
    if (!taskId) return;
    url.searchParams.delete("task");
    window.history.replaceState(null, "", url.pathname + url.search);
    loadTask(createClient(), taskId)
      .then((task) => {
        if (!task) {
          toast.error("That task no longer exists");
        } else if (popupOpen.current) {
          // Another task was opened while this one loaded. Leave it as it is.
          toast(task.title, {
            action: { label: "Open", onClick: () => setDetailTask(task) },
          });
        } else {
          setDetailTask(task);
        }
      })
      .catch((error) => {
        console.error("[productivity] linked task failed to load:", error);
        toast.error("Couldn't open the task. Please try again.");
      });
  }, []);

  const projectNameById = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects],
  );

  const today = todayISO();

  // Overdue count for the Today tab. Today and All both hold every open
  // overdue task, so either can refresh it; on Done the last count stays. Rows
  // left from the Done tab while the next list loads are skipped.
  const [overdueCount, setOverdueCount] = useState(() =>
    countOverdue(initial.tasks?.data.tasks ?? [], todayISO()),
  );
  const openRowsLoaded =
    filter !== "completed" &&
    !loading &&
    tasks.every((t) => t.status !== "done");
  const liveOverdue = openRowsLoaded
    ? countOverdue(tasks, today)
    : overdueCount;
  if (liveOverdue !== overdueCount) setOverdueCount(liveOverdue);

  const processedTasks = useMemo(
    () => sortTasks(tasks, sortBy),
    [tasks, sortBy],
  );

  // Today's focus section
  const starredTodayTasks = useMemo(
    () =>
      filter === "today"
        ? processedTasks
            .filter((t) => t.is_focus && t.focus_date === today)
            .slice(0, 3)
        : [],
    [processedTasks, filter, today],
  );
  const regularTasks = useMemo(() => {
    const starredIds = new Set(starredTodayTasks.map((t) => t.id));
    return processedTasks.filter((t) => !starredIds.has(t.id));
  }, [processedTasks, starredTodayTasks]);

  const sections = useMemo(
    () =>
      groupTasks(regularTasks, effectiveGroup, {
        projectNames: projectNameById,
        today,
      }),
    [regularTasks, effectiveGroup, projectNameById, today],
  );

  // Completed focus count (for progress bar). The server snapshot stands in for
  // the first run only; returning to the Today tab always recounts.
  useEffect(() => {
    const useSnapshot =
      !focusSnapshotConsumed.current && isFreshSnapshot(initial.completedFocus);
    focusSnapshotConsumed.current = true;
    if (filter !== "today" || useSnapshot) return;
    countCompletedFocus(createClient(), todayISO())
      .then(setCompletedFocusCount)
      .catch((error) =>
        console.error("[productivity] focus count failed:", error),
      );
  }, [filter, initial.completedFocus]);

  // Completing or restoring a focus task moves the progress bar; the list
  // refetch does not recount it.
  function recountFocus() {
    if (filter !== "today") return;
    countCompletedFocus(createClient(), todayISO())
      .then(setCompletedFocusCount)
      .catch((error) =>
        console.error("[productivity] focus count failed:", error),
      );
  }

  // ── View helpers ───────────────────────────────────────────────────────────
  function exitBulkMode() {
    setBulkMode(false);
    setSelectedIds(new Set());
  }

  function changeTab(next: TaskTab) {
    setFilter(next);
    exitBulkMode();
  }

  async function handleLoadMore() {
    try {
      await loadMore();
    } catch (error) {
      console.error("[productivity] load more failed:", error);
      toast.error("Couldn't load more tasks. Please try again.");
    }
  }

  function changeView(next: TaskViewMode) {
    setView(filter, next);
    // Calendar cards cannot be selected, so a selection would be invisible there.
    if (next === "calendar") exitBulkMode();
  }

  // ── Single-task actions ────────────────────────────────────────────────────
  async function handleComplete(id: string) {
    await completeWithUndo({
      ids: [id],
      tasks,
      complete: ([taskId]) => completeTask(taskId),
      restore: restoreTasks,
      onChange: recountFocus,
    });
  }

  async function handleReopen(id: string) {
    try {
      const removed = await reopenTask(id);
      toast.success("Task reopened", {
        description:
          removed > 0 ? "Its next occurrence was removed." : undefined,
      });
    } catch (error) {
      console.error("[productivity] reopen failed:", error);
      toast.error("Couldn't reopen the task. Please try again.");
    }
  }

  // ── Bulk helpers ───────────────────────────────────────────────────────────
  function toggleBulkMode() {
    setBulkMode((v) => !v);
    setSelectedIds(new Set());
  }

  function toggleSelectTask(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkComplete() {
    const done = await completeWithUndo({
      ids: Array.from(selectedIds),
      tasks,
      complete: bulkComplete,
      restore: restoreTasks,
      onChange: recountFocus,
    });
    if (done) setSelectedIds(new Set());
  }

  async function handleBulkDelete() {
    const count = selectedIds.size;
    try {
      await bulkDelete(Array.from(selectedIds));
      setSelectedIds(new Set());
      toast.success(
        `${count} task${count !== 1 ? "s" : ""} moved to the recycle bin`,
      );
    } catch (error) {
      console.error("[productivity] bulk delete failed:", error);
      toast.error("Couldn't delete the selected tasks. Please try again.");
    }
  }

  async function handleBulkPriority(p: Task["priority"]) {
    try {
      await bulkUpdatePriority(Array.from(selectedIds), p);
      setSelectedIds(new Set());
      toast.success("Priority updated");
    } catch (error) {
      console.error("[productivity] bulk priority failed:", error);
      toast.error("Couldn't update the priority. Please try again.");
    }
  }

  function commonCardProps(task: Task) {
    return {
      task,
      onComplete: handleComplete,
      onReopen: handleReopen,
      onUpdate: updateTask,
      onDelete: deleteTask,
      onDuplicate: duplicateTask,
      onStar: starTask,
      onOpenDetail: (t: Task) => setDetailTask(t),
      projectName: task.project_id
        ? (projectNameById.get(task.project_id) ?? null)
        : null,
      bulkMode,
      selected: selectedIds.has(task.id),
      onToggleSelect: toggleSelectTask,
    };
  }

  // ── Task list renderer ─────────────────────────────────────────────────────
  function renderTaskGroup(groupedTasks: Task[]) {
    if (view === "grid") {
      return (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {groupedTasks.map((task) => (
            <TaskCard key={task.id} {...commonCardProps(task)} view="grid" />
          ))}
        </div>
      );
    }
    return (
      <div className="space-y-2">
        {groupedTasks.map((task) => (
          <TaskCard key={task.id} {...commonCardProps(task)} view="list" />
        ))}
      </div>
    );
  }

  const emptyState = EMPTY_STATES[filter];
  const sortIsDefault = sortBy === tabConfig.defaults.sort;
  const groupIsDefault =
    !groupingApplies || groupBy === tabConfig.defaults.group;

  return (
    <div
      className={cn(
        "module-tone tone-tasks p-3 md:p-5 max-w-2xl space-y-3",
        // Room to scroll the last card clear of the add button, or of the
        // taller bulk toolbar, which both float above the bottom navigation.
        bulkMode ? "pb-48" : "pb-28",
        "md:pb-5",
      )}
    >
      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between slide-up stagger-1">
        <h1 className="text-h1 font-heading tracking-tight flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-mod-tasks-tint flex items-center justify-center">
            <Inbox className="w-4 h-4 text-mod-tasks" />
          </div>
          Tasks
        </h1>
        <Button
          onClick={() => setCreatingTask(true)}
          size="sm"
          className="gap-1.5"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          New
        </Button>
      </div>

      {/* ── Filter tabs ────────────────────────────────────────────── */}
      <div className="slide-up stagger-2">
        <Tabs
          value={filter}
          onValueChange={(v) => {
            if (isTaskTab(v)) changeTab(v);
          }}
        >
          <TabsList className="w-full">
            <TabsTrigger value="today" className="flex-1 gap-1.5">
              <Star className="w-3.5 h-3.5" aria-hidden="true" /> Today
              {overdueCount > 0 && (
                <>
                  <span
                    className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums bg-[var(--color-danger-tint)] text-[var(--color-danger)]"
                    aria-hidden="true"
                  >
                    {overdueCount}
                  </span>
                  <span className="sr-only">, {overdueCount} overdue</span>
                </>
              )}
            </TabsTrigger>
            <TabsTrigger value="all" className="flex-1 gap-1.5">
              <List className="w-3.5 h-3.5" aria-hidden="true" /> All
            </TabsTrigger>
            <TabsTrigger value="completed" className="flex-1 gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Done
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* ── Compact toolbar ────────────────────────────────────────── */}
      {!loading && (
        <div className="flex items-center gap-2 slide-up stagger-2">
          {/* View mode — 3 icon buttons, 44px each */}
          <div
            role="group"
            aria-label="Layout"
            className="flex items-center rounded-lg border border-border overflow-hidden shrink-0"
          >
            {VIEW_MODE_BUTTONS.map(({ mode, icon, label }) => (
              <button
                key={mode}
                type="button"
                onClick={() => changeView(mode)}
                className={cn(
                  "inline-flex items-center justify-center size-11 transition-colors",
                  view === mode
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-accent text-muted-foreground",
                )}
                aria-label={label}
                aria-pressed={view === mode}
              >
                {icon}
              </button>
            ))}
          </div>

          {/* Sort + Group — the count says how many choices differ from this tab's default */}
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "inline-flex items-center gap-1.5 h-11 px-3 text-xs rounded-md border transition-colors font-medium",
                activeOptionCount > 0
                  ? "border-[var(--brand)]/50 bg-[var(--brand-tint)] text-[var(--brand-text)]"
                  : "border-border bg-background hover:bg-accent text-foreground",
              )}
              aria-label={
                activeOptionCount > 0
                  ? `Sort and group, ${activeOptionCount} changed from default`
                  : "Sort and group"
              }
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span>Sort</span>
              {activeOptionCount > 0 && (
                <span
                  className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full text-[11px] font-semibold tabular-nums bg-brand-action text-white"
                  aria-hidden="true"
                >
                  {activeOptionCount}
                </span>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">
                  Sort by
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={sortBy}
                  onValueChange={(value) => {
                    if (isTaskSort(value)) setSort(filter, value);
                  }}
                >
                  {tabConfig.sorts.map((value) => (
                    <DropdownMenuRadioItem
                      key={value}
                      value={value}
                      className="min-h-11 text-sm md:min-h-9"
                    >
                      {SORT_LABELS[value]}
                      {value === tabConfig.defaults.sort && (
                        <span className="text-xs text-muted-foreground">
                          (default)
                        </span>
                      )}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              {groupingApplies && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="text-xs">
                      Group by
                    </DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={groupBy}
                      onValueChange={(value) => {
                        if (isTaskGroup(value)) setGroup(filter, value);
                      }}
                    >
                      {tabConfig.groups.map((value) => (
                        <DropdownMenuRadioItem
                          key={value}
                          value={value}
                          className="min-h-11 text-sm md:min-h-9"
                        >
                          {GROUP_LABELS[value]}
                          {value === tabConfig.defaults.group && (
                            <span className="text-xs text-muted-foreground">
                              (default)
                            </span>
                          )}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </>
              )}
              {activeOptionCount > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => reset(filter)}
                    className="min-h-11 gap-2 text-sm md:min-h-9"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Reset to default
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Bulk select toggle — pushed to the right; calendar cards cannot be selected */}
          {view !== "calendar" && (
            <button
              type="button"
              onClick={toggleBulkMode}
              className={cn(
                "ml-auto inline-flex items-center gap-1.5 h-11 px-3 text-xs rounded-md border transition-colors font-medium",
                bulkMode
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-accent text-foreground",
              )}
              aria-pressed={bulkMode}
            >
              {bulkMode ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <CheckSquare className="w-4 h-4" aria-hidden="true" />
              )}
              {bulkMode ? "Cancel" : "Select"}
            </button>
          )}
        </div>
      )}

      {/* ── Active sort / group chips ───────────────────────────────── */}
      {!loading && activeOptionCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 slide-up">
          {!sortIsDefault && (
            <OptionChip
              label={`Sort: ${SORT_LABELS[sortBy]}`}
              clearLabel={`Clear sort: ${SORT_LABELS[sortBy]}, back to ${SORT_LABELS[tabConfig.defaults.sort]}`}
              onClear={() => setSort(filter, tabConfig.defaults.sort)}
            />
          )}
          {!groupIsDefault && (
            <OptionChip
              label={`Group: ${GROUP_LABELS[groupBy]}`}
              clearLabel={`Clear group: ${GROUP_LABELS[groupBy]}`}
              onClear={() => setGroup(filter, tabConfig.defaults.group)}
            />
          )}
          {activeOptionCount > 1 && (
            <button
              type="button"
              onClick={() => reset(filter)}
              className="relative h-8 px-2 text-xs font-medium text-[var(--brand-text)] hover:underline before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
            >
              Reset
            </button>
          )}
        </div>
      )}

      {bulkMode && selectedIds.size === 0 && (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          Tap tasks to select them.
        </p>
      )}

      {/* ── Task content ────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2
            className="w-6 h-6 animate-spin text-mod-tasks"
            aria-hidden="true"
          />
          <span className="sr-only">Loading tasks</span>
        </div>
      ) : tasks.length === 0 ? (
        <div className="text-center py-16 space-y-2 slide-up">
          <div className="w-16 h-16 rounded-2xl bg-mod-tasks-tint flex items-center justify-center mx-auto mb-3">
            {filter === "completed" ? (
              <CheckCircle2
                className="w-8 h-8 text-mod-tasks"
                aria-hidden="true"
              />
            ) : (
              <Inbox className="w-8 h-8 text-mod-tasks" aria-hidden="true" />
            )}
          </div>
          <p className="text-sm font-semibold text-foreground">
            {emptyState.title}
          </p>
          <p className="text-muted-foreground text-sm">{emptyState.body}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {filter !== "completed" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCreatingTask(true)}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add a task
              </Button>
            )}
            {filter === "today" && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => changeTab("all")}
              >
                See all tasks
              </Button>
            )}
            {filter === "completed" && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => changeTab("today")}
              >
                Go to Today
              </Button>
            )}
          </div>
        </div>
      ) : view === "calendar" ? (
        <div className="slide-up stagger-3">
          <TaskCalendar
            tasks={processedTasks}
            onComplete={handleComplete}
            onReopen={handleReopen}
            onUpdate={updateTask}
            onDelete={deleteTask}
            onDuplicate={duplicateTask}
            onStar={starTask}
            onOpenDetail={(t) => setDetailTask(t)}
            projectNameById={projectNameById}
          />
        </div>
      ) : (
        <div className="slide-up stagger-3 space-y-4">
          {/* Today's Focus section */}
          {filter === "today" && starredTodayTasks.length > 0 && (
            <div className="space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Star
                      className="w-3.5 h-3.5 fill-[var(--color-warning)] text-[var(--color-warning)]"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-[var(--color-warning)] uppercase tracking-wide">
                      Focus
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {completedFocusCount}/
                    {starredTodayTasks.length + completedFocusCount} done
                  </span>
                </div>
                <Progress
                  value={
                    starredTodayTasks.length + completedFocusCount > 0
                      ? (completedFocusCount /
                          (starredTodayTasks.length + completedFocusCount)) *
                        100
                      : 0
                  }
                  className="h-1.5"
                />
              </div>

              {renderTaskGroup(starredTodayTasks)}

              {regularTasks.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-xs text-muted-foreground">
                    Other tasks
                  </span>
                  <div className="h-px flex-1 bg-border" />
                </div>
              )}
            </div>
          )}

          {/* Sections — one unlabelled section when not grouped */}
          {sections.map((section) => (
            <section
              key={section.key}
              className="space-y-2"
              aria-label={effectiveGroup !== "none" ? section.label : undefined}
            >
              {effectiveGroup !== "none" && (
                <div className="flex items-center gap-2">
                  <h3
                    className={cn(
                      "text-xs font-semibold uppercase tracking-wide",
                      section.key === "overdue"
                        ? "text-[var(--color-danger)]"
                        : "text-muted-foreground",
                    )}
                  >
                    {section.label}
                  </h3>
                  <Badge
                    variant="outline"
                    className="text-xs h-5 px-1.5 tabular-nums"
                  >
                    {section.tasks.length}
                  </Badge>
                  <div className="h-px flex-1 bg-border" />
                </div>
              )}
              {renderTaskGroup(section.tasks)}
            </section>
          ))}

          {!(filter === "completed" && hasMore) && (
            <p className="text-xs text-center text-muted-foreground pt-2">
              {tasks.length} task{tasks.length !== 1 ? "s" : ""}
            </p>
          )}
        </div>
      )}

      {/* Done loads the newest completions a page at a time */}
      {filter === "completed" && hasMore && !loading && tasks.length > 0 && (
        <div className="flex flex-col items-center gap-2 pt-1">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            Showing the {tasks.length} most recently completed tasks
          </p>
          <Button
            variant="outline"
            onClick={handleLoadMore}
            disabled={loadingMore}
          >
            {loadingMore && (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            )}
            {loadingMore ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}

      {/* ── Mobile FAB — hidden during bulk mode; clears the nav and its safe area ── */}
      {!bulkMode && (
        <button
          type="button"
          onClick={() => setCreatingTask(true)}
          className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] right-4 md:hidden w-14 h-14 rounded-full bg-brand-action text-white shadow-brand transition-all hover:bg-brand-hover active:scale-95 flex items-center justify-center z-40"
          aria-label="Add task"
        >
          <Plus className="w-6 h-6" aria-hidden="true" />
        </button>
      )}

      {/* ── Bulk action floating toolbar ────────────────────────────── */}
      <TaskToolbar
        selectedCount={selectedIds.size}
        totalCount={tasks.length}
        canComplete={filter !== "completed"}
        onSelectAll={() => setSelectedIds(new Set(tasks.map((t) => t.id)))}
        onComplete={handleBulkComplete}
        onDelete={() => setConfirmBulkDelete(true)}
        onSetPriority={handleBulkPriority}
        onClearSelection={exitBulkMode}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        onOpenChange={setConfirmBulkDelete}
        title={`Delete ${selectedIds.size} task${selectedIds.size !== 1 ? "s" : ""}?`}
        description="They will move to the recycle bin and can be restored."
        confirmLabel="Delete"
        onConfirm={() => {
          void handleBulkDelete();
        }}
      />

      {/* ── Task popup ──────────────────────────────────────────────── */}
      {(detailTask || creatingTask) && (
        <TaskPopup
          key={detailTask?.id ?? "new"}
          task={detailTask}
          projects={projects}
          defaultProjectId={null}
          onClose={() => {
            setDetailTask(null);
            setCreatingTask(false);
          }}
          onCreate={async (data) => {
            await createTask({ ...data, project_id: data.project_id ?? null });
            toast.success("Task added");
          }}
          refresh={refresh}
        />
      )}
    </div>
  );
}
