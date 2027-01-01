import type { PushReminderType } from "@/lib/push/types";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json }
  | Json[];

// ─── Standalone row types (avoids circular reference in Database generic) ────

export type ProjectCategory =
  | 'personal' | 'professional' | 'financial' | 'wellness'
  | 'relationship' | 'vision' | 'legal' | 'default';
export type ProjectStatus = "active" | "completed" | "archived";

export function isProjectCategory(value: unknown): value is ProjectCategory {
  return (
    value === "personal" ||
    value === "professional" ||
    value === "financial" ||
    value === "wellness" ||
    value === "relationship" ||
    value === "vision" ||
    value === "legal" ||
    value === "default"
  );
}

export function isProjectStatus(value: unknown): value is ProjectStatus {
  return value === "active" || value === "completed" || value === "archived";
}

type ProjectRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  color: string;
  category: ProjectCategory;
  goal_id: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};
type TaskLabelRow = {
  id: string;
  user_id: string;
  name: string;
  color: string;
  created_at: string;
};
export type Subtask = {
  id: string;
  title: string;
  done: boolean;
};

export type TaskAttachment = {
  name: string;
  type: string; // MIME type
  /** Object key in the private `task-attachments` bucket. Set on all new uploads. */
  storage_path?: string;
  /**
   * Legacy public URL written before the bucket was read via signed URLs.
   * Never resolvable (the bucket is private) — kept only so the object key can
   * be recovered from it. See `lib/task-attachments.ts`.
   */
  url?: string;
};

export type TaskStatus = "todo" | "in_progress" | "blocked" | "on_hold" | "done";
export type TaskPriority = "P1" | "P2" | "P3" | "P4";

export function isTaskStatus(value: unknown): value is TaskStatus {
  return (
    value === "todo" ||
    value === "in_progress" ||
    value === "blocked" ||
    value === "on_hold" ||
    value === "done"
  );
}

export function isTaskPriority(value: unknown): value is TaskPriority {
  return value === "P1" || value === "P2" || value === "P3" || value === "P4";
}

/** iCal RRULE string, e.g. "FREQ=DAILY" */
export type RecurrenceRule = string;

type TaskRow = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  due_time: string | null;
  completed_at: string | null;
  is_focus: boolean;
  focus_date: string | null;
  is_starred: boolean;
  labels: string[];
  subtasks: Subtask[];
  attachments: TaskAttachment[];
  recurrence: RecurrenceRule | null;
  reminder: string | null;
  estimated_time: number | null;
  project_id: string | null;
  area: ProjectCategory;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};
type GoalRow = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  category: "personal" | "professional" | "health" | "financial" | "other";
  target_date: string | null;
  status: "active" | "completed" | "abandoned";
  progress: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};
type MilestoneRow = {
  id: string;
  user_id: string;
  goal_id: string;
  title: string;
  due_date: string | null;
  completed_at: string | null;
  deleted_at: string | null;
  created_at: string;
};
type ReviewRow = {
  id: string;
  user_id: string;
  type: "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
  period_start: string;
  period_end: string;
  content: Json;
  mood: number | null;
  energy: number | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};
type JournalEntryRow = {
  id: string;
  user_id: string;
  date: string;
  content: string;
  mood: number | null;
  energy: number | null;
  tags: string[];
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};
type CategoryRow = {
  id: string;
  user_id: string;
  name: string;
  type: "income" | "expense";
  created_at: string;
  deleted_at: string | null;
};
type PaymentMethodRow = {
  id: string;
  user_id: string;
  name: string;
  balance: number;
  color: string | null;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};
type TransactionRow = {
  id: string;
  user_id: string;
  type: "income" | "expense" | "transfer" | "adjustment";
  amount: number;
  category: string;
  description: string | null;
  date: string;
  payment_method: string | null;
  payment_method_id: string | null;
  from_payment_method_id: string | null;
  to_payment_method_id: string | null;
  tags: string[];
  deleted_at: string | null;
  created_at: string;
};
type BudgetRow = {
  id: string;
  user_id: string;
  category: string;
  amount: number;
  period: "monthly" | "quarterly" | "yearly";
  period_start: string;
  period_end: string;
  deleted_at: string | null;
  created_at: string;
};
type DebtRow = {
  id: string;
  user_id: string;
  creditor: string;
  type: "i_owe" | "they_owe";
  amount: number;
  description: string | null;
  due_date: string | null;
  paid_at: string | null;
  deleted_at: string | null;
  created_at: string;
};
type HabitRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  frequency: "daily" | "weekly" | "custom";
  target_days: number[];
  color: string;
  icon: string;
  reminder_time: string | null; // stored as "HH:MM:SS", nullable
  active: boolean;
  deleted_at: string | null;
  created_at: string;
};
type HabitLogRow = {
  id: string;
  user_id: string;
  habit_id: string;
  logged_date: string;
  completed: boolean;
  note: string | null;
  deleted_at: string | null;
  created_at: string;
};
type FocusSessionRow = {
  id: string;
  user_id: string;
  task_id: string | null;
  duration_minutes: number;
  started_at: string;
  ended_at: string | null;
  notes: string | null;
  deleted_at: string | null;
  created_at: string;
};
type ContactRow = {
  id: string;
  user_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  role: string | null;
  type: "lead" | "prospect" | "client" | "network" | "personal";
  stage: "new" | "qualified" | "proposal" | "negotiation" | "won" | "lost";
  deal_value: number | null;
  notes: string | null;
  tags: string[];
  last_contacted_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};
