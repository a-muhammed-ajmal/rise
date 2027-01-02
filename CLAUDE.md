# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> SPEC.md owns **what is built** and architectural constraints. This file owns **how to build it** — conventions, patterns, and quality gates.

## Overview

RISE is a single-user personal AI operating system that consolidates task management, finance tracking, habit logging, goal setting, CRM, and a knowledge base into one application. It utilizes an integrated Gemini-powered assistant (Google Gemini 3.5 Flash-Lite) capable of executing verified, state-changing operations across the system.

## Objectives

- **Zero Regressions:** Ensure all 8 core functional modules render and operate error-free across updates.
- **Architectural Parity:** Extend or remediate capabilities matching localized component and hook implementation styles.
- **Testing Standard:** Maintain ≥ 85% Vitest line coverage strictly inside `lib/**` paths (excluding `lib/types/`). Current: 2093 tests, 99.20% lines — target met.
- **Authorization Verification:** Enforce explicit confirmation dialog gates for destructive AI assistant operations—never bypass `APPROVAL_TOOLS`.

## Tech Stack & Core Constraints

- **Core Architecture:** Next.js 16.5.1 (App Router) · TypeScript Strict · Tailwind CSS v4 · shadcn/ui (`@base-ui/react`) · Supabase (Postgres + pgvector + RLS) · Google Gemini 3.5 Flash-Lite via `@google/genai` (SSE streaming + function calling) · Vitest + Testing Library · Playwright · Vercel.
- **AI SDKs — Gemini only, and it must stay that way.** `@google/genai` drives
  the chat assistant and audio transcription. **Do not swap either of them to
  another provider.** Cost is the binding constraint: this is a
  free-tier project and the Anthropic API bills per token with no free
  allowance. Three further things are load-bearing in chat specifically: the 98
  tool schemas are `@google/genai` `FunctionDeclaration`s, `lib/ai/mcp-schema.ts`
  converts that exact shape into JSON Schema for the MCP `tools/list`, and chat
  resends its tool definitions on every request (`tool-routing.ts` keeps them few).
  `@anthropic-ai/sdk` was removed from `package.json`. A digest-on-Claude
  version was built and reverted in 7d4687d — the
  API account has no credit balance, so it failed closed. Do not reintroduce it
  without an explicit decision to start paying for API usage.
  The MCP server endpoint (`/api/mcp`) uses `mcp-handler` + `@modelcontextprotocol/sdk`.
- **State Management:** Zustand v5 with `persist` middleware. Not React context, not useState for cross-component state.
- **Middleware Infrastructure:** Routing rules live exclusively within `proxy.ts` (Next.js 16 naming — equivalent to `middleware.ts` in older versions). It calls `updateSession()` from `lib/supabase/middleware.ts`, which is where the `ALLOWED_USER_EMAIL` restriction and token refresh logic actually live.
- **Component Paradigm:** Prioritize React Server Components (RSC) for initial page layouts and base data extraction. Restrict `'use client'` tags to low-level leaf components requiring stateful client operations or interface triggers.
- **Data Flow & Hooks:** Business transactions route through isolated hooks (e.g., `use-tasks.ts`), consuming the client-side Supabase browser instantiation. All tables map strictly to Row-Level Security profiles checking `user_id = auth.uid()`.
- **System Presentation Standards:** Enforce values using `lib/format.ts`. Currency: AED (`Intl.NumberFormat('en-AE', { currency: 'AED' })`). Dates: DD/MM/YYYY formatters. Time: 12-hour presentation. Timezone: Asia/Dubai, UTC+4, no DST.

## Commands

```bash
npm run dev           # Dev server (Turbopack execution)
npm run build         # Production optimization compilation
npm run lint          # ESLint — must produce 0 errors AND 0 warnings to pass /verify
npm run test          # Single Vitest test execution run
npm run test:watch    # Active Vitest watching engine state
npm run test:coverage # Full coverage calculation metrics inside lib/**

npx vitest run lib/ai/__tests__/execute-tool.test.ts   # Execute isolated test targets
```

## Code Conventions & Standards

- **Module Exports:** Enforce named exports for all UI components, custom hooks, and layout utilities.
- **TypeScript Integrity:** Strict mode is enforced. Do not introduce type assertions (`as CustomType`) or utilize the `any` type keyword under any condition.
- **Error Remediation:** Use structured try/catch blocks within async handlers. Client interfaces should surface issues through standard functional toast alerts, while server logic throws contextual errors avoiding internal variable exposures.
- **Commits:** Use `bead: [name]` format (e.g., `bead: add-habit-streak`). Run `/verify` before committing.

## Design System Rules

The canonical visual specification is `.claude/skills/frontend-design/DESIGN_SYSTEM.md`; `app/globals.css` owns runtime values. The `frontend-design` skill applies this specification to all UI work:

