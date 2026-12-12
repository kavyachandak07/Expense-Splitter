-- Run this in the Supabase SQL editor before using the app.
-- Week 1 tables: users, groups, group_members.
-- The browser uses the anon key, so these policies allow the client to
-- sign up, look up an email, create a group, and list memberships.

create table if not exists public.users (
  id uuid primary key,
  name text not null,
  email text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);

alter table public.users enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert on public.users to anon, authenticated;
grant select, insert on public.groups to anon, authenticated;
grant select, insert on public.group_members to anon, authenticated;

drop policy if exists "users_select" on public.users;
drop policy if exists "users_insert" on public.users;
drop policy if exists "groups_select" on public.groups;
drop policy if exists "groups_insert" on public.groups;
drop policy if exists "members_select" on public.group_members;
drop policy if exists "members_insert" on public.group_members;

create policy "users_select" on public.users
  for select to anon, authenticated using (true);

create policy "users_insert" on public.users
  for insert to anon, authenticated with check (true);

create policy "groups_select" on public.groups
  for select to anon, authenticated using (true);

create policy "groups_insert" on public.groups
  for insert to anon, authenticated with check (true);

create policy "members_select" on public.group_members
  for select to anon, authenticated using (true);

create policy "members_insert" on public.group_members
  for insert to anon, authenticated with check (true);
