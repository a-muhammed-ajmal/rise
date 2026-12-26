import { z } from "zod";
import { getVapidDetails, sendPush } from "@/lib/push/send";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const TestBody = z.object({ endpoint: z.string().url().max(2000) });

// Sends one sample reminder to the device that asked (Settings →
// Notifications), through the same path as a real one.
export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const limit = await checkRateLimit(`push-test:${user.id}`, {
    limit: 10,
    windowMs: 60_000,
  });
  if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

  const body = TestBody.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: "Missing endpoint" }, { status: 400 });
  }

  const vapid = getVapidDetails();
  if (!vapid) {
    console.error("[push/test] VAPID keys are not configured");
    return Response.json(
      { error: "Notifications are not configured on the server" },
      { status: 503 },
    );
  }

  const { data: subscription, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", user.id)
    .eq("endpoint", body.data.endpoint)
    .maybeSingle();
  if (error) {
    console.error("[push/test]", error.message);
    return Response.json({ error: "Could not find this device" }, { status: 500 });
  }
  const notRegistered = Response.json(
    { error: "This device is not registered. Turn notifications off and on again" },
    { status: 410 },
  );
  if (!subscription) return notRegistered;

  const outcome = await sendPush(
    subscription,
    {
      title: "Test reminder",
      body: "Your RISE reminders look and sound like this.",
      url: "/settings",
      tag: "rise-test",
      timestamp: Date.now(),
    },
    { vapid },
  );
  if (outcome.status === "sent") return Response.json({ success: true });

  if (outcome.status === "gone") {
    await supabase
      .from("push_subscriptions")
      .delete()
      .eq("id", subscription.id)
      .eq("user_id", user.id);
    return notRegistered;
  }
  console.error("[push/test] not delivered:", outcome.reason);
  return Response.json(
    { error: "The test could not be sent. Please try again" },
    { status: 502 },
  );
}
