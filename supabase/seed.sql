-- SplitIt Demo Seed Data (Idempotent)
-- All amounts are integer paise (100 paise = ₹1).

begin;

insert into public.profiles (id, email, full_name, upi_id)
values
  ('11111111-1111-4111-8111-111111111101', 'aarav.mehta@iitb.ac.in', 'Aarav Mehta', 'aarav@okaxis'),
  ('11111111-1111-4111-8111-111111111102', 'rohan.s@iitb.ac.in', 'Rohan Sharma', 'rohan.sharma@oksbi'),
  ('11111111-1111-4111-8111-111111111103', 'priya.n@iitb.ac.in', 'Priya Nair', 'priyanair@okicici'),
  ('11111111-1111-4111-8111-111111111104', 'kabir.v@iitb.ac.in', 'Kabir Verma', 'kabirv@okhdfc'),
  ('11111111-1111-4111-8111-111111111105', 'meera.i@iitb.ac.in', 'Meera Iyer', 'meeraiyer@ybl')
on conflict (id) do nothing;

insert into public.groups (id, name, group_type, simplify_debts, created_by)
values (
  '22222222-2222-4222-8222-222222222201',
  'Goa Sem-Break ''26',
  'trip',
  true,
  '11111111-1111-4111-8111-111111111101'
)
on conflict (id) do nothing;

insert into public.group_members (group_id, user_id, role)
values
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'admin'),
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111102', 'member'),
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111103', 'admin'),
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111104', 'member'),
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111105', 'member')
on conflict (group_id, user_id) do nothing;

insert into public.invites (id, group_id, code, created_by, expires_at)
values (
  '33333333-3333-4333-8333-333333333301',
  '22222222-2222-4222-8222-222222222201',
  'GOA-26-MINT',
  '11111111-1111-4111-8111-111111111101',
  '2026-12-31T18:29:00Z'
)
on conflict (id) do nothing;

-- Multi-payer expense (₹18,000.00 = 1800000 paise)
insert into public.expenses (
  id, group_id, created_by, description, category, split_type, amount_paise, occurred_at, notes, idempotency_key
)
values (
  '44444444-4444-4444-8444-444444444401',
  '22222222-2222-4222-8222-222222222201',
  '11111111-1111-4111-8111-111111111101',
  'Anjuna Beach Villa (2 nights)',
  'Stay',
  'equal',
  1800000,
  '2026-12-08T05:50:00Z',
  'Advance + check-in balance',
  'seed-villa-01'
)
on conflict (id) do nothing;

insert into public.expense_payers (expense_id, user_id, amount_paise)
values
  ('44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111101', 1100000),
  ('44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111102', 700000)
on conflict (expense_id, user_id) do nothing;

insert into public.expense_splits (expense_id, user_id, amount_paise)
values
  ('44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111101', 360000),
  ('44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111102', 360000),
  ('44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111103', 360000),
  ('44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111104', 360000),
  ('44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111105', 360000)
on conflict (expense_id, user_id) do nothing;

insert into public.settlements (
  id, group_id, from_user_id, to_user_id, amount_paise, method, note, settled_at, idempotency_key
)
values (
  '55555555-5555-4555-8555-555555555501',
  '22222222-2222-4222-8222-222222222201',
  '11111111-1111-4111-8111-111111111102',
  '11111111-1111-4111-8111-111111111101',
  120000,
  'upi',
  'Partial villa settle',
  '2026-12-08T08:00:00Z',
  'seed-settle-01'
)
on conflict (id) do nothing;

insert into public.comments (id, expense_id, author_id, body)
values (
  '66666666-6666-4666-8666-666666666601',
  '44444444-4444-4444-8444-444444444401',
  '11111111-1111-4111-8111-111111111102',
  'I covered ₹7,000 at check-in, Aarav paid ₹11,000 advance.'
)
on conflict (id) do nothing;

insert into public.activity_log (id, group_id, actor_id, action, entity_type, entity_id, metadata)
values (
  '77777777-7777-4777-8777-777777777701',
  '22222222-2222-4222-8222-222222222201',
  '11111111-1111-4111-8111-111111111101',
  'expense.created',
  'expense',
  '44444444-4444-4444-8444-444444444401',
  '{"amount_paise": 1800000}'::jsonb
)
on conflict (id) do nothing;

insert into public.notifications (id, user_id, activity_id, title, body)
values (
  '88888888-8888-4888-8888-888888888801',
  '11111111-1111-4111-8111-111111111102',
  '77777777-7777-4777-8777-777777777701',
  'New expense in Goa Sem-Break ''26',
  'Aarav & Rohan added Anjuna Beach Villa (₹18,000.00).'
)
on conflict (id) do nothing;

commit;
