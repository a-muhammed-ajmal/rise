"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ChevronRight, Star } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { IconTile } from "@/components/ui/icon-tile";
import { TaskCard } from "@/components/productivity/task-card";

import { useTodayData } from "@/components/dashboard/today-data-provider";
import { todayISO } from "@/lib/format";
import { completeWithUndo } from "@/lib/tasks/complete-with-undo";

import { toast } from "sonner";
import type { Task } from "@/lib/types/database";

// Loaded on demand — see the note in tasks-dashboard-section.tsx. Both
// sections point at the same chunk, so the first tap fetches it once.
const TaskPopup = dynamic(
  () => import("@/components/productivity/task-popup").then((m) => m.TaskPopup),
  { ssr: false },
);

const MAX_FOCUS_TASKS = 3;

export function FocusTasksSection() {
  const {
    tasks: { tasks, loading, createTask, completeTask, restoreTasks, refresh },
    projects: { projects },
  } = useTodayData();
  // Snapshot, not an id looked up in `tasks`: unfocusing or rescheduling a task
  // would drop it out of this section's list and unmount the popup mid-save.
  const [detailTask, setDetailTask] = useState<Task | null>(null);

  const safeTasks = useMemo(() => (Array.isArray(tasks) ? tasks : []), [tasks]);

  const focusTasks = useMemo(() => {
    const today = todayISO();
    return safeTasks
      .filter((task) => task.is_focus && task.focus_date === today)
      .slice(0, MAX_FOCUS_TASKS);
  }, [safeTasks]);

  const projectNameById = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects],
  );

  const openDetail = useCallback((task: Task) => {
    setDetailTask(task);
  }, []);

  const handleComplete = useCallback(
    (id: string) => {
      void completeWithUndo({
        ids: [id],
        tasks: safeTasks,
        complete: ([taskId]) => completeTask(taskId),
        restore: restoreTasks,
      });
    },
    [safeTasks, completeTask, restoreTasks],
  );

  const handleCreateTask = useCallback(
    async (data: Parameters<typeof createTask>[0]) => {
      try {
        await createTask(data);
        toast.success("Task added");
      } catch {
        toast.error("Failed to create task");
      }
    },
    [createTask],
  );

  // The popup stays outside the card: unfocusing the last task from inside it
  // swaps the card for the one-line link, and must not close the popup.
  return (
    <>
      {loading ? (
        <div role="status" aria-busy="true">
          <Skeleton className="h-11 w-full rounded-lg" />
          <span className="sr-only">Loading focus tasks</span>
        </div>
      ) : focusTasks.length === 0 ? (
        <Link
          href="/productivity"
          className="tone-tasks home-focus-empty slide-up stagger-1 flex min-h-11 items-center gap-2.5 rounded-lg border border-dashed px-3 text-sm font-medium text-muted-foreground"
        >
          <Star className="size-4 shrink-0 text-mod-tasks" aria-hidden="true" />
          <span className="min-w-0 flex-1">Choose today&apos;s focus</span>
          <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
      ) : (
        <Card className="home-card tone-tasks slide-up stagger-1" aria-label="Today's focus">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2.5 text-base font-semibold">
              <IconTile icon={Star} tone="tasks" />
              Today&apos;s Focus
            </CardTitle>

            <span className="text-xs font-medium text-muted-foreground">
              {focusTasks.length}/{MAX_FOCUS_TASKS}
            </span>
          </CardHeader>

          <CardContent className="space-y-2">
            {focusTasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                onComplete={handleComplete}
                onOpenDetail={openDetail}
                projectName={task.project_id ? projectNameById.get(task.project_id) ?? null : null}
                view="list"
              />
            ))}
          </CardContent>
        </Card>
      )}

      {detailTask && (
        <TaskPopup
          task={detailTask}
          projects={projects}
          defaultProjectId={null}
          onClose={() => setDetailTask(null)}
          onCreate={handleCreateTask}
          refresh={refresh}
        />
      )}
    </>
  );
}

export default FocusTasksSection;