type InteractionRow = {
  id: string;
  user_id: string;
  contact_id: string;
  type: "call" | "email" | "meeting" | "message" | "other";
  notes: string;
  date: string;
  follow_up_date: string | null;
  deleted_at: string | null;
  created_at: string;
};
type NoteRow = {
  id: string;
  user_id: string;
  title: string;
  content: string;
  tags: string[];
  linked_to_type: "task" | "goal" | "contact" | null;
  linked_to_id: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};
type DocumentRow = {
  id: string;
  user_id: string;
  name: string;
  file_path: string;
  file_type: string | null;
  file_size: number | null;
  tags: string[];
  notes: string | null;
  deleted_at: string | null;
  created_at: string;
};
type LinkRow = {
  id: string;
  user_id: string;
  url: string;
  title: string | null;
  description: string | null;
  tags: string[];
  deleted_at: string | null;
  created_at: string;
};
type AiConversationRow = {
  id: string;
  user_id: string;
  messages: Json;
  created_at: string;
  updated_at: string;
};
type AiMemoryRow = {
  id: string;
  user_id: string;
  content: string;
  metadata: Json;
  memory_type: string;
  embedding: number[] | null;
  created_at: string;
};
type UserProfileRow = {
  id: string;
  user_id: string;
  display_name: string | null;
  occupation: string | null;
  location: string | null;
  bio: string | null;
  facts: Json;
  created_at: string;
  updated_at: string;
};
type PushSubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  reminder_types: PushReminderType[];
  created_at: string;
};

export type WhatsappReminderType = "habit_nudge" | "crm_followup" | "task_due";

type WhatsappRecipientRow = {
  id: string;
  user_id: string;
  phone_e164: string;
  reminder_types: WhatsappReminderType[];
  active: boolean;
  created_at: string;
  updated_at: string;
};
type WhatsappLogRow = {
  id: string;
  user_id: string;
  recipient_id: string | null;
  phone_e164: string;
  reminder_type: WhatsappReminderType;
  entity_id: string | null;
  // Window a send belongs to: YYYY-MM-DD daily, YYYY-MM-DDTHH if hourly.
  dedup_key: string;
  body: string;
  status: "pending" | "sent" | "failed";
  http_status: number | null;
  wa_message_id: string | null;
  error: string | null;
  created_at: string;
  sent_at: string | null;
};
type OAuthAuthorizationCodeRow = {
  id: string;
  code_hash: string;
  user_id: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: string;
  scope: string;
  resource: string;
  expires_at: string;
  created_at: string;
};
type OAuthTokenRow = {
  id: string;
  access_token_hash: string;
  refresh_token_hash: string | null;
  user_id: string;
  client_id: string;
  scope: string;
  resource: string;
  access_expires_at: string;
  refresh_expires_at: string | null;
  revoked: boolean;
  created_at: string;
};
type ApprovalTokenUseRow = {
  jti: string;
  user_id: string;
  expires_at: string;
  created_at: string;
};
type RateLimitBucketRow = {
  key_hash: string;
  window_started_at: string;
  hit_count: number;
};
type PushNotificationLogRow = {
  id: string;
  user_id: string;
  subscription_id: string | null;
  reminder_type: PushReminderType;
  entity_id: string | null;
  dedup_key: string;
  status: "pending" | "sent" | "failed";
  http_status: number | null;
  error: string | null;
  created_at: string;
  sent_at: string | null;
};
// One row, written by the reminder scheduler (lib/push/scheduler.ts).
type PushDispatchStateRow = {
  id: true;
  token_hash: string;
  last_run_at: string | null;
};
type McpAuditLogRow = {
  id: string;
  user_id: string;
  client_id: string;
  tool_name: string;
  input_hash: string;
  succeeded: boolean;
  duration_ms: number;
  created_at: string;
};

