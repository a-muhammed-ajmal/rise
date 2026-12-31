"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Contact, Interaction } from "@/lib/types/database";
import { formatAED, formatDate, todayISO } from "@/lib/format";
import { loadContacts } from "@/lib/data/modules";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { Fab } from "@/components/ui/fab";
import { RowMenuTrigger } from "@/components/ui/row-menu-trigger";
import { TextLinks } from "@/components/ui/text-links";
import { DateField } from "@/components/productivity/date-field";
import {
  Plus,
  Search,
  Building2,
  Loader2,
  Users,
  Pencil,
  Trash2,
  Phone,
  Mail,
  UserPen,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";

const STAGE_COLORS: Record<Contact["stage"], string> = {
  new:         "stage-new",
  qualified:   "stage-qualified",
  proposal:    "stage-proposal",
  negotiation: "stage-negotiation",
  won:         "stage-won",
  lost:        "stage-lost",
};

const STAGES: Contact["stage"][] = ["new", "qualified", "proposal", "negotiation", "won", "lost"];
const CONTACT_TYPES: Contact["type"][] = [
  "lead",
  "prospect",
  "client",
  "network",
  "personal",
];
const INTERACTION_TYPES: Interaction["type"][] = [
  "call",
  "email",
  "meeting",
  "message",
  "other",
];

function isContactType(value: unknown): value is Contact["type"] {
  return CONTACT_TYPES.some((type) => type === value);
}

function isContactStage(value: unknown): value is Contact["stage"] {
  return STAGES.some((stage) => stage === value);
}

function isInteractionType(value: unknown): value is Interaction["type"] {
  return INTERACTION_TYPES.some((type) => type === value);
}

export function CRMView({ initial }: { initial: ServerSnapshot<Contact[]> | null }) {
  const [contacts, setContacts] = useState<Contact[]>(initial?.data ?? []);
  const [loading, setLoading] = useState(!initial);
  const [search, setSearch] = useState("");
  const [contactFormOpen, setContactFormOpen] = useState(false);
  const [editContact, setEditContact] = useState<Contact | null>(null);
  const [selected, setSelected] = useState<Contact | null>(null);
  const [deleteContactId, setDeleteContactId] = useState<string | null>(null);

  const fetchContacts = useCallback(async () => {
    try {
      setContacts(await loadContacts(createClient()));
    } catch {
      toast.error("Could not load contacts");
    }
    setLoading(false);
  }, []);

  // The server snapshot covers the first paint; refetch only when it is stale
  // (a Router Cache revisit) or missing (the server load failed).
  useEffect(() => {
    if (!isFreshSnapshot(initial)) fetchContacts();
  }, [fetchContacts, initial]);

  // Quick-add intent: open the add-contact form via ?add=contact.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("add") === "contact") {
      setEditContact(null);
      setContactFormOpen(true);
      url.searchParams.delete("add");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }, []);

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

      <ContactForm
        open={contactFormOpen}
        onOpenChange={(v) => { setContactFormOpen(v); if (!v) setEditContact(null); }}
        initial={editContact}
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

// ─── Contact Form (create + edit) ─────────────────────────────────────────────

