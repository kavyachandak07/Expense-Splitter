import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { openDatabase } from '../server/database.js';
import { createMailer } from '../server/emailCodes.js';
import nodemailer from 'nodemailer';
import { createApp } from '../server/app.js';

const jatin = { name: 'Jatin', email: 'Jatin@example.org', password: 'only-for-testing' };
const trip = { name: 'Rishikesh weekend', category: 'Trip', members: ['Asha', 'Dev'] };

async function setup(t, filename = ':memory:', options) {
  const db = await openDatabase({ filename });
  const server = createApp(db, options).listen(0, '127.0.0.1');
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

test('missing configuration never fakes delivery or a Google identity', async t => {
  const { api } = await setup(t);
  assert.equal((await api('email/request', { email: jatin.email, purpose: 'login' })).status, 503);
  assert.equal((await api('google', { credential: 'not-a-token' })).status, 503);
  assert.equal((await api('google/config')).body.clientId, null);
});

test('SMTP failure never creates a user or exposes a code, and delivery can be retried', async t => {
  const sent = [];
  t.mock.method(nodemailer, 'createTransport', options => {
    assert.equal(options.requireTLS, true);
    assert.equal(options.port, 587);
    return {
      async sendMail(message) {
        sent.push(message);
        if (sent.length === 1) throw new Error('Simulated delivery failure');
      },
    };
  });
  const mailer = createMailer({
    SMTP_HOST: 'smtp.example.org', SMTP_USER: 'test', SMTP_PASSWORD: 'test-only', SMTP_FROM: 'login@example.org',
  });
  const { api, db } = await setup(t, ':memory:', { mailer });
  const failed = await api('signup', jatin);
  assert.equal(failed.status, 503);
  assert.deepEqual(failed.body, { error: 'Email delivery failed. Please try again later.' });
  assert.equal(failed.cookie, undefined);
  assert.equal((await db.all('SELECT id FROM users')).length, 0);
  const pending = await api('signup', jatin);
  assert.equal(pending.status, 202);
  assert.equal(pending.body.preview, false);
  assert.equal(sent[1].to.address, jatin.email.toLowerCase());
  const code = sent[1].text.match(/Use (\d{6}) to/)[1];
  assert.equal((await api('email/verify', { ...pending.body, code })).status, 201);
});

test('email codes are purpose-bound, rate limited, single use and expire', async t => {
  let time = Date.now();
  const inbox = [];
  const mailer = { mode: () => 'smtp', send: (to, purpose, code) => inbox.push({ to, purpose, code }) };
  const { api, db } = await setup(t, ':memory:', { mailer, now: () => time });
  const email = 'jatin@example.org';
  const send = purpose => api('email/request', { email, purpose });
  const verify = (data, code, extra = {}) => api('email/verify', { ...data, code, ...extra });
  const pending = await api('signup', { ...jatin, mobile: '9876543210' });
  assert.equal(pending.status, 202);
  assert.equal(pending.cookie, undefined);
  assert.equal((await db.all('SELECT id FROM users')).length, 0);
  assert.equal(inbox[0].to, email);
  assert.match(inbox[0].code, /^\d{6}$/);
  assert.deepEqual(Object.keys(pending.body).sort(), ['challenge', 'email', 'preview', 'purpose', 'retryAfter']);
  const registered = await verify(pending.body, inbox[0].code);
  assert.equal(registered.status, 201);
  assert.equal(registered.body.user.mobileLast4, '3210');
  assert.equal((await verify(pending.body, inbox[0].code)).status, 400);
  const { body: group } = await api('groups', trip, registered.cookie);
  const unknown = await api('email/request', { email: 'unknown@example.org', purpose: 'login' });
  assert.equal(unknown.status, 202);
  assert.equal(inbox.length, 1);
  const login = (await send('login')).body;
  assert.equal((await verify(login, inbox[1].code, { purpose: 'reset', password: 'reset-123' })).status, 400);
  assert.equal((await api('email/resend', login)).status, 429);
  time += 61000;
  const resent = (await api('email/resend', login)).body;
  assert.equal((await verify(login, inbox[1].code)).status, 400);
  const sessions = await Promise.all([verify(resent, inbox[2].code), verify(resent, inbox[2].code)]);
  assert.deepEqual(sessions.map(r => r.status).sort(), [200, 400]);
  const active = sessions.find(r => r.status === 200);
  assert.deepEqual(active.body.groups, [group]);
  const expired = (await send('login')).body;
  time += 600001;
  assert.equal((await verify(expired, inbox.at(-1).code)).status, 400);
  const locked = (await send('login')).body;
  const right = inbox.at(-1).code;
  for (let i = 0; i < 5; i++) {
    assert.equal((await verify(locked, right === '000000' ? '111111' : '000000')).status, 400);
  }
  assert.equal((await verify(locked, right)).status, 400);
  time += 61000;
  const outstanding = (await send('login')).body;
  const reset = (await send('reset')).body;
  const password = 'replacement-password';
  assert.equal((await verify(reset, inbox.at(-1).code, { password: 'short' })).status, 400);
  assert.deepEqual((await verify(reset, inbox.at(-1).code, { password })).body, { reset: true });
  assert.equal((await verify(reset, inbox.at(-1).code, { password })).status, 400);
  assert.equal((await verify(outstanding, inbox.at(-2).code)).status, 400);
  for (const cookie of [registered.cookie, active.cookie]) {
    assert.equal((await api('session', undefined, cookie)).body.user, null);
  }
  assert.equal((await api('login', jatin)).status, 401);
  assert.deepEqual((await api('login', { mobile: '9876543210', password })).body.groups, [group]);
});

test('Google requires a verified, bound token and explicit password confirmation to link', async t => {
  let claims;
  const google = { clientId: 'test-client', verify: async token => {
    if (token !== 'test-provider-token') throw new Error('Invalid token');
    return claims;
  } };
  const { api, db } = await setup(t, ':memory:', { google });
  const config = await api('google/config');
  const signIn = (cookie, password) => api('google', { credential: 'test-provider-token', password }, cookie);
  claims = { sub: 'google-user', email: 'priya@gmail.com', name: 'Priya', email_verified: true };
  assert.equal((await signIn(config.cookie)).status, 401);
  claims.nonce = config.body.nonce;
  assert.equal((await api('google', { credential: 'fake' }, config.cookie)).status, 401);
  claims.email_verified = false;
  assert.equal((await signIn(config.cookie)).status, 401);
  claims.email_verified = true;
  const created = await signIn(config.cookie);
  assert.equal(created.body.user.email, claims.email);
  assert.equal((await signIn(config.cookie)).status, 401);
  const repeat = await api('google/config');
  claims.nonce = repeat.body.nonce;
  assert.deepEqual((await signIn(repeat.cookie)).body.user, created.body.user);
  const local = await api('signup', jatin);
  const link = await api('google/config');
  claims = { ...claims, sub: 'second', email: jatin.email, nonce: link.body.nonce };
  assert.equal((await signIn(link.cookie)).status, 403);
  claims.hd = 'example.org';
  const confirm = await signIn(link.cookie);
  assert.equal(confirm.body.confirmEmail, local.body.user.email);
  assert.equal(confirm.cookie, undefined);
  assert.equal((await signIn(link.cookie, 'incorrect')).status, 401);
  assert.deepEqual((await signIn(link.cookie, jatin.password)).body.user, local.body.user);
  assert.equal((await db.all('SELECT id FROM users')).length, 2);
});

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

test('mobile and email log into the same account, with one unique normalized number', async t => {
  const { api, db } = await setup(t);
  const { password } = jatin;
  const mobile = '9876543210';
  for (const bad of ['12345', '1234567890', '-9876543210', '+1 9876543210', '98765abc43210', 9876543210, {}]) {
    assert.equal((await api('signup', { ...jatin, mobile: bad })).status, 400);
    assert.equal((await api('login', { mobile: bad, password })).status, 400);
  }
  assert.equal((await api('signup', { ...jatin, email: '', mobile })).status, 400);
  const signup = await api('signup', { ...jatin, mobile: '+91 98765 43210' });
  assert.equal(signup.status, 201);
  assert.equal(signup.body.user.mobileLast4, '3210');
  assert.equal(signup.body.user.mobile, undefined);
  assert.deepEqual((await api('session', undefined, signup.cookie)).body, signup.body);
  const { body: group } = await api('groups', trip, signup.cookie);
  await api('logout', {}, signup.cookie);

  const duplicate = await api('signup', { ...jatin, email: 'new@example.org', mobile });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.cookie, undefined);
  assert.equal((await db.all('SELECT id FROM users')).length, 1);
  assert.equal((await db.all('SELECT mobile FROM mobile_logins'))[0].mobile, '+91' + mobile);
  assert.equal((await api('login', { ...jatin, mobile })).status, 400);
  const wrong = await api('login', { mobile, password: 'wrong-password' });
  const missing = await api('login', { mobile: '9876543211', password });
  assert.equal(wrong.status, 401);
  assert.equal(missing.status, 401);
  assert.deepEqual(wrong.body, missing.body);
  assert.equal(wrong.cookie, undefined);
  for (const credentials of [jatin, { mobile, password }, { mobile: '+91-98765-43210', password }]) {
    const login = await api('login', credentials);
    assert.equal(login.status, 200);
    assert.deepEqual(login.body, { user: signup.body.user, groups: [group] });
  }
});

