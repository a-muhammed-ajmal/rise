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
import { watchPermission } from "@/lib/push/permission";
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
  // subscribe() reports its own result; a change it causes is not news.
  const asking = useRef(false);

  useEffect(() => {
    if (!isPushSupported()) {
      setPermission("unsupported");
      return;
    }

    let active = true;
    async function load() {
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

    const stopWatching = watchPermission(() => {
      if (!asking.current) start();
    });
    return () => {
      active = false;
      stopWatching();
    };
  }, []);

  /** Asks for permission and turns reminders on. False when it was not given. */
  const subscribe = useCallback(async (): Promise<boolean> => {
    if (permission === "unsupported") return false;
    setLoading(true);
    asking.current = true;
    try {
      const answer = await Notification.requestPermission();
      setPermission(answer);
      if (answer !== "granted") return false;
      setReminderTypes(await enablePush());
      setSubscribed(true);
      return true;
    } finally {
      asking.current = false;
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