// ─── Helper to build Insert / Update from Row ─────────────────────────────────

// Makes nullable (T[K] includes null) fields optional — mirrors Supabase generated Insert types
type MakeNullableOptional<T> = {
  [K in keyof T as null extends T[K] ? never : K]: T[K];
} & {
  [K in keyof T as null extends T[K] ? K : never]?: T[K];
};

type Insertable<T extends { id: string; created_at: string }> =
  "updated_at" extends keyof T
    ? MakeNullableOptional<Omit<T, "id" | "created_at" | "updated_at">>
    : MakeNullableOptional<Omit<T, "id" | "created_at">>;

// ─── Database interface ───────────────────────────────────────────────────────
// Relationships: never[] satisfies GenericTable requirement from @supabase/supabase-js

type T<Row, Ins, Upd> = {
  Row: Row;
  Insert: Ins;
  Update: Upd;
  Relationships: never[];
};

export interface Database {
  public: {
    Tables: {
      projects: T<
        ProjectRow,
        Insertable<ProjectRow>,
        Partial<Insertable<ProjectRow>>
      >;
      // `id` may be set: a next occurrence has a derived one (lib/tasks/completion.ts).
      tasks: T<
        TaskRow,
        Insertable<TaskRow> & { id?: string },
        Partial<Insertable<TaskRow>> & { id?: string }
      >;
      task_labels: T<
        TaskLabelRow,
        Insertable<TaskLabelRow>,
        Partial<Insertable<TaskLabelRow>>
      >;
      goals: T<GoalRow, Insertable<GoalRow>, Partial<Insertable<GoalRow>>>;
      milestones: T<
        MilestoneRow,
        Insertable<MilestoneRow>,
        Partial<Insertable<MilestoneRow>>
      >;
      reviews: T<
        ReviewRow,
        Insertable<ReviewRow>,
        Partial<Insertable<ReviewRow>>
      >;
      journal_entries: T<
        JournalEntryRow,
        Insertable<JournalEntryRow>,
        Partial<Insertable<JournalEntryRow>>
      >;
      categories: T<
        CategoryRow,
        Insertable<CategoryRow>,
        Partial<Insertable<CategoryRow>>
      >;
      payment_methods: T<
        PaymentMethodRow,
        Insertable<PaymentMethodRow>,
        Partial<Insertable<PaymentMethodRow>>
      >;
      transactions: T<
        TransactionRow,
        Insertable<TransactionRow>,
        Partial<Insertable<TransactionRow>>
      >;
      budgets: T<
        BudgetRow,
        Insertable<BudgetRow>,
        Partial<Insertable<BudgetRow>>
      >;
      debts: T<DebtRow, Insertable<DebtRow>, Partial<Insertable<DebtRow>>>;
      habits: T<HabitRow, Insertable<HabitRow>, Partial<Insertable<HabitRow>>>;
      habit_logs: T<
        HabitLogRow,
        Insertable<HabitLogRow>,
        Partial<Insertable<HabitLogRow>>
      >;
      focus_sessions: T<
        FocusSessionRow,
        Insertable<FocusSessionRow>,
        Partial<Insertable<FocusSessionRow>>
      >;
      contacts: T<
        ContactRow,
        Insertable<ContactRow>,
        Partial<Insertable<ContactRow>>
      >;
      interactions: T<
        InteractionRow,
        Insertable<InteractionRow>,
        Partial<Insertable<InteractionRow>>
      >;
      notes: T<NoteRow, Insertable<NoteRow>, Partial<Insertable<NoteRow>>>;
      documents: T<
        DocumentRow,
        Insertable<DocumentRow>,
        Partial<Insertable<DocumentRow>>
      >;
      links: T<LinkRow, Insertable<LinkRow>, Partial<Insertable<LinkRow>>>;
      ai_conversations: T<
        AiConversationRow,
        Insertable<AiConversationRow>,
        Partial<Insertable<AiConversationRow>>
      >;
      ai_memory: T<
        AiMemoryRow,
        Insertable<AiMemoryRow>,
        Partial<Insertable<AiMemoryRow>>
      >;
      push_subscriptions: T<
        PushSubscriptionRow,
        Insertable<PushSubscriptionRow>,
        Partial<Insertable<PushSubscriptionRow>>
      >;
      user_profile: T<
        UserProfileRow,
        Insertable<UserProfileRow>,
        Partial<Insertable<UserProfileRow>>
      >;
      oauth_authorization_codes: T<
        OAuthAuthorizationCodeRow,
        Insertable<OAuthAuthorizationCodeRow>,
        Partial<Insertable<OAuthAuthorizationCodeRow>>
      >;
      oauth_tokens: T<
        OAuthTokenRow,
        Insertable<OAuthTokenRow>,
        Partial<Insertable<OAuthTokenRow>>
      >;
      whatsapp_recipients: T<
        WhatsappRecipientRow,
        Insertable<WhatsappRecipientRow>,
        Partial<Insertable<WhatsappRecipientRow>>
      >;
      whatsapp_log: T<
        WhatsappLogRow,
        Insertable<WhatsappLogRow>,
        Partial<Insertable<WhatsappLogRow>>
      >;
      approval_token_uses: T<
        ApprovalTokenUseRow,
        Omit<ApprovalTokenUseRow, "created_at">,
        Partial<Omit<ApprovalTokenUseRow, "created_at">>
      >;
      rate_limit_buckets: T<
        RateLimitBucketRow,
        RateLimitBucketRow,
        Partial<RateLimitBucketRow>
      >;
      push_notification_log: T<
        PushNotificationLogRow,
        Insertable<PushNotificationLogRow>,
        Partial<Insertable<PushNotificationLogRow>>
      >;
      push_dispatch_state: T<
        PushDispatchStateRow,
        PushDispatchStateRow,
        Partial<PushDispatchStateRow>
      >;
      mcp_audit_log: T<
        McpAuditLogRow,
        Insertable<McpAuditLogRow>,
        Partial<Insertable<McpAuditLogRow>>
      >;
    };
    Views: Record<string, never>;
    Functions: {
      match_memories: {
        Args: {
          query_embedding: number[];
          match_user_id: string;
          match_count?: number;
          match_threshold?: number;
        };
        Returns: {
          id: string;
          content: string;
          metadata: Json;
          similarity: number;
          memory_type: string;
        }[];
      };
      consume_oauth_authorization_code: {
        Args: { p_code_hash: string };
        Returns: {
          user_id: string;
          client_id: string;
          redirect_uri: string;
          code_challenge: string;
          scope: string;
          resource: string;
        }[];
      };
      rotate_oauth_refresh_token: {
        Args: {
          p_refresh_token_hash: string;
          p_client_id: string;
          p_access_token_hash: string;
          p_new_refresh_token_hash: string;
          p_access_expires_at: string;
          p_refresh_expires_at: string;
        };
        Returns: {
          rotation_status: string;
          user_id: string | null;
          scope: string | null;
          resource: string | null;
        }[];
      };
      consume_approval_token: {
        Args: {
          p_jti: string;
          p_user_id: string;
          p_expires_at: string;
        };
        Returns: boolean;
      };
      check_rate_limit: {
        Args: {
          p_key_hash: string;
          p_limit: number;
          p_window_seconds: number;
        };
        Returns: {
          allowed: boolean;
          remaining: number;
          retry_after_seconds: number;
        }[];
      };
      export_current_user_data: {
        Args: Record<string, never>;
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
  };
}

// ─── Convenience row type exports ─────────────────────────────────────────────

export type Project = ProjectRow;
/** Task with the derived is_completed field (computed from completed_at in the hook) */
export type Task = TaskRow & { is_completed: boolean };
export type TaskLabel = TaskLabelRow;
export type Goal = GoalRow;
export type Milestone = MilestoneRow;
export type Review = ReviewRow;
export type JournalEntry = JournalEntryRow;
export type Category = CategoryRow;
export type PaymentMethod = PaymentMethodRow;
export type Transaction = TransactionRow;
export type Budget = BudgetRow;
export type Debt = DebtRow;
export type Habit = HabitRow;
export type HabitLog = HabitLogRow;
export type FocusSession = FocusSessionRow;
export type Contact = ContactRow;
export type Interaction = InteractionRow;
export type Note = NoteRow;
export type Document = DocumentRow;
export type Link = LinkRow;
export type AiConversation = AiConversationRow;
export type AiMemory = AiMemoryRow;
export type UserProfile = UserProfileRow;
export type PushSubscription = PushSubscriptionRow;

// ─── Chat attachment types ─────────────────────────────────────────────────

export type ChatAttachmentCategory = "image" | "file" | "audio";

export type ChatAttachment = {
  /** UUID, client-assigned when the file is selected */
  id: string;
  /** Path in the chat-attachments Supabase Storage bucket */
  storage_path: string;
  /** Original filename */
  filename: string;
  /** Server-verified MIME type */
  mime_type: string;
  /** File size in bytes */
  size_bytes: number;
  /** Broad category driving server-side handling */
  category: ChatAttachmentCategory;
  /** Populated for file category: extracted plain text */
  extracted_text?: string;
  /** Populated for audio category: Gemini transcript */
  transcript?: string;
};
