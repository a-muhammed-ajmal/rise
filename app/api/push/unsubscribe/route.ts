import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

// One device, or all of them when signing out, which ends every session.
const UnsubscribeBody = z.union([
  z.object({ endpoint: z.string().url() }),
  z.object({ everyDevice: z.literal(true) }),
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const body = UnsubscribeBody.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: "Missing endpoint" }, { status: 400 });
  }

  const devices = supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", user.id);
  const { error } = await ("endpoint" in body.data
    ? devices.eq("endpoint", body.data.endpoint)
    : devices);

  if (error) {
    console.error("[push/unsubscribe]", error);
    return Response.json({ error: "Failed to remove subscription" }, { status: 500 });
  }

  return Response.json({ success: true });
}
