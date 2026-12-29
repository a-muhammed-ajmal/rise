"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Goal, JournalEntry, Milestone } from "@/lib/types/database";
import { todayISO, formatDate } from "@/lib/format";
import { loadGoalsData, type GoalsData } from "@/lib/data/modules";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { Fab } from "@/components/ui/fab";
import { RowMenuTrigger } from "@/components/ui/row-menu-trigger";
import { DateField } from "@/components/productivity/date-field";
import {
  Plus,
  BookOpen,
  Loader2,
  Target,
  Pencil,
  Trash2,
  CheckSquare,
  Square,
  NotebookPen,
  ListChecks,
} from "lucide-react";
import { toast } from "sonner";

const MOODS = [
  { value: 1, emoji: "😞", label: "Rough" },
  { value: 2, emoji: "😐", label: "Okay" },
  { value: 3, emoji: "🙂", label: "Good" },
  { value: 4, emoji: "😊", label: "Great" },
  { value: 5, emoji: "🤩", label: "Amazing" },
];

function isGoalsTab(value: unknown): value is "goals" | "journal" {
  return value === "goals" || value === "journal";
}

function isGoalCategory(value: unknown): value is Goal["category"] {
  return (
    value === "personal" ||
    value === "professional" ||
    value === "health" ||
    value === "financial" ||
    value === "other"
  );
}

