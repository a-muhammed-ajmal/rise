import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Json } from "@/lib/types/database";

type Row = { id: string; messages: Json };

const db = vi.hoisted(() => ({
  rows: new Map<string, unknown>(),
  saves: 0,
  saveDelay: 0,
  failSaves: false,
  failDelete: false,
  opening: null as Promise<void> | null,
  userId: "user-1" as string | null,
}));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/supabase/current-user", () => ({ currentUserId: async () => db.userId }));
vi.mock("@/lib/data/conversations", () => ({
  saveConversation: async (
    _client: unknown,
    { id, messages }: { id: string | null; messages: Json },
  ) => {
    await new Promise((resolve) => setTimeout(resolve, db.saveDelay));
    if (db.failSaves) throw new Error("offline");
    db.saves += 1;
    const saved = id ?? `new-${db.rows.size + 1}`;
    db.rows.set(saved, messages);
    return saved;
  },
  loadConversationById: async (_client: unknown, _userId: string, id: string) => {
    await db.opening;
    return db.rows.has(id) ? { id, messages: db.rows.get(id) } : null;
  },
  loadLatestConversation: async () => {
    await db.opening;
    const id = [...db.rows.keys()].at(-1);
    return id ? { id, messages: db.rows.get(id) } : null;
  },
  deleteConversation: async (_client: unknown, _userId: string, id: string) => {
    if (db.failDelete) throw new Error("offline");
    db.rows.delete(id);
  },
}));

const chat = (id: string, ...texts: string[]): Row => ({
  id,
  messages: texts.map((content, index) => ({
    id: `${id}-${index}`,
    role: index % 2 ? "assistant" : "user",
    content,
  })),
});
const texts = (messages: unknown) =>
  (messages as { content: string }[]).map(({ content }) => content);

/** One answer from the chat route, sent piece by piece by the test. */
function answer() {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  return {
    respond: (_url: string, init: RequestInit) => {
      init.signal?.addEventListener("abort", () =>
        controller.error(new DOMException("Stopped", "AbortError")),
      );
      return Promise.resolve(new Response(stream));
    },
    send: (...events: object[]) => {
      for (const event of events) {
        controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
      }
    },
    end: () => controller.close(),
  };
}

const fetchMock = vi.fn();
const settled = () => new Promise((resolve) => setTimeout(resolve, db.saveDelay * 3 + 10));

async function load() {
  vi.resetModules();
  return import("../chat-store");
}

