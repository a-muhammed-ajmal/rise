import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { approvalDetails } from "@/lib/assistant/approval-details";
import type { PendingApproval } from "@/lib/assistant/stream";

/** Asks before the assistant deletes, changes many things or moves larger sums. */
export function ApprovalBanner({
  approval,
  waiting,
  busy,
  onApprove,
  onCancel,
}: {
  approval: PendingApproval;
  /** How many more come after this one. */
  waiting: number;
  busy: boolean;
  onApprove: () => void;
  onCancel: () => void;
}) {
  const { title, records, changes } = approvalDetails(approval);
  return (
    <section
      aria-label="Confirmation required"
      className="panel-in tool-approval-banner mx-4 mb-2 max-h-[45dvh] space-y-3 overflow-y-auto rounded-xl p-3.5"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--color-warning)]" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p role="alert" className="text-sm font-semibold text-[var(--color-warning)]">
            {title}?
          </p>
          {records.length > 0 && (
            <ul className="space-y-0.5 text-sm font-medium break-words text-foreground">
              {records.map((record, index) => (
                <li key={index}>{record}</li>
              ))}
            </ul>
          )}
          {changes.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
              {changes.map(({ label, value }) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {approval.reason && <p className="text-xs text-muted-foreground">{approval.reason}</p>}
          {waiting > 0 && (
            <p className="text-xs text-muted-foreground">{waiting} more waiting after this one</p>
          )}
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={onApprove} disabled={busy}>
          Approve
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
