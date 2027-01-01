import type { SupabaseClient } from "@supabase/supabase-js";
import { conversationTitle } from "@/lib/ai/conversation-title";
import type { Database, Json } from "@/lib/types/database";

// Saved chats with the assistant. Apart from modules.ts, because the validation
// library they need is large and no other page uses it.

type Client = SupabaseClient<Database>;

export type ConversationData = { id: string; messages: Json } | null;

export type ConversationSummary = {
  id: string;
  updatedAt: string;
  title: string;
};

/** Past chats, newest first. Empty conversations are left out. */
export async function loadConversationList(
  supabase: Client,
  userId: string,
  limit = 30,
): Promise<ConversationSummary[]> {
  const { data, error } = await supabase
    .from("ai_conversations")
    .select("id, messages, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).flatMap((row) => {
    const title = conversationTitle(row.messages);
    return title ? [{ id: row.id, updatedAt: row.updated_at, title }] : [];
  });
}

/**
 * Saves a conversation and answers its id. Without an id, or when its row is
 * gone (deleted on another device while it was open here), a new one is created.
 */
export async function saveConversation(
  supabase: Client,
  { userId, id, messages }: { userId: string; id: string | null; messages: Json },
): Promise<string> {
  if (id) {
    const { data, error } = await supabase
      .from("ai_conversations")
      .update({ messages })
      .eq("id", id)
      .eq("user_id", userId)
      .select("id");
    if (error) throw new Error(error.message);
    if (data.length > 0) return id;
  }
  const { data, error } = await supabase
    .from("ai_conversations")
    .insert({ user_id: userId, messages })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** Permanently removes one saved conversation (scoped to the caller). */
export async function deleteConversation(
  supabase: Client,
  userId: string,
  id: string,
): Promise<void> {
  const { error } = await supabase
    .from("ai_conversations")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

/** One saved conversation, or null when it does not exist or is not the user's. */
export async function loadConversationById(
  supabase: Client,
  userId: string,
  id: string,
): Promise<ConversationData> {
  const { data, error } = await supabase
    .from("ai_conversations")
    .select("id, messages")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ?? null;
}

/** The most recently updated conversation, or null when there is none yet. */
export async function loadLatestConversation(
  supabase: Client,
  userId: string,
): Promise<ConversationData> {
  const { data, error } = await supabase
    .from("ai_conversations")
    .select("id, messages")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ?? null;
}
