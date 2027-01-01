"use client";

import { useState, useMemo, useEffect } from "react";
import dynamic from "next/dynamic";
import { useProjects } from "@/lib/hooks/use-projects";
import { useTasks } from "@/lib/hooks/use-tasks";
import { useTaskSelection } from "@/lib/hooks/use-task-selection";
import type { TaskSnapshotData } from "@/lib/data/tasks";
import type { ServerSnapshot } from "@/lib/data/snapshot";
import { TaskCard } from "@/components/productivity/task-card";
import { SelectToggle } from "@/components/productivity/select-toggle";
import { TaskToolbar } from "@/components/productivity/task-toolbar";
import { PROJECT_CATEGORIES, PROJECT_COLOR_CLASS } from "@/components/productivity/task-constants";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { Fab } from "@/components/ui/fab";
import { RowMenuTrigger } from "@/components/ui/row-menu-trigger";
import {
  FolderOpen,
  FolderPlus,
  Plus,
  Loader2,
  Pencil,
  Trash2,
  Inbox,
  ChevronLeft,
} from "lucide-react";
import { formatDate } from "@/lib/format";
import { useLinkedRecord, useLinkParam } from "@/lib/hooks/use-link-param";
import { completeWithUndo } from "@/lib/tasks/complete-with-undo";
import { sortTasks } from "@/lib/tasks/view-options";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { Project, ProjectCategory, Task } from "@/lib/types/database";

// They load after the page is usable, the popup before the first tap on a task.
const loadTaskPopup = () => import("@/components/productivity/task-popup");
const TaskPopup = dynamic(() => loadTaskPopup().then((m) => m.TaskPopup), { ssr: false });
const AddProjectDialog = dynamic(
  () => import("@/components/productivity/add-project-dialog").then((m) => m.AddProjectDialog),
  { ssr: false },
);
const ProjectForm = dynamic(
  () => import("@/components/productivity/project-form").then((m) => m.ProjectForm),
  { ssr: false },
);

// Loaded for the view's starting state: no project selected, so every task.
export type ProjectsInitial = {
  projects: ServerSnapshot<Project[]> | null;
  tasks: ServerSnapshot<TaskSnapshotData> | null;
};

