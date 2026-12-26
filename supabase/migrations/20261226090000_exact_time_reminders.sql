-- Reminders at the exact minute.
--
-- Until now an hourly edge function (supabase/functions/send-push, retired with
-- this migration) sent a contentless nudge for habits and follow-ups. Reminders
-- are now sent by the app itself, POST /api/push/dispatch, and this migration
-- sets up what calls it once a minute.
--
-- Safe to run more than once. Nothing has to be copied between Supabase and
-- Vercel: the token the job sends is generated here, kept in Vault, and checked
-- by the app against the hash in push_dispatch_state.
--
-- To pause all reminders:
--   select cron.unschedule('rise-push-dispatch');
-- Running this file again turns them back on.

-- ─── 1. New kinds of reminder ────────────────────────────────────────────────

alter table public.push_notification_log
  drop constraint if exists push_notification_log_reminder_type_check;
alter table public.push_notification_log
  add constraint push_notification_log_reminder_type_check
  check (reminder_type in ('task_due', 'habit_nudge', 'crm_followup', 'debt_due'));

alter table public.push_subscriptions
  alter column reminder_types
  set default array['task_due', 'habit_nudge', 'crm_followup', 'debt_due'];

-- ─── 2. Scheduler state: who may call the route, and when it last did ────────

create table if not exists public.push_dispatch_state (
  id boolean primary key default true check (id), -- one row only
  token_hash text not null,
  last_run_at timestamptz
);

-- Service role only. RLS is on with no policies, so no signed-in user can read
-- it; the grants are explicit because new tables no longer get them by default.
alter table public.push_dispatch_state enable row level security;
revoke all on table public.push_dispatch_state from public, anon, authenticated;
grant select, insert, update on table public.push_dispatch_state to service_role;

-- Devices that were on before get the new kinds too. First run only, so running
-- this again never overrides a choice made in Settings.
update public.push_subscriptions
   set reminder_types = array['task_due', 'habit_nudge', 'crm_followup', 'debt_due']
 where reminder_types = array['habit_nudge', 'crm_followup']
   and not exists (select 1 from public.push_dispatch_state);

-- ─── 3. Extensions ───────────────────────────────────────────────────────────

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    create extension pg_net with schema extensions;
  end if;
  if not exists (select 1 from pg_extension where extname = 'supabase_vault') then
    create extension supabase_vault with schema vault cascade;
  end if;
end;
$$;

-- ─── 4. The token ────────────────────────────────────────────────────────────

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'rise_push_dispatch_token') then
    perform vault.create_secret(
      -- Two random UUIDs: 64 hex characters, 244 random bits.
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'rise_push_dispatch_token',
      'Sent by the rise-push-dispatch job to POST /api/push/dispatch'
    );
  end if;

  insert into public.push_dispatch_state (id, token_hash)
  select true, encode(sha256(convert_to(decrypted_secret, 'UTF8')), 'hex')
    from vault.decrypted_secrets
   where name = 'rise_push_dispatch_token'
  on conflict (id) do update set token_hash = excluded.token_hash;
end;
$$;

-- ─── 5. The jobs ─────────────────────────────────────────────────────────────

-- The hourly sender would send the same habits and follow-ups a second time.
do $$
begin
  perform cron.unschedule(jobid)
     from cron.job
    where command ilike '%/functions/v1/send-push%';
end;
$$;

-- cron.schedule() replaces a job of the same name. The token is read from Vault
-- on every run, so it never appears in cron.job or in the job history.
select cron.schedule(
  'rise-push-dispatch',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://rise.muhammedajmal.com/api/push/dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret
          from vault.decrypted_secrets
         where name = 'rise_push_dispatch_token'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $job$
);

-- 1,440 history rows a day add up on the free plan. Only RISE's own jobs.
select cron.schedule(
  'rise-push-history-cleanup',
  '20 22 * * *', -- 2:20 AM in Dubai
  $job$
  delete from cron.job_run_details
   where end_time < now() - interval '3 days'
     and jobid in (select jobid from cron.job where jobname like 'rise-push-%');
  $job$
);
