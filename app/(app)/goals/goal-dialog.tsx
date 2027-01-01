"use client";

import { useState } from "react";
import { Target } from "lucide-react";
import { toast } from "sonner";

import { DateField } from "@/components/productivity/date-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Goal } from "@/lib/types/database";

const CATEGORIES: readonly Goal["category"][] = [
  "personal",
  "professional",
  "health",
  "financial",
  "other",
];

function isGoalCategory(value: unknown): value is Goal["category"] {
  return CATEGORIES.some((category) => category === value);
}

/** Creates a goal, or edits the one it is given. */
export function GoalDialog({
  open,
  onOpenChange,
  goal,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal: Goal | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader icon={Target} tone="goals">
          <DialogTitle>{goal ? "Edit Goal" : "New Goal"}</DialogTitle>
        </DialogHeader>
        {/* Mounted with the dialog: it starts from what was opened, and a live
            refresh behind it never touches what is being typed. */}
        <GoalForm goal={goal} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function GoalForm({
  goal,
  onClose,
  onSaved,
}: {
  goal: Goal | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(goal?.title ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [category, setCategory] = useState<Goal["category"]>(goal?.category ?? "personal");
  const [targetDate, setTargetDate] = useState(goal?.target_date ?? "");
  const [progress, setProgress] = useState(goal?.progress ?? 0);
  const [saving, setSaving] = useState(false);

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
    onClose();
    onSaved();
  }

  return (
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
              {CATEGORIES.map((c) => (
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
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : goal ? "Update" : "Create Goal"}</Button>
      </DialogFooter>
    </form>
  );
}
