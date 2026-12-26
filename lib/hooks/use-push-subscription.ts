"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  currentSubscription,
  disablePush,
  enablePush,
  isPushSupported,
  readChoice,
  saveSubscription,
  sendTestPush,
  syncPush,
} from "@/lib/push/client";
import type { PushReminderType } from "@/lib/push/types";

type PermissionState = "default" | "granted" | "denied" | "unsupported";

export function usePushSubscription() {
  const [permission, setPermission] = useState<PermissionState>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [reminderTypes, setReminderTypes] = useState<PushReminderType[]>([]);
  const [loading, setLoading] = useState(false);
  // True until this device's own state is known, so a device with reminders on
  // is not described as off for the first moment.
  const [checking, setChecking] = useState(false);
  const seenPermission = useRef<PermissionState>("default");

  useEffect(() => {
    if (!isPushSupported()) {
      setPermission("unsupported");
      return;
    }

    let active = true;
    async function load() {
      seenPermission.current = Notification.permission;
      setPermission(Notification.permission);
      setChecking(Notification.permission === "granted");
      let types: PushReminderType[] | null = null;
      try {
        types = await syncPush();
      } catch (error) {
        // Offline, or the server is down: say what this device last knew.
        console.error("[push] sync failed:", error);
        if (await currentSubscription()) types = readChoice() ?? [];
      }
      if (!active) return;
      if (types) setReminderTypes(types);
      setSubscribed(types !== null);
      setChecking(false);
    }
    const start = () => {
      load().catch((error) =>
        console.error("[push] could not read state:", error),
      );
    };
    start();

    // Notifications are allowed or blocked in the phone's settings, so the
    // answer can change while RISE waits in the background.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Notification.permission !== seenPermission.current) start();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const subscribe = useCallback(async () => {
    if (permission === "unsupported") return;
    setLoading(true);
    try {
      const answer = await Notification.requestPermission();
      seenPermission.current = answer;
      setPermission(answer);
      if (answer !== "granted") return;
      setReminderTypes(await enablePush());
      setSubscribed(true);
    } finally {
      setLoading(false);
    }
  }, [permission]);

  const unsubscribe = useCallback(async () => {
    setLoading(true);
    try {
      await disablePush();
      setSubscribed(false);
    } finally {
      setLoading(false);
    }
  }, []);

  /** Chooses what this device is told about. Puts the old choice back on failure. */
  const changeReminderTypes = useCallback(
    async (next: PushReminderType[]) => {
      const previous = reminderTypes;
      setReminderTypes(next);
      try {
        const subscription = await currentSubscription();
        if (!subscription) throw new Error("This device is not subscribed");
        setReminderTypes(await saveSubscription(subscription, next));
      } catch (error) {
        setReminderTypes(previous);
        throw error;
      }
    },
    [reminderTypes],
  );

  return {
    permission,
    subscribed,
    reminderTypes,
    loading,
    checking,
    subscribe,
    unsubscribe,
    changeReminderTypes,
    sendTest: sendTestPush,
  };
}
