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
const GROUP_SEED_ID = '22222222-2222-4222-8222-222222222201';
const GROUP_JOIN_ID = '22222222-2222-4222-8222-222222222202';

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
  pageErrors: string[],
  options?: { allow409Or400?: boolean }
) {
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('Service Worker registration blocked by Playwright')) {
      return;
    }
    if (
      options?.allow409Or400 &&
      (text.includes('status of 409') || text.includes('status of 400'))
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

async function installGroupMocks(page: Page) {
  const nowIso = '2026-12-09T06:00:00Z';
  const futureIso = '2026-12-30T18:29:00Z';

  interface MockMember {
    user_id: string;
    email: string;
    full_name: string;
    upi_id: string | null;
    avatar_url: string | null;
    role: 'admin' | 'member';
    net_paise: number;
    joined_at: string;
  }

  interface MockInvite {
    id: string;
    group_id: string;
    code: string;
    invite_path: string;
    created_by: string;
    expires_at: string;
    revoked_at: string | null;
    status: 'active' | 'expired' | 'revoked' | 'archived';
    created_at: string;
  }

  interface MockGroup {
    id: string;
    name: string;
    group_type: 'room' | 'trip' | 'mess' | 'club' | 'other';
    simplify_debts: boolean;
    archived_at: string | null;
    created_by: string;
    created_at: string;
    updated_at: string;
    my_role: 'admin' | 'member';
    my_net_paise: number;
    total_spend_paise: number;
    members: MockMember[];
    invites: MockInvite[];
  }

  const groups: MockGroup[] = [
    {
      id: GROUP_SEED_ID,
      name: "Goa Sem-Break '26",
      group_type: 'trip',
      simplify_debts: true,
      archived_at: null,
      created_by: USER_AARAV_ID,
      created_at: nowIso,
      updated_at: nowIso,
      my_role: 'admin',
      my_net_paise: 620000,
      total_spend_paise: 1800000,
      members: [
        {
          user_id: USER_AARAV_ID,
          email: 'aarav.mehta@iitb.ac.in',
          full_name: 'Aarav Mehta',
          upi_id: 'aarav@okaxis',
          avatar_url: null,
          role: 'admin',
          net_paise: 620000,
          joined_at: nowIso,
        },
        {
          user_id: USER_ROHAN_ID,
          email: 'rohan.s@iitb.ac.in',
          full_name: 'Rohan Sharma',
          upi_id: 'rohan@oksbi',
          avatar_url: null,
          role: 'member',
          net_paise: -620000,
          joined_at: nowIso,
        },
      ],
      invites: [
        {
          id: '33333333-3333-4333-8333-333333333301',
          group_id: GROUP_SEED_ID,
          code: 'GOA-26-MINT',
          invite_path: '/join/GOA-26-MINT',
          created_by: USER_AARAV_ID,
          expires_at: futureIso,
          revoked_at: null,
          status: 'active',
          created_at: nowIso,
        },
      ],
    },
  ];

  const joinableGroup: MockGroup = {
    id: GROUP_JOIN_ID,
    name: 'Hostel Wing C-3',
    group_type: 'room',
    simplify_debts: true,
    archived_at: null,
    created_by: USER_ROHAN_ID,
    created_at: nowIso,
    updated_at: nowIso,
    my_role: 'member',
    my_net_paise: 0,
    total_spend_paise: 0,
    members: [
      {
        user_id: USER_ROHAN_ID,
        email: 'rohan.s@iitb.ac.in',
        full_name: 'Rohan Sharma',
        upi_id: 'rohan@oksbi',
        avatar_url: null,
        role: 'admin',
        net_paise: 0,
        joined_at: nowIso,
      },
    ],
    invites: [
      {
        id: '33333333-3333-4333-8333-333333333302',
        group_id: GROUP_JOIN_ID,
        code: 'HOSTEL-JOIN',
        invite_path: '/join/HOSTEL-JOIN',
        created_by: USER_ROHAN_ID,
        expires_at: futureIso,
        revoked_at: null,
        status: 'active',
        created_at: nowIso,
      },
    ],
  };

  let joinedWing = false;

  const friendsState = {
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
        direct_net_paise: 25000,
        shared_groups_count: 1,
        created_at: nowIso,
      },
      {
        friendship_id: '44444444-4444-4444-8444-444444444402',
        user_id: USER_PRIYA_ID,
        email: 'priya.n@iitb.ac.in',
        full_name: 'Priya Nair',
        upi_id: 'priya@okicici',
        avatar_url: null,
        status: 'accepted',
        direction: 'accepted',
        direct_net_paise: 0,
        shared_groups_count: 0,
        created_at: nowIso,
      },
    ],
    incoming_requests: [
      {
        friendship_id: '44444444-4444-4444-8444-444444444403',
        user_id: '11111111-1111-4111-8111-111111111104',
        email: 'kabir.v@iitb.ac.in',
        full_name: 'Kabir Verma',
        upi_id: 'kabir@okhdfc',
        avatar_url: null,
        status: 'pending',
        direction: 'incoming',
        direct_net_paise: 0,
        shared_groups_count: 0,
        created_at: nowIso,
      },
    ],
    outgoing_requests: [] as Array<{
      friendship_id: string;
      user_id: string;
      email: string;
      full_name: string;
      upi_id: string | null;
      avatar_url: string | null;
      status: string;
      direction: string;
      direct_net_paise: number;
      shared_groups_count: number;
      created_at: string;
    }>,
  };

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
    const payload = {
      access_token: makeJwt(USER_AARAV_ID, 'aarav.mehta@iitb.ac.in'),
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: 'mock-rt',
      user: {
        id: USER_AARAV_ID,
        aud: 'authenticated',
        role: 'authenticated',
        email: 'aarav.mehta@iitb.ac.in',
        email_confirmed_at: nowIso,
        user_metadata: { full_name: 'Aarav Mehta' },
      },
    };
    if (url.pathname.endsWith('/token')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload.user),
    });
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
        created_at: nowIso,
        updated_at: nowIso,
      }),
    });
  });

  await page.route('**/api/v1/invites/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname.endsWith('/HOSTEL-JOIN/join') && method === 'POST') {
      if (!joinedWing) {
        joinedWing = true;
        joinableGroup.members.push({
          user_id: USER_AARAV_ID,
          email: 'aarav.mehta@iitb.ac.in',
          full_name: 'Aarav Mehta',
          upi_id: 'aarav@okaxis',
          avatar_url: null,
          role: 'member',
          net_paise: 0,
          joined_at: nowIso,
        });
        groups.unshift(joinableGroup);
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(joinableGroup),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'HOSTEL-JOIN',
        group_id: joinableGroup.id,
        group_name: joinableGroup.name,
        group_type: joinableGroup.group_type,
        member_count: joinableGroup.members.length,
        created_by_name: 'Rohan Sharma',
        expires_at: futureIso,
        status: 'active',
        is_already_member: joinedWing,
      }),
    });
  });

  await page.route('**/api/v1/groups**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const path = url.pathname;

    if (path.endsWith('/groups') && method === 'GET') {
      const includeArch = url.searchParams.get('include_archived') === 'true';
      const visible = includeArch ? groups : groups.filter((g) => !g.archived_at);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          groups: visible.map((g) => ({
            ...g,
            member_count: g.members.length,
            preview_members: g.members.map((m) => ({
              user_id: m.user_id,
              full_name: m.full_name,
              avatar_url: m.avatar_url,
            })),
          })),
          total_net_paise: groups.reduce((acc, g) => acc + g.my_net_paise, 0),
          you_are_owed_paise: groups.reduce(
            (acc, g) => acc + (g.my_net_paise > 0 ? g.my_net_paise : 0),
            0
          ),
          you_owe_paise: groups.reduce(
            (acc, g) => acc + (g.my_net_paise < 0 ? -g.my_net_paise : 0),
            0
          ),
          active_groups_count: groups.filter((g) => !g.archived_at).length,
          archived_groups_count: groups.filter((g) => Boolean(g.archived_at)).length,
        }),
      });
      return;
    }

    if (path.endsWith('/groups') && method === 'POST') {
      const body = route.request().postDataJSON() as {
        name: string;
        group_type: MockGroup['group_type'];
        simplify_debts: boolean;
      };
      const newGroup: MockGroup = {
        id: '22222222-2222-4222-8222-222222222299',
        name: body.name,
        group_type: body.group_type,
        simplify_debts: body.simplify_debts,
        archived_at: null,
        created_by: USER_AARAV_ID,
        created_at: nowIso,
        updated_at: nowIso,
        my_role: 'admin',
        my_net_paise: 0,
        total_spend_paise: 0,
        members: [
          {
            user_id: USER_AARAV_ID,
            email: 'aarav.mehta@iitb.ac.in',
            full_name: 'Aarav Mehta',
            upi_id: 'aarav@okaxis',
            avatar_url: null,
            role: 'admin',
            net_paise: 0,
            joined_at: nowIso,
          },
        ],
        invites: [],
      };
      groups.unshift(newGroup);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(newGroup),
      });
      return;
    }

    const matchGroup = /\/groups\/([^/]+)/.exec(path);
    const gid = matchGroup?.[1];
    const targetGroup = groups.find((g) => g.id === gid);
    if (!targetGroup) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'group_not_found', message: 'Not found' }),
      });
      return;
    }

    if (path.endsWith('/invites') && method === 'POST') {
      const inv: MockInvite = {
        id: `33333333-3333-4333-8333-3333333333${String(targetGroup.invites.length + 10)}`,
        group_id: targetGroup.id,
        code: 'SPL-MINT-2026',
        invite_path: '/join/SPL-MINT-2026',
        created_by: USER_AARAV_ID,
        expires_at: futureIso,
        revoked_at: null,
        status: 'active',
        created_at: nowIso,
      };
      targetGroup.invites.unshift(inv);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(inv),
      });
      return;
    }

    if (path.includes('/invites/') && path.endsWith('/revoke') && method === 'POST') {
      const invId = path.split('/').at(-2);
      const found = targetGroup.invites.find((i) => i.id === invId);
      if (found) {
        found.revoked_at = nowIso;
        found.status = 'revoked';
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(found),
      });
      return;
    }

    if (path.endsWith('/members') && method === 'POST') {
      targetGroup.members.push({
        user_id: USER_PRIYA_ID,
        email: 'priya.n@iitb.ac.in',
        full_name: 'Priya Nair',
        upi_id: 'priya@okicici',
        avatar_url: null,
        role: 'member',
        net_paise: 0,
        joined_at: nowIso,
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(targetGroup),
      });
      return;
    }

    if (path.includes('/members/') && method === 'PATCH') {
      const uid = path.split('/').at(-1);
      const body = route.request().postDataJSON() as { role: 'admin' | 'member' };
      const m = targetGroup.members.find((item) => item.user_id === uid);
      if (m) m.role = body.role;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(targetGroup),
      });
      return;
    }

    if (path.endsWith('/archive') && method === 'POST') {
      targetGroup.archived_at = nowIso;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(targetGroup),
      });
      return;
    }

    if (path.endsWith('/unarchive') && method === 'POST') {
      targetGroup.archived_at = null;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(targetGroup),
      });
      return;
    }

    if (path.endsWith('/leave') && method === 'POST') {
      const idx = groups.findIndex((g) => g.id === targetGroup.id);
      if (idx >= 0) groups.splice(idx, 1);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ left: true, group_id: targetGroup.id }),
      });
      return;
    }

    if (method === 'PATCH') {
      const body = route.request().postDataJSON() as { name?: string };
      if (body.name) targetGroup.name = body.name;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(targetGroup),
    });
  });

  await page.route('**/api/v1/friends**', async (route: Route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const path = url.pathname;

    if (path.endsWith('/friends') && method === 'POST') {
      const body = route.request().postDataJSON() as { email: string };
      const peer = {
        friendship_id: '44444444-4444-4444-8444-444444444499',
        user_id: '11111111-1111-4111-8111-111111111105',
        email: body.email,
        full_name: 'Meera Iyer',
        upi_id: 'meera@ybl',
        avatar_url: null,
        status: 'pending',
        direction: 'outgoing',
        direct_net_paise: 0,
        shared_groups_count: 0,
        created_at: nowIso,
      };
      friendsState.outgoing_requests.push(peer);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(peer),
      });
      return;
    }

    if (path.endsWith('/accept') && method === 'POST') {
      const fid = path.split('/').at(-2);
      const idx = friendsState.incoming_requests.findIndex(
        (r) => r.friendship_id === fid
      );
      if (idx >= 0) {
        const req = friendsState.incoming_requests.splice(idx, 1)[0];
        if (req) {
          const accepted = { ...req, status: 'accepted', direction: 'accepted' };
          friendsState.friends.push(accepted);
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(accepted),
          });
          return;
        }
      }
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'friendship_not_found', message: 'Not found' }),
      });
      return;
    }

    if (method === 'DELETE') {
      const fid = path.split('/').at(-1);
      const targetFriend = friendsState.friends.find((f) => f.friendship_id === fid);
      if (targetFriend && targetFriend.direct_net_paise !== 0) {
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'nonzero_balance',
            message: 'Settle your 1:1 balance to ₹0.00 before removing this friend.',
          }),
        });
        return;
      }
      friendsState.friends = friendsState.friends.filter((f) => f.friendship_id !== fid);
      friendsState.outgoing_requests = friendsState.outgoing_requests.filter(
        (f) => f.friendship_id !== fid
      );
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ removed: true, friendship_id: fid }),
      });
      return;
    }

    const net = friendsState.friends.reduce((sum, f) => sum + f.direct_net_paise, 0);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        friends: friendsState.friends,
        incoming_requests: friendsState.incoming_requests,
        outgoing_requests: friendsState.outgoing_requests,
        direct_net_paise: net,
        direct_owed_to_you_paise: net > 0 ? net : 0,
        direct_you_owe_paise: net < 0 ? -net : 0,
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

  await page.route('**/api/v1/groups/*/settle-up-plan**', async (route: Route) => {
    const url = new URL(route.request().url());
    const match = /\/groups\/([^/]+)\/settle-up-plan/.exec(url.pathname);
    const gid = match?.[1] ?? '';
    const grp = groups.find((g) => g.id === gid);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        group_id: gid,
        group_name: grp?.name ?? 'Group',
        group_type: grp?.group_type ?? 'other',
        group_archived: Boolean(grp?.archived_at),
        group_simplify_debts: grp?.simplify_debts ?? true,
        effective_simplify: grp?.simplify_debts ?? true,
        my_role: grp?.my_role ?? 'admin',
        my_net_paise: grp?.my_net_paise ?? 0,
        total_spend_paise: grp?.total_spend_paise ?? 0,
        total_settled_paise: 0,
        expense_count: 0,
        settlement_count: 0,
        member_balances: (grp?.members ?? []).map((m) => ({
          user_id: m.user_id,
          email: m.email,
          full_name: m.full_name,
          upi_id: m.upi_id,
          avatar_url: m.avatar_url,
          role: m.role,
          net_paise: m.net_paise,
        })),
        suggested_payments: [],
        simplified_payments: [],
        pairwise_payments: [],
        category_totals: [],
      }),
    });
  });

  await page.route('**/api/v1/balances**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        total_net_paise: groups.reduce((acc, g) => acc + g.my_net_paise, 0),
        you_are_owed_paise: groups.reduce(
          (acc, g) => acc + (g.my_net_paise > 0 ? g.my_net_paise : 0),
          0
        ),
        you_owe_paise: groups.reduce(
          (acc, g) => acc + (g.my_net_paise < 0 ? -g.my_net_paise : 0),
          0
        ),
        groups_net_paise: groups.reduce((acc, g) => acc + g.my_net_paise, 0),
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

async function loginToApp(page: Page, targetPath = '/groups', theme = 'dark') {
  await installGroupMocks(page);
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
  if (targetPath === '/groups') {
    await page.locator('a[href="/groups"]:visible').first().click();
    await expect(page).toHaveURL(/\/groups$/);
  } else if (targetPath !== '/dashboard') {
    await page.goto(`${targetPath}?theme=${theme}`);
  }
}

test.describe('Groups, Invites & Friends Flows', () => {
  test('redirects /join/:code to login and returns straight to invite preview after sign in', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors);

    await installGroupMocks(page);
    await page.goto('/join/HOSTEL-JOIN?theme=light');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('h1')).toHaveText('Welcome back');

    await page.getByLabel('Email').fill('aarav.mehta@iitb.ac.in');
    await page.getByLabel('Password').fill('SplitIt123');
    await page.getByRole('button', { name: 'Log in' }).click();

    await expect(page).toHaveURL(/\/join\/HOSTEL-JOIN$/);
    await expect(page.locator('h1')).toHaveText('Hostel Wing C-3');

    await page.getByRole('button', { name: /Accept invite & join group/i }).click();
    await expect(page).toHaveURL(new RegExp(`/groups/${GROUP_JOIN_ID}$`));
    await expect(page.locator('h1')).toHaveText('Hostel Wing C-3');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('manages group creation, invites, roles, archive/unarchive, zero-balance leave & 1:1 friends', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    attachCleanConsoleListeners(page, consoleErrors, pageErrors);

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginToApp(page, '/groups', 'dark');

    await expect(page.locator('h1')).toHaveText('Groups');
    await expect(page.getByText("Goa Sem-Break '26")).toBeVisible();

    // Create a new Mess group -> opens GroupDetail
    await page.getByRole('button', { name: 'New group' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Group name').fill('Hostel Mess Club');
    await page.getByRole('radio', { name: 'Mess' }).click();
    await page.getByRole('button', { name: 'Create group' }).click();

    await expect(page).toHaveURL(/\/groups\//);
    await expect(page.locator('h1')).toHaveText('Hostel Mess Club');

    // Add member & promote to admin
    await page.getByRole('tab', { name: /Members/i }).click();
    await page.getByRole('button', { name: 'Add member by email' }).click();
    await page.getByLabel('Member email').fill('priya.n@iitb.ac.in');
    await page.getByRole('button', { name: 'Add member', exact: true }).click();
    await expect(page.getByText('Priya Nair', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Make admin' }).first().click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Member role updated' })
    ).toBeVisible();

    // Generate & revoke invite link
    await page.getByRole('tab', { name: /Invites/i }).click();
    await page.getByRole('button', { name: 'Generate invite link' }).click();
    await expect(page.getByText('SPL-MINT-2026').first()).toBeVisible();
    await page.getByRole('button', { name: 'Revoke' }).first().click();
    await expect(page.getByText('revoked', { exact: true })).toBeVisible();

    // Rename & Archive -> Unarchive
    await page.getByRole('button', { name: /Rename & settings/i }).click();
    await page.getByLabel('Group name').fill('Hostel Mess Q4');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.locator('h1')).toHaveText('Hostel Mess Q4');

    await page.getByRole('button', { name: 'Archive group' }).click();
    await expect(page.getByText('Archived', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Unarchive group' }).click();
    await expect(page.getByText('Archived', { exact: true })).toHaveCount(0);

    // Leave zero-balance group cleanly (Priya is also admin)
    await page.getByRole('button', { name: 'Leave group' }).click();
    await page.getByRole('button', { name: 'Confirm leave' }).click();
    await expect(page).toHaveURL(/\/groups$/);

    // Friends 1:1 flow: accept incoming request, send outgoing request, remove 0-balance friend
    await page.locator('a[href="/friends"]:visible').first().click();
    await expect(page).toHaveURL(/\/friends$/);
    await expect(page.locator('h1')).toHaveText('Friends (1:1)');
    await expect(page.getByText('Kabir Verma', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Accept' }).first().click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Kabir Verma added' })
    ).toBeVisible();

    await page.getByRole('button', { name: 'Add friend' }).click();
    await page.getByLabel("Friend's email").fill('meera.i@iitb.ac.in');
    await page.getByRole('button', { name: 'Send friend request' }).click();
    await expect(page.getByText('Meera Iyer', { exact: true })).toBeVisible();

    // Remove 0-balance friend Priya Nair cleanly
    await page.getByRole('button', { name: 'Remove Priya Nair' }).click();
    await page.getByRole('button', { name: 'Confirm remove' }).click();
    await expect(page.getByText('Priya Nair', { exact: true })).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  for (const theme of ['dark', 'light'] as const) {
    for (const vp of MATRIX_VIEWPORTS) {
      test(`groups, group detail, join & friends pass axe + zero overflow at ${vp.name} (${theme})`, async ({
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
          await loginToApp(page, '/groups', theme);
          await page.waitForFunction(() =>
            document.body.innerText.includes("Goa Sem-Break '26")
          );
          await assertClean(page, consoleErrors, pageErrors);

          await page
            .locator(`a[href="/groups/${GROUP_SEED_ID}"]:visible`)
            .first()
            .click();
          await page.getByRole('tab', { name: /Members/i }).click();
          await page.waitForFunction(() =>
            document.body.innerText.includes('Rohan Sharma')
          );
          await assertClean(page, consoleErrors, pageErrors);

          await page.locator('a[href="/friends"]:visible').first().click();
          await page.waitForFunction(() =>
            document.body.innerText.includes('Friends (1:1)')
          );
          await assertClean(page, consoleErrors, pageErrors);

          await page.goto(`/join/HOSTEL-JOIN?theme=${theme}`);
          await page.waitForFunction(() =>
            document.body.innerText.includes('Hostel Wing C-3')
          );
          await assertClean(page, consoleErrors, pageErrors);
        } finally {
          await context.close();
        }
      });
    }
  }
});
