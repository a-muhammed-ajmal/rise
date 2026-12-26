// The browser half of push: this device's subscription, and telling the server
// about it. Used by the Settings hook and by the sync that runs on app open.

import { isPushReminderType, type PushReminderType } from "./types";

// What this device was last set to receive, kept while the user wants reminders
// here. Permission cannot say so: it stays granted after they turn RISE's
// reminders off. It also carries the choice over to a replacement subscription.
const CHOICE_KEY = "rise-push-types";

// Set once the user has said no to reminders here, so Home stops offering them.
// Turning them on again clears it: if they stop later, Home has to say so.
const PROMPT_HIDDEN_KEY = "rise-push-prompt-hidden";

export function isAndroid(): boolean {
  return /android/i.test(navigator.userAgent);
}

/** Whether RISE was opened from its own icon rather than in a browser tab. */
export function isInstalledApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches;
}

export function isPushSupported(): boolean {
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

/** What this device was last set to receive; null when reminders are off here. */
export function readChoice(): PushReminderType[] | null {
  try {
    const stored = localStorage.getItem(CHOICE_KEY);
    return stored === null
      ? null
      : stored.split(",").filter(isPushReminderType);
  } catch {
    return null; // storage is blocked
  }
}

function writeChoice(types: PushReminderType[] | null): void {
  try {
    if (types) {
      localStorage.setItem(CHOICE_KEY, types.join(","));
      localStorage.removeItem(PROMPT_HIDDEN_KEY);
    } else {
      localStorage.removeItem(CHOICE_KEY);
    }
  } catch {
    // Storage is blocked; only the automatic repair on app open is lost.
  }
}

export function isReminderPromptHidden(): boolean {
  try {
    return localStorage.getItem(PROMPT_HIDDEN_KEY) !== null;
  } catch {
    return false; // storage is blocked
  }
}

export function hideReminderPrompt(): void {
  try {
    localStorage.setItem(PROMPT_HIDDEN_KEY, "1");
  } catch {
    // Storage is blocked; Home offers again on the next visit.
  }
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

function urlBase64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}

async function fetchPublicKey(): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch("/api/push/vapid-public-key");
  const payload: unknown = await response.json();
  if (
    !response.ok ||
    typeof payload !== "object" ||
    payload === null ||
    !("publicKey" in payload) ||
    typeof payload.publicKey !== "string"
  ) {
    throw new Error("Could not load the push public key");
  }
  return urlBase64ToBytes(payload.publicKey);
}

// A subscription is tied to the key it was made with. If the server's key has
// changed, every message to it is refused, so it has to be made again.
function madeWithKey(
  subscription: PushSubscription,
  key: Uint8Array<ArrayBuffer>,
): boolean {
  const used = subscription.options?.applicationServerKey;
  if (!used) return true; // not reported by this browser
  const usedBytes = new Uint8Array(used);
  return (
    usedBytes.length === key.length &&
    usedBytes.every((byte, index) => byte === key[index])
  );
}

async function postSubscription(
  subscription: PushSubscription,
  options: { reminderTypes?: PushReminderType[]; onlyIfKnown?: boolean },
): Promise<Response> {
  const { endpoint, keys } = subscription.toJSON();
  return fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint, keys, ...options }),
  });
}

async function savedTypes(response: Response): Promise<PushReminderType[]> {
  if (!response.ok) throw new Error("Could not save push subscription");
  const body: unknown = await response.json();
  const saved =
    typeof body === "object" &&
    body !== null &&
    "reminderTypes" in body &&
    Array.isArray(body.reminderTypes)
      ? body.reminderTypes.filter(isPushReminderType)
      : [];
  writeChoice(saved);
  return saved;
}

/** Saves this device on the server and returns what it is set to receive. */
export async function saveSubscription(
  subscription: PushSubscription,
  reminderTypes?: PushReminderType[],
): Promise<PushReminderType[]> {
  return savedTypes(await postSubscription(subscription, { reminderTypes }));
}

async function register(): Promise<PushReminderType[]> {
  const [{ pushManager }, key] = await Promise.all([
    navigator.serviceWorker.ready,
    fetchPublicKey(),
  ]);
  const existing = await pushManager.getSubscription();
  if (existing) {
    if (madeWithKey(existing, key)) {
      // Known devices keep what the server has. An unknown one was dropped
      // because the push service reported it gone, which the browser does not
      // notice: saving the same address again would only lose more reminders.
      const response = await postSubscription(existing, { onlyIfKnown: true });
      if (response.status !== 404) return savedTypes(response);
    }
    await existing.unsubscribe();
  }
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  try {
    // The choice made before on this device, or everything when there was none.
    return await saveSubscription(subscription, readChoice() ?? undefined);
  } catch (error) {
    // Left behind, it would turn reminders on at the next visit for someone who
    // was told it had failed. A device that had them on has its saved choice.
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

// Settings and the sync on app open can ask at the same moment, and two at once
// would cancel each other's subscription.
let registering: Promise<PushReminderType[]> | null = null;

/** Turns reminders on for this device. Permission must already be granted. */
export function enablePush(): Promise<PushReminderType[]> {
  registering ??= register().finally(() => {
    registering = null;
  });
  return registering;
}

async function postUnsubscribe(
  body: { endpoint: string } | { everyDevice: true },
): Promise<void> {
  const response = await fetch("/api/push/unsubscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Could not remove push subscription");
}

/** Turns reminders off for this device. */
export async function disablePush(): Promise<void> {
  await registering?.catch(() => {}); // or it would turn them back on
  const subscription = await currentSubscription();
  if (subscription) {
    await postUnsubscribe({ endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }
  writeChoice(null);
  hideReminderPrompt(); // they chose this; Home must not ask again
}

async function cancelHere(): Promise<void> {
  if (!isPushSupported() || Notification.permission !== "granted") return;
  // serviceWorker.ready never settles without a worker; signing out must.
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  await subscription?.unsubscribe();
}

/**
 * Stops reminders when signing out, which ends the session on every device:
 * they show task titles and amounts, and must not keep arriving for whoever has
 * the phone next. Each device keeps its choice, so signing in on it again turns
 * them back on. Either half alone stops this device, so neither waits on the
 * other succeeding.
 */
export async function pausePush(): Promise<void> {
  const results = await Promise.allSettled([
    postUnsubscribe({ everyDevice: true }),
    cancelHere(),
  ]);
  for (const result of results) {
    if (result.status === "rejected") throw result.reason;
  }
}

/**
 * Keeps a device that has reminders on registered. Browsers drop subscriptions
 * without telling anyone, and the server forgets a device the push service
 * reports as gone; either way reminders would stop with nothing on screen.
 *
 * Does nothing on a device that never turned them on, or turned them off.
 * Returns what the device receives, or null when reminders are off here.
 */
export async function syncPush(): Promise<PushReminderType[] | null> {
  if (!isPushSupported() || Notification.permission !== "granted") return null;
  if (!readChoice() && !(await currentSubscription())) return null;
  return enablePush();
}

/** Asks the server to send this device a sample reminder. */
export async function sendTestPush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) throw new Error("Turn notifications on first");
  const response = await fetch("/api/push/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => null); // no connection
  if (response?.ok) return;
  const body: unknown = await response?.json().catch(() => null);
  throw new Error(
    typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
      ? body.error
      : "The test could not be sent. Please try again",
  );
}
