import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';

const MATRIX_VIEWPORTS = [
  { name: '360', width: 360, height: 800 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1440', width: 1440, height: 900 },
] as const;

const USER_AARAV_ID = '11111111-1111-4111-8111-111111111111';
const USER_ROHAN_ID = '22222222-2222-4222-8222-222222222222';
const USER_PRIYA_ID = '33333333-3333-4333-8333-333333333333';
const GROUP_GOA_ID = 'aaaa1111-1111-4111-8111-111111111111';
const FRIENDSHIP_ROHAN_ID = 'bbbb1111-1111-4111-8111-111111111111';

const FAKE_REFRESH_TOKEN = 'test-refresh-token-balances';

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

interface MockSettlement {
  id: string;
  group_id: string | null;
  group_name: string | null;
  group_archived: boolean;
  from_user: {
    user_id: string;
    full_name: string;
    upi_id: string | null;
    avatar_url: string | null;
  };
  to_user: {
    user_id: string;
    full_name: string;
    upi_id: string | null;
    avatar_url: string | null;
  };
  amount_paise: number;
  method: 'upi' | 'cash';
  note: string;
  settled_at: string;
  upi_link: string | null;
  can_delete: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  idempotency_key: string | null;
}

interface MockNotification {
  id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  group_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  expense_id: string | null;
}

function attachCleanConsoleListeners(
  page: Page,
  consoleErrors: string[],
  pageErrors: string[]
) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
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

function makeFakeSession() {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: makeJwt(USER_AARAV_ID, 'aarav.mehta@iitb.ac.in'),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: FAKE_REFRESH_TOKEN,
    user: {
      id: USER_AARAV_ID,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'aarav.mehta@iitb.ac.in',
      email_confirmed_at: '2026-12-08T10:00:00Z',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { full_name: 'Aarav Mehta' },
      created_at: '2026-12-08T10:00:00Z',
    },
  };
}

