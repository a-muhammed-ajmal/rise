import { schedulerStatus } from "@/lib/push/scheduler";
import { getServiceRoleClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Whether the once-a-minute reminder check is alive (Settings → Notifications).
export async function GET(): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const admin = getServiceRoleClient();
  if (!admin) {
    console.error("[push/status] missing Supabase service configuration");
    return Response.json({ error: "Service unavailable" }, { status: 503 });
  }
  return Response.json(await schedulerStatus(admin, new Date()), {
    headers: { "Cache-Control": "no-store" },
  });
}
