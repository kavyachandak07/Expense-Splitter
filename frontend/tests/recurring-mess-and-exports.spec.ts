import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';

const MATRIX_VIEWPORTS = [
  { name: '320', width: 320, height: 720 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1440', width: 1440, height: 900 },
] as const;

const USER_AARAV_ID = '11111111-1111-4111-8111-111111111101';
const USER_ROHAN_ID = '22222222-2222-4222-8222-222222222202';
const USER_PRIYA_ID = '33333333-3333-4333-8333-333333333303';
const GROUP_MESS_ID = 'cccc1111-1111-4111-8111-111111111101';
const FRIENDSHIP_PRIYA_ID = 'dddd1111-1111-4111-8111-111111111101';

const FAKE_REFRESH_TOKEN = 'test-refresh-token-features';

function makeJwt(userId: string, email: string): string {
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
  })}.mock-sig`;
}

function attachCleanConsoleListeners(
  page: Page,
  consoleErrors: string[],
  pageErrors: string[]
) {
  page.on('console', (msg) => {
    const txt = msg.text();
    if (txt.includes('Service Worker registration blocked by Playwright')) return;
    if (msg.type() === 'error') {
      consoleErrors.push(txt);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
}

async function assertClean(page: Page, consoleErrors: string[], pageErrors: string[]) {
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(hasOverflow, 'Page must not overflow horizontally').toBe(false);

  const axeResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axeResults.violations).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
}

function distributeMockShares(
  totalPaise: number,
  weights: Array<{ user_id: string; weight: number }>
): Record<string, number> {
  const pos = weights.filter((w) => w.weight > 0);
  const sumW = pos.reduce((s, w) => s + w.weight, 0);
  if (sumW <= 0) return {};
  const items = pos.map((w, idx) => ({
    user_id: w.user_id,
    base: Math.floor((totalPaise * w.weight) / sumW),
    rem: (totalPaise * w.weight) % sumW,
    idx,
  }));
  const leftover = totalPaise - items.reduce((s, i) => s + i.base, 0);
  const extras = new Set(
    [...items]
      .sort((a, b) => (b.rem !== a.rem ? b.rem - a.rem : a.idx - b.idx))
      .slice(0, leftover)
      .map((i) => i.user_id)
  );
  return Object.fromEntries(
    items.map((i) => [i.user_id, i.base + (extras.has(i.user_id) ? 1 : 0)])
  );
}

interface MockRecurringRule {
  id: string;
  group_id: string | null;
  group_name: string | null;
  friend_id: string | null;
  created_by: string;
  creator_name: string;
  description: string;
  category: 'utilities' | 'mess' | 'food' | 'other';
  split_type: 'equal';
  amount_paise: number;
  cadence: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval_count: number;
  next_run_at: string;
  last_run_at: string | null;
  is_active: boolean;
  notes: string;
  can_manage: boolean;
  created_at: string;
}

async function installFeatureMocks(page: Page) {
  const sessionUser = {
    id: USER_AARAV_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'aarav.mehta@iitb.ac.in',
    email_confirmed_at: '2026-12-08T10:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { full_name: 'Aarav Mehta' },
  };
  const sessionPayload = {
    access_token: makeJwt(USER_AARAV_ID, 'aarav.mehta@iitb.ac.in'),
    token_type: 'bearer',
    expires_in: 3600,
    refresh_token: FAKE_REFRESH_TOKEN,
    user: sessionUser,
  };
  const profile = {
    id: USER_AARAV_ID,
    email: 'aarav.mehta@iitb.ac.in',
    full_name: 'Aarav Mehta',
    upi_id: 'aarav@okaxis',
    avatar_url: null,
    email_verified: true,
    created_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-09T09:00:00Z',
  };

  const users = [
    {
      user_id: USER_AARAV_ID,
      email: 'aarav.mehta@iitb.ac.in',
      full_name: 'Aarav Mehta',
      upi_id: 'aarav@okaxis',
      avatar_url: null,
      role: 'admin',
      joined_at: '2026-12-08T12:00:00Z',
    },
    {
      user_id: USER_ROHAN_ID,
      email: 'rohan.s@iitb.ac.in',
      full_name: 'Rohan Sharma',
      upi_id: 'rohan@oksbi',
      avatar_url: null,
      role: 'member',
      joined_at: '2026-12-08T12:00:00Z',
    },
    {
      user_id: USER_PRIYA_ID,
      email: 'priya.n@iitb.ac.in',
      full_name: 'Priya Nair',
      upi_id: 'priya@okicici',
      avatar_url: null,
      role: 'member',
      joined_at: '2026-12-08T12:00:00Z',
    },
  ];
  const userName = (id: string) =>
    users.find((u) => u.user_id === id)?.full_name ?? 'Member';

  const groupExpenses: Array<{
    id: string;
    description: string;
    category: 'mess' | 'utilities' | 'groceries';
    split_type: 'equal' | 'shares';
    amount_paise: number;
    occurred_at: string;
    payers: Array<{ user_id: string; amount_paise: number }>;
    splits: Array<{ user_id: string; amount_paise: number; shares: number | null }>;
  }> = [
    {
      id: 'eeee1111-1111-4111-8111-111111111101',
      description: 'Cook Salary & Gas Cylinders',
      category: 'mess',
      split_type: 'equal',
      amount_paise: 90000,
      occurred_at: '2026-12-08T12:00:00+05:30',
      payers: [{ user_id: USER_AARAV_ID, amount_paise: 90000 }],
      splits: [
        { user_id: USER_AARAV_ID, amount_paise: 30000, shares: null },
        { user_id: USER_ROHAN_ID, amount_paise: 30000, shares: null },
        { user_id: USER_PRIYA_ID, amount_paise: 30000, shares: null },
      ],
    },
    {
      id: 'eeee2222-2222-4222-8222-222222222202',
      description: 'D-Mart Ration & Milk',
      category: 'groceries',
      split_type: 'equal',
      amount_paise: 60000,
      occurred_at: '2026-12-07T18:00:00+05:30',
      payers: [{ user_id: USER_AARAV_ID, amount_paise: 60000 }],
      splits: [
        { user_id: USER_AARAV_ID, amount_paise: 20000, shares: null },
        { user_id: USER_ROHAN_ID, amount_paise: 20000, shares: null },
        { user_id: USER_PRIYA_ID, amount_paise: 20000, shares: null },
      ],
    },
  ];

  const recurringRules: MockRecurringRule[] = [
    {
      id: 'rrrr1111-1111-4111-8111-111111111101',
      group_id: GROUP_MESS_ID,
      group_name: 'Hostel 4 Mess',
      friend_id: null,
      created_by: USER_AARAV_ID,
      creator_name: 'Aarav Mehta',
      description: 'Water Purifier AMC',
      category: 'utilities',
      split_type: 'equal',
      amount_paise: 60000,
      cadence: 'monthly',
      interval_count: 1,
      next_run_at: '2027-01-01T09:00:00+05:30',
      last_run_at: null,
      is_active: true,
      notes: '',
      can_manage: true,
      created_at: '2026-12-08T10:00:00Z',
    },
  ];

  let messState = {
    cycle_month: '2026-12',
    days_in_month: 31,
    total_bill_paise: 960000,
    paid_by_user_id: USER_AARAV_ID,
    expense_id: null as string | null,
    finalized: false,
    notes: '',
    daysByUser: {
      [USER_AARAV_ID]: 31,
      [USER_ROHAN_ID]: 24,
      [USER_PRIYA_ID]: 20,
    } as Record<string, number>,
  };

  const remindedKeys = new Set<string>();
  let expCounter = 10;

  function computeBalances() {
    const net: Record<string, number> = {
      [USER_AARAV_ID]: 0,
      [USER_ROHAN_ID]: 0,
      [USER_PRIYA_ID]: 0,
    };
    let spend = 0;
    const cats: Record<string, { amount: number; count: number }> = {};
    for (const exp of groupExpenses) {
      spend += exp.amount_paise;
      const cur = cats[exp.category] ?? { amount: 0, count: 0 };
      cats[exp.category] = {
        amount: cur.amount + exp.amount_paise,
        count: cur.count + 1,
      };
      for (const p of exp.payers) net[p.user_id] = (net[p.user_id] ?? 0) + p.amount_paise;
      for (const s of exp.splits) net[s.user_id] = (net[s.user_id] ?? 0) - s.amount_paise;
    }
    return { net, spend, cats };
  }

  function toMessWorkspace() {
    const weights = users
      .map((u) => ({
        user_id: u.user_id,
        weight: messState.daysByUser[u.user_id] ?? 31,
      }))
      .filter((w) => w.weight > 0);
    const shares =
      messState.total_bill_paise > 0
        ? distributeMockShares(messState.total_bill_paise, weights)
        : {};
    const totalDays = users.reduce(
      (sum, u) => sum + (messState.daysByUser[u.user_id] ?? 31),
      0
    );
    return {
      group_id: GROUP_MESS_ID,
      group_name: 'Hostel 4 Mess',
      group_type: 'mess',
      group_archived: false,
      cycle_month: messState.cycle_month,
      days_in_month: messState.days_in_month,
      total_days_present: totalDays,
      total_bill_paise: messState.total_bill_paise,
      paid_by_user_id: messState.paid_by_user_id,
      expense_id: messState.expense_id,
      finalized: messState.finalized,
      notes: messState.notes,
      members: users.map((u) => {
        const days = messState.daysByUser[u.user_id] ?? 31;
        return {
          user_id: u.user_id,
          full_name: u.full_name,
          avatar_url: null,
          days_present: days,
          leave_days: Math.max(0, messState.days_in_month - days),
          share_paise: shares[u.user_id] ?? 0,
        };
      }),
      past_cycles: [
        {
          cycle_month: messState.cycle_month,
          days_in_month: messState.days_in_month,
          total_bill_paise: messState.total_bill_paise,
          paid_by_user_id: messState.paid_by_user_id,
          expense_id: messState.expense_id,
          finalized: messState.finalized,
          updated_at: '2026-12-09T10:00:00Z',
        },
      ],
    };
  }

  await page.route('**/api/v1/health**', async (route: Route) => {
    const isDb = route.request().url().endsWith('/db');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        isDb
          ? { status: 'ok', database: 'connected', dialect: 'postgresql' }
          : {
              status: 'ok',
              service: 'splitit-api',
              version: '0.1.0',
              environment: 'development',
              supabase_configured: true,
            }
      ),
    });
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
    if (url.pathname.endsWith('/token')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sessionPayload),
      });
      return;
    }
    if (url.pathname.endsWith('/user')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sessionUser),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.route('**/api/v1/me**', async (route: Route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/export.csv')) {
      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="splitit-personal-ledger.csv"',
        },
        body: '\ufeffSection,Name,INR\nOVERALL,Aarav Mehta,₹1000.00\n',
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(profile),
    });
  });

  await page.route('**/api/v1/groups**', async (route: Route) => {
    const url = new URL(route.request().url());
    const { net, spend } = computeBalances();
    const myNet = net[USER_AARAV_ID] ?? 0;

    if (url.pathname.endsWith('/groups')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          groups: [
            {
              id: GROUP_MESS_ID,
              name: 'Hostel 4 Mess',
              group_type: 'mess',
              simplify_debts: true,
              archived_at: null,
              created_by: USER_AARAV_ID,
              created_at: '2026-12-08T12:00:00Z',
              updated_at: '2026-12-09T09:00:00Z',
              member_count: 3,
              my_role: 'admin',
              my_net_paise: myNet,
              total_spend_paise: spend,
              preview_members: users.map((u) => ({
                user_id: u.user_id,
                full_name: u.full_name,
                avatar_url: null,
              })),
            },
          ],
          total_net_paise: myNet,
          you_are_owed_paise: myNet > 0 ? myNet : 0,
          you_owe_paise: myNet < 0 ? -myNet : 0,
          active_groups_count: 1,
          archived_groups_count: 0,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: GROUP_MESS_ID,
        name: 'Hostel 4 Mess',
        group_type: 'mess',
        simplify_debts: true,
        archived_at: null,
        created_by: USER_AARAV_ID,
        created_at: '2026-12-08T12:00:00Z',
        updated_at: '2026-12-09T09:00:00Z',
        my_role: 'admin',
        my_net_paise: myNet,
        total_spend_paise: spend,
        members: users.map((u) => ({
          ...u,
          net_paise: net[u.user_id] ?? 0,
        })),
        invites: [],
      }),
    });
  });

  // Registered AFTER /groups** for LIFO route matching
  await page.route('**/api/v1/groups/*/settle-up-plan**', async (route: Route) => {
    const { net, spend, cats } = computeBalances();
    const rohanOwes = Math.max(0, -(net[USER_ROHAN_ID] ?? 0));
    const priyaOwes = Math.max(0, -(net[USER_PRIYA_ID] ?? 0));
    const payments = [
      ...(rohanOwes > 0
        ? [
            {
              from_user: {
                user_id: USER_ROHAN_ID,
                full_name: 'Rohan Sharma',
                upi_id: 'rohan@oksbi',
                avatar_url: null,
              },
              to_user: {
                user_id: USER_AARAV_ID,
                full_name: 'Aarav Mehta',
                upi_id: 'aarav@okaxis',
                avatar_url: null,
              },
              amount_paise: rohanOwes,
              upi_link: `upi://pay?pa=aarav%40okaxis&pn=Aarav+Mehta&am=${(rohanOwes / 100).toFixed(2)}&cu=INR`,
            },
          ]
        : []),
      ...(priyaOwes > 0
        ? [
            {
              from_user: {
                user_id: USER_PRIYA_ID,
                full_name: 'Priya Nair',
                upi_id: 'priya@okicici',
                avatar_url: null,
              },
              to_user: {
                user_id: USER_AARAV_ID,
                full_name: 'Aarav Mehta',
                upi_id: 'aarav@okaxis',
                avatar_url: null,
              },
              amount_paise: priyaOwes,
              upi_link: `upi://pay?pa=aarav%40okaxis&pn=Aarav+Mehta&am=${(priyaOwes / 100).toFixed(2)}&cu=INR`,
            },
          ]
        : []),
    ];

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        group_id: GROUP_MESS_ID,
        group_name: 'Hostel 4 Mess',
        group_type: 'mess',
        group_archived: false,
        group_simplify_debts: true,
        effective_simplify: true,
        my_role: 'admin',
        my_net_paise: net[USER_AARAV_ID] ?? 0,
        total_spend_paise: spend,
        total_settled_paise: 0,
        expense_count: groupExpenses.length,
        settlement_count: 0,
        member_balances: users.map((u) => ({
          user_id: u.user_id,
          email: u.email,
          full_name: u.full_name,
          upi_id: u.upi_id,
          avatar_url: null,
          role: u.role,
          net_paise: net[u.user_id] ?? 0,
        })),
        suggested_payments: payments,
        simplified_payments: payments,
        pairwise_payments: payments,
        category_totals: Object.entries(cats).map(([category, row]) => ({
          category,
          amount_paise: row.amount,
          expense_count: row.count,
        })),
      }),
    });
  });

  await page.route('**/api/v1/groups/*/export.csv**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="splitit-hostel-4-mess.csv"',
      },
      body: '\ufeffSection,Description,INR\nSUMMARY,Hostel 4 Mess,₹1500.00\n',
    });
  });

  await page.route('**/api/v1/groups/*/export.pdf**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="splitit-hostel-4-mess.pdf"',
      },
      body: Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n'),
    });
  });

  await page.route('**/api/v1/groups/*/mess**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (method === 'PUT') {
      const body = route.request().postDataJSON() as {
        total_bill_paise: number;
        paid_by_user_id: string;
        notes?: string;
        attendance: Array<{ user_id: string; days_present: number }>;
      };
      messState = {
        ...messState,
        total_bill_paise: body.total_bill_paise,
        paid_by_user_id: body.paid_by_user_id,
        notes: body.notes ?? '',
        daysByUser: Object.fromEntries(
          body.attendance.map((a) => [a.user_id, a.days_present])
        ),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(toMessWorkspace()),
      });
      return;
    }

    if (url.pathname.endsWith('/finalize') && method === 'POST') {
      const body = route.request().postDataJSON() as {
        total_bill_paise: number;
        paid_by_user_id: string;
        notes?: string;
        attendance: Array<{ user_id: string; days_present: number }>;
      };
      const weights = body.attendance.map((a) => ({
        user_id: a.user_id,
        weight: a.days_present,
      }));
      const shares = distributeMockShares(body.total_bill_paise, weights);
      const expId = `eeee9999-1111-4111-8111-${String(++expCounter).padStart(12, '0')}`;
      groupExpenses.unshift({
        id: expId,
        description: `Mess Bill - ${messState.cycle_month}`,
        category: 'mess',
        split_type: 'shares',
        amount_paise: body.total_bill_paise,
        occurred_at: '2026-12-31T20:00:00+05:30',
        payers: [{ user_id: body.paid_by_user_id, amount_paise: body.total_bill_paise }],
        splits: body.attendance
          .filter((a) => a.days_present > 0)
          .map((a) => ({
            user_id: a.user_id,
            amount_paise: shares[a.user_id] ?? 0,
            shares: a.days_present,
          })),
      });
      messState = {
        ...messState,
        total_bill_paise: body.total_bill_paise,
        paid_by_user_id: body.paid_by_user_id,
        notes: body.notes ?? '',
        daysByUser: Object.fromEntries(
          body.attendance.map((a) => [a.user_id, a.days_present])
        ),
        expense_id: expId,
        finalized: true,
      };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(toMessWorkspace()),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(toMessWorkspace()),
    });
  });

  await page.route('**/api/v1/recurring**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(recurringRules),
      });
      return;
    }

    if (method === 'POST' && url.pathname.endsWith('/recurring')) {
      const body = route.request().postDataJSON() as {
        description: string;
        category: 'utilities' | 'mess' | 'food' | 'other';
        amount_paise: number;
        cadence: 'daily' | 'weekly' | 'monthly' | 'yearly';
        next_run_at: string;
      };
      const created: MockRecurringRule = {
        id: `rrrr2222-1111-4111-8111-${String(recurringRules.length + 10).padStart(12, '0')}`,
        group_id: GROUP_MESS_ID,
        group_name: 'Hostel 4 Mess',
        friend_id: null,
        created_by: USER_AARAV_ID,
        creator_name: 'Aarav Mehta',
        description: body.description,
        category: body.category,
        split_type: 'equal',
        amount_paise: body.amount_paise,
        cadence: body.cadence,
        interval_count: 1,
        next_run_at: body.next_run_at,
        last_run_at: null,
        is_active: true,
        notes: '',
        can_manage: true,
        created_at: '2026-12-09T10:00:00Z',
      };
      recurringRules.unshift(created);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(created),
      });
      return;
    }

    const runMatch = /\/recurring\/([^/]+)\/run$/.exec(url.pathname);
    if (runMatch && method === 'POST') {
      const target = recurringRules.find((r) => r.id === runMatch[1]);
      if (target) {
        const shares = distributeMockShares(
          target.amount_paise,
          users.map((u) => ({ user_id: u.user_id, weight: 1 }))
        );
        const expId = `eeee8888-1111-4111-8111-${String(++expCounter).padStart(12, '0')}`;
        groupExpenses.unshift({
          id: expId,
          description: target.description,
          category: target.category === 'utilities' ? 'utilities' : 'mess',
          split_type: 'equal',
          amount_paise: target.amount_paise,
          occurred_at: '2026-12-09T10:00:00+05:30',
          payers: [{ user_id: USER_AARAV_ID, amount_paise: target.amount_paise }],
          splits: users.map((u) => ({
            user_id: u.user_id,
            amount_paise: shares[u.user_id] ?? 0,
            shares: null,
          })),
        });
        target.last_run_at = '2026-12-09T10:00:00Z';
        target.next_run_at = '2027-02-01T09:00:00+05:30';
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            rule: target,
            expense: {
              id: expId,
              group_id: GROUP_MESS_ID,
              group_name: 'Hostel 4 Mess',
              group_archived: false,
              created_by: USER_AARAV_ID,
              creator_name: 'Aarav Mehta',
              description: target.description,
              category: target.category,
              split_type: 'equal',
              amount_paise: target.amount_paise,
              occurred_at: '2026-12-09T10:00:00+05:30',
              notes: '',
              has_receipt: false,
              receipt_url: null,
              your_paid_paise: target.amount_paise,
              your_owed_paise: shares[USER_AARAV_ID] ?? 0,
              your_net_paise: target.amount_paise - (shares[USER_AARAV_ID] ?? 0),
              comment_count: 0,
              payers: [
                {
                  user_id: USER_AARAV_ID,
                  full_name: 'Aarav Mehta',
                  avatar_url: null,
                  amount_paise: target.amount_paise,
                },
              ],
              splits: users.map((u) => ({
                user_id: u.user_id,
                full_name: u.full_name,
                avatar_url: null,
                amount_paise: shares[u.user_id] ?? 0,
                percentage_bp: null,
                shares: null,
              })),
              comments: [],
              created_at: '2026-12-09T10:00:00Z',
              updated_at: '2026-12-09T10:00:00Z',
              deleted_at: null,
            },
          }),
        });
        return;
      }
    }

    const idMatch = /\/recurring\/([^/]+)$/.exec(url.pathname);
    if (idMatch && method === 'PATCH') {
      const target = recurringRules.find((r) => r.id === idMatch[1]);
      if (target) {
        const body = route.request().postDataJSON() as { is_active?: boolean };
        if (typeof body.is_active === 'boolean') target.is_active = body.is_active;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(target),
        });
        return;
      }
    }
    if (idMatch && method === 'DELETE') {
      const idx = recurringRules.findIndex((r) => r.id === idMatch[1]);
      if (idx !== -1) recurringRules.splice(idx, 1);
      await route.fulfill({ status: 204, body: '' });
      return;
    }

    await route.fulfill({ status: 404, body: '{}' });
  });

  await page.route('**/api/v1/reminders**', async (route: Route) => {
    const method = route.request().method();
    if (method === 'POST') {
      const body = route.request().postDataJSON() as {
        group_id?: string | null;
        recipient_id: string;
        channel?: 'in_app' | 'email';
      };
      const key = `${body.group_id ?? 'direct'}:${body.recipient_id}`;
      if (remindedKeys.has(key)) {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'reminder_cooldown',
            message: 'Reminder sent recently; wait 24 hours between reminders.',
          }),
        });
        return;
      }
      remindedKeys.add(key);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'mmmm1111-1111-4111-8111-111111111101',
          group_id: body.group_id ?? null,
          sender_id: USER_AARAV_ID,
          recipient_id: body.recipient_id,
          recipient_name: userName(body.recipient_id),
          recipient_email: 'peer@iitb.ac.in',
          amount_paise: 25000,
          channel: body.channel ?? 'email',
          delivery_status: 'in_app_only',
          message: '',
          cooldown_until: '2026-12-10T10:00:00Z',
          mailto_link: 'mailto:peer@iitb.ac.in',
          created_at: '2026-12-09T10:00:00Z',
        }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.route('**/api/v1/friends**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        friends: [
          {
            friendship_id: FRIENDSHIP_PRIYA_ID,
            user_id: USER_PRIYA_ID,
            email: 'priya.n@iitb.ac.in',
            full_name: 'Priya Nair',
            upi_id: 'priya@okicici',
            avatar_url: null,
            status: 'accepted',
            direction: 'accepted',
            direct_net_paise: 25000,
            shared_groups_count: 1,
            created_at: '2026-12-08T12:00:00Z',
          },
        ],
        incoming_requests: [],
        outgoing_requests: [],
        direct_net_paise: 25000,
        direct_owed_to_you_paise: 25000,
        direct_you_owe_paise: 0,
      }),
    });
  });

  await page.route('**/api/v1/balances**', async (route: Route) => {
    const { net, spend } = computeBalances();
    const myGroupNet = net[USER_AARAV_ID] ?? 0;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        total_net_paise: myGroupNet + 25000,
        you_are_owed_paise: myGroupNet + 25000,
        you_owe_paise: 0,
        groups_net_paise: myGroupNet,
        direct_net_paise: 25000,
        groups: [
          {
            group_id: GROUP_MESS_ID,
            group_name: 'Hostel 4 Mess',
            group_type: 'mess',
            simplify_debts: true,
            archived_at: null,
            net_paise: myGroupNet,
            total_spend_paise: spend,
            member_count: 3,
          },
        ],
        friends: [
          {
            friendship_id: FRIENDSHIP_PRIYA_ID,
            user_id: USER_PRIYA_ID,
            full_name: 'Priya Nair',
            email: 'priya.n@iitb.ac.in',
            upi_id: 'priya@okicici',
            avatar_url: null,
            net_paise: 25000,
            upi_link: null,
          },
        ],
      }),
    });
  });

  await page.route('**/api/v1/expenses**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        expenses: groupExpenses.map((e) => {
          const yourPaid = e.payers
            .filter((p) => p.user_id === USER_AARAV_ID)
            .reduce((s, p) => s + p.amount_paise, 0);
          const yourOwed = e.splits
            .filter((s) => s.user_id === USER_AARAV_ID)
            .reduce((acc, s) => acc + s.amount_paise, 0);
          return {
            id: e.id,
            group_id: GROUP_MESS_ID,
            group_name: 'Hostel 4 Mess',
            group_archived: false,
            description: e.description,
            amount_paise: e.amount_paise,
            category: e.category,
            occurred_at: e.occurred_at,
            notes: '',
            has_receipt: false,
            receipt_url: null,
            split_type: e.split_type,
            created_by: USER_AARAV_ID,
            creator_name: 'Aarav Mehta',
            your_paid_paise: yourPaid,
            your_owed_paise: yourOwed,
            your_net_paise: yourPaid - yourOwed,
            comment_count: 0,
            payers: e.payers.map((p) => ({
              user_id: p.user_id,
              full_name: userName(p.user_id),
              avatar_url: null,
              amount_paise: p.amount_paise,
            })),
            splits: e.splits.map((s) => ({
              user_id: s.user_id,
              full_name: userName(s.user_id),
              avatar_url: null,
              amount_paise: s.amount_paise,
              percentage_bp: null,
              shares: s.shares,
            })),
            comments: [],
            created_at: e.occurred_at,
            updated_at: e.occurred_at,
            deleted_at: null,
          };
        }),
        next_cursor: null,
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

  await page.route('**/api/v1/activity**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], next_cursor: null }),
    });
  });
}

