import { expect, test } from '@playwright/test';
import { once } from 'node:events';
import express from 'express';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/database.js';
import { createMailer } from '../server/emailCodes.js';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Serve the production build on a free port, isolated from the developer's accounts.
let db, server, outbox;
test.beforeAll(async () => {
  db = await openDatabase({ filename: ':memory:' });
  outbox = await mkdtemp(join(tmpdir(), 'splittab-test-mail-'));
  const app = createApp(db, { mailer: createMailer({}, outbox) });
  app.use(express.static('dist'));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
});
test.afterAll(async () => {
  if (server) {
    const closed = once(server, 'close');
    server.close();
    await closed;
  }
  await db?.close();
  if (outbox) await rm(outbox, { recursive: true, force: true });
});

test('Google provider button signs in and restores the local session', async ({ page }) => {
  const google = {
    clientId: 'test-client',
    verify: async credential => ({
      sub: 'test-sub', nonce: credential, email_verified: true, email: 'test@example.org', hd: 'example.org', name: 'Test',
    }),
  };
  const app = createApp(db, { google });
  app.use(express.static('dist'));
  const local = app.listen(0, '127.0.0.1');
  await once(local, 'listening');
  try {
    // Exercise the real client callback and session routes with an offline provider.
    await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
      contentType: 'application/javascript',
      body: `window.google = { accounts: { id: {
        initialize(options) { this.options = options; },
        renderButton(container) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = 'Test Google account';
          button.onclick = () => this.options.callback({ credential: this.options.nonce });
          container.append(button);
        }
      } } };`,
    }));
    await page.goto('http://127.0.0.1:' + local.address().port);
    await page.getByRole('button', { name: 'Test Google account' }).click();
    await expect(page.getByRole('heading', { name: 'My groups' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'My groups' })).toBeVisible();
  } finally {
    local.close();
    local.closeAllConnections();
  }
});

test('Goa animation keeps its playback state across tabs and respects motion preferences', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const button = name => page.getByRole('button', { name, exact: true });
  const video = page.locator('.goa-clip video');
  const requests = [];
  page.on('request', request => {
    if (request.resourceType() === 'media') requests.push(request.url());
  });
  await page.goto('http://127.0.0.1:' + server.address().port);
  await expect(page.locator('.goa-clip')).toBeVisible();
  await expect(video).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.goa-scene')).toBeHidden();
  expect(requests).toEqual([]);

  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(button('Pause Goa animation')).toBeVisible();
  await expect(video).toHaveJSProperty('muted', true);
  await expect(video).toHaveJSProperty('loop', true);
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0);
  await button('Pause Goa animation').click();
  for (const tab of ['Password', 'Email OTP', 'Register']) {
    await button(tab).click();
    await expect(video).toHaveJSProperty('paused', true);
    await expect(button('Play Goa animation')).toBeVisible();
  }
  await button('Play Goa animation').click();
  await expect(button('Pause Goa animation')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(video).toHaveCount(0);
  await expect(page.locator('.goa-clip')).toBeVisible();
});

