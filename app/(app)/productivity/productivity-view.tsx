"use client";

import { useLinkedRecord, useLinkParam } from "@/lib/hooks/use-link-param";
import { useState, useMemo, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { todayISO } from "@/lib/format";
import { useTasks } from "@/lib/hooks/use-tasks";
import { useProjects } from "@/lib/hooks/use-projects";
import { useTaskSelection } from "@/lib/hooks/use-task-selection";
import { useTaskViewOptions } from "@/lib/hooks/use-task-view-options";
import {
  countCompletedFocus,
  loadTask,
  type TaskSnapshotData,
} from "@/lib/data/tasks";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import {
  countOverdue,
  groupTasks,
  isTaskTab,
  sortTasks,
  type TaskTab,
} from "@/lib/tasks/view-options";
import { completeWithUndo } from "@/lib/tasks/complete-with-undo";
import { TaskCard } from "@/components/productivity/task-card";
import { TaskViewBar } from "@/components/productivity/task-view-bar";
import { TaskToolbar } from "@/components/productivity/task-toolbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { Fab } from "@/components/ui/fab";
import {
  Plus,
  Inbox,
  List,
  Loader2,
  Star,
  CheckCircle2,
  CheckSquare,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import type { Project, Task } from "@/lib/types/database";

// They load after the list is usable: the popup right away, so the first tap on
// a task opens it at once, and the calendar when it is first shown.
const loadTaskPopup = () => import("@/components/productivity/task-popup");
const TaskPopup = dynamic(() => loadTaskPopup().then((m) => m.TaskPopup), { ssr: false });
const TaskCalendar = dynamic(
  () => import("@/components/productivity/task-calendar").then((m) => m.TaskCalendar),
  { ssr: false },
);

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
    body: "Completed tasks show up here, latest due date first.",
  },
};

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
  // Sort, group and layout are remembered per tab.
  const viewOptions = useTaskViewOptions();
  const { sort: sortBy, group: groupBy, view } = viewOptions.options[filter];
  // The calendar lays tasks out by day, so grouping has nothing to act on there.
  const effectiveGroup = view === "calendar" ? "none" : groupBy;

  const [creatingTask, setCreatingTask] = useState(false);
  // Held as a snapshot, not an id looked up in `tasks`: saving a task that no
  // longer matches the active filter would otherwise unmount the popup
  // mid-save, and the stale id would re-open it on the next tab switch.
  // TaskPopup resolves live data from its own useTasks instance.
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const selection = useTaskSelection();
  const [completedFocusCount, setCompletedFocusCount] = useState(
    initial.completedFocus?.data ?? 0,
  );
  const focusSnapshotConsumed = useRef(false);

  const {
    tasks,
    loading,
    createTask,
    completeTask,
    reopenTask,
    restoreTasks,
    bulkComplete,
    bulkDelete,
    bulkUpdate,
    hasMore,
    loadingMore,
    loadMore,
    refresh,
  } = useTasks(filter, undefined, initial.tasks);

  const { projects } = useProjects(initial.projects);

  useEffect(() => void loadTaskPopup(), []);
  const popupOpen = useRef(false);
  useEffect(() => {
    popupOpen.current = creatingTask || detailTask !== null;
  }, [creatingTask, detailTask]);

  // ?task=<id> — a reminder that was tapped, a copied link or a search result —
  // opens that task, which may be on any tab.
  useLinkedRecord(
    "task",
    async (db, id) => ({ data: await loadTask(db, id), error: null }),
    (task) => {
      if (popupOpen.current) {
        // Another task was opened while this one loaded. Leave it as it is.
        toast(task.title, {
          action: { label: "Open", onClick: () => setDetailTask(task) },
        });
      } else {
        setDetailTask(task);
      }
    },
  );
  useLinkParam("add", (add) => {
    if (add === "task") setCreatingTask(true);
  });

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
    () => sortTasks(tasks, sortBy, filter),
    [tasks, sortBy, filter],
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
  function changeTab(next: TaskTab) {
    setFilter(next);
    selection.exit();
  }

  async function handleLoadMore() {
    try {
      await loadMore();
    } catch (error) {
      console.error("[productivity] load more failed:", error);
      toast.error("Couldn't load more tasks. Please try again.");
    }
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

  function commonCardProps(task: Task) {
    return {
      task,
      onComplete: handleComplete,
      onReopen: handleReopen,
      onOpenDetail: (t: Task) => setDetailTask(t),
      projectName: task.project_id
        ? (projectNameById.get(task.project_id) ?? null)
        : null,
      bulkMode: selection.selecting,
      selected: selection.selectedIds.has(task.id),
      onToggleSelect: selection.toggle,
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

  return (
    <div
      className={cn(
        "module-tone tone-tasks p-3 md:p-5 max-w-2xl space-y-3",
        // Room to scroll the last card clear of the add button, or of the
        // taller bulk toolbar, which both float above the bottom navigation.
        selection.selecting ? "pb-56" : "pb-28",
        selection.selecting ? "md:pb-36" : "md:pb-5",
      )}
    >
      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between slide-up stagger-1">
        <h1 className="text-h1 font-heading tracking-tight flex items-center gap-2.5">
          <IconTile icon={CheckSquare} tone="tasks" size="md" />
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

      {!loading && <TaskViewBar tab={filter} viewOptions={viewOptions} selection={selection} />}

      {selection.selecting && selection.selectedIds.size === 0 && (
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
        <EmptyState
          icon={filter === "completed" ? CheckCircle2 : Inbox}
          tone="tasks"
          title={emptyState.title}
          className="slide-up"
          actions={
            <>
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
            </>
          }
        >
          {emptyState.body}
        </EmptyState>
      ) : view === "calendar" ? (
        <div className="slide-up stagger-3">
          <TaskCalendar
            tasks={processedTasks}
            onComplete={handleComplete}
            onReopen={handleReopen}
            onOpenDetail={(t) => setDetailTask(t)}
            projectNameById={projectNameById}
            bulkMode={selection.selecting}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggle}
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
      {!selection.selecting && (
        <Fab label="Add task" onClick={() => setCreatingTask(true)} />
      )}

      {/* ── Bulk action floating toolbar ────────────────────────────── */}
      <TaskToolbar
        tasks={tasks}
        selectedIds={selection.selectedIds}
        projects={projects}
        // The calendar shows one day at a time: "all" would take unseen tasks.
        onSelectAll={
          view === "calendar"
            ? undefined
            : () => selection.selectAll(tasks.map((t) => t.id))
        }
        onClear={selection.clear}
        onExit={selection.exit}
        onComplete={bulkComplete}
        onRestore={restoreTasks}
        onUpdate={bulkUpdate}
        onDelete={bulkDelete}
        onStatusChange={recountFocus}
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
