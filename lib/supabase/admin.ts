import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

// Service-role client for server routes. It bypasses RLS, so a caller must
// scope every query to the verified user itself. Never import this from a
// Client Component: SUPABASE_SERVICE_ROLE_KEY is server-only.
let cached: SupabaseClient<Database> | null = null;

/** The service-role client, or null when the server is not configured. */
export function getServiceRoleClient(): SupabaseClient<Database> | null {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  cached = createClient<Database>(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return cached;
}

/** Test hook: forget the cached client. */
export function __resetServiceRoleClient(): void {
  cached = null;
}
