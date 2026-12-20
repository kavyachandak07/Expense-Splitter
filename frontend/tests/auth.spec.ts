import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';

const MATRIX_VIEWPORTS = [
  { name: '320', width: 320, height: 640 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 800 },
  { name: '1440', width: 1440, height: 900 },
  { name: 'landscape-844x390', width: 844, height: 390 },
] as const;

const TINY_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

function makeMockJwt(userId: string, email: string): string {
  const b64 = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: userId,
    email,
    aud: 'authenticated',
    role: 'authenticated',
    iat: now,
    exp: now + 3600,
  })}.mock-signature`;
}

interface MockAuthState {
  userId: string;
  email: string;
  fullName: string;
  upiId: string | null;
  avatarUrl: string | null;
  confirmed: boolean;
}

async function installMockAuthAndMe(
  page: Page,
  initial?: Partial<MockAuthState>
): Promise<MockAuthState> {
  const state: MockAuthState = {
    userId: initial?.userId ?? '11111111-2222-4333-8444-555555555555',
    email: initial?.email ?? 'aarav.mehta@iitb.ac.in',
    fullName: initial?.fullName ?? 'Aarav Mehta',
    upiId: initial?.upiId ?? null,
    avatarUrl: initial?.avatarUrl ?? null,
    confirmed: initial?.confirmed ?? false,
  };

  const makeUserPayload = () => ({
    id: state.userId,
    aud: 'authenticated',
    role: 'authenticated',
    email: state.email,
    email_confirmed_at: state.confirmed ? '2026-12-08T12:00:00Z' : null,
    confirmed_at: state.confirmed ? '2026-12-08T12:00:00Z' : null,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {
      full_name: state.fullName,
      avatar_url: state.avatarUrl,
    },
    identities: [{ id: state.userId, provider: 'email' }],
    created_at: '2026-12-08T12:00:00Z',
    updated_at: '2026-12-08T12:00:00Z',
  });

  const makeSessionPayload = () => ({
    access_token: makeMockJwt(state.userId, state.email),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'mock-refresh-token',
    user: makeUserPayload(),
  });

  await page.routeWebSocket('**/realtime/v1/**', (ws) => {
    ws.onMessage((raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          topic?: string;
          event?: string;
          ref?: string;
        };
        if (msg.event === 'phx_join' || msg.event === 'heartbeat') {
          ws.send(
            JSON.stringify({
              topic: msg.topic ?? 'phoenix',
              event: 'phx_reply',
              payload: { status: 'ok', response: {} },
              ref: msg.ref ?? null,
            })
          );
        }
      } catch {
        // ignore non-JSON frames
      }
    });
  });

  await page.route('**/auth/v1/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    if (path.endsWith('/signup') && method === 'POST') {
      const body = route.request().postDataJSON() as {
        email?: string;
        data?: { full_name?: string };
      };
      state.email = (body.email ?? state.email).toLowerCase();
      state.fullName = body.data?.full_name ?? state.fullName;
      state.confirmed = false;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeUserPayload()),
      });
      return;
    }

    if (path.endsWith('/verify') && method === 'POST') {
      const body = route.request().postDataJSON() as { token?: string };
      if (body.token !== '482910') {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'otp_invalid',
            error_description: 'Token has expired or is invalid',
            msg: 'Token has expired or is invalid',
          }),
        });
        return;
      }
      state.confirmed = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeSessionPayload()),
      });
      return;
    }

    if (path.endsWith('/resend') && method === 'POST') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }

    if (path.endsWith('/otp') && method === 'POST') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }

    if (path.endsWith('/reauthenticate')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeUserPayload()),
      });
      return;
    }

    if (path.endsWith('/token') && method === 'POST') {
      const body = route.request().postDataJSON() as {
        email?: string;
        password?: string;
      };
      if (url.searchParams.get('grant_type') === 'password') {
        if (body.password === 'wrongpass1') {
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({
              error: 'invalid_grant',
              error_description: 'Invalid login credentials',
              msg: 'Invalid login credentials',
            }),
          });
          return;
        }
        if (!state.confirmed) {
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({
              error: 'email_not_confirmed',
              error_description: 'Email not confirmed',
              msg: 'Email not confirmed',
            }),
          });
          return;
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeSessionPayload()),
      });
      return;
    }

    if (path.endsWith('/recover') && method === 'POST') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }

    if (path.endsWith('/user') && (method === 'GET' || method === 'PUT')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeUserPayload()),
      });
      return;
    }

    if (path.endsWith('/logout') && method === 'POST') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }

    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.route('**/api/v1/me**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    const makeProfile = () => ({
      id: state.userId,
      email: state.email,
      full_name: state.fullName,
      upi_id: state.upiId,
      avatar_url: state.avatarUrl,
      email_verified: true,
      created_at: '2026-12-08T12:00:00Z',
      updated_at: '2026-12-08T12:00:00Z',
    });

    if (url.pathname.endsWith('/me/avatar') && method === 'POST') {
      state.avatarUrl =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeProfile()),
      });
      return;
    }

    if (url.pathname.endsWith('/me/export') && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          exported_at: '2026-12-08T12:00:00Z',
          currency: 'INR (paise)',
          profile: makeProfile(),
          summary: {
            groups_count: 0,
            expenses_created_count: 0,
            settlements_count: 0,
          },
          memberships: [],
          expenses: [],
          settlements: [],
        }),
      });
      return;
    }

    if (url.pathname.endsWith('/me') && method === 'PATCH') {
      const patch = route.request().postDataJSON() as {
        full_name?: string;
        upi_id?: string | null;
        avatar_url?: string | null;
      };
      if (patch.full_name !== undefined) state.fullName = patch.full_name;
      if (patch.upi_id !== undefined) state.upiId = patch.upi_id;
      if (patch.avatar_url !== undefined) state.avatarUrl = patch.avatar_url;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeProfile()),
      });
      return;
    }

    if (url.pathname.endsWith('/me') && method === 'DELETE') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ deleted: true, anonymized_ledger_history: false }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makeProfile()),
    });
  });

  await page.route('**/api/v1/groups**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        groups: [],
        total_net_paise: 0,
        you_are_owed_paise: 0,
        you_owe_paise: 0,
        active_groups_count: 0,
        archived_groups_count: 0,
      }),
    });
  });

  await page.route('**/api/v1/friends**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        friends: [],
        incoming_requests: [],
        outgoing_requests: [],
        direct_net_paise: 0,
        direct_owed_to_you_paise: 0,
        direct_you_owe_paise: 0,
      }),
    });
  });

  await page.route('**/api/v1/expenses**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ expenses: [], next_cursor: null }),
    });
  });

  await page.route('**/api/v1/activity**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], next_cursor: null }),
    });
  });

  await page.route('**/api/v1/balances**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        total_net_paise: 0,
        you_are_owed_paise: 0,
        you_owe_paise: 0,
        groups_net_paise: 0,
        direct_net_paise: 0,
        groups: [],
        friends: [],
      }),
    });
  });

  await page.route('**/api/v1/settlements**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ settlements: [], next_cursor: null }),
    });
  });

  await page.route('**/api/v1/notifications**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ notifications: [], unread_count: 0, next_cursor: null }),
    });
  });

  return state;
}

function attachCleanConsoleListeners(
  page: Page,
  consoleErrors: string[],
  pageErrors: string[],
  options?: { allow400ResourceError?: boolean }
) {
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('Service Worker registration blocked by Playwright')) {
      return;
    }
    if (
      options?.allow400ResourceError &&
      text.includes('the server responded with a status of 400')
    ) {
      return;
    }
    if (msg.type() === 'error' || msg.type() === 'warning') {
      consoleErrors.push(`${msg.type()}: ${text}`);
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

test.describe('Auth & Profile Flows', () => {
  test('redirects unauthenticated /dashboard & /settings routes to /login', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('h1')).toHaveText('Welcome back');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });

    await page.goto('/settings');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('h1')).toHaveText('Welcome back');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('enforces OTP 5-attempt lock, 60s resend cooldown, and signup email verification', async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors, {
      allow400ResourceError: true,
    });

    await page.clock.install();
    await installMockAuthAndMe(page, { confirmed: false });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/signup?theme=dark');

    await page.getByLabel('Full name').fill('Aarav Mehta');
    await page.getByLabel('Email').fill('aarav.mehta@iitb.ac.in');
    await page.getByLabel('Password').fill('SplitIt123');
    await page.getByRole('button', { name: 'Send verification code' }).click();

    await expect(page.locator('h1')).toHaveText('Verify your email');
    await expect(page.getByText('5 / 5 attempts left')).toBeVisible();
    await expect(page.getByRole('button', { name: /Resend OTP/i })).toBeDisabled();

    // Fail 5 wrong OTP attempts -> submit button locks cleanly
    const otpInput = page.getByLabel('6-digit OTP code');
    const verifyBtn = page.getByRole('button', { name: /Verify & activate account/i });
    for (let i = 1; i <= 5; i++) {
      await otpInput.fill('000000');
      await verifyBtn.click();
    }
    await expect(page.getByText('0 / 5 attempts left')).toBeVisible();
    await expect(verifyBtn).toBeDisabled();

    // Advance 61 seconds -> resend becomes active and resets attempts
    await page.clock.runFor(61_000);
    const resendBtn = page.getByRole('button', { name: 'Resend OTP' });
    await expect(resendBtn).toBeEnabled();
    await resendBtn.click();
    await expect(page.getByText('5 / 5 attempts left')).toBeVisible();

    // Verify valid OTP -> lands on protected /dashboard
    await otpInput.fill('482910');
    await verifyBtn.click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('Welcome, Aarav Mehta')).toBeVisible();
    await expect(page.getByText('₹0.00', { exact: true })).toBeVisible();

    if (testInfo.project.name === 'chromium') {
      await page.waitForFunction(
        () =>
          document.body.innerText.includes('Active Groups') &&
          document.body.innerText.includes('Friends (1:1)')
      );
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('edits profile, uploads avatar, previews JSON export sheet, and deletes account', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors, {
      allow400ResourceError: true,
    });

    const state = await installMockAuthAndMe(page, { confirmed: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login?theme=dark');
    await page.getByLabel('Email').fill(state.email);
    await page.getByLabel('Password').fill('SplitIt123');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Navigate to Profile & Settings
    await page.locator('a[href="/settings"]:visible').first().click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.locator('h1')).toHaveText('Profile & settings');

    await page.getByLabel('Display name').fill('Aarav M.');
    await page.getByLabel(/Default UPI ID/i).fill('aarav@okaxis');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Profile saved' })
    ).toBeVisible();

    // Upload valid 1x1 PNG avatar
    await page.getByLabel('Choose profile photo').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BYTES,
    });
    await expect(
      page.getByRole('status').filter({ hasText: 'Profile photo updated' })
    ).toBeVisible();

    // Change password with strict email OTP verification
    await page.getByRole('button', { name: 'Change password' }).click();
    const pwdDialog = page.getByRole('dialog');
    await pwdDialog.getByRole('button', { name: 'Send verification OTP' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: '6-digit verification code sent' })
    ).toBeVisible();
    await pwdDialog.getByLabel('6-digit email OTP').fill('999999');
    await pwdDialog.getByLabel('New password', { exact: true }).fill('NewSplitIt123');
    await pwdDialog.getByLabel('Confirm new password').fill('NewSplitIt123');
    await pwdDialog.getByRole('button', { name: 'Update password' }).click();
    await expect(
      pwdDialog.getByText(/Invalid or expired verification code.*4 attempts remaining/i)
    ).toBeVisible();
    await expect(pwdDialog).toBeVisible();

    await pwdDialog.getByLabel('6-digit email OTP').fill('482910');
    await pwdDialog.getByRole('button', { name: 'Update password' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Password updated' })
    ).toBeVisible();

    // Delete account confirmation
    await page.getByRole('button', { name: 'Delete account' }).click();
    await page.getByLabel('Type DELETE to confirm').fill('DELETE');
    await page.getByRole('button', { name: 'Permanently delete' }).click();
    await expect(page).toHaveURL(/\/welcome$/);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('handles login invalid/unverified errors, forgot password, and logout', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors, {
      allow400ResourceError: true,
    });

    const state = await installMockAuthAndMe(page, { confirmed: false });
    await page.goto('/login');

    // Wrong password shows error alert
    await page.getByLabel('Email').fill('aarav.mehta@iitb.ac.in');
    await page.getByLabel('Password').fill('wrongpass1');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toContainText('Incorrect email or password.');

    // Unverified account shows shortcut to OTP verification
    await page.getByLabel('Password').fill('SplitIt123');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toContainText('verify your email OTP');

    // Forgot password flow
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.locator('h1')).toHaveText('Reset password');
    await page.getByLabel('Email').fill('aarav.mehta@iitb.ac.in');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.locator('h1')).toHaveText('Check your inbox');

    // Verified login succeeds and logs out cleanly
    state.confirmed = true;
    await page.getByRole('link', { name: 'Return to Log in' }).click();
    await expect(page.locator('h1')).toHaveText('Welcome back');
    await page.getByLabel('Email').fill('aarav.mehta@iitb.ac.in');
    await page.getByLabel('Password').fill('SplitIt123');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.locator('a[href="/settings"]:visible').first().click();
    await expect(page.locator('h1')).toHaveText('Profile & settings');
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/welcome$/);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  for (const theme of ['dark', 'light'] as const) {
    for (const vp of MATRIX_VIEWPORTS) {
      test(`public auth & legal screens pass axe + zero overflow at ${vp.name} (${theme})`, async ({
        browser,
      }) => {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];
        attachCleanConsoleListeners(page, consoleErrors, pageErrors);

        try {
          for (const route of [
            '/welcome',
            '/signup',
            '/login',
            '/forgot-password',
            '/privacy',
          ]) {
            await page.goto(`${route}?theme=${theme}`);
            await page.waitForFunction(() => Boolean(document.querySelector('h1')));
            await assertClean(page, consoleErrors, pageErrors);
          }
        } finally {
          await context.close();
        }
      });

      test(`authenticated dashboard & settings pass axe + zero overflow at ${vp.name} (${theme})`, async ({
        browser,
      }) => {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];
        attachCleanConsoleListeners(page, consoleErrors, pageErrors);

        try {
          const state = await installMockAuthAndMe(page, {
            confirmed: true,
            upiId: 'aarav@okaxis',
          });
          await page.goto(`/login?theme=${theme}`);
          await page.getByLabel('Email').fill(state.email);
          await page.getByLabel('Password').fill('SplitIt123');
          await page.getByRole('button', { name: 'Log in' }).click();
          await page.waitForFunction(() =>
            document.body.innerText.includes('Welcome, Aarav Mehta')
          );
          await assertClean(page, consoleErrors, pageErrors);

          await page.locator('a[href="/settings"]:visible').first().click();
          await page.waitForFunction(() =>
            document.body.innerText.includes('Theme & appearance')
          );
          await assertClean(page, consoleErrors, pageErrors);
        } finally {
          await context.close();
        }
      });
    }
  }
});
