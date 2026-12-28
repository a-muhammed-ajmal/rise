import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { Project, Task } from "@/lib/types/database";

const { toast } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/format", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/format")>()),
  todayISO: () => "2099-06-23",
}));

import { TaskToolbar } from "./task-toolbar";

function task(over: Partial<Task> & { id: string }): Task {
  return {
    user_id: "u1",
    title: `Task ${over.id}`,
    description: null,
    status: "todo",
    priority: "P4",
    due_date: null,
    due_time: null,
    completed_at: null,
    project_id: null,
    area: "default",
    labels: [],
    subtasks: [],
    attachments: [],
    recurrence: null,
    reminder: null,
    estimated_time: null,
    is_starred: false,
    is_focus: false,
    focus_date: null,
    is_completed: false,
    deleted_at: null,
    created_at: "2099-06-01T00:00:00Z",
    updated_at: "2099-06-01T00:00:00Z",
    ...over,
  };
}

const project: Project = {
  id: "p1",
  user_id: "u1",
  name: "Villa fit-out",
  description: null,
  color: "#3b82f6",
  status: "active",
  category: "professional",
  goal_id: null,
  deleted_at: null,
  created_at: "2099-06-01T00:00:00Z",
  updated_at: "2099-06-01T00:00:00Z",
};

const props = {
  projects: [project],
  onSelectAll: vi.fn(),
  onClear: vi.fn(),
  onExit: vi.fn(),
  onComplete: vi.fn().mockResolvedValue([]),
  onRestore: vi.fn().mockResolvedValue(0),
  onUpdate: vi.fn().mockResolvedValue(undefined),
  onDelete: vi.fn().mockResolvedValue(undefined),
};

const tasks = [
  task({ id: "a", due_date: "2099-06-25", due_time: "17:00:00" }),
  task({ id: "b" }),
  task({ id: "c" }),
];

function show(over: Partial<Parameters<typeof TaskToolbar>[0]> = {}) {
  return render(
    <TaskToolbar
      {...props}
      tasks={tasks}
      selectedIds={new Set(["a", "b"])}
      {...over}
    />,
  );
}

async function choose(menu: string, item: string) {
  fireEvent.click(screen.getByRole("button", { name: menu }));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

describe("TaskToolbar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(cleanup);

  it("is hidden until a task on screen is selected", () => {
    show({ selectedIds: new Set(["gone"]) });
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("offers every action for open tasks", () => {
    show();
    for (const name of [
      "Complete",
      "Priority",
      "Date",
      "Reminder",
      "Project",
      "Delete",
    ]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    expect(screen.getByText("2 selected")).toBeTruthy();
    expect(screen.getByText("Select all (3)")).toBeTruthy();
  });

  it("changes the priority and keeps the selection", async () => {
    show();
    await choose("Priority", "P1 – Urgent");
    expect(props.onUpdate).toHaveBeenCalledWith([
      { ids: ["a", "b"], patch: { priority: "P1" } },
    ]);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(props.onClear).not.toHaveBeenCalled();
  });

  it("moves the due date", async () => {
    show();
    await choose("Date", "Tomorrow");
    expect(props.onUpdate).toHaveBeenCalledWith([
      { ids: ["a", "b"], patch: { due_date: "2099-06-24" } },
    ]);
  });

  it("opens the date picker and saves the chosen day", async () => {
    show();
    await choose("Date", "Pick a date…");
    fireEvent.click(screen.getByRole("button", { name: "June 30, 2099" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onUpdate).toHaveBeenCalledWith([
      { ids: ["a", "b"], patch: { due_date: "2099-06-30" } },
    ]);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("sets reminders before each due time and says what was skipped", async () => {
    show();
    await choose("Reminder", "1 hour before due");
    expect(props.onUpdate).toHaveBeenCalledWith([
      { ids: ["a"], patch: { reminder: "2099-06-25T12:00:00.000Z" } },
    ]);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Reminder set for 1 task", {
        description: "1 skipped: no due date, or that time has passed.",
      }),
    );
  });

  it("saves nothing when no selected task can have that reminder", async () => {
    show({ selectedIds: new Set(["b"]) });
    await choose("Reminder", "1 day before due");
    expect(props.onUpdate).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });

  it("picks one reminder time for all, in Dubai time", async () => {
    show();
    await choose("Reminder", "Pick date and time…");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onUpdate).toHaveBeenCalledWith([
      { ids: ["a", "b"], patch: { reminder: "2099-06-24T05:00:00.000Z" } },
    ]);
  });

  it("moves tasks to a project, and out of one", async () => {
    show();
    await choose("Project", "Villa fit-out");
    expect(props.onUpdate).toHaveBeenCalledWith([
      { ids: ["a", "b"], patch: { project_id: "p1", area: "professional" } },
    ]);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await choose("Project", "No project");
    expect(props.onUpdate).toHaveBeenLastCalledWith([
      { ids: ["a", "b"], patch: { project_id: null } },
    ]);
  });

  it("says so when an edit fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    props.onUpdate.mockRejectedValueOnce(new Error("offline"));
    show();
    await choose("Reminder", "Remove reminder");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("deletes only after confirming", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(props.onDelete).not.toHaveBeenCalled();
    expect(await screen.findByText("Delete 2 tasks?")).toBeTruthy();
    const dialog = screen.getByRole("dialog");
    const confirm = [...dialog.querySelectorAll("button")].find(
      (b) => b.textContent === "Delete",
    );
    if (!confirm) throw new Error("no confirm button");
    fireEvent.click(confirm);
    await waitFor(() => expect(props.onClear).toHaveBeenCalled());
    expect(props.onDelete).toHaveBeenCalledWith(["a", "b"]);
  });

  it("offers Reopen instead of Complete on finished tasks", async () => {
    show({
      tasks: [task({ id: "a", status: "done" })],
      selectedIds: new Set(["a"]),
    });
    expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(props.onRestore).toHaveBeenCalledWith([{ id: "a", status: "todo" }]);
    await waitFor(() => expect(props.onClear).toHaveBeenCalled());
  });
});
