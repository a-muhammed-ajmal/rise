import { describe, expect, it } from "vitest";
import { readChatStream, type StreamEvent } from "../stream";

function body(...chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === "string" ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
}

async function read(...chunks: (string | Uint8Array)[]): Promise<StreamEvent[]> {
  const events: StreamEvent[] = [];
  await readChatStream(body(...chunks), (event) => events.push(event));
  return events;
}

describe("readChatStream", () => {
  it("puts together a line that arrives in pieces", async () => {
    expect(await read('data: {"type":"te', 'xt","text":"Hi"}\n\nda', "ta: [DONE]\n\n")).toEqual([
      { type: "text", text: "Hi" },
    ]);
  });

  it("keeps a letter that is split across two chunks", async () => {
    const bytes = new TextEncoder().encode('data: {"type":"text","text":"مرحبا"}\n\n');
    expect(await read(bytes.slice(0, 29), bytes.slice(29))).toEqual([{ type: "text", text: "مرحبا" }]);
  });

  it("reads a last line that has no line break", async () => {
    expect(await read('data: {"type":"error","message":"Busy"}')).toEqual([
      { type: "error", message: "Busy" },
    ]);
  });

  it("skips what is not an event", async () => {
    expect(
      await read(": ping\n", "data: not json\n", 'data: {"type":"unknown"}\n', 'data: {"type":"text"}\n'),
    ).toEqual([]);
  });

  it("gives an approval an empty list of records when the server names none", async () => {
    const tool = { id: "1", name: "create_transfer", input: { amount: 5 } };
    expect(
      await read(`data: ${JSON.stringify({ type: "approval_required", tool, token: "t" })}\n\n`),
    ).toEqual([{ type: "approval_required", tool, token: "t", records: [] }]);
  });
});
