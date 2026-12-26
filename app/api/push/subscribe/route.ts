import { z } from "zod";
import {
  PUSH_REMINDER_TYPES,
  isPushServiceEndpoint,
} from "@/lib/push/types";
import { getServiceRoleClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const SubscribeBody = z.object({
  endpoint: z.string().url().max(2000).refine(isPushServiceEndpoint),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(64),
  }),
  // Left out by the sync on app open, which must not touch the user's choices.
  reminderTypes: z.array(z.enum(PUSH_REMINDER_TYPES)).optional(),
  // The device already has this subscription. If the server does not, it was
  // removed as dead, and the answer is 404 so the device makes a new one.
  onlyIfKnown: z.boolean().optional(),
});

// Registers this device, refreshes its keys, or changes what it is sent.
//
// push_subscriptions has no UPDATE policy, so a second save of the same device
// used to fail. Writes go through the service-role client instead, and every
// one is scoped to the verified user by hand.
export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const parsed = SubscribeBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid subscription data" }, { status: 400 });
  }

  const admin = getServiceRoleClient();
  if (!admin) {
    console.error("[push/subscribe] missing Supabase service configuration");
    return Response.json({ error: "Service unavailable" }, { status: 503 });
  }

  const { endpoint, keys, reminderTypes, onlyIfKnown } = parsed.data;
  const update = () =>
    admin
      .from("push_subscriptions")
      .update({
        p256dh: keys.p256dh,
        auth: keys.auth,
        ...(reminderTypes ? { reminder_types: reminderTypes } : {}),
      })
      .eq("user_id", user.id)
      .eq("endpoint", endpoint)
      .select("reminder_types")
      .maybeSingle();

  let saved = await update();
  if (!saved.error && !saved.data) {
    if (onlyIfKnown) {
      return Response.json({ error: "Unknown device" }, { status: 404 });
    }
    saved = await admin
      .from("push_subscriptions")
      .insert({
        user_id: user.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        reminder_types: reminderTypes ?? [...PUSH_REMINDER_TYPES],
      })
      .select("reminder_types")
      .single();
    // Two saves of a new device can race; the row is there now, so update it.
    if (saved.error?.code === "23505") saved = await update();
  }

  if (saved.error || !saved.data) {
    console.error(
      "[push/subscribe]",
      saved.error?.message ?? "endpoint belongs to another account",
    );
    return Response.json({ error: "Failed to save subscription" }, { status: 500 });
  }
  return Response.json({
    success: true,
    reminderTypes: saved.data.reminder_types,
  });
}