for (const [device, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
  async function expectFeatures(page) {
    const features = page.getByRole('list', { name: 'SplitTab features' });
    await expect(features.getByRole('listitem').filter({ visible: true })).toHaveText([
      /Add friends by name/, /Preview a split/, /QR codes.*your UPI app/,
    ]);
    if (device === 'desktop') await expect(features).toBeInViewport({ ratio: 1 });
  }

  test(device + ' signup verification, email OTP login and forgot password', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    const button = name => page.getByRole('button', { name, exact: true });
    const email = device + '@example.test';
    const address = page.getByLabel('Email address');
    const password = page.locator('#password');
    async function enterCode(purpose) {
      const code = page.getByLabel('6-digit code', { exact: true });
      await expect(code).toBeVisible();
      const message = await readFile(join(outbox, purpose + '.txt'), 'utf8');
      expect(message).toContain('To: ' + email);
      const digits = message.match(/Use (\d{6}) to/)[1];
      await expect(page.locator('body')).not.toContainText(digits);
      await code.fill(digits);
    }
    await page.goto('http://127.0.0.1:' + server.address().port);
    await button('Continue with Google').click();
    await expect(page.getByRole('status').filter({ hasText: 'client ID' })).toBeVisible();
    await page.getByLabel('Full name').fill('Nisha');
    await address.fill(email);
    await password.fill('first-password');
    await button('Create account').click();
    await enterCode('signup');
    await button('Verify and create account').click();
    await button('Log out').click();
    await button('Email OTP').click();
    await expect(password).toHaveCount(0);
    await expectFeatures(page);
    await page.screenshot({ path: testInfo.outputPath('otp.png'), fullPage: true, animations: 'disabled' });
    await address.fill(email);
    await button('Send verification code').click();
    await enterCode('login');
    await expect(page.getByRole('button', { name: /Resend in/ })).toBeDisabled();
    await button('Verify and log in').click();
    await button('Log out').click();
    await button('Forgot password?').click();
    await address.fill(email);
    await button('Send reset code').click();
    await enterCode('reset');
    await password.fill('changed-password');
    await button('Reset password').click();
    await expect(page.getByText(/Password changed/)).toBeVisible();
    await expect(address).toHaveValue(email);
    await password.fill('changed-password');
    await button('Log in').click();
    await expect(page.getByRole('heading', { name: 'My groups' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test(device + ' inline UPI handoff and local QR', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    const requests = [];
    await page.route('**/api/session', route => route.fulfill({ json: {
      user: { name: 'Priya' },
      groups: [{ name: 'Goa Trip', id: 'trip', category: 'Trip', members: ['Priya', 'Jatin', 'Kunal'] }],
    } }));
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.getByRole('button', { name: /Goa Trip/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const button = name => page.getByRole('button', { name, exact: true });
    const panel = page.getByRole('region', { name: 'Pay via UPI' });
    const pay = panel.getByRole('link');
    const recipient = panel.getByLabel('Recipient name');
    const address = panel.getByLabel('UPI ID');
    const amount = panel.getByLabel('Amount');
    await button('Pay via UPI').click();
    await expect(recipient).toHaveValue('');
    await recipient.fill('Jatin Kumar');
    await address.fill('test@bank&am=500');
    await amount.fill('400');
    await expect(pay).toHaveCount(0);
    await expect(button('Show QR code')).toBeDisabled();
    await button('Pay Jatin').click();
    await expect(recipient).toHaveValue('Jatin');
    await expect(address).toHaveValue('');
    await expect(amount).toHaveValue('');
    await page.evaluate(() => document.fonts.ready);
    page.on('request', request => requests.push(request.url()));
    await recipient.fill('Jatin Kumar');
    await address.fill('example@bank');
    await amount.fill('400.015');
    await expect(pay).toHaveCount(0);
    await amount.fill('400.5');
    await expect(pay).toHaveAttribute('href', 'upi://pay?pa=example%40bank&pn=Jatin%20Kumar&am=400.50&cu=INR');
    await button('Show QR code').click();
    const qr = panel.locator('.upi-qr svg');
    await expect(qr).toBeVisible();
    await expect(panel).toContainText('Jatin Kumar · ₹400.50');
    await expect(panel).toContainText('example@bank');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath('settle-up.png'), fullPage: true });
    await amount.fill('0');
    await expect(qr).toHaveCount(0);
    await expect(pay).toHaveCount(0);
    await amount.fill('25');
    // Never launch a real payment app from a test.
    await pay.evaluate(link => link.addEventListener('click', event => event.preventDefault()));
    await pay.click();
    await expect(panel.getByRole('status')).toContainText('hasn’t recorded');
    await button('Pay Kunal').click();
    await expect(recipient).toHaveValue('Kunal');
    await expect(address).toHaveValue('');
    await expect(amount).toHaveValue('');
    await button('Cancel payment to Kunal').click();
    await expect(panel).toHaveCount(0);
    expect(requests).toEqual([]);
    await button('Add expense').click();
    await expect(page.getByRole('heading', { name: 'Add Expense' })).toBeVisible();
  });

  test(device + ' optional mobile signup and password login', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    const button = name => page.getByRole('button', { name, exact: true });
    const mobile = page.getByLabel('Mobile number');
    const number = device === 'desktop' ? '9876543210' : '8765432109';
    const email = device + '-mobile@example.org';
    const password = page.locator('#password');
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.getByLabel('Full name').fill('Priya');
    await expect(mobile).not.toHaveAttribute('required', '');
    await mobile.fill('1234');
    await page.getByLabel('Email address').fill(email);
    await password.fill('test-account-only');
    await button('Create account').click();
    await expect(mobile).toBeFocused();
    await expect(page.getByRole('alert')).toContainText('10-digit');
    await mobile.fill('+91 ' + number.slice(0, 5) + ' ' + number.slice(5));
    await button('Create account').click();
    await button('Create a group').click();
    await page.getByLabel('Group name').fill('Mobile trip');
    await button('Create group').click();
    const group = page.getByRole('button', { name: /Mobile trip/ });
    await expect(group).toBeVisible();
    await button('Log out').click();
    await page.getByLabel('Email address').fill(email);
    await password.fill('test-account-only');
    await button('Show password').click();
    await button('Use mobile').click();
    await expect(button('Use email')).toBeVisible();
    await expect(button('Password')).toHaveAttribute('aria-pressed', 'true');
    await expectFeatures(page);
    await expect(page.getByLabel('Email address')).toHaveCount(0);
    await expect(password).toHaveValue('');
    await expect(password).toHaveAttribute('type', 'password');
    await expect(mobile).toHaveAttribute('type', 'tel');
    await page.screenshot({ path: testInfo.outputPath('mobile-login.png'), fullPage: true });
    await mobile.fill(number);
    await password.fill('wrong-password');
    await button('Log in').click();
    await expect(page.getByRole('alert')).toContainText('Incorrect mobile number or password');
    await password.fill('test-account-only');
    await button('Log in').click();
    await expect(group).toBeVisible();
    await button('Log out').click();
    await page.getByLabel('Email address').fill(email);
    await password.fill('test-account-only');
    await button('Log in').click();
    await expect(group).toBeVisible();
  });

  test(device + ' account and group flow', async ({ page }, testInfo) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize({ width, height });
    const button = name => page.getByRole('button', { name, exact: true });
    const capture = async name => {
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: testInfo.outputPath(name + '.png'), fullPage: true });
    };
    await page.goto('http://127.0.0.1:' + server.address().port);
    await expect(button('Create account')).toBeVisible();
    await expectFeatures(page);
    if (device === 'desktop') {
      await expect(button('Pause Goa animation')).toBeVisible();
    } else {
      await expect(page.locator('.goa-clip video')).toHaveCount(0);
    }
    await capture('account');
    await button('Create account').click();
    await expect(page.getByLabel('Full name')).toBeFocused();
    await expect(page.getByRole('alert')).toHaveCount(3);
    const email = device + '@example.org';
    await page.getByLabel('Email address').fill(email);
    await page.locator('#password').fill('short');
    await button('Show password').click();
    await button('Log in').click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expectFeatures(page);
    await expect(page.getByLabel('Email address')).toHaveValue(email);
    await expect(page.locator('#password')).toHaveValue('');
    await expect(page.locator('#password')).toHaveAttribute('type', 'password');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await capture('login');
    await button('Sign up').click();
    await expectFeatures(page);
    await page.getByLabel('Full name').fill('Jatin Kumar');
    await page.locator('#password').fill('test-account-only');
    await expect(page.locator('.password-guide')).toHaveClass(/met/);
    await button('Show password').click();
    await expect(page.locator('#password')).toHaveAttribute('type', 'text');
    await button('Hide password').click();
    await button('Create account').click();
    await expect(button('Create a group')).toBeVisible();
    await capture('empty');
    await button('Create a group').click();
    await page.getByLabel('Group name').fill('Rishikesh weekend');
    await page.getByLabel('Friend’s name').fill('Aisha');
    await button('Add').click();
    await page.getByLabel('Friend’s name').fill('Naman');
    await capture('new-group');
    await button('Create group').click();
    const trip = page.getByRole('button', { name: /Rishikesh weekend/ });
    await expect(trip).toContainText('3 members');
    await trip.click();
    await page.getByLabel('Friend’s name').fill('Dev');
    await button('Add').click();
    await expect(page.getByText('Dev', { exact: true })).toBeVisible();
    await button('Done').click();
    await page.reload();
    await expect(trip).toContainText('4 members');
    await button('New group').click();
    await page.getByLabel('Group name').fill('Hostel room');
    await button('Home').click();
    await button('Create group').click();
    await expect(page.getByText('Hostel room')).toBeVisible();
    await capture('groups');
    const search = page.getByRole('searchbox', { name: 'Search groups' });
    await search.fill('aISHa');
    await expect(trip).toBeVisible();
    await expect(page.getByText('Hostel room')).toHaveCount(0);
    await search.fill('no matching group');
    await button('Clear search').click();
    await expect(page.getByText('Hostel room')).toBeVisible();
    await page.getByRole('article', { name: 'Rishikesh weekend' }).getByRole('button', { name: 'Split a bill' }).click();
    await page.getByLabel('Amount (₹)').fill('100.01');
    await expect(page.locator('.split-row strong')).toHaveText(['₹25.01', '₹25.00', '₹25.00', '₹25.00']);
    await capture('expense');
    await button('Exact').click();
    const share = page.getByRole('spinbutton', { name: 'Aisha', exact: true });
    await share.fill('40');
    await expect(page.getByRole('status')).toContainText('₹60.01 left');
    await button('Percentage').click();
    await share.fill('101');
    await expect(share).toHaveAttribute('aria-invalid', 'true');
    await share.fill('50');
    await expect(page.getByRole('status')).toContainText('50% left');
    await button('Exact').click();
    await expect(share).toHaveValue('40');
    await button('Back to Rishikesh weekend').click();
    await capture('group-detail');
    await button('Done').click();
    await button('Log out').click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await page.getByLabel('Email address').fill(email);
    await page.locator('#password').fill('test-account-only');
    await button('Log in').click();
    await expect(trip).toContainText('4 members');
    await button('Mobile login').click();
    const dialog = page.getByRole('dialog', { name: 'Mobile login' });
    const number = device === 'desktop' ? '7654321098' : '6543210987';
    await dialog.getByLabel('Mobile number').fill(number);
    await dialog.getByLabel('Current password').fill('test-account-only');
    await button('Save number').click();
    await expect(dialog.getByRole('status')).toContainText('Mobile number saved');
    await expect(dialog).toContainText(number.slice(-4));
    await capture('mobile-settings');
    await button('Close').click();
    await button('Log out').click();
    await button('Use mobile').click();
    await page.getByLabel('Mobile number').fill(number);
    await page.locator('#password').fill('test-account-only');
    await button('Log in').click();
    await expect(trip).toContainText('4 members');
    await button('Mobile login').click();
    await dialog.getByLabel('Current password').fill('test-account-only');
    await button('Remove number').click();
    await expect(dialog.getByRole('status')).toContainText('Mobile login removed');
    expect(errors).toEqual([]);
  });
}
