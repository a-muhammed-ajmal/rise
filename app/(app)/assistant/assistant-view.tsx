"use client";

import { useState, useRef, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AttachmentChip } from "@/components/assistant/attachment-chip";
import { AudioRecorder } from "@/components/assistant/audio-recorder";
import type { AttachmentStatus } from "@/components/assistant/attachment-chip";
import type { ChatAttachment, Database, Json } from "@/lib/types/database";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  Send,
  AlertTriangle,
  CheckCircle,
  X,
  Loader2,
  Paperclip,
  Mic,
  FileText,
  Music,
  SquarePen,
  Sparkles,
  Square,
  Copy,
  Check,
  RotateCcw,
  History,
  Trash2,
  Target,
  ListChecks,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { RiseLogo } from "@/components/brand/rise-logo";
import { MarkdownMessage } from "@/components/assistant/markdown-message";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  loadLatestConversation,
  loadConversationList,
  loadConversationById,
  deleteConversation,
  type ConversationData,
  type ConversationSummary,
} from "@/lib/data/modules";
import { isFreshSnapshot, type ServerSnapshot } from "@/lib/data/snapshot";

// ─── Types ─────────────────────────────────────────────────────────────────

// `context` is the server's compact summary of what a tool returned (ids
// included). It is kept with the message and sent back as history so later
// turns can refer to those records ("delete the second one").
type ToolResultEntry = {
  tool: string;
  message: string;
  success: boolean;
  context?: string;
};

type MessageParam = {
  role: "user" | "assistant" | "model";
  content: string;
  attachments?: ChatAttachment[];
  toolResults?: { tool: string; success: boolean; context?: string }[];
};

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolResults?: ToolResultEntry[];
  attachments?: ChatAttachment[];
};

type PendingApproval = {
  tool: { id: string; name: string; input: Record<string, unknown> };
  token: string;
  // Why the server gated an otherwise automatic tool (amount, attachment).
  reason?: string;
};

type PendingAttachment = {
  id: string;
  file: File;
  status: AttachmentStatus;
  progress: number;
  errorMessage?: string;
  previewUrl?: string;
  result?: ChatAttachment;
};

const UploadAttachmentSchema = z.object({
  storage_path: z.string().min(1),
  filename: z.string().min(1),
  mime_type: z.string().min(1),
  size_bytes: z.number().int().nonnegative(),
  category: z.enum(["image", "file", "audio"]),
  extracted_text: z.string().optional(),
  transcript: z.string().optional(),
});

const ChatAttachmentSchema = UploadAttachmentSchema.extend({
  id: z.string().min(1),
});

const ToolResultSchema = z.object({
  tool: z.string(),
  message: z.string(),
  success: z.boolean(),
  context: z.string().optional(),
});

const MessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  toolResults: z.array(ToolResultSchema).optional(),
  attachments: z.array(ChatAttachmentSchema).optional(),
});

const MessagesSchema = z.array(MessageSchema);

const ApprovalToolSchema = z.object({
  id: z.string(),
  name: z.string(),
  input: z.record(z.string(), z.unknown()),
});

const StreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("tool_result"),
    tool: z.string(),
    result: z.object({ message: z.string(), success: z.boolean() }),
    context: z.string().optional(),
  }),
  z.object({
    type: z.literal("error"),
    message: z.string().optional(),
  }),
  z.object({
    type: z.literal("approval_required"),
    tool: ApprovalToolSchema,
    token: z.string().min(1),
    reason: z.string().optional(),
  }),
]);

const ApprovalResponseSchema = z.object({
  result: z.object({ message: z.string(), success: z.boolean() }),
  context: z.string().optional(),
});

/** A chat request the server refused before streaming anything. */
class ChatRequestError extends Error {
  constructor(readonly status: number) {
    super(`Chat request failed with status ${status}`);
  }
}

function chatErrorMessage(status: number): string {
  if (status === 429)
    return "You're sending messages too quickly. Wait a moment, then try again.";
  if (status === 401)
    return "Your session has expired. Sign in again to keep chatting.";
  return "Sorry, something went wrong. Please try again.";
}

// A 403 on the approval leg means the signed token was rejected: it expired
// (they last two minutes) or was already used.
function approvalErrorMessage(status: number): string {
  if (status === 403)
    return "That approval expired or was already used. Ask RISE again to redo it.";
  if (status === 401)
    return "Your session has expired. Sign in again, then ask RISE to redo it.";
  return "That action didn't run. Please ask RISE again.";
}

