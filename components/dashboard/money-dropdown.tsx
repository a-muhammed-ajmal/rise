"use client"

import Link from "next/link"
import { Collapsible } from "@base-ui/react/collapsible"
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, Wallet } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

import { IconTile, type Tone } from "@/components/ui/icon-tile"
import type { HomeDebt, HomeMoney } from "@/lib/data/home"
import { isOverdue } from "@/lib/finance/debts"
import { formatAED, formatAmount, formatDate } from "@/lib/format"

const amountClass = "shrink-0 tabular-nums whitespace-nowrap"

/** "+300.00", "−100.00", or a plain "0.00". */
function signed(amount: number, sign: "+" | "−"): string {
  return amount === 0 ? formatAmount(0) : `${sign}${formatAmount(amount)}`
}

function Group({
  icon,
  tone,
  title,
  total,
  totalClass,
  children,
}: {
  icon: LucideIcon
  tone: Tone
  title: string
  total: string
  totalClass: string
  children: ReactNode
}) {
  return (
    <section aria-label={title} className="rounded-lg border border-border bg-card px-3 py-2.5">
      <h3 className="flex items-center gap-2.5 text-sm font-semibold">
        <IconTile icon={icon} tone={tone} variant="soft" />
        <span className="min-w-0 flex-1">{title}</span>
        <span className={`${amountClass} ${totalClass}`}>{total}</span>
      </h3>
      {children}
    </section>
  )
}

function DebtRows({ debts, today }: { debts: HomeDebt[]; today: string }) {
  if (debts.length === 0) return null
  return (
    <ul className="mt-1.5 divide-y divide-border">
      {debts.map((debt) => (
        <li key={debt.id} className="flex items-baseline gap-3 py-2 text-sm last:pb-0.5">
          <span className="min-w-0 flex-1 break-words">
            {debt.creditor}
            {debt.due_date && (
              <span
                className={
                  isOverdue({ ...debt, paid_at: null, deleted_at: null }, today)
                    ? "block text-label font-medium text-destructive"
                    : "block text-label text-muted-foreground"
                }
              >
                {isOverdue({ ...debt, paid_at: null, deleted_at: null }, today) ? "Overdue" : "Due"}{" "}
                {formatDate(debt.due_date)}
              </span>
            )}
          </span>
          <span className={amountClass}>{formatAmount(debt.amount)}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Net worth on one line; tapping it opens every figure behind it: each wallet
 * and the cash available, who owes you, whom you owe, and the total they add
 * up to. The same numbers as the Finance page (lib/data/home.ts).
 */
export function MoneyDropdown({ money, today }: { money: HomeMoney | null; today: string }) {
  if (!money) {
    return (
      <Link
        href="/finance"
        className="home-money tone-finance flex min-h-13 items-center gap-2.5 rounded-lg border px-3 text-sm font-medium"
      >
        <IconTile icon={Wallet} tone="finance" />
        <span className="flex-1">Net worth</span>
        <span className="text-muted-foreground">Unavailable</span>
      </Link>
    )
  }

  const { netWorth, wallets, debts } = money
  const lent = debts.filter((d) => d.type === "they_owe")
  const borrowed = debts.filter((d) => d.type === "i_owe")

  return (
    <Collapsible.Root className="home-money tone-finance overflow-hidden rounded-lg border">
      <Collapsible.Trigger className="home-money__trigger group flex min-h-13 w-full items-center gap-2.5 px-3 text-left text-sm font-medium">
        <IconTile icon={Wallet} tone="finance" />
        <span className="min-w-0 flex-1">Net worth</span>
        <span className={`${amountClass} text-base font-semibold`}>{formatAED(netWorth.netWorth)}</span>
        <ChevronDown
          className="home-money__chevron size-4 shrink-0 text-mod-finance"
          aria-hidden="true"
        />
      </Collapsible.Trigger>

      <Collapsible.Panel className="home-money__panel">
        <div className="grid gap-2 px-2 pb-2 md:grid-cols-3 md:items-start">
          <Group
            icon={Wallet}
            tone="finance"
            title="Available cash"
            total={formatAmount(netWorth.walletBalance)}
            totalClass="text-foreground"
          >
            {wallets.length > 0 && (
              <ul className="mt-1.5 divide-y divide-border">
                {wallets.map((wallet) => (
                  <li key={wallet.id} className="flex items-center gap-2.5 py-2 text-sm last:pb-0.5">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: wallet.color ?? "var(--mod-finance)" }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 break-words">{wallet.name}</span>
                    <span className={amountClass}>{formatAmount(wallet.balance)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Group>

          <Group
            icon={ArrowDownLeft}
            tone="success"
            title="Lent, owed to you"
            total={signed(netWorth.owedToYou, "+")}
            totalClass="text-[var(--color-success)]"
          >
            <DebtRows debts={lent} today={today} />
          </Group>

          <Group
            icon={ArrowUpRight}
            tone="danger"
            title="Borrowed, you owe"
            total={signed(netWorth.youOwe, "−")}
            totalClass="text-destructive"
          >
            <DebtRows debts={borrowed} today={today} />
          </Group>

          <div className="home-money__total flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold md:col-span-3">
            <span className="flex-1">Total net worth</span>
            <span className={amountClass}>{formatAED(netWorth.netWorth)}</span>
          </div>

          <Link
            href="/finance"
            className="inline-flex min-h-11 items-center justify-center gap-1 text-label font-medium text-brand-text hover:underline active:opacity-80 md:col-span-3"
          >
            Open Finance <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </Collapsible.Panel>
    </Collapsible.Root>
  )
}
