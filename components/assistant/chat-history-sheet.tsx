"use client";

import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  loadConversationList,
  type ConversationSummary,
} from "@/lib/data/conversations";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import { cn } from "@/lib/utils";

/** Earlier chats: open one to continue it, or delete it. */
export function ChatHistorySheet({
  currentId,
  onOpen,
  onDelete,
  onClose,
}: {
  currentId: string | null;
  /** Both answer false when it did not work. */
  onOpen: (id: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [chats, setChats] = useState<ConversationSummary[] | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConversationSummary | null>(
    null,
  );

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const userId = await currentUserId();
        const list = userId
          ? await loadConversationList(createClient(), userId)
          : [];
        if (current) setChats(list);
      } catch (error) {
        console.error("[assistant] history load failed:", error);
        if (!current) return;
        setChats([]);
        toast.error("Couldn't load your previous chats.");
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  async function remove(target: ConversationSummary) {
    if (!(await onDelete(target.id))) return;
    setChats((list) => list && list.filter(({ id }) => id !== target.id));
    toast.success("Chat deleted");
  }

  return (
    <>
      <Sheet open onOpenChange={(open) => !open && onClose()}>
        <SheetContent side="right" className="overflow-hidden">
          <SheetHeader>
            <SheetTitle>Previous chats</SheetTitle>
            <SheetDescription>Pick one to continue it.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-2 overflow-y-auto px-3 pb-4">
            {!chats && (
              <div
                className="flex justify-center py-10"
                role="status"
                aria-label="Loading chats"
              >
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </div>
            )}
            {chats?.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No saved chats yet.
              </p>
            )}
            {chats?.map((chat) => (
              <div key={chat.id} className="flex items-stretch gap-1.5">
                <button
                  type="button"
                  aria-current={chat.id === currentId}
                  onClick={async () => {
                    if (await onOpen(chat.id)) onClose();
                  }}
                  className={cn(
                    "tappable card-hover min-h-[56px] min-w-0 flex-1 rounded-xl border-[1.5px] bg-card px-3 py-2.5 text-left",
                    chat.id === currentId
                      ? "border-[var(--border-brand)] bg-brand-tint"
                      : "border-border",
                  )}
                >
                  <span className="block truncate text-sm font-medium">
                    {chat.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {formatDateTime(chat.updatedAt)}
                  </span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete chat: ${chat.title}`}
                  onClick={() => setDeleteTarget(chat)}
                  className="h-auto w-11 shrink-0 rounded-xl text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this chat?"
        description="The conversation is removed for good. Anything RISE did during it, like logged expenses or tasks, stays."
        confirmLabel="Delete chat"
        onConfirm={() => {
          if (deleteTarget) void remove(deleteTarget);
        }}
      />
    </>
  );
}
