begin;

create schema hostel_private;
revoke all on schema hostel_private from public, anon;
grant usage on schema hostel_private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  owner_id uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid references public.groups(id) on delete cascade,
  user_id uuid references public.profiles(id),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index memberships_by_user on public.group_members(user_id, group_id);

-- Composite keys ensure all participants belong to the same group.
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id),
  description text not null check (length(btrim(description)) between 1 and 200),
  amount_paise bigint not null check (amount_paise between 1 and 9007199254740991),
  split_type text not null check (split_type in ('equal', 'exact', 'percentage')),
  paid_by uuid not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (group_id, id),
  foreign key (group_id, paid_by) references public.group_members,
  foreign key (group_id, created_by) references public.group_members
);
create index expenses_by_date on public.expenses(group_id, created_at desc);

create table public.splits (
  group_id uuid not null,
  expense_id uuid not null,
  user_id uuid not null,
  amount_paise bigint not null check (amount_paise between 0 and 9007199254740991),
  percentage_bps integer check (percentage_bps between 0 and 10000),
  primary key (expense_id, user_id),
  foreign key (group_id, expense_id) references public.expenses(group_id, id) on delete cascade,
  foreign key (group_id, user_id) references public.group_members
);
create index splits_by_member on public.splits(group_id, user_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  payer_id uuid not null,
  recipient_id uuid not null,
  amount_paise bigint not null check (amount_paise between 1 and 9007199254740991),
  created_at timestamptz not null default now(),
  check (payer_id <> recipient_id),
  foreign key (group_id, payer_id) references public.group_members,
  foreign key (group_id, recipient_id) references public.group_members
);
create index settlements_by_date on public.settlements(group_id, created_at desc);

create function hostel_private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger hostel_user_created after insert on auth.users
for each row execute function hostel_private.create_profile();

-- Include accounts registered before this migration. Keep emails in Auth.
insert into public.profiles(id) select id from auth.users on conflict do nothing;

create function hostel_private.add_group_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.group_members(group_id, user_id) values (new.id, new.owner_id);
  return new;
end;
$$;
create trigger hostel_group_created after insert on public.groups
for each row execute function hostel_private.add_group_owner();

-- Avoid recursive membership policy evaluation.
create function hostel_private.is_group_member(target_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = target_group and user_id = (select auth.uid())
  );
$$;
revoke execute on function hostel_private.create_profile(), hostel_private.add_group_owner(),
  hostel_private.is_group_member(uuid) from public, anon, authenticated;
grant execute on function hostel_private.is_group_member(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.splits enable row level security;
alter table public.settlements enable row level security;

-- Grant only operations implemented at this stage. Financial writes will
-- use atomic operations that validate the expense and all shares together.
revoke all on public.profiles, public.groups, public.group_members,
  public.expenses, public.splits, public.settlements from public, anon, authenticated;
grant select on public.profiles, public.groups, public.group_members,
  public.expenses, public.splits, public.settlements to authenticated;
grant update(display_name) on public.profiles to authenticated;
grant insert(name) on public.groups to authenticated;

create policy read_members on public.group_members for select to authenticated
  using (hostel_private.is_group_member(group_id));
create policy read_profiles on public.profiles for select to authenticated
  using (id = (select auth.uid()) or exists (
    select 1 from public.group_members m where m.user_id = profiles.id
  ));
create policy edit_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy create_group on public.groups for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy read_groups on public.groups for select to authenticated
  using (owner_id = (select auth.uid()) or hostel_private.is_group_member(id));
create policy read_expenses on public.expenses for select to authenticated
  using (hostel_private.is_group_member(group_id));
create policy read_splits on public.splits for select to authenticated
  using (hostel_private.is_group_member(group_id));
create policy read_settlements on public.settlements for select to authenticated
  using (hostel_private.is_group_member(group_id));

commit;
