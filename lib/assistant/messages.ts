// The chat's message shapes: on screen, in the database and in what is sent to
// the chat route.
import { z } from "zod";
import type { ConversationData } from "@/lib/data/conversations";
import type { ChatAttachment, Json } from "@/lib/types/database";

export const UploadedFileSchema = z.object({
  storage_path: z.string().min(1),
  filename: z.string().min(1),
  mime_type: z.string().min(1),
  size_bytes: z.number().int().nonnegative(),
  category: z.enum(["image", "file", "audio"]),
  extracted_text: z.string().optional(),
  transcript: z.string().optional(),
});

// `context` is the server's compact summary of what a tool returned (ids
// included). It is kept with the message and sent back as history, so later
// turns can refer to those records ("delete the second one").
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
  attachments: z.array(UploadedFileSchema.extend({ id: z.string().min(1) })).optional(),
});

export type ToolResultEntry = z.infer<typeof ToolResultSchema>;
export type Message = z.infer<typeof MessageSchema>;

/** The messages of a saved chat. One that cannot be read starts empty. */
export function storedMessages(conversation: ConversationData | undefined): Message[] {
  const stored = z.array(MessageSchema).safeParse(conversation?.messages);
  return stored.success ? stored.data : [];
}

function withoutUndefined(entries: Record<string, Json | undefined>): { [key: string]: Json } {
  return Object.fromEntries(
    Object.entries(entries).flatMap(([key, value]) => (value === undefined ? [] : [[key, value]])),
  );
}

export function messagesToJson(messages: readonly Message[]): Json {
  return messages.map(({ toolResults, attachments, ...message }) =>
    withoutUndefined({
      ...message,
      toolResults: toolResults?.map((result) => withoutUndefined(result)),
      attachments: attachments?.map((attachment) => withoutUndefined(attachment)),
    }),
  );
}

// How many messages go to the model in full. Older ones rely on memory retrieval.
const API_HISTORY_LIMIT = 40;

type ApiMessage = {
  role: Message["role"];
  content: string;
  attachments?: ChatAttachment[];
  toolResults?: Omit<ToolResultEntry, "message">[];
};

/** The body of a chat request: the latest messages and how many came before them. */
export function chatRequestBody(messages: readonly Message[]): {
  messages: ApiMessage[];
  historyOffset: number;
} {
  const recent = messages.slice(-API_HISTORY_LIMIT);
  return {
    messages: recent.map((message) => ({
      role: message.role,
      content: message.content,
      attachments: message.attachments,
      toolResults: message.toolResults?.map(({ tool, success, context }) => ({ tool, success, context })),
    })),
    historyOffset: messages.length - recent.length,
  };
}

/** What a tool reported, without what only the model needs: ids and tool names. */
export function plainResult(message: string): string {
  return message
    .replace(/ \(id [0-9a-f-]{36}\)/gi, "")
    .replace("Undo with restore_record.", "You can restore it from the recycle bin.");
}