export function GoalsView({ initial }: { initial: ServerSnapshot<GoalsData> | null }) {
  const [tab, setTab] = useState<"goals" | "journal">("goals");
  const [goals, setGoals] = useState<Goal[]>(initial?.data.goals ?? []);
  const [entries, setEntries] = useState<JournalEntry[]>(initial?.data.entries ?? []);
  const [todayEntry, setTodayEntry] = useState<JournalEntry | null>(
    initial?.data.todayEntry ?? null,
  );
  const [loading, setLoading] = useState(!initial);
  const [goalOpen, setGoalOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [editGoal, setEditGoal] = useState<Goal | null>(null);
  const [editJournal, setEditJournal] = useState<JournalEntry | null>(null);
  const [deleteGoalId, setDeleteGoalId] = useState<string | null>(null);
  const [deleteJournalId, setDeleteJournalId] = useState<string | null>(null);
  const [milestonesGoal, setMilestonesGoal] = useState<Goal | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const data = await loadGoalsData(createClient(), todayISO());
      setGoals(data.goals);
      setEntries(data.entries);
      setTodayEntry(data.todayEntry);
    } catch (error) {
      console.error("[goals] fetch failed:", error);
      toast.error("Could not load goals and journal. Please refresh and try again.");
    }
    setLoading(false);
  }, []);

  // The server snapshot covers the first paint; refetch only when it is stale
  // (a Router Cache revisit) or missing (the server load failed).
  useEffect(() => {
    if (!isFreshSnapshot(initial)) fetchData();
  }, [fetchData, initial]);

  // Quick-add intent: open the goal or journal dialog via ?add=goal|journal.
  useEffect(() => {
    const url = new URL(window.location.href);
    const add = url.searchParams.get("add");
    if (add === "goal") {
      setEditGoal(null);
      setGoalOpen(true);
    } else if (add === "journal") {
      setEditJournal(null);
      setJournalOpen(true);
    } else {
      return;
    }
    url.searchParams.delete("add");
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);

  async function handleDeleteGoal() {
    if (!deleteGoalId) return;
    const supabase = createClient();
    const deletedAt = new Date().toISOString();
    const { error } = await supabase
      .from("goals")
      .update({ deleted_at: deletedAt })
      .eq("id", deleteGoalId)
      .is("deleted_at", null);
    if (error) {
      console.error("[goals] soft delete failed:", error.message);
      toast.error("Could not delete the goal. Please try again.");
      return;
    }

    const { error: unlinkError } = await supabase
      .from("projects")
      .update({ goal_id: null })
      .eq("goal_id", deleteGoalId)
      .is("deleted_at", null);
    setDeleteGoalId(null);
    if (unlinkError) {
      console.error("[goals] project unlink failed:", unlinkError.message);
      toast.warning("Goal moved to the recycle bin, but linked projects were not unlinked.");
    } else {
      toast.success("Goal moved to the recycle bin");
    }
    await fetchData();
  }

  async function handleDeleteJournal() {
    if (!deleteJournalId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("journal_entries")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteJournalId)
      .is("deleted_at", null);
    if (error) {
      console.error("[goals] journal soft delete failed:", error.message);
      toast.error("Could not delete the journal entry. Please try again.");
      return;
    }
    setDeleteJournalId(null);
    toast.success("Entry moved to the recycle bin");
    await fetchData();
  }

  const active = goals.filter((g) => g.status === "active");
  const completed = goals.filter((g) => g.status === "completed");

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-mod-goals" />
      </div>
    );
  }

  return (
    <div className="module-tone tone-goals p-3 md:p-5 max-w-2xl space-y-3">
      <div className="flex items-center justify-between slide-up stagger-1">
        <h1 className="text-h1 font-heading tracking-tight flex items-center gap-2.5">
          <IconTile icon={Target} tone="goals" size="md" />
          Goals
        </h1>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => { setEditJournal(null); setJournalOpen(true); }} className="gap-1.5">
            <BookOpen className="w-4 h-4" /> Journal
          </Button>
          <Button
            size="sm"
            onClick={() => { setEditGoal(null); setGoalOpen(true); }}
            className="gap-1.5"
          >
            <Plus className="w-4 h-4" /> Goal
          </Button>
        </div>
      </div>

      <div className="slide-up stagger-2">
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (isGoalsTab(value)) setTab(value);
          }}
        >
          <TabsList className="w-full">
            <TabsTrigger value="goals" className="flex-1">Goals ({active.length})</TabsTrigger>
            <TabsTrigger value="journal" className="flex-1">Journal</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {tab === "goals" && (
        <div className="space-y-3 stagger-list">
          {active.length === 0 ? (
            <EmptyState icon={Target} tone="goals">No active goals. Set one to get started.</EmptyState>
          ) : (
            active.map((goal) => (
              <Card key={goal.id} className="card-hover py-0">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="flex-1 min-w-0 cursor-pointer"
                      onClick={() => { setEditGoal(goal); setGoalOpen(true); }}
                    >
                      <p className="font-medium text-sm">{goal.title}</p>
                      {goal.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{goal.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant="secondary" className="text-xs capitalize">{goal.category}</Badge>
                      <DropdownMenu>
                        <RowMenuTrigger label={`Options for ${goal.title}`} />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => { setEditGoal(goal); setGoalOpen(true); }}>
                            <Pencil aria-hidden="true" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setMilestonesGoal(goal)}>
                            <CheckSquare aria-hidden="true" /> Milestones
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setDeleteGoalId(goal.id)}
                          >
                            <Trash2 aria-hidden="true" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Progress</span>
                      <span>{goal.progress}%</span>
                    </div>
                    <Progress value={goal.progress} className="h-2" />
                  </div>
                  {goal.target_date && (
                    <p className="text-xs text-muted-foreground">Target: {formatDate(goal.target_date)}</p>
                  )}
                </CardContent>
              </Card>
            ))
          )}

          {completed.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Completed</p>
              {completed.map((goal) => (
                <Card key={goal.id} className="py-0 opacity-70">
                  <CardContent className="px-4 py-2 flex items-center justify-between">
                    <p className="text-sm line-through">{goal.title}</p>
                    <div className="flex items-center gap-2">
                      <Badge className="text-xs">✓ Done</Badge>
                      <button
                        type="button"
                        aria-label="Delete goal"
                        onClick={() => setDeleteGoalId(goal.id)}
                        className="hit-area h-8 w-8 inline-flex items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--color-danger-tint)] hover:text-destructive"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "journal" && (
        <div className="space-y-3 stagger-list">
          {!todayEntry ? (
            <Card
              className="border-dashed card-hover cursor-pointer py-0"
              onClick={() => { setEditJournal(null); setJournalOpen(true); }}
            >
              <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
                <IconTile icon={NotebookPen} tone="goals" size="lg" />
                <p className="text-sm text-muted-foreground">No journal entry for today. Write one?</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-2 flex-row items-center justify-between">
                <CardTitle className="text-sm">Today</CardTitle>
                <div className="flex items-center gap-2">
                  {todayEntry.mood && (
                    <span className="text-xl">{MOODS.find((m) => m.value === todayEntry.mood)?.emoji}</span>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => { setEditJournal(todayEntry); setJournalOpen(true); }}>
                    Edit
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-wrap line-clamp-5">{todayEntry.content}</p>
              </CardContent>
            </Card>
          )}

          {entries.filter((e) => e.date !== todayISO()).map((entry) => (
            <Card key={entry.id} className="py-0">
              <CardContent className="p-4 space-y-1.5">
                <div className="flex justify-between items-center">
                  <p className="text-xs font-medium text-muted-foreground">{formatDate(entry.date)}</p>
                  <div className="flex items-center gap-1">
                    {entry.mood && (
                      <span className="text-lg">{MOODS.find((m) => m.value === entry.mood)?.emoji}</span>
                    )}
                    <DropdownMenu>
                      <RowMenuTrigger label={`Options for the entry of ${formatDate(entry.date)}`} />
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => { setEditJournal(entry); setJournalOpen(true); }}>
                          <Pencil aria-hidden="true" /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => setDeleteJournalId(entry.id)}
                        >
                          <Trash2 aria-hidden="true" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <p className="text-sm whitespace-pre-wrap line-clamp-3">{entry.content}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Fab label="Add goal" onClick={() => { setEditGoal(null); setGoalOpen(true); }} />

      <GoalDialog
        open={goalOpen}
        onOpenChange={(v) => { setGoalOpen(v); if (!v) setEditGoal(null); }}
        goal={editGoal}
        onSaved={() => { fetchData(); toast.success(editGoal ? "Goal updated" : "Goal created"); }}
      />
      <JournalDialog
        open={journalOpen}
        onOpenChange={(v) => { setJournalOpen(v); if (!v) setEditJournal(null); }}
        existing={editJournal ?? todayEntry}
        onSaved={() => { fetchData(); toast.success("Journal saved"); }}
      />
      {milestonesGoal && (
        <MilestonesDialog
          goal={milestonesGoal}
          onClose={() => setMilestonesGoal(null)}
          onSaved={fetchData}
        />
      )}

      <ConfirmDialog
        open={!!deleteGoalId}
        onOpenChange={(v) => { if (!v) setDeleteGoalId(null); }}
        title="Delete goal?"
        description="This goal will move to the recycle bin. Its milestones stay attached and can be restored with it."
        onConfirm={handleDeleteGoal}
      />
      <ConfirmDialog
        open={!!deleteJournalId}
        onOpenChange={(v) => { if (!v) setDeleteJournalId(null); }}
        title="Delete journal entry?"
        description="This entry will move to the recycle bin and can be restored."
        onConfirm={handleDeleteJournal}
      />
    </div>
  );
}

// ─── Goal Dialog ──────────────────────────────────────────────────────────────

function GoalDialog({
  open,
  onOpenChange,
  goal,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goal: Goal | null;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<Goal["category"]>("personal");
  const [targetDate, setTargetDate] = useState("");
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (goal) {
      setTitle(goal.title);
      setDescription(goal.description ?? "");
      setCategory(goal.category);
      setTargetDate(goal.target_date ?? "");
      setProgress(goal.progress);
    } else {
      setTitle(""); setDescription(""); setCategory("personal"); setTargetDate(""); setProgress(0);
    }
  }, [goal, open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    const supabase = createClient();
    let errorMessage: string | null = null;
    if (goal) {
      const { error } = await supabase
        .from("goals")
        .update({
          title,
          description: description || null,
          category,
          target_date: targetDate || null,
          progress,
          status: progress === 100 ? "completed" : "active",
        })
        .eq("id", goal.id);
      errorMessage = error?.message ?? null;
    } else {
      const userId = await currentUserId();
      if (!userId) {
        setSaving(false);
        toast.error("Your session expired. Please sign in again.");
        return;
      }
      const { error } = await supabase.from("goals").insert({
          user_id: userId,
          title,
          description: description || null,
          category,
          target_date: targetDate || null,
          progress,
          status: "active",
        });
      errorMessage = error?.message ?? null;
    }
    if (errorMessage) {
      console.error("[goals] save failed:", errorMessage);
      toast.error("Could not save the goal. Please try again.");
      setSaving(false);
      return;
    }
    setSaving(false);
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader icon={Target} tone="goals">
          <DialogTitle>{goal ? "Edit Goal" : "New Goal"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="goal-title">Title</Label>
            <Input id="goal-title" placeholder="What do you want to achieve?" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="goal-description">Description</Label>
            <Textarea id="goal-description" placeholder="Why does this matter?" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="goal-category">Category</Label>
              <Select
                value={category}
                onValueChange={(value) => {
                  if (isGoalCategory(value)) setCategory(value);
                }}
              >
                <SelectTrigger id="goal-category" title="Category">
                  <SelectValue className="capitalize" />
                </SelectTrigger>
                <SelectContent>
                  {["personal", "professional", "health", "financial", "other"].map((c) => (
                    <SelectItem key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="goal-target-date">Target Date</Label>
              <DateField
                id="goal-target-date"
                value={targetDate}
                onChange={setTargetDate}
                placeholder="Pick a date"
              />
            </div>
          </div>
          {goal && (
            <div className="space-y-2">
              <Label htmlFor="progress">Progress: {progress}%</Label>
              <input
                id="progress"
                type="range" min={0} max={100} value={progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                className="w-full accent-primary"
              />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : goal ? "Update" : "Create Goal"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Milestones Dialog ────────────────────────────────────────────────────────

function MilestonesDialog({
  goal,
  onClose,
  onSaved,
}: {
  goal: Goal;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState("");
  const [adding, setAdding] = useState(false);
  const [deleteMilestoneId, setDeleteMilestoneId] = useState<string | null>(null);

  async function loadMilestones() {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("milestones")
      .select("*")
      .is("deleted_at", null)
      .eq("goal_id", goal.id)
      .order("due_date", { ascending: true });
    if (error) {
      console.error("[goals] milestone fetch failed:", error.message);
      toast.error("Could not load milestones. Please try again.");
      return;
    }
    setMilestones(data ?? []);
  }

  useEffect(() => {
    loadMilestones();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal.id]);

  async function addMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setAdding(true);
    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      setAdding(false);
      toast.error("Your session expired. Please sign in again.");
      return;
    }
    const { error } = await supabase.from("milestones").insert({
      user_id: userId,
      goal_id: goal.id,
      title: newTitle.trim(),
      due_date: newDate || null,
    });
    if (error) {
      console.error("[goals] milestone create failed:", error.message);
      toast.error("Could not add the milestone. Please try again.");
      setAdding(false);
      return;
    }
    setNewTitle("");
    setNewDate("");
    setAdding(false);
    loadMilestones();
    toast.success("Milestone added");
    onSaved();
  }

  async function toggleMilestone(m: Milestone) {
    const supabase = createClient();
    const { error } = await supabase
      .from("milestones")
      .update({
        completed_at: m.completed_at ? null : new Date().toISOString(),
      })
      .eq("id", m.id);
    if (error) {
      console.error("[goals] milestone update failed:", error.message);
      toast.error("Could not update the milestone. Please try again.");
      return;
    }
    await loadMilestones();
  }

  async function handleDeleteMilestone() {
    if (!deleteMilestoneId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("milestones")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteMilestoneId)
      .is("deleted_at", null);
    if (error) {
      console.error("[goals] milestone soft delete failed:", error.message);
      toast.error("Could not delete the milestone. Please try again.");
      return;
    }
    setDeleteMilestoneId(null);
    toast.success("Milestone moved to the recycle bin");
    await loadMilestones();
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="md:max-w-md">
        <DialogHeader icon={ListChecks} tone="goals">
          <DialogTitle>Milestones</DialogTitle>
          <DialogDescription className="line-clamp-1 text-xs">{goal.title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <form onSubmit={addMilestone} className="grid grid-cols-[1fr_auto] gap-2 md:grid-cols-[1fr_9.5rem_auto]">
            <Input
              placeholder="Add a milestone…"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="col-span-2 md:col-span-1"
              autoFocus
            />
            <Input
              type="date"
              aria-label="Due date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
            <Button type="submit" size="icon" aria-label="Add milestone" disabled={adding || !newTitle.trim()}>
              <Plus className="w-4 h-4" aria-hidden="true" />
            </Button>
          </form>

          {milestones.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No milestones yet.</p>
          ) : (
            <div className="space-y-1 stagger-list">
              {milestones.map((m) => (
                <div key={m.id} className="flex items-center gap-3 py-1.5 pl-2.5 pr-1 rounded-lg transition-colors hover:bg-accent">
                  <button
                    type="button"
                    aria-label={m.completed_at ? "Undo milestone" : "Complete milestone"}
                    onClick={() => toggleMilestone(m)}
                    className="hit-area shrink-0 rounded text-muted-foreground hover:text-mod-goals transition-colors"
                  >
                    {m.completed_at
                      ? <CheckSquare className="mark-pop w-5 h-5 text-mod-goals" />
                      : <Square className="w-5 h-5" />}
                  </button>
                  <p className={`text-sm flex-1 ${m.completed_at ? "line-through text-muted-foreground" : ""}`}>
                    {m.title}
                  </p>
                  {m.due_date && (
                    <span className="text-xs text-muted-foreground shrink-0">{formatDate(m.due_date)}</span>
                  )}
                  <button
                    type="button"
                    aria-label="Delete milestone"
                    onClick={() => setDeleteMilestoneId(m.id)}
                    className="hit-area shrink-0 h-8 w-8 inline-flex items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--color-danger-tint)] hover:text-destructive"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>

      <ConfirmDialog
        open={!!deleteMilestoneId}
        onOpenChange={(v) => { if (!v) setDeleteMilestoneId(null); }}
        title="Delete milestone?"
        description="This milestone will move to the recycle bin and can be restored."
        onConfirm={handleDeleteMilestone}
      />
    </Dialog>
  );
}

// ─── Journal Dialog ───────────────────────────────────────────────────────────

function JournalDialog({
  open,
  onOpenChange,
  existing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  existing: JournalEntry | null;
  onSaved: () => void;
}) {
  const [content, setContent] = useState("");
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (existing) {
      setContent(existing.content);
      setMood(existing.mood);
      setEnergy(existing.energy);
    } else {
      setContent(""); setMood(null); setEnergy(null);
    }
  }, [existing, open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      setSaving(false);
      toast.error("Your session expired. Please sign in again.");
      return;
    }

    let errorMessage: string | null = null;
    if (existing) {
      const { error } = await supabase
        .from("journal_entries")
        .update({ content, mood, energy })
        .eq("id", existing.id);
      errorMessage = error?.message ?? null;
    } else {
      const { error } = await supabase.from("journal_entries").upsert({
        user_id: userId,
        date: todayISO(),
        content,
        mood,
        energy,
        tags: [],
      });
      errorMessage = error?.message ?? null;
    }
    if (errorMessage) {
      console.error("[goals] journal save failed:", errorMessage);
      toast.error("Could not save the journal entry. Please try again.");
      setSaving(false);
      return;
    }

    setSaving(false);
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader icon={NotebookPen} tone="goals">
          <DialogTitle>{existing ? "Edit Entry" : "Today's Journal"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>How are you feeling?</Label>
            <div className="grid grid-cols-5 gap-1.5">
              {MOODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMood(mood === m.value ? null : m.value)}
                  aria-pressed={mood === m.value}
                  className={`tone-goals flex flex-col items-center gap-1 py-2.5 px-1 rounded-lg border text-center transition-[background-color,border-color,transform] active:scale-95 ${mood === m.value ? "border-mod-goals bg-mod-goals-tint" : "border-border hover:bg-accent"}`}
                >
                  <span className="text-2xl">{m.emoji}</span>
                  <span className="text-xs text-muted-foreground">{m.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label>Write your thoughts</Label>
            <Textarea
              placeholder="What happened today? What are you grateful for?"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save Entry"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