async function loginToMessGroup(page: Page, theme: 'dark' | 'light') {
  await installFeatureMocks(page);
  await page.goto(`/login?theme=${theme}`);
  await page.getByLabel('Email').fill('aarav.mehta@iitb.ac.in');
  await page.getByLabel('Password').fill('SplitIt123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.waitForFunction(
    () =>
      document.body.innerText.includes('Welcome, Aarav Mehta') &&
      document.body.innerText.includes('Active Groups')
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.locator(`a[href="/groups/${GROUP_MESS_ID}"]:visible`).first().click();
  await expect(page).toHaveURL(new RegExp(`/groups/${GROUP_MESS_ID}$`));
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const dismissBtn = page.getByRole('button', { name: 'Dismiss notification' });
  if ((await dismissBtn.count()) > 0) {
    await dismissBtn.first().click();
  }
}

test.describe('Recurring, CSV/PDF Exports, Recharts, Mess Mode, Reminders & Offline PWA', () => {
  test('Full flow: Recurring, Mess attendance finalize, CSV/PDF downloads, Charts, Reminders & Offline read cache', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      acceptDownloads: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors);

    try {
      await loginToMessGroup(page, 'dark');

      // 1. Recurring expenses tab -> schedule + Run now + Pause
      await page.getByRole('tab', { name: 'Recurring' }).click();
      await expect(page.getByText('Water Purifier AMC')).toBeVisible();

      await page.getByRole('button', { name: 'Add recurring' }).click();
      const recDialog = page.getByRole('dialog');
      await expect(recDialog).toBeVisible();
      await recDialog.getByLabel('Description').fill('Hostel Wi-Fi Fiber');
      await recDialog.getByLabel('Amount (₹)').fill('999');
      await recDialog.getByRole('button', { name: 'Save schedule' }).click();
      await expect(page.getByText('Hostel Wi-Fi Fiber', { exact: true })).toBeVisible();

      await page.getByRole('button', { name: 'Run now' }).first().click();
      await expect(
        page.getByRole('status').filter({ hasText: 'Logged "Hostel Wi-Fi Fiber"' })
      ).toBeVisible();

      await page.getByRole('button', { name: 'Pause Hostel Wi-Fi Fiber' }).click();
      await expect(page.getByText('Paused', { exact: true })).toBeVisible();

      // 2. Mess Mode tab -> edit attendance, save draft, finalize bill
      await page.getByRole('tab', { name: 'Mess' }).click();
      await expect(page.getByText('Mess Mode — Split by days present')).toBeVisible();
      await page.getByLabel('Total monthly bill (₹)').fill('1000.01');
      await page.getByRole('button', { name: 'Save draft attendance' }).click();
      await expect(
        page.getByRole('status').filter({ hasText: 'Saved attendance' })
      ).toBeVisible();

      await page.getByRole('button', { name: 'Finalize monthly mess bill' }).click();
      await expect(page.getByText(/Finalized 2026-12 bill/)).toBeVisible();

      // 3. Totals tab -> Recharts SVGs + CSV & PDF download
      await page.getByRole('tab', { name: 'Totals' }).click();
      await expect(page.getByText('Category spend chart')).toBeVisible();
      await expect(page.getByText('Member net positions')).toBeVisible();
      await expect(page.locator('.recharts-responsive-container svg')).toHaveCount(2);

      const [csvDl] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export CSV' }).click(),
      ]);
      expect(csvDl.suggestedFilename()).toContain('hostel-4-mess');

      const [pdfDl] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export PDF' }).click(),
      ]);
      expect(pdfDl.suggestedFilename()).toContain('.pdf');

      // 4. Balances tab -> Payment reminder + cooldown error
      await page.getByRole('tab', { name: 'Balances' }).click();
      await page.getByRole('button', { name: 'Remind' }).first().click();
      await expect(
        page.getByRole('status').filter({ hasText: 'In-app reminder sent' })
      ).toBeVisible();
      await page.getByRole('button', { name: 'Remind' }).first().click();
      await expect(
        page.getByRole('status').filter({ hasText: 'wait 24 hours' })
      ).toBeVisible();

      // 5. Friends 1:1 reminder
      await page.locator('aside a[href="/friends"]').click();
      await expect(page).toHaveURL(/\/friends$/);
      await page.getByRole('button', { name: 'Remind' }).first().click();
      await expect(
        page.getByRole('status').filter({ hasText: 'In-app reminder sent to Priya Nair' })
      ).toBeVisible();

      // 6. Offline read banner & Settings CSV export + A2HS prompt
      await context.setOffline(true);
      await expect(
        page.getByRole('status').filter({ hasText: /showing cached balances/i })
      ).toBeVisible();
      await context.setOffline(false);

      await page.getByRole('link', { name: 'Profile & Settings' }).click();
      await expect(page).toHaveURL(/\/settings$/);
      await expect(
        page.getByRole('heading', { name: 'Profile & settings' })
      ).toBeVisible();

      expect(
        consoleErrors.filter(
          (msg) => !msg.includes('429') && !msg.includes('Too Many Requests')
        )
      ).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  for (const theme of ['dark', 'light'] as const) {
    for (const vp of MATRIX_VIEWPORTS) {
      test(`Totals charts, Mess Mode, Recurring & Offline banner pass axe + zero overflow at ${vp.name} (${theme})`, async ({
        browser,
      }, testInfo) => {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];
        attachCleanConsoleListeners(page, consoleErrors, pageErrors);

        try {
          await loginToMessGroup(page, theme);

          // Totals + Charts
          await page.getByRole('tab', { name: 'Totals' }).click();
          await expect(page.getByText('Category spend chart')).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, 0));
          await assertClean(page, consoleErrors, pageErrors);

          if (
            testInfo.project.name === 'chromium' &&
            vp.name === '1440' &&
            theme === 'dark'
          ) {
            await page.waitForTimeout(450);
          }

          // Mess tab
          await page.getByRole('tab', { name: 'Mess' }).click();
          await expect(page.getByText('Mess Mode — Split by days present')).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, 0));
          await assertClean(page, consoleErrors, pageErrors);

          // Recurring tab
          await page.getByRole('tab', { name: 'Recurring' }).click();
          await expect(page.getByText('Water Purifier AMC')).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, 0));
          await assertClean(page, consoleErrors, pageErrors);

          // Offline read-cache banner check on Balances tab
          await page.getByRole('tab', { name: 'Balances' }).click();
          await context.setOffline(true);
          await expect(
            page.getByRole('status').filter({ hasText: /showing cached balances/i })
          ).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, 0));
          await assertClean(page, consoleErrors, pageErrors);
          await context.setOffline(false);
        } finally {
          await context.close();
        }
      });
    }
  }
});