test('email-only accounts can add, replace and remove a mobile login with their own password', async t => {
  const { api } = await setup(t);
  const { cookie } = await api('signup', { ...jatin, mobile: '' });
  const { password } = jatin;
  const mobile = '9876543210';
  const change = value => api('account/mobile', { mobile: value, password }, cookie);
  assert.equal((await api('account/mobile', { mobile, password })).status, 401);
  assert.equal((await api('account/mobile', { mobile, password: 'wrong-password' }, cookie)).status, 403);
  assert.equal((await api('login', { mobile, password })).status, 401);
  assert.equal((await change(mobile)).body.mobileLast4, '3210');
  assert.equal((await api('session', undefined, cookie)).body.user.mobileLast4, '3210');
  const taken = '8765432109';
  await api('signup', { ...jatin, email: 'other@example.org', mobile: taken });
  assert.equal((await change(taken)).status, 409);
  assert.equal((await change(undefined)).status, 400);
  assert.equal((await change('')).status, 400);
  assert.equal((await api('login', { mobile, password })).status, 200);
  const replacement = '7654321098';
  assert.equal((await change(replacement)).body.mobileLast4, '1098');
  assert.equal((await api('login', { mobile, password })).status, 401);
  assert.equal((await api('login', { mobile: replacement, password })).status, 200);
  assert.equal((await change(null)).body.mobileLast4, null);
  assert.equal((await api('login', { mobile: replacement, password })).status, 401);
  assert.equal((await api('login', jatin)).status, 200);
});

test('group data survives a database restart and belongs only to its owner', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'splittab-test-'));
  const file = join(dir, 'test.sqlite');
  try {
    const first = await setup(t, file);
    const mobile = '8765432109';
    const { cookie } = await first.api('signup', { ...jatin, mobile });
    const { status, body: group } = await first.api('groups', trip, cookie);
    assert.equal(status, 201);
    assert.deepEqual(group.members, ['Jatin', 'Asha', 'Dev']);
    await first.close();

    const { api, close } = await setup(t, file);
    assert.deepEqual((await api('session', undefined, cookie)).body.groups, [group]);
    const byMobile = await api('login', { mobile, password: jatin.password });
    assert.deepEqual(byMobile.body.groups, [group]);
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
