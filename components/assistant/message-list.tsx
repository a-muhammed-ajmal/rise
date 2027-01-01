"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Check, CheckCircle, Copy, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";

import { MarkdownMessage } from "@/components/assistant/markdown-message";
import { MessageAttachments } from "@/components/assistant/message-attachments";
import { RiseLogo } from "@/components/brand/rise-logo";
import { plainResult, type Message } from "@/lib/assistant/messages";
import { cn } from "@/lib/utils";

const COPIED_MS = 1800;

/** The conversation, newest at the bottom and kept in view. */
export function MessageList({
  messages,
  busy,
  onRetry,
}: {
  messages: readonly Message[];
  busy: boolean;
  onRetry: () => void;
}) {
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const last = messages.at(-1);
  return (
    <div className="space-y-5 pb-4">
      {messages.map((message) =>
        message.role === "user" ? (
          <Question key={message.id} message={message} />
        ) : (
          <Answer
            key={message.id}
            message={message}
            writing={busy && message === last}
            // Hidden after an action ran, so it can't repeat it.
            onRetry={
              message === last && !message.toolResults?.length
                ? onRetry
                : undefined
            }
          />
        ),
      )}
      {busy && last?.role === "user" && <Thinking />}
      <div ref={bottom} />
    </div>
  );
}

const Question = memo(function Question({ message }: { message: Message }) {
  return (
    <div className="flex justify-end">
      <div className="flex max-w-[85%] min-w-0 flex-col items-end space-y-2">
        {message.content && (
          <div className="rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-primary-foreground">
            {message.content}
          </div>
        )}
        {message.attachments && (
          <MessageAttachments attachments={message.attachments} />
        )}
      </div>
    </div>
  );
});

function Answer({
  message,
  writing,
  onRetry,
}: {
  message: Message;
  writing: boolean;
  onRetry?: () => void;
}) {
  return (
    <div className="flex justify-start">
      <Avatar className="mt-0.5 mr-2" />
      <div className="flex max-w-[85%] min-w-0 flex-col items-start space-y-2">
        <AnswerBody message={message} />
        {message.content && !writing && (
          <div className="-mt-1 flex items-center gap-1">
            <CopyButton text={plainResult(message.content)} />
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className={ACTION_CLASS}
                aria-label="Retry answer"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Retry
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Markdown is parsed once per message, not again for every word that streams
// into the one below it.
const AnswerBody = memo(function AnswerBody({ message }: { message: Message }) {
  // An approved action answers with its own report, so it is shown once.
  const isReport = message.toolResults?.some((result) => result.message === message.content);
  return (
    <>
      {message.content && !isReport && (
        <div className="max-w-full rounded-2xl rounded-tl-md border border-border bg-card px-4 py-3 text-foreground shadow-card">
          <MarkdownMessage content={message.content} />
        </div>
      )}
      {message.toolResults && message.toolResults.length > 0 && (
        <ul className="space-y-1.5">
          {message.toolResults.map((result, index) => {
            const Icon = result.success ? CheckCircle : X;
            return (
              <li
                key={index}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium",
                  result.success ? "tool-result-success" : "tool-result-failed",
                )}
              >
                <Icon
                  className="size-3.5 shrink-0"
                  aria-label={result.success ? "Done" : "Failed"}
                />
                {plainResult(result.message)}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
});

const ACTION_CLASS =
  "flex min-h-[32px] items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it manually.");
    }
  }

  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      onClick={() => void copy()}
      className={ACTION_CLASS}
      aria-label={copied ? "Answer copied" : "Copy answer"}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function Avatar({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-brand-accent-tint",
        className,
      )}
    >
      <RiseLogo className="size-4" />
    </span>
  );
}

function Thinking() {
  return (
    <div className="flex items-center gap-2">
      <Avatar />
      <span
        className="flex items-center gap-1 rounded-2xl rounded-tl-md border border-border bg-card px-4 py-3.5 shadow-card"
        role="status"
        aria-label="RISE is thinking"
      >
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="size-1.5 animate-bounce rounded-full bg-brand"
            style={{ animationDelay: `${dot * 150}ms` }}
          />
        ))}
      </span>
    </div>
  );
}
