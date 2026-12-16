import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

test('hostel schema, relationships and group access', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const [owner, member, outsider, expense] = Array.from({ length: 4 }, () => randomUUID())
  const rows = async sql => (await db.query(sql)).rows
  const signIn = id => db.exec(`reset role; set role authenticated; set app.user_id = '${id}'`)

  // Emulate only the Supabase Auth objects referenced by the migration.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('app.user_id', true)::uuid
    $$;
    insert into auth.users values ('${owner}');
  `)
  const migration = new URL('../supabase/migrations/20261213000100_hostel_schema.sql', import.meta.url)
  await db.exec(await readFile(migration, 'utf8'))
  await db.exec(`insert into auth.users values ('${member}'), ('${outsider}')`)
  assert.equal((await rows('select * from profiles')).length, 3)

  await signIn(owner)
  await assert.rejects(rows("insert into groups(name) values ('   ')"), { code: '23514' })
  const [{ id: group }] = await rows("insert into groups(name) values ('Mess') returning id")
  assert.deepEqual(await rows('select name, owner_id from groups'), [{ name: 'Mess', owner_id: owner }])
  assert.equal((await rows('select user_id from group_members'))[0].user_id, owner)
  await db.exec("update profiles set display_name = 'Roommate'")
  await db.exec(`reset role; insert into group_members(group_id,user_id) values ('${group}','${member}')`)
  await db.exec(`
    insert into expenses(id,group_id,description,amount_paise,split_type,paid_by,created_by)
      values ('${expense}','${group}','Chai',301,'equal','${owner}','${owner}');
    insert into splits(group_id,expense_id,user_id,amount_paise) values
      ('${group}','${expense}','${owner}',151), ('${group}','${expense}','${member}',150);
  `)
  const pay = (recipient, amount) => db.exec(`insert into settlements(group_id,payer_id,recipient_id,amount_paise)
    values ('${group}','${member}','${recipient}',${amount})`)
  await pay(owner, 150)
  await assert.rejects(pay(outsider, 10), { code: '23503' })
  await assert.rejects(pay(member, 10), { code: '23514' })
  await assert.rejects(pay(owner, 0), { code: '23514' })

  await signIn(member)
  const counts = { groups: 1, group_members: 2, expenses: 1, splits: 2, settlements: 1 }
  for (const [table, count] of Object.entries(counts)) {
    assert.equal((await rows('select * from ' + table)).length, count, table)
  }
  assert.equal((await rows('select * from profiles')).length, 2)
  assert.deepEqual(await rows(`update profiles set display_name='Other' where id='${owner}' returning id`), [])
  await assert.rejects(pay(owner, 10), { code: '42501' })

  await signIn(outsider)
  assert.deepEqual(await rows('select id from profiles'), [{ id: outsider }])
  for (const table of Object.keys(counts)) assert.deepEqual(await rows('select * from ' + table), [])
  await assert.rejects(db.exec(`insert into group_members(group_id,user_id) values ('${group}','${outsider}')`), { code: '42501' })
  await db.exec('reset role; set role anon')
  await assert.rejects(rows('select * from profiles'), { code: '42501' })
})
