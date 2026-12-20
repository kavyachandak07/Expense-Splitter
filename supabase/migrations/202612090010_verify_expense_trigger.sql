-- Fix verify_expense_integrity() record field lookup across expenses vs child tables
create or replace function public.verify_expense_integrity()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_expense_id uuid;
  v_expense record;
  v_payers_sum bigint;
  v_splits_sum bigint;
begin
  if tg_table_name = 'expenses' then
    v_expense_id := coalesce(new.id, old.id);
  else
    v_expense_id := coalesce(new.expense_id, old.expense_id);
  end if;

  select id, group_id, created_by, amount_paise, deleted_at
  into v_expense
  from public.expenses
  where id = v_expense_id;

  if not found or v_expense.deleted_at is not null then
    return null;
  end if;

  select coalesce(sum(amount_paise), 0)
  into v_payers_sum
  from public.expense_payers
  where expense_id = v_expense_id and deleted_at is null;

  select coalesce(sum(amount_paise), 0)
  into v_splits_sum
  from public.expense_splits
  where expense_id = v_expense_id and deleted_at is null;

  if v_payers_sum <> v_expense.amount_paise then
    raise exception 'Expense % payer sum (%) must equal expense total (%)',
      v_expense_id, v_payers_sum, v_expense.amount_paise;
  end if;

  if v_splits_sum <> v_expense.amount_paise then
    raise exception 'Expense % split sum (%) must equal expense total (%)',
      v_expense_id, v_splits_sum, v_expense.amount_paise;
  end if;

  if v_expense.group_id is not null then
    if not exists (
      select 1 from public.group_members gm
      where gm.group_id = v_expense.group_id
        and gm.user_id = v_expense.created_by
        and gm.deleted_at is null
    ) then
      raise exception 'Expense actor % is not an active member of group %',
        v_expense.created_by, v_expense.group_id;
    end if;

    if exists (
      select 1 from public.expense_payers ep
      where ep.expense_id = v_expense_id
        and ep.deleted_at is null
        and not exists (
          select 1 from public.group_members gm
          where gm.group_id = v_expense.group_id
            and gm.user_id = ep.user_id
            and gm.deleted_at is null
        )
    ) then
      raise exception 'All expense payers must be active members of group %',
        v_expense.group_id;
    end if;

    if exists (
      select 1 from public.expense_splits es
      where es.expense_id = v_expense_id
        and es.deleted_at is null
        and not exists (
          select 1 from public.group_members gm
          where gm.group_id = v_expense.group_id
            and gm.user_id = es.user_id
            and gm.deleted_at is null
        )
    ) then
      raise exception 'All expense splits must belong to active members of group %',
        v_expense.group_id;
    end if;
  end if;

  return null;
end;
$$;
