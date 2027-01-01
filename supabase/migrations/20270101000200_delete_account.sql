begin;

-- Keep a nameless ledger reference when an account with shared history leaves.
alter table public.profiles
  add column deleted_at timestamptz,
  add column auth_id uuid generated always as
    (case when deleted_at is null then id end) stored;
alter table public.profiles add constraint profiles_auth_id_fkey
  foreign key (auth_id) references auth.users(id) on delete cascade;
alter table public.profiles drop constraint profiles_id_fkey;
alter table public.groups alter column owner_id drop not null;

alter policy edit_self on public.profiles
  using (auth_id = auth.uid()) with check (auth_id = auth.uid());
alter policy read_profiles on public.profiles using (
  auth_id = auth.uid() or exists (
    select 1 from public.group_members m where m.user_id = profiles.id
  )
);

-- An issued access token may outlive its account. Guard both group creation
-- (which inserts the owner) and invitation redemption, including rejoining.
create function hostel_private.require_active_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.profiles where id = new.user_id and deleted_at is null for share;
  if not found then raise exception 'Account unavailable'; end if;
  return new;
end;
$$;
revoke execute on function hostel_private.require_active_account() from public, anon, authenticated;
create trigger membership_requires_account before insert on public.group_members
  for each row execute function hostel_private.require_active_account();

create function public.delete_my_account(expected_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  owned uuid;
begin
  if me is null or me is distinct from expected_user or not exists (
    select 1 from auth.sessions where user_id = me
      and id = (auth.jwt()->>'session_id')::uuid
      and created_at >= now() - interval '10 minutes'
  ) then raise exception 'Recent sign-in required'; end if;

  perform 1 from public.profiles where auth_id = me for update;
  if not found then raise exception 'Account unavailable'; end if;

  perform 1 from public.groups g join public.group_members m on g.id = m.group_id
    where m.user_id = me and m.removed_at is null order by g.id for update of g;
  perform 1 from public.group_members where user_id = me and removed_at is null for update;

  if exists (
    select 1 from jsonb_to_recordset(public.group_balances()) as b(user_id uuid, paise text)
    where b.user_id = me and b.paise::numeric <> 0
  ) then raise exception 'Outstanding balance'; end if;

  for owned in select id from public.groups where owner_id = me loop
    delete from hostel_private.group_invites where group_id = owned;
    update public.groups set owner_id = (
      select user_id from public.group_members
      where group_id = owned and user_id <> me and removed_at is null
      order by joined_at, user_id limit 1
    ) where id = owned;
  end loop;
  update public.group_members set removed_at = now() where user_id = me and removed_at is null;
  update public.profiles set display_name = null, deleted_at = now() where id = me;
  delete from auth.users where id = me;
  if not found then raise exception 'Account unavailable'; end if;
end;
$$;
revoke execute on function public.delete_my_account(uuid) from public, anon;
grant execute on function public.delete_my_account(uuid) to authenticated;

commit;
