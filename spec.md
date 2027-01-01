# SPEC.md — RISE Personal OS

Living specification for the RISE codebase. Describes what is currently implemented, what architectural decisions were made, and what constraints govern future development. CLAUDE.md governs code conventions.

---

## Current State Snapshot

| Metric | Value |
| --- | --- |
| Test count | 2080 passing across 120 test files |
| Line coverage | 99.19% on `lib/**` |
| Migrations | 29 files (001–023 plus 6 timestamped migrations: 3 hardening, 1 `avatars` bucket, 1 push reminders, 1 wallet and category bin with live sync) |
| DB tables | 33 (RLS enabled on all) |
| AI tools | 70 AUTO + 19 REVERSIBLE + 9 APPROVAL = 98 total (a chat turn about one area sends only that area's tools) |
| Last feature shipped | Phase 47 — Recycle bin, search everywhere, live sync, lighter AI turns, stricter browser protection (2027-01-01) |

_Update this table each time a phase completes or metrics change._

---

## Objective

RISE is a single-user personal operating system that replaces Todoist, a finance app, a habit tracker, a journal, a CRM, and a knowledge base in one app. The distinguishing feature is an AI assistant powered by Google Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite` via `@google/genai`) that can *read all user data* and *execute real actions* inside the system — creating tasks, logging expenses, logging habits, searching notes — via a three-tier tool system: automatic operations, recoverable soft deletes, and approval-only irreversible or bulk actions.

Built for one person (UAE-based): AED currency, DD/MM/YYYY dates, 12-hour time.

---

## Technology Constraints

| Concern | Constraint |
| --- | --- |
| Framework | Next.js 16.5.1 (App Router) — `proxy.ts` replaces `middleware.ts` at the project root |
| Language | TypeScript strict — no `any`, no type assertions |
| Styling | Tailwind CSS v4 + shadcn/ui built on `@base-ui/react` |
| AI provider | Google Gemini 3.5 Flash-Lite (`@google/genai ^2.10.0`) — function calling via `FunctionDeclaration` / `Type.*` schema format |
| Memory / embeddings | Voyage AI (`voyage-3`, 1024-dim) via REST; pgvector cosine similarity in Supabase |
| Database | Supabase (Postgres + pgvector + RLS). All tables enforce `user_id = auth.uid()` |
| Auth | Google OAuth via Supabase; single allowed email enforced in `proxy.ts` via `ALLOWED_USER_EMAIL` |
| Edge runtime | Supabase Edge Functions (Deno runtime, `jsr:@supabase/supabase-js@2`) — no npm packages |
| Push reminders | `web-push ^4` in the Next.js app; scheduled every minute by pg_cron + pg_net, token in Supabase Vault |
| Testing | Vitest ^4 + Testing Library; `jsdom` environment; coverage via `@vitest/coverage-v8` |
| Deployment | Vercel (Next.js preset); Supabase project for DB + Edge Functions |
| Build | `npm run build` must exit 0 with 0 TypeScript errors and 0 lint warnings |

### Excluded from the stack

- No native mobile apps (iOS / Android)
- No third-party calendar, bank, or email sync
- No dormant Anthropic SDK; Gemini is the only application AI provider

---

## Modules

| Module | Core capability |
| --- | --- |
| **Productivity** | Tasks with status (todo / in_progress / blocked / on_hold / done), P1–P4 priority, due dates/times, reminders, subtasks, attachments, recurrence, focus state, and color-coded Projects |
| **Finance** | Income and expense transactions in AED; category budgets; debt ledger (i_owe / they_owe) |
| **Wellness** | Habit tracking with daily / weekly / custom schedules, 30-day streak view, focus session log |
| **Goals** | Goal cards with % progress slider and milestones; Journal tab with mood + energy rating (1–5) |
| **CRM** | Contacts with pipeline stage (new → won / lost), deal values, interaction log (call / email / meeting / message / other), follow-up date tracking |
| **Knowledge** | Notes (plain text, tags, linkable to task / goal / contact), Document metadata, Links |
| **Analytics** | Recharts dashboards aggregating cross-module data |
| **AI Assistant** | SSE-streaming chat with context injection (today's tasks, habits, goals, pgvector memories); `?q=` deep-link; quick-prompt shortcuts; approval banner for destructive tools |
| **Projects** | Dedicated workspace with 8 fixed category tabs (personal, professional, financial, wellness, relationship, vision, legal, default); project cards per category; task drill-down per project; Area field on tasks links tasks to categories and filters the project dropdown |

---

## Visual Requirements

Canonical specification: [.claude/skills/frontend-design/DESIGN_SYSTEM.md](.claude/skills/frontend-design/DESIGN_SYSTEM.md). Runtime tokens: app/globals.css. The local .agents skill files mirror .claude and do not define a separate system.

- Deep Navy #0C2443 and Golden Yellow #FDB304; preserve the three-leaf logo via RiseLogo. Yellow is a small highlight, never text on white. Dark mode uses #2E5488 action fills and gold accents.
- Inter only, except Home's motivation line in Lora; maximum weight 600. Fixed scale: greeting/metrics 24px, page titles 20px, section titles 16px, body 14px, metadata 12px, compact navigation floor 11px. --text-body is a color; --font-size-body is the body size.
- PageShell/PageHeader provide a centered 1280px workspace with 16px mobile / 24px desktop side padding and 24px section gaps. Only md (768px); use intrinsic wrapping for columns with insufficient space.
- Faint 40px graph grid on the shell and login, on a cool off-white page, neutral resting card borders, 14px card radius, restrained shadows, and one shared icon tile per module. Menus, dialogs and pickers share one set of shapes and motions. Inner rows may use separators. Preserve life-area and priority meanings.
- Shared buttons and icon controls target 44px. Primary actions have visible labels. Use existing five-slot mobile navigation and respect safe areas.
- Home opens with a motivation line that changes every 15 minutes, three small figures (Tasks done/total, Habits done/due, All tasks) and a net worth bar that opens to every wallet, money lent, money borrowed and the total. It then prioritizes Focus and Today's Tasks, then compact habits. Finance names itself "Financial" in the topbar and is one page with no Home | Money switch. It leads with a deep-green **Net worth** hero: the headline (active wallet balances + money owed to you − money you owe, counting only open debts — not paid, not deleted; `lib/finance/net-worth.ts`), then every active wallet with its exact balance and their **Total available**, then **Owed to you** and **You owe** tiles that open the Debts tab. Below it sit four tabs, each in its own colour — **Activity** (blue), **Wallet** (green), **Budget** (violet), **Debt** (amber) — with a red or amber dot on Budget / Debt when something there needs attention: **Activity** (the month card — money in, money out, net and saving rate; transfers and adjustments excluded; `lib/finance/month.ts` — then **Needs attention** when it has items (overdue debts, budgets over, debts due within 7 days, budgets at 75–100%, in that order; `lib/finance/attention.ts`), then every income, expense, transfer and adjustment grouped by day, 60 at a time; `lib/finance/activity.ts`), **Wallets** (total plus one row per wallet, actions in a menu), **Budget** (budgets are settings: one standing monthly limit per category that repeats every month until changed or removed — a budget's period dates only record when it was set; a summary with the monthly total, spent, left or over, on-track / close / over counts and a per-day allowance for the rest of the month; one row per budget with a green/amber/red bar at 75% and 100% and what is left or over; spending without a budget; **Edit budgets** opens Budget settings, one box per expense category with this month's spend and the monthly average as hints; categories match in any case, so "Personal care" spending counts toward a "Personal Care" budget; `lib/finance/budgets.ts`, `lib/data/budgets.ts`. Expense categories are ten majors in a set order — Food & Dining, Groceries, Rent & Housing, Transport, Bills & Subscriptions, Personal Care, Family Support, Business, Fees & Charges, Shopping & Other — plus Salary, Business Income and Other Income; `lib/finance/categories.ts`) and **Debts** (owed to me / I owe totals, overdue and due-soon badges, settled history; `lib/finance/debts.ts`). The green **Add** button opens one dialog with four tabs — **Expense**, **Income**, **Transfer** (with an optional **fee**) and **Debt** (lend / borrow, or a full or part **repayment**, each optionally moving a wallet) — whose rows are built in `lib/finance/entries.ts`. Income is green, expenses red.
- WCAG AA contrast targets, visible keyboard focus, reduced motion, and ConfirmDialog for destructive actions remain required. See the canonical system for component, theme, motion and validation details.

---

## Performance Targets

| Metric | Target |
| --- | --- |
| Test coverage | ≥ 85% line on `lib/**` excluding `lib/types/` (current: 99.19% — target met) |
| Build | `next build` exits 0; 0 TypeScript errors |
| Lint | ESLint exits 0; 0 errors, 0 warnings (previously-tracked warnings cleared 2026-07-04) |
| SSE first chunk | < 3 s under normal Gemini API latency |
| Supabase queries | < 500 ms per module-load query (indexed columns only; no full-table scans) |
| PWA offline | `/offline` serves from cache within 200 ms |
| Bundle | No hard size budget yet — track via Vercel deployment analytics |

---

## Inputs / Outputs

### AI chat endpoint

```http
POST /api/ai/chat
Body: { messages: MessageParam[], approvalToken?: string, historyOffset?: number }
      MessageParam.toolResults?: { tool, success, context? }[] — the `context` each tool_result carried
      historyOffset: how many earlier messages of the conversation the client left out of `messages`
      MessageParam: { role: "user" | "assistant" | "model", content: string, attachments?: ChatAttachment[] }
      (Gemini uses "model" for assistant turns in stateful chat sessions)

SSE events:
  { type: "text",              text: string }
  { type: "tool_result",       tool: string, result: { success, message, data? }, context: string }
  { type: "approval_required", tool: { id, name, input }, token: string, reason?: string }
  { type: "error",             message: string }
  data: [DONE]
```

Second leg for approved tools: same endpoint with the signed `approvalToken`, returns `Response.json({ type: "tool_result", result })`. Tokens are user-bound, expire after two minutes, and are consumed once in Postgres.

**Gemini streaming internals:** The route establishes a stateful Gemini chat session via `GoogleGenAI`, using the model id from `lib/ai/models.ts` (`GEMINI_MODEL` env override, default `gemini-3.5-flash-lite`). Each streamed chunk yields `.candidates[0].content.parts[]`. Text parts emit `{ type: "text" }` SSE events; function-call parts accumulate and are processed after the turn's stream ends. Tool results go back to the model as `functionResponse` parts in the next `sendMessageStream`, and the loop repeats, so the model can chain steps (look a record up, then act on it) until it replies without tool calls. A message is capped at `MAX_TOOL_ROUNDS` (4) rounds and `MAX_TOOL_CALLS_PER_TURN` (8) calls in total (`lib/ai/chat-safety.ts`); exceeding either emits an `error` event. A gated call ends the loop — the stream ends after its `approval_required` events, one per gated call, which the client queues and confirms one at a time.

**Tool results in history:** each `tool_result` carries `context`, a compact summary of what the tool returned (ids and short fields; owner, timestamp and embedding columns dropped; 25 rows and 1,500 characters at most — `lib/ai/chat-history.ts`). The client stores it with the message and sends it back; the route replays it as an `<untrusted-tool-results>` block at the start of the model turn, for the last 5 assistant turns only, so a follow-up such as "delete the second one" can resolve an id. The approval leg returns the same `context`.

### AI tool set

**AUTO_TOOLS** (execute immediately, 70 total):

| Group | Tools |
| --- | --- |
| Tasks (5) | `create_task` · `list_tasks` · `update_task` · `complete_task` · `duplicate_task` |
| Projects (3) | `list_projects` · `create_project` · `update_project` |
| Goals (4) | `list_goals` · `create_goal` · `update_goal` · `complete_goal` |
| Milestones (5) | `create_milestone` · `list_milestones` · `update_milestone` · `complete_milestone` · `reopen_milestone` |
| Habits (6) | `log_habit` · `list_habits` · `create_habit` · `update_habit` · `update_habit_log` · `list_habit_logs` |
| Finance (4) | `list_payment_methods` · `log_expense` · `log_income` · `list_transactions` |
| Wallets & categories (5) | `create_payment_method` · `update_payment_method` · `list_categories` · `create_category` · `update_category` |
| Budgets (3) | `list_budgets` · `create_budget` · `update_budget` |
| Debts (2) | `list_debts` · `create_debt` |
| Contacts (3) | `list_contacts` · `add_contact` · `update_contact` |
| Interactions (3) | `create_interaction` · `list_interactions` · `update_interaction` |
| Notes (3) | `add_note` · `list_notes` · `update_note` |
| Documents (3) | `list_documents` · `create_document` · `update_document` |
| Links (3) | `list_links` · `create_link` · `update_link` |
| Journal entries (3) | `list_journal_entries` · `create_journal_entry` · `update_journal_entry` |
| Reviews (3) | `list_reviews` · `create_review` · `update_review` |
| Focus sessions (3) | `list_focus_sessions` · `create_focus_session` · `update_focus_session` |
| Analytics & Search (3) | `get_daily_briefing` · `get_analytics` · `search_data` |
| Personal Memory (2) | `remember_user_fact` · `recall_memories` |
| WhatsApp (2) | `set_whatsapp_reminders` · `list_whatsapp_reminders` |
| Recycle bin (2) | `list_deleted` · `restore_record` |

**REVERSIBLE_TOOLS** (soft delete — confirmed in the app chat, but exposed over MCP, 19 total):
`delete_task` · `delete_project` · `delete_goal` · `delete_milestone` · `delete_habit` · `delete_habit_log` · `delete_transaction` · `delete_budget` · `delete_debt` · `delete_contact` · `delete_interaction` · `delete_note` · `delete_document` · `delete_link` · `delete_journal_entry` · `delete_review` · `delete_focus_session` · `delete_payment_method` · `delete_category`

**APPROVAL_TOOLS** (SSE pauses, user clicks Approve, second POST executes, 9 total):
`purge_record` · `bulk_delete_records` · `forget_user_fact` · `bulk_complete_tasks` · `bulk_update_task_priority` · `update_transaction` · `update_debt` · `create_transfer` · `create_adjustment`

The tier split is about **MCP reach, not the in-app gate** — both REVERSIBLE and APPROVAL prompt via `ConfirmDialog` in chat (`APPROVAL_TOOL_NAMES` is the union of the two). What separates them is that everything in REVERSIBLE can be undone with `restore_record`, which is what makes it safe on a transport with no confirmation UI. `MCP_TOOLS` derives from `MCP_TOOL_SOURCE` = `AUTO_TOOLS + REVERSIBLE_TOOLS`; `APPROVAL_TOOLS` is denied twice (absent from the source _and_ named in `MCP_DENIED_NAMES`).

`log_expense` / `log_income` stay AUTO but the chat route escalates them to the same signed-approval flow above AED 500 or on an ambiguous payload (`lib/ai/financial-safety.ts`).

**Tool routing:** `lib/ai/tool-routing.ts` picks the areas a turn is about from the latest messages and recent tool calls, and sends only those schemas plus a small core. No match sends all of them, and `load_more_tools` (handled by the route) adds an area mid-turn. It decides what the model sees, never what it may do: approval is checked by name in the route.

> Tool schemas use Google GenAI's `FunctionDeclaration` format (`Type.OBJECT`, `Type.STRING`, etc.) from `@google/genai` — not the Anthropic `input_schema` format.

### Data model (33 Supabase tables, all RLS-enabled, 29 migration files)

> **Soft delete (022, and 20270101090000 for wallets and categories).** 19 tables carry `deleted_at timestamptz DEFAULT NULL` — every table with a `delete_*` tool: `tasks`, `projects`, `goals`, `milestones`, `habits`, `habit_logs`, `transactions`, `budgets`, `debts`, `contacts`, `interactions`, `notes`, `documents`, `links`, `journal_entries`, `reviews`, `focus_sessions`, `payment_methods`, `categories`. Infrastructure, identity, audit, subscription, memory, and configuration tables are excluded.
>
> `deleted_at IS NULL` is **not** folded into the RLS SELECT policies — that would make the recycle bin and restore unreadable, and would not cover the service-role paths (MCP, push reminders) that bypass RLS anyway. Filtering is explicit at the query layer and guarded by tests in `execute-tool.test.ts`.
>
> Two consequences worth knowing: a soft-deleted row still occupies its slot in a unique index, so `log_habit` and `create_journal_entry` write `deleted_at: null` in their upsert payloads to revive rather than write into a hidden row; and because a soft delete is an `UPDATE`, the `ON DELETE SET NULL` FKs never fire, so `delete_project` / `delete_goal` / `delete_task` unlink their children in application code (`detachChildren`).

```text
projects            id, name, description, status(active|completed|archived), color,
                    category(personal|professional|financial|wellness|relationship|vision|legal|default)
tasks               id, title, description, status, priority, due_date, due_time,
                    completed_at, is_recurring, recurrence_rule, reminder_at,
                    is_starred, tags[], subtasks(JSONB), estimated_minutes,
                    attachments(JSONB), project_id, area(ProjectCategory default 'default')
goals               id, title, description, category, target_date, status, progress(0-100)
milestones          id, goal_id, title, due_date, completed_at
reviews             id, type, period_start, period_end, content(Json), mood, energy
journal_entries     id, date(unique/day), content, mood(1-5), energy(1-5), tags
payment_methods     id, name, balance, color, is_active, display_order
transactions        id, type(income|expense|transfer|adjustment), amount, category, description,
                    date, payment_method, payment_method_id, from_payment_method_id,
                    to_payment_method_id, tags
budgets             id, category, amount, period, period_start, period_end
debts               id, creditor, type(i_owe|they_owe), amount, description, due_date, paid_at
habits              id, name, description, frequency, target_days(int[0-6]), color, icon,
                    reminder_time("HH:MM:SS" | null), active
habit_logs          id, habit_id, logged_date, completed, note
focus_sessions      id, task_id, duration_minutes, started_at, ended_at, notes
contacts            id, name, email, phone, company, role, type, stage, deal_value,
                    notes, tags, last_contacted_at
interactions        id, contact_id, type, notes, date, follow_up_date
notes               id, title, content, tags, linked_to_type, linked_to_id
documents           id, name, file_path, file_type, file_size, tags, notes
links               id, url, title, description, tags
ai_conversations    id, messages(Json)
ai_memory           id, content, metadata(Json), embedding(float[1024])
push_subscriptions  id, user_id, endpoint, p256dh, auth, reminder_types(text[]), created_at
categories          id, name, type(income|expense), color, icon
user_profile        id, user_id(unique), facts(JSONB), created_at, updated_at
oauth_authorization_codes  id, client_id, code_hash, user_id, redirect_uri,
                           code_challenge, expires_at, used_at
oauth_tokens        id, client_id, access_token_hash, refresh_token_hash,
                    user_id, audience, expires_at, revoked_at
task_labels         id, user_id, name, color, created_at
approval_token_uses  jti(primary key), user_id, expires_at, created_at
rate_limit_buckets   bucket_key(primary key), window_start, request_count, expires_at
push_notification_log  id, user_id, subscription_id, reminder_type, entity_id, dedup_key, status,
                       http_status, error, sent_at, created_at
push_dispatch_state  id(always true — one row), token_hash, last_run_at (service role only)
mcp_audit_log        id, user_id, client_id, tool_name, input_hash, succeeded, duration_ms, created_at
```

pgvector function: `match_memories(query_embedding, match_user_id, match_count?, match_threshold?)` — default `match_threshold: 0.7`. Returns `{ id, content, metadata, similarity, memory_type }[]`; user facts are excluded from similarity results because they are loaded separately.

### AI memory

Explicit user facts and blocks of older conversation turns are embedded via Voyage AI (1024-dim) and stored in `ai_memory`. Older turns are saved in fixed blocks of 10 numbered by absolute position in the conversation (the client's `historyOffset` locates its 40-message window), at most one block per request and never the same block twice, so the sliding window no longer writes overlapping copies; the most recent 10 messages are never saved because they are always in the request. On each request, up to eight relevant memories are retrieved by cosine similarity (`match_threshold: 0.7`) and injected into the system prompt. Keyword ILIKE fallback activates when `VOYAGE_API_KEY` is absent.

### PWA specification

- **Manifest** (`public/manifest.webmanifest`): `display: standalone`, `start_url: /`, `scope: /`, icons at 192×192 and 512×512 (both `any` and `maskable`). Shortcuts: "Add Task" → `/productivity?action=new-task`, "Log Expense" → `/finance?action=new-expense`.
- **Service worker** (`public/sw.js`): cache name `rise-v7`. Caching strategies:
  - `/api/**` — network-only (never cache)
  - `/_next/static/**` — cache-first (content-hashed, immutable)
  - Navigation requests — network-only → `/offline` fallback (authenticated HTML is never cached)
  - Explicit static shell only (`/offline`, manifest, icons); all other assets use the browser/network normally
- **Push reminders**: Web Push, encrypted end to end (`web-push`, VAPID). pg_cron calls `POST /api/push/dispatch` every minute with a token kept in Vault; the route checks its hash in `push_dispatch_state`, stamps `last_run_at`, finds what is due in the last 15 minutes and claims each (device, reminder, instant) in `push_notification_log` before sending. Types: `task_due` (due time and any reminder; date-only tasks at 8:00 AM), `habit_nudge` (its own time, 8:00 AM without one, skipped once logged), `crm_followup` and `debt_due` (8:00 AM on the day). `push_subscriptions.reminder_types` holds each device's choice. A device the push service calls gone, or that registered under an older VAPID key, is removed and registers again when RISE is next opened on it. Home offers to turn reminders on for an Android phone where they are off. Tapping opens the item (`/productivity?task=<id>`, `/finance?view=debts`). Env vars, in Vercel: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. The tone and pop-up live in Android's own settings, which no web API can change.
- **SW update flow**: new worker sends `SKIP_WAITING` on activation; client prompts via toast.
- **Offline page**: `app/offline/page.tsx` — static, no Supabase calls.

### Real-time subscriptions

Every module updates by itself when another device, the assistant or an MCP client changes something. `useLiveRefresh(tables, refresh)` (`lib/hooks/use-live-refresh.ts`) is the only subscription in the app:

| Screen | Tables |
| --- | --- |
| Tasks, Projects | `tasks` · `projects` |
| Finance | `transactions` · `payment_methods` · `categories` · `budgets` · `debts` |
| Wellness | `habits` · `habit_logs` |
| Goals | `goals` · `milestones` · `journal_entries` |
| CRM | `contacts` · `interactions` |
| Knowledge | `notes` · `links` |
| Home, Analytics | every table they show, through `components/layout/page-sync.tsx` |

- It answers any change with one refetch (300 ms after the last one), so a soft delete, which arrives as an UPDATE, still removes the row: the refetch filters `deleted_at IS NULL`.
- It also refetches when the socket reconnects and when the app returns from 15 s or more in the background, because missed changes are never replayed.
- The tables must be in the `supabase_realtime` publication (migration 20270101090000). Without it the screens work as before, without live updates.
- RLS decides which rows are announced; the channel is removed on unmount.

--- | --- | --- |
| `use-tasks.ts` | `tasks` | `postgres_changes` on `public.tasks` (INSERT / UPDATE / DELETE) |
| `use-projects.ts` | `projects` | `postgres_changes` on `public.projects` |

Both subscribe with `event: '*'` and respond with a full refetch, so a soft delete — which arrives as an UPDATE, not a DELETE — still removes the row from the UI, because the refetch query filters `deleted_at IS NULL`.

All channels scope to `public` schema. RLS ensures only the authenticated user's rows fire events. Hooks call `supabase.removeChannel(channel)` on unmount to prevent leaks.

---

## Constraints

- **Single user**: `proxy.ts` middleware enforces `ALLOWED_USER_EMAIL`; every Supabase table enforces `user_id = auth.uid()` via RLS.
- **Auth**: Google OAuth via Supabase. `app/(app)/layout.tsx` (server component) redirects unauthenticated sessions to `/login`.
- **Server-only secrets** — must never reach client components:
  - `GEMINI_API_KEY` — Google AI (Gemini 3.5 Flash-Lite)
  - `VOYAGE_API_KEY` — Voyage AI embeddings (optional; ILIKE fallback activates when absent)
  - `SUPABASE_SERVICE_ROLE_KEY` — Supabase admin (server routes and Edge Functions)
  - `VAPID_PRIVATE_KEY` — Web Push signing key
- **Client-safe env vars** (`NEXT_PUBLIC_` prefix enforced by Next.js): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
- **Approval gate**: No `APPROVAL_TOOLS` call may auto-execute. The SSE `approval_required` event must surface a `<ConfirmDialog>` before the follow-up POST fires `execute-tool.ts`.
- **Migrations**: `supabase/migrations/` is append-only; changes are applied manually via the Supabase SQL editor.
- **Locale**: All currency via `Intl.NumberFormat('en-AE', { currency: 'AED' })`, all dates/times via `lib/format.ts` — never inline.
- **TypeScript strict**: no `any`, no `.env.local` committed.
- **Middleware name**: Next.js 16 places routing logic in `proxy.ts` at the project root (not `middleware.ts`).

---

## Developer Tooling (`.claude/`)

RISE ships Claude Code skills and commands that enforce architectural patterns during AI-assisted development sessions.

### Skills (`/.claude/skills/`)

| Skill | Purpose |
| --- | --- |
| `rise-module-pattern.md` | Page structure, shadcn components, `lib/format.ts` usage, animation classes, `<ConfirmDialog>` for destructive actions |
| `rise-tool-pattern.md` | `FunctionDeclaration` / `Type.*` schema format; `executeTool` handler shape; AUTO vs APPROVAL tier rules |
| `rise-test-pattern.md` | Vitest + Testing Library conventions; Supabase mock template; `vi.mock()` hoisting rules |
| `rise-sql-pattern.md` | Append-only migrations; RLS + `user_id` template; type-sync rule for `lib/types/database.ts` |

### Commands (`/.claude/commands/`)

| Command | Purpose |
| --- | --- |
| `/verify` | Runs `test:coverage` → `lint` → `build`; stops and reports on first failure |
| `/review` | Security, TypeScript, performance, and RISE-convention audit |
| `/add-tool` | TDD scaffold for a new AI tool (definition + handler + tests) |
| `/new-module` | Scaffold a new app module page with sidebar/nav wiring |

---

## Success Criteria

- All 8 module pages (productivity, finance, wellness, goals, CRM, knowledge, analytics, assistant) render without runtime errors.
- AI assistant streams text and executes approved tool calls end-to-end.
- `npm run build` exits 0 (0 TypeScript errors, 0 lint warnings).
- `npm run test:coverage` reports ≥ 85% line coverage over `lib/**` (excluding `lib/types/`). Current: 2080 tests, 99.19%.
- Pushing `main` produces a working Vercel production deployment.

---

## Out of Scope

- Multi-user / team workspaces
- Native mobile apps (iOS / Android)
- Third-party calendar, bank account, or email sync
- Outbound email from the app
- Real-time collaborative editing
- Public-facing pages or unauthenticated access beyond `/login`

---

## Decision Log

| Date | Decision | Rationale |
| --- | --- | --- |
| ~2026-06-21 | Switched AI provider from Anthropic to Google Gemini 2.5 Flash | Free-tier availability and sufficient function-calling capability. The dormant Anthropic SDK was removed during the 2026-09 production-hardening pass. |
| 2026-06-26 | Tool schemas use `Type.OBJECT` / `Type.STRING` from `@google/genai` | Gemini's `FunctionDeclaration` type requires this format; incompatible with Anthropic's `input_schema` format. |
| 2026-06-26 | VAPID JWT signed via SubtleCrypto in Deno edge function (no npm web-push) | Deno runtime in Supabase Edge Functions has no npm compatibility for `web-push`. SubtleCrypto is a Deno built-in. |
| 2026-06-26 | Migrations are append-only, applied manually via Supabase SQL editor | Prevents accidental schema drift in CI; single-person project means manual apply is low overhead. |
| 2026-06-28 | RISE design spec applied app-wide: Lexend + JetBrains Mono, 4-level surface elevation, spec type utilities, 5-slot bottom nav | Design system overhaul for the dark-first cockpit aesthetic. `font-bold` (700) is now banned; weight ceiling is 600. Purple `#7C5CFC` is the sole AI-accent. |
| 2026-06-29 | RLS hardening applied (migration 007) | Additional row-level security policies strengthened across all 20 user-data tables; AI approval token flow hardened with HMAC signing and 5-minute expiry. |
| 2026-06-30 | AI tools expanded to full CRUD across all 17 user-facing entities (58 AUTO + 17 APPROVAL = 75 total) | Systematic tool addition to enable the AI assistant to create, read, update, and delete every entity type. `update_task`, `update_goal`, and equivalent tools for all other entities were added as AUTO_TOOLS. Destructive/financial updates moved to APPROVAL_TOOLS. |
| 2026-06-30 | Multimodal chat attachments added (migration 008) | `chat-attachments` Supabase Storage bucket created; `ChatAttachment` type defined in `lib/types/database.ts`; image download and injection wired into `/api/ai/chat` for Gemini vision. |
| 2026-07-01 | `reminder_time` column added to `habits` table (migration 009) | Enables time-based habit reminders. Stored as `"HH:MM:SS"` or `null`. Habit cards and form overhauled; cards now sort by `reminder_time` ascending, nulls last. |
| 2026-07-01 | `payment_methods` table added (migrations 010, 011) | Wallet/balance tracking for the finance module. `transactions` extended with `payment_method_id`, `from_payment_method_id`, `to_payment_method_id` FK columns and two new types: `transfer` and `adjustment`. |
| 2026-08-11 | Deletes made reversible so they could cross the MCP boundary (migration 022) | The connector had no delete capability at all: `delete_*` lived in `APPROVAL_TOOLS` and `MCP_TOOLS` derived from `AUTO_TOOLS`, so every delete was unreachable by design. Rather than widen the guardrail, deletion itself was made recoverable — `deleted_at` on 17 tables, `restore_record` to undo. A third tier (`REVERSIBLE_TOOLS`) now separates "gated in the app chat" from "reachable over MCP", so soft deletes keep their `ConfirmDialog` in the UI while being safe on a transport with no confirmation UI. Irreversible operations (`purge_record`, `bulk_delete_records`, `forget_user_fact`) stay chat-only. Deleting a parent never destroys child history: tasks are unassigned from a deleted project, and habit logs / interactions / milestones outlive their parent. |
| 2026-07-04 | Light-first orange design system replaces the Phase 5 dark-first system app-wide | Dark/purple/Lexend cockpit aesthetic → light/orange/Inter. Inter is the single typeface (`font-bold` 700 and weight 800 now permitted). Brand `#0C2443` with visible-border standard and graph-paper signature. Two resolved decisions: (1) AI elements folded into the standard card treatment — glassmorphism removed, `aiPulse`/`glow-pulse` recolored to an orange `brand-pulse` built on `--shadow-brand`, `mod-ai` retired in favour of `--brand`/`--brand-tint`; (2) module accent tokens kept as light-mode text+tint pairs (`--mod-*` / `--mod-*-tint`): Tasks `#2563EB`/`#EFF6FF`, Finance `#059669`/`#ECFDF5`, Wellness `#BE123C`/`#FFF1F2`, Goals `#7C3AED`/`#F5F3FF`, Knowledge `#D97706`/`#FFFBEB`, CRM `#0891B2`/`#ECFEFF`. Dark mode retained as an opt-in navy-family theme rebuilt to dark-UI best practice: elevation ladder `#0B1120`→`#232338`, off-white `#E9EAF2` text, neutral white/12 hairlines with orange only on interactive emphasis, desaturated 400-series accents — light is the default. |
| 2026-09-03 | `create_transfer`/`create_adjustment` are unconditionally APPROVAL rather than routed through the amount-based financial-safety gate; `bulk_update_task_priority` is APPROVAL | Transfers and manual balance overrides are deliberate, comparatively rare money-moving edits — the same risk class as `update_transaction`/`update_debt` (already unconditionally APPROVAL), unlike the high-frequency `log_expense`/`log_income` that the AED-500 amount gate exists to keep fast. Introducing a second, amount-based escalation path for only some money-moving tools would be a worse mental model than one uniform rule. `bulk_update_task_priority` follows the existing "acts on many rows at once" rule already applied to `bulk_complete_tasks`. |
| 2026-09-03 | `payment_methods`/`categories` CRUD deliberately excluded from the Phase 22 AI tool expansion | Both tables lack a `deleted_at` column, so an AI-driven `delete_payment_method`/`delete_category` would need a new migration for soft-delete parity with the rest of the system. Scoped out this round rather than adding a hard-delete exception to the reversible-by-default pattern; revisit once that migration is written. |

---

## Next Phase

No phase is currently in progress. Define the next feature area here before starting work.

Candidate areas (not prioritized):

- Analytics deep-dive: per-category spending charts, habit streak history
- Habit UX improvements — revised creation form with time/reminder settings, repeat-frequency dropdown, icon removal, green tick / red cross done/not-done marking on habit cards, read-time auto-fail logic for unmarked past days

---

## Shipped History

| Phase | Feature | Date | Key files |
| --- | --- | --- | --- |
| 1 | Push notification infrastructure | 2026-06-26 | `lib/types/database.ts` (PushSubscriptionRow), `POST /api/push/subscribe`, `POST /api/push/unsubscribe`, `public/sw.js`, `app/offline/page.tsx`, `public/manifest.webmanifest` |
| 2 | Push delivery via Supabase Edge Function | 2026-06-26 | `supabase/functions/send-push/index.ts` (Deno, SubtleCrypto VAPID), `GET /api/push/vapid-public-key` |
| 3 | Push notification settings UI | 2026-06-26 | `lib/hooks/use-push-subscription.ts`, `app/(app)/settings/page.tsx` |
| 4 | AI-assisted development framework | 2026-06-26 | `.claude/skills/` (4 skills), `.claude/commands/` (4 commands), `get_analytics` AUTO_TOOL, 151 tests at 97.21% coverage |
| 5 | RISE design system implementation | 2026-06-28 | `app/globals.css` (RISE spec tokens + type utilities + glassmorphism classes), `app/layout.tsx` (Lexend + JetBrains Mono via `next/font/google`), `components/layout/bottom-nav.tsx` (5-slot with center AI FAB), `components/layout/sidebar.tsx`, `components/layout/topbar.tsx`, all 8 module pages (font-bold → spec weights), `.claude/skills/frontend-design.md` |
| 6 | Security hardening | 2026-06-29 | `supabase/migrations/007_rls_hardening.sql` (RLS policies strengthened on all 20 tables), `app/api/ai/chat/route.ts` (HMAC-signed approval tokens with 5-min expiry, timing-safe comparison) |
| 7 | AI tools expansion to full CRUD + multimodal chat | 2026-06-30 | `lib/ai/tools.ts` (58 AUTO + 17 APPROVAL = 75 tools), `lib/ai/execute-tool.ts` (handlers for all new tools), `supabase/migrations/008_chat_attachments.sql` (chat-attachments bucket), `lib/types/database.ts` (ChatAttachment types), `app/api/ai/chat/route.ts` (image download + Gemini vision injection) |
| 8 | Habit UX overhaul + reminder_time | 2026-07-01 | `supabase/migrations/009_habit_reminder_time.sql` (adds `reminder_time` column), `lib/types/database.ts` (HabitRow updated), `app/(app)/wellness/page.tsx` (form overhaul, card marking, streak logic, sort by reminder_time) |
| 9 | Payment methods / wallets | 2026-07-01 | `supabase/migrations/010_payment_methods.sql`, `011_fix_payment_methods.sql`, `lib/types/database.ts` (PaymentMethodRow, TransactionRow with transfer/adjustment types + FK columns), `app/(app)/finance/` (wallet cards, live balance tracking) |
| 10 | Light-first orange design system | 2026-07-04 | `app/globals.css` (full token rewrite: brand/module/status/priority tokens, navy dark mode, `.card`/`.card-hover`, `brand-pulse`, graph-paper), `app/layout.tsx` (viewport theme colors), `app/(app)/layout.tsx` (graph-bg shell), `components/ui/` (button/card/input/textarea/badge/tabs/dialog/sheet — 4/8/12/16px radii, 1.5px borders, 44px buttons, bold CTAs), `components/layout/` (sidebar/topbar/bottom-nav), all 8 module pages + dashboard + login (slide-up/stagger/card-hover/mod-tint swaps, page-glow and glassmorphism removed), `components/assistant/` (card-style bubbles, orange recording pulse), `components/analytics/` (6 chart palettes), `.claude/skills/frontend-design/` (module token table, AI resolution, tokens.css Inter-only mono) |
| 11 | RISE bee logo rollout + icon pipeline | 2026-07-04 | `scripts/generate-icons.mjs` (sharp pipeline from `public/rise-ai.png` master), `public/` (icon-192/512, maskable pair, apple-touch-icon, rise-logo transparent mark), `app/icon.png` (favicon), `public/manifest.webmanifest` (orange theme, maskable entries), `public/sw.js` (rise-v4, fixed icon paths), `components/brand/rise-logo.tsx` (RiseLogo with mono/keepColor variants), sidebar/bottom-nav/nav-items/assistant/dashboard/settings (Sparkles → bee), `app/globals.css` (bee-float), lint warnings cleared |
| 13 | Task form v3: recurrence engine, rich popup, responsive modal | 2026-07-19 | `lib/recurrence.ts` (RRULE parser/formatter), `lib/tasks/validate.ts` (task validation), `components/productivity/RepeatEditor.tsx` (repeat picker), `components/productivity/DateTimePicker.tsx` (quick shortcuts), `components/productivity/task-popup.tsx` (RepeatEditor wired), `components/ui/responsive-modal.tsx`, `lib/hooks/use-is-desktop.ts`, `supabase/migrations/017_task_form_v3.sql` (task_labels table, tasks.reminders, tasks.description_rich) |
| 14 | Overview redesign: Today's Focus, minimal task card, quick-add FAB | 2026-07-21 | `components/dashboard/focus-tasks-section.tsx` (new; is_focus/focus_date, cap 3, auto-clears at midnight), `components/dashboard/quick-add-fab.tsx` (new; all-entity quick add, `?add=` intent), `components/productivity/task-card.tsx` (minimal: priority-colored check, green→red due date, no pill/star/menu), `components/productivity/task-popup.tsx` (star button → toggleFocus with today-only + max-3 guards), `components/dashboard/tasks-dashboard-section.tsx`, `lib/format.ts` (isPastDeadline), `app/(app)/page.tsx` (Focus → Habits → Tasks order + FAB), wellness/goals/finance/knowledge/crm pages (`?add=` handlers) |
| 15 | Projects module + task Area field | 2026-07-22 | `app/(app)/projects/page.tsx` (new; 8-category tabs, project grid, task drill-down per project), `components/layout/nav-items.ts` (Projects sidebar link), `components/layout/bottom-nav.tsx` (Projects BottomNav entry), `supabase/migrations/018_add_project_category.sql` (category on projects), `supabase/migrations/019_add_task_area.sql` (area on tasks), `lib/types/database.ts` (ProjectCategory union type, category on Project, area on Task), `components/productivity/task-popup.tsx` (Area select + filtered Project dropdown), `app/(app)/productivity/page.tsx` (project grid extracted) |
| 16 | Task UX overhaul | 2026-07-22 | `components/productivity/task-constants.ts` (P2 color #22C55E → #FF6535), `components/productivity/task-card.tsx` (subtask progress badge, clean binary check), `components/productivity/task-toolbar.tsx` (totalCount + onSelectAll props, colored priority dots), `components/productivity/task-popup.tsx` (async completeTask, min-h-[44px] footer, null-safe star guard), `components/productivity/DateTimePicker.tsx` (bg-card dark-mode fix, TimeInputs extracted to module level, dial/manual render gating), `app/(app)/productivity/page.tsx` (combined Sort+Group dropdown, orange-dot indicator, FAB hidden in bulk mode, grid-cols-2), `components/dashboard/focus-tasks-section.tsx` (Target → Star icon), `lib/hooks/use-tasks.ts` (error early-return prevents silent list wipe) |
| 17 | Task card area colors + attachment and deadline fixes | 2026-07-30 | `app/globals.css` (8 `--area-*` token pairs, light + dark), `lib/area-colors.ts` (new; `AREA_META` / `areaTint`, CSS-token only), `components/productivity/task-card.tsx` (area tint + area left border, `.card-hover`, one meta row with due date left and truncated project name right, 44px tap target), `lib/format.ts` (**fix:** `isPastDeadline` built an invalid Date from Postgres `HH:MM:SS`, so timed tasks never turned red; adds `truncateLabel`), `lib/task-attachments.ts` (new; **fix:** uploads stored `getPublicUrl()` links against a private bucket and never opened — now stores `storage_path`, signs at read time, recovers legacy keys from the dead URLs), `components/productivity/task-popup.tsx` (`AttachmentRow` with signed view + download URLs, sanitized object keys, closes on save), `app/(app)/productivity/page.tsx` + `app/(app)/projects/page.tsx` + `components/dashboard/{focus,tasks}-*-section.tsx` (`detailTask` snapshot replaces derived id lookup — stops the popup unmounting mid-save and re-opening on the next tab switch) |
| 19 | Security & correctness hardening | 2026-08-08 | `lib/ai/cron-auth.ts` (new; CRON_SECRET bearer only — the caller-controlled `x-vercel-cron` header is no longer accepted, and the route fails closed without a secret), `app/api/ai/daily-digest/route.ts` (auth before any service-role/Gemini work, GET handler removed), `lib/rate-limit.ts` (new; in-process sliding window on chat/upload/oauth-token/digest), `lib/ai/financial-safety.ts` (new; escalates `log_expense`/`log_income` to approval above AED 500 or on ambiguous input), `lib/ai/automation.ts` (**fix:** Dubai date came from `+4h` then host-local `format()`; **fix:** the digest note upserted on a non-existent constraint with a non-existent `source` column and an invalid `linked_to_type`, discarded the error and reported success — so it had never persisted), `lib/ai/execute-tool.ts` (**fix:** `get_analytics` filtered `habit_logs.date`, which does not exist — now `logged_date`, with query errors surfaced instead of reported as zeros; **fix:** `get_daily_briefing` matched a habit-id set against habit _names_, so every habit read as not-done; **fix:** `log_habit` upserted without `onConflict` and swallowed the resulting error; 9 unscoped queries now carry `user_id`; `isOwnedBy()` guards 5 foreign keys taken from tool input; paginated `list_*`), `lib/ai/tools.ts` (`delete_link`, `delete_focus_session`, `delete_habit_log` moved AUTO → APPROVAL, which also removes them from MCP), `app/api/ai/chat/route.ts` (14-branch ownership chain → `APPROVAL_RESOURCES` table, `jti` nonce + 2-min TTL, generic error + correlation id), `app/api/ai/upload/route.ts` (path-safe `session_id`, pre-read size check, object cleanup on failed extraction/transcription), `lib/ai/mcp-oauth.ts` (mcp-scope check, refresh-reuse family revocation), `supabase/migrations/020_storage_buckets_and_policies.sql` + `021_rls_and_function_hardening.sql` (bucket privacy; `SET search_path` and per-user ownership on the SECURITY DEFINER balance trigger; `TO authenticated` on `user_profile`/`categories`; pagination indexes), `app/(app)/assistant/page.tsx` (last 3 production `any` removed) |
| 18 | Motivational quotes rotator + performance hardening | 2026-08-01 | `components/dashboard/motivational-quote.tsx` (new; 78-quote Fisher-Yates shuffle, 5-min rotation, fade transition), `app/(app)/page.tsx` (quote inserted above Today's Focus; habit_logs query scoped to today only — 30× reduction), `next.config.ts` (staleTimes: dynamic 30s — fixes slow tab switching; removeConsole in prod), `lib/supabase/server.ts` (React.cache() wrapper — deduplicates cookie reads per request), `app/(app)/productivity/page.tsx` (removed tasks from focus-count effect deps — stops cascade query on every task mutation), `app/(app)/finance/page.tsx` (.limit(500) on transactions), `components/productivity/task-card.tsx` (React.memo), `lib/hooks/use-projects.ts` (Realtime postgres_changes subscription) |
| 20 | Soft delete + recycle bin (MCP delete capability) | 2026-08-11 | `supabase/migrations/022_soft_delete.sql` (`deleted_at` on 17 tables, partial live/dead indexes, **fix:** `update_payment_method_balance()` treated a soft delete as an ordinary UPDATE — reversing OLD then re-applying NEW to a net zero — so a deleted transaction kept counting toward the wallet balance; both halves are now gated on the row being live), `lib/ai/deletable.ts` (new; single registry of the 17 deletable entities, consumed by the handlers, the chat route's `APPROVAL_RESOURCES`, and the tests), `lib/ai/tools.ts` (new `REVERSIBLE_TOOLS` tier + `MCP_TOOL_SOURCE`; `list_deleted` / `restore_record` AUTO; `purge_record` / `bulk_delete_records` / `forget_user_fact` APPROVAL), `lib/ai/mcp.ts` (MCP surface = AUTO + REVERSIBLE, `APPROVAL_TOOLS` denied explicitly), `lib/ai/execute-tool.ts` (`softDeleteRecord` / `restoreRecord` / `detachChildren` / `describeRecord` replace 17 duplicated hard-delete handlers; 64 reads filter `deleted_at IS NULL`; upserts revive rather than write into hidden rows; `contacts!inner` join filter in `get_daily_briefing`), `app/api/ai/chat/route.ts` (`APPROVAL_RESOURCES` derived from the registry with a live/deleted state check; approval-tool list in the system prompt now generated instead of hand-listed), `lib/ai/automation.ts` + `supabase/functions/send-push/index.ts` (service-role paths bypass RLS, so both filter explicitly), `lib/hooks/use-tasks.ts` + `use-projects.ts` + all module pages (read filters), `lib/ai/__tests__/deletable.test.ts` (new; **fix:** `isDeletableEntity` used `in`, so `"toString"` passed the guard and resolved to a meta object with an undefined table) |
| 21 | WCAG AA contrast pass across the token system | 2026-08-13 | `app/globals.css` (new `--brand-action: #C2410C` for filled button/FAB surfaces — raw `--brand` at 2.93:1 with white text failed AA; `--brand-text` #D6450F→#CC4400; `--muted-foreground`/`--text-muted` alpha 0.50→0.62; `--color-success/warning/danger/info` darkened to clear AA on their own tint; `--color-p2` #22C55E→#CC4400 light, dark equivalent; `.stage-negotiation` hardcoded rgba → `--color-warning-tint`), `components/productivity/task-constants.ts` (**fix:** `PRIORITY_CONFIG.P2.color` disagreed with the `--color-p2` CSS var it also fed — task-popup.tsx and task-calendar.tsx rendered P2 green while task-card.tsx and task-toolbar.tsx rendered it orange, for the same task; unified), `components/productivity/task-calendar.tsx` (dropped a locally-duplicated `PRIORITY_DOT` map in favor of the shared one from task-constants.ts), 13 files across every module page + `quick-add-fab.tsx` + `DurationPicker.tsx` + `RepeatEditor.tsx` + `task-popup.tsx` (`bg-brand`→`bg-brand-action` on filled button/FAB surfaces; `text-brand`→`text-brand-text` on 7 foreground-text usages), `.claude/skills/frontend-design/` (SKILL.md, DESIGN_SYSTEM.md, AGENT_PROMPT.md, assets/tokens.css, references/{accessibility,aesthetics,components}.md — token tables and rule prose resynced to the corrected values) |
| 22 | AI tool expansion: task time/duration/format + cross-app gap closure | 2026-09-03 | `lib/ai/tools.ts` (task tools gain `due_time`/`estimated_time`/`recurrence`/`reminder`/`area`/`project_id`/`subtasks`; **fix:** dead `is_starred` param on `update_task` replaced with a working `is_focus` toggle; 7 new tools — `duplicate_task`, `reopen_milestone`, `update_habit_log`, `list_habit_logs` AUTO, `bulk_update_task_priority`, `create_transfer`, `create_adjustment` APPROVAL), `lib/ai/execute-tool.ts` (matching Zod schemas and handlers; `update_task`'s `is_focus` branch ports the UI's exact today/no-due-date + 3-per-day eligibility rule server-side; `create_transfer`/`create_adjustment` mirror the wallet UI's exact DB write shape; ownership guards added for every new foreign key — `project_id` on create_task, `goal_id` on milestones/projects, `contact_id` on interactions, `linked_to_id` on notes), `app/(app)/assistant/page.tsx` (`TOOL_LABELS` entries for the 3 new APPROVAL tools), `lib/ai/__tests__/tools.test.ts` + `lib/ai/__tests__/execute-tool.test.ts` (tier-count assertions updated, ~140 new test cases covering every new field and tool) |
| 24 | RISE brand identity implementation | 2026-09-15 | `components/brand/rise-logo.tsx` (raster `<Image>` → inline SVG carrying the supplied vector geometry verbatim; `mono`/`keepColor` filter hacks replaced by a `plate` variant — `mono`'s `brightness-0 invert` would flatten the two-tone mark to a white blob, and both props relied on Tailwind `dark:` utilities, which are media-query based here while the theme toggles a `.dark` class), `app/globals.css` (brand token family retuned to navy/gold across both themes — navy measures 1.2:1 on the `#0B1120` dark ground, so `--brand-action` lifts to `#2E5488` and `--brand`/`--brand-text` become the gold; new `--brand-accent`/`--brand-accent-tint`/`--brand-mark`; `.rise-mark__navy` dark treatment lightens only the navy leaf group to `#8FA8C8` at 7.0:1 while geometry and the golden leaf stay untouched; `.bottom-nav__fab` filled-brand circle → white plate with a gold active ring; `bee-float` → `logo-float`; card/nav-drawer hover edges and `brand-pulse` de-orange'd), supplied assets installed verbatim into `public/` + `app/favicon.ico` (6-size ico) with only the two maskable PWA tiles derived, `scripts/generate-icons.mjs` (rewritten to derive just those tiles; obsolete `public/rise-ai.png` master removed), `app/layout.tsx` (full icons declaration), `public/manifest.webmanifest` (`theme_color`), `public/sw.js` (`CACHE_NAME` v5→v6 — filenames are unchanged, so without the bump installed clients keep serving the precached previous mark), `components/ui/{button,badge}.tsx` + `components/layout/{sidebar,topbar,bottom-nav}.tsx` + `app/(auth)/login/page.tsx` + `app/(app)/assistant/page.tsx` + `app/api/oauth/authorize/route.ts` (hardcoded retired-brand orange → tokens), `components/productivity/DateTimePicker.tsx` (**fix:** used `--brand` as a filled surface under white text, against the token contract — in dark mode `--brand` is now the gold accent, where white text falls to 1.9:1; moved to `--brand-action`), `.gitignore` (**fix:** `.tmp.driveupload/` — extension-less Drive-sync binaries holding fragments of the project's own compiled CSS were scanned by Tailwind v4's automatic source detection, which mined garbage class candidates out of them and emitted CSS Turbopack refused to parse, 500-ing `next dev` while `next build` tolerated it), both skill trees resynced + a Logo section added to `brand-guidelines/SKILL.md` |
| 25 | Visual consistency across Home and Finance | 2026-09-20 | `.claude/skills/frontend-design/DESIGN_SYSTEM.md` (canonical navy/gold specification), `app/globals.css` (body token fix, typography, contrast and calmer surfaces), `components/layout/page-shell.tsx` (shared page/header), `app/(app)/page.tsx` (tasks first, compact habits), `components/finance/finance-navigation.tsx` (all seven views with regression tests), `app/(app)/finance/` (wallet and monthly layout, visible transaction type selector); 1041 tests across 37 files, 94.39% line coverage |
| 26 | Startup performance + Finance net worth | 2026-11-09 | `lib/supabase/jwks.ts` + `lib/supabase/current-user.ts` (new; `getClaims()` verifies the access token locally against a module-scope JWKS cache, replacing every `auth.getUser()` round trip in the proxy, the app layout and the shared hooks), `vercel.json` (functions pinned to `bom1` Mumbai, next to the Supabase project — they had defaulted to `iad1` Washington), `components/dashboard/today-data-provider.tsx` (new; one `useTasks`/`useProjects` instance for both dashboard sections instead of four duplicate queries and Realtime channels) + `app/(app)/loading.tsx` (new; dashboard skeleton streams immediately), `lib/finance/net-worth.ts` + `components/finance/net-worth-card.tsx` (new; Net worth = active wallets + owed to you − you owe, open debts only, shown as a total plus its three parts on the Finance Overview), `app/(app)/finance/` (equal wallet tiles, intrinsic columns from md, 44px wallet-list controls, wrapping rows, layout-matched skeleton), `lib/format.ts` (`formatAEDWrappable` — long amounts wrap between "AED" and the number); dead Tiptap, `@supabase/server` and `chrome-devtools-mcp` dependencies and the published `public/stitch/` design mockups removed; 1071 tests across 42 files, 94.56% line coverage |
| 27 | Finance Home and Money | 2026-11-18 | `lib/finance/month.ts`, `debts.ts`, `attention.ts`, `activity.ts` (new, pure and unit-tested: month summary and saving rate, budget bands, due/overdue rules, Needs attention ordering, day grouping), `components/finance/finance-home.tsx`, `activity-view.tsx`, `budgets-view.tsx`, `debts-view.tsx` (new), `components/finance/finance-navigation.tsx` (Home | Money and the four Money tabs on the shared Tabs primitive), `components/finance/net-worth-card.tsx` (green hero), `app/(app)/finance/page.tsx` (rewired; settled debts now loaded for the history list; every form and ConfirmDialog kept), `app/(app)/finance/wallet-card.tsx` (single actions menu), `app/(app)/finance/loading.tsx`, `app/globals.css` (`.finance-hero`, `.finance-bar`, `.finance-pill`, `--fill-warning`, `text-hero`) |
| 28 | Assistant reliability | 2026-11-19 | `app/api/ai/chat/route.ts` (**fix:** the follow-up turn read only text, so any tool call the model made after its first round — the `list_*` → act chain the system prompt and tool descriptions ask for — was silently dropped; now a bounded multi-round loop, `MAX_TOOL_ROUNDS` 4 with the 8-call budget counted across rounds; **fix:** the context query matched `status = inbox`, retired in migration 013, so overdue tasks never reached the assistant — now `due_date <= today`, overdue items labelled), `app/(app)/assistant/page.tsx` (**fix:** one approval slot, so with several gated calls in one message only the last survived — now a queue confirmed oldest first; **fix:** a failed approval was swallowed with `catch { // ignore }` — expired/used tokens, 401s and network errors now toast, and a 429 keeps the approval queued because its token is still unused; refused chat requests show a message instead of nothing; the server's gate `reason` is shown), `lib/ai/memory.ts` (**fix:** `compactMessages` stored the window's first 10 messages on every request past 20, writing duplicate and overlapping rows that crowded the 8 retrieval slots — now absolute-numbered blocks stored once each), `lib/ai/models.ts` (new; one `GEMINI_MODEL` for chat, digest and transcription with an env override), `lib/ai/chat-safety.ts` (`canRunToolRound`), `app/api/ai/chat/__tests__/route.test.ts` (new; first tests for the chat route — tool chaining, approvals, budgets, context, approval leg); 1134 tests across 50 files, 94.86% line coverage |
| 29 | Tool-result history, tool handler modules, server-loaded module pages | 2026-11-19 | `lib/ai/chat-history.ts` (new; **fix:** history carried only message text, so a list shown one turn earlier was gone by the next and "delete the second one" had no id — tool results are now summarized, stored with the message, and replayed for the last 5 assistant turns as untrusted content), `lib/ai/tool-handlers/` (new; the 3,303-line `execute-tool.ts` switch split into 12 domain modules plus `shared.ts`, `schemas.ts` and a `Map` registry in `index.ts` — case bodies moved verbatim, schemas co-located with the one module that uses them; `execute-tool.ts` is now a 40-line dispatcher, and `tool-handlers.test.ts` asserts registry/declaration parity and that `toString`-style names never resolve), `lib/data/` (new; `snapshot.ts` + per-module loaders shared by the server pages and the client refetch), all 9 client module pages (`page.tsx` → `<module>-view.tsx` named-export client view + an async server `page.tsx` that loads the first screen of data; a snapshot older than 15s — a Router Cache revisit — refetches, so `staleTimes` cannot show stale data), `lib/hooks/use-tasks.ts` · `use-projects.ts` · `use-payment-methods.ts` · `use-categories.ts` (optional snapshot, captured once at mount; `useTasks` uses it only for the first run of the view it was loaded for), `app/(app)/projects/loading.tsx` (new); 1209 tests across 54 files, 95.31% line coverage |
| 30 | Finance single page + four-way Add | 2026-11-20 | `components/finance/net-worth-card.tsx` (hero lists each active wallet with its exact balance, Total available, Owed to you / You owe tiles; the explanatory sum sentence removed; headline 24px on phones, 32px from md), `components/finance/finance-navigation.tsx` (Home | Money switch removed; Activity | Wallets | Budgets | Debts with icons and attention dots), `components/finance/finance-home.tsx` (FinanceHome removed; MonthCard / AttentionCard move into Activity; shared MonthSwitcher, also on Budgets), `app/(app)/finance/add-entry-dialog.tsx` (new; Expense | Income | Transfer | Debt), `transaction-form.tsx` (TransactionFields extracted; TransactionForm unchanged for edit and the dashboard quick-add), `transfer-form.tsx` (TransferFields with optional fee and a pays/receives summary), `debt-entry-fields.tsx` (new; lend / borrow and full or part repayments, optional wallet movement with rollback), `lib/finance/entries.ts` (new, pure and unit-tested), `app/globals.css` (`.finance-card`, `.finance-tile`), `components/finance/activity-view.tsx` (debt movements named, not "Balance adjusted"), **fix:** `app/(app)/analytics/page.tsx` counted every non-income row — transfers and adjustments — as an expense in the monthly and daily flow charts; **fix:** the dashboard's Today's Transactions showed every non-income row with a "−"; it now uses `signedAmount()` / `flowOf()` |
| 31 | Major categories, tidy-up and Finance colour pass | 2026-11-20 | `lib/finance/categories.ts` (new, pure and unit-tested: ten major expense and three income categories, name-based suggestions that never guess unknown names, tidy-up plan, budget suggestions from the average of tracked months in a 4-month window, rounded up to 50), `lib/data/tidy-categories.ts` (new; idempotent writer — add majors, re-label transactions keeping the old name as the description, set budgets, retire folded budgets, remove old category rows), `components/finance/tidy-categories-dialog.tsx` (new; two steps and a ConfirmDialog), `lib/hooks/use-categories.ts` (majors first in their set order), `lib/finance/entries.ts` (a transfer fee is now a "Fees & Charges" expense), `components/finance/finance-navigation.tsx` (Activity / Wallet / Budget / Debt, one colour each), `app/globals.css` (`.finance-tab`, `.finance-month`, `.finance-action`, `.finance-row`, `.finance-tidy`) |
| 32 | Budgets as settings | 2026-11-20 | `lib/finance/budgets.ts` (new, pure and unit-tested: standing budgets — one per category, latest set wins; month/quarter/year bounds; spending matched in any case; summary with per-day allowance; spending without a budget; settings rows and the create/update/remove plan), `lib/data/budgets.ts` (new; writes the settings, removals are soft deletes), `components/finance/budget-settings-dialog.tsx` (new), `components/finance/budgets-view.tsx` (summary card, clearer rows, Edit budgets), `app/(app)/finance/finance-view.tsx` (single-budget form and the category tidy-up removed), **fix:** `lib/data/finance.ts`, `lib/ai/tool-handlers/insights.ts` and `app/(app)/analytics/page.tsx` dropped every budget once its month ended, so budgets had to be re-created monthly; **fix:** budget spending was matched case-sensitively, so "Personal care" spending never counted toward a "Personal Care" budget |
| 33 | Home rebuild | 2026-11-25 | `app/(app)/page.tsx` (now a loader: habits→30-day logs, goals by nearest target date, follow-ups, tasks + projects snapshots, `loadHomeMoney`) + `app/(app)/home-view.tsx` (new: greeting, daily quote, Tasks / Habits / Net worth tiles, Focus + Tasks | Habits + Needs attention, Touch Base | Goals, AI strip), `lib/data/home.ts` (new: net worth and needs attention from only the rows they need, spending paged), `lib/wellness/streak.ts` (new; **fix:** dashboard streaks always read 0 after the habit-log query was cut to today only), `lib/home.ts` (new: Overdue / Due today split, last-contact and goal-target labels), `components/dashboard/` (live Tasks tile, grouped Today's Tasks, Needs attention card, one quote per Dubai day without emoji); Today's Transactions and the Overdue tile removed; 1338 tests across 64 files, 95.78% line coverage |
| 34 | Home visual polish | 2026-11-25 | `app/globals.css` (new "Home accents": `.tone-*` module tones, `.home-card` / `.home-stat` accent rule + tint wash + tone border and shadow, `.home-quote` gold-to-navy wash with one sheen, `.home-cta`, `.habit-mark--done/--skip`, `.home-avatar`, `.home-prompt`, `.home-fab`, `.nav-active`; progress bars grow in), `components/dashboard/stat-card.tsx` (tone chip, coloured value, hover lift), `components/layout/sidebar.tsx` + `nav-items.ts` (module-coloured icons, navy gradient active pill with a gold marker), Home sections and `home-view.tsx` (tone classes), `.claude/skills/frontend-design/DESIGN_SYSTEM.md` (Home accents documented) |
| 35 | Module page accents | 2026-11-25 | `app/globals.css` (new "Module page accents": `.module-tone` scopes the Home accent rule, tint wash and tone shadow to each page's top-level cards, tone hover glow on `.card-hover`, tone progress bars that grow in; rows with their own left edge keep it; adds `.tone-knowledge` / `.tone-info`), module roots in `productivity-view.tsx`, `projects-view.tsx`, `finance-view.tsx`, `wellness-view.tsx`, `goals-view.tsx`, `crm-view.tsx`, `knowledge-view.tsx`, `settings-view.tsx` and per-section tones in `analytics/page.tsx`; old one-off Goals / Wellness / Knowledge edges replaced; `DESIGN_SYSTEM.md` documents it |
| 36 | Task card and Tasks page fixes | 2026-12-18 | `components/productivity/task-card.tsx` (no created-date fallback on undated tasks; Done tasks show "Done <day>" and the check reopens instead of re-completing; bulk-mode tap selects; overdue named for screen readers; grid meta stacks instead of overlapping; 44px tap area), `app/(app)/productivity/productivity-view.tsx` (per-tab Sort/Group choices with a "(default)" marker, labelled Sort button with a changed-count badge, chips clear to each tab's default, Reset; grouped sections; overdue count on Today; per-tab empty states; bulk delete behind `ConfirmDialog`; errors toasted; Add button and toolbar clear the bottom nav and safe area), `components/productivity/task-toolbar.tsx` (two-row mobile toolbar, labelled 44px buttons, no Complete on Done), `components/productivity/task-calendar.tsx` (reopen), `lib/tasks/view-options.ts` (new: tab config, sort, group, overdue count), `lib/hooks/use-task-view-options.ts` (new: sort/group remembered per tab in localStorage), `lib/format.ts` (`formatRelativeDate` uses the Dubai day); no data or schema changes; 1472 tests, 96.17% line coverage |
| 37 | Undo on complete, layout per tab, Done paging | 2026-12-18 | `lib/tasks/complete-with-undo.ts` (new: one completion path with a 6 s toast and a 44px Undo that puts each task back to its earlier status, single or bulk; failures toasted), `lib/hooks/use-tasks.ts` (`restoreTasks()` one UPDATE per earlier status; Done tab loads 50 at a time with `loadMore()`/`hasMore`, a late page for another tab is dropped), `lib/data/tasks.ts` (`loadCompletedTasks()`: newest `completed_at` first, limit + 1), `lib/tasks/view-options.ts` + `lib/hooks/use-task-view-options.ts` (list / grid / calendar remembered per tab; older saved choices keep working; Reset keeps the layout), `app/(app)/productivity/productivity-view.tsx` (Undo on single, bulk and calendar complete; focus progress recounts after complete and undo; "Load more" on Done), Undo also on Home Focus and Tasks, `projects-view.tsx` and `task-popup.tsx` (popup stays open if completing fails); no data or schema changes; 1497 tests, 96.27% line coverage |
| 38 | Phone reminders at the exact time | 2026-12-26 | `lib/push/` (new: due rules, queries, claim-and-send, scheduler token, browser side), `app/api/push/dispatch` + `status` + `test` (new) and `subscribe` (per-device types), `supabase/migrations/20261226090000_exact_time_reminders.sql` (new types, `push_dispatch_state`, Vault token, pg_cron job every minute; unschedules `send-push`), `public/sw.js` (shows the real title and time, sounds each time, opens the item; `rise-v7`), `public/badge-96.png` (new status-bar icon), `components/settings/notification-settings.tsx` + `components/ui/switch.tsx` (new: switches per kind, test, scheduler state, tone and pop-up steps for the phone), `components/pwa/push-sync.tsx` (new: re-registers the device on each visit), `lib/sign-out.ts` (new: signing out stops reminders on every device), `?task=<id>` and `?view=debts` links; **fix:** saving a task moved its reminder four hours earlier, and reminders the AI set without an offset were four hours late (`lib/format.ts`, `task-popup.tsx`, `lib/ai/tool-handlers/schemas.ts`); 1679 tests, 96.76% line coverage |
| 39 | Repeating tasks repeat | 2026-12-26 | `lib/tasks/completion.ts` (new: `completeTasks()` / `restoreTasks()`, one path for the app and the assistant; the next occurrence is a new row with an id derived from the finished one, so completing twice adds one), `lib/recurrence.ts` (`nextOccurrence()`; the 31st and 29 February return after shorter months; `isSupportedRule()`), `lib/tasks/complete-with-undo.ts` (the toast names the next date), `lib/hooks/use-tasks.ts` (a late answer for another project is dropped), `lib/ai/tool-handlers/tasks.ts` (all four ways to complete; bulk reports the real count; unsupported rules are refused with the reason), `components/productivity/task-popup.tsx` (completing saves open changes first; a second tap is ignored; a failed reopen is reported), `RepeatEditor.tsx` (says the next one is added); **fix:** a repeating task never came back after it was completed, and tasks the assistant set to done had no completion time; no schema changes; 1755 tests, 97.25% line coverage |
| 40 | Reminders offered on the phone itself | 2026-12-26 | `components/dashboard/reminder-prompt.tsx` (new: on an Android phone where reminders are off or blocked, Home turns them on in one tap and sends a test, or says how to unblock them), `components/settings/phone-setup.tsx` (moved out of `notification-settings.tsx`; new guide for when nothing appears), `lib/push/send.ts` (a device registered under an older VAPID key is dropped instead of retried every minute; failures keep the push service's own words), `app/api/push/test` (a device called gone is asked once more before it is removed); **fix:** a phone where nobody had opened Settings got no reminders and nothing said so; no schema changes; 1779 tests, 97.28% line coverage |
| 41 | Daily digest only when asked | 2026-12-26 | `lib/ai/tool-handlers/insights.ts` (`get_daily_briefing` also returns tasks finished today, tasks due tomorrow and money in and out today; the most important tasks survive its limits; a habit done on an unscheduled day counts; a failed read fails the call instead of showing an empty day), `app/api/ai/chat/route.ts` (how to write a digest when the user asks); **removed at the user's request:** the nightly Vercel cron, `app/api/ai/daily-digest`, `lib/ai/automation.ts`, `lib/ai/cron-auth.ts` and `CRON_SECRET` in the Next.js app (the cron sent GET to a POST-only route, so no digest was ever saved); no schema changes; 1756 tests, 97.24% line coverage |
| 42 | Days start at midnight in Dubai | 2026-12-26 | `lib/format.ts` (new `dubaiDayStart()`; `formatDate`/`formatTime`/`formatDateTime` show stored moments in Dubai time on the server too), `lib/data/tasks.ts` (Today's Focus count), `app/(app)/analytics/page.tsx` (finished tasks, focus time and notes per Dubai day; the page's own "today"), `components/analytics/tasks-charts.tsx` (DD/MM labels no longer read as month/day; theme colours that draw), `lib/home.ts` (`touchBaseFilter()`), `lib/ai/tool-handlers/` (focus sessions without an offset are Dubai time; deleted sessions named in Dubai time); no schema changes; 1765 tests, 97.25% line coverage |
| 43 | Due-date order and bulk edits | 2026-12-28 | `lib/tasks/view-options.ts` (every tab starts sorted by due date and not grouped; Done runs latest first; choices saved before this change are reset once, layouts kept), `lib/tasks/bulk-edit.ts` (new: due-date changes move each reminder by the same number of days; reminders before each task's own due time; moving to a project takes on its area), `components/productivity/task-toolbar.tsx` (Complete or Reopen, Priority, Date, Reminder, Project and Delete; edits keep the selection), `lib/hooks/use-task-selection.ts` + `components/productivity/select-toggle.tsx` (new: shared selection mode), `lib/hooks/use-tasks.ts` (`bulkUpdate()` replaces `bulkUpdatePriority()`), `task-calendar.tsx` (cards can be selected), `app/(app)/projects/projects-view.tsx` (due-date order and selection inside a project; **fix:** a button nested in each project card broke hydration and left a dead "Add project" button on the page), `scripts/block-destructive.sh` (**fix:** the safety hook was not executable and never read the command); no schema changes; 1790 tests, 97.45% line coverage |
| 44 | Visual refresh | 2026-12-29 | `app/globals.css` (canvas, radii, shadows, `--fill-*`, tones, popup and list motion; the coloured rule on cards is now a corner glow), `components/ui/{icon-tile,launch-tile,row-menu-trigger,empty-state,fab,color-swatches,toaster}.tsx` (new shared pieces) and every primitive beside them, `components/layout/nav-items.ts` (one list for the sidebar, phone bar and More; More is marked on its own pages), `components/productivity/{picker-overlay,date-field}.tsx` (new: pickers open above dialogs and Escape closes only the picker), every module view and loading screen. Fixed on the way: ⋮ menus and delete buttons that only showed on hover, raw stored values in select fields, the Assistant's message box under the phone bar, near-black borders on project columns, and delete texts that said "permanently" for records that go to the recycle bin; no schema changes; 1797 tests, 97.45% line coverage |
| 45 | Home: animated quote, matching tiles, one-line Focus | 2026-12-30 | `components/dashboard/motivational-quote.tsx` (no quotation mark; a navy panel where the words rise in one after another, CSS only, one sentence for screen readers), `components/dashboard/stat-card.tsx` + `tasks-stat-card.tsx` (every tile has the same icon, label, figure and caption; the habits bar and the AED prefix are gone; Tasks reads "Due today" and says "All clear" only at zero), `components/dashboard/focus-tasks-section.tsx` (one line while no focus task is chosen; the task popup stays open when the last one is unfocused), `app/(app)/home-view.tsx` + `app/globals.css` (one figure size for the three tiles), `app/(app)/loading.tsx`; no schema change |
| 46 | Home: light rotating quote, small figure tiles, net worth dropdown | 2026-12-30 | `lib/quotes.ts` (new: 35 kept lines with their main points marked, a new one every 15 minutes in a shuffled order worked out from the clock, each line once per round), `components/dashboard/motivational-quote.tsx` (light two-colour panel, Lora 600, highlighted main points; changes by itself and catches up after the phone sleeps), `components/dashboard/money-dropdown.tsx` (new: net worth bar that opens to wallets and available cash, money lent, money borrowed, and the total), `components/dashboard/stat-card.tsx` + `task-stat-cards.tsx` (icon and label on one line, figure only, one background colour each; Tasks as done/total, new All tasks tile in place of Net worth), `lib/hooks/use-task-counts.ts` + `loadTaskCounts()` in `lib/data/tasks.ts`, `lib/data/home.ts` (wallet list and open debts); no schema change |
| 47 | Recycle bin, search, live sync and hardening | 2027-01-01 | `app/(app)/settings/recycle-bin/` (new: find, restore, delete for good, empty), `components/search/` + `lib/data/search.ts` (new: Ctrl/Cmd + K or the search button finds records, opens pages and starts quick actions; results open through `?task=`-style links), `lib/hooks/use-live-refresh.ts` (new), `lib/ai/tool-routing.ts` (new: 68–81% fewer tool definitions on a turn about one area), `supabase/migrations/20270101090000_wallet_category_bin_and_live_sync.sql`, `lib/assistant/` + `components/assistant/` (the 1,556-line chat view split; **fix:** switching chats while an answer was arriving could save it over the other chat; Stop now stops further actions), goals, CRM, knowledge, wellness, projects and tasks views split into dialogs loaded on demand, `proxy.ts` + `lib/csp.ts` (a script nonce per request replaces `unsafe-inline`), `lib/data/all-rows.ts` (**fix:** Analytics stopped at 1,000 rows), `lib/data/home.ts` (**fix:** a failed read on Home looked like an empty list), `focus-timer-dialog.tsx` (logs the minutes really spent), `log_habit` (asks when several habits match); 2080 tests, 99.19% line coverage |
