import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: 'browser.spec.js',
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: {
    channel: process.env.TEST_BROWSER || 'chrome',
    headless: true,
    launchOptions: { args: ['--disable-gpu', '--disable-background-networking'] },
    screenshot: 'only-on-failure',
  },
});