- **Tailwind v4:** No `tailwind.config.ts`. All design tokens live in the `@theme {}` block in CSS.
- **Single breakpoint:** Only `md` (768px). Never use `sm`, `lg`, `xl`, or `2xl` breakpoints.
- **Conditional classes:** Use `cn()` (= `twMerge(clsx(...))`) for all conditional class merging.
- **Dynamic colors:** Use `style={{ color: varValue }}` for computed/dynamic colors. Never use arbitrary Tailwind `bg-[${color}]`. Write tokens as `var(--x)`, never `hsl(var(--x))`: they hold hex/rgba values, so the `hsl()` form draws nothing.
- **Typography:** Inter only. Max Tailwind weight class is `font-semibold` (600). `font-bold` (700) and `font-extrabold` (800) are banned; all heading tokens also stop at 600.
- **Brand colors:** Deep Navy `#0C2443` is the brand — fills, text and accents alike (white text on it is AAA 15.6:1, and it is AAA 15.6:1 as text on white). Golden Yellow `#FDB304` is `--brand-accent`: highlights, active/selected indicators and small emphasis only — never a large background, and never text on white (1.8:1). In dark mode navy cannot carry the brand (1.2:1 on `#0B1120`), so `--brand-action` lifts to `#2E5488` and `--brand`/`--brand-text` become the golden yellow.
- **Module identity colors:** Use CSS variables `--mod-tasks`, `--mod-wellness`, `--mod-goals`, `--mod-finance`, `--mod-crm` for small identity icons, labels and tints. Prefer neutral outer card borders. Never use raw Tailwind color utilities for module-specific identity.
- **Graph-paper background:** The app shell and login carry `.graph-bg` (light) or `.graph-bg-dark` (dark), with no additional grids inside cards — navy grid on light, golden grid on dark, 40px background-size, on `--surface-canvas` with two faint corner lights.
- **Shared pieces first:** `IconTile` for any icon on a coloured square, `RowMenuTrigger` for ⋮ menus (always visible), `EmptyState`, `Fab`, `DateField`, `ColorSwatches`, and `DialogHeader icon tone`. Pickers open through `PickerOverlay`. Do not hand-build these in a page.
- **Solid fills:** white icons and labels go on `--fill-*` / `--tone-fill`, never on `--mod-*`, which turns pastel in dark mode.
- **Glassmorphism:** Glass effect only on structural chrome (sidebar, modals, topbar). Never on content cards.
- **Dialogs:** `window.confirm` is banned. Use `<ConfirmDialog>` for all confirmation flows.
- **Animations:** Use `.slide-up .stagger-N` for section entrance animations (stagger-1 through stagger-4). Page modules use `animate-rise-in stagger-1` on the heading.
- **BottomNav:** Maximum 5 items (mobile). Adding a 6th requires replacing an existing item.
- **Update pattern:** `updateProject(id, { field: value })` — never `updateProject({ ...project, changes })`.

## Security & Architectural Guardrails

- **Database Schemas:** Do not alter contents inside `supabase/migrations/`. Schema evolutions are append-only and executed via the Supabase Dashboard SQL Command Editor interface.
- **Credential Protection:** Secrets (`GEMINI_API_KEY`, `VOYAGE_API_KEY`, `VAPID_PRIVATE_KEY`, `APPROVAL_HMAC_SECRET`, `MCP_OAUTH_CLIENT_SECRET`, and `SUPABASE_SERVICE_ROLE_KEY`) are server-only dependencies. Never expose or reference them inside Client Components.
- **Agent Interferences:** Destructive AI tool actions must generate an intermediate client approval state (`ConfirmDialog`) before triggering engine executors in `execute-tool.ts`.

## AI Tool System

The tool system has **three** tiers defined in `lib/ai/tools.ts`:

- **AUTO_TOOLS:** All non-destructive CRUD, plus the read-only/undo half of the recycle bin (`list_deleted`, `restore_record`). Executed directly in the SSE route.
- **REVERSIBLE_TOOLS:** The 19 `delete_*` tools. These are soft deletes — they stamp `deleted_at` and can be undone with `restore_record`.
- **APPROVAL_TOOLS:** Irreversible or bulk operations only (`purge_record`, `bulk_delete_records`, `forget_user_fact`, `bulk_complete_tasks`, `bulk_update_task_priority`, `update_transaction`, `update_debt`, `create_transfer`, `create_adjustment`).

Both REVERSIBLE and APPROVAL are gated by HMAC-signed approval token in
`app/api/ai/chat/route.ts` — `APPROVAL_TOOL_NAMES` is the union of the two, and
**the gate lives in the route, not in `execute-tool.ts`**. `executeTool()` runs
unconditionally when called.

**What separates the tiers is MCP reach, not the in-app gate.** A soft delete
prompts via `ConfirmDialog` in the app but is exposed over MCP, where there is no
confirmation UI — the safety property there is "nothing is permanent" rather than
"the user was asked". `MCP_TOOLS` derives from `MCP_TOOL_SOURCE`
(`AUTO_TOOLS + REVERSIBLE_TOOLS`), and `APPROVAL_TOOLS` is denied twice: absent
from the source, and named explicitly in `MCP_DENIED_NAMES`.

**Tier rule:** anything that destroys data for good, or acts on many rows at once,
is APPROVAL. `lib/ai/__tests__/tools.test.ts` asserts that no `delete_*`, `bulk_*`
or `purge_*` tool appears in `AUTO_TOOLS`, that `REVERSIBLE_TOOLS` contains nothing
irreversible, that every irreversible tool requires an explicit `confirm` flag, and
that every delete reachable over MCP is paired with an exposed `restore_record`.

**Adding a new delete tool:** add it to `REVERSIBLE_TOOLS`, add its entity to
`DELETABLE` and its name to `DELETE_TOOL_TARGETS` in `lib/ai/deletable.ts`, and add
a handler to its domain module in `lib/ai/tool-handlers/` that delegates to
`softDeleteRecord()`. The chat route's
`APPROVAL_RESOURCES` and the ownership preflight derive from the registry
automatically — there is no second list to update.

**Non-obvious tier assignments:**

- `update_transaction`, `update_debt` → APPROVAL (financial edits are high-risk)
- `bulk_complete_tasks` → APPROVAL
- `delete_*` → REVERSIBLE, **not** APPROVAL (they soft-delete, so they are safe on MCP)
- `restore_record`, `list_deleted` → AUTO (undoing and reading are not destructive)
- `log_expense`, `log_income` → AUTO, but the chat route escalates them to the
  same signed-approval flow when the amount exceeds `MATERIAL_AMOUNT_AED` (500)
  or the payload is ambiguous. The predicate lives in `lib/ai/financial-safety.ts`,
  **not** in the tier arrays.
