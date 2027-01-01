"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { PaymentMethod } from "@/lib/types/database";
import { todayISO } from "@/lib/format";
import { loadPaymentMethods } from "@/lib/data/finance";
import { liveRows } from "@/lib/data/live-rows";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { toast } from "sonner";

/**
 * Wallets and everything that changes them. Each write shows its own error and
 * answers whether it was saved, so a screen never reports success for a failure.
 *
 * `initial` is a server-loaded snapshot, used only while fresh.
 */
export function usePaymentMethods(initial?: ServerSnapshot<PaymentMethod[]> | null) {
  // Captured once: the snapshot only describes the first render.
  const [snapshot] = useState(initial);
  const [wallets, setWallets] = useState<PaymentMethod[]>(snapshot?.data ?? []);
  const paymentMethods = useMemo(() => liveRows(wallets), [wallets]);
  const [loading, setLoading] = useState(!snapshot);

  const fetchPaymentMethods = useCallback(async (quiet = false) => {
    try {
      setWallets(await loadPaymentMethods(createClient()));
    } catch {
      if (!quiet) toast.error("Failed to load payment methods");
      return;
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isFreshSnapshot(snapshot)) fetchPaymentMethods();
  }, [fetchPaymentMethods, snapshot]);

  async function createPaymentMethod(data: {
    name: string;
    balance: number;
    color: string | null;
  }): Promise<boolean> {
    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      toast.error("Please sign in again");
      return false;
    }

    const maxOrder = paymentMethods.reduce(
      (max, m) => Math.max(max, m.display_order),
      -1
    );

    const { error } = await supabase.from("payment_methods").insert({
      user_id: userId,
      name: data.name.trim(),
      balance: data.balance,
      color: data.color,
      is_active: true,
      display_order: maxOrder + 1,
    });

    if (error) {
      if (error.code === "23505") {
        toast.error("A wallet with that name already exists");
      } else {
        toast.error("Failed to create wallet");
      }
      return false;
    }

    await fetchPaymentMethods();
    return true;
  }

  async function updatePaymentMethod(
    id: string,
    updates: { name?: string; color?: string | null }
  ): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase
      .from("payment_methods")
      .update({
        ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
        ...(updates.color !== undefined ? { color: updates.color } : {}),
      })
      .eq("id", id);

    if (error) {
      if (error.code === "23505") {
        toast.error("A wallet with that name already exists");
      } else {
        toast.error("Failed to update wallet");
      }
      return false;
    }

    await fetchPaymentMethods();
    return true;
  }

  async function setActiveStatus(id: string, isActive: boolean): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase
      .from("payment_methods")
      .update({ is_active: isActive })
      .eq("id", id);

    if (error) {
      toast.error("Failed to update wallet status");
      return false;
    }

    await fetchPaymentMethods();
    return true;
  }

  /**
   * Moves a wallet to the recycle bin. Its transactions stay, still linked to
   * it, so restoring the wallet brings everything back as it was.
   */
  async function deletePaymentMethod(id: string): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase
      .from("payment_methods")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      toast.error("Failed to delete wallet");
      return false;
    }

    await fetchPaymentMethods();
    return true;
  }

  async function reorderPaymentMethods(orderedIds: string[]): Promise<boolean> {
    const supabase = createClient();
    try {
      const results = await Promise.all(
        orderedIds.map((id, index) =>
          supabase
            .from("payment_methods")
            .update({ display_order: index })
            .eq("id", id)
        )
      );
      // Supabase reports a failed write in the answer instead of throwing.
      const failed = results.find((result) => result.error);
      if (failed?.error) throw new Error(failed.error.message);
      await fetchPaymentMethods();
      return true;
    } catch {
      toast.error("Failed to reorder wallets");
      return false;
    }
  }

  async function adjustBalance(
    id: string,
    currentBalance: number,
    targetBalance: number,
    reason: string
  ): Promise<boolean> {
    // Rounded to fils: 0.3 - 0.1 is 0.19999999999999998.
    const delta = Math.round((targetBalance - currentBalance) * 100) / 100;
    if (delta === 0) return true;

    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      toast.error("Please sign in again");
      return false;
    }

    const { error } = await supabase.from("transactions").insert({
      user_id: userId,
      type: "adjustment" as const,
      amount: delta,
      category: "Balance Adjustment",
      description: reason.trim() || null,
      date: todayISO(),
      payment_method_id: id,
      tags: [],
    });

    if (error) {
      toast.error("Failed to adjust balance");
      return false;
    }

    await fetchPaymentMethods();
    return true;
  }

  async function findOrCreateByName(name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;

    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      toast.error("Your session expired. Please sign in again.");
      return null;
    }

    // Case-insensitive lookup first to prevent duplicates. Compared here, not
    // with ilike, which reads "%" and "_" in a name as wildcards.
    const findExisting = async () =>
      liveRows(await loadPaymentMethods(supabase)).find(
        (method) => method.name.trim().toLowerCase() === trimmed.toLowerCase(),
      )?.id;

    try {
      const existing = await findExisting();
      if (existing) return existing;
    } catch {
      toast.error("Failed to load payment methods");
      return null;
    }

    const maxOrder = paymentMethods.reduce(
      (max, m) => Math.max(max, m.display_order),
      -1
    );

    const { data: created, error } = await supabase
      .from("payment_methods")
      .insert({
        user_id: userId,
        name: trimmed,
        balance: 0,
        color: null,
        is_active: true,
        display_order: maxOrder + 1,
      })
      .select("id")
      .single();

    if (error) {
      // Race condition: another insert with same name won — look it up again
      if (error.code === "23505") {
        return (await findExisting().catch(() => undefined)) ?? null;
      }
      toast.error("Failed to create wallet");
      return null;
    }

    await fetchPaymentMethods();
    return created.id;
  }

  return {
    paymentMethods,
    /** By id, deleted wallets included: history keeps their names. */
    walletNames: useMemo(
      (): Readonly<Record<string, string>> =>
        Object.fromEntries(wallets.map((wallet) => [wallet.id, wallet.name])),
      [wallets],
    ),
    loading,
    refresh: fetchPaymentMethods,
    createPaymentMethod,
    updatePaymentMethod,
    setActiveStatus,
    deletePaymentMethod,
    reorderPaymentMethods,
    adjustBalance,
    findOrCreateByName,
  };
}
