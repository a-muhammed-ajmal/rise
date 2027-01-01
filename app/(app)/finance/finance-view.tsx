"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { Transaction, Budget, Debt, PaymentMethod, Category } from "@/lib/types/database";
import { loadFinanceData, type FinanceData } from "@/lib/data/finance";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { useLinkedRecord, useLinkParam } from "@/lib/hooks/use-link-param";
import { useLiveRefresh, type LiveTable } from "@/lib/hooks/use-live-refresh";
import { useCategories } from "@/lib/hooks/use-categories";
import { todayISO } from "@/lib/format";
import { usePaymentMethods } from "@/lib/hooks/use-payment-methods";
import { TransactionForm } from "./transaction-form";
import { AddEntryDialog, isEntryKind, type EntryKind } from "./add-entry-dialog";
import { EditDebtDialog, type DebtPreset } from "./debt-entry-fields";
import { CategoriesPanel } from "./categories-panel";
import { WalletsTab } from "./wallets-tab";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageShell } from "@/components/layout/page-shell";
import {
  MoneyViewList,
  isMoneyView,
  type MoneyView,
  type ViewAlert,
} from "@/components/finance/finance-navigation";
import { NetWorthCard } from "@/components/finance/net-worth-card";
import { AttentionCard, MonthCard } from "@/components/finance/finance-home";
import { ActivityView } from "@/components/finance/activity-view";
import { BudgetsView } from "@/components/finance/budgets-view";
import { DebtsView } from "@/components/finance/debts-view";
import { BudgetSettingsDialog, type BudgetHint } from "@/components/finance/budget-settings-dialog";
import {
  averageMonthlySpend,
  budgetLines,
  budgetSettingRows,
  standingBudgets,
  summarizeBudgets,
  unbudgetedSpend,
  type BudgetChanges,
} from "@/lib/finance/budgets";
import { normalizeLabel } from "@/lib/finance/categories";
import { saveBudgetChanges } from "@/lib/data/budgets";
import { summarizeNetWorth } from "@/lib/finance/net-worth";
import { monthBounds, summarizeMonth } from "@/lib/finance/month";
import { needsAttention } from "@/lib/finance/attention";
import { isOpenDebt, sortByDueDate } from "@/lib/finance/debts";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Fab } from "@/components/ui/fab";
import { Loader2 } from "lucide-react";
import {
  startOfMonth,
  endOfMonth,
  format,
  addMonths,
  subMonths,
  parseISO,
} from "date-fns";
import { toast } from "sonner";

const FINANCE_TABS_ID = "finance-views";

// One snapshot per source, so a partial server failure only refetches the part
// that failed. Each is a stable prop reference for the life of the view.
export type FinanceInitial = {
  finance: ServerSnapshot<FinanceData> | null;
  paymentMethods: ServerSnapshot<PaymentMethod[]> | null;
  categories: ServerSnapshot<Category[]> | null;
};

const LIVE_TABLES: readonly LiveTable[] = [
  "transactions",
  "budgets",
  "debts",
  "payment_methods",
  "categories",
];

