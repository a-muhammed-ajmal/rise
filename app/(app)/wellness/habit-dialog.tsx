"use client";

import { useState } from "react";
import { Clock, HeartPulse } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ColorSwatches } from "@/components/ui/color-swatches";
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
import type { Habit } from "@/lib/types/database";
import { cn } from "@/lib/utils";

// Ordered Mon–Sun for the specific-days compact picker (matching calendar convention)
const DAY_PICKER = [
  { dow: 1, letter: "M", name: "Monday" },
  { dow: 2, letter: "T", name: "Tuesday" },
  { dow: 3, letter: "W", name: "Wednesday" },
  { dow: 4, letter: "T", name: "Thursday" },
  { dow: 5, letter: "F", name: "Friday" },
  { dow: 6, letter: "S", name: "Saturday" },
  { dow: 0, letter: "S", name: "Sunday" },
];

const COLOR_SWATCHES = [
  "#6366f1", // indigo (default)
  "#f59e0b", // amber
  "#10b981", // emerald
  "#3b82f6", // blue
  "#ef4444", // red
  "#8b5cf6", // violet
  "#ec4899", // pink
  "#64748b", // slate
];

type RepeatMode = "daily" | "weekdays" | "weekends" | "specific";

const REPEAT_MODES: readonly RepeatMode[] = ["daily", "weekdays", "weekends", "specific"];
const REPEAT_LABELS: Record<RepeatMode, string> = {
  daily: "Every day",
  weekdays: "Weekdays (Mon–Fri)",
  weekends: "Weekends (Sat–Sun)",
  specific: "Specific days",
};

const REPEAT_DAYS: Record<Exclude<RepeatMode, "specific">, number[]> = {
  daily: [0, 1, 2, 3, 4, 5, 6],
  weekdays: [1, 2, 3, 4, 5],
  weekends: [0, 6],
};

function isRepeatMode(value: unknown): value is RepeatMode {
  return REPEAT_MODES.some((mode) => mode === value);
}

function detectRepeatMode(targetDays: readonly number[]): RepeatMode {
  const sorted = targetDays.toSorted((a, b) => a - b).join(",");
  return (
    REPEAT_MODES.find((mode) => mode !== "specific" && REPEAT_DAYS[mode].join(",") === sorted) ??
    "specific"
  );
}

/** Adds a habit, or edits the one it is given. */
export function HabitDialog({
  open,
  onOpenChange,
  habit,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  habit: Habit | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader icon={HeartPulse} tone="wellness">
          <DialogTitle>{habit ? "Edit Habit" : "New Habit"}</DialogTitle>
        </DialogHeader>
        {/* Mounted with the dialog: it starts from what was opened, and a live
            refresh behind it never touches what is being typed. */}
        <HabitForm habit={habit} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function HabitForm({
  habit,
  onClose,
  onSaved,
}: {
  habit: Habit | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(habit?.name ?? "");
  const [description, setDescription] = useState(habit?.description ?? "");
  const [targetDays, setTargetDays] = useState(habit?.target_days ?? REPEAT_DAYS.daily);
  const [repeatMode, setRepeatMode] = useState(() => detectRepeatMode(targetDays));
  const [reminderTime, setReminderTime] = useState(habit?.reminder_time?.slice(0, 5) ?? "");
  const [color, setColor] = useState(habit?.color ?? COLOR_SWATCHES[0]);
  const [saving, setSaving] = useState(false);

  function handleRepeatModeChange(mode: RepeatMode) {
    setRepeatMode(mode);
    // "Specific days" starts from the days already chosen.
    if (mode !== "specific") setTargetDays(REPEAT_DAYS[mode]);
  }

  function toggleDay(dow: number) {
    setTargetDays((days) =>
      days.includes(dow)
        ? days.filter((day) => day !== dow)
        : [...days, dow].sort((a, b) => a - b),
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || targetDays.length === 0) return;
    setSaving(true);
    const fields = {
      name: name.trim(),
      description: description.trim() || null,
      frequency: repeatMode === "daily" ? ("daily" as const) : ("custom" as const),
      target_days: targetDays,
      color,
      reminder_time: reminderTime || null,
    };
    const userId = await currentUserId();
    if (!userId) {
      setSaving(false);
      toast.error("Your session expired. Please sign in again.");
      return;
    }
    const habits = createClient().from("habits");
    const { error } = habit
      ? await habits.update(fields).eq("id", habit.id)
      : await habits.insert({ ...fields, user_id: userId, active: true, icon: "⭐" });
    setSaving(false);
    if (error) {
      console.error("[wellness] habit save failed:", error.message);
      toast.error("Could not save the habit. Please try again.");
      return;
    }
    onClose();
    onSaved();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* 1. Name */}
      <div className="space-y-2">
        <Label htmlFor="habit-name">Name</Label>
        <Input
          id="habit-name"
          placeholder="e.g. Morning run"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          required
        />
      </div>

      {/* 2. Description (optional) */}
      <div className="space-y-2">
        <Label htmlFor="habit-description">
          Description{" "}
          <span className="text-muted-foreground text-xs font-normal">(optional)</span>
        </Label>
        <Textarea
          id="habit-description"
          placeholder="What this habit means to you…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className="resize-none"
        />
      </div>

      {/* 3. Repeat */}
      <div className="space-y-2">
        <Label htmlFor="habit-repeat">Repeat</Label>
        <Select
          value={repeatMode}
          onValueChange={(value) => {
            if (isRepeatMode(value)) handleRepeatModeChange(value);
          }}
        >
          <SelectTrigger id="habit-repeat">
            <SelectValue>{REPEAT_LABELS[repeatMode]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {REPEAT_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>{REPEAT_LABELS[mode]}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {repeatMode === "specific" && (
          <div className="flex gap-1 pt-1">
            {DAY_PICKER.map(({ dow, letter, name: day }) => (
              <button
                key={dow}
                type="button"
                onClick={() => toggleDay(dow)}
                aria-label={day}
                aria-pressed={targetDays.includes(dow)}
                className={cn(
                  "min-h-10 flex-1 rounded-md text-xs font-semibold transition-colors",
                  targetDays.includes(dow)
                    ? "bg-brand-action text-white"
                    : "bg-muted text-muted-foreground hover:bg-accent",
                )}
              >
                {letter}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 4. Reminder time (optional) */}
      <div className="space-y-2">
        <Label htmlFor="habit-reminder" className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-muted-foreground" />
          Reminder time{" "}
          <span className="text-muted-foreground text-xs font-normal">(optional)</span>
        </Label>
        <Input
          id="habit-reminder"
          type="time"
          value={reminderTime}
          onChange={(e) => setReminderTime(e.target.value)}
          className="w-36"
        />
      </div>

      {/* 5. Color */}
      <div className="space-y-2">
        <Label>Color</Label>
        <ColorSwatches colors={COLOR_SWATCHES} value={color} onChange={setColor} />
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || targetDays.length === 0}>
          {saving ? "Saving…" : habit ? "Update" : "Add Habit"}
        </Button>
      </DialogFooter>
    </form>
  );
}