export function ProjectsView({ initial }: { initial: ProjectsInitial }) {
  useEffect(() => void loadTaskPopup(), []);
  const [addProjectCategory, setAddProjectCategory] = useState<ProjectCategory>("default");
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);

  const [addProjectOpen, setAddProjectOpen] = useState(false);
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [editProject, setEditProject] = useState<Project | null>(null);
  const [deleteProjectId, setDeleteProjectId] = useState<string | null>(null);

  const [creatingTask, setCreatingTask] = useState(false);
  // Snapshot, not an id looked up in `tasks`: moving a task to another project
  // would drop it out of this project's query and unmount the popup mid-save.
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const selection = useTaskSelection();

  const { projects, loading: projectsLoading, createProject, updateProject, deleteProject } =
    useProjects(initial.projects);

  const { tasks, loading: tasksLoading, createTask, completeTask, restoreTasks, bulkComplete, bulkDelete, bulkUpdate, refresh } =
    useTasks(selectedProject ? "project" : "all", selectedProject?.id, initial.tasks);

  // ?add=project (search) opens an empty form; ?project= (a search result) opens
  // that project.
  useLinkParam("add", (add) => {
    if (add === "project") openAddProject("default");
  });
  useLinkedRecord(
    "project",
    (db, id) => db.from("projects").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (project) => {
      selection.exit();
      setDetailTask(null);
      setCreatingTask(false);
      setSelectedProject(project);
    },
  );

  // Kanban columns: group by category, hide empty, sort projects by created_at desc
  const kanbanColumns = useMemo(
    () =>
      PROJECT_CATEGORIES.map((cat) => ({
        meta: cat,
        projects: projects
          .filter((p) => (p.category ?? "default") === cat.value)
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      })).filter((col) => col.projects.length > 0),
    [projects],
  );

  // By due date, like the Tasks page.
  const sortedTasks = useMemo(() => sortTasks(tasks, "due_date"), [tasks]);

  // Task count per project (for kanban cards) — derived from the all-tasks fetch
  const taskCountByProject = useMemo(() => {
    const counts: Record<string, number> = {};
    tasks.forEach((t) => {
      if (t.project_id) counts[t.project_id] = (counts[t.project_id] ?? 0) + 1;
    });
    return counts;
  }, [tasks]);

  const projectNameById = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects],
  );

  const selectedProjectMeta = selectedProject
    ? PROJECT_CATEGORIES.find((c) => c.value === (selectedProject.category ?? "default"))
    : null;

  async function handleDeleteProject() {
    if (!deleteProjectId) return;
    try {
      await deleteProject(deleteProjectId);
    } catch (error) {
      console.error("[projects] delete failed:", error);
      toast.error("Could not delete the project. Please try again.");
      return;
    }
    if (selectedProject?.id === deleteProjectId) {
      setSelectedProject(null);
      selection.exit();
    }
    toast.success("Project moved to the recycle bin");
    setDeleteProjectId(null);
  }

  function handleComplete(id: string) {
    void completeWithUndo({
      ids: [id],
      tasks,
      complete: ([taskId]) => completeTask(taskId),
      restore: restoreTasks,
    });
  }

  function cardProps(task: Task) {
    return {
      task,
      onComplete: handleComplete,
      onOpenDetail: (t: Task) => setDetailTask(t),
      projectName: task.project_id ? projectNameById.get(task.project_id) ?? null : null,
      bulkMode: selection.selecting,
      selected: selection.selectedIds.has(task.id),
      onToggleSelect: selection.toggle,
    };
  }

  function openAddProject(cat: ProjectCategory) {
    setAddProjectCategory(cat);
    setAddProjectOpen(true);
  }

  return (
    <div className="module-tone tone-tasks flex flex-col min-h-full">
      {/* Header */}
      <div className="px-3 md:px-5 pt-3 md:pt-5 pb-3 flex items-center justify-between slide-up stagger-1 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {selectedProject && (
            <button
              type="button"
              onClick={() => { setSelectedProject(null); setDetailTask(null); setCreatingTask(false); selection.exit(); }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Projects
            </button>
          )}
          <h1 className="text-h1 font-heading tracking-tight flex items-center gap-2.5 min-w-0">
            {selectedProjectMeta ? (
              <span
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-[11px]"
                style={{
                  backgroundColor: selectedProjectMeta.bg,
                  color: selectedProjectMeta.color,
                }}
                aria-hidden="true"
              >
                <FolderOpen className="size-[18px]" />
              </span>
            ) : (
              <IconTile icon={FolderOpen} tone="tasks" size="md" />
            )}
            <span className="truncate">
              {selectedProject ? selectedProject.name : "Projects"}
            </span>
          </h1>
        </div>
        <Button
          onClick={() =>
            selectedProject ? setCreatingTask(true) : openAddProject("default")
          }
          size="sm"
          className="gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {selectedProject ? "Add Task" : "New Project"}
        </Button>
      </div>

      {/* Kanban board */}
      {!selectedProject && (
        <div className="flex-1 overflow-x-auto px-3 md:px-5 pb-8 slide-up stagger-2">
          {projectsLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : kanbanColumns.length === 0 ? (
            <EmptyState
              icon={FolderOpen}
              tone="tasks"
              actions={
                <Button variant="outline" size="sm" onClick={() => openAddProject("default")}>
                  <FolderPlus className="w-4 h-4 mr-1.5" />
                  Create your first project
                </Button>
              }
            >
              No projects yet.
            </EmptyState>
          ) : (
            <div className="flex gap-3 min-w-min pb-6 pt-1">
              {kanbanColumns.map(({ meta, projects: colProjects }) => (
                <div key={meta.value} className="flex flex-col gap-2 w-[272px] shrink-0 stagger-list">
                  {/* Column header */}
                  <div
                    className="flex items-center justify-between px-3 py-2 rounded-xl border"
                    style={{
                      backgroundColor: meta.bg,
                      borderColor: `color-mix(in srgb, ${meta.color} 24%, transparent)`,
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="text-sm font-semibold" style={{ color: meta.color }}>
                        {meta.label}
                      </span>
                    </div>
                    <span
                      className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full"
                      style={{ backgroundColor: `color-mix(in srgb, ${meta.color} 14%, transparent)`, color: meta.color }}
                    >
                      {colProjects.length}
                    </span>
                  </div>

                  {/* Project cards */}
                  {colProjects.map((project) => (
                    // A div, because the card holds its own menu button: a button
                    // inside a button is invalid HTML and breaks hydration.
                    <div
                      key={project.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedProject(project)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedProject(project);
                        }
                      }}
                      className="cursor-pointer text-left rounded-xl border border-border bg-card p-3.5 space-y-1.5 shadow-card card-hover outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={cn(
                              "w-2.5 h-2.5 rounded-full shrink-0",
                              PROJECT_COLOR_CLASS[project.color] ?? "bg-muted",
                            )}
                          />
                          <p className="font-medium text-sm truncate">{project.name}</p>
                        </div>
                        <DropdownMenu>
                          <RowMenuTrigger
                            label={`Options for ${project.name}`}
                            className="-my-1 -mr-1"
                            onClick={(e) => e.stopPropagation()}
                          />
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditProject(project);
                                setProjectFormOpen(true);
                              }}
                            >
                              <Pencil aria-hidden="true" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteProjectId(project.id);
                              }}
                            >
                              <Trash2 aria-hidden="true" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {project.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2 pl-[18px]">
                          {project.description}
                        </p>
                      )}

                      <div className="flex items-center gap-2 pl-[18px]">
                        <Badge variant="outline" className="text-[10px] capitalize py-0 h-4">
                          {project.status}
                        </Badge>
                        {(taskCountByProject[project.id] ?? 0) > 0 && (
                          <span className="text-[10px] font-medium text-muted-foreground">
                            {taskCountByProject[project.id]} task{taskCountByProject[project.id] !== 1 ? "s" : ""}
                          </span>
                        )}
                        <span className="text-[10px] text-muted-foreground ml-auto">
                          {formatDate(project.created_at)}
                        </span>
                      </div>
                    </div>
                  ))}

                  {/* Add project to this column */}
                  <button
                    type="button"
                    onClick={() => openAddProject(meta.value)}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-dashed border-border/60 text-muted-foreground hover:text-foreground hover:border-border transition-all text-xs font-medium"
                    aria-label={`Add project to ${meta.label}`}
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Add Project
                  </button>
                </div>
              ))}

              {/* Trailing "New Project" ghost column */}
              <button
                type="button"
                onClick={() => openAddProject("default")}
                className="flex flex-col items-center justify-start gap-2 w-[200px] shrink-0 rounded-xl border-2 border-dashed border-border/40 text-muted-foreground hover:border-brand hover:text-brand-text transition-all self-start py-5 min-h-[80px]"
                aria-label="Add new project"
              >
                <FolderPlus className="w-5 h-5" />
                <span className="text-xs font-medium">New Project</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Task list for selected project */}
      {selectedProject && (
        <div
          className={cn(
            "flex-1 px-3 md:px-5 space-y-2 slide-up stagger-3",
            // Room to scroll the last card clear of the floating toolbar.
            selection.selecting ? "pb-56 md:pb-36" : "pb-8",
          )}
        >
          {tasksLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : tasks.length === 0 ? (
            <EmptyState
              icon={Inbox}
              tone="tasks"
              actions={
                <Button variant="outline" size="sm" onClick={() => setCreatingTask(true)}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add a task
                </Button>
              }
            >
              No tasks in this project yet.
            </EmptyState>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {selection.selecting && selection.selectedIds.size === 0
                    ? "Tap tasks to select them."
                    : "Sorted by due date"}
                </p>
                <SelectToggle selection={selection} />
              </div>
              <div className="space-y-2">
                {sortedTasks.map((task) => (
                  <TaskCard key={task.id} {...cardProps(task)} view="list" />
                ))}
              </div>
              <p className="text-xs text-center text-muted-foreground pt-1">
                {tasks.length} task{tasks.length !== 1 ? "s" : ""}
              </p>
            </>
          )}
        </div>
      )}

      {/* Mobile FAB — hidden while selecting: the toolbar takes its place */}
      {!selection.selecting && <Fab
        label={selectedProject ? "Add task" : "Add project"}
        onClick={() =>
          selectedProject ? setCreatingTask(true) : openAddProject("default")
        }
      />}

      {selectedProject && (
        <TaskToolbar
          tasks={tasks}
          selectedIds={selection.selectedIds}
          projects={projects}
          onSelectAll={() => selection.selectAll(tasks.map((t) => t.id))}
          onClear={selection.clear}
          onExit={selection.exit}
          onComplete={bulkComplete}
          onRestore={restoreTasks}
          onUpdate={bulkUpdate}
          onDelete={bulkDelete}
        />
      )}

      {/* Task popup */}
      {(detailTask || creatingTask) && (
        <TaskPopup
          task={detailTask}
          projects={projects}
          defaultProjectId={selectedProject?.id ?? null}
          onClose={() => { setDetailTask(null); setCreatingTask(false); }}
          onCreate={async (data) => {
            const projectId = data.project_id ?? selectedProject?.id ?? null;
            const proj = projects.find((p) => p.id === projectId);
            await createTask({
              ...data,
              project_id: projectId,
              area: proj ? (proj.category ?? "default") : (data.area ?? "default"),
            });
            toast.success("Task added");
          }}
          refresh={refresh}
        />
      )}

      {/* Add Project dialog */}
      <AddProjectDialog
        open={addProjectOpen}
        onOpenChange={setAddProjectOpen}
        defaultCategory={addProjectCategory}
        onProjectCreate={async (name, color, description, category) => {
          await createProject(name, color, description, category);
          toast.success("Project created");
        }}
      />

      {/* Edit Project form */}
      <ProjectForm
        open={projectFormOpen}
        onOpenChange={setProjectFormOpen}
        project={editProject}
        onSave={async (name, color, description, status, category) => {
          if (editProject) {
            await updateProject(editProject.id, { name, color, description, status, category });
            toast.success("Project updated");
          }
        }}
      />

      {/* Delete project confirm */}
      <ConfirmDialog
        open={!!deleteProjectId}
        onOpenChange={(v) => { if (!v) setDeleteProjectId(null); }}
        title="Delete project?"
        description="The project will be deleted. Tasks inside will remain but lose their project assignment."
        onConfirm={handleDeleteProject}
      />
    </div>
  );
}
