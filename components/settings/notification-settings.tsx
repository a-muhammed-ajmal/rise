"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  DollarSign,
  Heart,
  Loader2,
  Send,
  Smartphone,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { display12h, formatRelativeDate, toDubaiDateTime } from "@/lib/format";
import { usePushSubscription } from "@/lib/hooks/use-push-subscription";
import type { PushReminderType, SchedulerState } from "@/lib/push/types";
import { cn } from "@/lib/utils";

const REMINDERS: {
  type: PushReminderType;
  label: string;
  when: string;
  icon: LucideIcon;
  iconCls: string;
}[] = [
  {
    type: "task_due",
    label: "Tasks",
    when: "At the due time, and at any reminder you set. 8:00 AM when a task has only a date.",
    icon: CheckSquare,
    iconCls: "text-mod-tasks",
  },
  {
    type: "habit_nudge",
    label: "Habits",
    when: "At each habit's time, unless it is already logged. 8:00 AM when it has none.",
    icon: Heart,
    iconCls: "text-mod-wellness",
  },
  {
    type: "crm_followup",
    label: "Follow-ups",
    when: "8:00 AM on the day",
    icon: Users,
    iconCls: "text-mod-crm",
  },
  {
    type: "debt_due",
    label: "Debts",
    when: "8:00 AM on the due date",
    icon: DollarSign,
    iconCls: "text-mod-finance",
  },
];

type Scheduler = { state: SchedulerState; lastRunAt: string | null };

function parseScheduler(value: unknown): Scheduler | null {
  if (typeof value !== "object" || value === null || !("state" in value)) {
    return null;
  }
  const { state } = value;
  if (state !== "running" && state !== "stopped" && state !== "not_set_up") {
    return null;
  }
  const lastRunAt =
    "lastRunAt" in value && typeof value.lastRunAt === "string"
      ? value.lastRunAt
      : null;
  return { state, lastRunAt };
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Whether reminders are actually being checked every minute. */
function SchedulerLine({ scheduler }: { scheduler: Scheduler }) {
  const last = scheduler.lastRunAt
    ? toDubaiDateTime(new Date(scheduler.lastRunAt))
    : null;
  if (scheduler.state === "running") {
    return (
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <CheckCircle2
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-success)]"
          aria-hidden="true"
        />
        Reminders are checked every minute.
        {last && ` Last check ${display12h(last.time)}.`}
      </p>
    );
  }
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-md bg-[var(--color-warning-tint)] p-2.5 text-xs text-[var(--color-warning)]"
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {scheduler.state === "not_set_up" ? (
          <>
            Reminders are not being sent yet. Run{" "}
            <span className="break-words">
              20261226090000_exact_time_reminders.sql
            </span>{" "}
            in the Supabase SQL editor to start them.
          </>
        ) : (
          <>
            Reminders have stopped.{" "}
            {last
              ? `Last check ${formatRelativeDate(last.date)}, ${display12h(last.time)}.`
              : "The database job has not run yet."}
          </>
        )}
      </span>
    </p>
  );
}

function Guide({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-t border-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <ol className="list-decimal space-y-1.5 pb-3 pl-5 text-sm text-muted-foreground">
        {children}
      </ol>
    </details>
  );
}

function Path({ children }: { children: ReactNode }) {
  return <span className="font-medium text-foreground">{children}</span>;
}

/**
 * Android keeps the tone and the pop-up setting per app and gives web apps no
 * way to change or open them, so the app can only say where they are.
 */
function PhoneSetup() {
  return (
    <section aria-labelledby="phone-setup" className="space-y-2">
      <h3
        id="phone-setup"
        className="flex items-center gap-2 text-sm font-semibold"
      >
        <Smartphone className="h-4 w-4" aria-hidden="true" />
        Tone and pop-up on Android
      </h3>
      <p className="text-xs text-muted-foreground">
        Your phone keeps these settings, so you choose them once there. Send a
        test first: RISE appears in the list after its first notification.
      </p>
      <div className="border-b border-border">
        <Guide title="Samsung">
          <li>
            Open phone Settings, then{" "}
            <Path>Notifications → Advanced settings</Path>. Turn on{" "}
            <Path>Manage notification categories for each app</Path>.
          </li>
          <li>
            Go back to <Path>Notifications → App notifications → RISE</Path>,
            then <Path>Notification categories → General</Path>.
          </li>
          <li>
            Choose <Path>Alert</Path> and turn on <Path>Show as pop-up</Path>.
          </li>
          <li>
            Tap <Path>Sound</Path> and pick any tone on your phone.
          </li>
        </Guide>
        <Guide title="Pixel and other phones">
          <li>
            Touch and hold a RISE notification, tap the settings icon, then{" "}
            <Path>General</Path>. Or open phone Settings, then{" "}
            <Path>Notifications → App notifications → RISE → General</Path>.
          </li>
          <li>
            Choose <Path>Default</Path> and turn on <Path>Pop on screen</Path>.
          </li>
          <li>
            Tap <Path>Sound</Path> and pick any tone on your phone.
          </li>
          <li>
            On Xiaomi, also allow <Path>Floating notifications</Path> for RISE.
          </li>
        </Guide>
        <Guide title="If reminders arrive late">
          <li>
            RISE is delivered through Chrome. Open phone Settings, then{" "}
            <Path>Apps → Chrome → Battery</Path>, and choose{" "}
            <Path>Unrestricted</Path>.
          </li>
          <li>
            On Samsung, also add Chrome under{" "}
            <Path>
              Battery → Background usage limits → Never sleeping apps
            </Path>
            .
          </li>
          <li>
            Check that Do Not Disturb is off, or that RISE is allowed through
            it.
          </li>
        </Guide>
      </div>
    </section>
  );
}

