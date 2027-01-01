"use client";

import { useState } from "react";
import { UserPen, UserPlus } from "lucide-react";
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
import type { Contact } from "@/lib/types/database";
import { STAGES } from "./stages";

const CONTACT_TYPES: readonly Contact["type"][] = [
  "lead",
  "prospect",
  "client",
  "network",
  "personal",
];

function isContactType(value: unknown): value is Contact["type"] {
  return CONTACT_TYPES.some((type) => type === value);
}

function isContactStage(value: unknown): value is Contact["stage"] {
  return STAGES.some((stage) => stage === value);
}

/** Adds a contact, or edits the one it is given. */
export function ContactDialog({
  open,
  onOpenChange,
  contact,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: Contact | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto md:max-w-md">
        <DialogHeader icon={contact ? UserPen : UserPlus} tone="crm">
          <DialogTitle>{contact ? "Edit Contact" : "New Contact"}</DialogTitle>
        </DialogHeader>
        {/* Mounted with the dialog: it starts from what was opened, and a live
            refresh behind it never touches what is being typed. */}
        <ContactForm contact={contact} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function ContactForm({
  contact,
  onClose,
  onSaved,
}: {
  contact: Contact | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(contact?.name ?? "");
  const [email, setEmail] = useState(contact?.email ?? "");
  const [phone, setPhone] = useState(contact?.phone ?? "");
  const [company, setCompany] = useState(contact?.company ?? "");
  const [role, setRole] = useState(contact?.role ?? "");
  const [type, setType] = useState<Contact["type"]>(contact?.type ?? "network");
  const [stage, setStage] = useState<Contact["stage"]>(contact?.stage ?? "new");
  const [dealValue, setDealValue] = useState(contact?.deal_value?.toString() ?? "");
  const [notes, setNotes] = useState(contact?.notes ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const fields = {
      name: name.trim(),
      email: email || null,
      phone: phone || null,
      company: company || null,
      role: role || null,
      type,
      stage,
      deal_value: dealValue ? Number(dealValue) : null,
      notes: notes || null,
    };
    const userId = await currentUserId();
    if (!userId) {
      setSaving(false);
      toast.error("Your session expired. Please sign in again.");
      return;
    }
    const contacts = createClient().from("contacts");
    const { error } = contact
      ? await contacts.update(fields).eq("id", contact.id)
      : await contacts.insert({ ...fields, user_id: userId, tags: [] });
    setSaving(false);
    if (error) {
      console.error("[crm] contact save failed:", error.message);
      toast.error("Could not save the contact. Please try again.");
      return;
    }
    onClose();
    onSaved();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="contact-name">Name</Label>
        <Input id="contact-name" placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="contact-email">Email</Label>
          <Input id="contact-email" type="email" placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-phone">Phone</Label>
          <Input id="contact-phone" placeholder="+971 50 000 0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="contact-company">Company</Label>
          <Input id="contact-company" placeholder="Company name" value={company} onChange={(e) => setCompany(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-role">Role</Label>
          <Input id="contact-role" placeholder="Job title" value={role} onChange={(e) => setRole(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="contact-type">Type</Label>
          <Select
            value={type}
            onValueChange={(value) => {
              if (isContactType(value)) setType(value);
            }}
          >
            <SelectTrigger id="contact-type"><SelectValue className="capitalize" /></SelectTrigger>
            <SelectContent>
              {CONTACT_TYPES.map((t) => (
                <SelectItem key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-stage">Stage</Label>
          <Select
            value={stage}
            onValueChange={(value) => {
              if (isContactStage(value)) setStage(value);
            }}
          >
            <SelectTrigger id="contact-stage"><SelectValue className="capitalize" /></SelectTrigger>
            <SelectContent>
              {STAGES.map((s) => (
                <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-deal">Deal value (AED, optional)</Label>
        <Input id="contact-deal" type="number" step="0.01" min="0" placeholder="0.00" value={dealValue} onChange={(e) => setDealValue(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-notes">Notes</Label>
        <Textarea id="contact-notes" placeholder="Notes, and a LinkedIn or WhatsApp link…" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : contact ? "Update" : "Add Contact"}</Button>
      </DialogFooter>
    </form>
  );
}
