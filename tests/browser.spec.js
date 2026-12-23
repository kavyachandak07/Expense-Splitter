import { expect, test } from '@playwright/test';
import { once } from 'node:events';
import express from 'express';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/database.js';

// Serve the production build on a free port, isolated from the developer's accounts.
let db, server;
test.beforeAll(async () => {
  db = await openDatabase({ filename: ':memory:' });
  const app = createApp(db);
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
});

for (const [device, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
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
    await capture('account');
    const email = device + '@example.org';
    await page.getByLabel('Full name').fill('Jatin Kumar');
    await page.getByLabel('Email address').fill(email);
    await page.locator('#password').fill('test-account-only');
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
    await button('Log out').click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await page.getByLabel('Email address').fill(email);
    await page.locator('#password').fill('test-account-only');
    await button('Log in').click();
    await expect(trip).toContainText('4 members');
    expect(errors).toEqual([]);
  });
}