export function NotificationSettings() {
  const {
    permission,
    subscribed,
    reminderTypes,
    loading,
    checking,
    subscribe,
    unsubscribe,
    changeReminderTypes,
    sendTest,
  } = usePushSubscription();
  const [scheduler, setScheduler] = useState<Scheduler | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [needsInstall, setNeedsInstall] = useState(false);

  useEffect(() => {
    setNeedsInstall(
      /android/i.test(navigator.userAgent) &&
        !window.matchMedia("(display-mode: standalone)").matches,
    );
  }, []);

  const loadScheduler = useCallback(async () => {
    try {
      const response = await fetch("/api/push/status");
      if (response.ok) setScheduler(parseScheduler(await response.json()));
    } catch {
      // Offline. The line is left out rather than guessed at.
    }
  }, []);

  useEffect(() => {
    if (subscribed) void loadScheduler();
  }, [subscribed, loadScheduler]);

  async function handleTogglePush() {
    try {
      await (subscribed ? unsubscribe() : subscribe());
    } catch (error) {
      console.error("[settings] notifications:", error);
      toast.error(
        subscribed
          ? "Could not turn notifications off. Please try again"
          : "Could not turn notifications on. Please try again",
      );
    }
  }

  async function handleReminderChange(type: PushReminderType, on: boolean) {
    setSaving(true);
    try {
      await changeReminderTypes(
        on
          ? [...reminderTypes.filter((t) => t !== type), type]
          : reminderTypes.filter((t) => t !== type),
      );
    } catch (error) {
      console.error("[settings] reminder types:", error);
      toast.error("Could not save. Please try again");
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    try {
      await sendTest();
      toast.success("Test sent");
    } catch (error) {
      toast.error(messageOf(error, "The test could not be sent"));
    } finally {
      setTesting(false);
    }
  }

  const status =
    permission === "denied"
      ? "Blocked. Allow notifications for RISE in your phone or browser settings."
      : checking
        ? "Checking this device…"
        : subscribed
          ? "On for this device"
          : "Off for this device";

  return (
    <Card className="slide-up stagger-4">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Bell className="w-4 h-4" /> Notifications
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {permission === "unsupported" ? (
          <p className="text-sm text-muted-foreground">
            This browser can&apos;t show notifications. On your phone, open RISE
            in Chrome.
          </p>
        ) : (
          <>
            {needsInstall && (
              <p className="rounded-md bg-[var(--color-info-tint)] p-2.5 text-sm text-[var(--color-info)]">
                Install RISE first, so it gets its own tone. In Chrome, open the
                ⋮ menu, choose Add to Home screen, then Install. Open RISE from
                its new icon and come back here.
              </p>
            )}

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Reminders</p>
                <p className="text-xs text-muted-foreground" role="status">
                  {status}
                </p>
              </div>
              <Button
                type="button"
                variant={subscribed ? "outline" : "default"}
                size="sm"
                className="min-w-28 gap-2"
                disabled={loading || checking || permission === "denied"}
                onClick={handleTogglePush}
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : subscribed ? (
                  <BellOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Bell className="w-4 h-4" aria-hidden="true" />
                )}
                {subscribed ? "Turn off" : "Turn on"}
              </Button>
            </div>

            {subscribed && (
              <>
                <ul className="divide-y divide-border border-y border-border">
                  {REMINDERS.map(({ type, label, when, icon: Icon, iconCls }) => (
                    <li key={type} className="flex items-center gap-3 py-3">
                      <Icon
                        className={cn("h-4 w-4 shrink-0", iconCls)}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p id={`reminder-${type}`} className="text-sm font-medium">
                          {label}
                        </p>
                        <p
                          id={`reminder-${type}-when`}
                          className="text-xs text-muted-foreground"
                        >
                          {when}
                        </p>
                      </div>
                      <Switch
                        aria-labelledby={`reminder-${type}`}
                        aria-describedby={`reminder-${type}-when`}
                        checked={reminderTypes.includes(type)}
                        disabled={saving}
                        onCheckedChange={(on) => void handleReminderChange(type, on)}
                      />
                    </li>
                  ))}
                </ul>

                {scheduler && <SchedulerLine scheduler={scheduler} />}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  disabled={testing}
                  onClick={handleTest}
                >
                  {testing ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="w-4 h-4" aria-hidden="true" />
                  )}
                  Send a test
                </Button>

                <PhoneSetup />
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
