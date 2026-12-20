import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: '320', width: 320, height: 640 },
  { name: '360', width: 360, height: 780 },
  { name: '390', width: 390, height: 844 },
  { name: '412', width: 412, height: 915 },
  { name: '768', width: 768, height: 1024 },
  { name: '820', width: 820, height: 1180 },
  { name: '1024', width: 1024, height: 800 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1920', width: 1920, height: 1080 },
  { name: 'landscape-844x390', width: 844, height: 390 },
] as const;

function attachConsoleListeners(
  page: Page,
  consoleErrors: string[],
  pageErrors: string[]
) {
  page.on('console', (msg) => {
    if (
      (msg.type() === 'error' || msg.type() === 'warning') &&
      !msg.text().includes('Service Worker registration blocked by Playwright')
    ) {
      consoleErrors.push(`${msg.type()}: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
}

async function assertClean(page: Page, consoleErrors: string[], pageErrors: string[]) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(overflow).toBe(false);

  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await expect(page.locator('h1')).toBeVisible();
  expect(axe.violations).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
}

test.describe('Frontend Foundation', () => {
  test('connects to live FastAPI /api/v1/health & /health/db and serves PWA manifest', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (
        (msg.type() === 'error' || msg.type() === 'warning') &&
        !msg.text().includes('Service Worker registration blocked by Playwright')
      ) {
        consoleErrors.push(`${msg.type()}: ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/foundation');
    await expect(page.getByText('Healthy')).toBeVisible();
    await expect(page.getByText('Connected')).toBeVisible();
    await expect(page.getByText('splitit-api v0.1.0')).toBeVisible();

    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as { short_name: string };
    expect(manifest.short_name).toBe('SplitIt');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('supports System / Light / Dark modes, adaptive Sheet/Modal, Toast, and Zod form', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (
        (msg.type() === 'error' || msg.type() === 'warning') &&
        !msg.text().includes('Service Worker registration blocked by Playwright')
      ) {
        consoleErrors.push(`${msg.type()}: ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/foundation');
    await expect(page.locator('h1')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Switch theme to System' })
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.getByRole('button', { name: 'Open Sheet / Modal' }).click();
    await expect(page.getByRole('dialog')).toHaveAttribute('data-presentation', 'sheet');
    await page.getByRole('button', { name: 'Close dialog' }).click();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Switch theme to Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: 'Open Sheet / Modal' }).click();
    await expect(page.getByRole('dialog')).toHaveAttribute('data-presentation', 'modal');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByRole('status')).toContainText(
      'Confirmed from Sheet primitive'
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  for (const theme of ['dark', 'light'] as const) {
    for (const vp of VIEWPORTS) {
      test(`passes axe & zero overflow at ${vp.name} in ${theme} mode`, async ({
        browser,
      }) => {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];
        attachConsoleListeners(page, consoleErrors, pageErrors);

        try {
          await page.goto(`/foundation?theme=${theme}`);
          // Wait via DOM text before running AxeBuilder so Firefox does not hit Playwright locator/axe tree crashes.
          await page.waitForFunction(
            () =>
              document.body.innerText.includes('Healthy') &&
              document.body.innerText.includes('Connected')
          );
          await assertClean(page, consoleErrors, pageErrors);
          await expect(page.getByText('Healthy')).toBeVisible();
          await expect(page.getByText('Connected')).toBeVisible();
        } finally {
          await context.close();
        }
      });
    }
  }
});