beforeEach(() => {
  Object.assign(db, {
    saves: 0,
    saveDelay: 0,
    failSaves: false,
    failDelete: false,
    opening: null,
    userId: "user-1",
  });
  db.rows.clear();
  fetchMock.mockReset();
  toast.error.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("chat store", () => {
  it("streams an answer with what was done, and saves both sides", async () => {
    const reply = answer();
    fetchMock.mockImplementationOnce(reply.respond);
    const store = (await load()).createChatStore();

    expect(store.send("Log lunch")).toBe(true);
    expect(store.getState().activity).toBe("answering");
    expect(store.send("Again")).toBe(false);
    reply.send(
      { type: "text", text: "Done" },
      {
        type: "tool_result",
        tool: "log_expense",
        result: { message: "Logged", success: true },
        context: "id=9",
      },
      { type: "text", text: "." },
    );
    reply.end();
    await settled();

    const state = store.getState();
    expect(state.activity).toBe("idle");
    expect(state.messages.at(-1)).toMatchObject({
      content: "Done.",
      toolResults: [{ tool: "log_expense", message: "Logged", success: true, context: "id=9" }],
    });
    expect(state.conversationId).toBe("new-1");
    expect(texts(db.rows.get("new-1"))).toEqual(["Log lunch", "Done."]);
  });

  it("creates one row when the answer is ready before the first save is", async () => {
    db.saveDelay = 20;
    const reply = answer();
    fetchMock.mockImplementationOnce(reply.respond);
    const store = (await load()).createChatStore();
    store.send("Hi");
    reply.send({ type: "text", text: "Hello" });
    reply.end();
    await settled();
    expect([...db.rows.keys()]).toEqual(["new-1"]);
    expect(texts(db.rows.get("new-1"))).toEqual(["Hi", "Hello"]);
  });

  it("never writes an answer into the chat opened meanwhile", async () => {
    const other = chat("other", "Old question", "Old answer");
    db.rows.set("other", other.messages);
    const reply = answer();
    fetchMock.mockImplementationOnce(reply.respond);
    const store = (await load()).createChatStore(chat("first", "Before", "Yes"));

    store.send("Long question");
    expect(await store.open("other")).toBe(true);
    reply.send({ type: "text", text: "Late answer" });
    reply.end();
    await settled();

    expect(texts(store.getState().messages)).toEqual(["Old question", "Old answer"]);
    expect(texts(db.rows.get("other"))).toEqual(["Old question", "Old answer"]);
    expect(texts(db.rows.get("first"))).toEqual(["Before", "Yes", "Long question", "Late answer"]);
  });

  it("lets a new chat start at once and keeps the earlier answer", async () => {
    const [first, second] = [answer(), answer()];
    fetchMock.mockImplementationOnce(first.respond).mockImplementationOnce(second.respond);
    const store = (await load()).createChatStore(chat("first"));
    store.send("One");
    store.startNew();
    expect(store.getState()).toMatchObject({ messages: [], activity: "idle", conversationId: null });
    expect(store.send("Two")).toBe(true);
    first.send({ type: "text", text: "Answer one" });
    second.send({ type: "text", text: "Answer two" });
    first.end();
    second.end();
    await settled();
    expect(texts(db.rows.get("first"))).toEqual(["One", "Answer one"]);
    expect(texts(store.getState().messages)).toEqual(["Two", "Answer two"]);
  });

  it("goes back to a chat that is still answering", async () => {
    const reply = answer();
    fetchMock.mockImplementationOnce(reply.respond);
    const store = (await load()).createChatStore(chat("first"));
    store.send("Question");
    store.startNew();
    await store.open("first");
    expect(store.getState().activity).toBe("answering");
    reply.send({ type: "text", text: "Here" });
    reply.end();
    await settled();
    expect(texts(store.getState().messages)).toEqual(["Question", "Here"]);
  });

  it("keeps what had arrived when stopped", async () => {
    const reply = answer();
    fetchMock.mockImplementationOnce(reply.respond);
    const store = (await load()).createChatStore();
    store.send("Tell me");
    reply.send({ type: "text", text: "Once upon" });
    await settled();
    store.stop();
    await settled();
    expect(texts(store.getState().messages)).toEqual(["Tell me", "Once upon"]);
    expect(store.getState().activity).toBe("idle");
  });

  it.each([
    [429, /too quickly/],
    [401, /session has expired/],
    [500, /something went wrong/],
  ])("explains a refusal with status %i", async (status, expected) => {
    fetchMock.mockResolvedValueOnce(new Response("no", { status }));
    const store = (await load()).createChatStore();
    store.send("Hi");
    await settled();
    expect(store.getState().messages.at(-1)?.content).toMatch(expected);
  });

  it("says so when the connection drops or the answer is empty", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const store = (await load()).createChatStore();
    store.send("Hi");
    await settled();
    expect(store.getState().messages.at(-1)?.content).toMatch(/something went wrong/);

    fetchMock.mockResolvedValueOnce(new Response("data: [DONE]\n\n"));
    store.retry();
    await settled();
    expect(texts(store.getState().messages)).toEqual([
      "Hi",
      "RISE didn't send an answer. Please try again.",
    ]);
  });

  it("adds a server error below the words that had arrived", async () => {
    const reply = answer();
    fetchMock.mockImplementationOnce(reply.respond);
    const store = (await load()).createChatStore();
    store.send("Hi");
    reply.send({ type: "text", text: "Part one" }, { type: "error", message: "Gemini is busy." });
    reply.end();
    await settled();
    expect(store.getState().messages.at(-1)?.content).toBe("Part one\n\nGemini is busy.");
  });

  it("asks a linked question after the saved chat has loaded, once", async () => {
    db.rows.set("saved", chat("saved", "Before", "Yes").messages);
    fetchMock.mockImplementation(async () => new Response('data: {"type":"text","text":"Ok"}\n\n'));
    const store = (await load()).createChatStore();
    void store.refresh();
    expect(store.getState().loading).toBe(true);
    await store.ask("From search");
    await settled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(texts(store.getState().messages)).toEqual(["Before", "Yes", "From search", "Ok"]);
    expect([...db.rows.keys()]).toEqual(["saved"]);
  });

  it("does not replace a message sent while the saved chat was loading", async () => {
    db.rows.set("saved", chat("saved", "Before", "Yes").messages);
    let release = () => {};
    db.opening = new Promise((resolve) => (release = resolve));
    fetchMock.mockImplementation(async () => new Response('data: {"type":"text","text":"Ok"}\n\n'));
    const store = (await load()).createChatStore();
    const loading = store.refresh();
    store.send("Quick question");
    release();
    await loading;
    await settled();
    expect(texts(store.getState().messages)).toEqual(["Quick question", "Ok"]);
    expect(store.getState().loading).toBe(false);
  });

  it("comes back to the same chat after leaving the page", async () => {
    const reply = answer();
    fetchMock.mockImplementationOnce(reply.respond);
    const { chatStoreFor } = await load();
    const before = chatStoreFor(chat("first"));
    expect(chatStoreFor(chat("first"))).not.toBe(before); // nothing sent, nothing kept
    before.send("Question");
    const after = chatStoreFor(chat("older", "Something else"));
    expect(after).toBe(before);
    expect(after.isResumed()).toBe(true);
    reply.send({ type: "text", text: "Answer" });
    reply.end();
    await settled();
    await after.refresh();
    expect(texts(after.getState().messages)).toEqual(["Question", "Answer"]);
  });

  it("keeps a chat that could not be saved, instead of reading the old one back", async () => {
    fetchMock.mockImplementation(async () => new Response('data: {"type":"text","text":"Ok"}\n\n'));
    db.rows.set("first", chat("first", "Old").messages);
    db.failSaves = true;
    const store = (await load()).createChatStore(chat("first", "Old"));
    store.send("New");
    await settled();
    expect(toast.error).toHaveBeenCalledWith("Couldn't save this chat. Check your connection.");
    await store.refresh();
    expect(texts(store.getState().messages)).toEqual(["Old", "New", "Ok"]);
  });

  it("shows the chat picked last when two are opened quickly", async () => {
    db.rows.set("a", chat("a", "A").messages);
    db.rows.set("b", chat("b", "B").messages);
    const store = (await load()).createChatStore();
    const [first, second] = await Promise.all([store.open("a"), store.open("b")]);
    expect([first, second]).toEqual([false, true]);
    expect(store.getState().conversationId).toBe("b");
    expect(toast.error).not.toHaveBeenCalled();
    expect(await store.open("gone")).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("That chat is no longer available.");
  });

  it("deletes the open chat without an answer writing it back", async () => {
    db.rows.set("first", chat("first", "Hi").messages);
    const reply = answer();
    fetchMock.mockImplementationOnce(reply.respond);
    const store = (await load()).createChatStore(chat("first", "Hi"));
    store.send("More");
    expect(await store.remove("first")).toBe(true);
    await settled();
    expect(db.rows.size).toBe(0);
    expect(store.getState()).toMatchObject({ messages: [], conversationId: null });
  });

  it("keeps the chat when deleting fails", async () => {
    db.rows.set("first", chat("first", "Hi").messages);
    db.failDelete = true;
    const store = (await load()).createChatStore(chat("first", "Hi"));
    expect(await store.remove("first")).toBe(false);
    expect(texts(store.getState().messages)).toEqual(["Hi"]);
    expect(toast.error).toHaveBeenCalled();
  });
});

describe("approvals", () => {
  async function gated(...tokens: string[]) {
    const events = tokens.map((token) => ({
      type: "approval_required",
      token,
      tool: { id: token, name: "delete_task", input: {} },
      records: [token],
    }));
    fetchMock.mockResolvedValueOnce(
      new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")),
    );
    const store = (await load()).createChatStore(chat("first"));
    store.send("Delete them");
    await settled();
    return store;
  }

  it("carries them out one at a time, oldest first", async () => {
    const store = await gated("one", "two");
    expect(store.getState().approvals.map(({ token }) => token)).toEqual(["one", "two"]);
    expect(texts(store.getState().messages)).toEqual(["Delete them"]);

    fetchMock.mockResolvedValueOnce(
      Response.json({ result: { message: "Task deleted", success: true }, context: "id=1" }),
    );
    store.approve();
    store.approve(); // a second tap while the first is running
    await settled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ messages: [], approvalToken: "one" });
    expect(store.getState().approvals.map(({ token }) => token)).toEqual(["two"]);
    expect(texts(db.rows.get("first"))).toEqual(["Delete them", "Task deleted"]);

    store.dismiss("two");
    expect(store.getState().approvals).toEqual([]);
  });

  it("keeps the approval when there were too many requests", async () => {
    const store = await gated("one");
    fetchMock.mockResolvedValueOnce(new Response("", { status: 429 }));
    store.approve();
    await settled();
    expect(store.getState()).toMatchObject({ activity: "idle", approvals: [{ token: "one" }] });
  });

  it.each([
    ["an expired token", () => Promise.resolve(new Response("", { status: 403 })), /expired/],
    ["an ended session", () => Promise.resolve(new Response("", { status: 401 })), /Sign in again/],
    ["a server error", () => Promise.resolve(new Response("", { status: 500 })), /didn't run/],
    ["an unreadable answer", () => Promise.resolve(Response.json({ ok: 1 })), /couldn't confirm/],
    ["a lost connection", () => Promise.reject(new TypeError("offline")), /Couldn't reach RISE/],
  ])("drops it and says why after %s", async (_case, respond, expected) => {
    const store = await gated("one");
    fetchMock.mockImplementationOnce(respond);
    store.approve();
    await settled();
    expect(store.getState()).toMatchObject({ activity: "idle", approvals: [] });
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(expected));
  });
});
