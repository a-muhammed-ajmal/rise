"use client";

import { useState } from "react";
import { Plus, Wallet } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatAEDWrappable } from "@/lib/format";
import type { usePaymentMethods } from "@/lib/hooks/use-payment-methods";
import type { PaymentMethod } from "@/lib/types/database";
import { cn } from "@/lib/utils";
import { AdjustBalanceForm } from "./adjust-balance-form";
import { WalletCard } from "./wallet-card";
import { WalletForm } from "./wallet-form";

type WalletActions = Pick<
  ReturnType<typeof usePaymentMethods>,
  | "createPaymentMethod"
  | "updatePaymentMethod"
  | "setActiveStatus"
  | "deletePaymentMethod"
  | "reorderPaymentMethods"
  | "adjustBalance"
>;

/** Finance → Wallet: the total, every wallet, and all that can be done with one. */
export function WalletsTab({
  wallets,
  totalBalance,
  actions,
  onTransactionsChanged,
}: {
  /** Every wallet, in the order the user arranged them. */
  wallets: readonly PaymentMethod[];
  /** Of the active ones. */
  totalBalance: number;
  actions: WalletActions;
  /** A balance adjustment is a transaction too. */
  onTransactionsChanged: () => Promise<void>;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [adjusting, setAdjusting] = useState<PaymentMethod | null>(null);
  const [deactivating, setDeactivating] = useState<PaymentMethod | null>(null);
  const [deleting, setDeleting] = useState<PaymentMethod | null>(null);
  const activeCount = wallets.filter((wallet) => wallet.is_active).length;

  // Every action shows its own error and answers whether it worked, so success
  // is only said when it is true.
  async function save(data: { name: string; balance: number; color: string | null }) {
    const saved = editing
      ? await actions.updatePaymentMethod(editing.id, { name: data.name, color: data.color })
      : await actions.createPaymentMethod(data);
    if (saved) toast.success(editing ? "Wallet updated" : "Wallet added");
    return saved;
  }

  async function setActive(wallet: PaymentMethod, active: boolean) {
    if (await actions.setActiveStatus(wallet.id, active)) {
      toast.success(active ? "Wallet activated" : "Wallet deactivated");
    }
  }

  async function remove(wallet: PaymentMethod) {
    if (await actions.deletePaymentMethod(wallet.id)) {
      toast.success("Wallet moved to the recycle bin");
    }
  }

  function move(index: number, by: -1 | 1) {
    const ids = wallets.map((wallet) => wallet.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void actions.reorderPaymentMethods(ids);
  }

  return (
    <div className="space-y-4">
      <section
        aria-label="Total balance"
        className="finance-card flex flex-wrap items-end justify-between gap-3 p-3 md:p-4"
      >
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Wallet className="size-4 shrink-0 text-mod-finance" aria-hidden="true" />
            Total balance
          </p>
          <p
            className={cn(
              "mt-1.5 text-lg font-semibold tabular-nums break-words",
              totalBalance < 0 && "text-[var(--color-danger)]",
            )}
          >
            {formatAEDWrappable(totalBalance)}
          </p>
          <p className="mt-0.5 text-label text-muted-foreground">
            {activeCount === 1 ? "1 active wallet" : `${activeCount} active wallets`}
          </p>
        </div>
        <Button
          size="sm"
          className="gap-1.5"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus aria-hidden="true" /> Add wallet
        </Button>
      </section>

      {wallets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center">
          <p className="text-sm font-medium">No wallets yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add a bank account, card or cash wallet to track its balance.
          </p>
        </div>
      ) : (
        <ul aria-label="Wallets" className="finance-card divide-y divide-border overflow-hidden">
          {wallets.map((wallet, index) => (
            <WalletCard
              key={wallet.id}
              paymentMethod={wallet}
              isFirst={index === 0}
              isLast={index === wallets.length - 1}
              onEdit={() => {
                setEditing(wallet);
                setFormOpen(true);
              }}
              onAdjust={() => setAdjusting(wallet)}
              onToggleActive={() => {
                if (wallet.is_active) setDeactivating(wallet);
                else void setActive(wallet, true);
              }}
              onDelete={() => setDeleting(wallet)}
              onMoveUp={() => move(index, -1)}
              onMoveDown={() => move(index, 1)}
            />
          ))}
        </ul>
      )}

      <WalletForm
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
        initial={editing}
        onSave={save}
      />
      <AdjustBalanceForm
        open={adjusting !== null}
        onOpenChange={(open) => {
          if (!open) setAdjusting(null);
        }}
        paymentMethod={adjusting}
        onAdjust={async (id, current, target, reason) => {
          const adjusted = await actions.adjustBalance(id, current, target, reason);
          if (adjusted) {
            toast.success("Balance adjusted");
            await onTransactionsChanged();
          }
          return adjusted;
        }}
      />
      <ConfirmDialog
        open={deactivating !== null}
        onOpenChange={(open) => {
          if (!open) setDeactivating(null);
        }}
        title="Deactivate wallet?"
        description="This wallet will be hidden from dropdowns. Existing transactions are preserved."
        confirmLabel="Deactivate"
        onConfirm={() => {
          if (deactivating) void setActive(deactivating, false);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete wallet?"
        description={`"${deleting?.name ?? ""}" will move to the recycle bin and can be restored. Its balance leaves your net worth; its transactions stay.`}
        onConfirm={() => {
          if (deleting) void remove(deleting);
        }}
      />
    </div>
  );
}
