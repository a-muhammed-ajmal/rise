"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail, Phone, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DateField } from "@/components/productivity/date-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextLinks } from "@/components/ui/text-links";
import { Textarea } from "@/components/ui/textarea";
import { formatAED, formatDate, todayISO } from "@/lib/format";
import { useLiveRefresh, type LiveTable } from "@/lib/hooks/use-live-refresh";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Contact, Interaction } from "@/lib/types/database";
import { STAGE_COLORS, STAGES } from "./stages";

const LIVE_TABLES: readonly LiveTable[] = ["interactions"];

const INTERACTION_TYPES: readonly Interaction["type"][] = [
  "call",
  "email",
  "meeting",
  "message",
  "other",
];

function isInteractionType(value: unknown): value is Interaction["type"] {
  return INTERACTION_TYPES.some((type) => type === value);
}

/** One contact: details, pipeline stage and the history of contact with them. */
export function ContactDetail({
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

  const loadInteractions = useCallback(async () => {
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
  }, [contact.id]);

  useEffect(() => {
    void loadInteractions();
  }, [loadInteractions]);
  useLiveRefresh(LIVE_TABLES, () => void loadInteractions());

  async function logInteraction(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      toast.error("Your session expired. Please sign in again.");
      return;
    }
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
            {contact.deal_value !== null && contact.deal_value > 0 && (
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
