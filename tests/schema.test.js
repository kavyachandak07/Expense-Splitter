import { rupees, summarizeBalances } from '../src/balanceMath.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { hundredths, previewSplit } from '../src/splits.js'

test('split preview validates precision and distributes leftover paise', () => {
  assert.equal(hundredths('12.3'), 1230)
  for (const bad of ['', '-1', '1.001', '1e3']) assert.equal(hundredths(bad), null)
  assert.deepEqual(previewSplit(10000, 'equal', [null, null, null]), [3334, 3333, 3333])
  assert.deepEqual(previewSplit(1, 'percentage', [3333, 3333, 3334]), [0, 0, 1])
  assert.equal(previewSplit(10000, 'percentage', [9999]), null)
  assert.equal(previewSplit(10000, 'exact', [9999, null]), null)
})

test('hostel schema, relationships and group access', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const [owner, member, outsider] = Array.from({ length: 3 }, () => randomUUID())
  const rows = async sql => (await db.query(sql)).rows
  const signIn = id => db.exec(`reset role; set role authenticated; set app.user_id = '${id}'`)

  // Emulate only the Supabase Auth objects referenced by the migration.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key);
    create table auth.sessions(id uuid primary key, user_id uuid references auth.users on delete cascade, created_at timestamptz);
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('session_id', current_setting('app.session_id', true))
    $$;
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('app.user_id', true)::uuid
    $$;
    insert into auth.users values ('${owner}');
  `)
  const migrations = new URL('../supabase/migrations/', import.meta.url)
  const files = (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()
  for (const file of files) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'))
  }

  const balances = async () => (await rows('select group_balances() as result'))[0].result
  const net = async () => summarizeBalances(await balances(), owner).groups.get(group)
  const [invites] = await rows("select relrowsecurity from pg_class where oid = 'hostel_private.group_invites'::regclass")
  assert.equal(invites.relrowsecurity, true)
  await db.exec(`insert into auth.users values ('${member}'), ('${outsider}')`)
  assert.equal((await rows('select * from profiles')).length, 3)

  await signIn(owner)
  await assert.rejects(rows("insert into groups(name) values ('   ')"), { code: '23514' })
  const [{ id: group }] = await rows("insert into groups(name) values ('Mess') returning id")
  assert.deepEqual(await rows('select name, owner_id from groups'), [{ name: 'Mess', owner_id: owner }])
  assert.equal((await rows('select user_id from group_members'))[0].user_id, owner)
  await db.exec("update profiles set display_name = 'Roommate'")
  const invite = async () => (await rows(`select create_group_invite('${group}') as code`))[0].code
  const join = code => rows(`select join_group('${code}') as id`)
  const remove = id => rows(`select remove_group_member('${group}', '${id}')`)
  await assert.rejects(remove(owner), /Cannot remove owner/)
  await invite()
  await db.exec("reset role; update hostel_private.group_invites set expires_at = now() - interval '1 day'")
  const [{ code: expired }] = await rows('select code from hostel_private.group_invites')
  await signIn(member)
  await assert.rejects(join(expired), /Invalid or expired/)
  await signIn(owner)
  const replaced = await invite()
  const code = await invite()
  await assert.rejects(join(code), /Already a member/)
  await signIn(member)
  await assert.rejects(join(replaced), /Invalid or expired/)
  assert.deepEqual(await join(code), [{ id: group }])
  await assert.rejects(invite(), /Only the group owner/)
  await assert.rejects(remove(owner), /Only the group owner/)
  await assert.rejects(rows('select * from hostel_private.group_invites'), { code: '42501' })
  await signIn(outsider)
  await assert.rejects(join(code), /Invalid or expired/)
  await signIn(owner)
  const second = await invite()
  await signIn(outsider)
  await join(second)
  await signIn(owner)
  await remove(outsider)
  const add = (ids, amount = 301, payer = owner) => db.query(
    "select add_equal_expense($1,'Chai',$2,$3,$4) as id", [group, amount, payer, ids])
  await assert.rejects(add([]), /distinct participants/)
  await assert.rejects(add([member, member]), /distinct participants/)
  await assert.rejects(add([owner, outsider]), /current group members/)
  await assert.rejects(add([member], 100, outsider), /current group members/)
  await assert.rejects(add([owner], 0), { code: '23514' })
  assert.equal((await net()).get(owner), 0n)
  await t.test('editing a settled bill credits the original payment in both directions', async () => {
    await db.exec('begin')
    try {
      const { rows: [bill] } = await add([owner, member], 50000)
      await signIn(member)
      await db.query('select record_settlement($1,$2,25000,-25000,25000,$3)', [group, owner, randomUUID()])
      await signIn(owner)
      assert.equal((await net()).get(member), 0n)

      const revise = (revision, total) => db.query(
        "select edit_expense($1,$2,'Dinner',$3,$4,$5,'equal',null)",
        [bill.id, revision, total, owner, [owner, member]])
      await revise(0, 60000)
      assert.equal((await net()).get(member), -5000n)
      assert.equal((await net()).get(owner), 5000n)
      await revise(1, 40000)
      assert.equal((await net()).get(member), 5000n)
      assert.equal((await net()).get(owner), -5000n)
      assert.deepEqual(await rows('select amount_paise::int as paid from settlements'), [{ paid: 25000 }])
    } finally {
      await db.exec('rollback')
    }
  })

  await add([owner, member])
  await assert.rejects(remove(member), /Outstanding balance/)
  assert.equal((await net()).get(owner), 150n)
  assert.equal((await net()).get(member), -150n)
  assert.deepEqual(await rows('select user_id, amount_paise::int as amount from splits order by amount desc'),
    [{ user_id: owner, amount: 151 }, { user_id: member, amount: 150 }])
  await db.exec('reset role')
  const pay = (recipient, amount) => db.exec(`insert into settlements(group_id,payer_id,recipient_id,amount_paise)
    values ('${group}','${member}','${recipient}',${amount})`)
  const paymentId = randomUUID()
  const record = (recipient = owner, amount = 150, expected = -150, id = paymentId) =>
    db.query('select record_settlement($1,$2,$3,$4,150,$5)', [group, recipient, amount, expected, id])
  await signIn(outsider)
  await assert.rejects(record(), /membership required/)
  await signIn(owner)
  await assert.rejects(record(member), /no longer matches/)
  await signIn(member)
  await assert.rejects(record(member), /Invalid payment/)
  await assert.rejects(record(outsider), /no longer matches/)
  await assert.rejects(record(owner, 0), /Invalid payment/)
  await assert.rejects(record(owner, 151), /no longer matches/)
  await assert.rejects(record(owner, 150, -200), /no longer matches/)
  await record()
  await record()
  await assert.rejects(record(owner, 150, -150, randomUUID()), /no longer matches/)
  assert.deepEqual(await rows('select payer_id, recipient_id from settlements'),
    [{ payer_id: member, recipient_id: owner }])
  await db.exec('reset role')
  await assert.rejects(pay(outsider, 10), /current group members/)
  await assert.rejects(pay(member, 10), { code: '23514' })
  await assert.rejects(pay(owner, 0), { code: '23514' })
  await signIn(owner)
  assert.equal((await net()).get(owner), 0n)
  assert.equal((await net()).get(member), 0n)
  await t.test('deletion requires recent login and zero debt, preserves history and revokes access', async () => {
    const session = randomUUID()
    const close = (id = owner) => db.query('select delete_my_account($1)', [id])
    async function rejected(run, expected) {
      await db.exec('savepoint attempt')
      await assert.rejects(run(), expected)
      await db.exec('rollback to attempt')
    }
    await db.exec('begin')
    await db.exec(`reset role; insert into auth.sessions values ('${session}', '${owner}', now() - interval '1 hour');
      set app.session_id = '${session}'`)
    await signIn(owner)
    await rejected(() => close(), /Recent sign-in required/)
    await db.exec('reset role; update auth.sessions set created_at = now()')
    await signIn(member)
    await rejected(() => close(member), /Recent sign-in required/)
    await rejected(() => close(owner), /Recent sign-in required/)
    await signIn(owner)
    const extra = await add([member], 100)
    await rejected(() => close(), /Outstanding balance/)
    await db.query('select delete_expense($1,0)', [extra.rows[0].id])
    await rows("insert into groups(name) values ('Solo')")
    await close()
    for (const table of ['groups', 'profiles', 'expenses', 'settlements']) {
      assert.deepEqual(await rows('select * from ' + table), [])
    }
    await rejected(() => rows("insert into groups(name) values ('New')"), /Account unavailable/)
    await signIn(member)
    assert.deepEqual(await rows('select owner_id from groups'), [{ owner_id: member }])
    assert.equal((await rows('select * from expenses')).length, 1)
    assert.equal((await rows('select * from settlements')).length, 1)
    assert.equal((await net()).get(member), 0n)
    const token = await invite()
    await signIn(owner)
    await rejected(() => join(token), /Account unavailable/)
    await db.exec('reset role')
    assert.deepEqual(await rows(`select id from auth.users where id = '${owner}'`), [])
    assert.deepEqual(await rows(`select display_name, auth_id from profiles where id = '${owner}'`),
      [{ display_name: null, auth_id: null }])
    await db.exec('set role anon')
    await rejected(() => close(), { code: '42501' })
    await db.exec('rollback')
  })
  const stale = await invite()
  await remove(member)
  assert.equal((await net()).has(member), false)
  assert.equal((await rows('select * from settlements')).length, 1)
  const bill = (await rows('select id from expenses'))[0]
  await assert.rejects(db.query('select delete_expense($1,0)', [bill.id]), /current group members/)
  await assert.rejects(add([owner, member]), /current group members/)
  await signIn(member)
  for (const table of ['groups', 'group_members', 'expenses', 'splits', 'settlements']) {
    assert.deepEqual(await rows('select * from ' + table), [])
  }
  await assert.rejects(add([owner]), /membership required/)
  await assert.rejects(join(stale), /Invalid or expired/)
  await signIn(owner)
  const fresh = await invite()
  await signIn(member)
  await join(fresh)
  assert.equal((await net()).get(member), 0n)

  await signIn(member)
  const counts = { groups: 1, group_members: 2, expenses: 1, splits: 2, settlements: 1 }
  for (const [table, count] of Object.entries(counts)) {
    assert.equal((await rows('select * from ' + table)).length, count, table)
  }
  assert.equal((await rows('select * from profiles')).length, 2)
  assert.deepEqual(await rows(`update profiles set display_name='Other' where id='${owner}' returning id`), [])
  await assert.rejects(pay(owner, 10), { code: '42501' })

  const custom = (method, entries, amount = 10001, ids = [owner, member]) => db.query(
    "select add_custom_expense($1,'Dinner',$2,$3,$4,$5,$6) as id",
    [group, amount, owner, ids, method, entries])
  for (const [method, entries] of [
    ['exact', [10000, 0]], ['percentage', [6000, 4001]], ['exact', [-1, 10002]],
    ['percentage', [null, 10000]], ['percentage', [10000]], ['other', [10000, 0]],
  ]) await assert.rejects(custom(method, entries), /Invalid split/)
  await assert.rejects(custom('exact', [1, 10000], 10001, [owner, outsider]), /current group members/)
  assert.equal((await rows('select * from expenses')).length, 1)
  for (const [method, entries] of [
    ['exact', [7000, 3001]], ['percentage', [5000, 5000]], ['percentage', [3325, 6675]],
  ]) {
    const { rows: [{ id }] } = await custom(method, entries)
    const saved = await rows(`select user_id, amount_paise::int as amount, percentage_bps from splits
      where expense_id='${id}' order by user_id='${owner}' desc`)
    assert.deepEqual(saved.map(s => s.amount), previewSplit(10001, method, entries))
    assert.deepEqual(saved.map(s => s.percentage_bps), method === 'exact' ? [null, null] : entries)
  }

  const original = (await rows("select id, created_at from expenses where description='Chai'"))[0]
  const edit = (revision, method, entries, ids = [owner, member]) => db.query(
    "select edit_expense($1,$2,'Tea',501,$3,$4,$5,$6)",
    [original.id, revision, member, ids, method, entries])
  const erase = revision => db.query('select delete_expense($1,$2)', [original.id, revision])
  const shares = () => rows(`select amount_paise::int as amount from splits
    where expense_id='${original.id}' order by user_id='${owner}' desc`)
  await assert.rejects(edit(0, 'equal', []), /unavailable/)
  await assert.rejects(erase(0), /unavailable/)
  await signIn(owner)
  const beforeEdit = (await net()).get(owner)
  await edit(0, 'exact', [400, 101])
  await assert.rejects(edit(1, 'percentage', [5000, 6000]), /Invalid split/)
  await assert.rejects(edit(0, 'equal', []), /unavailable/)
  await assert.rejects(erase(0), /unavailable/)
  assert.deepEqual(await shares(), [{ amount: 400 }, { amount: 101 }])
  await edit(1, 'percentage', [6000, 4000])
  assert.deepEqual(await shares(), [{ amount: 301 }, { amount: 200 }])
  await edit(2, 'equal', [], [member])
  assert.deepEqual(await shares(), [{ amount: 501 }])
  assert.deepEqual(await rows("select id, created_at from expenses where description='Tea'"), [original])
  assert.equal((await rows('select id from expenses')).length, 4)
  assert.equal((await net()).get(owner), beforeEdit - 150n)
  await erase(3)
  assert.equal((await net()).get(owner), beforeEdit - 150n)
  assert.deepEqual(await shares(), [])
  assert.equal((await rows('select id from expenses')).length, 3)
  assert.equal((await rows('select * from splits')).length, 6)

  await signIn(outsider)
  assert.deepEqual(await balances(), [])
  assert.deepEqual(await rows('select id from profiles'), [{ id: outsider }])
  await assert.rejects(add([owner]), /Group membership required/)
  await assert.rejects(custom('percentage', [6000, 4000]), /Group membership required/)
  for (const table of Object.keys(counts)) assert.deepEqual(await rows('select * from ' + table), [])
  await assert.rejects(db.exec(`insert into group_members(group_id,user_id) values ('${group}','${outsider}')`), { code: '42501' })
  await db.exec('reset role; set role anon')
  await assert.rejects(balances(), { code: '42501' })
  await assert.rejects(record(), { code: '42501' })
  await assert.rejects(erase(0), { code: '42501' })
  await assert.rejects(edit(0, 'equal', []), { code: '42501' })
  await assert.rejects(add([owner]), { code: '42501' })
  await assert.rejects(custom('percentage', [6000, 4000]), { code: '42501' })
  await assert.rejects(join(code), { code: '42501' })
  await assert.rejects(rows('select * from profiles'), { code: '42501' })
})

test('dashboard separates groups, ignores other users and preserves paise', () => {
  const totals = summarizeBalances([
    { group_id: 'a', user_id: 'me', paise: '9007199254740993' },
    { group_id: 'b', user_id: 'me', paise: '-501' },
    { group_id: 'b', user_id: 'other', paise: '501' },
  ], 'me')
  assert.equal(totals.owed, 9007199254740993n)
  assert.equal(rupees(totals.owe), '₹5.01')
})
