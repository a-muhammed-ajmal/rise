"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Plus,
  CheckSquare,
  FolderPlus,
  HeartPulse,
  Target,
  TrendingUp,
  TrendingDown,
  ArrowLeftRight,
  NotebookPen,
  StickyNote,
  Bookmark,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Fab } from "@/components/ui/fab";
import type { Tone } from "@/components/ui/icon-tile";
import { LaunchTile } from "@/components/ui/launch-tile";

import { useTasks } from "@/lib/hooks/use-tasks";
import { useProjects } from "@/lib/hooks/use-projects";
import { usePaymentMethods } from "@/lib/hooks/use-payment-methods";
import { useCategories } from "@/lib/hooks/use-categories";

import { toast } from "sonner";

// The three inline forms are the bulk of this component's weight and none of
// them render until a tile is tapped, so they are code-split out of the first
// load. `primed` already defers their *data*; this defers their *code* too,
// which is what keeps them off the dashboard's critical path.
const TaskPopup = dynamic(
  () => import("@/components/productivity/task-popup").then((m) => m.TaskPopup),
  { ssr: false },
);
const AddProjectDialog = dynamic(
  () =>
    import("@/components/productivity/add-project-dialog").then(
      (m) => m.AddProjectDialog,
    ),
  { ssr: false },
);
const TransactionForm = dynamic(
  () =>
    import("@/app/(app)/finance/transaction-form").then((m) => m.TransactionForm),
  { ssr: false },
);

type InlineAction = "task" | "project" | "income" | "expense";

type Tile = {
  key: string;
  label: string;
  Icon: LucideIcon;
  tone: Tone;
} & ({ action: InlineAction } | { href: string });

// Every add action in the app.
const TILES: Tile[] = [
  { key: "task", label: "Task", Icon: CheckSquare, tone: "tasks", action: "task" },
  { key: "project", label: "Project", Icon: FolderPlus, tone: "tasks", action: "project" },
  { key: "habit", label: "Habit", Icon: HeartPulse, tone: "wellness", href: "/wellness?add=habit" },
  { key: "goal", label: "Goal", Icon: Target, tone: "goals", href: "/goals?add=goal" },
  { key: "income", label: "Income", Icon: TrendingUp, tone: "finance", action: "income" },
  { key: "expense", label: "Expense", Icon: TrendingDown, tone: "finance", action: "expense" },
  { key: "transfer", label: "Transfer", Icon: ArrowLeftRight, tone: "finance", href: "/finance?add=transfer" },
  { key: "journal", label: "Journal", Icon: NotebookPen, tone: "goals", href: "/goals?add=journal" },
  { key: "note", label: "Note", Icon: StickyNote, tone: "knowledge", href: "/knowledge?add=note" },
  { key: "bookmark", label: "Bookmark", Icon: Bookmark, tone: "knowledge", href: "/knowledge?add=link" },
  { key: "contact", label: "Contact", Icon: UserPlus, tone: "crm", href: "/crm?add=contact" },
];

export function QuickAddFab() {
  // Defer mounting the data-fetching panel until the user first opens the menu.
  const [primed, setPrimed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <Fab
        label="Quick add"
        desktop
        onClick={() => {
          setPrimed(true);
          setMenuOpen(true);
        }}
      />

      {primed && <QuickAddPanel menuOpen={menuOpen} setMenuOpen={setMenuOpen} />}
    </>
  );
}

function QuickAddPanel({
  menuOpen,
  setMenuOpen,
}: {
  menuOpen: boolean;
  setMenuOpen: (v: boolean) => void;
}) {
  const router = useRouter();
  const { createTask } = useTasks("today");
  const { projects, createProject } = useProjects();
  const { paymentMethods, findOrCreateByName } = usePaymentMethods();
  const { categories, createCategory } = useCategories();

  const [active, setActive] = useState<InlineAction | null>(null);

  function handleTile(tile: Tile) {
    setMenuOpen(false);
    if ("href" in tile) {
      router.push(tile.href);
      return;
    }
    setActive(tile.action);
  }

  async function handleCreateTask(data: Parameters<typeof createTask>[0]) {
    try {
      await createTask(data);
      toast.success("Task added");
    } catch {
      toast.error("Failed to create task");
    }
  }

  return (
    <>
      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent className="md:max-w-md">
          <DialogHeader icon={Plus}>
            <DialogTitle>Quick add</DialogTitle>
          </DialogHeader>

          <div className="-mx-1 grid grid-cols-4 gap-1">
            {TILES.map((tile, index) => (
              <LaunchTile
                key={tile.key}
                icon={tile.Icon}
                tone={tile.tone}
                label={tile.label}
                index={index}
                onClick={() => handleTile(tile)}
              />
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {active === "task" && (
        <TaskPopup
          task={null}
          projects={projects}
          defaultProjectId={null}
          onClose={() => setActive(null)}
          onCreate={handleCreateTask}
        />
      )}

      <AddProjectDialog
        open={active === "project"}
        onOpenChange={(v) => !v && setActive(null)}
        onProjectCreate={async (name, color, description, category) => {
          await createProject(name, color, description, category);
          toast.success("Project created");
          setActive(null);
        }}
      />

      <TransactionForm
        open={active === "income"}
        onOpenChange={(v) => !v && setActive(null)}
        defaultType="income"
        initial={null}
        onSaved={() => {
          toast.success("Income added");
          setActive(null);
        }}
        paymentMethods={paymentMethods}
        findOrCreateByName={findOrCreateByName}
        categories={categories}
        createCategory={createCategory}
      />

      <TransactionForm
        open={active === "expense"}
        onOpenChange={(v) => !v && setActive(null)}
        defaultType="expense"
        initial={null}
        onSaved={() => {
          toast.success("Expense added");
          setActive(null);
        }}
        paymentMethods={paymentMethods}
        findOrCreateByName={findOrCreateByName}
        categories={categories}
        createCategory={createCategory}
      />
    </>
  );
}

export default QuickAddFab;
