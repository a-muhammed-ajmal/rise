// The link between the per-minute database job and the dispatch route.
//
// The migration generates the token inside the database: Vault holds it for the
// job to send, and push_dispatch_state holds its SHA-256 for the route to check.
// Nobody ever has to copy a secret between Supabase and Vercel.

import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import type { SchedulerState } from "./types";

type Admin = SupabaseClient<Database>;

// The job runs every minute, so several missed runs means it has stopped.
const STOPPED_AFTER_MS = 5 * 60_000;

/** The bearer token of a request, or null when there is none worth checking. */
export function bearerToken(headers: Headers): string | null {
  const match = /^bearer\s+(\S+)$/i.exec(headers.get("authorization") ?? "");
  // The generated token is 64 characters; anything short is a probe.
  return match && match[1].length >= 32 ? match[1] : null;
}

/**
 * Checks the scheduler's token and records the run in the same statement, so
 * the Settings card can show when reminders were last checked.
 */
export async function authorizeSchedulerRun(
  admin: Admin,
  token: string,
  now: Date,
): Promise<boolean> {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data, error } = await admin
    .from("push_dispatch_state")
    .update({ last_run_at: now.toISOString() })
    .eq("token_hash", tokenHash)
    .select("id");
  if (error) throw new Error(`Could not check the scheduler: ${error.message}`);
  return data.length > 0;
}

export async function schedulerStatus(
  admin: Admin,
  now: Date,
): Promise<{ state: SchedulerState; lastRunAt: string | null }> {
  const { data, error } = await admin
    .from("push_dispatch_state")
    .select("last_run_at")
    .maybeSingle();
  // No table yet: the migration has not been applied.
  if (error || !data) return { state: "not_set_up", lastRunAt: null };
  if (!data.last_run_at) return { state: "stopped", lastRunAt: null };
  const age = now.getTime() - new Date(data.last_run_at).getTime();
  return {
    state: age <= STOPPED_AFTER_MS ? "running" : "stopped",
    lastRunAt: data.last_run_at,
  };
}
