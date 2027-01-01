// The assistant chat, outside React. Each chat keeps its own messages, request
// and database row, so leaving a chat (or the page) while it is answering never
// mixes it with another one: the answer still arrives, and is saved, where it
// belongs.
import { toast } from "sonner";
import {
  deleteConversation,
  loadConversationById,
  loadLatestConversation,
  saveConversation,
  type ConversationData,
} from "@/lib/data/conversations";
import { createClient } from "@/lib/supabase/client";
import { currentUserId } from "@/lib/supabase/current-user";
import type { ChatAttachment } from "@/lib/types/database";
import { chatRequestBody, messagesToJson, storedMessages, type Message } from "./messages";
import { ApprovalResponseSchema, readChatStream, type PendingApproval } from "./stream";

type Chat = {
  /** Null until the first save has created its row. */
  id: string | null;
  messages: Message[];
  // One message can gate several actions (e.g. three delete_task calls), so
  // approvals queue and are confirmed one at a time, oldest first.
  approvals: PendingApproval[];
  activity: "idle" | "answering" | "approving";
  controller: AbortController | null;
  deleted: boolean;
  /**
   * Saves run one after another, or a slow first one would create two rows.
   * Answers whether the latest one worked.
   */
  saving: Promise<boolean>;
};

export type ChatState = {
  conversationId: string | null;
  messages: Message[];
  approvals: PendingApproval[];
  activity: Chat["activity"];
  /** The saved chat is still on its way. */
  loading: boolean;
};

const GENERIC_ERROR = "Sorry, something went wrong. Please try again.";

function refusalMessage(status: number): string {
  if (status === 429) return "You're sending messages too quickly. Wait a moment, then try again.";
  if (status === 401) return "Your session has expired. Sign in again to keep chatting.";
  return GENERIC_ERROR;
}

// A 403 on the approval leg means the signed token was rejected: it expired
// (they last two minutes) or was already used.
function approvalRefusalMessage(status: number): string {
  if (status === 403) return "That approval expired or was already used. Ask RISE again to redo it.";
  if (status === 401) return "Your session has expired. Sign in again, then ask RISE to redo it.";
  return "That action didn't run. Please ask RISE again.";
}

