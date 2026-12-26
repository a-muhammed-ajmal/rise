// Shared by the sender, the push routes, the hook and the Settings card.
// Nothing here may import server-only code.

export const PUSH_REMINDER_TYPES = [
  "task_due",
  "habit_nudge",
  "crm_followup",
  "debt_due",
] as const;

export type PushReminderType = (typeof PUSH_REMINDER_TYPES)[number];

export function isPushReminderType(value: unknown): value is PushReminderType {
  return PUSH_REMINDER_TYPES.some((type) => type === value);
}

/** What public/sw.js reads out of `event.data.json()`. */
export type PushPayload = {
  title: string;
  body: string;
  /** Same-origin path opened when the notification is tapped. */
  url: string;
  /** A newer notification with the same tag replaces the older one. */
  tag: string;
  /** The moment the reminder was for (ms), shown by Android as its time. */
  timestamp: number;
};

/** How the Settings card describes the once-a-minute scheduler. */
export type SchedulerState = "running" | "stopped" | "not_set_up";

// The push services browsers actually hand out. A stored endpoint is a URL this
// server later POSTs to, so anything else is refused rather than requested.
const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com",
  "jmt17.google.com", // Chrome Beta, Dev and Canary
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
];

export function isPushServiceEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "") {
    return false;
  }
  return PUSH_SERVICE_HOSTS.some(
    (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
  );
}
