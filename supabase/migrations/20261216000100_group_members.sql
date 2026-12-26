begin;

-- One outstanding invitation per group. Only the RPCs can access this table.
create table hostel_private.group_invites (
  group_id uuid primary key references public.groups(id) on delete cascade,
  code uuid unique not null default gen_random_uuid(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
alter table hostel_private.group_invites enable row level security;
revoke all on hostel_private.group_invites from public, anon, authenticated;

create function public.create_group_invite(target_group uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  token uuid;
begin
  if not exists (select 1 from public.groups where id = target_group and owner_id = auth.uid()) then
    raise exception 'Only the group owner can invite members';
  end if;
  insert into hostel_private.group_invites(group_id) values (target_group)
    on conflict (group_id) do update set code = excluded.code, expires_at = excluded.expires_at
    returning code into token;
  return token;
end;
$$;

create function public.join_group(invite_code uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target_group uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- Concurrent redemptions cannot share a code. Errors roll back its deletion.
  delete from hostel_private.group_invites
    where code = invite_code and expires_at > now()
    returning group_id into target_group;
  if not found then raise exception 'Invalid or expired code'; end if;
  insert into public.group_members(group_id, user_id) values (target_group, auth.uid())
    on conflict do nothing;
  if not found then raise exception 'Already a member'; end if;
  return target_group;
end;
$$;

create function public.remove_group_member(target_group uuid, target_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.groups where id = target_group and owner_id = auth.uid()) then
    raise exception 'Only the group owner can remove members';
  end if;
  if target_user = auth.uid() then raise exception 'Cannot remove owner'; end if;
  delete from public.group_members where group_id = target_group and user_id = target_user;
  if not found then raise exception 'Member not found'; end if;
end;
$$;

revoke execute on function public.create_group_invite(uuid), public.join_group(uuid),
  public.remove_group_member(uuid, uuid) from public, anon;
grant execute on function public.create_group_invite(uuid), public.join_group(uuid),
  public.remove_group_member(uuid, uuid) to authenticated;

commit;
