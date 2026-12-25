-- Study Diary — Supabase Postgres Schema with Row Level Security (RLS)
-- Follows current Supabase security & Postgres performance best practices:
--   • Explicit `to authenticated` target role on every policy
--   • `(select auth.uid())` initPlan optimization
--   • Both `using` and `with check` on UPDATE
--   • Explicit table grants for `authenticated`
--   • `security invoker` + locked `search_path = ''` on trigger function

create table if not exists public.study_diary_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.study_diary_state enable row level security;

revoke all on public.study_diary_state from anon;
grant select, insert, update, delete on public.study_diary_state to authenticated;

drop policy if exists "Users read own study diary" on public.study_diary_state;
create policy "Users read own study diary"
  on public.study_diary_state for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert own study diary" on public.study_diary_state;
create policy "Users insert own study diary"
  on public.study_diary_state for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own study diary" on public.study_diary_state;
create policy "Users update own study diary"
  on public.study_diary_state for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own study diary" on public.study_diary_state;
create policy "Users delete own study diary"
  on public.study_diary_state for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Auto-update updated_at on every write (security invoker, locked search_path)
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_study_diary_updated_at on public.study_diary_state;
create trigger trg_study_diary_updated_at
  before update on public.study_diary_state
  for each row execute function public.touch_updated_at();
