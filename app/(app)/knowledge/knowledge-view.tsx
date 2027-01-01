"use client";

import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import type { Note, Link } from "@/lib/types/database";
import { formatDate } from "@/lib/format";
import { loadKnowledgeData, type KnowledgeData } from "@/lib/data/modules";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { useLinkedRecord, useLinkParam } from "@/lib/hooks/use-link-param";
import { useLiveRefresh, type LiveTable } from "@/lib/hooks/use-live-refresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  Search,
  StickyNote,
  LinkIcon,
  Loader2,
  BookOpen,
  Pencil,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";

// Opened by a tap, so they load after the page is usable.
const NoteDialog = dynamic(() => import("./note-dialog").then((m) => m.NoteDialog), { ssr: false });
const LinkDialog = dynamic(() => import("./link-dialog").then((m) => m.LinkDialog), { ssr: false });

function isKnowledgeTab(value: unknown): value is "notes" | "links" {
  return value === "notes" || value === "links";
}

const LIVE_TABLES: readonly LiveTable[] = ["notes", "links"];

export function KnowledgeView({
  initial,
}: {
  initial: ServerSnapshot<KnowledgeData> | null;
}) {
  const [tab, setTab] = useState<"notes" | "links">("notes");
  const [notes, setNotes] = useState<Note[]>(initial?.data.notes ?? []);
  const [links, setLinks] = useState<Link[]>(initial?.data.links ?? []);
  const [loading, setLoading] = useState(!initial);
  const [search, setSearch] = useState("");

  // Note state
  const [noteOpen, setNoteOpen] = useState(false);
  const [editNote, setEditNote] = useState<Note | null>(null);
  const [deleteNoteId, setDeleteNoteId] = useState<string | null>(null);

  // Link state
  const [linkOpen, setLinkOpen] = useState(false);
  const [editLink, setEditLink] = useState<Link | null>(null);
  const [deleteLinkId, setDeleteLinkId] = useState<string | null>(null);

  const fetchData = useCallback(async (quiet = false) => {
    try {
      const data = await loadKnowledgeData(createClient());
      setNotes(data.notes);
      setLinks(data.links);
    } catch (error) {
      console.error("[knowledge] fetch failed:", error);
      if (!quiet) toast.error("Could not load notes and links. Please refresh and try again.");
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

  // ?add=note|link (quick add) opens an empty form; ?note= and ?link= (search
  // results) open that record.
  useLinkParam("add", (add) => {
    if (add === "note") {
      setEditNote(null);
      setNoteOpen(true);
    } else if (add === "link") {
      setEditLink(null);
      setLinkOpen(true);
    }
  });
  useLinkedRecord(
    "note",
    (db, id) => db.from("notes").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (note) => {
      setTab("notes");
      setEditNote(note);
      setNoteOpen(true);
    },
  );
  useLinkedRecord(
    "link",
    (db, id) => db.from("links").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (link) => {
      setTab("links");
      setEditLink(link);
      setLinkOpen(true);
    },
  );

  async function handleDeleteNote() {
    if (!deleteNoteId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("notes")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteNoteId)
      .is("deleted_at", null);
    if (error) {
      console.error("[knowledge] note soft delete failed:", error.message);
      toast.error("Could not delete the note. Please try again.");
      return;
    }
    setDeleteNoteId(null);
    toast.success("Note moved to the recycle bin");
    await fetchData();
  }

  async function handleDeleteLink() {
    if (!deleteLinkId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("links")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteLinkId)
      .is("deleted_at", null);
    if (error) {
      console.error("[knowledge] link soft delete failed:", error.message);
      toast.error("Could not delete the link. Please try again.");
      return;
    }
    setDeleteLinkId(null);
    toast.success("Link moved to the recycle bin");
    await fetchData();
  }

  const filteredNotes = notes.filter(
    (n) =>
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.content.toLowerCase().includes(search.toLowerCase()) ||
      n.tags.some((t) => t.toLowerCase().includes(search.toLowerCase())),
  );
  const filteredLinks = links.filter(
    (l) =>
      (l.title ?? "").toLowerCase().includes(search.toLowerCase()) ||
      l.url.toLowerCase().includes(search.toLowerCase()) ||
      l.tags.some((t) => t.toLowerCase().includes(search.toLowerCase())),
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-mod-knowledge" />
      </div>
    );
  }

  return (
    <div
      className="module-tone tone-knowledge p-3 md:p-5 max-w-2xl space-y-3"
    >
      <div className="flex items-center justify-between slide-up stagger-1">
        <h1 className="text-h1 font-heading tracking-tight flex items-center gap-2.5">
          <IconTile icon={BookOpen} tone="knowledge" size="md" />
          Knowledge
        </h1>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => { setEditLink(null); setLinkOpen(true); }}
            className="gap-1.5"
          >
            <LinkIcon className="w-4 h-4" /> Link
          </Button>
          <Button
            size="sm"
            onClick={() => { setEditNote(null); setNoteOpen(true); }}
            className="gap-1.5"
          >
            <Plus className="w-4 h-4" /> Note
          </Button>
        </div>
      </div>

      <div className="relative slide-up stagger-2">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search notes, links…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (isKnowledgeTab(value)) setTab(value);
        }}
      >
        <TabsList className="w-full">
          <TabsTrigger value="notes" className="flex-1 gap-1.5">
            <StickyNote className="w-3.5 h-3.5" /> Notes ({filteredNotes.length})
          </TabsTrigger>
          <TabsTrigger value="links" className="flex-1 gap-1.5">
            <LinkIcon className="w-3.5 h-3.5" /> Links ({filteredLinks.length})
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "notes" && (
        <div className="space-y-3 stagger-list">
          {filteredNotes.length === 0 ? (
            <EmptyState icon={StickyNote} tone="knowledge">
                {search ? "No notes match your search." : "No notes yet."}
              </EmptyState>
          ) : (
            filteredNotes.map((note) => (
              <Card key={note.id} className="card-hover py-0">
                <CardContent className="p-4 space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <p
                      className="font-medium text-sm cursor-pointer flex-1 truncate"
                      onClick={() => { setEditNote(note); setNoteOpen(true); }}
                    >
                      {note.title}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <p className="text-xs text-muted-foreground">{formatDate(note.updated_at)}</p>
                      <DropdownMenu>
                        <RowMenuTrigger label={`Options for ${note.title}`} />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => { setEditNote(note); setNoteOpen(true); }}>
                            <Pencil aria-hidden="true" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setDeleteNoteId(note.id)}
                          >
                            <Trash2 aria-hidden="true" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2">{note.content}</p>
                  {note.tags.length > 0 && (
                    <div className="flex gap-1 flex-wrap">
                      {note.tags.map((tag) => (
                        <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === "links" && (
        <div className="space-y-3 stagger-list">
          {filteredLinks.length === 0 ? (
            <EmptyState icon={LinkIcon} tone="knowledge">
                {search ? "No links match your search." : "No links saved yet."}
              </EmptyState>
          ) : (
            filteredLinks.map((link) => (
              <Card key={link.id} className="card-hover py-0">
                <CardContent className="p-4 flex items-start gap-3">
                  <IconTile icon={LinkIcon} tone="knowledge" variant="soft" size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-sm text-primary hover:underline block truncate"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {link.title ?? link.url}
                        <ExternalLink className="w-3 h-3 inline ml-1 opacity-60" />
                      </a>
                      <DropdownMenu>
                        <RowMenuTrigger label={`Options for ${link.title ?? link.url}`} />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => { setEditLink(link); setLinkOpen(true); }}>
                            <Pencil aria-hidden="true" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setDeleteLinkId(link.id)}
                          >
                            <Trash2 aria-hidden="true" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    {link.description && (
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{link.description}</p>
                    )}
                    <p className="text-xs text-muted-foreground truncate mt-0.5">{link.url}</p>
                    {link.tags.length > 0 && (
                      <div className="flex gap-1 flex-wrap mt-1">
                        {link.tags.map((tag) => (
                          <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      <Fab label="Add note" onClick={() => { setEditNote(null); setNoteOpen(true); }} />

      <NoteDialog
        open={noteOpen}
        onOpenChange={setNoteOpen}
        note={editNote}
        onSaved={() => { fetchData(); toast.success(editNote ? "Note updated" : "Note saved"); }}
      />
      <LinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        link={editLink}
        onSaved={() => { fetchData(); toast.success(editLink ? "Link updated" : "Link saved"); }}
      />

      <ConfirmDialog
        open={!!deleteNoteId}
        onOpenChange={(v) => { if (!v) setDeleteNoteId(null); }}
        title="Delete note?"
        description="This note will move to the recycle bin and can be restored."
        onConfirm={handleDeleteNote}
      />
      <ConfirmDialog
        open={!!deleteLinkId}
        onOpenChange={(v) => { if (!v) setDeleteLinkId(null); }}
        title="Delete link?"
        description="This saved link will move to the recycle bin and can be restored."
        onConfirm={handleDeleteLink}
      />
    </div>
  );
}
