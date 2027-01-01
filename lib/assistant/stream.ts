// Reads the chat route's answer: server-sent events, one JSON object per line.
import { z } from "zod";

const ToolOutcomeSchema = z.object({ message: z.string(), success: z.boolean() });

const StreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("tool_result"),
    tool: z.string(),
    result: ToolOutcomeSchema,
    context: z.string().optional(),
  }),
  z.object({ type: z.literal("error"), message: z.string().optional() }),
  z.object({
    type: z.literal("approval_required"),
    tool: z.object({
      id: z.string(),
      name: z.string(),
      input: z.record(z.string(), z.unknown()),
    }),
    token: z.string().min(1),
    /** Names of the records it acts on, as the database has them. */
    records: z.array(z.string()).default([]),
    /** Why an otherwise automatic tool has to ask (amount, attachment). */
    reason: z.string().optional(),
  }),
]);

export type StreamEvent = z.infer<typeof StreamEventSchema>;
export type PendingApproval = Omit<Extract<StreamEvent, { type: "approval_required" }>, "type">;

/** What the route answers when an approval has been carried out. */
export const ApprovalResponseSchema = z.object({
  result: ToolOutcomeSchema,
  context: z.string().optional(),
});

function parseLine(line: string): StreamEvent | null {
  if (!line.startsWith("data: ")) return null;
  const raw = line.slice(6).trim();
  if (raw === "[DONE]") return null;
  try {
    const event = StreamEventSchema.safeParse(JSON.parse(raw));
    return event.success ? event.data : null;
  } catch {
    return null;
  }
}

/** Calls `onEvent` for each event as it arrives. A line that is not one is skipped. */
export async function readChatStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: StreamEvent) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let unfinished = "";
  while (true) {
    const { done, value } = await reader.read();
    const lines = (unfinished + decoder.decode(value, { stream: !done })).split("\n");
    unfinished = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      const event = parseLine(line);
      if (event) onEvent(event);
    }
    if (done) return;
  }
}
