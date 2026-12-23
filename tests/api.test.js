import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { openDatabase } from '../server/database.js';
import { createApp } from '../server/app.js';

const jatin = { name: 'Jatin', email: 'Jatin@example.org', password: 'only-for-testing' };
const trip = { name: 'Rishikesh weekend', category: 'Trip', members: ['Asha', 'Dev'] };

async function setup(t, filename = ':memory:') {
  const db = await openDatabase({ filename });
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let stopped = false;
  async function close() {
    if (stopped) return;
    stopped = true;
    const closed = once(server, 'close');
    server.close();
    await closed;
    await db.close();
  }
  t.after(close);
  async function api(path, data, cookie = '', headers = {}) {
    const res = await fetch(origin + '/api/' + path, {
      method: data ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', cookie, ...headers },
      body: JSON.stringify(data),
    });
    const setCookie = res.headers.get('set-cookie');
    const body = res.status === 204 ? null : await res.json();
    return { status: res.status, body, setCookie, cookie: setCookie?.split(';')[0] };
  }
  return { api, db, close };
}

test('signup, session, logout and login keep secrets off the wire and out of storage', async t => {
  const { api, db } = await setup(t);
  const signup = await api('signup', jatin);
  assert.equal(signup.status, 201);
  assert.equal(signup.body.user.email, 'jatin@example.org');
  assert.deepEqual(Object.keys(signup.body.user).sort(), ['email', 'id', 'name']);
  assert.match(signup.setCookie, /HttpOnly/);
  assert.match(signup.setCookie, /SameSite=Lax/);
  const [user] = await db.all('SELECT * FROM users');
  assert.ok(!user.password_hash.includes(jatin.password));
  const [session] = await db.all('SELECT * FROM sessions');
  assert.ok(!signup.cookie.includes(session.token_hash));
  assert.deepEqual((await api('session', undefined, signup.cookie)).body, signup.body);
  assert.equal((await api('signup', { ...jatin, email: 'jatin@example.org' })).status, 409);
  assert.equal((await api('logout', {}, signup.cookie)).status, 204);
  assert.equal((await api('session', undefined, signup.cookie)).body.user, null);
  assert.equal((await api('login', { ...jatin, password: 'incorrect' })).status, 401);
  const login = await api('login', jatin);
  assert.equal(login.status, 200);
  assert.notEqual(login.cookie, signup.cookie);
  await db.batch([['UPDATE sessions SET expires_at = ?', [0]]]);
  assert.equal((await api('groups', trip, login.cookie)).status, 401);
});

test('group data survives a database restart and belongs only to its owner', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'splittab-test-'));
  const file = join(dir, 'test.sqlite');
  try {
    const first = await setup(t, file);
    const { cookie } = await first.api('signup', jatin);
    const { status, body: group } = await first.api('groups', trip, cookie);
    assert.equal(status, 201);
    assert.deepEqual(group.members, ['Jatin', 'Asha', 'Dev']);
    await first.close();

    const { api, close } = await setup(t, file);
    assert.deepEqual((await api('session', undefined, cookie)).body.groups, [group]);
    const friend = await api('signup', { ...jatin, email: 'other@example.org' });
    assert.deepEqual(friend.body.groups, []);
    const path = 'groups/' + group.id + '/members';
    assert.equal((await api(path, { name: 'Sam' }, friend.cookie)).status, 404);
    assert.equal((await api(path, { name: ' dev ' }, cookie)).status, 400);
    assert.equal((await api(path, { name: 'Sam' }, cookie)).status, 201);
    assert.deepEqual((await api('login', jatin)).body.groups[0].members, [...group.members, 'Sam']);
    await close();
  } finally {
    t.after(() => rmSync(dir, { recursive: true, force: true }));
  }
});

test('invalid input and cross-site submissions do not create records', async t => {
  const { api, db } = await setup(t);
  assert.equal((await api('signup', jatin, '', { origin: 'https://example.org' })).status, 403);
  assert.equal((await api('signup', { ...jatin, name: '  ' })).status, 400);
  assert.equal((await api('signup', { ...jatin, email: 'no' })).status, 400);
  assert.equal((await api('signup', { ...jatin, password: 'tiny' })).status, 400);
  assert.equal((await api('groups', trip)).status, 401);
  const { cookie } = await api('signup', jatin);
  for (const bad of [{ name: ' ' }, { category: 'xxx' }, { members: ['  '] },
    { members: ['JATIN'] }, { members: ['Asha', 'asha'] }, { members: Array(30).fill('X') }]) {
    assert.equal((await api('groups', { ...trip, ...bad }, cookie)).status, 400);
  }
  assert.deepEqual(await db.all('SELECT * FROM `groups`'), []);
  assert.deepEqual(await db.all('SELECT * FROM members'), []);
});

test('foreign keys prevent a payment from being assigned to another group', async t => {
  const { api, db } = await setup(t);
  const { cookie } = await api('signup', jatin);
  const { body: first } = await api('groups', trip, cookie);
  const { body: second } = await api('groups', { ...trip, name: 'Home' }, cookie);
  const [member] = await db.all('SELECT id FROM members WHERE group_id = ?', [first.id]);
  assert.throws(() => db.batch([
    ['INSERT INTO expenses VALUES (?, ?, ?, ?, ?, ?)', ['e1', first.id, member.id, 'Tea', 100, 1]],
    ['INSERT INTO expenses VALUES (?, ?, ?, ?, ?, ?)', ['e2', second.id, member.id, 'Tea', 100, 2]],
  ]), /FOREIGN KEY/);
  assert.deepEqual(await db.all('SELECT * FROM expenses'), []);
});
