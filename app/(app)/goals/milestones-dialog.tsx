"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckSquare, ListChecks, Loader2, Plus, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { useLiveRefresh, type LiveTable } from "@/lib/hooks/use-live-refresh";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Goal, Milestone } from "@/lib/types/database";

const LIVE_TABLES: readonly LiveTable[] = ["milestones"];

/** The steps of one goal: add, tick off, delete. */
export function MilestonesDialog({
  goal,
  onClose,
}: {
  goal: Goal;
  onClose: () => void;
}) {
  const [milestones, setMilestones] = useState<Milestone[] | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState("");
  const [adding, setAdding] = useState(false);
  const [deleteMilestoneId, setDeleteMilestoneId] = useState<string | null>(null);

  const loadMilestones = useCallback(async () => {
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
      setMilestones((current) => current ?? []);
      return;
    }
    setMilestones(data ?? []);
  }, [goal.id]);

  useEffect(() => {
    void loadMilestones();
  }, [loadMilestones]);
  useLiveRefresh(LIVE_TABLES, () => void loadMilestones());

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

          {milestones === null ? (
            <div className="flex justify-center py-6" role="status" aria-label="Loading milestones">
              <Loader2 className="size-5 animate-spin text-mod-goals" aria-hidden="true" />
            </div>
          ) : milestones.length === 0 ? (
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
