"use client";

import { useState } from "react";
import { StickyNote } from "lucide-react";
import { toast } from "sonner";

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
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Note } from "@/lib/types/database";

/** Writes a note, or edits the one it is given. */
export function NoteDialog({
  open,
  onOpenChange,
  note,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  note: Note | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader icon={StickyNote} tone="knowledge">
          <DialogTitle>{note ? "Edit Note" : "New Note"}</DialogTitle>
        </DialogHeader>
        {/* Mounted with the dialog: it starts from what was opened, and a live
            refresh behind it never touches what is being typed. */}
        <NoteForm note={note} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({
  note,
  onClose,
  onSaved,
}: {
  note: Note | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [content, setContent] = useState(note?.content ?? "");
  const [tagsInput, setTagsInput] = useState(note?.tags.join(", ") ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    const supabase = createClient();
    const tags = tagsInput.split(",").map((t) => t.trim()).filter(Boolean);
    let errorMessage: string | null = null;
    if (note) {
      const { error } = await supabase
        .from("notes")
        .update({ title, content, tags })
        .eq("id", note.id);
      errorMessage = error?.message ?? null;
    } else {
      const userId = await currentUserId();
      if (!userId) {
        setSaving(false);
        toast.error("Your session expired. Please sign in again.");
        return;
      }
      const { error } = await supabase.from("notes").insert({
        user_id: userId,
        title,
        content,
        tags,
        linked_to_type: null,
        linked_to_id: null,
      });
      errorMessage = error?.message ?? null;
    }
    if (errorMessage) {
      console.error("[knowledge] note save failed:", errorMessage);
      toast.error("Could not save the note. Please try again.");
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
        <Label htmlFor="note-title">Title</Label>
        <Input id="note-title" placeholder="Note title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="note-content">Content</Label>
        <Textarea id="note-content" placeholder="Write your note…" value={content} onChange={(e) => setContent(e.target.value)} rows={8} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="note-tags">Tags (comma-separated)</Label>
        <Input id="note-tags" placeholder="e.g. work, idea, meeting" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : note ? "Update" : "Save Note"}</Button>
      </DialogFooter>
    </form>
  );
}
