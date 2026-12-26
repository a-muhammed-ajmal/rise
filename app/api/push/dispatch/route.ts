import { dispatchDueReminders } from "@/lib/push/dispatch";
import { authorizeSchedulerRun, bearerToken } from "@/lib/push/scheduler";
import { getVapidDetails } from "@/lib/push/send";
import {
  checkLocalRateLimit,
  clientIpFrom,
  rateLimitResponse,
} from "@/lib/rate-limit";
import { getServiceRoleClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

// Sends whatever is due this minute. Called once a minute by the
// `rise-push-dispatch` database job (pg_cron + pg_net), never by a browser: it
// carries the scheduler's own bearer token and no session, so
// lib/supabase/middleware.ts lets exactly this path past the login redirect.
//
// The reply holds counts only. pg_net keeps responses in a database table, and
// task titles have no business being copied there.
export async function POST(request: Request): Promise<Response> {
  const limit = checkLocalRateLimit(
    `push-dispatch:${clientIpFrom(request.headers)}`,
    { limit: 20, windowMs: 60_000 },
  );
  if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

  const token = bearerToken(request.headers);
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const admin = getServiceRoleClient();
  const vapid = getVapidDetails();
  if (!admin || !vapid) {
    console.error("[push/dispatch] push is not configured on the server");
    return Response.json({ error: "Service unavailable" }, { status: 503 });
  }

  const now = new Date();
  try {
    if (!(await authorizeSchedulerRun(admin, token, now))) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    return Response.json(await dispatchDueReminders(admin, vapid, now));
  } catch (error) {
    console.error("[push/dispatch]", error);
    return Response.json({ error: "Dispatch failed" }, { status: 500 });
  }
}
