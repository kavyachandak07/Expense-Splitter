-- Settlements, activity_log, notifications, payment_reminders, balance view, RLS, and indexes

-- 10. settlements
create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade,
  from_user_id uuid not null references public.profiles(id) on delete restrict,
  to_user_id uuid not null references public.profiles(id) on delete restrict,
  amount_paise bigint not null check (amount_paise > 0),
  method text not null check (method in ('upi', 'cash')),
  note text not null default '',
  settled_at timestamptz not null default now(),
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (from_user_id <> to_user_id)
);

create index idx_settlements_group_date on public.settlements (group_id, settled_at desc);
create index idx_settlements_from_user_id on public.settlements (from_user_id);
create index idx_settlements_to_user_id on public.settlements (to_user_id);
create trigger trg_settlements_updated_at
before update on public.settlements
for each row execute function public.set_updated_at();

-- 11. activity_log
create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index idx_activity_log_group_id on public.activity_log (group_id, created_at desc);
create index idx_activity_log_actor_id on public.activity_log (actor_id);
create trigger trg_activity_log_updated_at
before update on public.activity_log
for each row execute function public.set_updated_at();

-- 12. notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_id uuid references public.activity_log(id) on delete set null,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index idx_notifications_user_id on public.notifications (user_id, created_at desc);
create index idx_notifications_activity_id on public.notifications (activity_id);
create trigger trg_notifications_updated_at
before update on public.notifications
for each row execute function public.set_updated_at();

-- 13. payment_reminders
create table public.payment_reminders (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  amount_paise bigint not null check (amount_paise > 0),
  channel text not null check (channel in ('in_app', 'email')),
  delivery_status text not null check (delivery_status in ('sent', 'in_app_only', 'failed')),
  message text not null default '',
  cooldown_until timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (sender_id <> recipient_id)
);

create index idx_payment_reminders_cooldown
  on public.payment_reminders (sender_id, recipient_id, group_id, created_at desc)
  where deleted_at is null;

create trigger trg_payment_reminders_updated_at
before update on public.payment_reminders
for each row execute function public.set_updated_at();

-- Dynamic balance view (never stored as running totals)
create or replace view public.group_member_balances
with (security_invoker = true) as
with member_flows as (
  select gm.group_id, gm.user_id, 0::bigint as delta_paise
  from public.group_members gm
  where gm.deleted_at is null

  union all

  select e.group_id, ep.user_id, ep.amount_paise as delta_paise
  from public.expense_payers ep
  join public.expenses e on e.id = ep.expense_id
  where e.group_id is not null
    and e.deleted_at is null
    and ep.deleted_at is null

  union all

  select e.group_id, es.user_id, -es.amount_paise as delta_paise
  from public.expense_splits es
  join public.expenses e on e.id = es.expense_id
  where e.group_id is not null
    and e.deleted_at is null
    and es.deleted_at is null

  union all

  select s.group_id, s.from_user_id as user_id, s.amount_paise as delta_paise
  from public.settlements s
  where s.group_id is not null
    and s.deleted_at is null

  union all

  select s.group_id, s.to_user_id as user_id, -s.amount_paise as delta_paise
  from public.settlements s
  where s.group_id is not null
    and s.deleted_at is null
)
select
  group_id,
  user_id,
  coalesce(sum(delta_paise), 0)::bigint as net_paise
from member_flows
group by group_id, user_id;

create or replace function public.calculate_group_member_balances(p_group_id uuid)
returns table (user_id uuid, net_paise bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select user_id, net_paise
  from public.group_member_balances
  where group_id = p_group_id;
$$;

-- RLS policies
alter table public.settlements enable row level security;
alter table public.activity_log enable row level security;
alter table public.notifications enable row level security;
alter table public.payment_reminders enable row level security;

create policy settlements_select_member on public.settlements
for select to authenticated
using (
  from_user_id = (select auth.uid())
  or to_user_id = (select auth.uid())
  or (group_id is not null and private.is_group_member(group_id, (select auth.uid())))
);

create policy settlements_insert_party on public.settlements
for insert to authenticated
with check (
  (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()))
  and (group_id is null or private.is_group_member(group_id, (select auth.uid())))
);

create policy activity_log_select_member on public.activity_log
for select to authenticated
using (
  actor_id = (select auth.uid())
  or (group_id is not null and private.is_group_member(group_id, (select auth.uid())))
);

create policy activity_log_insert_actor on public.activity_log
for insert to authenticated
with check (actor_id = (select auth.uid()));

create policy notifications_select_owner on public.notifications
for select to authenticated
using (user_id = (select auth.uid()));

create policy notifications_update_owner on public.notifications
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy payment_reminders_select_parties on public.payment_reminders
for select to authenticated
using (
  deleted_at is null
  and (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
);

create policy payment_reminders_insert_sender on public.payment_reminders
for insert to authenticated
with check (sender_id = (select auth.uid()));

-- Partial lookup indexes for active settlements, activity log, and notifications inbox
create index if not exists idx_settlements_active_group_settled
  on public.settlements (group_id, settled_at desc, id desc)
  where deleted_at is null;

create index if not exists idx_settlements_active_direct_settled
  on public.settlements (settled_at desc, id desc)
  where group_id is null and deleted_at is null;

create index if not exists idx_activity_log_active_group_created
  on public.activity_log (group_id, created_at desc, id desc)
  where deleted_at is null;

create index if not exists idx_notifications_active_user_created
  on public.notifications (user_id, created_at desc, id desc)
  where deleted_at is null;

create index if not exists idx_notifications_unread_user
  on public.notifications (user_id)
  where read_at is null and deleted_at is null;
