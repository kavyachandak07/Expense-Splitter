begin;

-- Run as the caller so existing row-level policies apply to every table.
create function public.group_balances() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with ledger(group_id, user_id, delta) as (
    select group_id, paid_by, amount_paise from public.expenses
    union all
    select group_id, user_id, -amount_paise from public.splits
    union all
    select group_id, payer_id, amount_paise from public.settlements
    union all
    select group_id, recipient_id, -amount_paise from public.settlements
  ), balances as (
    select m.group_id, m.user_id, coalesce(sum(l.delta), 0) as net
    from public.group_members m
    left join ledger l using (group_id, user_id)
    group by m.group_id, m.user_id
  )
  -- Text preserves the exact paise even when totals exceed JS safe integers.
  select coalesce(jsonb_agg(jsonb_build_object(
    'group_id', group_id, 'user_id', user_id, 'paise', net::text
  )), '[]'::jsonb) from balances;
$$;

revoke execute on function public.group_balances() from public, anon;
grant execute on function public.group_balances() to authenticated;

commit;
