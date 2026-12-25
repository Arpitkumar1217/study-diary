-- Study Diary — Supabase Postgres Schema with Row Level Security (RLS)
-- Paste this into Supabase Dashboard -> SQL Editor -> Run

create table if not exists public.study_diary_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.study_diary_state enable row level security;

drop policy if exists "Users read own study diary" on public.study_diary_state;
create policy "Users read own study diary"
  on public.study_diary_state for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own study diary" on public.study_diary_state;
create policy "Users insert own study diary"
  on public.study_diary_state for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own study diary" on public.study_diary_state;
create policy "Users update own study diary"
  on public.study_diary_state for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own study diary" on public.study_diary_state;
create policy "Users delete own study diary"
  on public.study_diary_state for delete
  using (auth.uid() = user_id);

-- Auto-update updated_at on every write
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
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
