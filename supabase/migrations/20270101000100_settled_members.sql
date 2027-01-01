begin;

alter table public.group_members add column removed_at timestamptz;

create or replace function hostel_private.is_group_member(target_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = target_group and user_id = auth.uid() and removed_at is null
  );
$$;

alter policy read_members on public.group_members
  using (removed_at is null and hostel_private.is_group_member(group_id));

create or replace function public.remove_group_member(target_group uuid, target_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.groups where id = target_group and owner_id = auth.uid() for update;
  if not found then raise exception 'Only the group owner can remove members'; end if;
  if target_user = auth.uid() then raise exception 'Cannot remove owner'; end if;

  perform 1 from public.group_members
    where group_id = target_group and user_id = target_user and removed_at is null for update;
  if not found then raise exception 'Member not found'; end if;

  if exists (
    select 1 from jsonb_to_recordset(public.group_balances()) as b(group_id uuid, user_id uuid, paise text)
    where b.group_id = target_group and b.user_id = target_user and b.paise::numeric <> 0
  ) then
    raise exception 'Outstanding balance';
  end if;

  update public.group_members set removed_at = now()
    where group_id = target_group and user_id = target_user;
  delete from hostel_private.group_invites where group_id = target_group;
end;
$$;

create or replace function public.join_group(invite_code uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target_group uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from hostel_private.group_invites where code = invite_code and expires_at > now()
    returning group_id into target_group;
  if not found then raise exception 'Invalid or expired code'; end if;

  insert into public.group_members as m(group_id, user_id) values (target_group, auth.uid())
    on conflict (group_id, user_id) do update set removed_at = null, joined_at = now()
    where m.removed_at is not null;
  if not found then raise exception 'Already a member'; end if;
  return target_group;
end;
$$;

-- Foreign keys preserve history. Lock active memberships during writes so removal
-- cannot race a new charge or a change to an old bill.
create function hostel_private.check_active_members() returns trigger
language plpgsql set search_path = '' as $$
declare
  gid uuid := coalesce(new.group_id, old.group_id);
  ids uuid[];
  participant uuid;
begin
  if tg_table_name = 'expenses' then
    ids := array[old.paid_by, new.paid_by, coalesce(new.created_by, old.created_by)];
  elsif tg_table_name = 'splits' then
    ids := array[coalesce(new.user_id, old.user_id)];
  else
    ids := array[new.payer_id, new.recipient_id];
  end if;

  foreach participant in array ids loop
    continue when participant is null;
    perform 1 from public.group_members where group_id = gid and user_id = participant
      and removed_at is null for share;
    if not found then raise exception 'Only current group members can be included'; end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger active_expense_members before insert or update or delete on public.expenses
  for each row execute function hostel_private.check_active_members();
create trigger active_split_members before insert or delete on public.splits
  for each row execute function hostel_private.check_active_members();
create trigger active_payment_members before insert on public.settlements
  for each row execute function hostel_private.check_active_members();

commit;
