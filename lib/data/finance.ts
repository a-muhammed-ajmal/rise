import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Budget,
  Category,
  Database,
  Debt,
  PaymentMethod,
  Transaction,
} from "@/lib/types/database";
import { liveRows } from "./live-rows";
import { allRows } from "./all-rows";

// Shared by the Finance server page (initial data) and the client view and
// hooks (refetch after a change), so both always run the same queries.

export type FinanceData = {
  transactions: Transaction[];
  budgets: Budget[];
  debts: Debt[];
};

/**
 * Every live transaction, every live budget, and all debts.
 *
 * Budgets are settings: a standing limit per category that repeats every
 * period, so none is filtered out by its period dates (lib/finance/budgets.ts).
 *
 * Metrics and the Activity view need the complete history, so transactions are
 * paged through PostgREST rather than capped — accounts with more than one page
 * would otherwise be silently under-reported.
 */
export async function loadFinanceData(
  supabase: SupabaseClient<Database>,
): Promise<FinanceData> {
  const [transactions, budgets, debts] = await Promise.all([
    loadAllTransactions(supabase),
    supabase
      .from("budgets")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("debts")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
  ]);
  if (budgets.error) throw new Error(budgets.error.message);
  if (debts.error) throw new Error(debts.error.message);

  return {
    transactions,
    budgets: budgets.data ?? [],
    debts: debts.data ?? [],
  };
}

function loadAllTransactions(supabase: SupabaseClient<Database>): Promise<Transaction[]> {
  return allRows((from, to) =>
    supabase
      .from("transactions")
      .select("*")
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );
}

/** Every wallet, deleted ones too: old transactions still show their names. */
export async function loadPaymentMethods(
  supabase: SupabaseClient<Database>,
): Promise<PaymentMethod[]> {
  const { data, error } = await supabase
    .from("payment_methods")
    .select("*")
    .order("display_order", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function loadCategories(
  supabase: SupabaseClient<Database>,
): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return liveRows(data);
}