function ContactForm({
  open,
  onOpenChange,
  initial,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial: Contact | null;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [type, setType] = useState<Contact["type"]>("network");
  const [stage, setStage] = useState<Contact["stage"]>("new");
  const [dealValue, setDealValue] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initial) {
      setName(initial.name);
      setEmail(initial.email ?? "");
      setPhone(initial.phone ?? "");
      setCompany(initial.company ?? "");
      setRole(initial.role ?? "");
      setType(initial.type);
      setStage(initial.stage);
      setDealValue(initial.deal_value ? String(initial.deal_value) : "");
      setNotes(initial.notes ?? "");
    } else {
      setName(""); setEmail(""); setPhone(""); setCompany("");
      setRole(""); setType("network"); setStage("new"); setDealValue(""); setNotes("");
    }
  }, [initial, open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const supabase = createClient();

    if (initial) {
      const { error } = await supabase.from("contacts").update({
        name: name.trim(),
        email: email || null,
        phone: phone || null,
        company: company || null,
        role: role || null,
        type,
        stage,
        deal_value: dealValue ? parseFloat(dealValue) : null,
        notes: notes || null,
      }).eq("id", initial.id);
      if (error) {
        setSaving(false);
        toast.error("Could not update contact");
        return;
      }
    } else {
      const userId = await currentUserId();
      if (!userId) {
        setSaving(false);
        return;
      }
      const { error } = await supabase.from("contacts").insert({
        user_id: userId,
        name: name.trim(),
        email: email || null,
        phone: phone || null,
        company: company || null,
        role: role || null,
        type,
        stage,
        deal_value: dealValue ? parseFloat(dealValue) : null,
        notes: notes || null,
        tags: [],
      });
      if (error) {
        setSaving(false);
        toast.error("Could not create contact");
        return;
      }
    }

    setSaving(false);
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader icon={initial ? UserPen : UserPlus} tone="crm">
          <DialogTitle>{initial ? "Edit Contact" : "New Contact"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Name</Label>
            <Input placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Phone</Label>
              <Input placeholder="+971 50 000 0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Company</Label>
              <Input placeholder="Company name" value={company} onChange={(e) => setCompany(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Input placeholder="Job title" value={role} onChange={(e) => setRole(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select
                value={type}
                onValueChange={(value) => {
                  if (isContactType(value)) setType(value);
                }}
              >
                <SelectTrigger><SelectValue className="capitalize" /></SelectTrigger>
                <SelectContent>
                  {CONTACT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Stage</Label>
              <Select
                value={stage}
                onValueChange={(value) => {
                  if (isContactStage(value)) setStage(value);
                }}
              >
                <SelectTrigger><SelectValue className="capitalize" /></SelectTrigger>
                <SelectContent>
                  {STAGES.map((s) => (
                    <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Deal value (AED, optional)</Label>
            <Input type="number" step="0.01" min="0" placeholder="0.00" value={dealValue} onChange={(e) => setDealValue(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Notes</Label>
            <Textarea placeholder="Notes, and a LinkedIn or WhatsApp link…" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : initial ? "Update" : "Add Contact"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Contact Detail ───────────────────────────────────────────────────────────

function ContactDetail({
  contact,
  onClose,
  onSaved,
}: {
  contact: Contact;
  onClose: () => void;
  onSaved: (updated?: Contact) => void;
}) {
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  const [note, setNote] = useState("");
  const [intType, setIntType] = useState<Interaction["type"]>("call");
  const [followUp, setFollowUp] = useState("");
  const [deleteIntId, setDeleteIntId] = useState<string | null>(null);
  const [stageSaving, setStageSaving] = useState(false);

  async function loadInteractions() {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("interactions")
      .select("*")
      .is("deleted_at", null)
      .eq("contact_id", contact.id)
      .order("date", { ascending: false });
    if (error) {
      toast.error("Could not load interactions");
      return;
    }
    setInteractions(data ?? []);
  }

  useEffect(() => {
    loadInteractions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contact.id]);

  async function logInteraction(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) return;
    const { error: interactionError } = await supabase.from("interactions").insert({
      user_id: userId,
      contact_id: contact.id,
      type: intType,
      notes: note,
      date: todayISO(),
      follow_up_date: followUp || null,
    });
    if (interactionError) {
      toast.error("Could not log interaction");
      return;
    }
    const { error: contactError } = await supabase
      .from("contacts")
      .update({ last_contacted_at: new Date().toISOString() })
      .eq("id", contact.id);
    if (contactError) {
      toast.error("Interaction saved, but contact activity could not be updated");
    }
    setNote("");
    setFollowUp("");
    setLogOpen(false);
    loadInteractions();
    toast.success("Interaction logged");
    onSaved();
  }

  async function handleDeleteInteraction() {
    if (!deleteIntId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("interactions")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteIntId)
      .is("deleted_at", null);
    if (error) {
      toast.error("Could not move interaction to the recycle bin");
      return;
    }
    setDeleteIntId(null);
    toast.success("Interaction deleted");
    loadInteractions();
  }

  async function updateStage(newStage: Contact["stage"]) {
    setStageSaving(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("contacts")
      .update({ stage: newStage })
      .eq("id", contact.id)
      .select()
      .is("deleted_at", null)
      .single();
    setStageSaving(false);
    if (error) {
      toast.error("Could not update stage");
      return;
    }
    if (data) {
      toast.success(`Stage updated to ${newStage}`);
      onSaved(data);
    }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="md:max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader
          tone="crm"
          media={
            <span
              className="home-avatar inline-flex size-10 shrink-0 items-center justify-center rounded-full font-semibold"
              aria-hidden="true"
            >
              {contact.name[0]?.toUpperCase()}
            </span>
          }
        >
          <DialogTitle>{contact.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Contact info */}
          <div className="grid grid-cols-2 gap-2 text-sm">
            {contact.email && (
              <div>
                <p className="text-xs text-muted-foreground">Email</p>
                <a href={`mailto:${contact.email}`} className="rounded-sm text-brand-text outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/25 flex items-center gap-1 min-w-0 break-all">
                  <Mail className="w-3 h-3" />{contact.email}
                </a>
              </div>
            )}
            {contact.phone && (
              <div>
                <p className="text-xs text-muted-foreground">Phone</p>
                <a href={`tel:${contact.phone}`} className="rounded-sm text-brand-text outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/25 flex items-center gap-1 min-w-0 break-all">
                  <Phone className="w-3 h-3" />{contact.phone}
                </a>
              </div>
            )}
            {contact.company && (
              <div>
                <p className="text-xs text-muted-foreground">Company</p>
                <p>{contact.company}</p>
              </div>
            )}
            {contact.role && (
              <div>
                <p className="text-xs text-muted-foreground">Role</p>
                <p>{contact.role}</p>
              </div>
            )}
            {contact.deal_value && (
              <div>
                <p className="text-xs text-muted-foreground">Deal value</p>
                <p className="font-medium text-mod-finance">
                  {formatAED(contact.deal_value)}
                </p>
              </div>
            )}
            {contact.last_contacted_at && (
              <div>
                <p className="text-xs text-muted-foreground">Last contacted</p>
                <p>{formatDate(contact.last_contacted_at)}</p>
              </div>
            )}
          </div>

          <TextLinks text={contact.notes} />

          {/* Stage selector */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Pipeline Stage</p>
            <div className="flex gap-1.5 flex-wrap">
              {STAGES.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={stageSaving}
                  onClick={() => updateStage(s)}
                  aria-pressed={contact.stage === s}
                  className={`min-h-9 px-3 rounded-full text-xs font-medium transition-colors ${contact.stage === s ? STAGE_COLORS[s] + " ring-1 ring-inset ring-current" : "bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground"}`}
                >
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {contact.notes && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Notes</p>
              <p className="text-sm whitespace-pre-line break-words">{contact.notes}</p>
            </div>
          )}

          {/* Log interaction button */}
          <Button size="sm" onClick={() => setLogOpen(!logOpen)} className="w-full gap-1.5" variant={logOpen ? "outline" : "default"}>
            <Plus className="w-4 h-4" /> {logOpen ? "Cancel" : "Log Interaction"}
          </Button>

          {/* Log form */}
          {logOpen && (
            <form onSubmit={logInteraction} className="panel-in space-y-3 p-3.5 rounded-xl border border-border bg-muted/50">
              <Select
                value={intType}
                onValueChange={(value) => {
                  if (isInteractionType(value)) setIntType(value);
                }}
              >
                <SelectTrigger><SelectValue className="capitalize" /></SelectTrigger>
                <SelectContent>
                  {INTERACTION_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Textarea
                placeholder="Notes from this interaction…"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                required
              />
              <DateField
                value={followUp}
                onChange={setFollowUp}
                placeholder="Pick a follow-up date"
              />
              <Button size="sm" type="submit">Save</Button>
            </form>
          )}

          {/* Interaction history */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Interaction History
            </p>
            {interactions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No interactions logged.</p>
            ) : (
              interactions.map((i) => (
                <div key={i.id} className="py-2 pl-3.5 pr-2 rounded-lg border border-border space-y-1">
                  <div className="flex justify-between items-center">
                    <Badge variant="outline" className="text-xs capitalize">{i.type}</Badge>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground">{formatDate(i.date)}</span>
                      <button
                        type="button"
                        aria-label="Delete interaction"
                        onClick={() => setDeleteIntId(i.id)}
                        className="hit-area h-8 w-8 inline-flex items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--color-danger-tint)] hover:text-destructive"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm">{i.notes}</p>
                  {i.follow_up_date && (
                    <p className="text-xs text-mod-crm">Follow up: {formatDate(i.follow_up_date)}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </DialogContent>

      <ConfirmDialog
        open={!!deleteIntId}
        onOpenChange={(v) => { if (!v) setDeleteIntId(null); }}
        title="Delete interaction?"
        description="This interaction will move to the recycle bin and can be restored."
        onConfirm={handleDeleteInteraction}
      />
    </Dialog>
  );
}
