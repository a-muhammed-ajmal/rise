"use client";

import { useState } from "react";
import { LinkIcon } from "lucide-react";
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
import type { Link } from "@/lib/types/database";

/** Saves a link, or edits the one it is given. */
export function LinkDialog({
  open,
  onOpenChange,
  link,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  link: Link | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md">
        <DialogHeader icon={LinkIcon} tone="knowledge">
          <DialogTitle>{link ? "Edit Link" : "Save Link"}</DialogTitle>
        </DialogHeader>
        {/* Mounted with the dialog: it starts from what was opened, and a live
            refresh behind it never touches what is being typed. */}
        <LinkForm link={link} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function LinkForm({
  link,
  onClose,
  onSaved,
}: {
  link: Link | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [url, setUrl] = useState(link?.url ?? "");
  const [title, setTitle] = useState(link?.title ?? "");
  const [description, setDescription] = useState(link?.description ?? "");
  const [tagsInput, setTagsInput] = useState(link?.tags.join(", ") ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    setSaving(true);
    const supabase = createClient();
    const tags = tagsInput.split(",").map((t) => t.trim()).filter(Boolean);
    let errorMessage: string | null = null;

    if (link) {
      const { error } = await supabase
        .from("links")
        .update({
          url,
          title: title || null,
          description: description || null,
          tags,
        })
        .eq("id", link.id);
      errorMessage = error?.message ?? null;
    } else {
      const userId = await currentUserId();
      if (!userId) {
        setSaving(false);
        toast.error("Your session expired. Please sign in again.");
        return;
      }
      const { error } = await supabase.from("links").insert({
        user_id: userId,
        url,
        title: title || null,
        description: description || null,
        tags,
      });
      errorMessage = error?.message ?? null;
    }
    if (errorMessage) {
      console.error("[knowledge] link save failed:", errorMessage);
      toast.error("Could not save the link. Please try again.");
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
        <Label htmlFor="link-url">URL</Label>
        <Input id="link-url" type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} autoFocus required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="link-title">Title (optional)</Label>
        <Input id="link-title" placeholder="Descriptive title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="link-notes">Notes (optional)</Label>
        <Textarea id="link-notes" placeholder="Why are you saving this?" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="link-tags">Tags</Label>
        <Input id="link-tags" placeholder="e.g. research, tool, reference" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : link ? "Update" : "Save Link"}</Button>
      </DialogFooter>
    </form>
  );
}
