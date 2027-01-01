"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import {
  History,
  ListChecks,
  Loader2,
  Sparkles,
  SquarePen,
  Target,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { ApprovalBanner } from "@/components/assistant/approval-banner";
import { ChatComposer } from "@/components/assistant/chat-composer";
import { MessageList } from "@/components/assistant/message-list";
import { RiseLogo } from "@/components/brand/rise-logo";
import { Button } from "@/components/ui/button";
import { IconTile, type Tone } from "@/components/ui/icon-tile";
import { ScrollArea } from "@/components/ui/scroll-area";
import { chatStoreFor } from "@/lib/assistant/chat-store";
import type { ConversationData } from "@/lib/data/conversations";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";
import { useLinkParam } from "@/lib/hooks/use-link-param";

const ChatHistorySheet = dynamic(
  () => import("@/components/assistant/chat-history-sheet").then((module) => module.ChatHistorySheet),
  { ssr: false },
);

// Each prompt borrows its module's identity colour (tasks, goals, finance).
const QUICK_PROMPTS: { text: string; icon: LucideIcon; tone: Tone }[] = [
  { text: "What should I focus on today?", icon: ListChecks, tone: "tasks" },
  { text: "Show my daily briefing", icon: Sparkles, tone: "brand" },
  { text: "How are my goals progressing?", icon: Target, tone: "goals" },
  { text: "Log AED 30 expense for lunch", icon: Wallet, tone: "finance" },
];

export function AssistantView({ initial }: { initial: ServerSnapshot<ConversationData> | null }) {
  const [store] = useState(() => chatStoreFor(initial?.data));
  const chat = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [historyOpen, setHistoryOpen] = useState(false);

  // The page's own data covers the first paint. It is read again when it is old
  // (a Router Cache revisit), missing, or not what is on screen.
  useEffect(() => {
    if (!isFreshSnapshot(initial) || store.isResumed()) void store.refresh();
  }, [initial, store]);

  // Home and the search box hand over a question.
  useLinkParam("q", (question) => void store.ask(question));

  const [approval] = chat.approvals;
  const busy = chat.activity !== "idle";

  return (
    <div className="module-tone tone-brand mx-auto flex h-full max-w-3xl flex-col">
      <div className="slide-up stagger-1 flex items-center justify-between gap-2 px-3 pt-3 pb-1 md:px-5">
        <h1 className="flex min-w-0 items-center gap-2.5 font-heading text-h1 tracking-tight">
          <RiseLogo plate className="size-9 shrink-0 rounded-[11px]" />
          {/* The two buttons leave room for one word on a phone. */}
          <span className="hidden md:inline">AI Assistant</span>
          <span className="md:hidden">Assistant</span>
        </h1>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setHistoryOpen(true)} className="gap-1.5">
            <History className="size-4" /> History
          </Button>
          <Button size="sm" variant="outline" onClick={store.startNew} className="gap-1.5">
            <SquarePen className="size-4" /> New chat
          </Button>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 p-4">
        {chat.messages.length > 0 ? (
          <MessageList messages={chat.messages} busy={busy} onRetry={store.retry} />
        ) : chat.loading ? (
          <div className="flex items-center justify-center py-24" role="status" aria-label="Loading chat">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <Welcome onAsk={store.send} />
        )}
      </ScrollArea>

      {approval && (
        <ApprovalBanner
          approval={approval}
          waiting={chat.approvals.length - 1}
          busy={busy}
          onApprove={store.approve}
          onCancel={() => store.dismiss(approval.token)}
        />
      )}

      <ChatComposer activity={chat.activity} onSend={store.send} onStop={store.stop} />

      {historyOpen && (
        <ChatHistorySheet
          currentId={chat.conversationId}
          onOpen={store.open}
          onDelete={store.remove}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </div>
  );
}

function Welcome({ onAsk }: { onAsk: (question: string) => void }) {
  return (
    <div className="slide-up flex min-h-full flex-col items-center justify-center gap-6 py-8">
      <div className="relative">
        <span
          aria-hidden="true"
          className="absolute -inset-4 rounded-full bg-brand-accent-tint opacity-60 blur-2xl"
        />
        <RiseLogo plate className="logo-float relative size-16 rounded-2xl shadow-md" />
      </div>
      <div className="space-y-1.5 px-2 text-center">
        <h2 className="text-xl font-semibold">How can I help?</h2>
        <p className="text-sm text-muted-foreground">I can read and act on all your RISE data.</p>
      </div>
      <div className="stagger-list grid w-full max-w-md grid-cols-1 gap-2.5 md:grid-cols-2">
        {QUICK_PROMPTS.map(({ text, icon, tone }) => (
          <button
            key={text}
            type="button"
            onClick={() => onAsk(text)}
            className="card-hover tappable flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 text-left text-sm font-medium shadow-card"
          >
            <IconTile icon={icon} tone={tone} size="md" />
            <span className="flex-1 leading-snug">{text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