function attachmentsToJson(attachments: ChatAttachment[]): Json[] {
  return attachments.map((attachment) => {
    const result: { [key: string]: Json } = {
      id: attachment.id,
      storage_path: attachment.storage_path,
      filename: attachment.filename,
      mime_type: attachment.mime_type,
      size_bytes: attachment.size_bytes,
      category: attachment.category,
    };
    if (attachment.extracted_text !== undefined) {
      result.extracted_text = attachment.extracted_text;
    }
    if (attachment.transcript !== undefined) {
      result.transcript = attachment.transcript;
    }
    return result;
  });
}

function messagesToJson(messages: Message[]): Json {
  return messages.map((message) => {
    const result: { [key: string]: Json } = {
      id: message.id,
      role: message.role,
      content: message.content,
    };
    if (message.toolResults) {
      result.toolResults = message.toolResults.map((toolResult) => {
        const entry: { [key: string]: Json } = {
          tool: toolResult.tool,
          message: toolResult.message,
          success: toolResult.success,
        };
        if (toolResult.context !== undefined) entry.context = toolResult.context;
        return entry;
      });
    }
    if (message.attachments) {
      result.attachments = attachmentsToJson(message.attachments);
    }
    return result;
  });
}

// ─── Constants ──────────────────────────────────────────────────────────────

const TOOL_LABELS: Record<string, string> = {
  restore_record: "Restore deleted record",
  purge_record: "Permanently destroy record",
  bulk_delete_records: "Delete multiple records",
  forget_user_fact: "Forget a stored fact",
  delete_task: "Delete task",
  bulk_complete_tasks: "Complete multiple tasks",
  delete_project: "Delete project",
  delete_goal: "Delete goal",
  delete_milestone: "Delete milestone",
  delete_habit: "Delete habit",
  update_transaction: "Update transaction",
  delete_transaction: "Delete transaction",
  delete_budget: "Delete budget",
  update_debt: "Update debt record",
  delete_debt: "Delete debt record",
  delete_contact: "Delete contact",
  delete_interaction: "Delete interaction",
  delete_note: "Delete note",
  delete_document: "Delete document",
  delete_journal_entry: "Delete journal entry",
  delete_review: "Delete review",
  delete_link: "Delete link",
  delete_habit_log: "Undo habit log",
  delete_focus_session: "Delete focus session",
  log_expense: "Log expense",
  log_income: "Log income",
  bulk_update_task_priority: "Change priority on multiple tasks",
  create_transfer: "Transfer between wallets",
  create_adjustment: "Adjust wallet balance",
};

const ACCEPTED_TYPES =
  ".jpg,.jpeg,.png,.webp,.heic,.pdf,.doc,.docx,.csv,.xlsx";

// How many messages to send in full to the API (older ones rely on memory retrieval)
const API_HISTORY_LIMIT = 40;

// ─── Attachment helpers ──────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ─── Message attachment display ──────────────────────────────────────────────

function MessageAttachments({ attachments }: { attachments: ChatAttachment[] }) {
  const supabase = createClient();

  if (!attachments.length) return null;

  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {attachments.map((att) => {
        if (att.category === "image") {
          return (
            <ImageAttachmentView
              key={att.id}
              att={att}
              supabase={supabase}
            />
          );
        }
        if (att.category === "audio") {
          return (
            <AudioAttachmentView
              key={att.id}
              att={att}
              supabase={supabase}
            />
          );
        }
        return (
          <FileAttachmentView
            key={att.id}
            att={att}
            supabase={supabase}
          />
        );
      })}
    </div>
  );
}

function ImageAttachmentView({
  att,
  supabase,
}: {
  att: ChatAttachment;
  supabase: SupabaseClient<Database>;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    supabase.storage
      .from("chat-attachments")
      .createSignedUrl(att.storage_path, 3600)
      .then(({ data }: { data: { signedUrl: string } | null }) => {
        if (data?.signedUrl) setUrl(data.signedUrl);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [att.storage_path]);

  return (
    <div className="rounded-lg overflow-hidden border border-border">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={att.filename}
          className="max-w-[200px] max-h-[200px] object-cover"
        />
      ) : (
        <div className="w-16 h-16 bg-muted flex items-center justify-center rounded-lg">
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        </div>
      )}
    </div>
  );
}

