begin;

alter table public.expenses add column revision integer not null default 0;

-- Lock the original row and reuse the same validation and allocation as creation.
create function public.edit_expense(
  target_id uuid, expected_revision integer, title text, total_paise bigint,
  payer uuid, participants uuid[], method text, entries bigint[]
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  original_group uuid;
  draft_id uuid;
begin
  select group_id into original_group from public.expenses
    where id = target_id and created_by = auth.uid() and revision = expected_revision
    for update;
  if not found then raise exception 'Expense changed or unavailable'; end if;

  -- The temporary expense and its shares stay inside this transaction.
  if method = 'equal' then
    draft_id := public.add_equal_expense(original_group, title, total_paise, payer, participants);
  else
    draft_id := public.add_custom_expense(original_group, title, total_paise, payer, participants, method, entries);
  end if;
  update public.expenses set description = btrim(title), amount_paise = total_paise,
    paid_by = payer, split_type = method, revision = revision + 1
    where id = target_id;
  delete from public.splits where expense_id = target_id;
  update public.splits set expense_id = target_id where expense_id = draft_id;
  delete from public.expenses where id = draft_id;
end;
$$;

create function public.delete_expense(target_id uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- The existing foreign key cascades only to this expense's splits.
  delete from public.expenses
    where id = target_id and created_by = auth.uid() and revision = expected_revision;
  if not found then raise exception 'Expense changed or unavailable'; end if;
end;
$$;

revoke execute on function public.edit_expense(uuid,integer,text,bigint,uuid,uuid[],text,bigint[]),
  public.delete_expense(uuid,integer) from public, anon;
grant execute on function public.edit_expense(uuid,integer,text,bigint,uuid,uuid[],text,bigint[]),
  public.delete_expense(uuid,integer) to authenticated;

commit;
