"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Category } from "@/lib/types/database";
import { loadCategories } from "@/lib/data/finance";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { sortCategories } from "@/lib/finance/categories";
import { toast } from "sonner";

/**
 * Finance categories. Each write shows its own error and answers whether it was
 * saved. `initial` is a server-loaded snapshot, used only while fresh.
 */
export function useCategories(initial?: ServerSnapshot<Category[]> | null) {
  // Captured once: the snapshot only describes the first render.
  const [snapshot] = useState(initial);
  // Major categories first, in their set order, then the rest A–Z.
  const [categories, setCategories] = useState<Category[]>(() => sortCategories(snapshot?.data ?? []));
  const [loading, setLoading] = useState(!snapshot);

  const fetchCategories = useCallback(async () => {
    try {
      setCategories(sortCategories(await loadCategories(createClient())));
    } catch (error) {
      console.error(
        "[use-categories] fetch failed",
        error instanceof Error ? error.message : error,
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isFreshSnapshot(snapshot)) fetchCategories();
  }, [fetchCategories, snapshot]);

  async function createCategory(
    name: string,
    type: "income" | "expense"
  ): Promise<Category | null> {
    const supabase = createClient();
    const userId = await currentUserId();
    if (!userId) {
      toast.error("Please sign in again");
      return null;
    }
    const { data, error } = await supabase
      .from("categories")
      .insert({ user_id: userId, name: name.trim(), type })
      .select()
      .single();
    if (error || !data) {
      toast.error(writeError(error, "Failed to add category"));
      return null;
    }
    await fetchCategories();
    return data;
  }

  async function updateCategory(id: string, name: string): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase
      .from("categories")
      .update({ name: name.trim() })
      .eq("id", id);
    if (error) {
      toast.error(writeError(error, "Failed to rename category"));
      return false;
    }
    await fetchCategories();
    return true;
  }

  /** Moves a category to the recycle bin. Past transactions keep its name. */
  async function deleteCategory(id: string): Promise<boolean> {
    const supabase = createClient();
    const { error } = await supabase
      .from("categories")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      toast.error("Failed to delete category");
      return false;
    }
    await fetchCategories();
    return true;
  }

  return {
    categories,
    loading,
    fetchCategories,
    createCategory,
    updateCategory,
    deleteCategory,
  };
}

function writeError(error: { code?: string } | null, fallback: string): string {
  return error?.code === "23505" ? "A category with that name already exists" : fallback;
}