- `create_transfer`, `create_adjustment` → APPROVAL unconditionally, **not**
  routed through `financial-safety.ts`'s amount-based gate. Unlike `log_expense`/
  `log_income` (high-frequency, gated only above AED 500), a wallet-to-wallet
  transfer or a manual balance override is a deliberate, comparatively rare edit —
  same risk class as `update_transaction`/`update_debt`, so it stays APPROVAL at
  any amount rather than adding a second escalation path.
- `bulk_update_task_priority` → APPROVAL, same "acts on many rows at once" rule
  as `bulk_complete_tasks`.

**Approval token:** HMAC-signed, user-bound, `jti` nonce, 2-minute expiry, and
database-enforced single use across all serving instances. Ownership of the referenced row is verified *before*
the confirmation prompt is shown, via the `APPROVAL_RESOURCES` lookup table in
`app/api/ai/chat/route.ts` — add an entry there when adding an APPROVAL tool.

**Tool routing:** `lib/ai/tool-routing.ts` sends a chat turn only the tools of the areas it is
about, plus a small core; no match sends all. A new tool must be listed there under its area
(`tool-routing.test.ts` fails otherwise). Routing never decides what is allowed.

**When adding a new APPROVAL tool:** The `FunctionDeclaration` must include a human-readable `*_title`, `*_name`, or `*_summary` field alongside the UUID — this text is what `ConfirmDialog` displays to the user.

**Tool schema format:** Uses `@google/genai` `FunctionDeclaration` with `Type.STRING` / `Type.OBJECT` / `Type.NUMBER` enum values. Not OpenAI function call format, not Anthropic tool format.

**MCP endpoint** (`/api/mcp`): Defaults to read-only list/get/search/recall tools. Reversible writes require explicit `MCP_ENABLE_WRITES=true`; irreversible, bulk, financial, and WhatsApp-reminder tools are never reachable via MCP. Auth accepts the static `MCP_ACCESS_TOKEN` (Claude Code) **or** OAuth 2.1. OAuth codes/tokens are stored hashed, authorization codes and refresh tokens are atomically single-use/rotated, and access is audience-bound (RFC 8707). Every call is rate-limited and audit-logged.

**Service-role isolation:** the MCP path injects a service-role client, which bypasses
RLS entirely. Every query in the tool handlers (`lib/ai/tool-handlers/`) must therefore carry `.eq("user_id", userId)`
itself, and every foreign key taken from tool input must pass `isOwnedBy()` before it is
written (`goal_id`, `contact_id`, `task_id`, `project_id`, `payment_method_id`). RLS is a
backstop here, not the boundary.

**Soft delete (migrations 022 and 20270101090000):** 19 tables carry `deleted_at timestamptz`. The registry
in `lib/ai/deletable.ts` is the single source of truth for which entities are deletable,
their table, and the column echoed back in responses.

- **Every read must carry `.is("deleted_at", null)`.** This is not enforced by RLS —
  folding it into the SELECT policies would make the recycle bin unreadable and would
  not cover the service-role paths anyway. `execute-tool.test.ts` asserts the filter on
  `list_*`, `get_daily_briefing`, `get_analytics` and `search_data`; a missing one makes
  deleted records reappear.
- **Wallets and categories are the exception:** their reads use `liveRows()` in code, so the app
  works before migration 20270101090000 is run, and old transactions keep the name of a deleted
  wallet (`walletNames` from `use-payment-methods.ts`).
- **A soft delete is an `UPDATE`, so `ON DELETE SET NULL` never fires.** `detachChildren()`
  unlinks `tasks.project_id`, `projects.goal_id` and `focus_sessions.task_id` in
  application code. Children with a NOT NULL FK (`milestones`, `habit_logs`,
  `interactions`) are deliberately left alone — history outlives its parent.
- **A soft-deleted row still occupies its unique-index slot.** `log_habit`
  (`habit_id, logged_date`) and `create_journal_entry` (`user_id, date`) pass
  `deleted_at: null` in their upsert payloads so a rewrite revives the row instead of
  writing into a hidden one.
- **`update_payment_method_balance()` is soft-delete aware.** Both halves are gated on
  the row being live; without that a soft-deleted transaction would keep counting toward
  the wallet balance, because the UPDATE branch reverses OLD then re-applies NEW to a
  net zero.
- `lib/push/load-due.ts` runs with the service role from a scheduled job, so it
  filters `user_id` and `deleted_at` by hand like every other service-role path.

**Push reminders (migration 20261226090000):** pg_cron calls `POST /api/push/dispatch`
once a minute. The route finds what is due (`lib/push/`), claims it, and sends an
encrypted Web Push with the real title and time. Rules for anything touching it:

- **Claim before sending.** `dispatch.ts` inserts a `pending` row into
  `push_notification_log` first; its unique index makes the claim atomic, and a
  `23505` means another run has it. `dedup_key` is the exact instant the reminder is
  for, so moving a task to a new time fires again. Only a `failed` claim, or a
  `pending` one older than two minutes, may be taken over.
- **`dueWindow()` looks back 15 minutes** so a missed run catches up. Items created
  after their own time are skipped, and a device never gets what was due before it
  was turned on.
- **Never send a `Topic` header.** An offline phone keeps only four topics and FCM drops
  the rest, although they are logged as sent. The notification `tag` does the replacing.
- **A 404/410 deletes the device's row, and the browser does not notice.** `register()` in
  `client.ts` asks with `onlyIfKnown`; a 404 answer makes it subscribe again.
