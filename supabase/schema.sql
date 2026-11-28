-- Pulso metadata. Money, shares, and the question hash live on the program.
-- Run this in the Supabase SQL editor for a new project.

create table if not exists public.markets (
  market text primary key,
  question text not null,
  description text not null default '',
  category text not null default 'general',
  creator text not null,
  close_unix bigint not null,
  created_at timestamptz not null default now()
);

create table if not exists public.activity (
  id bigint generated always as identity primary key,
  market text not null,
  wallet text not null,
  kind text not null,
  amount bigint,
  side smallint,
  signature text,
  created_at timestamptz not null default now()
);

alter table public.markets enable row level security;
alter table public.activity enable row level security;

drop policy if exists "read markets" on public.markets;
create policy "read markets" on public.markets for select using (true);

drop policy if exists "insert markets" on public.markets;
create policy "insert markets" on public.markets for insert with check (true);

drop policy if exists "read activity" on public.activity;
create policy "read activity" on public.activity for select using (true);

drop policy if exists "insert activity" on public.activity;
create policy "insert activity" on public.activity for insert with check (true);

do $$
begin
  alter publication supabase_realtime add table public.activity;
exception
  when duplicate_object then null;
end $$;
