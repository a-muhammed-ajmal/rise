import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysISO, todayDOW } from "@/lib/format";
import { touchBaseFilter } from "@/lib/home";
import type { Contact, Database, Debt, Goal, Habit, HabitLog, PaymentMethod } from "@/lib/types/database";
import { STREAK_WINDOW_DAYS } from "@/lib/wellness/streak";
import { needsAttention, type AttentionItem } from "@/lib/finance/attention";
import {
  budgetLines,
  periodBounds,
  standingBudgets,
  type BudgetRow,
  type SpendRow,
} from "@/lib/finance/budgets";
import { sortByDueDate } from "@/lib/finance/debts";
import {
  summarizeNetWorth,
  type NetWorthSummary,
} from "@/lib/finance/net-worth";
import { allRows } from "./all-rows";
import { liveRows } from "./live-rows";

// What Home loads besides its tasks. Every loader throws on an error, so a failed
// read is never shown as an empty list.
//
// The money half: the Net worth dropdown and the Needs
// attention card. It runs the same arithmetic as the Finance page (summarizeNetWorth,
// budgetLines, needsAttention) so the two never disagree — but loads only what
// those figures need instead of the whole transaction history.

export type HomeWallet = Pick<PaymentMethod, "id" | "name" | "balance" | "color">;
export type HomeDebt = Pick<Debt, "id" | "creditor" | "type" | "amount" | "due_date">;

export type HomeMoney = {
  netWorth: NetWorthSummary;
  /** Active wallets, in display order. */
  wallets: HomeWallet[];
  /** Open debts both ways, earliest due date first. */
  debts: HomeDebt[];
  attention: AttentionItem[];
};

/**
 * Expenses inside every standing budget's current period. Budgets are weekly
 * to yearly, so the range is the union of their periods; it is paged like the
 * Finance loader so a busy year is never silently cut off at one page.
 */
async function loadBudgetSpending(
  supabase: SupabaseClient<Database>,
  budgets: readonly BudgetRow[],
  today: string,
): Promise<SpendRow[]> {
  const periods = budgets.map((b) => periodBounds(b.period, today));
  const start = periods.reduce(
    (min, p) => (p.start < min ? p.start : min),
    periods[0].start,
  );
  const end = periods.reduce(
    (max, p) => (p.end > max ? p.end : max),
    periods[0].end,
  );

  return allRows((from, to) =>
    supabase
      .from("transactions")
      .select("type, category, amount, date")
      .is("deleted_at", null)
      .eq("type", "expense")
      .gte("date", start)
      .lte("date", end)
      .order("date", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );
}

export async function loadHomeMoney(
  supabase: SupabaseClient<Database>,
  today: string,
): Promise<HomeMoney> {
  const [wallets, debts, budgets] = await Promise.all([
    supabase
      .from("payment_methods")
      .select("*")
      .eq("is_active", true)
      .order("display_order", { ascending: true }),
    supabase
      .from("debts")
      .select("id, creditor, type, amount, due_date, paid_at, deleted_at")
      .is("deleted_at", null)
      .is("paid_at", null),
    supabase
      .from("budgets")
      .select("id, category, amount, period, period_start, created_at")
      .is("deleted_at", null),
  ]);
  if (wallets.error) throw new Error(wallets.error.message);
  if (debts.error) throw new Error(debts.error.message);
  if (budgets.error) throw new Error(budgets.error.message);

  const activeWallets = liveRows(wallets.data);
  const openDebts = debts.data ?? [];
  const standing = standingBudgets(budgets.data ?? []);
  const spending =
    standing.length > 0
      ? await loadBudgetSpending(supabase, standing, today)
      : [];
  const spent = Object.fromEntries(
    budgetLines(standing, spending, today).map((line) => [
      line.category,
      line.spent,
    ]),
  );

  const walletBalance = activeWallets.reduce(
    (sum, w) => sum + Number(w.balance),
    0,
  );

  return {
    netWorth: summarizeNetWorth(walletBalance, openDebts),
    wallets: activeWallets.map(({ id, name, balance, color }) => ({ id, name, balance, color })),
    debts: sortByDueDate(openDebts).map(({ id, creditor, type, amount, due_date }) => ({
      id,
      creditor,
      type,
      amount,
      due_date,
    })),
    attention: needsAttention({
      debts: openDebts,
      budgets: standing,
      spent,
      today,
    }),
  };
}

export type HomeHabits = {
  /** Active habits scheduled for today. */
  habits: Habit[];
  /** Their logs over the streak window, today included. */
  logs: Pick<HabitLog, "habit_id" | "completed" | "logged_date">[];
};

export async function loadHomeHabits(
  supabase: SupabaseClient<Database>,
  today: string,
): Promise<HomeHabits> {
  const habits = await supabase
    .from("habits")
    .select("*")
    .is("deleted_at", null)
    .eq("active", true)
    .contains("target_days", [todayDOW()])
    .order("reminder_time", { ascending: true, nullsFirst: false });
  if (habits.error) throw new Error(habits.error.message);
  if (habits.data.length === 0) return { habits: [], logs: [] };

  const logs = await supabase
    .from("habit_logs")
    .select("habit_id, completed, logged_date")
    .is("deleted_at", null)
    .in(
      "habit_id",
      habits.data.map((habit) => habit.id),
    )
    .gte("logged_date", addDaysISO(today, -STREAK_WINDOW_DAYS))
    .lte("logged_date", today);
  if (logs.error) throw new Error(logs.error.message);
  return { habits: habits.data, logs: logs.data };
}

/** The three active goals that need attention soonest. */
export async function loadHomeGoals(supabase: SupabaseClient<Database>): Promise<Goal[]> {
  const { data, error } = await supabase
    .from("goals")
    .select("*")
    .is("deleted_at", null)
    .eq("status", "active")
    .order("target_date", { ascending: true, nullsFirst: false })
    .order("progress", { ascending: false })
    .limit(3);
  if (error) throw new Error(error.message);
  return data;
}

export type HomeFollowUp = Pick<
  Contact,
  "id" | "name" | "email" | "phone" | "company" | "stage" | "last_contacted_at"
>;

/** The three contacts that have waited longest. */
export async function loadHomeFollowUps(
  supabase: SupabaseClient<Database>,
  today: string,
): Promise<HomeFollowUp[]> {
  const { data, error } = await supabase
    .from("contacts")
    .select("id, name, email, phone, company, stage, last_contacted_at")
    .is("deleted_at", null)
    .neq("type", "personal")
    .or(touchBaseFilter(today))
    .order("last_contacted_at", { ascending: true, nullsFirst: true })
    .limit(3);
  if (error) throw new Error(error.message);
  return data;
}
