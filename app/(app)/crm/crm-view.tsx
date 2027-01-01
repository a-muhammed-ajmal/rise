"use client";

import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import type { Contact } from "@/lib/types/database";
import { loadContacts } from "@/lib/data/modules";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { useLinkedRecord, useLinkParam } from "@/lib/hooks/use-link-param";
import { useLiveRefresh, type LiveTable } from "@/lib/hooks/use-live-refresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
  Building2,
  Loader2,
  Users,
  Pencil,
  Trash2,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { STAGE_COLORS } from "./stages";

// Opened by a tap, so they load after the page is usable.
const ContactDialog = dynamic(() => import("./contact-form").then((m) => m.ContactDialog), {
  ssr: false,
});
const ContactDetail = dynamic(() => import("./contact-detail").then((m) => m.ContactDetail), {
  ssr: false,
});

const LIVE_TABLES: readonly LiveTable[] = ["contacts"];

export function CRMView({ initial }: { initial: ServerSnapshot<Contact[]> | null }) {
  const [contacts, setContacts] = useState<Contact[]>(initial?.data ?? []);
  const [loading, setLoading] = useState(!initial);
  const [search, setSearch] = useState("");
  const [contactFormOpen, setContactFormOpen] = useState(false);
  const [editContact, setEditContact] = useState<Contact | null>(null);
  const [selected, setSelected] = useState<Contact | null>(null);
  const [deleteContactId, setDeleteContactId] = useState<string | null>(null);

  const fetchContacts = useCallback(async (quiet = false) => {
    try {
      setContacts(await loadContacts(createClient()));
    } catch {
      if (!quiet) toast.error("Could not load contacts");
    }
    setLoading(false);
  }, []);

  // The server snapshot covers the first paint; refetch only when it is stale
  // (a Router Cache revisit) or missing (the server load failed).
  useEffect(() => {
    if (!isFreshSnapshot(initial)) fetchContacts();
  }, [fetchContacts, initial]);

  // Keeps the page right when something changes elsewhere. Silent: a phone that
  // has just woken up often has no connection for the first second.
  useLiveRefresh(LIVE_TABLES, () => fetchContacts(true));

  // ?add=contact (quick add) opens an empty form; ?contact= (a search result)
  // opens that contact.
  useLinkParam("add", (add) => {
    if (add !== "contact") return;
    setEditContact(null);
    setContactFormOpen(true);
  });
  useLinkedRecord(
    "contact",
    (db, id) => db.from("contacts").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (contact) => setSelected(contact),
  );

  async function handleDeleteContact() {
    if (!deleteContactId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("contacts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteContactId)
      .is("deleted_at", null);
    if (error) {
      toast.error("Could not move contact to the recycle bin");
      return;
    }
    setDeleteContactId(null);
    if (selected?.id === deleteContactId) setSelected(null);
    toast.success("Contact deleted");
    fetchContacts();
  }

  const filtered = contacts.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.company ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (c.email ?? "").toLowerCase().includes(search.toLowerCase()),
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div
      className="module-tone tone-crm p-3 md:p-5 max-w-2xl space-y-3"
    >
      <div className="flex items-center justify-between slide-up stagger-1">
        <h1 className="text-h1 font-heading tracking-tight flex items-center gap-2.5">
          <IconTile icon={Users} tone="crm" size="md" />
          CRM
        </h1>
        <Button
          size="sm"
          onClick={() => { setEditContact(null); setContactFormOpen(true); }}
          className="gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add Contact
        </Button>
      </div>

      <div className="relative slide-up stagger-2">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search contacts…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Users} tone="crm" className="slide-up stagger-3">
            {search ? "No contacts match your search." : "No contacts yet."}
          </EmptyState>
      ) : (
        <div className="space-y-2 stagger-list">
          {filtered.map((contact) => (
            <Card
              key={contact.id}
              className="card-hover cursor-pointer py-0"
              onClick={() => setSelected(contact)}
            >
              <CardContent className="p-3.5 flex items-center gap-3">
                <div className="home-avatar tone-crm w-11 h-11 rounded-full flex items-center justify-center shrink-0" aria-hidden="true">
                  <span className="font-semibold">
                    {contact.name[0].toUpperCase()}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">{contact.name}</p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    {contact.company && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Building2 className="w-3 h-3" />
                        {contact.company}
                      </span>
                    )}
                    {contact.email && (
                      <span className="text-xs text-muted-foreground hidden md:flex items-center gap-1">
                        <Mail className="w-3 h-3" />
                        {contact.email}
                      </span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  <Badge variant="secondary" className={`text-xs capitalize ${STAGE_COLORS[contact.stage]}`}>
                    {contact.stage}
                  </Badge>
                  <Badge variant="outline" className="text-xs capitalize">{contact.type}</Badge>
                </div>
                <DropdownMenu>
                  <RowMenuTrigger
                    label={`Options for ${contact.name}`}
                    onClick={(e) => e.stopPropagation()}
                  />
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={(e) => { e.stopPropagation(); setEditContact(contact); setContactFormOpen(true); }}
                    >
                      <Pencil aria-hidden="true" /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={(e) => { e.stopPropagation(); setDeleteContactId(contact.id); }}
                    >
                      <Trash2 aria-hidden="true" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Fab label="Add contact" onClick={() => { setEditContact(null); setContactFormOpen(true); }} />

      <ContactDialog
        open={contactFormOpen}
        onOpenChange={setContactFormOpen}
        contact={editContact}
        onSaved={() => { fetchContacts(); toast.success(editContact ? "Contact updated" : "Contact added"); }}
      />

      {selected && (
        <ContactDetail
          contact={selected}
          onClose={() => setSelected(null)}
          onSaved={(updatedContact) => {
            if (updatedContact) setSelected(updatedContact);
            fetchContacts();
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleteContactId}
        onOpenChange={(v) => { if (!v) setDeleteContactId(null); }}
        title="Delete contact?"
        description="This contact will move to the recycle bin. Their interactions stay attached and can be restored with them."
        onConfirm={handleDeleteContact}
      />
    </div>
  );
}
