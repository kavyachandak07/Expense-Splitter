begin;

create function public.record_settlement(
  target_group uuid, recipient uuid, paid_paise bigint,
  expected_payer numeric, expected_recipient numeric, payment_id uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  payer uuid := auth.uid();
  payer_net numeric;
  recipient_net numeric;
begin
  if not hostel_private.is_group_member(target_group) then
    raise exception 'Group membership required';
  end if;
  if recipient is null or recipient = payer or paid_paise is null or paid_paise <= 0 then
    raise exception 'Invalid payment';
  end if;

  -- Serialize confirmations for this group before reading the latest balances.
  perform 1 from public.groups where id = target_group for update;
  if exists (select 1 from public.settlements where id = payment_id
    and group_id = target_group and payer_id = payer
    and recipient_id = recipient and amount_paise = paid_paise) then
    return payment_id;
  end if;

  select max(b.paise::numeric) filter (where b.user_id = payer),
         max(b.paise::numeric) filter (where b.user_id = recipient)
    into payer_net, recipient_net
    from jsonb_to_recordset(public.group_balances()) as b(group_id uuid, user_id uuid, paise text)
    where b.group_id = target_group;

  if payer_net is null or recipient_net is null
    or payer_net is distinct from expected_payer or recipient_net is distinct from expected_recipient
    or paid_paise > -payer_net or paid_paise > recipient_net then
    raise exception 'Payment no longer matches balances';
  end if;

  insert into public.settlements(id, group_id, payer_id, recipient_id, amount_paise)
    values (payment_id, target_group, payer, recipient, paid_paise);
  return payment_id;
end;
$$;

revoke execute on function public.record_settlement(uuid,uuid,bigint,numeric,numeric,uuid) from public, anon;
grant execute on function public.record_settlement(uuid,uuid,bigint,numeric,numeric,uuid) to authenticated;

commit;