function postChat(body: object, signal?: AbortSignal): Promise<Response> {
  return fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

function chatOf(conversation?: ConversationData): Chat {
  return {
    id: conversation?.id ?? null,
    messages: storedMessages(conversation),
    approvals: [],
    activity: "idle",
    controller: null,
    deleted: false,
    saving: Promise.resolve(true),
  };
}

export type ChatStore = ReturnType<typeof createChatStore>;

export function createChatStore(initial?: ConversationData) {
  let chat = chatOf(initial);
  let loading = false;
  let loaded: Promise<void> = Promise.resolve();
  let lastTurn: Promise<unknown> = Promise.resolve();
  let openRequests = 0;
  /** Chats with a request under way, which may no longer be the one on screen. */
  const busy = new Set<Chat>();
  const listeners = new Set<() => void>();

  const view = (): ChatState => ({
    conversationId: chat.id,
    messages: chat.messages,
    approvals: chat.approvals,
    activity: chat.activity,
    loading,
  });
  let state = view();

  function publish() {
    state = view();
    listeners.forEach((listener) => listener());
  }

  function patch(target: Chat, changes: Partial<Chat>) {
    Object.assign(target, changes);
    if (target.activity === "idle") busy.delete(target);
    else busy.add(target);
    if (target === chat) publish();
  }

  function show(next: Chat) {
    openRequests += 1;
    chat = next;
    publish();
  }

  function save(target: Chat) {
    target.saving = target.saving.then(async () => {
      if (target.deleted) return true;
      try {
        const userId = await currentUserId();
        if (!userId) throw new Error("Not signed in");
        const id = await saveConversation(createClient(), {
          userId,
          id: target.id,
          messages: messagesToJson(target.messages),
        });
        if (id !== target.id) patch(target, { id });
        return true;
      } catch (error) {
        console.error("[assistant] chat save failed:", error);
        toast.error("Couldn't save this chat. Check your connection.");
        return false;
      }
    });
  }

  async function answer(target: Chat, base: readonly Message[], question: Message) {
    const controller = new AbortController();
    const asked = [...base, question];
    patch(target, { messages: asked, activity: "answering", controller });
    // Saved before the answer, so a closed tab keeps at least the question.
    save(target);

    let reply: Message = { id: crypto.randomUUID(), role: "assistant", content: "" };
    let gated = false;
    const update = (changes: Partial<Message>) => {
      reply = { ...reply, ...changes };
      patch(target, { messages: [...asked, reply] });
    };
    const fail = (message: string) =>
      update({ content: reply.content ? `${reply.content}\n\n${message}` : message });

    try {
      const response = await postChat(chatRequestBody(asked), controller.signal);
      if (!response.ok || !response.body) {
        // A refusal (rate limit, expired session) has no stream to read.
        fail(refusalMessage(response.status));
      } else {
        await readChatStream(response.body, (event) => {
          switch (event.type) {
            case "text":
              return update({ content: reply.content + event.text });
            case "tool_result":
              return update({
                toolResults: [
                  ...(reply.toolResults ?? []),
                  { tool: event.tool, context: event.context, ...event.result },
                ],
              });
            case "error":
              return fail(event.message ?? GENERIC_ERROR);
            case "approval_required": {
              const { type: _type, ...approval } = event;
              gated = true;
              return patch(target, { approvals: [...target.approvals, approval] });
            }
          }
        });
        if (!gated && !reply.content && !reply.toolResults) {
          fail("RISE didn't send an answer. Please try again.");
        }
      }
    } catch (error) {
      // Stopping keeps what already came in. It is not an error.
      if (!controller.signal.aborted) {
        console.error("[assistant] chat request failed:", error);
        fail(GENERIC_ERROR);
      }
    }
    patch(target, { activity: "idle", controller: null });
    save(target);
  }

  /** Answers false when there is nothing to send or the chat is busy. */
  function send(text: string, attachments: ChatAttachment[] = [], base = chat.messages): boolean {
    if (chat.activity !== "idle") return false;
    if (!text.trim() && attachments.length === 0) return false;
    tabStore = store;
    lastTurn = answer(chat, base, {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      attachments: attachments.length > 0 ? attachments : undefined,
    });
    return true;
  }

  /** Sends a question that came with a link, once the saved chat has loaded. */
  async function ask(question: string) {
    await loaded;
    await lastTurn;
    send(question);
  }

  /** Asks the last question again and replaces its answer. */
  function retry() {
    const index = chat.messages.findLastIndex((message) => message.role === "user");
    if (index < 0) return;
    const { content, attachments } = chat.messages[index];
    send(content, attachments, chat.messages.slice(0, index));
  }

  function stop() {
    chat.controller?.abort();
  }

  function dismiss(token: string) {
    patch(chat, { approvals: chat.approvals.filter((approval) => approval.token !== token) });
  }

  async function runApproval(target: Chat, approval: PendingApproval) {
    const settle = (changes: Partial<Chat> = {}) =>
      patch(target, {
        activity: "idle",
        approvals: target.approvals.filter(({ token }) => token !== approval.token),
        ...changes,
      });
    try {
      const response = await postChat({ messages: [], approvalToken: approval.token });
      // Rate limiting runs before the token is checked, so a 429 leaves the
      // token unused: keep the approval, so it can be tried again.
      if (response.status === 429) {
        patch(target, { activity: "idle" });
        toast.error("Too many requests. Wait a moment, then approve again.");
        return;
      }
      if (!response.ok) {
        settle();
        toast.error(approvalRefusalMessage(response.status));
        return;
      }
      const answered = ApprovalResponseSchema.safeParse(await response.json());
      if (!answered.success) {
        settle();
        toast.error("RISE couldn't confirm that action ran. Check the record before asking again.");
        return;
      }
      const { result, context } = answered.data;
      settle({
        messages: [
          ...target.messages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: result.message,
            toolResults: [{ tool: approval.tool.name, context, ...result }],
          },
        ],
      });
      save(target);
    } catch (error) {
      // It may or may not have reached the server, and the token works once
      // either way, so the approval cannot be tried again as it is.
      console.error("[assistant] approval failed:", error);
      settle();
      toast.error(
        "Couldn't reach RISE to confirm that action. Check the record, then ask again if needed.",
      );
    }
  }

  function approve() {
    const [approval] = chat.approvals;
    if (!approval || chat.activity !== "idle") return;
    patch(chat, { activity: "approving" });
    lastTurn = runApproval(chat, approval);
  }

  function startNew() {
    show(chatOf());
  }

  /**
   * Reads the chat again when the page opens: the same one when coming back to
   * it, otherwise the latest, which another device may have added since.
   */
  function refresh(): Promise<void> {
    const target = chat;
    const before = target.messages;
    if (target.activity !== "idle") return loaded;
    loading = before.length === 0;
    publish();
    loaded = (async () => {
      try {
        // What could not be saved exists only here.
        if (!(await target.saving)) return;
        const userId = await currentUserId();
        if (!userId) return;
        const supabase = createClient();
        const conversation = target.id && tabStore === store
          ? await loadConversationById(supabase, userId, target.id)
          : await loadLatestConversation(supabase, userId);
        // Something was sent or opened meanwhile: the screen is newer.
        if (chat !== target || target.messages !== before || target.activity !== "idle") return;
        if (conversation || target.id) show(chatOf(conversation));
      } catch (error) {
        console.error("[assistant] chat load failed:", error);
      } finally {
        loading = false;
        publish();
      }
    })();
    return loaded;
  }

  /** Opens a saved chat. Answers false when it could not. */
  async function open(id: string): Promise<boolean> {
    if (id === chat.id) return true;
    const answering = [...busy].find((candidate) => candidate.id === id);
    if (answering) {
      show(answering);
      return true;
    }
    const request = ++openRequests;
    try {
      const userId = await currentUserId();
      const conversation = userId ? await loadConversationById(createClient(), userId, id) : null;
      // Another chat was opened, or a new one started, while this one loaded.
      if (request !== openRequests) return false;
      if (conversation) {
        show(chatOf(conversation));
        return true;
      }
      toast.error("That chat is no longer available.");
    } catch (error) {
      console.error("[assistant] chat open failed:", error);
      toast.error("Couldn't open that chat.");
    }
    return false;
  }

  /** Deletes a saved chat for good. Answers false when it could not. */
  async function remove(id: string): Promise<boolean> {
    const target = [chat, ...busy].find((candidate) => candidate.id === id);
    try {
      const userId = await currentUserId();
      if (!userId) throw new Error("Not signed in");
      if (target) {
        // A save still on its way would write the chat straight back.
        target.deleted = true;
        target.controller?.abort();
        await target.saving;
      }
      await deleteConversation(createClient(), userId, id);
    } catch (error) {
      if (target) target.deleted = false;
      console.error("[assistant] chat delete failed:", error);
      toast.error("Couldn't delete that chat. Please try again.");
      return false;
    }
    if (target === chat) startNew();
    return true;
  }

  const store = {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** True while the chat comes from memory and not from the page's own data. */
    isResumed: () => tabStore === store,
    send,
    ask,
    retry,
    stop,
    dismiss,
    approve,
    startNew,
    refresh,
    open,
    remove,
  };
  return store;
}

/** The store of this browser tab, kept from the first message on. */
let tabStore: ChatStore | null = null;

/**
 * The chat to show. Coming back to the page picks up the one that was left,
 * with its answer if that was still being written. Nothing is kept on the
 * server, where every visitor's request shares this module.
 */
export function chatStoreFor(initial?: ConversationData): ChatStore {
  return tabStore ?? createChatStore(initial);
}
