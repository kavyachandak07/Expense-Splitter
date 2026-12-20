-- SplitIt Recurring Expenses, Mess Attendance Mode & Realtime Publication
-- Adds recurring_rules, mess_cycles, mess_attendance, RLS policies, and supabase_realtime publication.

-- 1. recurring_rules
create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade,
  friend_id uuid references public.profiles(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  description text not null check (length(trim(description)) > 0 and length(description) <= 200),
  category text not null check (length(trim(category)) > 0),
  split_type text not null check (split_type in ('equal', 'exact', 'percentage', 'shares')),
  amount_paise bigint not null check (amount_paise > 0),
  cadence text not null check (cadence in ('daily', 'weekly', 'monthly', 'yearly')),
  interval_count integer not null default 1 check (interval_count >= 1 and interval_count <= 365),
  next_run_at timestamptz not null,
  last_run_at timestamptz,
  is_active boolean not null default true,
  template jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (
    (group_id is not null and friend_id is null)
    or (group_id is null and friend_id is not null)
  )
);

create index idx_recurring_rules_group on public.recurring_rules (group_id)
  where deleted_at is null;
create index idx_recurring_rules_due on public.recurring_rules (next_run_at)
  where is_active = true and deleted_at is null;

create trigger trg_recurring_rules_updated_at
before update on public.recurring_rules
for each row execute function public.set_updated_at();

-- 2. mess_cycles
create table public.mess_cycles (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  cycle_month text not null check (cycle_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  days_in_month integer not null check (days_in_month between 28 and 31),
  total_bill_paise bigint not null check (total_bill_paise > 0),
  paid_by_user_id uuid not null references public.profiles(id) on delete restrict,
  expense_id uuid references public.expenses(id) on delete set null,
  notes text not null default '',
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index uq_mess_cycles_active_group_month
  on public.mess_cycles (group_id, cycle_month)
  where deleted_at is null;

create trigger trg_mess_cycles_updated_at
before update on public.mess_cycles
for each row execute function public.set_updated_at();

-- 3. mess_attendance
create table public.mess_attendance (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  cycle_month text not null check (cycle_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  days_present integer not null check (days_present between 0 and 31),
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index uq_mess_attendance_active_entry
  on public.mess_attendance (group_id, cycle_month, user_id)
  where deleted_at is null;

create trigger trg_mess_attendance_updated_at
before update on public.mess_attendance
for each row execute function public.set_updated_at();

-- 4. Enable Row Level Security
alter table public.recurring_rules enable row level security;
alter table public.mess_cycles enable row level security;
alter table public.mess_attendance enable row level security;

create policy recurring_rules_select_member_or_direct on public.recurring_rules
for select to authenticated
using (
  deleted_at is null
  and (
    (group_id is not null and private.is_group_member(group_id, (select auth.uid())))
    or (group_id is null and (created_by = (select auth.uid()) or friend_id = (select auth.uid())))
  )
);

create policy recurring_rules_insert_creator on public.recurring_rules
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and (
    (group_id is not null and private.is_group_member(group_id, (select auth.uid())))
    or group_id is null
  )
);

create policy recurring_rules_update_creator on public.recurring_rules
for update to authenticated
using (
  created_by = (select auth.uid())
  or (group_id is not null and private.is_group_admin(group_id, (select auth.uid())))
)
with check (
  created_by = (select auth.uid())
  or (group_id is not null and private.is_group_admin(group_id, (select auth.uid())))
);

create policy mess_cycles_select_member on public.mess_cycles
for select to authenticated
using (
  deleted_at is null
  and private.is_group_member(group_id, (select auth.uid()))
);

create policy mess_cycles_insert_member on public.mess_cycles
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and private.is_group_member(group_id, (select auth.uid()))
);

create policy mess_cycles_update_member on public.mess_cycles
for update to authenticated
using (private.is_group_member(group_id, (select auth.uid())))
with check (private.is_group_member(group_id, (select auth.uid())));

create policy mess_attendance_select_member on public.mess_attendance
for select to authenticated
using (
  deleted_at is null
  and private.is_group_member(group_id, (select auth.uid()))
);

create policy mess_attendance_insert_member on public.mess_attendance
for insert to authenticated
with check (
  updated_by = (select auth.uid())
  and private.is_group_member(group_id, (select auth.uid()))
);

create policy mess_attendance_update_member on public.mess_attendance
for update to authenticated
using (private.is_group_member(group_id, (select auth.uid())))
with check (private.is_group_member(group_id, (select auth.uid())));

-- 5. Enable Realtime publication safely for interactive updates
do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array[
      'expenses',
      'settlements',
      'comments',
      'notifications',
      'mess_attendance',
      'recurring_rules'
    ]
    loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      end if;
    end loop;
  end if;
end $$;