export function FinanceView({ initial }: { initial: FinanceInitial }) {
  const [moneyView, setMoneyView] = useState<MoneyView>("activity");
  const [showCategories, setShowCategories] = useState(false);

  const [allTransactions, setAllTransactions] = useState<Transaction[]>(
    initial.finance?.data.transactions ?? [],
  );
  const [budgets, setBudgets] = useState<Budget[]>(initial.finance?.data.budgets ?? []);
  const [debts, setDebts] = useState<Debt[]>(initial.finance?.data.debts ?? []);
  const [loading, setLoading] = useState(!initial.finance);

  // Monthly view state
  const [selectedMonth, setSelectedMonth] = useState(() => parseISO(todayISO()));

  // Add dialog — Expense | Income | Transfer | Debt
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryKind, setEntryKind] = useState<EntryKind>("expense");
  const [debtPreset, setDebtPreset] = useState<DebtPreset | null>(null);

  // Edit transaction dialog
  const [txnOpen, setTxnOpen] = useState(false);
  const [txnType, setTxnType] = useState<"income" | "expense">("expense");
  const [editTxn, setEditTxn] = useState<Transaction | null>(null);
  const [deleteTxnId, setDeleteTxnId] = useState<string | null>(null);

  // Budget settings: open, and which category's box gets focus
  const [budgetSettings, setBudgetSettings] = useState<{ focus?: string } | null>(null);
  const [deleteBudgetId, setDeleteBudgetId] = useState<string | null>(null);

  // Debt dialogs — adding and repaying go through the Add dialog's Debt tab
  const [editDebt, setEditDebt] = useState<Debt | null>(null);
  const [editDebtOpen, setEditDebtOpen] = useState(false);
  const [deleteDebtId, setDeleteDebtId] = useState<string | null>(null);

  const {
    categories,
    createCategory,
    updateCategory,
    deleteCategory,
    fetchCategories,
  } = useCategories(initial.categories);


  // ?add=transfer (quick add) opens the Add dialog on that tab, ?view=debts (a
  // debt reminder) opens that tab, ?transaction= and ?debt= (search results)
  // open that record.
  useLinkParam("add", (add) => {
    if (isEntryKind(add)) openEntry(add);
  });
  useLinkParam("view", (view) => {
    if (isMoneyView(view)) setMoneyView(view);
  });
  useLinkedRecord(
    "transaction",
    (db, id) =>
      db.from("transactions").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (txn) => {
      setMoneyView("activity");
      // Transfers and adjustments are deleted and entered again, never edited.
      if (txn.type === "income" || txn.type === "expense") openTransaction(txn);
    },
  );
  useLinkedRecord(
    "debt",
    (db, id) => db.from("debts").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    (debt) => {
      setMoneyView("debts");
      setEditDebt(debt);
      setEditDebtOpen(true);
    },
  );

  const {
    paymentMethods,
    walletNames,
    loading: walletsLoading,
    refresh: refreshWallets,
    findOrCreateByName,
    ...walletActions
  } = usePaymentMethods(initial.paymentMethods);

  const fetchData = useCallback(async (quiet = false) => {
    try {
      const data = await loadFinanceData(createClient());
      setAllTransactions(data.transactions);
      setBudgets(data.budgets);
      setDebts(data.debts);
    } catch (error) {
      console.error("[finance] fetch failed:", error);
      if (!quiet) toast.error("Could not load all finance data. Please refresh and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  // The server snapshot covers the first paint; refetch only when it is stale
  // (a Router Cache revisit) or missing (the server load failed).
  useEffect(() => {
    if (!isFreshSnapshot(initial.finance)) fetchData();
  }, [fetchData, initial.finance]);

  // Keeps the page right when something changes elsewhere. Silent: a phone that
  // has just woken up often has no connection for the first second.
  useLiveRefresh(LIVE_TABLES, () =>
    Promise.all([fetchData(true), refreshWallets(true), fetchCategories()]),
  );

  // ── Derived data ─────────────────────────────────────────────────────────────

  const today = todayISO();
  const monthStart = format(startOfMonth(selectedMonth), "yyyy-MM-dd");
  const monthEnd = format(endOfMonth(selectedMonth), "yyyy-MM-dd");
  const monthLabel = format(selectedMonth, "MMMM yyyy");

  // Money in / out for the month on screen (transfers and adjustments excluded).
  const month = useMemo(
    () => summarizeMonth(allTransactions, monthStart, monthEnd),
    [allTransactions, monthStart, monthEnd]
  );

  // Budgets are settings: one standing limit per category, set once and
  // repeated every month (lib/finance/budgets.ts).
  const standing = useMemo(() => standingBudgets(budgets), [budgets]);
  const lines = useMemo(() => budgetLines(standing, allTransactions, monthStart), [standing, allTransactions, monthStart]);
  const current = monthBounds(today);
  const budgetSummary = useMemo(
    () => summarizeBudgets(lines, monthEnd, today, monthStart === current.start),
    [lines, monthEnd, today, monthStart, current.start]
  );
  const unbudgeted = useMemo(
    () => unbudgetedSpend(allTransactions, standing, monthStart, monthEnd),
    [allTransactions, standing, monthStart, monthEnd]
  );

  // "Needs attention" always looks at the current period, whatever is on screen.
  const spentThisMonth = useMemo(
    () => Object.fromEntries(budgetLines(standing, allTransactions, today).map((l) => [l.category, l.spent])),
    [standing, allTransactions, today]
  );

  const openDebts = useMemo(() => sortByDueDate(debts.filter(isOpenDebt)), [debts]);
  const settledDebts = useMemo(
    () =>
      debts
        .filter((d) => !!d.paid_at)
        .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? "")),
    [debts]
  );

  const attention = useMemo(
    () => needsAttention({ debts: openDebts, budgets: standing, spent: spentThisMonth, today }),
    [openDebts, standing, spentThisMonth, today]
  );

  // A dot on Budgets / Debts / Alerts when something there needs a look — red
  // wins over amber.
  const viewAlerts = useMemo(() => {
    const alerts: Partial<Record<MoneyView, ViewAlert>> = {};
    for (const item of attention) {
      if (alerts[item.target] !== "danger") alerts[item.target] = item.level;
    }
    if (attention.length > 0) {
      alerts["alerts"] = attention.some((i) => i.level === "danger") ? "danger" : "warning";
    }
    return alerts;
  }, [attention]);

  // Wallets, in the order the user arranged them.
  const sortedWallets = useMemo(
    () => [...paymentMethods].sort((a, b) => a.display_order - b.display_order),
    [paymentMethods]
  );
  const activeWallets = sortedWallets.filter((m) => m.is_active);
  const totalWalletBalance = activeWallets.reduce((s, m) => s + m.balance, 0);

  // Net worth = wallets + money owed to you − money you owe (open debts only).
  const netWorth = summarizeNetWorth(totalWalletBalance, openDebts);

  /** Switch to a view and bring the tabs into sight. */
  function openView(view: MoneyView) {
    setMoneyView(view);
    setShowCategories(false);
    const tabs = document.getElementById(FINANCE_TABS_ID);
    if (!tabs) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    tabs.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  function openEntry(kind: EntryKind, preset: DebtPreset | null = null) {
    setEntryKind(kind);
    setDebtPreset(preset);
    setEntryOpen(true);
  }

  function openTransaction(txn: Transaction) {
    setEditTxn(txn);
    setTxnType(txn.type === "income" ? "income" : "expense");
    setTxnOpen(true);
  }

  async function refreshAll() {
    await Promise.all([fetchData(), refreshWallets()]);
  }

  // ── Handlers ─────────────────────────────────────────────────────────────────

  async function handleSaveBudgets(changes: BudgetChanges) {
    const userId = await currentUserId();
    if (!userId) {
      toast.error("Your session expired. Please sign in again.");
      throw new Error("No session");
    }
    try {
      // New budgets record this month (Dubai) as when they were set.
      await saveBudgetChanges(createClient(), {
        userId,
        changes,
        periodStart: current.start,
        periodEnd: current.end,
      });
      toast.success("Budgets saved");
    } catch (error) {
      console.error("[finance] budget save failed:", error instanceof Error ? error.message : error);
      toast.error("Could not save the budgets. Please try again.");
      throw error;
    } finally {
      await fetchData();
    }
  }

  async function handleDeleteTransaction() {
    if (!deleteTxnId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("transactions")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteTxnId)
      .is("deleted_at", null);
    if (error) {
      console.error("[finance] transaction soft delete failed:", error.message);
      toast.error("Could not delete the transaction. Please try again.");
      return;
    }
    setDeleteTxnId(null);
    toast.success("Transaction moved to the recycle bin");
    await refreshAll();
  }

  async function handleDeleteBudget() {
    if (!deleteBudgetId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("budgets")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteBudgetId)
      .is("deleted_at", null);
    if (error) {
      console.error("[finance] budget soft delete failed:", error.message);
      toast.error("Could not delete the budget. Please try again.");
      return;
    }
    setDeleteBudgetId(null);
    toast.success("Budget moved to the recycle bin");
    await fetchData();
  }

  async function handleDeleteDebt() {
    if (!deleteDebtId) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("debts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteDebtId)
      .is("deleted_at", null);
    if (error) {
      console.error("[finance] debt soft delete failed:", error.message);
      toast.error("Could not delete the debt. Please try again.");
      return;
    }
    setDeleteDebtId(null);
    toast.success("Debt moved to the recycle bin");
    await fetchData();
  }

  if (loading || walletsLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-mod-finance" />
      </div>
    );
  }

  return (
    <PageShell className="module-tone tone-finance">
      <h1 className="sr-only">Financial</h1>

      <div className="animate-rise-in stagger-1 min-w-0">
        <NetWorthCard
          summary={netWorth}
          wallets={activeWallets}
          onViewDebts={() => openView("debts")}
        />
      </div>

      <Tabs
        id={FINANCE_TABS_ID}
        value={moneyView}
        onValueChange={(value) => {
          if (isMoneyView(value)) {
            setMoneyView(value);
            setShowCategories(false);
          }
        }}
        className="slide-up stagger-2 scroll-mt-20 gap-4"
      >
        <MoneyViewList alerts={viewAlerts} />

        <TabsContent value="activity" className="slide-up stagger-1 space-y-4">
          <MonthCard
            monthLabel={monthLabel}
            summary={month}
            onPrevMonth={() => setSelectedMonth((m) => subMonths(m, 1))}
            onNextMonth={() => setSelectedMonth((m) => addMonths(m, 1))}
          />
          <ActivityView
            transactions={allTransactions}
            walletNameById={walletNames}
            today={today}
            onEdit={openTransaction}
            onDelete={setDeleteTxnId}
          />
        </TabsContent>

        <TabsContent value="wallets" className="slide-up stagger-1">
          <WalletsTab
            wallets={sortedWallets}
            totalBalance={totalWalletBalance}
            actions={walletActions}
            onTransactionsChanged={() => fetchData()}
          />
        </TabsContent>

        <TabsContent value="budgets" className="slide-up stagger-1">
          {showCategories ? (
            <CategoriesPanel
              categories={categories}
              onCreate={createCategory}
              onRename={updateCategory}
              onDelete={deleteCategory}
              onBack={() => setShowCategories(false)}
            />
          ) : (
            <BudgetsView
              monthLabel={monthLabel}
              lines={lines}
              summary={budgetSummary}
              unbudgeted={unbudgeted}
              onPrevMonth={() => setSelectedMonth((m) => subMonths(m, 1))}
              onNextMonth={() => setSelectedMonth((m) => addMonths(m, 1))}
              onSettings={(focus) => setBudgetSettings({ focus })}
              onDelete={setDeleteBudgetId}
              onCategories={() => setShowCategories(true)}
            />
          )}
        </TabsContent>

        <TabsContent value="debts" className="slide-up stagger-1">
          <DebtsView
            openDebts={openDebts}
            settledDebts={settledDebts}
            owedToYou={netWorth.owedToYou}
            youOwe={netWorth.youOwe}
            owedToYouCount={netWorth.owedToYouCount}
            youOweCount={netWorth.youOweCount}
            today={today}
            onAdd={() => openEntry("debt")}
            onRepay={(debt) => openEntry("debt", { mode: "repay", debtId: debt.id })}
            onEdit={(debt) => {
              setEditDebt(debt);
              setEditDebtOpen(true);
            }}
            onDelete={setDeleteDebtId}
          />
        </TabsContent>

        <TabsContent value="alerts" className="slide-up stagger-1">
          <AttentionCard items={attention} onOpen={openView} />
        </TabsContent>
      </Tabs>

      {/* Add button — Expense | Income | Transfer | Debt, expense first */}
      <Fab
        label="Add expense, income, transfer or debt"
        tone="finance"
        desktop
        onClick={() => openEntry("expense")}
      />

      {/* Dialogs */}
      <AddEntryDialog
        open={entryOpen}
        onOpenChange={setEntryOpen}
        kind={entryKind}
        onKindChange={setEntryKind}
        paymentMethods={paymentMethods}
        findOrCreateByName={findOrCreateByName}
        categories={categories}
        createCategory={createCategory}
        openDebts={openDebts}
        debtPreset={debtPreset}
        onTransactionSaved={async () => {
          await refreshAll();
          toast.success("Transaction saved");
        }}
        onSaved={refreshAll}
      />

      <TransactionForm
        open={txnOpen}
        onOpenChange={(v) => {
          setTxnOpen(v);
          if (!v) setEditTxn(null);
        }}
        defaultType={txnType}
        initial={editTxn}
        paymentMethods={paymentMethods}
        walletNames={walletNames}
        findOrCreateByName={findOrCreateByName}
        categories={categories}
        createCategory={createCategory}
        onSaved={async () => {
          await refreshAll();
          toast.success(editTxn ? "Transaction updated" : "Transaction saved");
        }}
      />

      {budgetSettings && (
        <BudgetSettingsDialog
          open
          onOpenChange={(open) => {
            if (!open) setBudgetSettings(null);
          }}
          rows={budgetSettingRows(categories, budgets)}
          hints={budgetHints(allTransactions, current.start, current.end, today)}
          monthName={format(new Date(`${today}T12:00:00`), "MMMM")}
          focusCategory={budgetSettings.focus}
          onSave={handleSaveBudgets}
        />
      )}

      <EditDebtDialog
        open={editDebtOpen}
        onOpenChange={setEditDebtOpen}
        debt={editDebt}
        onSaved={() => fetchData()}
      />

      <ConfirmDialog
        open={!!deleteTxnId}
        onOpenChange={(v) => {
          if (!v) setDeleteTxnId(null);
        }}
        title="Delete transaction?"
        description="This transaction will move to the recycle bin and can be restored. Its wallet balance will be adjusted."
        onConfirm={handleDeleteTransaction}
      />
      <ConfirmDialog
        open={!!deleteBudgetId}
        onOpenChange={(v) => {
          if (!v) setDeleteBudgetId(null);
        }}
        title="Delete budget?"
        description="This budget will move to the recycle bin and can be restored."
        onConfirm={handleDeleteBudget}
      />
      <ConfirmDialog
        open={!!deleteDebtId}
        onOpenChange={(v) => {
          if (!v) setDeleteDebtId(null);
        }}
        title="Delete debt?"
        description="This debt record will move to the recycle bin and can be restored."
        onConfirm={handleDeleteDebt}
      />
    </PageShell>
  );
}

// ─── Budget settings hints ────────────────────────────────────────────────────

/** This month's spending and the monthly average, per category (normalised name). */
function budgetHints(
  transactions: readonly Transaction[],
  monthStart: string,
  monthEnd: string,
  today: string
): Record<string, BudgetHint> {
  const averages = averageMonthlySpend(transactions, today);
  const hints: Record<string, BudgetHint> = {};
  for (const t of transactions) {
    if (t.type !== "expense") continue;
    const key = normalizeLabel(t.category);
    const hint = hints[key] ?? { thisMonth: 0, average: averages[key] ?? 0 };
    if (t.date >= monthStart && t.date <= monthEnd) hint.thisMonth = Math.round((hint.thisMonth + t.amount) * 100) / 100;
    hints[key] = hint;
  }
  return hints;
}
