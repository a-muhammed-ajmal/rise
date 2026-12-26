"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { NothingAppearsGuide } from "@/components/settings/phone-setup";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { usePushSubscription } from "@/lib/hooks/use-push-subscription";
import {
  hideReminderPrompt,
  isAndroid,
  isInstalledApp,
  isPushSupported,
  isReminderPromptHidden,
  readChoice,
} from "@/lib/push/client";
import { watchPermission } from "@/lib/push/permission";

/**
 * Home's one-tap way to turn reminders on for this phone. Each phone has to be
 * turned on by itself, and nothing else said so: a phone where nobody had
 * opened Settings stayed silent with no sign that anything was missing.
 *
 * Only on Android, and only while reminders are off here. "No thanks", and
 * turning them off in Settings, hide it until they are turned on again.
 */
export function ReminderPrompt() {
  // Only the browser knows, so the server renders nothing.
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!isAndroid() || !isPushSupported()) return;
    // Only ever shows it: the card itself decides when it is done.
    const offer = () => {
      const on = Notification.permission === "granted" && readChoice() !== null;
      if (!on && !isReminderPromptHidden()) setShow(true);
    };
    offer();
    return watchPermission(offer);
  }, []);

  return show ? <ReminderPromptCard onClose={() => setShow(false)} /> : null;
}

type Outcome = { sent: true } | { sent: false; reason: string };

function ReminderPromptCard({ onClose }: { onClose: () => void }) {
  const { permission, subscribed, checking, subscribe, sendTest } =
    usePushSubscription();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  // On already, from before this phone kept its own note of it.
  if (!busy && !outcome && (checking || subscribed)) return null;

  async function handleTurnOn() {
    setBusy(true);
    try {
      if (!(await subscribe())) return;
      try {
        await sendTest();
        setOutcome({ sent: true });
      } catch (error) {
        console.error("[home] test reminder:", error);
        setOutcome({
          sent: false,
          reason:
            error instanceof Error && error.message
              ? error.message.replace(/\.$/, "")
              : "The test could not be sent",
        });
      }
    } catch (error) {
      console.error("[home] reminders:", error);
      toast.error("Could not turn reminders on. Please try again");
    } finally {
      setBusy(false);
    }
  }

  function handleHide() {
    hideReminderPrompt();
    onClose();
  }

  const blocked = permission === "denied";
  const Icon = outcome?.sent ? BellRing : blocked ? BellOff : Bell;

  let title = "Reminders are off on this phone";
  let detail =
    "Turn them on to hear when a task is due. A test arrives straight away.";
  if (outcome?.sent) {
    title = "Reminders are on for this phone";
    detail = "A test is on its way. It should pop up within a few seconds.";
  } else if (outcome) {
    title = "The test did not go through";
    detail = `${outcome.reason}. You can send another test in Settings → Notifications.`;
  } else if (blocked) {
    title = "This phone is blocking reminders";
    detail = isInstalledApp()
      ? "Open phone Settings → Apps → RISE → Notifications and allow them. Then close RISE completely and open it again."
      : "Tap the icon beside the web address, then Permissions → Notifications, and allow them. Then come back here.";
  }

  return (
    <Card
      className="home-card tone-brand slide-up stagger-1"
      aria-label="Reminders on this phone"
    >
      <CardContent className="space-y-3">
        <div className="space-y-1" role="status">
          <CardTitle className="flex items-center gap-2 text-base">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-tint"
              aria-hidden="true"
            >
              <Icon className="h-3.5 w-3.5 text-brand-text" />
            </span>
            {title}
          </CardTitle>
          <p className="text-sm text-muted-foreground">{detail}</p>
        </div>

        {outcome ? (
          <>
            {outcome.sent && <NothingAppearsGuide />}
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <div className="flex flex-wrap gap-2">
            {!blocked && (
              <Button
                type="button"
                size="sm"
                className="gap-2"
                disabled={busy}
                onClick={handleTurnOn}
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Bell className="h-4 w-4" aria-hidden="true" />
                )}
                Turn on reminders
              </Button>
            )}
            <Button
              type="button"
              variant={blocked ? "outline" : "ghost"}
              size="sm"
              disabled={busy}
              onClick={handleHide}
            >
              No thanks
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