async function installBalanceMocks(page: Page) {
  const session = makeFakeSession();
  const profile = {
    id: USER_AARAV_ID,
    email: 'aarav.mehta@iitb.ac.in',
    full_name: 'Aarav Mehta',
    upi_id: 'aarav@okaxis',
    avatar_url: null,
    default_currency: 'INR',
    created_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-09T09:00:00Z',
  };

  const usersById: Record<
    string,
    { user_id: string; email: string; full_name: string; upi_id: string | null }
  > = {
    [USER_AARAV_ID]: {
      user_id: USER_AARAV_ID,
      email: 'aarav.mehta@iitb.ac.in',
      full_name: 'Aarav Mehta',
      upi_id: 'aarav@okaxis',
    },
    [USER_ROHAN_ID]: {
      user_id: USER_ROHAN_ID,
      email: 'rohan.s@iitb.ac.in',
      full_name: 'Rohan Sharma',
      upi_id: 'rohan@oksbi',
    },
    [USER_PRIYA_ID]: {
      user_id: USER_PRIYA_ID,
      email: 'priya.n@iitb.ac.in',
      full_name: 'Priya Nair',
      upi_id: 'priya@okicici',
    },
  };

  function getMockUser(id: string) {
    return (
      usersById[id] ?? {
        user_id: id,
        email: 'member@iitb.ac.in',
        full_name: 'Member',
        upi_id: null,
      }
    );
  }

  let simplifyDebts = true;
  const groupExpenses = [
    {
      id: 'eeee1111-1111-4111-8111-111111111111',
      description: 'Thalassa Sunset Dinner',
      category: 'food',
      total_amount_paise: 60000,
      paid_by: USER_ROHAN_ID,
      owes_by: USER_AARAV_ID,
      share_paise: 30000,
    },
    {
      id: 'eeee2222-2222-4222-8222-222222222222',
      description: 'Anjuna Scooter Rentals',
      category: 'travel',
      total_amount_paise: 60000,
      paid_by: USER_PRIYA_ID,
      owes_by: USER_ROHAN_ID,
      share_paise: 30000,
    },
  ];

  const settlements: MockSettlement[] = [];
  let settlementCounter = 1;

  const notifications: MockNotification[] = [
    {
      id: 'nnnn1111-1111-4111-8111-111111111111',
      title: 'Added to Goa Sem-Break \u201926',
      body: 'Rohan Sharma added "Thalassa Sunset Dinner" (\u20b9600.00). Your share: \u20b9300.00.',
      read_at: null,
      created_at: '2026-12-09T09:10:00+05:30',
      group_id: GROUP_GOA_ID,
      entity_type: 'expense',
      entity_id: 'eeee1111-1111-4111-8111-111111111111',
      expense_id: 'eeee1111-1111-4111-8111-111111111111',
    },
    {
      id: 'nnnn2222-2222-4222-8222-222222222222',
      title: '1:1 coffee split recorded',
      body: 'Rohan Sharma added "Library Cold Coffee" (\u20b9500.00). You owe \u20b9250.00.',
      read_at: null,
      created_at: '2026-12-09T08:45:00+05:30',
      group_id: null,
      entity_type: 'expense',
      entity_id: 'ffff1111-1111-4111-8111-111111111111',
      expense_id: 'ffff1111-1111-4111-8111-111111111111',
    },
  ];

  function computeGroupBalances() {
    const net: Record<string, number> = {
      [USER_AARAV_ID]: -30000,
      [USER_ROHAN_ID]: 0,
      [USER_PRIYA_ID]: 30000,
    };

    const activeGroupStl = settlements.filter(
      (s) => s.group_id === GROUP_GOA_ID && s.deleted_at === null
    );
    let settledPaise = 0;
    for (const s of activeGroupStl) {
      settledPaise += s.amount_paise;
      net[s.from_user.user_id] = (net[s.from_user.user_id] ?? 0) + s.amount_paise;
      net[s.to_user.user_id] = (net[s.to_user.user_id] ?? 0) - s.amount_paise;
    }

    const aaravPaidPriya = activeGroupStl.reduce(
      (sum, s) =>
        s.from_user.user_id === USER_AARAV_ID && s.to_user.user_id === USER_PRIYA_ID
          ? sum + s.amount_paise
          : sum,
      0
    );

    const simplifiedPayments =
      aaravPaidPriya < 30000
        ? [
            {
              from_user: {
                user_id: USER_AARAV_ID,
                full_name: 'Aarav Mehta',
                upi_id: 'aarav@okaxis',
                avatar_url: null,
              },
              to_user: {
                user_id: USER_PRIYA_ID,
                full_name: 'Priya Nair',
                upi_id: 'priya@okicici',
                avatar_url: null,
              },
              amount_paise: 30000 - aaravPaidPriya,
              upi_link: `upi://pay?pa=priya%40okicici&pn=Priya+Nair&am=${((30000 - aaravPaidPriya) / 100).toFixed(2)}&cu=INR&tn=SplitIt+settlement`,
            },
          ]
        : [];

    const pairwisePayments =
      aaravPaidPriya >= 30000
        ? []
        : [
            {
              from_user: {
                user_id: USER_AARAV_ID,
                full_name: 'Aarav Mehta',
                upi_id: 'aarav@okaxis',
                avatar_url: null,
              },
              to_user: {
                user_id: USER_ROHAN_ID,
                full_name: 'Rohan Sharma',
                upi_id: 'rohan@oksbi',
                avatar_url: null,
              },
              amount_paise: 30000,
              upi_link:
                'upi://pay?pa=rohan%40oksbi&pn=Rohan+Sharma&am=300.00&cu=INR&tn=SplitIt+settlement',
            },
            {
              from_user: {
                user_id: USER_ROHAN_ID,
                full_name: 'Rohan Sharma',
                upi_id: 'rohan@oksbi',
                avatar_url: null,
              },
              to_user: {
                user_id: USER_PRIYA_ID,
                full_name: 'Priya Nair',
                upi_id: 'priya@okicici',
                avatar_url: null,
              },
              amount_paise: 30000,
              upi_link:
                'upi://pay?pa=priya%40okicici&pn=Priya+Nair&am=300.00&cu=INR&tn=SplitIt+settlement',
            },
          ];

    return {
      net,
      settledPaise,
      activeCount: activeGroupStl.length,
      simplifiedPayments,
      pairwisePayments,
    };
  }

  function computeDirectRohanNet() {
    let net = -25000;
    for (const s of settlements) {
      if (s.group_id === null && s.deleted_at === null) {
        if (
          s.from_user.user_id === USER_AARAV_ID &&
          s.to_user.user_id === USER_ROHAN_ID
        ) {
          net += s.amount_paise;
        } else if (
          s.from_user.user_id === USER_ROHAN_ID &&
          s.to_user.user_id === USER_AARAV_ID
        ) {
          net -= s.amount_paise;
        }
      }
    }
    return net;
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
    if (url.pathname.endsWith('/user')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(session.user),
      });
      return;
    }
    if (url.pathname.endsWith('/token')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(session),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.route('**/api/v1/me**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(profile),
    });
  });

  await page.route('**/api/v1/groups**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const { net } = computeGroupBalances();

    const members = [
      {
        user_id: USER_AARAV_ID,
        email: 'aarav.mehta@iitb.ac.in',
        full_name: 'Aarav Mehta',
        upi_id: 'aarav@okaxis',
        avatar_url: null,
        role: 'admin',
        net_paise: net[USER_AARAV_ID] ?? 0,
        joined_at: '2026-12-08T12:00:00Z',
      },
      {
        user_id: USER_ROHAN_ID,
        email: 'rohan.s@iitb.ac.in',
        full_name: 'Rohan Sharma',
        upi_id: 'rohan@oksbi',
        avatar_url: null,
        role: 'member',
        net_paise: net[USER_ROHAN_ID] ?? 0,
        joined_at: '2026-12-08T12:00:00Z',
      },
      {
        user_id: USER_PRIYA_ID,
        email: 'priya.n@iitb.ac.in',
        full_name: 'Priya Nair',
        upi_id: 'priya@okicici',
        avatar_url: null,
        role: 'member',
        net_paise: net[USER_PRIYA_ID] ?? 0,
        joined_at: '2026-12-08T12:00:00Z',
      },
    ];

    if (url.pathname.endsWith('/groups') && method === 'GET') {
      const myNet = net[USER_AARAV_ID] ?? 0;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          groups: [
            {
              id: GROUP_GOA_ID,
              name: "Goa Sem-Break '26",
              group_type: 'trip',
              simplify_debts: simplifyDebts,
              archived_at: null,
              created_by: USER_AARAV_ID,
              created_at: '2026-12-08T12:00:00Z',
              updated_at: '2026-12-09T09:00:00Z',
              member_count: 3,
              my_role: 'admin',
              my_net_paise: myNet,
              total_spend_paise: 120000,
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

    if (method === 'PATCH') {
      const body = route.request().postDataJSON() as { simplify_debts?: boolean };
      if (typeof body.simplify_debts === 'boolean') {
        simplifyDebts = body.simplify_debts;
      }
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: GROUP_GOA_ID,
        name: "Goa Sem-Break '26",
        group_type: 'trip',
        simplify_debts: simplifyDebts,
        archived_at: null,
        created_by: USER_AARAV_ID,
        created_at: '2026-12-08T12:00:00Z',
        updated_at: '2026-12-09T09:00:00Z',
        my_role: 'admin',
        my_net_paise: net[USER_AARAV_ID] ?? 0,
        total_spend_paise: 120000,
        members,
        invites: [],
      }),
    });
  });

  // Registered AFTER /groups** so LIFO route matching intercepts /settle-up-plan first.
  await page.route('**/api/v1/groups/*/settle-up-plan**', async (route: Route) => {
    const url = new URL(route.request().url());
    const simplifyParam = url.searchParams.get('simplify');
    const effective =
      simplifyParam === 'true' ? true : simplifyParam === 'false' ? false : simplifyDebts;
    const { net, settledPaise, activeCount, simplifiedPayments, pairwisePayments } =
      computeGroupBalances();

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        group_id: GROUP_GOA_ID,
        group_name: "Goa Sem-Break '26",
        group_type: 'trip',
        group_archived: false,
        group_simplify_debts: simplifyDebts,
        effective_simplify: effective,
        my_role: 'admin',
        my_net_paise: net[USER_AARAV_ID] ?? 0,
        total_spend_paise: 120000,
        total_settled_paise: settledPaise,
        expense_count: 2,
        settlement_count: activeCount,
        member_balances: [
          {
            user_id: USER_AARAV_ID,
            email: 'aarav.mehta@iitb.ac.in',
            full_name: 'Aarav Mehta',
            upi_id: 'aarav@okaxis',
            avatar_url: null,
            role: 'admin',
            net_paise: net[USER_AARAV_ID] ?? 0,
          },
          {
            user_id: USER_ROHAN_ID,
            email: 'rohan.s@iitb.ac.in',
            full_name: 'Rohan Sharma',
            upi_id: 'rohan@oksbi',
            avatar_url: null,
            role: 'member',
            net_paise: net[USER_ROHAN_ID] ?? 0,
          },
          {
            user_id: USER_PRIYA_ID,
            email: 'priya.n@iitb.ac.in',
            full_name: 'Priya Nair',
            upi_id: 'priya@okicici',
            avatar_url: null,
            role: 'member',
            net_paise: net[USER_PRIYA_ID] ?? 0,
          },
        ],
        suggested_payments: effective ? simplifiedPayments : pairwisePayments,
        simplified_payments: simplifiedPayments,
        pairwise_payments: pairwisePayments,
        category_totals: [
          { category: 'food', amount_paise: 60000, expense_count: 1 },
          { category: 'travel', amount_paise: 60000, expense_count: 1 },
        ],
      }),
    });
  });

  await page.route('**/api/v1/friends**', async (route: Route) => {
    const directRohan = computeDirectRohanNet();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        friends: [
          {
            friendship_id: FRIENDSHIP_ROHAN_ID,
            user_id: USER_ROHAN_ID,
            email: 'rohan.s@iitb.ac.in',
            full_name: 'Rohan Sharma',
            upi_id: 'rohan@oksbi',
            avatar_url: null,
            status: 'accepted',
            direction: 'accepted',
            direct_net_paise: directRohan,
            shared_groups_count: 1,
            created_at: '2026-12-08T12:00:00Z',
          },
        ],
        incoming_requests: [],
        outgoing_requests: [],
        direct_net_paise: directRohan,
        direct_owed_to_you_paise: directRohan > 0 ? directRohan : 0,
        direct_you_owe_paise: directRohan < 0 ? -directRohan : 0,
      }),
    });
  });

  await page.route('**/api/v1/balances**', async (route: Route) => {
    const { net } = computeGroupBalances();
    const groupNet = net[USER_AARAV_ID] ?? 0;
    const directRohan = computeDirectRohanNet();
    const totalNet = groupNet + directRohan;
    const youAreOwed =
      (groupNet > 0 ? groupNet : 0) + (directRohan > 0 ? directRohan : 0);
    const youOwe = (groupNet < 0 ? -groupNet : 0) + (directRohan < 0 ? -directRohan : 0);

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        total_net_paise: totalNet,
        you_are_owed_paise: youAreOwed,
        you_owe_paise: youOwe,
        groups_net_paise: groupNet,
        direct_net_paise: directRohan,
        groups: [
          {
            group_id: GROUP_GOA_ID,
            group_name: "Goa Sem-Break '26",
            group_type: 'trip',
            simplify_debts: simplifyDebts,
            archived_at: null,
            net_paise: groupNet,
            total_spend_paise: 120000,
            member_count: 3,
          },
        ],
        friends: [
          {
            friendship_id: FRIENDSHIP_ROHAN_ID,
            user_id: USER_ROHAN_ID,
            full_name: 'Rohan Sharma',
            email: 'rohan.s@iitb.ac.in',
            upi_id: 'rohan@oksbi',
            avatar_url: null,
            net_paise: directRohan,
            upi_link:
              directRohan < 0
                ? 'upi://pay?pa=rohan%40oksbi&pn=Rohan+Sharma&am=250.00&cu=INR'
                : null,
          },
        ],
      }),
    });
  });

  await page.route('**/api/v1/expenses**', async (route: Route) => {
    const url = new URL(route.request().url());
    const friendId = url.searchParams.get('friend_id');
    if (friendId) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          expenses: [
            {
              id: 'ffff1111-1111-4111-8111-111111111111',
              group_id: null,
              group_name: null,
              group_archived: false,
              description: 'Library Cold Coffee',
              amount_paise: 50000,
              category: 'food',
              occurred_at: '2026-12-09T08:40:00+05:30',
              notes: '',
              has_receipt: false,
              receipt_url: null,
              split_type: 'equal',
              created_by: USER_ROHAN_ID,
              creator_name: 'Rohan Sharma',
              your_paid_paise: 0,
              your_owed_paise: 25000,
              your_net_paise: -25000,
              comment_count: 0,
              payers: [
                {
                  user_id: USER_ROHAN_ID,
                  full_name: 'Rohan Sharma',
                  avatar_url: null,
                  amount_paise: 50000,
                },
              ],
              splits: [
                {
                  user_id: USER_ROHAN_ID,
                  full_name: 'Rohan Sharma',
                  avatar_url: null,
                  amount_paise: 25000,
                  percentage_bp: null,
                  shares: null,
                },
                {
                  user_id: USER_AARAV_ID,
                  full_name: 'Aarav Mehta',
                  avatar_url: null,
                  amount_paise: 25000,
                  percentage_bp: null,
                  shares: null,
                },
              ],
              comments: [],
              created_at: '2026-12-09T08:40:00+05:30',
              updated_at: '2026-12-09T08:40:00+05:30',
              deleted_at: null,
            },
          ],
          next_cursor: null,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        expenses: groupExpenses.map((e) => {
          const yourPaid = e.paid_by === USER_AARAV_ID ? e.total_amount_paise : 0;
          const yourOwed =
            e.paid_by === USER_AARAV_ID || e.owes_by === USER_AARAV_ID
              ? e.share_paise
              : 0;
          return {
            id: e.id,
            group_id: GROUP_GOA_ID,
            group_name: "Goa Sem-Break '26",
            group_archived: false,
            description: e.description,
            amount_paise: e.total_amount_paise,
            category: e.category,
            occurred_at: '2026-12-09T08:00:00+05:30',
            notes: '',
            has_receipt: false,
            receipt_url: null,
            split_type: 'equal',
            created_by: e.paid_by,
            creator_name: getMockUser(e.paid_by).full_name,
            your_paid_paise: yourPaid,
            your_owed_paise: yourOwed,
            your_net_paise: yourPaid - yourOwed,
            comment_count: 0,
            payers: [
              {
                user_id: e.paid_by,
                full_name: getMockUser(e.paid_by).full_name,
                avatar_url: null,
                amount_paise: e.total_amount_paise,
              },
            ],
            splits: [
              {
                user_id: e.paid_by,
                full_name: getMockUser(e.paid_by).full_name,
                avatar_url: null,
                amount_paise: e.share_paise,
                percentage_bp: null,
                shares: null,
              },
              {
                user_id: e.owes_by,
                full_name: getMockUser(e.owes_by).full_name,
                avatar_url: null,
                amount_paise: e.share_paise,
                percentage_bp: null,
                shares: null,
              },
            ],
            comments: [],
            created_at: '2026-12-09T08:00:00+05:30',
            updated_at: '2026-12-09T08:00:00+05:30',
            deleted_at: null,
          };
        }),
        next_cursor: null,
      }),
    });
  });

  await page.route('**/api/v1/settlements**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname.endsWith('/settlements') && method === 'GET') {
      const gid = url.searchParams.get('group_id');
      const fid = url.searchParams.get('friend_id');
      const list = settlements.filter((s) => {
        if (s.deleted_at !== null) return false;
        if (gid) return s.group_id === gid;
        if (fid) {
          return (
            s.group_id === null &&
            ((s.from_user.user_id === fid && s.to_user.user_id === USER_AARAV_ID) ||
              (s.to_user.user_id === fid && s.from_user.user_id === USER_AARAV_ID))
          );
        }
        return true;
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ settlements: list, next_cursor: null }),
      });
      return;
    }

    if (url.pathname.endsWith('/settlements') && method === 'POST') {
      const body = route.request().postDataJSON() as {
        group_id?: string | null;
        from_user_id: string;
        to_user_id: string;
        amount_paise: number;
        method: 'upi' | 'cash';
        note?: string;
        settled_at?: string;
      };
      const idempKey = route.request().headers()['idempotency-key'] ?? null;
      const existing = idempKey
        ? settlements.find((s) => s.idempotency_key === idempKey)
        : undefined;
      if (existing) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(existing),
        });
        return;
      }

      const fromU = getMockUser(body.from_user_id);
      const toU = getMockUser(body.to_user_id);
      const created: MockSettlement = {
        id: `ssss${String(settlementCounter++).padStart(4, '0')}-1111-4111-8111-111111111111`,
        group_id: body.group_id ?? null,
        group_name: body.group_id ? "Goa Sem-Break '26" : null,
        group_archived: false,
        from_user: {
          user_id: fromU.user_id,
          full_name: fromU.full_name,
          upi_id: fromU.upi_id,
          avatar_url: null,
        },
        to_user: {
          user_id: toU.user_id,
          full_name: toU.full_name,
          upi_id: toU.upi_id,
          avatar_url: null,
        },
        amount_paise: body.amount_paise,
        method: body.method,
        note: body.note ?? '',
        settled_at: body.settled_at ?? '2026-12-09T09:15:00+05:30',
        upi_link:
          body.method === 'upi' && toU.upi_id
            ? `upi://pay?pa=${encodeURIComponent(toU.upi_id)}&pn=${encodeURIComponent(toU.full_name)}&am=${(body.amount_paise / 100).toFixed(2)}&cu=INR`
            : null,
        can_delete: true,
        created_at: '2026-12-09T09:15:00+05:30',
        updated_at: '2026-12-09T09:15:00+05:30',
        deleted_at: null,
        idempotency_key: idempKey,
      };
      settlements.unshift(created);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(created),
      });
      return;
    }

    const restoreMatch = /\/settlements\/([^/]+)\/restore$/.exec(url.pathname);
    if (restoreMatch && method === 'POST') {
      const target = settlements.find((s) => s.id === restoreMatch[1]);
      if (target) {
        target.deleted_at = null;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(target),
        });
        return;
      }
    }

    const idMatch = /\/settlements\/([^/]+)$/.exec(url.pathname);
    if (idMatch && method === 'DELETE') {
      const target = settlements.find((s) => s.id === idMatch[1]);
      if (target) {
        target.deleted_at = '2026-12-09T09:20:00+05:30';
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(target),
        });
        return;
      }
    }

    await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });

  await page.route('**/api/v1/notifications**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname.endsWith('/notifications/read-all') && method === 'POST') {
      let count = 0;
      for (const n of notifications) {
        if (n.read_at === null) {
          n.read_at = '2026-12-09T09:30:00+05:30';
          count += 1;
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ marked_read: count, unread_count: 0 }),
      });
      return;
    }

    const oneMatch = /\/notifications\/([^/]+)\/read$/.exec(url.pathname);
    if (oneMatch && method === 'POST') {
      const target = notifications.find((n) => n.id === oneMatch[1]);
      if (target) {
        target.read_at = '2026-12-09T09:25:00+05:30';
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(target),
        });
        return;
      }
    }

    const unreadOnly = url.searchParams.get('unread_only') === 'true';
    const unreadCount = notifications.filter((n) => n.read_at === null).length;
    const filtered = unreadOnly
      ? notifications.filter((n) => n.read_at === null)
      : notifications;

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        notifications: filtered,
        unread_count: unreadCount,
        next_cursor: null,
      }),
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

