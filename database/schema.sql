

create table public.groups (
  id bigint generated always as identity primary key,
  name text not null,
  created_by uuid not null references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id bigint references public.groups(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  primary key (group_id, user_id)
);

alter table public.groups enable row level security;
alter table public.group_members enable row level security;

grant select, insert on public.groups to authenticated;
grant select, insert on public.group_members to authenticated;

create function public.is_group_member(gid bigint)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = auth.uid()
  );
$$;

revoke execute on function public.is_group_member(bigint) from public, anon;
grant execute on function public.is_group_member(bigint) to authenticated;

create policy "see own groups" on public.groups
  for select to authenticated
  using (created_by = auth.uid() or public.is_group_member(id));

create policy "create own groups" on public.groups
  for insert to authenticated
  with check (created_by = auth.uid());

create policy "see members of my groups" on public.group_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_group_member(group_id));

create policy "creator adds members" on public.group_members
  for insert to authenticated
  with check (
    exists (
      select 1 from public.groups
      where id = group_id and created_by = auth.uid()
    )
  );


create function public.add_creator_as_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (group_id, user_id)
  values (new.id, new.created_by);
  return new;
end;
$$;

revoke execute on function public.add_creator_as_member() from public, anon, authenticated;

create trigger on_group_created
  after insert on public.groups
  for each row execute function public.add_creator_as_member();