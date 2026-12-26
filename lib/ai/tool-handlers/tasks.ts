// Tasks: create, list, update, complete, duplicate, delete, and the bulk task tools.
//
// Every query filters by user_id itself: the MCP path runs these handlers
// with a service-role client that bypasses RLS.
import { z } from "zod";
import { isSupportedRule } from "@/lib/recurrence";
import {
  completeTasks,
  nextTaskLabel,
  removeNextTasks,
  type NextTask,
} from "@/lib/tasks/completion";
import type { Database } from "@/lib/types/database";
import { dbErr, badInput, isOwnedBy, notOwned, softDeleteRecord, type ToolHandlers } from "./shared";
import { dateStr, taskAreas, uuid, reminderDatetime } from "./schemas";

const SubtaskInput = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(1).max(300),
  done: z.boolean().optional(),
});

const dueTime = z
  .string()
  .regex(/^\d{2}:\d{2}$/)
  .optional()
  .nullable();

const recurrenceRule = z.string().max(200).optional().nullable();

// Says what is supported, so that the model can correct the rule.
const BAD_RECURRENCE = {
  success: false,
  message:
    "Invalid input: this recurrence rule is not supported. Use FREQ=DAILY, WEEKLY, MONTHLY or YEARLY with, if needed, INTERVAL=<n>, BYDAY=MO,TU,... (WEEKLY only), UNTIL=YYYYMMDD and COUNT=<n>. MONTHLY and YEARLY repeat on the day of due_date.",
};

const CreateTaskInput = z.object({
  title: z.string().min(1).max(500),
  priority: z.enum(["P1", "P2", "P3", "P4"]).optional(),
  due_date: dateStr.optional().nullable(),
  due_time: dueTime,
  status: z
    .enum(["todo", "in_progress", "blocked", "on_hold", "done"])
    .optional(),
  description: z.string().max(5000).optional().nullable(),
  estimated_time: z.number().int().min(0).max(1440).optional().nullable(),
  recurrence: recurrenceRule,
  reminder: reminderDatetime.optional().nullable(),
  area: z.enum(taskAreas).optional(),
  project_id: z.string().uuid().optional().nullable(),
  subtasks: z.array(SubtaskInput).max(50).optional(),
});

const CompleteTaskInput = z.object({
  task_id: z.string().uuid(),
});

const ListTasksInput = z.object({
  filter: z.enum(["all", "today"]).optional(),
});

const DeleteTaskInput = z.object({
  task_id: z.string().uuid(),
  task_title: z.string().max(500).optional(),
});

const BulkCompleteInput = z.object({
  task_ids: z.array(z.string().uuid()).min(1).max(100),
});

// Tasks
const UpdateTaskInput = z.object({
  id: uuid,
  title: z.string().min(1).max(500).optional(),
  priority: z.enum(["P1", "P2", "P3", "P4"]).optional(),
  status: z
    .enum(["todo", "in_progress", "blocked", "on_hold", "done"])
    .optional(),
  due_date: dateStr.optional().nullable(),
  due_time: dueTime,
  description: z.string().max(5000).optional().nullable(),
  estimated_time: z.number().int().min(0).max(1440).optional().nullable(),
  recurrence: recurrenceRule,
  reminder: reminderDatetime.optional().nullable(),
  area: z.enum(taskAreas).optional(),
  project_id: uuid.optional().nullable(),
  is_focus: z.boolean().optional(),
  labels: z.array(z.string().max(100)).optional(),
  subtasks: z.array(SubtaskInput).max(50).optional(),
});

const DuplicateTaskInput = z.object({ task_id: uuid });

const BulkUpdatePriorityInput = z.object({
  task_ids: z.array(uuid).min(1).max(100),
  priority: z.enum(["P1", "P2", "P3", "P4"]),
});

const ALREADY_DONE = {
  success: false,
  message: "Task not found, or already completed",
};

/** What a completion added, for the end of a message; empty when nothing. */
function repeatNote(next: NextTask[]): string {
  if (next.length === 0) return "";
  if (next.length === 1) {
    return `. "${next[0].title}" repeats — next one: ${nextTaskLabel(next[0])}`;
  }
  return `. ${next.length} of them repeat, and their next ones were added`;
}

