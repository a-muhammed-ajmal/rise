"use client";

import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Habit, HabitLog } from "@/lib/types/database";
import { todayISO, todayDOW, display12h } from "@/lib/format";
import { loadWellnessData, type WellnessData } from "@/lib/data/modules";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { useLinkedRecord, useLinkParam } from "@/lib/hooks/use-link-param";
import { useLiveRefresh, type LiveTable } from "@/lib/hooks/use-live-refresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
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
  Flame,
  Timer,
  Loader2,
  Heart,
  Clock,
  Pencil,
  Trash2,
  Archive,
  Check,
  X,
  Undo2,
} from "lucide-react";
import { habitStreak } from "@/lib/wellness/streak";
import { toast } from "sonner";

// Opened by a tap, so they load after the page is usable.
const HabitDialog = dynamic(() => import("./habit-dialog").then((m) => m.HabitDialog), {
  ssr: false,
});
const FocusTimerDialog = dynamic(
  () => import("./focus-timer-dialog").then((m) => m.FocusTimerDialog),
  { ssr: false },
);
const AffirmationDialog = dynamic(
  () => import("@/components/wellness/affirmation-dialog").then((m) => m.AffirmationDialog),
  { ssr: false },
);

const DAYS_LONG = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const LIVE_TABLES: readonly LiveTable[] = ["habits", "habit_logs"];

