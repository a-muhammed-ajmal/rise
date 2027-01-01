"use client";

import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import type { Goal, JournalEntry } from "@/lib/types/database";
import { todayISO, formatDate } from "@/lib/format";
import { loadGoalsData, type GoalsData } from "@/lib/data/modules";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { useLinkedRecord, useLinkParam } from "@/lib/hooks/use-link-param";
import { useLiveRefresh, type LiveTable } from "@/lib/hooks/use-live-refresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { Fab } from "@/components/ui/fab";
import { RowMenuTrigger } from "@/components/ui/row-menu-trigger";
import {
  Plus,
  BookOpen,
  Loader2,
  Target,
  Pencil,
  Trash2,
  CheckSquare,
  NotebookPen,
} from "lucide-react";
import { toast } from "sonner";
import { MOODS } from "./moods";

// Opened by a tap, so they load after the page is usable.
const GoalDialog = dynamic(() => import("./goal-dialog").then((m) => m.GoalDialog), { ssr: false });
const JournalDialog = dynamic(() => import("./journal-dialog").then((m) => m.JournalDialog), {
  ssr: false,
});
const MilestonesDialog = dynamic(
  () => import("./milestones-dialog").then((m) => m.MilestonesDialog),
  { ssr: false },
);

function isGoalsTab(value: unknown): value is "goals" | "journal" {
  return value === "goals" || value === "journal";
}

const LIVE_TABLES: readonly LiveTable[] = ["goals", "journal_entries"];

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

  const fetchData = useCallback(async (quiet = false) => {
    try {
      const data = await loadGoalsData(createClient(), todayISO());
      setGoals(data.goals);
      setEntries(data.entries);
      setTodayEntry(data.todayEntry);
    } catch (error) {
      console.error("[goals] fetch failed:", error);
      if (!quiet) toast.error("Could not load goals and journal. Please refresh and try again.");
    }
    setLoading(false);
  }, []);

  // The server snapshot covers the first paint; refetch only when it is stale
  // (a Router Cache revisit) or missing (the server load failed).
  useEffect(() => {
    if (!isFreshSnapshot(initial)) fetchData();
  }, [fetchData, initial]);

  // Keeps the page right when something changes elsewhere. Silent: a phone that
  // has just woken up often has no connection for the first second.
  useLiveRefresh(LIVE_TABLES, () => fetchData(true));

  // ?add=goal|journal (quick add) opens an empty form; ?goal= and ?journal=
  // (search results) open that record.
  useLinkParam("add", (add) => {
    if (add === "goal") {
      setEditGoal(null);
      setGoalOpen(true);
    } else if (add === "journal") {
      setEditJournal(null);
      setJournalOpen(true);
    }
  });
  useLinkedRecord(
    "goal",
    (db, id) => db.from("goals").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (goal) => {
      setTab("goals");
      setEditGoal(goal);
      setGoalOpen(true);
    },
  );
  useLinkedRecord(
    "journal",
    (db, id) =>
      db.from("journal_entries").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (entry) => {
      setTab("journal");
      setEditJournal(entry);
      setJournalOpen(true);
    },
  );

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
        onOpenChange={setGoalOpen}
        goal={editGoal}
        onSaved={() => { fetchData(); toast.success(editGoal ? "Goal updated" : "Goal created"); }}
      />
      <JournalDialog
        open={journalOpen}
        onOpenChange={setJournalOpen}
        existing={editJournal ?? todayEntry}
        onSaved={() => { fetchData(); toast.success("Journal saved"); }}
      />
      {milestonesGoal && (
        <MilestonesDialog goal={milestonesGoal} onClose={() => setMilestonesGoal(null)} />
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
