begin;

-- Save the expense and its shares in one transaction.
create function public.add_equal_expense(
  target_group uuid, title text, total_paise bigint, payer uuid, participants uuid[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  expense uuid;
  n integer := cardinality(participants);
begin
  if not hostel_private.is_group_member(target_group) then
    raise exception 'Group membership required';
  end if;
  if coalesce(n, 0) = 0 or n <> (select count(distinct id) from unnest(participants) as p(id)) then
    raise exception 'Select distinct participants';
  end if;
  if not exists (select 1 from public.group_members where group_id = target_group and user_id = payer)
    or n <> (select count(*) from public.group_members where group_id = target_group and user_id = any(participants)) then
    raise exception 'Select current group members';
  end if;
  insert into public.expenses(group_id, description, amount_paise, split_type, paid_by)
  values (target_group, btrim(title), total_paise, 'equal', payer)
  returning id into expense;

  -- Distribute leftover paise in the order displayed in the form.
  insert into public.splits(group_id, expense_id, user_id, amount_paise)
  select target_group, expense, id, total_paise / n + case when pos <= total_paise % n then 1 else 0 end
  from unnest(participants) with ordinality as p(id, pos);
  return expense;
end;
$$;

revoke execute on function public.add_equal_expense(uuid,text,bigint,uuid,uuid[]) from public, anon;
grant execute on function public.add_equal_expense(uuid,text,bigint,uuid,uuid[]) to authenticated;
commit;