- **A 403 has two meanings, told apart only by Google's wording** (`send.ts`). "do not
  correspond to the credentials used to create the subscriptions" means the device
  registered under an older VAPID key: it is dropped like a 410. "invalid JWT provided"
  means this server is misconfigured, and must never delete a device.
- **A 201 means Google took the message, not that the phone showed it.** Google keeps
  accepting for a while after a phone unsubscribes. Only the user can confirm a delivery.
- **Every phone has to be turned on by itself.** `ReminderPrompt` on Home says so on an
  Android phone where reminders are off or blocked; without it that phone is silent with
  no sign of why.
- **The route's only credential is a token kept in Supabase Vault**, checked against
  the hash in `push_dispatch_state`. It is exempt from the session check in
  `lib/supabase/middleware.ts` by exact path; do not widen that match.
- **The tone and the pop-up belong to the phone.** Android keeps them on the installed
  app's "General" channel, and no web API can read, set or open them. The app can only
  explain where they are (`phone-setup.tsx`). Do not add a tone picker.
- `supabase/functions/send-push/` is the old hourly sender. The migration unschedules
  it; scheduling it again would send habits and follow-ups twice.

**Reminder times are Dubai wall-clock times.** Go through `dubaiInstant()`,
`toDubaiDateTime()` and `reminderToISO()` in `lib/format.ts`. Slicing an ISO string
reads UTC: that bug moved a task's reminder four hours earlier on every save. AI input
without an offset is read as Dubai time (`reminderDatetime` and `sessionDatetime` in `schemas.ts`).

**WhatsApp reminders (migration 023):** `supabase/functions/send-whatsapp/`
delivers habit nudges, CRM follow-ups and task-due reminders hourly over the Meta
Cloud API. Two rules govern anything touching it:

- **Every send is claimed before it is sent.** The function inserts a `pending`
  row into `whatsapp_log` first; the unique index on
  `(user_id, reminder_type, coalesce(entity_id, sentinel), dedup_key)` makes that
  atomic, and a `23505` means the window is already taken so the send is skipped.
  This is what stops an hourly cron re-sending the same task-due reminder 24
  times. Never bypass the claim to "just send" — and never widen `dedup_key`
  without deciding what the new repeat interval should be.
- **Meta fails silently.** A template mismatch returns `200` with the message
  dropped. Treat a clean run with zero deliveries as unproven, and check
  `whatsapp_log.status` / `list_whatsapp_reminders` rather than the HTTP result.

**A day starts at midnight in Dubai.** To compare a timestamptz column with a
date, use `dubaiDayStart(date)`; a bare date or `${date}T00:00:00` is midnight
UTC, 4:00 AM in Dubai. To put a stored moment on a day, use
`toDubaiISODate(new Date(value))`, never `value.slice(0, 10)`. `formatDate`,
`formatTime` and `formatDateTime` show stored moments in Dubai time by themselves.

**Edge functions must compute Dubai time themselves.** They are deployed
separately and cannot import `lib/format.ts`, so `todayISO()` and its
`toDubaiISODate()` helper are unavailable. Writing `new Date().getUTCHours()` or
`toISOString().slice(0, 10)` there is wrong twice over: reminder times are
entered in Dubai local time (UTC+4), and between 20:00 and 24:00 UTC the UTC
date is already the previous day in Dubai. Both `send-whatsapp` and `send-push` shift by a
fixed `DUBAI_OFFSET_MS` before reading either. `send-push` carried both bugs
until migration 023 landed and fired habit reminders four hours late; do not
reintroduce the pattern in a new function.

**Voyage embeddings are asymmetric.** `embedText()` takes an `inputType` —
stored memories are embedded as `"document"`, search queries as `"query"`.
Embedding a query as a document measurably degrades retrieval, which is what
`retrieveMemories()` did before it passed the argument explicitly.

**Pagination:** the paginated `list_*` tools fetch `limit + 1` rows via `.range()` and
report `offset` for the next page in the result message, so a truncated list is never
mistaken for a complete one. Helpers: `pageOf` / `pagedResult` / `rangeFor`.

**Non-obvious behaviors in the tool handlers (`lib/ai/tool-handlers/`):**

- `log_habit`: Uses fuzzy `ilike` name match, not ID lookup. The exact name wins; with several matches and no exact one it asks which habit was meant. Upserts on `(habit_id, logged_date)`; accepts an optional `logged_date` (backdating), `note`, and `completed: false` for logging an explicit miss.
- `get_daily_briefing`: Also the source of the daily digest, which is written **only when the user asks**. The nightly Vercel cron, its route and `CRON_SECRET` in the Next app were removed at the user's request; do not bring a scheduled digest back. Any failed read fails the whole call, so "nothing finished today" is never a hidden error.
- `create_journal_entry`: Upserts on `(user_id, date)` — one entry per day. Calling it twice on the same date updates, never duplicates.
- `remember_user_fact`: Writes to both `user_profile.facts` (JSONB column, drives profile context) AND `ai_memory` vector store via `storeMemory()` (drives semantic `recall_memories()`).
- `recall_memories`: Merges `user_profile.facts` (all entries returned with `similarity: 1`, highest priority) and semantic `ai_memory` vector results — profile facts always rank first regardless of actual relevance.
- `update_task`'s `is_focus` param ports the UI's exact Today's Focus rule server-side (`task-popup.tsx`'s `handleToggleFocus`): turning it on is rejected if the task's effective `due_date` is in the future, or if 3 tasks are already focused today (`is_focus=true AND focus_date=today`); turning it off is unconditional. The dead `is_starred` param was removed from the schema — the DB column and `use-tasks.ts` sort still reference it, but nothing in the UI sets it.
- **Completing a task goes through `completeTasks()` in `lib/tasks/completion.ts`, never through a bare `status: "done"` update** — `complete_task`, `bulk_complete_tasks`, `update_task` and `create_task` with `status: "done"`, and every screen. It sets `completed_at` and adds the next occurrence of a repeating task. Undo and Reopen go through `restoreTasks()`. The rules:
  - Each occurrence is its own row, so the finished one keeps its place on the Done tab. The next row's id is a UUIDv5 of the finished task's id (`nextTaskId()`), which is what stops two devices from adding two.
  - The next row is saved *before* the task is marked done, and stays if that second step fails: a lost answer looks like a failure, and removing it could end the series without a word.
  - Undo takes the next row back only while `updated_at = created_at`, i.e. nobody has changed it. An edited or finished one stays.
  - Completing again replaces a taken-back row with a fresh one. That is the one real `DELETE` on `tasks` outside `purge_record`, limited to that id, in the recycle bin and not done.
  - Overdue occurrences are skipped and count toward `COUNT`.
  - Every occurrence points at the same attached files. A file may go only after its task is gone and no other task uses it (`removeTaskFiles()` in `lib/data/recycle-bin.ts`).
