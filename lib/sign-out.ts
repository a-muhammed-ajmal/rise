import { createClient } from "@/lib/supabase/client";
import { pausePush, syncPush } from "@/lib/push/client";

/**
 * Ends the session on every device and stops their reminders first, while the
 * server still knows who is asking. Returns false when signing out failed: the
 * user is still signed in, so this device's reminders are turned back on.
 */
export async function signOut(): Promise<boolean> {
  await pausePush().catch((error) =>
    console.error("[push] could not stop reminders:", error),
  );
  const { error } = await createClient().auth.signOut();
  if (!error) return true;
  console.error("[auth] sign-out failed:", error.message);
  await syncPush().catch((syncError) =>
    console.error("[push] could not restore reminders:", syncError),
  );
  return false;
}