export const taskHandlers = {
  create_task: async ({ input, supabase, userId }) => {
    const p = CreateTaskInput.safeParse(input);
    if (!p.success) return badInput();
    const { recurrence, due_date } = p.data;
    if (recurrence != null && !isSupportedRule(recurrence, due_date)) {
      return BAD_RECURRENCE;
    }
    if (
      p.data.project_id &&
      !(await isOwnedBy(supabase, "projects", p.data.project_id, userId))
    )
      return notOwned("Project");
    // A task created as done is added open and then completed, so it gets its
    // completion time, and its next occurrence if it repeats.
    const done = p.data.status === "done";
    const { error, data } = await supabase
      .from("tasks")
      .insert({
        user_id: userId,
        title: p.data.title,
        priority: p.data.priority ?? "P3",
        due_date: p.data.due_date ?? null,
        due_time: p.data.due_time ?? null,
        status: done ? "todo" : (p.data.status ?? "todo"),
        description: p.data.description ?? null,
        estimated_time: p.data.estimated_time ?? null,
        recurrence: p.data.recurrence ?? null,
        reminder: p.data.reminder ?? null,
        project_id: p.data.project_id ?? null,
        is_starred: false,
        is_focus: false,
        labels: [],
        subtasks: (p.data.subtasks ?? []).map((s) => ({
          id: s.id ?? crypto.randomUUID(),
          title: s.title,
          done: s.done ?? false,
        })),
        attachments: [],
        area: p.data.area ?? "default",
      })
      .select()
      .single();
    if (error) return dbErr("create_task", error);
    if (!done) {
      return {
        success: true,
        message: `Created task: "${p.data.title}"`,
        data,
      };
    }
    try {
      const { next } = await completeTasks(supabase, [data.id], userId);
      return {
        success: true,
        message: `Created completed task: "${p.data.title}"${repeatNote(next)}`,
        data: { ...data, status: "done", next },
      };
    } catch (completeError) {
      console.error("[execute-tool] create_task:", completeError);
      return {
        success: true,
        message: `Created task: "${p.data.title}", but it could not be marked done`,
        data,
      };
    }
  },

  list_tasks: async ({ input, supabase, userId, today }) => {
    const p = ListTasksInput.safeParse(input);
    const filter = p.success ? (p.data.filter ?? "all") : "all";
    let query = supabase
      .from("tasks")
      .select("id, title, priority, due_date, status")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .neq("status", "done");
    if (filter === "today")
      query = query.or(`due_date.eq.${today},due_date.lt.${today}`);
    // 'P1'…'P4' sort ascending to put the highest priority first.
    const { data, error } = await query
      .order("priority", { ascending: true })
      .limit(20);
    if (error) return dbErr("list_tasks", error);
    return {
      success: true,
      message: `Found ${data?.length ?? 0} tasks`,
      data,
    };
  },

  complete_task: async ({ input, supabase, userId }) => {
    const p = CompleteTaskInput.safeParse(input);
    if (!p.success) return badInput();
    try {
      const { completed, next } = await completeTasks(
        supabase,
        [p.data.task_id],
        userId,
      );
      if (completed.length === 0) return ALREADY_DONE;
      return {
        success: true,
        message: `Completed task: "${completed[0].title}"${repeatNote(next)}`,
        data: { next },
      };
    } catch (error) {
      return dbErr("complete_task", error);
    }
  },

  duplicate_task: async ({ input, supabase, userId }) => {
    const p = DuplicateTaskInput.safeParse(input);
    if (!p.success) return badInput();
    const { data: existing } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", p.data.task_id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!existing) return { success: false, message: "Task not found" };
    const { error, data } = await supabase
      .from("tasks")
      .insert({
        user_id: userId,
        title: `${existing.title} (copy)`,
        description: existing.description,
        status: existing.status === "done" ? "todo" : existing.status,
        priority: existing.priority,
        due_date: existing.due_date,
        due_time: existing.due_time,
        project_id: existing.project_id,
        area: existing.area ?? "default",
        recurrence: null,
        reminder: null,
        is_starred: false,
        is_focus: false,
        focus_date: null,
        labels: existing.labels,
        subtasks: [],
        estimated_time: existing.estimated_time,
        attachments: [],
      })
      .select("id, title")
      .single();
    if (error) return dbErr("duplicate_task", error);
    return {
      success: true,
      message: `Duplicated task: "${existing.title}" as "${data?.title}"`,
      data,
    };
  },

  delete_task: async ({ input, supabase, userId }) => {
    const p = DeleteTaskInput.safeParse(input);
    if (!p.success) return badInput();
    return softDeleteRecord(
      supabase,
      "task",
      p.data.task_id,
      userId,
      "delete_task",
    );
  },

  bulk_complete_tasks: async ({ input, supabase, userId }) => {
    const p = BulkCompleteInput.safeParse(input);
    if (!p.success) return badInput();
    try {
      const { completed, next } = await completeTasks(
        supabase,
        p.data.task_ids,
        userId,
      );
      if (completed.length === 0) {
        return {
          success: false,
          message: "No open tasks found: they are done already or do not exist",
        };
      }
      const skipped = new Set(p.data.task_ids).size - completed.length;
      return {
        success: true,
        message:
          `Completed ${completed.length} task${completed.length === 1 ? "" : "s"}` +
          (skipped > 0 ? ` (${skipped} already done or not found)` : "") +
          repeatNote(next),
        data: { next },
      };
    } catch (error) {
      return dbErr("bulk_complete_tasks", error);
    }
  },

  bulk_update_task_priority: async ({ input, supabase, userId }) => {
    const p = BulkUpdatePriorityInput.safeParse(input);
    if (!p.success) return badInput();
    const { error, data } = await supabase
      .from("tasks")
      .update({ priority: p.data.priority })
      .in("id", p.data.task_ids)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .select("id");
    if (error) return dbErr("bulk_update_task_priority", error);
    return {
      success: true,
      message: `Updated priority to ${p.data.priority} for ${data?.length ?? 0} task(s)`,
    };
  },

  update_task: async ({ input, supabase, userId, today }) => {
    const p = UpdateTaskInput.safeParse(input);
    if (!p.success) return badInput();
    const { id, is_focus, subtasks, status, ...rest } = p.data;
    if (rest.recurrence != null) {
      // Without a new due date the rule has to fit the one the task has.
      const { data: stored } =
        rest.due_date === undefined
          ? await supabase
              .from("tasks")
              .select("due_date")
              .eq("id", id)
              .eq("user_id", userId)
              .is("deleted_at", null)
              .maybeSingle()
          : { data: rest };
      if (!isSupportedRule(rest.recurrence, stored?.due_date)) {
        return BAD_RECURRENCE;
      }
    }
    const updates: Database["public"]["Tables"]["tasks"]["Update"] = {
      ...rest,
    };
    // An open status also clears the completion time of a task that was done.
    // "done" is not written here: the other changes are saved first, then the
    // task is completed like any other, so its next occurrence has them too.
    const reopen = status !== undefined && status !== "done";
    if (reopen) {
      updates.status = status;
      updates.completed_at = null;
    }
    if (subtasks) {
      updates.subtasks = subtasks.map((s) => ({
        id: s.id ?? crypto.randomUUID(),
        title: s.title,
        done: s.done ?? false,
      }));
    }
    if (
      rest.project_id &&
      !(await isOwnedBy(supabase, "projects", rest.project_id, userId))
    )
      return notOwned("Project");

    if (is_focus === true) {
      const { data: current } = await supabase
        .from("tasks")
        .select("due_date")
        .eq("id", id)
        .eq("user_id", userId)
        .is("deleted_at", null)
        .maybeSingle();
      if (!current) return { success: false, message: "Task not found" };
      const effectiveDueDate =
        rest.due_date !== undefined ? rest.due_date : current.due_date;
      if (effectiveDueDate && effectiveDueDate > today)
        return {
          success: false,
          message: "Can only focus on tasks due today or with no due date",
        };
      const { count } = await supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("is_focus", true)
        .eq("focus_date", today)
        .is("deleted_at", null);
      if ((count ?? 0) >= 3)
        return {
          success: false,
          message: "You can only focus on 3 tasks a day",
        };
      updates.is_focus = true;
      updates.focus_date = today;
    } else if (is_focus === false) {
      updates.is_focus = false;
      updates.focus_date = null;
    }

    let title: string | undefined;
    if (status !== "done" || Object.keys(updates).length > 0) {
      const { error, data } = await supabase
        .from("tasks")
        .update(updates)
        .eq("id", id)
        .eq("user_id", userId)
        .is("deleted_at", null)
        .select("title")
        .single();
      if (error) return dbErr("update_task", error);
      title = data?.title;
    }
    try {
      // An open task has no next occurrence yet; one it led to is taken back.
      if (reopen) await removeNextTasks(supabase, [id], userId);
      if (status !== "done") {
        return { success: true, message: `Updated task: "${title}"` };
      }
      const { completed, next } = await completeTasks(supabase, [id], userId);
      if (completed.length === 0 && title === undefined) return ALREADY_DONE;
      return {
        success: true,
        message: `Updated task: "${title ?? completed[0].title}"${repeatNote(next)}`,
        data: { next },
      };
    } catch (error) {
      return dbErr("update_task", error);
    }
  },
} satisfies ToolHandlers;
