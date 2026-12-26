"use client";

import { useEffect } from "react";
import { syncPush } from "@/lib/push/client";

// Re-registers this device for reminders each time the app is opened, so a
// subscription the browser or the push service dropped repairs itself.
export function PushSync() {
  useEffect(() => {
    syncPush().catch((error) => console.error("[push] sync failed:", error));
  }, []);

  return null;
}