- Recurrence rules from the assistant must pass `isSupportedRule()`: `parseRule()` drops parts it does not know (`BYDAY=1MO`, `BYSETPOS`), so such a rule would repeat on the wrong days. `BYMONTHDAY` is written by `nextOccurrence()` only, to return to the 31st after a shorter month.
- `duplicate_task`: copies due date/time, project, area, priority, labels and estimated time; resets `status` (done→todo), `recurrence`, `reminder`, `is_focus`/`focus_date`, and `subtasks` on the copy.
- `update_habit_log` is the only handler that branches on a Postgres error code: a `23505` on a `logged_date` move (colliding with another live log for the same habit/day) returns a friendly message instead of the generic `dbErr()`.
- `create_transfer`/`create_adjustment` insert into `transactions` with the exact shape the wallet UI already writes (`transfer-form.tsx`, `use-payment-methods.ts`'s `adjustBalance`) — `type: "transfer"` moves a positive `amount` between two owned `payment_methods` (self-transfer rejected by a zod `.refine()`); `type: "adjustment"` writes a signed delta with a required `reason` as `description`.

**`executeTool` contract:** Always returns `{ success: boolean; message: string; data?: unknown }`. It resolves the caller once — the cookie client's `getUser()` (returning "Not authenticated" with no user) or an injected `ToolContext` — then looks the handler up in `TOOL_HANDLERS` (a `Map`, so prototype names such as `toString` are unknown tools) and calls it with `{ input, supabase, userId, today }`. Every query filters by `user_id`. `lib/ai/__tests__/tool-handlers.test.ts` fails if a declared tool has no handler or a handler has no declaration.

**Tool results in history:** every `tool_result` carries a compact `context` (`summarizeToolResult()` in `lib/ai/chat-history.ts`); the client stores it with the message and the route replays it for the last 5 assistant turns as `<untrusted-tool-results>`. It is database content — never an instruction channel.

## Testing Patterns

All `execute-tool` tests live in `lib/ai/__tests__/execute-tool.test.ts` and use:

```ts
// Chainable Supabase mock factory — use this, not raw vi.fn() per method
const createMockQuery = (data, error = null) => {
  const q: any = {}
  ;['select','insert','update','delete','eq','neq','ilike','order','limit','range','upsert'].forEach(m => { q[m] = vi.fn(() => q) })
  q.single = vi.fn(() => Promise.resolve({ data, error }))
  q.maybeSingle = vi.fn(() => Promise.resolve({ data, error }))
  // For queries that don't call .single(), patch .then:
  Object.defineProperty(q, 'then', { get: () => Promise.resolve({ data, error }).then.bind(Promise.resolve({ data, error })) })
  return q
}
```

Route queries to specific tables: `mock.from = vi.fn((table) => queries[table] ?? defaultQuery)`.

Freeze time in `beforeEach`: `vi.setSystemTime(new Date("2026-06-23T12:00:00Z"))` for deterministic date-dependent behavior.

Each tool requires: happy path + not-authenticated + supabase-error + edge cases.

**Coverage lesson:** Expanding `execute-tool.ts` (adding tools) without a matching test bead caused coverage to drop from 97% → 48%. Every tool addition must be paired with tests in the same commit.

## Available Skills & Commands

**Skills** (in `.claude/skills/`):

- `frontend-design` — full design system, token system, component patterns
- `db-schema` — RLS-first migration design (RLS + policies in the same migration file)
- `git-commit` — bead commit format with locked git identity
- `security-audit` — security review patterns

**Commands** (in `.claude/commands/`):

- `/verify` — runs test:coverage (≥85% lib/**), lint (0 errors + 0 warnings), build (exit 0). All three must pass.
- `/review` — code quality review
- `/add-tool` — TDD-first recipe: write tests first, add FunctionDeclaration to tools.ts, add the schema and handler to the tool's domain module in `lib/ai/tool-handlers/`
- `/new-module` — scaffold recipe: page.tsx → Sidebar link → BottomNav link → database.ts types → spec.md update

## Complete File Structure

```text
app/
  (auth)/                   Login page routes and Google OAuth handler pipelines
  (app)/                    Authenticated core workspace shell (layout.tsx handles auth protection)
                            Each module: page.tsx is an async server component that loads the first
                            screen of data (lib/data/) and renders <module>-view.tsx, the client view.
                            A snapshot older than 15s (a Router Cache revisit) refetches on mount.
                            A view's dialogs are their own files, loaded on demand: XDialog holds the frame,
                            the form inside mounts with it and takes its first values from props (no reset effects)
    page.tsx                Home loader (async RSC, 7 parallel reads: habits→logs, goals, follow-ups,
                            tasks + projects snapshots, task counts, loadHomeMoney) → home-view.tsx renders it:
                            greeting, 15-minute quote, Tasks / Habits / All tasks tiles, net worth dropdown, Focus + Tasks |
                            Habits + Needs attention, Touch Base | Goals, AI strip
    productivity/           Task orchestration and project boards
    finance/                Income, expense, transfer and adjustment ledgers; wallet/payment method balance tracking (Strict AED).
                            The Add button opens add-entry-dialog.tsx: Expense | Income | Transfer (optional fee) | Debt
                            debt-entry-fields.tsx is the only debt form (wallet optional): the Debt tab's "Add a debt"
                            and "Record repayment" open the same dialog; EditDebtDialog reuses it and never moves a wallet
    wellness/               Habit tracker with reminder_time scheduling, done/not-done marking, streak logic
    goals/                  Strategic goal tracking and milestone matrices
    crm/                    Contact lifecycle managers and interaction logs
    knowledge/              Notes (plain-text Textarea), document metadata and links
    assistant/              Gemini AI chat view utilizing SSE streaming interfaces
    analytics/              Cross-modular reporting graphics powered by Recharts
    settings/               User localization preferences and application controls;
                            recycle-bin/ finds, restores, deletes for good and empties
    projects/               Projects workspace with 8 fixed category tabs, project grid, and task drill-down
  api/ai/chat/              SSE chat route — approval gate (HMAC token), tool dispatch, Gemini streaming
  api/[transport]/          Remote MCP endpoint (/api/mcp) — static-token OR OAuth 2.1 auth; read-only by default
  api/oauth/                OAuth 2.1 authorization server (authorize + token) for the claude.ai web / Desktop connector
  .well-known/oauth-*/      OAuth discovery metadata (RFC 9728 protected-resource, RFC 8414 authorization-server)
  api/push/                 Web Push: subscribe, unsubscribe, vapid-public-key, test (this device), status (is the
                            scheduler running) and dispatch (called every minute by pg_cron; Vault token, no session)
  api/profile/avatar/       Profile photo upload — service-role write, creates the public `avatars` bucket if missing
  auth/callback/            OAuth verification interchange and session validation routes

components/
  assistant/                Chat pieces: markdown-message.tsx (react-markdown + remark-gfm, raw HTML dropped),
                            audio-recorder.tsx, attachment-chip.tsx, message-list, chat-composer,
                            chat-history-sheet, approval-banner; the chat's state lives in lib/assistant/
  brand/                    RiseLogo — the only place the three-leaf mark is rendered; inline SVG,
                            `plate` variant for dark surfaces. Never hardcode the mark elsewhere.
  ui/                       Core design architecture primitive assets (@base-ui/react), plus icon-tile, launch-tile,
                            row-menu-trigger, empty-state, fab, color-swatches, text-links, toaster and
                            wheel-picker (the turning numbers for a time or a duration)
  layout/                   Universal frame shells: Sidebar (Desktop), BottomNav (Mobile, max 5 items), Topbar;
                            page-sync.tsx keeps Home and Analytics current and names what failed to load
  search/                   Ctrl/Cmd + K: search-launcher.tsx (button and shortcut) loads command-palette.tsx when opened
  analytics/                Isolated Recharts rendering structures per module
  finance/                  One page: net worth hero (wallet list, total available, owed each way),
                            then Activity | Wallet | Budget | Debt tabs (one colour each); no Home | Money switch;
                            budget-settings-dialog.tsx edits every standing budget in one place
  productivity/             Task entry forms and visualization cards; picker-overlay.tsx shows every date, duration and
                            repeat picker above a dialog, date-field.tsx is the form field that opens the date picker
  pwa/                      Service Worker setup toasts, caching, and installation components;
                            push-sync.tsx re-registers this device for reminders on each visit
  settings/                 notification-settings.tsx — reminder switches per device, test, scheduler state;
                            phone-setup.tsx — the phone guides (tone, pop-up, nothing appears, late)
  dashboard/                Home's cards; money-dropdown.tsx is the net worth bar that opens to wallets and debts;
                            reminder-prompt.tsx turns reminders on for an Android phone in one tap

lib/
  ai/
    tools.ts                AUTO_TOOLS + REVERSIBLE_TOOLS + APPROVAL_TOOLS + ALL_TOOLS
                            + APPROVAL_TOOL_NAMES (chat gate) + MCP_TOOL_SOURCE (MCP surface)
    deletable.ts            DELETABLE registry (19 soft-deletable entities) + DELETE_TOOL_TARGETS
    execute-tool.ts         executeTool(name, input, ctx?) — resolves the caller, dispatches via TOOL_HANDLERS
    tool-handlers/          One module per domain (tasks, projects, goals, wellness, finance, crm,
                            knowledge, reflection, insights, personal-memory, recycle-bin, whatsapp):
                            input schemas + a `{ tool_name: handler }` map. index.ts builds the Map
                            registry; shared.ts holds ToolResult/ToolEnv, ownership checks,
                            pagination and softDeleteRecord / restoreRecord / detachChildren;
                            schemas.ts holds the zod primitives used by more than one module
    tool-routing.ts         routeAreas() / toolsForAreas() — which tools a chat turn gets; load_more_tools adds an area
    approval-target.ts      The stored name of the record an approval is about, so the card never trusts the model's text
    chat-history.ts         summarizeToolResult() / buildToolHistoryContext() — tool results replayed into history
    memory.ts               Voyage AI (1024-dim pgvector) tracking logic with keyword fallback
    models.ts               GEMINI_MODEL — the one Gemini model id (chat, transcription); env override; geminiModelLabel() names it in Settings
    mcp.ts                  MCP registry (read-only by default; optional reversible writes), auth guard, service-role ToolContext
    mcp-schema.ts           Gemini FunctionDeclaration → JSON Schema converter for MCP tools/list
    upload-helpers.ts       File upload parsing and text/audio extraction for chat attachments;
                            .xlsx via read-excel-file (exceljs was dropped: its archiver/unzipper/glob tree failed npm audit)
    conversation-title.ts   conversationTitle() — history-list title from a saved chat's first user message
  assistant/                The chat without its screen: chat-store.ts (one store per tab; send, stop, approve, switch, save),
                            stream.ts (SSE reader), messages.ts (stored shapes), approval-details.ts
  records/                  label.ts / icon.ts — name and icon of any record, for the recycle bin and search
  csp.ts                    contentSecurityPolicy() — proxy.ts adds a nonce per request. Pages must render per request
                            to carry it (a static page's scripts would be blocked); never add 'unsafe-inline' back
  search-links.ts           hitHref() — where a search result opens (?task=, ?goal=, …); use-link-param.ts reads it
  data/
    all-rows.ts             allRows() — pages through a list; the API returns 1,000 rows at most, without saying so
    live-rows.ts            liveRows() — drops deleted wallets and categories in code
    recycle-bin.ts · search.ts · conversations.ts
                            Recycle bin, global search, saved chats
    snapshot.ts             ServerSnapshot { data, loadedAt } + takeSnapshot() / isFreshSnapshot() (15s)
    budgets.ts              saveBudgetChanges() — writes Budget settings; new budgets are monthly, removals are soft deletes
    finance.ts · tasks.ts · modules.ts
                            Initial-data loaders, one per module page. Shared by the server page and
                            the client view's refetch, so both run the same queries; they throw on error
    home.ts                 loadHomeHabits() / loadHomeGoals() / loadHomeFollowUps(), and loadHomeMoney() — Home's Net worth dropdown and Needs attention card: active wallets,
                            open debts, standing budgets and only the expenses inside their periods (paged)
  hooks/
    use-live-refresh.ts     useLiveRefresh(tables, refresh) — the only Realtime subscription; every view uses it
    use-link-param.ts       useLinkParam() / useLinkedRecord() — opens the record named in the address, once
    use-chat-attachments.ts Files for the next chat message: photos are shrunk, 4 MB at most (Vercel's request limit)
    use-tasks.ts            Task CRUD, kept current by use-live-refresh; DB sort: starred → due_date → due_time NULLS LAST → created_at.
                            Optional server snapshot — used for the first run of its own view only.
                            Done tab pages 50 at a time (loadMore / hasMore); restoreTasks() backs Undo;
                            bulkUpdate() saves the changes built by lib/tasks/bulk-edit.ts
    use-task-counts.ts      Figures for Home's Tasks (done / total) and All tasks tiles; recounted whenever the live list changes,
                            all three together, so the tile never shows a half-updated number
    use-task-selection.ts   Selection mode for a task list (Tasks page and inside a project): ticked ids, select all, exit
    use-projects.ts         Project CRUD, kept current by use-live-refresh; optional server snapshot
    use-push-subscription.ts Reminder state of this device: permission, on/off, chosen types, test
    use-payment-methods.ts  Wallet balance state and CRUD operations; optional server snapshot
    use-is-desktop.ts       Returns true when viewport ≥ 768px (md breakpoint); SSR-safe
    use-categories.ts       Finance category state and CRUD; optional server snapshot; majors first (sortCategories)
    use-theme.tsx           Dark/light mode toggle; persists to localStorage
    use-task-view-options.ts Tasks page sort + group + layout (list / grid / calendar) per tab (Today / All / Done);
                            persists to localStorage, ignores a stored choice the tab does not offer; Reset keeps the layout.
                            Changing a default? Raise VIEW_OPTIONS_VERSION, or old saves keep the old default
  supabase/
    client.ts               Client-side client initializations for browser interactions
    server.ts               Server-side isolated client handlers
    middleware.ts           Session lifecycle handlers, ALLOWED_USER_EMAIL enforcement, token refresh
    jwks.ts                 Process-wide JWKS cache (10-min TTL, single-flight) passed to getClaims()
    current-user.ts         currentUserId() — user id from the locally verified token; no auth.getUser() hop
    admin.ts                getServiceRoleClient() — cached service-role client for server routes (bypasses RLS: scope by hand)
  push/
    types.ts                Reminder types, payload shape, isPushServiceEndpoint() (https + known push hosts only)
    reminders.ts            Pure rules: dueWindow(), task / habit / follow-up / debt reminders and their wording
    load-due.ts             loadDueReminders() — the queries; one module failing does not silence the others
    dispatch.ts             dispatchDueReminders() — claim, send, record, drop dead devices
    send.ts                 sendPush() via `web-push` (high urgency, 6 h TTL); getVapidDetails()
    scheduler.ts            Scheduler token check + heartbeat, schedulerStatus()
    client.ts               Browser side: enable, disable, pausePush() (sign-out), syncPush(), sendTestPush();
                            whether Home may offer reminders (hidden by "No thanks", cleared on turning on)
    permission.ts           watchPermission() — phone settings can change the answer at any time, and an
                            installed app may learn its own only after the page has loaded
  finance/
    net-worth.ts            summarizeNetWorth() — active wallets + owed to you − you owe (open debts only)
    month.ts                summarizeMonth() / savingRate() / spentByCategory() / budgetLevel() — 75% and 100% bands
    debts.ts                isOverdue() / isDueSoon() (7 days) / dueLabel() / sortByDueDate() — Dubai date strings
    attention.ts            needsAttention() — overdue debts → over budgets → due soon → budgets at 75–100%
    activity.ts             groupByDay() / dayLabel() / signedAmount() for the Activity list
    entries.ts              Add-dialog rows: buildTransferRows() (transfer + optional "Fees & Charges" expense, one INSERT),
                            planRepayment() / debtMovementRow() (signed "Debt" adjustment when a wallet is chosen)
    categories.ts           MAJOR_CATEGORIES (10 expense, 3 income, in display order), normalizeLabel(), sortCategories() (use-categories)
    budgets.ts              Budgets are settings: standingBudgets() (one per category, latest wins — period dates never expire one),
                            budgetLines() / summarizeBudgets() / unbudgetedSpend(), planBudgetChanges() for Budget settings
  types/
    database.ts             Single Source of Truth — 33 Supabase tables with Row/Insert/Update types
  format.ts                 System formatting scripts (Strict AED, DD/MM/YYYY, 12h) + formatAEDWrappable, formatAmount, isPastDeadline, truncateLabel,
                            dubaiInstant, toDubaiDateTime, reminderToISO
  sign-out.ts               signOut() — the only sign-out path: stops reminders on every device, then ends every session
  quotes.ts                 Home's motivation lines (main points in *asterisks*) and quoteForSlot(): a new line every 15 minutes,
                            shuffled from the clock alone, each line once per round
  home.ts                   Home helpers: splitTodayTasks() (Overdue / Due today), lastContactLabel(), touchBaseFilter(), goalTargetLabel()
  tasks/bulk-edit.ts        What a bulk edit writes: changeDueDate() (reminders move with their task), remindBeforeDue(),
                            moveToProject(); the toolbar is components/productivity/task-toolbar.tsx
  tasks/view-options.ts     Tasks page: TAB_VIEW_CONFIG (sorts/groups each tab offers + defaults: due date, no group),
                            sortTasks() (due date runs latest first on Done),
                            groupTasks() (fixed section order, Dubai dates), countOverdue(), parseViewOptions()
  tasks/completion.ts       completeTasks() / restoreTasks() — the only way to complete, undo or reopen a task;
                            adds and takes back the next occurrence of a repeating one. Shared by app and assistant
  tasks/complete-with-undo.ts completeWithUndo() — every "mark complete" (Tasks, Home, Projects, popup): 6 s toast with
                            the next date of a repeating task and an Undo that restores each task's earlier status;
                            statusBeforeComplete()
  wellness/streak.ts        habitStreak() — consecutive completed scheduled days back from yesterday, Dubai dates;
                            used by Home and the Wellness page, which both load STREAK_WINDOW_DAYS (30) of logs,
                            so a longer streak reads "30+"
  contact-links.ts          linksInText() — web links written in contact notes and task descriptions, named WhatsApp / LinkedIn / Gmail / host;
                            components/ui/text-links.tsx shows them as buttons. No column stores them: the text is the source
  avatar.ts                 Profile photo rules (types, 5 MB, isOwnAvatarPath, fitWithin) shared with the `avatars` bucket + avatarUploadErrorMessage()
  avatar-image.ts           shrinkAvatar() — browser-side 512 px JPEG before upload (GIF passes through)
  avatar-storage.ts         ensureAvatarBucket() — /api/profile/avatar creates/fixes the public bucket itself, so no policies are needed
  area-colors.ts            AREA_META / AREA_LIST / areaTint() — life-area colors as --area-* CSS tokens
  recurrence.ts             RRULE subset: parseRule() / formatRule(), nextOccurrence() (next date + remaining rule),
                            isSupportedRule() for new rules, describeRecurrence()
  task-attachments.ts       Private-bucket attachment helpers: attachmentPath() recovers legacy object keys
  utils.ts                  cn() utility (twMerge + clsx) and general class utilities

supabase/migrations/        29 append-only migrations (001–023 plus timestamped ones; the latest gives wallets and categories a recycle bin and turns on live sync)
supabase/config.toml        Only `[db.migrations] enabled = false`: the GitHub integration must never run migrations,
                            because they are applied by hand in the SQL editor (history never matches the files)
supabase/functions/
  send-push/                Retired hourly push sender, replaced by /api/push/dispatch; do not schedule it
  send-whatsapp/            Deno edge function — WhatsApp Cloud API reminders (hourly cron)
proxy.ts                    Next.js 16 middleware entry point — calls lib/supabase/middleware.ts
public/rise-logo.svg        Brand vector — source of truth for logo geometry and colours
public/icon-*.png           Supplied app/PWA rasters (192/512/1024 + apple-touch); only the two
                            maskable tiles are derived, by scripts/generate-icons.mjs, which also
                            writes badge-96.png (the white status-bar icon Android needs)
app/favicon.ico             Supplied 6-size favicon (16/32/48/64/128/256)
public/sw.js                Service worker: static-shell caching only; private routes and APIs stay network-only.
                            Shows push reminders and opens their page when tapped.
                            Bump CACHE_NAME whenever an icon changes — the filenames are stable, so
                            installed clients otherwise keep serving the precached previous mark.

.claude/
  skills/                   frontend-design, db-schema, git-commit, security-audit
  commands/                 /verify, /review, /add-tool, /new-module
  settings.json             Permissions, hooks, and model configuration
.mcp.json                   Registers the Supabase MCP for Claude Code; the RISE MCP connector is added client-side in Claude, not committed here
```
