// One run of the scheduler: work out what is due, claim it, send it, record it.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, PushSubscription } from "@/lib/types/database";
import { loadDueReminders } from "./load-due";
import { dueWindow, type DueReminder } from "./reminders";
import { sendPush, type SendOutcome, type VapidDetails } from "./send";
import type { PushReminderType } from "./types";

type Admin = SupabaseClient<Database>;

// A run that died between claiming and sending leaves its claim pending. After
// this long nothing can still be working on it, so another run may take it.
const STALE_CLAIM_MS = 2 * 60_000;

export type DispatchResult = {
  due: number;
  sent: number;
  failed: number;
  /** Subscriptions the push service said no longer exist. */
  removed: number;
};

/**
 * Take the right to send one reminder to one device. The unique index on
 * push_notification_log makes the insert atomic, so of any number of
 * overlapping runs exactly one gets an id back.
 *
 * An earlier attempt that failed, or never finished, may be taken over — that
 * is the retry. It stops by itself when the reminder leaves the window.
 * sent_at holds the time of the latest attempt, so a claim's age is known.
 */
async function claim(
  admin: Admin,
  subscription: PushSubscription,
  reminder: DueReminder,
  now: Date,
): Promise<string | null> {
  const dedupKey = reminder.instant.toISOString();
  const { data, error } = await admin
    .from("push_notification_log")
    .insert({
      user_id: subscription.user_id,
      subscription_id: subscription.id,
      reminder_type: reminder.type,
      entity_id: reminder.entityId,
      dedup_key: dedupKey,
      status: "pending",
      sent_at: now.toISOString(),
    })
    .select("id")
    .single();
  if (!error) return data.id;
  if (error.code !== "23505") {
    throw new Error(`Could not claim ${reminder.type}: ${error.message}`);
  }

  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS).toISOString();
  const retry = admin
    .from("push_notification_log")
    .update({
      status: "pending",
      error: null,
      http_status: null,
      sent_at: now.toISOString(),
    })
    .eq("user_id", subscription.user_id)
    .eq("subscription_id", subscription.id)
    .eq("reminder_type", reminder.type)
    .eq("dedup_key", dedupKey)
    .or(`status.eq.failed,and(status.eq.pending,sent_at.lt.${staleBefore})`);
  const { data: retaken, error: retryError } = await (
    reminder.entityId
      ? retry.eq("entity_id", reminder.entityId)
      : retry.is("entity_id", null)
  )
    .select("id")
    .maybeSingle();
  if (retryError) {
    throw new Error(`Could not retry ${reminder.type}: ${retryError.message}`);
  }
  return retaken?.id ?? null;
}

async function record(
  admin: Admin,
  logId: string,
  outcome: SendOutcome,
): Promise<void> {
  const values = {
    status: outcome.status === "sent" ? ("sent" as const) : ("failed" as const),
    http_status: outcome.httpStatus,
    error:
      outcome.status === "sent"
        ? null
        : outcome.status === "gone"
          ? "Subscription no longer exists"
          : outcome.reason,
    sent_at: new Date().toISOString(),
  };
  // Tried twice: a claim left pending is taken over later and would ring again.
  for (const lastTry of [false, true]) {
    const { error } = await admin
      .from("push_notification_log")
      .update(values)
      .eq("id", logId);
    if (!error) return;
    if (lastTry) {
      console.error("[push] could not record a delivery:", error.message);
    }
  }
}

async function deliverTo(
  admin: Admin,
  subscription: PushSubscription,
  reminders: DueReminder[],
  vapid: VapidDetails,
  now: Date,
): Promise<Omit<DispatchResult, "due">> {
  const result = { sent: 0, failed: 0, removed: 0 };
  // One at a time per device, so they arrive in order and a dead subscription
  // is found on the first of them.
  for (const reminder of reminders) {
    try {
      const logId = await claim(admin, subscription, reminder, now);
      if (!logId) continue;
      const outcome = await sendPush(subscription, reminder.payload, { vapid });
      await record(admin, logId, outcome);
      if (outcome.status === "sent") {
        result.sent += 1;
        continue;
      }
      result.failed += 1;
      if (outcome.status === "gone") {
        const { error } = await admin
          .from("push_subscriptions")
          .delete()
          .eq("id", subscription.id)
          .eq("user_id", subscription.user_id);
        if (error) console.error("[push] could not remove a dead device:", error.message);
        else result.removed += 1;
        break;
      }
      console.error(`[push] ${reminder.type} was not delivered: ${outcome.reason}`);
    } catch (error) {
      result.failed += 1;
      console.error("[push] delivery failed:", error);
    }
  }
  return result;
}

function wants(
  subscription: PushSubscription,
  reminder: DueReminder,
): boolean {
  return (
    subscription.reminder_types.includes(reminder.type) &&
    // A device switched on at 8:05 is not sent what was due at 8:00.
    new Date(subscription.created_at) <= reminder.instant
  );
}

export async function dispatchDueReminders(
  admin: Admin,
  vapid: VapidDetails,
  now: Date,
): Promise<DispatchResult> {
  const { data: subscriptions, error } = await admin
    .from("push_subscriptions")
    .select("*");
  if (error) throw new Error(`Could not load devices: ${error.message}`);

  const window = dueWindow(now);
  const byUser = new Map<string, PushSubscription[]>();
  for (const subscription of subscriptions) {
    const devices = byUser.get(subscription.user_id) ?? [];
    byUser.set(subscription.user_id, [...devices, subscription]);
  }

  const total: DispatchResult = { due: 0, sent: 0, failed: 0, removed: 0 };
  for (const [userId, devices] of byUser) {
    const wanted = new Set<PushReminderType>(
      devices.flatMap((device) => device.reminder_types),
    );
    const { reminders, failedLoads } = await loadDueReminders(
      admin,
      userId,
      wanted,
      window,
    );
    total.due += reminders.length;
    total.failed += failedLoads;
    if (reminders.length === 0) continue;

    const results = await Promise.all(
      devices.map((device) =>
        deliverTo(
          admin,
          device,
          reminders.filter((reminder) => wants(device, reminder)),
          vapid,
          now,
        ),
      ),
    );
    for (const result of results) {
      total.sent += result.sent;
      total.failed += result.failed;
      total.removed += result.removed;
    }
  }
  return total;
}
