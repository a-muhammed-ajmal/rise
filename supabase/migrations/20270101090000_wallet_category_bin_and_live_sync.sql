-- ─── Wallets and categories in the recycle bin, and live sync everywhere ─────
--
-- 1. deleted_at on payment_methods and categories, so both can be deleted and
--    brought back like the other 17 tables (migration 022). Until now a wallet
--    could only be deactivated, and deleting a category was permanent.
--
-- 2. Their unique names now count live rows only. Otherwise a wallet called
--    "Cash" in the recycle bin would stop a new "Cash" from being created.
--
-- 3. Every table the app listens to is added to the supabase_realtime
--    publication. Without that a subscription connects and then never receives
--    a change. Row Level Security still decides who receives what.
--
-- 4. update_payment_method_balance() is a trigger function. Nobody needs to
--    call it directly, so the API roles lose EXECUTE on it. Firing a trigger
--    does not check that privilege.
--
-- RLS is unchanged: both tables already have owner-only policies for
-- SELECT, INSERT, UPDATE and DELETE.
--
-- Run it in the Supabase SQL editor. Safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

alter table public.payment_methods add column if not exists deleted_at timestamptz default null;
alter table public.categories      add column if not exists deleted_at timestamptz default null;

drop index if exists public.idx_payment_methods_user_name;
create unique index if not exists idx_payment_methods_user_name_live
  on public.payment_methods (user_id, lower(name)) where deleted_at is null;

alter table public.categories drop constraint if exists categories_user_id_name_type_key;
create unique index if not exists idx_categories_user_name_type_live
  on public.categories (user_id, name, type) where deleted_at is null;

do $$
declare
  synced text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach synced in array array[
    'tasks', 'projects',
    'goals', 'milestones', 'journal_entries', 'reviews',
    'habits', 'habit_logs', 'focus_sessions',
    'transactions', 'budgets', 'debts', 'payment_methods', 'categories',
    'contacts', 'interactions',
    'notes', 'documents', 'links'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = synced
    ) then
      execute format('alter publication supabase_realtime add table public.%I', synced);
    end if;
  end loop;
end
$$;

revoke execute on function public.update_payment_method_balance() from public, anon, authenticated;

commit;
