# RISE — Personal AI OS

> A single-user personal operating system that replaces Todoist, a finance app, a habit tracker, a journal, a CRM, and a knowledge base — unified in one web app, powered by an AI assistant that can actually *do* things.

**Live:** [rise.muhammedajmal.com](https://rise.muhammedajmal.com) · [rise-aid-plug.vercel.app](https://rise-aid-plug.vercel.app)

---

## What is RISE?

RISE is a personal productivity OS built for a single user. Instead of juggling five apps, everything lives in one place — tasks, money, habits, goals, relationships, notes — and a Gemini-powered AI assistant can read all of it and take real actions on your behalf.

The AI isn't just a chatbot. It can create a task, log an expense, mark a habit done, update a goal, search your notes, generate a daily digest, and more — with a three-tier safety system: routine actions execute automatically, deletes remain recoverable, and irreversible or bulk actions require explicit approval.

---

## Modules

| Module | What it does |
| --- | --- |
| **Dashboard** | Daily overview — tasks due, habits to log, goal progress, and recent transactions at a glance |
| **Productivity** | Tasks with priority, due dates, repeats, subtasks, tags, attachments. Filter tabs (Today / All / Done), sort, group, and list / grid / calendar views |
| **Projects** | Dedicated workspace with 8 fixed category tabs (personal, professional, financial, wellness, relationship, vision, legal, default); project cards per category; task drill-down per project; Area field on tasks filters the project dropdown |
| **Finance** | AED income/expense/transfer ledger with category budgets, debt tracking, live wallet balances, and a net-worth summary (wallets + owed to you − you owe) |
| **Wellness** | Habit tracker with daily/weekly schedules, reminder times, streak logic, and 30-day progress view |
| **Goals** | Goal cards with % progress slider, milestone tracking, and journal entries with mood/energy ratings |
| **CRM** | Contacts with pipeline stages, deal values, interaction logs (call/email/meeting), and follow-up tracking |
| **Knowledge** | Plain-text notes, document metadata, and links — all searchable by the AI |
| **AI Assistant** | Gemini 3.5 Flash-Lite chat with SSE streaming, pgvector memory, file/image uploads, and 91 executable tools |
| **Analytics** | Recharts dashboards aggregating cross-module data — finance has Monthly / Daily view toggle |

---

## AI Tool System

The assistant runs 91 tools across every module — split into three tiers:

**AUTO_TOOLS (65)** — execute immediately without user confirmation:

| Group | Tools |
| --- | --- |
| Tasks | `create_task` · `list_tasks` · `update_task` · `complete_task` · `duplicate_task` |
| Projects | `list_projects` · `create_project` · `update_project` |
| Goals | `list_goals` · `create_goal` · `update_goal` · `complete_goal` |
| Milestones | `list_milestones` · `create_milestone` · `update_milestone` · `complete_milestone` · `reopen_milestone` |
| Habits | `create_habit` · `list_habits` · `log_habit` · `update_habit` · `update_habit_log` · `list_habit_logs` |
| Finance | `log_expense` · `log_income` · `list_transactions` · `list_payment_methods` |
| Budgets | `list_budgets` · `create_budget` · `update_budget` |
| Debts | `list_debts` · `create_debt` |
| Contacts | `list_contacts` · `add_contact` · `update_contact` |
| Interactions | `list_interactions` · `create_interaction` · `update_interaction` |
| Notes | `add_note` · `list_notes` · `update_note` |
| Documents | `list_documents` · `create_document` · `update_document` |
| Links | `list_links` · `create_link` · `update_link` |
| Journal | `list_journal_entries` · `create_journal_entry` · `update_journal_entry` |
| Reviews | `list_reviews` · `create_review` · `update_review` |
| Focus Sessions | `list_focus_sessions` · `create_focus_session` · `update_focus_session` |
| Memory | `remember_user_fact` · `recall_memories` |
| Analytics | `get_daily_briefing` · `get_analytics` · `search_data` |
| WhatsApp | `set_whatsapp_reminders` · `list_whatsapp_reminders` |
| Recycle bin | `list_deleted` · `restore_record` |

**REVERSIBLE_TOOLS (17)** — soft deletes. Confirmed in the app chat, but exposed over MCP because every one of them can be undone with `restore_record`:

`delete_task` · `delete_project` · `delete_goal` · `delete_milestone` · `delete_habit` · `delete_habit_log` · `delete_transaction` · `delete_budget` · `delete_debt` · `delete_contact` · `delete_interaction` · `delete_note` · `delete_document` · `delete_link` · `delete_journal_entry` · `delete_review` · `delete_focus_session`

**APPROVAL_TOOLS (9)** — stream pauses, a confirmation banner appears, user approves before execution:

`purge_record` · `bulk_delete_records` · `forget_user_fact` · `bulk_complete_tasks` · `bulk_update_task_priority` · `update_transaction` · `update_debt` · `create_transfer` · `create_adjustment`

The tiers split on **MCP reach, not the in-app gate** — REVERSIBLE and APPROVAL both prompt via `ConfirmDialog` in chat. What separates them is that a soft delete is recoverable, which is what makes it safe on a transport with no confirmation UI. Everything irreversible stays in APPROVAL and is never reachable over MCP.

`log_expense` and `log_income` are AUTO, but the chat route escalates them to the same signed-approval flow when the amount exceeds AED 500 or the payload is ambiguous — see `lib/ai/financial-safety.ts`.

---

## AI Daily Digest

At **11:59 PM Dubai time** every day, a Vercel cron job fires `POST /api/ai/daily-digest`. The route:

1. Fetches the day's completed tasks, habit logs, transactions, pending tasks, and active goals via the Supabase service-role client
2. Calls Gemini 3.5 Flash-Lite to generate a structured markdown digest (wins, finance, goals pulse, upcoming tasks, one insight)
3. Saves the result as a note tagged `daily-digest` in the Knowledge module (inserted, or updated in place if the day's digest already exists)

`CRON_SECRET` is required — the route authenticates on `Authorization: Bearer $CRON_SECRET` only, and returns `503` when the secret is missing. The `x-vercel-cron` header is never accepted as proof of a cron run: it is caller-controlled, so trusting it would let anyone trigger service-role reads and Gemini spend.

---

## Phone Reminders

RISE sends a notification to every device where reminders are on. Each phone is
turned on by itself: Home offers it in one tap on an Android phone where reminders are
off, and **Settings → Notifications** has the switches and a test.

| Reminder | When |
| --- | --- |
| Task | At its due time, and at any reminder set on it; 8:00 AM when it has only a date |
| Habit | At its reminder time unless already logged; 8:00 AM when it has none |
| Follow-up, debt | 8:00 AM on the day |

**How it runs.** pg_cron calls `POST /api/push/dispatch` every minute with a token
kept in Supabase Vault. The route claims each reminder in `push_notification_log`
before sending, so overlapping runs never send twice, and looks back 15 minutes so
a missed run catches up. Migration `20261226090000` sets all of this up; until it is
applied, Settings says that reminders are not being sent. The app sends the
messages itself, so `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
`VAPID_SUBJECT` belong in Vercel. The older hourly edge function
(`supabase/functions/send-push/`) is retired; the migration removes its schedule.

**Tone and pop-up.** Android keeps both per installed app and gives web apps no way
to change them. Install RISE from Chrome, then in the phone's settings open
**Notifications → App notifications → RISE → General**, turn on the pop-up and pick
any tone under **Sound**. Settings in RISE has the steps for Samsung and other phones.

```sql
-- Is it running? last_run_at should be under a minute old.
select last_run_at from push_dispatch_state;
-- What was sent? "sent" means Google accepted it, not that the phone showed it.
select reminder_type, dedup_key, status, error from push_notification_log order by sent_at desc limit 20;
-- Pause everything; run the migration again to resume.
select cron.unschedule('rise-push-dispatch');
```

## WhatsApp Reminders

An hourly Supabase Edge Function (`supabase/functions/send-whatsapp/`) delivers
habit nudges, CRM follow-ups and task-due reminders over the Meta WhatsApp Cloud
API. Configure recipients from chat with `set_whatsapp_reminders`; inspect
delivery with `list_whatsapp_reminders`.

**Business-initiated messages require an approved template.** A reminder is
business-initiated by definition, so this needs a Meta developer account, a
WhatsApp Business Account, a permanent system-user token
(`whatsapp_business_messaging` + `whatsapp_business_management` +
`business_management`) and an approved template with exactly one body variable.
Meta answers `200` and silently drops a message whose template does not match,
which is why every attempt is recorded in `whatsapp_log`.

**Idempotency.** The function runs hourly, but a task due today matches on every
run. Before calling Meta it claims a slot in `whatsapp_log`, guarded by a unique
index on `(user_id, reminder_type, coalesce(entity_id, sentinel), dedup_key)`.
A `23505` means the reminder already went out for that window, so it is skipped.
Without the claim you would get the same reminder 24 times a day.

**Scheduling is on Supabase, not Vercel** — Vercel Hobby cron is limited to
roughly once a day, which is useless for hourly reminders.

Not scheduled through `pg_cron`: set the cadence under
**Dashboard → Edge Functions → send-whatsapp → Schedule**.


## Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16.5.1 (App Router) |
| Language | TypeScript strict — no `any`, no type assertions |
| Styling | Tailwind CSS v4 + shadcn/ui (`@base-ui/react`) + Lucide icons |
| AI | Google Gemini 3.5 Flash-Lite via `@google/genai` (SSE streaming + function calling) |
| Embeddings | Voyage AI `voyage-3` (1024-dim pgvector) — keyword ILIKE fallback when key absent |
| Database | Supabase — Postgres + pgvector + Row Level Security (33 tables) |
| Auth | Google OAuth via Supabase; single-user gate via `ALLOWED_USER_EMAIL` |
| PWA | Service worker (`sw.js`) + Web Push at the exact minute (`web-push`, scheduled by pg_cron) |
| Charts | Recharts |
| Testing | Vitest 4 + Testing Library (1779 tests, 97.28% line coverage) + Playwright |
| Hosting | Vercel (Fluid Compute) |

---

## Design System

RISE uses a locked light-first orange brand system (full spec in `.claude/skills/frontend-design/`):

- **Brand:** `#0C2443` orange — accents, borders, icon fills, focus rings; `#0C2443` for filled button/FAB surfaces with white text (raw `#0C2443` is only 2.93:1 there — fails AA); `#0C2443` for orange text on white (AA 4.8:1); `#EEF2F8` tint for chips/badges
- **Surfaces:** light-first — `#FFFFFF` base · `#F9FAFB` paper · navy `#1A1A2E` for dark sections; opt-in dark mode uses the navy family (`#0B1120` / `#1A1A2E`)
- **Typography:** Inter only (400–800); page titles 700, headings 600; 11px eyebrow labels in brand orange
- **Borders:** always visible at rest — `1.5px rgba(26,26,46,0.16)` on cards, orange `rgba(12, 36, 67,0.50)` on hover; graph-paper background signature (40×40px grid)
- **Module colors (text + tint pairs):** Tasks `#2563EB` · Finance `#059669` · Wellness `#BE123C` · Goals `#7C3AED` · Knowledge `#D97706` · CRM `#0891B2` — AI inherits the brand orange
- **Layout:** 5-slot bottom nav on mobile (`[Home][Tasks][AI-FAB][Finance][More]`) · sticky sidebar on desktop (64px collapsed / 224px expanded)
- **Motion:** 150–400ms tokens, transform/opacity only, `prefers-reduced-motion` support; `.tappable` scale feedback on touch

---

## Database Schema

33 tables — all RLS-enabled, across 28 append-only migration files. The 17 user-data tables with a
`delete_*` tool also carry `deleted_at` for recoverable soft delete:

```text
projects · tasks · goals · milestones · reviews · journal_entries
payment_methods · transactions · budgets · debts · categories
habits · habit_logs · focus_sessions
contacts · interactions
notes · documents · links
ai_conversations · ai_memory (pgvector 1024-dim)
push_subscriptions · user_profile
oauth_authorization_codes · oauth_tokens
task_labels
whatsapp_recipients · whatsapp_log
approval_token_uses · rate_limit_buckets · push_notification_log · push_dispatch_state
mcp_audit_log
```

---

## AI Chat Endpoint

```http
POST /api/ai/chat
Content-Type: application/json

Body: {
  messages: {
    role: "user" | "assistant" | "model", content: string, attachments?: ChatAttachment[],
    toolResults?: { tool: string, success: boolean, context?: string }[]   // replayed for recent turns
  }[],
  approvalToken?: string,
  historyOffset?: number   // earlier messages the client left out of `messages`
}

SSE events:
  { type: "text",              text: string }
  { type: "tool_result",       tool: string, result: { success, message, data? }, context: string }
  { type: "approval_required", tool: { id, name, input }, token: string, reason?: string }
  { type: "error",             message: string }
  data: [DONE]
```

One message can take several model turns: tool results go back to the model, so it can look a record up and then act on it, up to 4 rounds and 8 tool calls per message. Destructive, bulk, material financial, and attachment-inferred write calls halt streaming and emit one `approval_required` each. The client queues them in a confirmation banner, oldest first; on approval a second POST sends the signed, user-bound token. Its nonce is consumed once in Postgres and expires after two minutes — an expired or reused token is reported to the user, not silently dropped.

---

## Connect to Claude (MCP Connector)

RISE ships a **remote MCP server** at `POST /api/mcp` so Claude can read and act on your
RISE data directly. It exposes **78 tools** — the 61 `AUTO_TOOLS` plus the 17
`REVERSIBLE_TOOLS`, so Claude can delete as well as create, and undo any of it with
`restore_record`. The 6 irreversible `APPROVAL_TOOLS` (`purge_record`,
`bulk_delete_records`, `forget_user_fact`, `bulk_complete_tasks`, `update_transaction`,
`update_debt`) are never reachable over MCP. It accepts **two** kinds of auth — a static
**bearer token** (`MCP_ACCESS_TOKEN`, for Claude Code) or **OAuth 2.1** (for claude.ai web /
Desktop). The endpoint returns `401` for any request without a valid one.

- **Endpoint:** `https://rise.muhammedajmal.com/api/mcp`
- **Header Claude must send:** `Authorization: Bearer <MCP_ACCESS_TOKEN>`

Set `MCP_ACCESS_TOKEN` (a long random string, e.g. `openssl rand -hex 32`) in your Vercel
env vars, then give Claude the **same** value.

### Claude Code (CLI) — recommended; supports the bearer token directly

```bash
claude mcp add --transport http rise \
  https://rise.muhammedajmal.com/api/mcp \
  --header "Authorization: Bearer <MCP_ACCESS_TOKEN>" \
  --scope user
```

`--scope user` makes it available across all your projects while keeping the token out of
version control. (Avoid `--scope project`, which would write the token into a committed
`.mcp.json`.) The equivalent `~/.claude.json` entry:

```json
{
  "mcpServers": {
    "rise": {
      "type": "http",
      "url": "https://rise.muhammedajmal.com/api/mcp",
      "headers": { "Authorization": "Bearer <MCP_ACCESS_TOKEN>" }
    }
  }
}
```

### Claude.ai (web) & Claude Desktop — OAuth 2.1

RISE is a full OAuth 2.1 provider for `/api/mcp`, so it connects **natively** — no bridge:

1. **One-time setup:** run migration `015_oauth.sql` in the Supabase SQL editor, and set
   `MCP_OAUTH_CLIENT_ID` (any id) + `MCP_OAUTH_CLIENT_SECRET` (a long random secret) in Vercel.
2. In Claude.ai: **Customize → Connectors → + → Add custom connector** → URL
   `https://rise.muhammedajmal.com/api/mcp` → **Advanced settings** → paste the same client
   id + secret → **Add**.
3. Claude opens RISE's authorize page → sign in with your Google (`ALLOWED_USER_EMAIL`)
   account → **Approve**. The tools load automatically.

Claude Desktop uses the same custom-connector flow. (A bearer-only alternative for Desktop
is the [`mcp-remote`](https://github.com/geelen/mcp-remote) bridge in
`claude_desktop_config.json`.)

Under the hood: PKCE (S256), single-use 60-second codes, rotating refresh tokens, opaque
tokens hashed at rest, and RFC 8707 audience binding — see `lib/ai/mcp-oauth.ts`.

> **Keep your tokens secret** — anyone holding `MCP_ACCESS_TOKEN` or the OAuth client secret
> can act on your RISE data as you. To rotate: change the value in Vercel, then update your
> Claude connector config.

---

## Local Development

### Prerequisites

- Node.js 20+
- Supabase project (free tier works)
- Google AI (Gemini) API key

### Setup

```bash
git clone https://github.com/a-muhammed-ajmal/rise
cd rise
npm install
cp .env.example .env.local   # fill in your keys
```

### Environment variables

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# AI
GEMINI_API_KEY=
VOYAGE_API_KEY=        # optional — keyword fallback activates when absent

# Web Push
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=
NEXT_PUBLIC_VAPID_PUBLIC_KEY=

# Auth gate
ALLOWED_USER_EMAIL=    # only this email can log in

# Cron security (optional but recommended)
CRON_SECRET=           # random secret; set in Vercel env vars too

# MCP connector (Claude)
MCP_ACCESS_TOKEN=          # bearer token for Claude Code (/api/mcp)
MCP_OAUTH_CLIENT_ID=       # OAuth client for claude.ai web / Desktop (any id)
MCP_OAUTH_CLIENT_SECRET=   # OAuth client secret (long random string)
```

Apply all files in `supabase/migrations/` in filename order (001–023, then the timestamped hardening migrations), then:

```bash
npm run dev   # Turbopack dev server → http://localhost:3000
```

### Supabase Storage Buckets

| Bucket | Visibility | Created by | Purpose |
| --- | --- | --- | --- |
| `chat-attachments` | **Private** | migration 020 | File/image/audio uploads in AI chat |
| `task-attachments` | **Private** | migration 020 | File attachments on tasks |
| `avatars` | Public | `/api/profile/avatar` on first upload (same settings as migration 20261125090000) | User profile photos (5 MB, JPG / PNG / WebP / GIF) |

Both attachment buckets are private by design: content is served through
short-lived signed URLs, and RLS on `storage.objects` restricts every operation
to objects under the caller's own `<user_uuid>/` path prefix. Making either
bucket public would expose every attachment to anyone holding the object URL.

`avatars` holds profile photos that are intentionally world-readable. Uploads
go through `/api/profile/avatar`, which writes with the service-role key: it
creates the bucket when it is missing, makes a hand-made (private) one public
with the 5 MB / image-only limits, and needs no Storage policies
(`lib/avatar-storage.ts`). Migration `20261125090000` and the three `avatars`
policies below are optional; they no longer gate uploads.

#### Storage policies — Dashboard only

**Storage policies cannot be created from the SQL editor on this project.**
`storage.objects` is owned by `supabase_storage_admin`; the SQL editor runs as
`postgres`, which is not a member of that role. Any `CREATE POLICY`,
`DROP POLICY` or `ALTER TABLE` against it fails with
`ERROR: 42501: must be owner of table objects`. Migration 020 therefore handles
only bucket creation and the private flag (`storage.buckets` does grant
`postgres` DML).

Create these policies under **Dashboard → Storage → \<bucket\> → Policies** (the six attachment ones are required; the three `avatars` ones are optional),
all targeting the `authenticated` role. RLS is already enabled by Supabase.

| Bucket | Operation | Expression |
| --- | --- | --- |
| `chat-attachments` | INSERT (WITH CHECK) | `bucket_id = 'chat-attachments' AND (storage.foldername(name))[1] = (select auth.uid())::text` |
| `chat-attachments` | SELECT (USING) | same expression |
| `chat-attachments` | DELETE (USING) | same expression |
| `task-attachments` | INSERT (WITH CHECK) | `bucket_id = 'task-attachments' AND (storage.foldername(name))[1] = (select auth.uid())::text` |
| `task-attachments` | SELECT (USING) | same expression |
| `task-attachments` | DELETE (USING) | same expression |
| `avatars` | INSERT (WITH CHECK) | `bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text` |
| `avatars` | SELECT (USING) | same expression (`remove()` needs it to delete the previous photo) |
| `avatars` | DELETE (USING) | same expression |

`avatars` is the one **public** bucket (migration `20261125090000`): the
profile photo's URL is saved in the user's metadata and shown in the Topbar on
every page, so it cannot be a short-lived signed URL. Object names are
`<user-id>/avatar-<random uuid>.<ext>`, the bucket itself caps files at 5 MB and
JPG / PNG / WebP / GIF. The browser shrinks a photo to 512 px JPEG before
upload (`lib/avatar-image.ts`), so a large camera photo still fits.

**Do not add an UPDATE policy.** With RLS on and no UPDATE policy, updates are
denied outright. A USING-only UPDATE policy would constrain which rows may
change but not the resulting row, letting a user rename an object into
`<other-user-uuid>/…` where the other user's SELECT policy would then serve it.
Nothing in the app needs it — uploads use `upsert: false` and delete on failure
rather than overwriting. If a future feature needs overwrite, add the policy
with **both** `USING` and `WITH CHECK`.

### Commands

```bash
npm run dev            # Dev server (Turbopack)
npm run build          # Production build — must exit 0
npm run lint           # ESLint
npm run test           # Vitest single run
npm run test:watch     # Vitest watch mode
npm run test:coverage  # Coverage report for lib/**
npm run test:e2e       # Playwright browser security-boundary checks
```

---

## Architecture Notes

- **Middleware** lives in `proxy.ts` at the project root — Next.js 16 convention (not `middleware.ts`).
- **RLS pattern** — every table enforces `user_id = auth.uid()`; no cross-user data access is possible.
- **AI memory** — explicit user facts and compact conversation summaries are embedded via Voyage AI and stored in `ai_memory` (pgvector). Up to eight memories are retrieved by cosine similarity (`threshold: 0.7`) and injected into each system prompt. ILIKE keyword fallback activates when `VOYAGE_API_KEY` is absent.
- **Realtime** — `use-tasks.ts` and `use-projects.ts` subscribe to Supabase Realtime channels for live UI updates; channels are cleaned up on unmount.
- **PWA** — installable; the service worker caches only the static shell and immutable Next.js chunks. APIs and authenticated navigation are network-only, with `/offline` as the navigation fallback. Push reminders arrive at the exact minute, sent by `/api/push/dispatch`.
- **Security** — HMAC-signed, user-bound approval tokens (2-minute expiry, database-backed single-use nonce) gate destructive, bulk, and sensitive tool calls. Database-backed rate limits protect serverless instances, with a bounded local fallback if persistence is unavailable. AI routes return a stable generic message plus a correlation id; the detail stays in centralized Vercel logs. CSP, HSTS, clickjacking, MIME-sniffing, referrer, opener, and permissions headers are set globally. All server secrets (`GEMINI_API_KEY`, `VOYAGE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`) remain server-only.
- **Locale** — AED currency throughout (`Intl.NumberFormat('en-AE', { currency: 'AED' })`), DD/MM/YYYY dates, 12-hour time — all via `lib/format.ts`. Timezone and format preferences stored in Supabase user_metadata and configurable in Settings.
- **Profile** — Display name and avatar photo stored in Supabase auth `user_metadata` (`full_name`, `avatar_url`). Google OAuth photo is used by default; custom photos can be uploaded to the `avatars` storage bucket.

---

## Deployment

Deployed on Vercel. Push to `main` triggers a production deploy.

Set environment variables via the Vercel dashboard or `vercel env pull`. Supabase migrations must be applied manually in the SQL editor — never auto-migrated in CI.

### Deployment checklist

Run through this for every environment. Each step has a verification query so
nothing depends on remembering an undocumented dashboard click.

**1. Environment variables** — all of the following must be set in Vercel:

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `APPROVAL_HMAC_SECRET`,
`ALLOWED_USER_EMAIL`, `CRON_SECRET`.

> `CRON_SECRET` is **required**, not optional. The daily-digest route fails
> closed with `503` when it is unset or shorter than 16 characters — the route
> spends money on Gemini and reads with the service-role key, so it will not run
> without a credential to check.

Optional: `VOYAGE_API_KEY` (keyword fallback without it), `VAPID_*` (push),
`MCP_ACCESS_TOKEN` (Claude Code), `MCP_OAUTH_CLIENT_ID` / `MCP_OAUTH_CLIENT_SECRET`
(claude.ai connector).

The Supabase Edge Function secret store must separately contain `CRON_SECRET`
for both notification senders, `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` /
`VAPID_SUBJECT` for `send-push`, and the `WHATSAPP_*` values for
`send-whatsapp`. Use the same `CRON_SECRET` as Vercel; never copy these values
into source control.

**2. Migrations** — apply every file in `supabase/migrations/` in filename order. There are currently 28 files: `001` … `023` plus five timestamped migrations (three hardening, one for the `avatars` bucket, one for push reminders).
Migrations are append-only; never edit an applied file.

**3. Storage** — migration `020` creates the two attachment buckets and pins
them private; migration `20261125090000` creates the public `avatars` bucket
for profile photos (the app also creates it on first upload). The six attachment policies are a **Dashboard** step (see "Storage policies —
Dashboard only" above); they cannot be created from the SQL editor. Verify:

```sql
-- Both buckets exist and are private
select id, public from storage.buckets
where id in ('chat-attachments','task-attachments');
-- expect public = false for both

-- Six object policies, three per bucket (INSERT / SELECT / DELETE)
select policyname, cmd, roles::text from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by policyname;
-- expect 6 rows, all TO {authenticated}

-- No UPDATE policy at all — see the note above on the rename vector
select policyname from pg_policies
where schemaname = 'storage' and tablename = 'objects' and cmd = 'UPDATE';
-- expect zero rows
```

**4. RLS** — verify no user table is left open:

```sql
-- Every public table has RLS enabled
select tablename from pg_tables t
where schemaname = 'public'
  and not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = t.tablename and c.relrowsecurity
  );
-- expect zero rows

-- Every policy binds an explicit role
select tablename, policyname from pg_policies
where schemaname = 'public' and roles = '{public}';
-- expect zero rows

-- Every UPDATE policy constrains the resulting row
select tablename, policyname from pg_policies
where schemaname = 'public' and cmd = 'UPDATE' and with_check is null;
-- expect zero rows
```

**Auth password screening** — enable **Leaked Password Protection** under
Supabase Dashboard → Authentication → Password Security. This is an account-level
control and is not applied by SQL migrations. The database security advisor should
then return no warnings.

**5. Cron** — the Vercel cron (`59 19 * * *` UTC = 11:59 PM Dubai) fires the
daily digest automatically on Pro/Enterprise; Vercel attaches
`Authorization: Bearer $CRON_SECRET` itself. On Hobby, point an external cron
(e.g. cron-job.org) at `POST /api/ai/daily-digest` with that same header.

Confirm the endpoint is not publicly triggerable:

```bash
# Must return 401 — the x-vercel-cron header is caller-controlled and untrusted
curl -i -X POST https://<your-app>/api/ai/daily-digest -H 'x-vercel-cron: 1'

# Must return 405 — there is no GET handler
curl -i https://<your-app>/api/ai/daily-digest
```

**6. MCP** — confirm no destructive tool is reachable over the connector:

```bash
curl -s https://<your-app>/api/mcp \
  -H "Authorization: Bearer $MCP_ACCESS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' \
  | grep -o '"name":"delete_[a-z_]*"'
# expect no output
```

---

## Project Stats

| Metric | Value |
| --- | --- |
| Test count | 1779 passing across 90 test files |
| Line coverage | 97.28% on `lib/**` |
| DB tables | 33 (RLS enabled on all) |
| AI tools | 91 (65 AUTO + 17 REVERSIBLE + 9 APPROVAL) |
| Migrations | 28 files (001–023 plus 5 timestamped migrations: 3 hardening, 1 `avatars` bucket, 1 push reminders) |
| Last phase | Phase 40 — Reminders offered on the phone itself |
