begin;

-- Entries are integer paise for exact amounts, or hundredths of a percent.
create function public.add_custom_expense(
  target_group uuid, title text, total_paise bigint, payer uuid,
  participants uuid[], method text, entries bigint[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  expense uuid;
begin
  if method is null or method not in ('exact', 'percentage')
    or cardinality(entries) is distinct from cardinality(participants)
    or coalesce(cardinality(entries), 0) = 0
    or exists (select 1 from unnest(entries) v where v is null or v < 0)
    or (select sum(v) from unnest(entries) v) <>
      (case when method = 'percentage' then 10000 else total_paise end) then
    raise exception 'Invalid split entries or total';
  end if;

  -- Reuse membership checks and insert the rows in this same transaction.
  expense := public.add_equal_expense(target_group, title, total_paise, payer, participants);
  update public.expenses set split_type = method where id = expense;

  -- Largest remainder allocation, with input order breaking ties.
  with weights as (
    select id, v, pos, total_paise::numeric * v as product
    from unnest(participants, entries) with ordinality as p(id, v, pos)
  ), ranked as (
    select id, v, div(product, 10000) as base,
      row_number() over (order by mod(product, 10000) desc, pos) as priority,
      total_paise - sum(div(product, 10000)) over () as leftover
    from weights
  )
  update public.splits s set
    amount_paise = case when method = 'exact' then r.v
      else r.base::bigint + case when r.priority <= r.leftover then 1 else 0 end end,
    percentage_bps = case when method = 'percentage' then r.v::integer end
  from ranked r where s.expense_id = expense and s.user_id = r.id;
  return expense;
end;
$$;

revoke execute on function public.add_custom_expense(uuid,text,bigint,uuid,uuid[],text,bigint[]) from public, anon;
grant execute on function public.add_custom_expense(uuid,text,bigint,uuid,uuid[],text,bigint[]) to authenticated;
commit;