async function loginToApp(page: Page, targetPath: string, theme: 'dark' | 'light') {
  await installBalanceMocks(page);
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
    await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', theme);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
  }
}

test.describe('Balances, Simplify Debts, Settlements, UPI & Notifications', () => {
  test('Full flow: Dashboard, Simplify toggle, UPI Settle up + confetti, Undo, 1:1 cash & Notifications', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors);

    try {
      await loginToApp(page, '/dashboard', 'dark');

      // 1. Dashboard sub-metrics & unread notifications badge
      await expect(page.getByText('You owe: ₹550.00')).toBeVisible();
      await expect(page.getByText('Owed to you: ₹0.00')).toBeVisible();
      await expect(
        page.locator('aside a[href="/notifications"]').getByText('2')
      ).toBeVisible();

      // 2. Navigate to Group -> Balances tab
      await page.locator(`a[href="/groups/${GROUP_GOA_ID}"]:visible`).first().click();
      await expect(page).toHaveURL(new RegExp(`/groups/${GROUP_GOA_ID}$`));
      await page.getByRole('tab', { name: 'Balances' }).click();

      // Initially Simplify debts ON -> 1 transfer: You pay Priya Nair ₹300.00
      await expect(
        page.getByRole('switch', { name: /Simplify debts.*ON/i })
      ).toBeVisible();
      await expect(page.getByText('Priya Nair').first()).toBeVisible();
      await expect(page.getByRole('link', { name: /Pay UPI/i })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Settle up' })).toHaveCount(2); // row + header button

      // Toggle Simplify debts OFF -> pairwise 2 transfers appear
      await page.getByRole('switch', { name: /Simplify debts/i }).click();
      await expect(
        page.getByRole('switch', { name: /Simplify debts.*OFF/i })
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Settle up' })).toHaveCount(3);
      await expect(page.getByRole('link', { name: /Pay UPI/i })).toHaveCount(0);

      // Toggle Simplify debts back ON -> 1 transfer
      await page.getByRole('switch', { name: /Simplify debts/i }).click();
      await expect(
        page.getByRole('switch', { name: /Simplify debts.*ON/i })
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Settle up' })).toHaveCount(2);

      // 3. Open SettleUpSheet from suggested transfer on desktop -> QR only (no Pay UPI link)
      await page.getByRole('button', { name: 'Settle up' }).last().click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('priya@okicici')).toBeVisible();
      await expect(dialog.locator('a[href^="upi://pay"]')).toHaveCount(0);

      const qrBtn = dialog.getByRole('button', { name: 'Show UPI QR' });
      await expect(qrBtn).toBeVisible();
      await qrBtn.click();
      const qrPanel = dialog.getByTestId('upi-qr-panel');
      await expect(qrPanel).toBeVisible();
      await expect(qrPanel.locator('svg')).toBeVisible();
      await expect(qrPanel.getByText(/Scan with GPay, PhonePe, Paytm/i)).toBeVisible();
      await dialog.getByRole('button', { name: 'Hide UPI QR' }).click();
      await expect(qrPanel).toBeHidden();

      await dialog.getByRole('button', { name: 'Record payment' }).click();
      await expect(page.getByTestId('settle-success-view')).toBeVisible();
      await expect(page.getByText('Payment recorded!')).toBeVisible();
      await dialog.getByRole('button', { name: 'Done' }).click();
      await expect(dialog).toBeHidden();

      // Balances now settled cleanly & Settlement records shows (1)
      await expect(page.getByText('All balances settled')).toBeVisible();
      await expect(page.getByText('Settlement records (1)')).toBeVisible();

      // 4. Totals tab
      await page.getByRole('tab', { name: 'Totals' }).click();
      await expect(page.getByText('Total group spend')).toBeVisible();
      await expect(page.getByText('₹1,200.00').first()).toBeVisible();
      await expect(page.getByText('Total settled')).toBeVisible();
      await expect(page.getByText('₹300.00').first()).toBeVisible();
      await expect(page.getByText('Food & Drinks').first()).toBeVisible();
      await expect(page.getByText('Travel & Cab').first()).toBeVisible();

      // 5. Delete & Undo settlement on Balances tab
      await page.getByRole('tab', { name: 'Balances' }).click();
      await page.getByRole('button', { name: /Remove settlement ₹300\.00/i }).click();
      await expect(page.getByText('Settlement records (0)')).toBeVisible();
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(page.getByText('Settlement records (1)')).toBeVisible();

      // 6. Friends 1:1 cash settlement
      await page.locator('aside a[href="/friends"]').click();
      await expect(page).toHaveURL(/\/friends$/);
      await page.getByRole('button', { name: 'Settle up' }).first().click();
      const friendDialog = page.getByRole('dialog');
      await expect(friendDialog).toBeVisible();
      await friendDialog.getByRole('radio', { name: 'Cash' }).click();
      await friendDialog.getByRole('button', { name: 'Record payment' }).click();
      await expect(page.getByTestId('settle-success-view')).toBeVisible();
      await friendDialog.getByRole('button', { name: 'Done' }).click();

      // View 1:1 splits shows 1:1 Settlements card
      await page.getByRole('button', { name: 'View 1:1 splits' }).click();
      await expect(page.getByText('1:1 Settlements')).toBeVisible();

      // 7. Notifications page + mark read + mark all read
      await page.locator('aside a[href="/notifications"]').click();
      await expect(page).toHaveURL(/\/notifications$/);
      await expect(page.getByText('Mark all read (2)')).toBeVisible();
      await page.getByRole('button', { name: 'Mark read' }).first().click();
      await expect(page.getByText('Mark all read (1)')).toBeVisible();

      await page.getByRole('tab', { name: /Unread \(1\)/i }).click();
      await page.getByRole('button', { name: 'Mark all read (1)' }).click();
      await expect(page.getByText('No unread notifications')).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  for (const theme of ['dark', 'light'] as const) {
    for (const vp of MATRIX_VIEWPORTS) {
      test(`Balances, Totals, Settle sheet & Notifications pass axe + zero overflow at ${vp.name} (${theme})`, async ({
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
          await page.getByRole('tab', { name: 'Balances' }).click();
          await expect(page.getByText('Member balances')).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, 0));
          await assertClean(page, consoleErrors, pageErrors);

          if (
            testInfo.project.name === 'chromium' &&
            vp.name === '390' &&
            theme === 'dark'
          ) {
            await page.getByRole('button', { name: 'Settle up' }).last().click();
            const dialog = page.getByRole('dialog');
            await expect(dialog).toBeVisible();
            const sheetSurface = dialog.locator('> div').nth(1);
            await expect(sheetSurface).toHaveCSS('opacity', '1');
            await dialog.getByRole('button', { name: 'Show UPI QR' }).click();
            await expect(dialog.getByTestId('upi-qr-panel')).toBeVisible();
            await assertClean(page, consoleErrors, pageErrors);
            await page.getByRole('button', { name: 'Close dialog' }).click();
          }

          await page.getByRole('tab', { name: 'Totals' }).click();
          await expect(page.getByText('Spend by category')).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, 0));
          await assertClean(page, consoleErrors, pageErrors);

          await page.evaluate(() => document.fonts.ready);
          await page.locator('a[href="/notifications"]:visible').first().click();
          await expect(page).toHaveURL(/\/notifications$/);
          await expect(page.getByText('Mark all read (2)')).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, 0));
          await assertClean(page, consoleErrors, pageErrors);
        } finally {
          await context.close();
        }
      });
    }
  }

  test('shows UPI app link only (no QR) on touch devices even at desktop-site width', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1024, height: 768 },
      hasTouch: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    try {
      await loginToApp(page, `/groups/${GROUP_GOA_ID}`, 'dark');
      await page.getByRole('tab', { name: 'Balances' }).click();

      await expect(page.getByRole('link', { name: /Pay UPI/i })).toHaveCount(1);
      await page.getByRole('button', { name: 'Settle up' }).last().click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();

      const upiLink = dialog.locator('a[href^="upi://pay"]');
      await expect(upiLink).toHaveAttribute('href', /pa=priya%40okicici/);
      await expect(upiLink).toHaveAttribute('href', /am=300\.00/);
      await expect(dialog.getByRole('button', { name: /Show UPI QR/i })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
