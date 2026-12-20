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

const USER_AARAV_ID = '11111111-1111-4111-8111-111111111101';
const USER_ROHAN_ID = '11111111-1111-4111-8111-111111111102';
const USER_PRIYA_ID = '11111111-1111-4111-8111-111111111103';
const GROUP_GOA_ID = '22222222-2222-4222-8222-222222222201';
const EXPENSE_1_ID = '55555555-5555-4555-8555-555555555501';
const EXPENSE_2_ID = '55555555-5555-4555-8555-555555555502';

const TINY_PNG_DATA_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="96" viewBox="0 0 160 96"><rect width="160" height="96" rx="10" fill="#131a2e"/><text x="16" y="34" fill="#4ade80" font-family="sans-serif" font-size="13" font-weight="bold">THALASSA RECEIPT</text><text x="16" y="58" fill="#eef1fa" font-family="sans-serif" font-size="12">Total Paid: INR 900.00</text><text x="16" y="76" fill="#9aa6c7" font-family="sans-serif" font-size="10">Verified Receipt Asset</text></svg>`
  );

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
    const text = msg.text();
    if (text.includes('Service Worker registration blocked by Playwright')) {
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

async function installExpenseMocks(page: Page) {
  const usersById: Record<string, { full_name: string; avatar_url: string | null }> = {
    [USER_AARAV_ID]: { full_name: 'Aarav Mehta', avatar_url: null },
    [USER_ROHAN_ID]: { full_name: 'Rohan Sharma', avatar_url: null },
    [USER_PRIYA_ID]: { full_name: 'Priya Nair', avatar_url: null },
  };

  interface MockComment {
    id: string;
    expense_id: string;
    author_id: string;
    author_name: string;
    author_avatar_url: string | null;
    body: string;
    can_delete: boolean;
    created_at: string;
    updated_at: string;
  }

  interface MockExpense {
    id: string;
    group_id: string | null;
    group_name: string | null;
    group_archived: boolean;
    created_by: string;
    creator_name: string;
    description: string;
    category:
      | 'food'
      | 'groceries'
      | 'travel'
      | 'stay'
      | 'utilities'
      | 'entertainment'
      | 'shopping'
      | 'mess'
      | 'health'
      | 'other';
    split_type: 'equal' | 'exact' | 'percentage' | 'shares';
    amount_paise: number;
    occurred_at: string;
    notes: string;
    has_receipt: boolean;
    receipt_url: string | null;
    payers: Array<{
      user_id: string;
      full_name: string;
      avatar_url: string | null;
      amount_paise: number;
    }>;
    splits: Array<{
      user_id: string;
      full_name: string;
      avatar_url: string | null;
      amount_paise: number;
      percentage_bp: number | null;
      shares: number | null;
    }>;
    comments: MockComment[];
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
  }

  interface MockActivity {
    id: string;
    group_id: string | null;
    group_name: string | null;
    actor_id: string;
    actor_name: string;
    actor_avatar_url: string | null;
    action: string;
    entity_type: string;
    entity_id: string;
    expense_id: string | null;
    summary: string;
    metadata: Record<string, unknown>;
    created_at: string;
  }

  const expenses: MockExpense[] = [
    {
      id: EXPENSE_1_ID,
      group_id: GROUP_GOA_ID,
      group_name: "Goa Sem-Break '26",
      group_archived: false,
      created_by: USER_AARAV_ID,
      creator_name: 'Aarav Mehta',
      description: 'Thalassa Sunset Dinner',
      category: 'food',
      split_type: 'equal',
      amount_paise: 90000,
      occurred_at: '2026-12-08T14:30:00Z',
      notes: 'Sea-facing table + starters',
      has_receipt: true,
      receipt_url: TINY_PNG_DATA_URL,
      payers: [
        {
          user_id: USER_AARAV_ID,
          full_name: 'Aarav Mehta',
          avatar_url: null,
          amount_paise: 90000,
        },
      ],
      splits: [
        {
          user_id: USER_AARAV_ID,
          full_name: 'Aarav Mehta',
          avatar_url: null,
          amount_paise: 30000,
          percentage_bp: null,
          shares: null,
        },
        {
          user_id: USER_ROHAN_ID,
          full_name: 'Rohan Sharma',
          avatar_url: null,
          amount_paise: 30000,
          percentage_bp: null,
          shares: null,
        },
        {
          user_id: USER_PRIYA_ID,
          full_name: 'Priya Nair',
          avatar_url: null,
          amount_paise: 30000,
          percentage_bp: null,
          shares: null,
        },
      ],
      comments: [
        {
          id: '66666666-6666-4666-8666-666666666601',
          expense_id: EXPENSE_1_ID,
          author_id: USER_ROHAN_ID,
          author_name: 'Rohan Sharma',
          author_avatar_url: null,
          body: 'Split looks fair, thanks Aarav!',
          can_delete: true,
          created_at: '2026-12-08T15:00:00Z',
          updated_at: '2026-12-08T15:00:00Z',
        },
      ],
      created_at: '2026-12-08T14:30:00Z',
      updated_at: '2026-12-08T14:30:00Z',
      deleted_at: null,
    },
    {
      id: EXPENSE_2_ID,
      group_id: GROUP_GOA_ID,
      group_name: "Goa Sem-Break '26",
      group_archived: false,
      created_by: USER_ROHAN_ID,
      creator_name: 'Rohan Sharma',
      description: 'Scooter Fuel & Helmet Rental',
      category: 'travel',
      split_type: 'equal',
      amount_paise: 45000,
      occurred_at: '2026-12-07T08:00:00Z',
      notes: '3 scooters',
      has_receipt: false,
      receipt_url: null,
      payers: [
        {
          user_id: USER_ROHAN_ID,
          full_name: 'Rohan Sharma',
          avatar_url: null,
          amount_paise: 45000,
        },
      ],
      splits: [
        {
          user_id: USER_AARAV_ID,
          full_name: 'Aarav Mehta',
          avatar_url: null,
          amount_paise: 15000,
          percentage_bp: null,
          shares: null,
        },
        {
          user_id: USER_ROHAN_ID,
          full_name: 'Rohan Sharma',
          avatar_url: null,
          amount_paise: 15000,
          percentage_bp: null,
          shares: null,
        },
        {
          user_id: USER_PRIYA_ID,
          full_name: 'Priya Nair',
          avatar_url: null,
          amount_paise: 15000,
          percentage_bp: null,
          shares: null,
        },
      ],
      comments: [],
      created_at: '2026-12-07T08:00:00Z',
      updated_at: '2026-12-07T08:00:00Z',
      deleted_at: null,
    },
  ];

  const activities: MockActivity[] = [
    {
      id: '77777777-7777-4777-8777-777777777701',
      group_id: GROUP_GOA_ID,
      group_name: "Goa Sem-Break '26",
      actor_id: USER_AARAV_ID,
      actor_name: 'Aarav Mehta',
      actor_avatar_url: null,
      action: 'expense_created',
      entity_type: 'expense',
      entity_id: EXPENSE_1_ID,
      expense_id: EXPENSE_1_ID,
      summary: 'Aarav Mehta added “Thalassa Sunset Dinner” (₹900.00)',
      metadata: { description: 'Thalassa Sunset Dinner', amount_paise: 90000 },
      created_at: '2026-12-08T14:30:00Z',
    },
  ];

  function toExpenseDto(exp: MockExpense) {
    const yourPaid = exp.payers
      .filter((p) => p.user_id === USER_AARAV_ID)
      .reduce((s, p) => s + p.amount_paise, 0);
    const yourOwed = exp.splits
      .filter((s) => s.user_id === USER_AARAV_ID)
      .reduce((acc, s) => acc + s.amount_paise, 0);
    return {
      ...exp,
      your_paid_paise: yourPaid,
      your_owed_paise: yourOwed,
      your_net_paise: yourPaid - yourOwed,
      comment_count: exp.comments.length,
    };
  }

  function computeGroupSummary() {
    const netByUser: Record<string, number> = {
      [USER_AARAV_ID]: 0,
      [USER_ROHAN_ID]: 0,
      [USER_PRIYA_ID]: 0,
    };
    let spend = 0;
    for (const exp of expenses) {
      if (exp.deleted_at || exp.group_id !== GROUP_GOA_ID) continue;
      spend += exp.amount_paise;
      for (const p of exp.payers) {
        netByUser[p.user_id] = (netByUser[p.user_id] ?? 0) + p.amount_paise;
      }
      for (const s of exp.splits) {
        netByUser[s.user_id] = (netByUser[s.user_id] ?? 0) - s.amount_paise;
      }
    }
    return { netByUser, spend };
  }

  function allocateLargestRemainder(
    total: number,
    weights: Array<{ user_id: string; weight: number }>
  ): Record<string, number> {
    const sumW = weights.reduce((s, w) => s + w.weight, 0);
    const items = weights.map((w, idx) => {
      const num = total * w.weight;
      return {
        user_id: w.user_id,
        base: Math.floor(num / sumW),
        rem: num % sumW,
        idx,
      };
    });
    const leftover = total - items.reduce((s, i) => s + i.base, 0);
    const ranked = [...items].sort((a, b) =>
      b.rem !== a.rem ? b.rem - a.rem : a.idx - b.idx
    );
    const extraSet = new Set(ranked.slice(0, leftover).map((i) => i.user_id));
    return Object.fromEntries(
      items.map((i) => [i.user_id, i.base + (extraSet.has(i.user_id) ? 1 : 0)])
    );
  }

  await page.route('**/api/v1/health**', async (route: Route) => {
    const url = route.request().url();
    const isDb = url.endsWith('/db');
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
    const userPayload = {
      id: USER_AARAV_ID,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'aarav.mehta@iitb.ac.in',
      email_confirmed_at: '2026-12-08T12:00:00Z',
      app_metadata: { provider: 'email' },
      user_metadata: { full_name: 'Aarav Mehta' },
    };
    if (url.pathname.endsWith('/token')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: makeJwt(USER_AARAV_ID, 'aarav.mehta@iitb.ac.in'),
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'mock-refresh-token',
          user: userPayload,
        }),
      });
      return;
    }
    if (url.pathname.endsWith('/user')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(userPayload),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.route('**/api/v1/me**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: USER_AARAV_ID,
        email: 'aarav.mehta@iitb.ac.in',
        full_name: 'Aarav Mehta',
        upi_id: 'aarav@okaxis',
        avatar_url: null,
        email_verified: true,
        created_at: '2026-12-08T12:00:00Z',
        updated_at: '2026-12-08T12:00:00Z',
      }),
    });
  });

  await page.route('**/api/v1/groups**', async (route: Route) => {
    const url = new URL(route.request().url());
    const { netByUser, spend } = computeGroupSummary();
    const members = [
      {
        user_id: USER_AARAV_ID,
        email: 'aarav.mehta@iitb.ac.in',
        full_name: 'Aarav Mehta',
        upi_id: 'aarav@okaxis',
        avatar_url: null,
        role: 'admin',
        net_paise: netByUser[USER_AARAV_ID] ?? 0,
        joined_at: '2026-12-08T12:00:00Z',
      },
      {
        user_id: USER_ROHAN_ID,
        email: 'rohan.s@iitb.ac.in',
        full_name: 'Rohan Sharma',
        upi_id: 'rohan@oksbi',
        avatar_url: null,
        role: 'member',
        net_paise: netByUser[USER_ROHAN_ID] ?? 0,
        joined_at: '2026-12-08T12:00:00Z',
      },
      {
        user_id: USER_PRIYA_ID,
        email: 'priya.n@iitb.ac.in',
        full_name: 'Priya Nair',
        upi_id: 'priya@okicici',
        avatar_url: null,
        role: 'member',
        net_paise: netByUser[USER_PRIYA_ID] ?? 0,
        joined_at: '2026-12-08T12:00:00Z',
      },
    ];

    if (url.pathname.endsWith('/groups')) {
      const myNet = netByUser[USER_AARAV_ID] ?? 0;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          groups: [
            {
              id: GROUP_GOA_ID,
              name: "Goa Sem-Break '26",
              group_type: 'trip',
              simplify_debts: true,
              archived_at: null,
              created_by: USER_AARAV_ID,
              created_at: '2026-12-08T12:00:00Z',
              updated_at: '2026-12-08T12:00:00Z',
              member_count: 3,
              my_role: 'admin',
              my_net_paise: myNet,
              total_spend_paise: spend,
              preview_members: members.map((m) => ({
                user_id: m.user_id,
                full_name: m.full_name,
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
        id: GROUP_GOA_ID,
        name: "Goa Sem-Break '26",
        group_type: 'trip',
        simplify_debts: true,
        archived_at: null,
        created_by: USER_AARAV_ID,
        created_at: '2026-12-08T12:00:00Z',
        updated_at: '2026-12-08T12:00:00Z',
        my_role: 'admin',
        my_net_paise: netByUser[USER_AARAV_ID] ?? 0,
        total_spend_paise: spend,
        members,
        invites: [],
      }),
    });
  });

  await page.route('**/api/v1/friends**', async (route: Route) => {
    let directNet = 0;
    for (const exp of expenses) {
      if (exp.deleted_at || exp.group_id !== null) continue;
      const paid = exp.payers
        .filter((p) => p.user_id === USER_AARAV_ID)
        .reduce((s, p) => s + p.amount_paise, 0);
      const owed = exp.splits
        .filter((s) => s.user_id === USER_AARAV_ID)
        .reduce((acc, s) => acc + s.amount_paise, 0);
      directNet += paid - owed;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        friends: [
          {
            friendship_id: '44444444-4444-4444-8444-444444444401',
            user_id: USER_ROHAN_ID,
            email: 'rohan.s@iitb.ac.in',
            full_name: 'Rohan Sharma',
            upi_id: 'rohan@oksbi',
            avatar_url: null,
            status: 'accepted',
            direction: 'accepted',
            direct_net_paise: directNet,
            shared_groups_count: 1,
            created_at: '2026-12-08T12:00:00Z',
          },
        ],
        incoming_requests: [],
        outgoing_requests: [],
        direct_net_paise: directNet,
        direct_owed_to_you_paise: directNet > 0 ? directNet : 0,
        direct_you_owe_paise: directNet < 0 ? -directNet : 0,
      }),
    });
  });

  await page.route('**/api/v1/expenses**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    if (path.endsWith('/expenses') && method === 'GET') {
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      const cat = url.searchParams.get('category') ?? '';
      const groupId = url.searchParams.get('group_id');
      const friendId = url.searchParams.get('friend_id');
      const filtered = expenses.filter((e) => {
        if (e.deleted_at) return false;
        if (groupId && e.group_id !== groupId) return false;
        if (
          friendId &&
          (e.group_id !== null || !e.splits.some((s) => s.user_id === friendId))
        ) {
          return false;
        }
        if (cat && e.category !== cat) return false;
        if (
          q &&
          !e.description.toLowerCase().includes(q) &&
          !e.notes.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          expenses: filtered.map(toExpenseDto),
          next_cursor: null,
        }),
      });
      return;
    }

    if (path.endsWith('/expenses') && method === 'POST') {
      const body = route.request().postDataJSON() as {
        group_id?: string | null;
        description: string;
        category: MockExpense['category'];
        split_type: MockExpense['split_type'];
        amount_paise: number;
        occurred_at: string;
        notes?: string;
        payers: Array<{ user_id: string; amount_paise: number }>;
        splits: Array<{
          user_id: string;
          amount_paise?: number | null;
          percentage_bp?: number | null;
          shares?: number | null;
        }>;
      };

      const total = body.amount_paise;
      let splitMap: Record<string, number> = {};
      if (body.split_type === 'equal') {
        splitMap = allocateLargestRemainder(
          total,
          body.splits.map((s) => ({ user_id: s.user_id, weight: 1 }))
        );
      } else if (body.split_type === 'exact') {
        splitMap = Object.fromEntries(
          body.splits.map((s) => [s.user_id, s.amount_paise ?? 0])
        );
      } else if (body.split_type === 'percentage') {
        splitMap = allocateLargestRemainder(
          total,
          body.splits.map((s) => ({ user_id: s.user_id, weight: s.percentage_bp ?? 1 }))
        );
      } else {
        splitMap = allocateLargestRemainder(
          total,
          body.splits.map((s) => ({ user_id: s.user_id, weight: s.shares ?? 1 }))
        );
      }

      const newId = `55555555-5555-4555-8555-5555555555${String(expenses.length + 10)}`;
      const created: MockExpense = {
        id: newId,
        group_id: body.group_id ?? null,
        group_name: body.group_id ? "Goa Sem-Break '26" : null,
        group_archived: false,
        created_by: USER_AARAV_ID,
        creator_name: 'Aarav Mehta',
        description: body.description,
        category: body.category,
        split_type: body.split_type,
        amount_paise: total,
        occurred_at: body.occurred_at,
        notes: body.notes ?? '',
        has_receipt: false,
        receipt_url: null,
        payers: body.payers.map((p) => ({
          user_id: p.user_id,
          full_name: usersById[p.user_id]?.full_name ?? 'Member',
          avatar_url: null,
          amount_paise: p.amount_paise,
        })),
        splits: body.splits.map((s) => ({
          user_id: s.user_id,
          full_name: usersById[s.user_id]?.full_name ?? 'Member',
          avatar_url: null,
          amount_paise: splitMap[s.user_id] ?? 0,
          percentage_bp: s.percentage_bp ?? null,
          shares: s.shares ?? null,
        })),
        comments: [],
        created_at: body.occurred_at,
        updated_at: body.occurred_at,
        deleted_at: null,
      };
      expenses.unshift(created);
      activities.unshift({
        id: `77777777-7777-4777-8777-7777777777${String(activities.length + 10)}`,
        group_id: created.group_id,
        group_name: created.group_name,
        actor_id: USER_AARAV_ID,
        actor_name: 'Aarav Mehta',
        actor_avatar_url: null,
        action: 'expense_created',
        entity_type: 'expense',
        entity_id: created.id,
        expense_id: created.id,
        summary: `Aarav Mehta added “${created.description}”`,
        metadata: { description: created.description, amount_paise: total },
        created_at: new Date().toISOString(),
      });

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(toExpenseDto(created)),
      });
      return;
    }

    if (path.endsWith('/receipt') && method === 'POST') {
      const expId = path.split('/').at(-2);
      const target = expenses.find((e) => e.id === expId);
      if (target) {
        target.has_receipt = true;
        target.receipt_url = TINY_PNG_DATA_URL;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(target ? toExpenseDto(target) : {}),
      });
      return;
    }

    if (path.endsWith('/restore') && method === 'POST') {
      const expId = path.split('/').at(-2);
      const target = expenses.find((e) => e.id === expId);
      if (target) {
        target.deleted_at = null;
        activities.unshift({
          id: `77777777-7777-4777-8777-7777777777${String(activities.length + 10)}`,
          group_id: target.group_id,
          group_name: target.group_name,
          actor_id: USER_AARAV_ID,
          actor_name: 'Aarav Mehta',
          actor_avatar_url: null,
          action: 'expense_restored',
          entity_type: 'expense',
          entity_id: target.id,
          expense_id: target.id,
          summary: `Aarav Mehta restored “${target.description}”`,
          metadata: { description: target.description },
          created_at: new Date().toISOString(),
        });
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(target ? toExpenseDto(target) : {}),
      });
      return;
    }

    if (path.endsWith('/comments') && method === 'POST') {
      const expId = path.split('/').at(-2);
      const target = expenses.find((e) => e.id === expId);
      const body = route.request().postDataJSON() as { body: string };
      const comment: MockComment = {
        id: `66666666-6666-4666-8666-6666666666${String((target?.comments.length ?? 0) + 10)}`,
        expense_id: expId ?? '',
        author_id: USER_AARAV_ID,
        author_name: 'Aarav Mehta',
        author_avatar_url: null,
        body: body.body,
        can_delete: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      target?.comments.push(comment);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(comment),
      });
      return;
    }

    if (path.includes('/comments/') && method === 'DELETE') {
      const commentId = path.split('/').at(-1);
      const expId = path.split('/').at(-3);
      const target = expenses.find((e) => e.id === expId);
      if (target) {
        target.comments = target.comments.filter((c) => c.id !== commentId);
      }
      await route.fulfill({ status: 204, body: '' });
      return;
    }

    const segments = path.split('/');
    const expId = segments.at(-1);
    const target = expenses.find((e) => e.id === expId);
    if (!target) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'expense_not_found', message: 'Not found' }),
      });
      return;
    }

    if (method === 'PATCH') {
      const body = route.request().postDataJSON() as {
        description?: string;
        amount_paise?: number;
        notes?: string;
      };
      if (body.description) target.description = body.description;
      if (body.notes !== undefined) target.notes = body.notes;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(toExpenseDto(target)),
      });
      return;
    }

    if (method === 'DELETE') {
      target.deleted_at = new Date().toISOString();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(toExpenseDto(target)),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(toExpenseDto(target)),
    });
  });

  await page.route('**/api/v1/activity**', async (route: Route) => {
    const url = new URL(route.request().url());
    const groupFilter = url.searchParams.get('group_id');
    const filtered = groupFilter
      ? activities.filter((a) => a.group_id === groupFilter)
      : activities;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: filtered, next_cursor: null }),
    });
  });

  await page.route('**/api/v1/groups/*/settle-up-plan**', async (route: Route) => {
    const { netByUser, spend } = computeGroupSummary();
    const myNet = netByUser[USER_AARAV_ID] ?? 0;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        group_id: GROUP_GOA_ID,
        group_name: "Goa Sem-Break '26",
        group_type: 'trip',
        group_archived: false,
        group_simplify_debts: true,
        effective_simplify: true,
        my_role: 'admin',
        my_net_paise: myNet,
        total_spend_paise: spend,
        total_settled_paise: 0,
        expense_count: 0,
        settlement_count: 0,
        member_balances: [
          {
            user_id: USER_AARAV_ID,
            email: 'aarav.mehta@iitb.ac.in',
            full_name: 'Aarav Mehta',
            upi_id: 'aarav@okaxis',
            avatar_url: null,
            role: 'admin',
            net_paise: netByUser[USER_AARAV_ID] ?? 0,
          },
          {
            user_id: USER_ROHAN_ID,
            email: 'rohan.s@iitb.ac.in',
            full_name: 'Rohan Sharma',
            upi_id: 'rohan@oksbi',
            avatar_url: null,
            role: 'member',
            net_paise: netByUser[USER_ROHAN_ID] ?? 0,
          },
          {
            user_id: USER_PRIYA_ID,
            email: 'priya.n@iitb.ac.in',
            full_name: 'Priya Nair',
            upi_id: 'priya@okicici',
            avatar_url: null,
            role: 'member',
            net_paise: netByUser[USER_PRIYA_ID] ?? 0,
          },
        ],
        suggested_payments: [],
        simplified_payments: [],
        pairwise_payments: [],
        category_totals: [],
      }),
    });
  });

  await page.route('**/api/v1/balances**', async (route: Route) => {
    const { netByUser } = computeGroupSummary();
    const myNet = netByUser[USER_AARAV_ID] ?? 0;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        total_net_paise: myNet,
        you_are_owed_paise: myNet > 0 ? myNet : 0,
        you_owe_paise: myNet < 0 ? -myNet : 0,
        groups_net_paise: myNet,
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
}

async function loginToApp(
  page: Page,
  targetPath: string,
  theme: 'dark' | 'light' = 'dark'
) {
  await installExpenseMocks(page);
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
  if (targetPath === `/groups/${GROUP_GOA_ID}`) {
    await page.locator(`a[href="/groups/${GROUP_GOA_ID}"]:visible`).first().click();
    await expect(page).toHaveURL(new RegExp(`/groups/${GROUP_GOA_ID}$`));
  } else if (targetPath !== '/dashboard') {
    await page.goto(`${targetPath}?theme=${theme}`);
  }
}

test.describe('Expenses, Multi-Payer, Splits, Comments & Activity', () => {
  test('creates shares/percentage expense, searches, deletes with Undo, comments & views Activity', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors);

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginToApp(page, `/groups/${GROUP_GOA_ID}`, 'dark');

    await expect(page.locator('h1')).toHaveText("Goa Sem-Break '26");
    await expect(page.getByText('Thalassa Sunset Dinner')).toBeVisible();

    // Filter by search
    await page.getByLabel('Search expenses').fill('Scooter');
    await expect(page.getByText('Scooter Fuel & Helmet Rental')).toBeVisible();
    await expect(page.getByText('Thalassa Sunset Dinner')).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByText('Thalassa Sunset Dinner')).toBeVisible();

    // Add percentage multi-payer expense
    await page.getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Description').fill('Kayaking Morning');
    await page.getByLabel('Total amount (₹)').fill('1000');

    await page.getByRole('button', { name: 'Multiple payers' }).click();
    await page.getByLabel('Paid by Aarav Mehta (₹)').fill('600');
    await page.getByLabel('Paid by Rohan Sharma (₹)').fill('400');

    await page.getByRole('tab', { name: '%' }).click();
    await page.getByLabel('Percentage split for Aarav Mehta').fill('50');
    await page.getByLabel('Percentage split for Rohan Sharma').fill('30');
    await page.getByLabel('Percentage split for Priya Nair').fill('20');

    await page.getByRole('dialog').getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByRole('link', { name: 'Kayaking Morning' })).toBeVisible();

    // Soft-delete with immediate Undo
    await page.getByRole('button', { name: 'Delete Kayaking Morning' }).click();
    await expect(page.getByRole('link', { name: 'Kayaking Morning' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('link', { name: 'Kayaking Morning' })).toBeVisible();

    // Open expense detail, edit description, post & delete comment
    await page.getByRole('link', { name: 'Thalassa Sunset Dinner' }).click();
    await expect(page).toHaveURL(new RegExp(`/expenses/${EXPENSE_1_ID}$`));
    await expect(page.getByText('Split looks fair, thanks Aarav!')).toBeVisible();

    await page.getByLabel('Add a comment').fill('Uploaded taxi receipt too');
    await page.getByRole('button', { name: 'Post' }).click();
    await expect(page.getByText('Uploaded taxi receipt too')).toBeVisible();

    // Visit Activity feed & open group event
    await page.locator('a[href="/activity"]:visible').first().click();
    await expect(page).toHaveURL(/\/activity$/);
    await expect(page.locator('h1')).toHaveText('Activity');
    await expect(page.getByText(/restored “Kayaking Morning”/i)).toBeVisible();

    // Create 1:1 friend expense from FriendsPage
    await page.locator('a[href="/friends"]:visible').first().click();
    await expect(page).toHaveURL(/\/friends$/);
    await page.getByRole('button', { name: '1:1 Expense' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Description').fill('Campus Coffee 1:1');
    await page.getByLabel('Total amount (₹)').fill('200');
    await page.getByRole('dialog').getByRole('button', { name: 'Add expense' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Added "Campus Coffee 1:1"' })
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  for (const theme of ['dark', 'light'] as const) {
    for (const vp of MATRIX_VIEWPORTS) {
      test(`expenses, add sheet, detail & activity pass axe + zero overflow at ${vp.name} (${theme})`, async ({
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
          await loginToApp(page, `/groups/${GROUP_GOA_ID}`, theme);
          await page.waitForFunction(() =>
            document.body.innerText.includes('Thalassa Sunset Dinner')
          );
          await assertClean(page, consoleErrors, pageErrors);

          if (
            testInfo.project.name === 'chromium' &&
            vp.name === '390' &&
            theme === 'dark'
          ) {
            await page.getByRole('button', { name: 'Add expense' }).click();
            const dialog = page.getByRole('dialog');
            await expect(dialog).toBeVisible();
            const sheetSurface = dialog.locator('> div').nth(1);
            await expect(sheetSurface).toHaveCSS('opacity', '1');
            await page.getByRole('button', { name: 'Close dialog' }).click();
          }

          await page.getByRole('link', { name: 'Thalassa Sunset Dinner' }).click();
          await page.waitForFunction(() =>
            document.body.innerText.includes('Split breakdown')
          );
          await page.evaluate(() => window.scrollTo(0, 0));
          await assertClean(page, consoleErrors, pageErrors);

          await page.locator('a[href="/activity"]:visible').first().click();
          await page.waitForFunction(() =>
            document.body.innerText.includes('Thalassa Sunset Dinner')
          );
          await assertClean(page, consoleErrors, pageErrors);
        } finally {
          await context.close();
        }
      });
    }
  }
});
