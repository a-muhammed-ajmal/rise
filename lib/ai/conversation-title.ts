import { z } from "zod";

const TITLE_MAX = 60;

const StoredMessageSchema = z.object({
  role: z.string(),
  content: z.string(),
  attachments: z.array(z.unknown()).optional(),
});

/**
 * A readable title for a saved conversation: its first user message. Returns
 * null for an empty or unreadable conversation so the history list can skip it.
 */
export function conversationTitle(messages: unknown): string | null {
  const parsed = z.array(z.unknown()).safeParse(messages);
  if (!parsed.success) return null;
  for (const raw of parsed.data) {
    const message = StoredMessageSchema.safeParse(raw);
    if (!message.success || message.data.role !== "user") continue;
    const text = message.data.content.replace(/\s+/g, " ").trim();
    if (text) {
      return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1)}…` : text;
    }
    if (message.data.attachments?.length) return "Attachment";
  }
  return null;
}