export function WellnessView({ initial }: { initial: ServerSnapshot<WellnessData> | null }) {
  const [habits, setHabits] = useState<Habit[]>(initial?.data.habits ?? []);
  const [logs, setLogs] = useState<HabitLog[]>(initial?.data.logs ?? []);
  const [loading, setLoading] = useState(!initial);
  const [habitDialogOpen, setHabitDialogOpen] = useState(false);
  const [editHabit, setEditHabit] = useState<Habit | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const [deleteHabitId, setDeleteHabitId] = useState<string | null>(null);
  const [viewHabit, setViewHabit] = useState<Habit | null>(null);
  const today = todayISO();
  const todayDow = todayDOW();

  const fetchData = useCallback(async (quiet = false) => {
    try {
      const data = await loadWellnessData(createClient(), today);
      setHabits(data.habits);
      setLogs(data.logs);
    } catch (error) {
      console.error("[wellness] fetch failed:", error);
      if (!quiet) toast.error("Could not load habits. Please refresh and try again.");
    }
    setLoading(false);
  }, [today]);

  // The server snapshot covers the first paint; refetch only when it is stale
  // (a Router Cache revisit, or the day rolled over) or missing.
  useEffect(() => {
    if (!isFreshSnapshot(initial)) fetchData();
  }, [fetchData, initial]);

  // Keeps the page right when something changes elsewhere. Silent: a phone that
  // has just woken up often has no connection for the first second.
  useLiveRefresh(LIVE_TABLES, () => fetchData(true));

  // ?add=habit (quick add) opens an empty form; ?habit= (a search result) opens
  // that habit.
  useLinkParam("add", (add) => {
    if (add !== "habit") return;
    setEditHabit(null);
    setHabitDialogOpen(true);
  });
  useLinkedRecord(
    "habit",
    (db, id) => db.from("habits").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (habit) => setViewHabit(habit),
  );

  async function markDone(habitId: string) {
    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      toast.error("Your session expired. Please sign in again.");
      return;
    }
    const { error } = await supabase.from("habit_logs").upsert(
      {
        user_id: userId,
        habit_id: habitId,
        logged_date: today,
        completed: true,
        deleted_at: null,
      },
      { onConflict: "habit_id,logged_date" },
    );
    if (error) {
      console.error("[wellness] mark done failed:", error.message);
      toast.error("Could not mark this habit done. Please try again.");
      return;
    }
    await fetchData();
  }

  async function markNotDone(habitId: string) {
    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      toast.error("Your session expired. Please sign in again.");
      return;
    }
    const { error } = await supabase.from("habit_logs").upsert(
      {
        user_id: userId,
        habit_id: habitId,
        logged_date: today,
        completed: false,
        deleted_at: null,
      },
      { onConflict: "habit_id,logged_date" },
    );
    if (error) {
      console.error("[wellness] mark not done failed:", error.message);
      toast.error("Could not update this habit. Please try again.");
      return;
    }
    await fetchData();
  }

  async function undoMark(habitId: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("habit_logs")
      .update({ deleted_at: new Date().toISOString() })
      .eq("habit_id", habitId)
      .eq("logged_date", today)
      .is("deleted_at", null);
    if (error) {
      console.error("[wellness] undo mark failed:", error.message);
      toast.error("Could not undo this habit mark. Please try again.");
      return;
    }
    await fetchData();
  }

  async function handleArchiveHabit(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("habits")
      .update({ active: false })
      .eq("id", id);
    if (error) {
      console.error("[wellness] archive failed:", error.message);
      toast.error("Could not archive the habit. Please try again.");
      return;
    }
    toast.success("Habit archived");
    await fetchData();
  }

  async function handleDeleteHabit() {
    if (!deleteHabitId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("habits")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteHabitId)
      .is("deleted_at", null);
    if (error) {
      console.error("[wellness] habit soft delete failed:", error.message);
      toast.error("Could not delete the habit. Please try again.");
      return;
    }
    setDeleteHabitId(null);
    toast.success("Habit moved to the recycle bin");
    await fetchData();
  }

  // Streaks use the same rule as Home (lib/wellness/streak.ts): consecutive
  // completed scheduled days back from yesterday, in Dubai dates. The view
  // loads STREAK_WINDOW_DAYS of logs, so a longer streak is shown as "30+".
  function getStreak(habit: Habit) {
    return habitStreak(habit, logs, today);
  }

  const todayHabits = habits.filter((h) => h.target_days.includes(todayDow));
  // Map habit_id → completed (true/false) for today's logs (includes both states)
  const todayLogMap = new Map(
    logs.filter((l) => l.logged_date === today).map((l) => [l.habit_id, l.completed]),
  );
  const completedToday = todayHabits.filter((h) => todayLogMap.get(h.id) === true).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-mod-wellness" />
      </div>
    );
  }

  return (
    <div className="module-tone tone-wellness p-3 md:p-5 max-w-2xl space-y-3">
      <div className="flex items-center justify-between slide-up stagger-1">
        <h1 className="text-h1 font-heading tracking-tight flex items-center gap-2.5">
          <IconTile icon={Heart} tone="wellness" size="md" />
          Wellness
        </h1>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setFocusOpen(true)} className="gap-1.5">
            <Timer className="w-4 h-4" /> Focus
          </Button>
          <Button
            size="sm"
            onClick={() => { setEditHabit(null); setHabitDialogOpen(true); }}
            className="gap-1.5"
          >
            <Plus className="w-4 h-4" /> Habit
          </Button>
        </div>
      </div>

      {todayHabits.length > 0 && (
        <Card className="slide-up stagger-2 py-0">
          <CardContent className="p-4 space-y-2.5">
            <div className="flex justify-between text-sm">
              <span className="font-medium">Today&apos;s habits</span>
              <span className="text-muted-foreground">{completedToday}/{todayHabits.length}</span>
            </div>
            <Progress
              value={todayHabits.length > 0 ? (completedToday / todayHabits.length) * 100 : 0}
              className="h-2"
            />
          </CardContent>
        </Card>
      )}

      <div className="space-y-2 stagger-list">
        {habits.length === 0 ? (
          <EmptyState icon={Heart} tone="wellness">No habits yet. Add one to get started.</EmptyState>
        ) : (
          habits.map((habit) => {
            const isDueToday = habit.target_days.includes(todayDow);
            const logCompleted = todayLogMap.get(habit.id);
            const markState =
              logCompleted === true ? "done" : logCompleted === false ? "notDone" : "none";
            const streak = getStreak(habit);

            const cardBorderClass =
              markState === "done"
                ? "border-[var(--color-success)]/25 bg-[var(--color-success-tint)]"
                : markState === "notDone"
                  ? "border-[var(--color-danger)]/25 bg-[var(--color-danger-tint)]"
                  : "";

            const cardLeftBorder =
              markState === "done"
                ? "border-l-[3px] border-l-[var(--color-success)]"
                : markState === "notDone"
                  ? "border-l-[3px] border-l-[var(--color-danger)]"
                  : "border-l-[3px] border-l-mod-wellness";

            return (
              <Card key={habit.id} className={`card-hover py-0 ${cardBorderClass} ${cardLeftBorder}`}>
                <CardContent className="py-3 pl-3.5 pr-2 flex items-center gap-3">
                  <div
                    className={`flex-1 min-w-0 ${habit.description ? "cursor-pointer" : ""}`}
                    onClick={() => { if (habit.description) setViewHabit(habit); }}
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: habit.color ?? "var(--brand)" }}
                      />
                      <span className="text-sm font-medium truncate">{habit.name}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                      {habit.target_days.length === 7
                        ? "Every day"
                        : habit.target_days.map((d) => DAYS_LONG[d]).join(", ")}
                      {habit.reminder_time && (
                        <span className="flex items-center gap-0.5 ml-1">
                          <Clock className="w-3 h-3" />
                          {display12h(habit.reminder_time)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {streak.days > 0 && (
                      <Badge variant="secondary" className="gap-1 text-xs">
                        <Flame className="w-3 h-3 text-[var(--color-warning)]" aria-hidden="true" />
                        {streak.days}
                        {streak.capped && "+"}
                        <span className="sr-only"> day streak</span>
                      </Badge>
                    )}

                    {/* Mark buttons — right side, next to ⋮ */}
                    {markState === "none" && isDueToday ? (
                      <>
                        <button
                          type="button"
                          onClick={() => markDone(habit.id)}
                          className="habit-mark habit-mark--done hit-area size-9 rounded-full flex items-center justify-center"
                          aria-label="Mark done"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => markNotDone(habit.id)}
                          className="habit-mark habit-mark--skip hit-area size-9 rounded-full flex items-center justify-center"
                          aria-label="Mark not done"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    ) : markState === "done" ? (
                      <>
                        <div className="habit-mark habit-mark--done habit-mark--set mark-pop size-9 rounded-full flex items-center justify-center">
                          <Check className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <button
                          type="button"
                          onClick={() => undoMark(habit.id)}
                          className="hit-area inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                          aria-label="Undo"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : markState === "notDone" ? (
                      <>
                        <div className="habit-mark habit-mark--skip habit-mark--set mark-pop size-9 rounded-full flex items-center justify-center">
                          <X className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <button
                          type="button"
                          onClick={() => undoMark(habit.id)}
                          className="hit-area inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                          aria-label="Undo"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : null}

                    <DropdownMenu>
                      <RowMenuTrigger label={`Options for ${habit.name}`} />
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => { setEditHabit(habit); setHabitDialogOpen(true); }}>
                          <Pencil aria-hidden="true" /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleArchiveHabit(habit.id)}>
                          <Archive aria-hidden="true" /> Archive
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => setDeleteHabitId(habit.id)}
                        >
                          <Trash2 aria-hidden="true" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      <Fab label="Add habit" onClick={() => { setEditHabit(null); setHabitDialogOpen(true); }} />

      <HabitDialog
        open={habitDialogOpen}
        onOpenChange={setHabitDialogOpen}
        habit={editHabit}
        onSaved={() => { fetchData(); toast.success(editHabit ? "Habit updated" : "Habit added"); }}
      />
      <FocusTimerDialog open={focusOpen} onOpenChange={setFocusOpen} />
      <AffirmationDialog habit={viewHabit} onClose={() => setViewHabit(null)} />

      <ConfirmDialog
        open={!!deleteHabitId}
        onOpenChange={(v) => { if (!v) setDeleteHabitId(null); }}
        title="Delete habit?"
        description="This habit will move to the recycle bin. Its history stays intact and can be restored."
        onConfirm={handleDeleteHabit}
      />
    </div>
  );
}
