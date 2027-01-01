"use client";

import { useState } from "react";
import { NotebookPen } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { todayISO } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { JournalEntry } from "@/lib/types/database";
import { MOODS } from "./moods";

/** Writes today's entry, or edits the one it is given. */
export function JournalDialog({
  open,
  onOpenChange,
  existing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: JournalEntry | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader icon={NotebookPen} tone="goals">
          <DialogTitle>{existing ? "Edit Entry" : "Today's Journal"}</DialogTitle>
        </DialogHeader>
        {/* Mounted with the dialog: it starts from what was opened, and a live
            refresh behind it never touches what is being typed. */}
        <JournalForm existing={existing} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function JournalForm({
  existing,
  onClose,
  onSaved,
}: {
  existing: JournalEntry | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [content, setContent] = useState(existing?.content ?? "");
  const [mood, setMood] = useState(existing?.mood ?? null);
  const [saving, setSaving] = useState(false);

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
        .update({ content, mood })
        .eq("id", existing.id);
      errorMessage = error?.message ?? null;
    } else {
      // One entry a day: a deleted one still holds today's place, so it is
      // brought back with the new text.
      const { error } = await supabase.from("journal_entries").upsert(
        { user_id: userId, date: todayISO(), content, mood, tags: [], deleted_at: null },
        { onConflict: "user_id,date" },
      );
      errorMessage = error?.message ?? null;
    }
    if (errorMessage) {
      console.error("[goals] journal save failed:", errorMessage);
      toast.error("Could not save the journal entry. Please try again.");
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
        <Label id="journal-mood">How are you feeling?</Label>
        <div role="group" aria-labelledby="journal-mood" className="grid grid-cols-5 gap-1.5">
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
        <Label htmlFor="journal-content">Write your thoughts</Label>
        <Textarea
          id="journal-content"
          placeholder="What happened today? What are you grateful for?"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={6}
          autoFocus
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save Entry"}</Button>
      </DialogFooter>
    </form>
  );
}