function FileAttachmentView({
  att,
  supabase,
}: {
  att: ChatAttachment;
  supabase: SupabaseClient<Database>;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    supabase.storage
      .from("chat-attachments")
      .createSignedUrl(att.storage_path, 3600)
      .then(({ data }: { data: { signedUrl: string } | null }) => {
        if (data?.signedUrl) setUrl(data.signedUrl);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [att.storage_path]);

  return (
    <a
      href={url ?? "#"}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card border-[1.5px] border-border shadow-card text-xs hover:border-[var(--border-brand)] transition-colors"
    >
      <FileText className="w-4 h-4 shrink-0 text-muted-foreground" />
      <span className="truncate max-w-[140px]">{att.filename}</span>
      <span className="text-muted-foreground shrink-0">
        {formatBytes(att.size_bytes)}
      </span>
    </a>
  );
}

function AudioAttachmentView({
  att,
  supabase,
}: {
  att: ChatAttachment;
  supabase: SupabaseClient<Database>;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);

  useEffect(() => {
    supabase.storage
      .from("chat-attachments")
      .createSignedUrl(att.storage_path, 3600)
      .then(({ data }: { data: { signedUrl: string } | null }) => {
        if (data?.signedUrl) setUrl(data.signedUrl);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [att.storage_path]);

  return (
    <div className="flex flex-col gap-1.5 w-full">
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card border-[1.5px] border-border shadow-card text-xs">
        <Music className="w-4 h-4 shrink-0 text-brand-text" />
        {url ? (
          <audio controls className="h-8 flex-1" title={att.filename}>
            <source src={url} type={att.mime_type} />
          </audio>
        ) : (
          <span className="text-muted-foreground">{att.filename}</span>
        )}
      </div>
      {att.transcript && (
        <div className="px-3">
          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="text-xs text-brand-text hover:underline"
          >
            {showTranscript ? "Hide transcript" : "Show transcript"}
          </button>
          {showTranscript && (
            <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">
              {att.transcript}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────

function storedMessages(conversation: ConversationData | undefined): Message[] {
  const stored = MessagesSchema.safeParse(conversation?.messages);
  return stored.success ? stored.data : [];
}

function AssistantContent({ initial }: { initial: ServerSnapshot<ConversationData> | null }) {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q");
  const supabase = createClient();

  // Decided once, at mount. Both the first loading state and the reload effect
  // read it: if they disagreed, a `?q=` deep link — which auto-sends when
  // history finishes loading — could be sent twice.
  const [snapshotFresh] = useState(() => isFreshSnapshot(initial));
  const [messages, setMessages] = useState<Message[]>(() =>
    storedMessages(initial?.data),
  );
  const [conversationId, setConversationId] = useState<string | null>(
    initial?.data?.id ?? null,
  );
  const [historyLoading, setHistoryLoading] = useState(!snapshotFresh);
  const [input, setInput] = useState(initialQ ?? "");
  const [loading, setLoading] = useState(false);
  // One message can gate several actions (e.g. three delete_task calls), so
  // approvals queue and are confirmed one at a time, oldest first.
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>(
    [],
  );
  const pendingApproval = pendingApprovals[0] ?? null;

  // Attachment state
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [showAudioRecorder, setShowAudioRecorder] = useState(false);
  const [sessionId] = useState(() => crypto.randomUUID());

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Aborts the in-flight chat request when the user taps Stop.
  const abortRef = useRef<AbortController | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<ConversationSummary[]>([]);
  const [historyListLoading, setHistoryListLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConversationSummary | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── Load or create the conversation on mount ───────────────────────────────

  // The server snapshot covers the first paint; reload only when it is stale
  // (a Router Cache revisit) or missing (the server load failed).
  useEffect(() => {
    if (snapshotFresh) return;
    async function loadConversation() {
      setHistoryLoading(true);
      try {
        const userId = await currentUserId();
        if (!userId) return;
        const conversation = await loadLatestConversation(supabase, userId);
        if (conversation) {
          setConversationId(conversation.id);
          const stored = storedMessages(conversation);
          if (stored.length > 0) setMessages(stored);
        }
      } catch (error) {
        console.error("[assistant] conversation load failed:", error);
      } finally {
        setHistoryLoading(false);
      }
    }
    void loadConversation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-send if query param provided (only after history loaded)
  useEffect(() => {
    if (!historyLoading && initialQ) {
      void sendMessage(initialQ);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyLoading]);

  // ── Persist messages to Supabase (debounced 800ms) ────────────────────────

  const persistMessages = useCallback(async (msgs: Message[], convId: string | null) => {
    const userId = await currentUserId();
    if (!userId) return;

    if (convId) {
      const { error } = await supabase
        .from("ai_conversations")
        .update({ messages: messagesToJson(msgs) })
        .eq("id", convId)
        .eq("user_id", userId);
      if (error) console.error("[assistant] conversation update failed:", error.message);
    } else {
      const { data, error } = await supabase
        .from("ai_conversations")
        .insert({
          user_id: userId,
          messages: messagesToJson(msgs),
        })
        .select("id")
        .single();
      if (error) {
        console.error("[assistant] conversation create failed:", error.message);
        return;
      }
      if (data) setConversationId(data.id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function scheduleSave(msgs: Message[], convId: string | null) {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void persistMessages(msgs, convId);
    }, 800);
  }

  // ── New Chat ───────────────────────────────────────────────────────────────

  async function startNewChat() {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setMessages([]);
    setConversationId(null);
    setPendingApprovals([]);
    setPendingAttachments([]);
    setInput("");
  }

  // ── File upload ────────────────────────────────────────────────────────────

  async function uploadFile(file: File, pendingId: string) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("session_id", sessionId);

    try {
      const res = await fetch("/api/ai/upload", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errText = await res.text();
        setPendingAttachments((prev) =>
          prev.map((a) =>
            a.id === pendingId
              ? { ...a, status: "error", errorMessage: errText }
              : a,
          ),
        );
        return;
      }

      const result = UploadAttachmentSchema.safeParse(await res.json());
      if (!result.success) {
        setPendingAttachments((prev) =>
          prev.map((attachment) =>
            attachment.id === pendingId
              ? {
                  ...attachment,
                  status: "error",
                  errorMessage: "The upload response was invalid. Please try again.",
                }
              : attachment,
          ),
        );
        return;
      }
      setPendingAttachments((prev) =>
        prev.map((a) =>
          a.id === pendingId
            ? {
                ...a,
                status: "done",
                progress: 100,
                result: { ...result.data, id: pendingId },
              }
            : a,
        ),
      );
    } catch {
      setPendingAttachments((prev) =>
        prev.map((a) =>
          a.id === pendingId
            ? {
                ...a,
                status: "error",
                errorMessage: "Upload failed. Please try again.",
              }
            : a,
        ),
      );
    }
  }

  function handleFilesSelected(files: FileList) {
    const newPending: PendingAttachment[] = Array.from(files).map((file) => {
      const id = crypto.randomUUID();
      const previewUrl =
        file.type.startsWith("image/")
          ? URL.createObjectURL(file)
          : undefined;
      return { id, file, status: "uploading", progress: 0, previewUrl };
    });

    setPendingAttachments((prev) => [...prev, ...newPending]);

    for (const pending of newPending) {
      void uploadFile(pending.file, pending.id);
    }
  }

  function handleAudioComplete(blob: Blob, mimeType: string) {
    setShowAudioRecorder(false);
    const id = crypto.randomUUID();
    const file = new File([blob], `recording-${Date.now()}.webm`, {
      type: mimeType,
    });
    setPendingAttachments((prev) => [
      ...prev,
      { id, file, status: "uploading", progress: 0 },
    ]);
    void uploadFile(file, id);
  }

  function removeAttachment(id: string) {
    setPendingAttachments((prev) => {
      const removed = prev.find((a) => a.id === id);
      if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  }

  // ── Send message ───────────────────────────────────────────────────────────

  // `opts` is used by Retry: it resends an earlier user message on top of the
  // conversation as it was before that message, leaving the composer untouched.
  async function sendMessage(
    userText: string,
    opts?: { base: Message[]; attachments?: ChatAttachment[] },
  ) {
    const readyAttachments =
      opts?.attachments ??
      pendingAttachments.flatMap((attachment) =>
        attachment.status === "done" && attachment.result
          ? [attachment.result]
          : [],
      );

    const hasContent = userText.trim() || readyAttachments.length > 0;
    if (!hasContent || loading) return;

    if (!opts) {
      setInput("");
      setPendingAttachments([]);
    }
    setLoading(true);
    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: userText,
      attachments: readyAttachments.length ? readyAttachments : undefined,
    };
    const newMessages = [...(opts?.base ?? messages), userMsg];
    setMessages(newMessages);

    // Send only last N messages to keep payload bounded
    const apiMessages: MessageParam[] = newMessages.slice(-API_HISTORY_LIMIT).map((m) => ({
      role: m.role,
      content: m.content,
      attachments: m.attachments,
      toolResults: m.toolResults?.map(({ tool, success, context }) => ({
        tool,
        success,
        context,
      })),
    }));

    const assistantId = crypto.randomUUID();
    let assistantText = "";
    const toolResults: Message["toolResults"] = [];

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: apiMessages,
          historyOffset: newMessages.length - apiMessages.length,
        }),
        signal: controller.signal,
      });

      // A refusal (rate limit, expired session) has no SSE stream to read.
      if (!res.ok || !res.body) throw new ChatRequestError(res.status);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split("\n");
        sseBuffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6);
          if (raw === "[DONE]") continue;

          let rawEvent: unknown;
          try {
            rawEvent = JSON.parse(raw);
          } catch {
            continue;
          }
          const parsedEvent = StreamEventSchema.safeParse(rawEvent);
          if (!parsedEvent.success) continue;
          const event = parsedEvent.data;

          if (event.type === "text") {
            assistantText += event.text;
            setMessages((prev) => {
              const updated = [...prev];
              const idx = updated.findIndex((m) => m.id === assistantId);
              if (idx >= 0) {
                updated[idx] = { ...updated[idx], content: assistantText };
              } else {
                updated.push({
                  id: assistantId,
                  role: "assistant",
                  content: assistantText,
                  toolResults: [],
                });
              }
              return updated;
            });
          }

          if (event.type === "tool_result") {
            toolResults.push({
              tool: event.tool,
              message: event.result.message,
              success: event.result.success,
              context: event.context,
            });
            setMessages((prev) => {
              const updated = [...prev];
              const idx = updated.findIndex((m) => m.id === assistantId);
              if (idx >= 0) {
                updated[idx] = {
                  ...updated[idx],
                  toolResults: [...toolResults],
                };
              } else {
                updated.push({
                  id: assistantId,
                  role: "assistant",
                  content: "",
                  toolResults: [...toolResults],
                });
              }
              return updated;
            });
          }

          if (event.type === "error") {
            setMessages((prev) => [
              ...prev,
              {
                id: assistantId,
                role: "assistant",
                content: event.message ?? "Sorry, something went wrong. Please try again.",
              },
            ]);
          }

          if (event.type === "approval_required") {
            const approval: PendingApproval = {
              tool: event.tool,
              token: event.token,
              reason: event.reason,
            };
            setPendingApprovals((prev) => [...prev, approval]);
          }
        }
      }
    } catch (err) {
      // A user-initiated stop keeps whatever already streamed in; it is not an error.
      if (!controller.signal.aborted) {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: "assistant",
            content:
              err instanceof ChatRequestError
                ? chatErrorMessage(err.status)
                : "Sorry, something went wrong. Please try again.",
          },
        ]);
      }
    }

    abortRef.current = null;
    setStreaming(false);
    setLoading(false);

    // Persist final state after response completes
    setMessages((finalMsgs) => {
      scheduleSave(finalMsgs, conversationId);
      return finalMsgs;
    });
  }

  async function copyMessage(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1800);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it manually.");
    }
  }

  // Re-asks the last question and replaces the last answer.
  function retryLast() {
    if (loading) return;
    let lastUser = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUser = i;
        break;
      }
    }
    if (lastUser < 0) return;
    const question = messages[lastUser];
    void sendMessage(question.content, {
      base: messages.slice(0, lastUser),
      attachments: question.attachments ?? [],
    });
  }

  async function openHistory() {
    setHistoryOpen(true);
    setHistoryListLoading(true);
    try {
      const userId = await currentUserId();
      if (!userId) return;
      setHistory(await loadConversationList(supabase, userId));
    } catch (error) {
      console.error("[assistant] history load failed:", error);
      toast.error("Couldn't load your previous chats.");
    } finally {
      setHistoryListLoading(false);
    }
  }

  async function openConversation(id: string) {
    if (id === conversationId) {
      setHistoryOpen(false);
      return;
    }
    try {
      const userId = await currentUserId();
      if (!userId) return;
      const conversation = await loadConversationById(supabase, userId, id);
      if (!conversation) {
        toast.error("That chat is no longer available.");
        return;
      }
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      abortRef.current?.abort();
      setConversationId(conversation.id);
      setMessages(storedMessages(conversation));
      setPendingApprovals([]);
      setPendingAttachments([]);
      setHistoryOpen(false);
    } catch (error) {
      console.error("[assistant] conversation open failed:", error);
      toast.error("Couldn't open that chat.");
    }
  }

  async function confirmDeleteConversation() {
    const target = deleteTarget;
    if (!target) return;
    try {
      const userId = await currentUserId();
      if (!userId) return;
      await deleteConversation(supabase, userId, target.id);
      setHistory((prev) => prev.filter((c) => c.id !== target.id));
      if (target.id === conversationId) {
        // The open chat was deleted: drop it and any pending save, or the
        // debounced save would write it straight back.
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        abortRef.current?.abort();
        setMessages([]);
        setConversationId(null);
        setPendingApprovals([]);
      }
      toast.success("Chat deleted");
    } catch (error) {
      console.error("[assistant] conversation delete failed:", error);
      toast.error("Couldn't delete that chat. Please try again.");
    } finally {
      setDeleteTarget(null);
    }
  }

  function stopGenerating() {
    abortRef.current?.abort();
  }

  function dismissApproval(token: string) {
    setPendingApprovals((prev) => prev.filter((a) => a.token !== token));
  }

  async function handleApprove() {
    const approval = pendingApproval;
    if (!approval) return;
    setLoading(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [],
          approvalToken: approval.token,
        }),
      });

      // Rate limiting runs before the token is checked, so a 429 leaves the
      // token unused: keep the approval queued so it can be retried.
      if (res.status === 429) {
        toast.error("Too many requests. Wait a moment, then approve again.");
        return;
      }
      dismissApproval(approval.token);
      if (!res.ok) {
        toast.error(approvalErrorMessage(res.status));
        return;
      }

      const data = ApprovalResponseSchema.safeParse(await res.json());
      if (!data.success) {
        toast.error(
          "RISE couldn't confirm that action ran. Check the record before asking again.",
        );
        return;
      }
      setMessages((prev) => {
        const updated = [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant" as const,
            content: data.data.result.message,
            toolResults: [
              {
                tool: approval.tool.name,
                message: data.data.result.message,
                success: data.data.result.success,
                context: data.data.context,
              },
            ],
          },
        ];
        scheduleSave(updated, conversationId);
        return updated;
      });
    } catch {
      // The request may or may not have reached the server, and the token is
      // single-use either way, so the approval cannot be retried as-is.
      dismissApproval(approval.token);
      toast.error(
        "Couldn't reach RISE to confirm that action. Check the record, then ask again if needed.",
      );
    } finally {
      setLoading(false);
    }
  }

  // Each prompt borrows its module's identity colour (tasks, goals, finance).
  const QUICK_PROMPTS: {
    text: string;
    icon: LucideIcon;
    color: string;
    tint: string;
  }[] = [
    {
      text: "What should I focus on today?",
      icon: ListChecks,
      color: "var(--mod-tasks)",
      tint: "var(--mod-tasks-tint)",
    },
    {
      text: "Show my daily briefing",
      icon: Sparkles,
      color: "var(--brand-text)",
      tint: "var(--brand-accent-tint)",
    },
    {
      text: "How are my goals progressing?",
      icon: Target,
      color: "var(--mod-goals)",
      tint: "var(--mod-goals-tint)",
    },
    {
      text: "Log AED 30 expense for lunch",
      icon: Wallet,
      color: "var(--mod-finance)",
      tint: "var(--mod-finance-tint)",
    },
  ];

  const isUploading = pendingAttachments.some((a) => a.status === "uploading");
  const hasReadyContent =
    input.trim() ||
    pendingAttachments.some((a) => a.status === "done");

  return (
    <div className="module-tone tone-brand flex flex-col h-[calc(100vh-4rem)] md:h-[calc(100vh-4rem)] max-w-3xl mx-auto">
      {/* Page heading — same pattern as every other module */}
      <div className="flex items-center justify-between gap-2 px-3 md:px-5 pt-3 pb-1 slide-up stagger-1">
        <h1 className="text-h1 font-heading tracking-tight flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-brand-accent-tint flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-brand-text" />
          </div>
          AI Assistant
        </h1>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void openHistory()}
            className="gap-1.5"
          >
            <History className="w-4 h-4" /> History
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void startNewChat()}
            className="gap-1.5"
          >
            <SquarePen className="w-4 h-4" /> New chat
          </Button>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 p-4">
        {historyLoading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center min-h-full gap-6 py-8 slide-up">
            <div className="relative">
              <span
                aria-hidden
                className="absolute -inset-4 rounded-full blur-2xl opacity-60"
                style={{ background: "var(--brand-accent-tint)" }}
              />
              <RiseLogo
                plate
                className="relative w-16 h-16 rounded-2xl shadow-md logo-float"
              />
            </div>
            <div className="text-center space-y-1.5 px-2">
              <h2 className="font-semibold text-xl">How can I help?</h2>
              <p className="text-sm text-muted-foreground">
                I can read and act on all your RISE data.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 w-full max-w-md">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p.text}
                  type="button"
                  onClick={() => void sendMessage(p.text)}
                  className="bg-card border-[1.5px] border-border shadow-card card-hover tappable flex items-center gap-3 text-left text-sm px-3 py-3 rounded-2xl min-h-[56px]"
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{ background: p.tint, color: p.color }}
                  >
                    <p.icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="flex-1 leading-snug">{p.text}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5 pb-4">
            {messages.map((msg, idx) => (
              <div
                key={msg.id}
                className={cn(
                  "flex",
                  msg.role === "user" ? "justify-end" : "justify-start",
                )}
              >
                {msg.role === "assistant" && (
                  <span className="mr-2 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-accent-tint border border-border">
                    <RiseLogo className="w-4 h-4" />
                  </span>
                )}
                <div
                  className={cn(
                    "min-w-0 max-w-[85%] space-y-2 flex flex-col",
                    msg.role === "user" ? "items-end" : "items-start",
                  )}
                >
                  {msg.content && msg.role === "user" && (
                    <div className="rounded-2xl rounded-br-md bg-primary text-primary-foreground px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                      {msg.content}
                    </div>
                  )}
                  {msg.content && msg.role === "assistant" && (
                    <div
                      className="relative overflow-hidden rounded-2xl rounded-tl-md border-[1.5px] border-border bg-card text-foreground px-4 py-3 max-w-full"
                      style={{
                        backgroundImage:
                          "linear-gradient(180deg, var(--tone-tint) 0, transparent 64px)",
                        boxShadow:
                          "0 1px 2px rgba(26,26,46,0.04), 0 10px 28px -16px color-mix(in srgb, var(--tone) 40%, transparent)",
                      }}
                    >
                      <span
                        aria-hidden
                        className="absolute inset-x-0 top-0 h-[3px]"
                        style={{
                          background:
                            "linear-gradient(90deg, var(--tone), color-mix(in srgb, var(--tone) 25%, transparent))",
                        }}
                      />
                      <MarkdownMessage content={msg.content} />
                    </div>
                  )}
                  {/* Attachments in message bubbles */}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <MessageAttachments attachments={msg.attachments} />
                  )}
                  {msg.toolResults && msg.toolResults.length > 0 && (
                    <div className="space-y-1.5">
                      {msg.toolResults.map((r, i) => (
                        <div
                          key={i}
                          className={cn(
                            "flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-xl",
                            r.success ? "tool-result-success" : "tool-result-failed",
                          )}
                        >
                          {r.success ? (
                            <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <X className="w-3.5 h-3.5 shrink-0" />
                          )}
                          {r.message}
                        </div>
                      ))}
                    </div>
                  )}
                  {msg.role === "assistant" &&
                    msg.content &&
                    !(loading && idx === messages.length - 1) && (
                      <div className="flex items-center gap-1 -mt-1">
                        <button
                          type="button"
                          onClick={() => void copyMessage(msg.id, msg.content)}
                          className="flex items-center gap-1.5 rounded-full px-2.5 min-h-[32px] text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                          aria-label="Copy answer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === msg.id ? "Copied" : "Copy"}
                        </button>
                        {/* Retry is hidden after an action ran, so it can't repeat it. */}
                        {idx === messages.length - 1 &&
                          !(msg.toolResults && msg.toolResults.length > 0) && (
                            <button
                              type="button"
                              onClick={retryLast}
                              className="flex items-center gap-1.5 rounded-full px-2.5 min-h-[32px] text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                              aria-label="Retry answer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Retry
                            </button>
                          )}
                      </div>
                    )}
                </div>
              </div>
            ))}
            {loading &&
              !messages.find(
                (m) =>
                  m.role === "assistant" &&
                  messages.indexOf(m) === messages.length - 1,
              ) && (
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-accent-tint border border-border">
                    <RiseLogo className="w-4 h-4" />
                  </span>
                  <span
                    className="flex items-center gap-1 rounded-2xl rounded-tl-md bg-card border-[1.5px] border-border px-4 py-3"
                    role="status"
                    aria-label="RISE is thinking"
                  >
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="h-1.5 w-1.5 rounded-full bg-brand animate-bounce"
                        style={{ animationDelay: `${i * 150}ms` }}
                      />
                    ))}
                  </span>
                </div>
              )}
            <div ref={bottomRef} />
          </div>
        )}
      </ScrollArea>

      {/* Approval banner */}
      {pendingApproval && (
        <div className="mx-4 mb-2 p-3 rounded-xl tool-approval-banner space-y-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[var(--color-warning)] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--color-warning)]">
                {TOOL_LABELS[pendingApproval.tool.name] ??
                  pendingApproval.tool.name}{" "}
                — confirmation required
              </p>
              {pendingApproval.reason && (
                <p className="text-xs text-[var(--color-warning)] mt-0.5">
                  {pendingApproval.reason}
                </p>
              )}
              <p className="text-xs text-[var(--color-warning)]/70 mt-0.5">
                {JSON.stringify(pendingApproval.tool.input)}
              </p>
              {pendingApprovals.length > 1 && (
                <p className="text-xs text-muted-foreground mt-1">
                  {pendingApprovals.length - 1} more waiting after this one
                </p>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={handleApprove}
              disabled={loading}
              className="bg-primary hover:bg-primary/90"
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={loading}
              onClick={() => dismissApproval(pendingApproval.token)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Input area */}
      <div
        className={cn(
          "px-3 pt-2 pb-3 md:p-4 border-t border-border transition-all",
          loading ? "ai-input-active" : "bg-background",
        )}
      >
        {/* Audio recorder (inline, above chips) */}
        {showAudioRecorder && (
          <div className="mb-2">
            <AudioRecorder
              onRecordingComplete={handleAudioComplete}
              onCancel={() => setShowAudioRecorder(false)}
            />
          </div>
        )}

        {/* Pending attachment chips */}
        {pendingAttachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {pendingAttachments.map((a) => (
              <AttachmentChip
                key={a.id}
                id={a.id}
                filename={a.file.name}
                size_bytes={a.file.size}
                category={
                  a.file.type.startsWith("image/")
                    ? "image"
                    : a.file.type.startsWith("audio/")
                      ? "audio"
                      : "file"
                }
                mime_type={a.file.type}
                status={a.status}
                progress={a.progress}
                errorMessage={a.errorMessage}
                previewUrl={a.previewUrl}
                onRemove={removeAttachment}
              />
            ))}
          </div>
        )}

        {/* Input row — one rounded composer: tools left, send right */}
        <div className="flex items-end gap-1 rounded-3xl bg-card border-[1.5px] border-border shadow-card p-1.5 focus-within:border-[var(--border-brand)] transition-colors">
          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            aria-label="Attach files"
            accept={ACCEPTED_TYPES}
            multiple
            onChange={(e) => {
              if (e.target.files?.length) {
                handleFilesSelected(e.target.files);
                e.target.value = "";
              }
            }}
          />

          {/* Paperclip button */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Attach file"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0 h-11 w-11 rounded-full text-muted-foreground hover:text-foreground"
          >
            <Paperclip className="w-5 h-5" />
          </Button>

          {/* Mic button */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={showAudioRecorder ? "Cancel recording" : "Record audio"}
            disabled={loading}
            onClick={() => setShowAudioRecorder((v) => !v)}
            className={cn(
              "shrink-0 h-11 w-11 rounded-full",
              showAudioRecorder
                ? "bg-destructive/10 text-destructive hover:text-destructive"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Mic className="w-5 h-5" />
          </Button>

          {/* Textarea */}
          <Textarea
            ref={textareaRef}
            placeholder="Ask RISE anything…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            rows={1}
            className="flex-1 min-w-0 resize-none min-h-[44px] max-h-[120px] border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:border-0 px-2"
            style={{ height: "auto" }}
          />

          {/* Send / Stop button */}
          {streaming ? (
            <Button
              type="button"
              onClick={stopGenerating}
              size="icon"
              aria-label="Stop generating"
              className="shrink-0 h-11 w-11 rounded-full"
            >
              <Square className="w-4 h-4 fill-current" />
            </Button>
          ) : (
            <Button
              onClick={() => void sendMessage(input)}
              disabled={loading || !hasReadyContent || isUploading}
              size="icon"
              aria-label="Send message"
              className="shrink-0 h-11 w-11 rounded-full"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </Button>
          )}
        </div>
        <p className="hidden md:block text-xs text-muted-foreground text-center mt-2">
          Press Enter to send · Shift+Enter for new line
        </p>
      </div>

      {/* Previous chats */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="right" className="overflow-hidden">
          <SheetHeader>
            <SheetTitle>Previous chats</SheetTitle>
            <SheetDescription>Pick one to continue it.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-2">
            {historyListLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : history.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-10">
                No saved chats yet.
              </p>
            ) : (
              history.map((c) => (
                <div key={c.id} className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    onClick={() => void openConversation(c.id)}
                    className={cn(
                      "flex-1 min-w-0 text-left rounded-xl border-[1.5px] bg-card px-3 py-2.5 min-h-[56px] tappable card-hover",
                      c.id === conversationId
                        ? "border-[var(--border-brand)] bg-brand-tint"
                        : "border-border",
                    )}
                  >
                    <span className="block text-sm font-medium truncate">
                      {c.title}
                    </span>
                    <span className="block text-xs text-muted-foreground mt-0.5">
                      {formatDateTime(c.updatedAt)}
                    </span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete chat: ${c.title}`}
                    onClick={() => setDeleteTarget(c)}
                    className="h-auto w-11 shrink-0 rounded-xl text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this chat?"
        description="The conversation is removed for good. Anything RISE did during it, like logged expenses or tasks, stays."
        confirmLabel="Delete chat"
        onConfirm={() => void confirmDeleteConversation()}
      />
    </div>
  );
}

export function AssistantView({
  initial,
}: {
  initial: ServerSnapshot<ConversationData> | null;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      }
    >
      <AssistantContent initial={initial} />
    </Suspense>
  );
}
