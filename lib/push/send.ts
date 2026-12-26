// One encrypted Web Push message. Server-only: reads VAPID_PRIVATE_KEY.

import { WebPushError, sendNotification } from "web-push";
import { isPushServiceEndpoint, type PushPayload } from "./types";

/**
 * How long the push service keeps a message for a phone that is off or has no
 * signal. Long enough to survive an evening flight, short enough that
 * yesterday's reminder never turns up this morning.
 */
export const PUSH_TTL_SECONDS = 6 * 60 * 60;

const SEND_TIMEOUT_MS = 10_000;

// Google answers 403 both when this server's signature is wrong and when the
// device registered under a key the server no longer has. Only the second is the
// device's fault, and only the wording tells them apart. No later try can reach
// such a device, while a wrong signature must never cost anyone theirs.
const OTHER_KEY =
  /do not correspond to the credentials used to create the subscription/i;

export type VapidDetails = {
  subject: string;
  publicKey: string;
  privateKey: string;
};

/** The signing keys, or null when the server is not configured for push. */
export function getVapidDetails(): VapidDetails | null {
  // The key the browser subscribed with has to be the key that signs.
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export type SendOutcome =
  | { status: "sent"; httpStatus: number }
  /** The subscription no longer exists, or can never be reached; drop it. */
  | { status: "gone"; httpStatus: number }
  | { status: "failed"; httpStatus: number | null; reason: string };

export async function sendPush(
  target: PushTarget,
  payload: PushPayload,
  options: { vapid: VapidDetails },
): Promise<SendOutcome> {
  if (!isPushServiceEndpoint(target.endpoint)) {
    return {
      status: "failed",
      httpStatus: null,
      reason: "Not a known push service",
    };
  }
  try {
    const result = await sendNotification(
      {
        endpoint: target.endpoint,
        keys: { p256dh: target.p256dh, auth: target.auth },
      },
      JSON.stringify(payload),
      {
        vapidDetails: options.vapid,
        TTL: PUSH_TTL_SECONDS,
        // Wakes a dozing phone; anything lower may wait for the screen to turn on.
        urgency: "high",
        timeout: SEND_TIMEOUT_MS,
      },
    );
    return { status: "sent", httpStatus: result.statusCode };
  } catch (error) {
    if (error instanceof WebPushError) {
      if (
        error.statusCode === 404 ||
        error.statusCode === 410 ||
        (error.statusCode === 403 && OTHER_KEY.test(error.body))
      ) {
        return { status: "gone", httpStatus: error.statusCode };
      }
      return {
        status: "failed",
        httpStatus: error.statusCode,
        // The service's own words; the number alone does not say what is wrong.
        reason: `HTTP ${error.statusCode} ${error.body.slice(0, 200)}`.trim(),
      };
    }
    return {
      status: "failed",
      httpStatus: null,
      reason: error instanceof Error ? error.message : "Push failed",
    };
  }
}
