import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  KEYS_FILE_PATH,
  MAX_STORED_SUBMISSIONS,
  MAX_UNPAID_ORDERS,
  ORDER_MENU_PATH,
} from '@vibld/core';
import type { PricedLine } from '@vibld/core';

import {
  handleOrder,
  handleOrderPaid,
  orderMenuIn,
  saveOrderMenu,
  settleOrders,
} from '../worker/pickup-orders.ts';
import type {
  OrderStripe,
  OrdersDeps,
  OrdersEnv,
} from '../worker/pickup-orders.ts';
import { filesWithKeys } from '../worker/project-keys.ts';
import { handleSiteForms, sendFormEmails } from '../worker/site-forms.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * Pickup ordering (D302, D272), on this Worker's side: the menu kept is the
 * one last published, a cart is priced from it, the visitor goes on to
 * Checkout on the owner's account, and the order reaches the owner's Forms
 * inbox and email only once Stripe says it is paid.
 */

const ORIGIN = 'https://app.example.com';
/** Tuesday 2026-10-27, 07:00 in Chicago. */
const NOW = new Date('2026-10-27T12:00:00.000Z');
const PICKUP = '2026-10-27T12:30:00.000Z';
const ORDER_ID = '0b5e3c1a-4d2f-4a8b-9c6d-7e8f9a0b1c2d';

const MENU = {
  items: [
    { id: 'latte', name: 'Latte', price: 4.5 },
    { id: 'scone', name: 'Scone', price: 3.25 },
    { id: 'pie', name: 'Whole pie', price: 28, soldOut: true },
  ],
  pickup: {
    timeZone: 'America/Chicago',
    leadMinutes: 15,
    hours: { tue: ['07:00-15:00'] },
  },
};

const menuFile = (menu: unknown = MENU) => ({
  path: ORDER_MENU_PATH,
  content: JSON.stringify(menu),
});

interface Started {
  accountId: string;
  lines: readonly PricedLine[];
  feeCents: number;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
  expiresAt: number;
  metadata: Record<string, string>;
}

function fakeStripe() {
  const started: Started[] = [];
  const sessions = new Map<string, 'paid' | 'open' | 'expired' | 'gone'>();
  let failCreate = false;
  let failRead = false;
  const stripe: OrderStripe = {
    createOrderCheckout: async (accountId, checkout) => {
      if (failCreate) throw new Error('stripe down');
      started.push({ accountId, ...checkout });
      const id = `cs_${started.length}`;
      sessions.set(id, 'open');
      return { id, url: `https://checkout.stripe.com/c/pay/${id}` };
    },
    readCheckout: async (_accountId, sessionId) => {
      if (failRead) throw new Error('stripe down');
      return sessions.get(sessionId) ?? 'gone';
    },
  };
  return {
    stripe,
    started,
    sessions,
    failCreate: () => (failCreate = true),
    failRead: () => (failRead = true),
  };
}

async function world(options: { paid?: boolean } = {}) {
  const db = new SqliteD1Database(schemaSql());
  await db
    .prepare(
      `INSERT INTO projects
         (id, user_id, name, created_at, updated_at, last_opened_at)
       VALUES ('p1', 'alice', 'Corner Cafe', 'now', 'now', 'now')`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO published_projects
         (slug, project_id, user_id, created_at, updated_at)
       VALUES ('corner', 'p1', 'alice', 'now', 'now')`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO payment_accounts
         (user_id, stripe_account_id, charges_enabled, details_submitted,
          created_at, updated_at)
       VALUES ('alice', 'acct_alice', 1, 1, 'now', 'now')`,
    )
    .run();
  const fake = fakeStripe();
  const env: OrdersEnv = {
    DB: db as unknown as D1Database,
    PUBLISH_HOSTNAME: 'sites.example',
  };
  let ids = 0;
  const deps: OrdersDeps = {
    stripe: fake.stripe,
    paidPlan: async () => options.paid ?? false,
    now: () => NOW,
    newId: () =>
      ids++ === 0
        ? ORDER_ID
        : `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`,
  };
  const order = (fields: Record<string, string>) =>
    handleOrder(
      new Request(`${ORIGIN}/api/order/p1`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
      }),
      env,
      deps,
      '203.0.113.9',
    );
  const back = (orderId: string, session: string, path?: string) =>
    handleOrderPaid(
      new Request(
        `${ORIGIN}/api/order/${orderId}/paid?${path === undefined ? '' : `back=${encodeURIComponent(path)}&`}session=${session}`,
      ),
      env,
      deps,
    );
  const rows = async () =>
    (
      await db
        .prepare(
          `SELECT id, form, status, data, checkout_account, checkout_session,
                  created_at
             FROM form_submissions ORDER BY created_at, checkout_session, id`,
        )
        .all<Record<string, string>>()
    ).results;
  await saveOrderMenu(db as unknown as D1Database, 'p1', [menuFile()], NOW);
  return { db, env, deps, fake, order, back, rows };
}

const FIELDS = {
  cart: 'latte:2,scone:1',
  pickup: PICKUP,
  name: 'Ada Lovelace',
  email: 'ada@example.org',
  phone: '555-0100',
  notes: 'Oat milk',
};

describe('the menu kept for ordering (D302)', () => {
  it('keeps the menu a publish went out with, and drops it when the code has none', async () => {
    const { db } = await world();
    const kept = async () =>
      (
        await db
          .prepare(`SELECT menu FROM order_menus WHERE project_id = 'p1'`)
          .first<{ menu: string }>()
      )?.menu ?? null;
    assert.deepEqual(JSON.parse((await kept())!), MENU);
    const changed = { ...MENU, items: [MENU.items[0]] };
    await saveOrderMenu(
      db as unknown as D1Database,
      'p1',
      [menuFile(changed)],
      NOW,
    );
    assert.deepEqual(JSON.parse((await kept())!), changed);
    await saveOrderMenu(db as unknown as D1Database, 'p1', [], NOW);
    assert.equal(await kept(), null);
  });

  it('keeps no menu that does not read, rather than an old one', async () => {
    assert.deepEqual(orderMenuIn([]), { menu: null, problem: null });
    assert.match(
      orderMenuIn([{ path: ORDER_MENU_PATH, content: '{' }]).problem!,
      /not valid JSON/,
    );
    assert.match(orderMenuIn([menuFile({ items: [] })]).problem!, /no items/);
  });
});

describe('a visitor ordering (D302)', () => {
  it('prices the cart from the menu and goes on to Checkout on the owner account', async () => {
    const { order, fake, rows } = await world();
    const response = await order(FIELDS);
    assert.equal(response.status, 303);
    assert.equal(
      response.headers.get('location'),
      'https://checkout.stripe.com/c/pay/cs_1',
    );
    const started = fake.started[0]!;
    assert.equal(started.accountId, 'acct_alice');
    assert.deepEqual(
      started.lines.map((line) => [line.id, line.quantity, line.unitCents]),
      [
        ['latte', 2, 450],
        ['scone', 1, 325],
      ],
    );
    // 1% of $12.25 on Free.
    assert.equal(started.feeCents, 12);
    assert.equal(started.customerEmail, 'ada@example.org');
    assert.equal(
      started.successUrl,
      `${ORIGIN}/api/order/${ORDER_ID}/paid?back=%2F&session={CHECKOUT_SESSION_ID}`,
    );
    assert.equal(started.cancelUrl, 'https://corner.sites.example/');
    // Past Stripe's 30-minute minimum by a margin, so it is never refused.
    assert.equal(started.expiresAt, NOW.getTime() / 1000 + 30 * 60 + 120);
    assert.deepEqual(started.metadata, { vibld_order: ORDER_ID });

    const [row] = await rows();
    assert.equal(row!.id, ORDER_ID);
    assert.equal(row!.form, 'order');
    assert.equal(row!.status, 'unpaid');
    assert.equal(row!.checkout_account, 'acct_alice');
    assert.equal(row!.checkout_session, 'cs_1');
    assert.deepEqual(JSON.parse(row!.data!), {
      name: 'Ada Lovelace',
      email: 'ada@example.org',
      phone: '555-0100',
      pickup: 'Tue, Oct 27, 7:30 AM',
      items: ['2 x Latte ($9.00)', '1 x Scone ($3.25)'],
      total: '$12.25',
      notes: 'Oat milk',
    });
  });

  it('comes back to the page the component names, never off the site', async () => {
    const { order, fake } = await world();
    // A cross-origin post carries only the site's origin as the Referer,
    // so the page comes from the form's own _back field.
    await order({ ...FIELDS, _back: '/menu' });
    assert.equal(
      fake.started[0]!.cancelUrl,
      'https://corner.sites.example/menu',
    );
    assert.match(fake.started[0]!.successUrl, /\?back=%2Fmenu&/);
    for (const bad of ['//evil.example/x', 'https://evil.example/', '/a?b=c']) {
      await order({ ...FIELDS, _back: bad });
      assert.equal(
        fake.started.at(-1)!.cancelUrl,
        'https://corner.sites.example/',
      );
    }
  });

  it('takes no fee on a paid plan', async () => {
    const { order, fake } = await world({ paid: true });
    assert.equal((await order(FIELDS)).status, 303);
    assert.equal(fake.started[0]!.feeCents, 0);
  });

  it('refuses an order it cannot price or schedule, and charges nothing', async () => {
    const { order, fake, rows } = await world();
    for (const [fields, problem] of [
      [{ ...FIELDS, cart: 'pie:1' }, /sold out/],
      [{ ...FIELDS, cart: 'caviar:1' }, /no longer on the menu/],
      [{ ...FIELDS, cart: '' }, /cart is empty/],
      [
        { ...FIELDS, pickup: '2026-10-27T21:00:00.000Z' },
        /no longer available/,
      ],
      [{ ...FIELDS, name: ' ' }, /your name/],
      [{ ...FIELDS, email: 'ada' }, /email address/],
    ] as const) {
      const response = await order(fields);
      assert.equal(response.status, 400, JSON.stringify(fields));
      const html = await response.text();
      assert.match(html, problem);
      assert.match(html, /Nothing was charged/);
    }
    assert.equal(fake.started.length, 0);
    assert.deepEqual(await rows(), []);
  });

  it('sends a bot that fills the hidden field back, with nothing ordered', async () => {
    const { order, fake, rows } = await world();
    const response = await order({ ...FIELDS, _gotcha: 'x' });
    assert.equal(response.status, 303);
    assert.equal(
      response.headers.get('location'),
      'https://corner.sites.example/',
    );
    assert.equal(fake.started.length, 0);
    assert.deepEqual(await rows(), []);
  });

  it('takes no order for a site without a published menu, or an account that cannot charge', async () => {
    const { db, order } = await world();
    await saveOrderMenu(db as unknown as D1Database, 'p1', [], NOW);
    assert.equal((await order(FIELDS)).status, 503);
    await saveOrderMenu(db as unknown as D1Database, 'p1', [menuFile()], NOW);
    await db.prepare(`UPDATE payment_accounts SET charges_enabled = 0`).run();
    assert.equal((await order(FIELDS)).status, 503);
  });

  it('removes the order when Checkout cannot be started', async () => {
    const { order, fake, rows } = await world();
    fake.failCreate();
    assert.equal((await order(FIELDS)).status, 503);
    assert.deepEqual(await rows(), []);
  });

  it('accepts only a form post', async () => {
    const { env, deps } = await world();
    const response = await handleOrder(
      new Request(`${ORIGIN}/api/order/p1`),
      env,
      deps,
      '203.0.113.9',
    );
    assert.equal(response.status, 405);
  });
});

describe('back from Checkout (D302)', () => {
  it('makes a paid order the owner’s, once, and tells the site', async () => {
    const { order, back, fake, rows } = await world();
    await order(FIELDS);
    fake.sessions.set('cs_1', 'paid');
    const response = await back(ORDER_ID, 'cs_1');
    assert.equal(response.status, 303);
    assert.equal(
      response.headers.get('location'),
      'https://corner.sites.example/?order=placed',
    );
    assert.equal((await rows())[0]!.status, 'new');
    // A second return, or the owner having moved it on, changes nothing.
    assert.equal(
      (await back(ORDER_ID, 'cs_1')).headers.get('location'),
      'https://corner.sites.example/?order=placed',
    );
  });

  it('goes back to the page the order was placed from, and only on the site', async () => {
    const { order, back, fake } = await world();
    await order(FIELDS);
    fake.sessions.set('cs_1', 'paid');
    const onPage = await back(ORDER_ID, 'cs_1', '/order');
    assert.equal(
      onPage.headers.get('location'),
      'https://corner.sites.example/order?order=placed',
    );
    for (const elsewhere of [
      '//evil.example/',
      '/\\evil.example',
      'https://evil.example/',
    ]) {
      const response = await back(ORDER_ID, 'cs_1', elsewhere);
      assert.equal(
        response.headers.get('location'),
        'https://corner.sites.example/?order=placed',
      );
    }
  });

  it('leaves an unpaid session unpaid, and sends the visitor back to the site', async () => {
    const { order, back, rows } = await world();
    await order(FIELDS);
    const response = await back(ORDER_ID, 'cs_1');
    assert.equal(
      response.headers.get('location'),
      'https://corner.sites.example/?order=pending',
    );
    assert.equal((await rows())[0]!.status, 'unpaid');
  });

  it('says the payment is being confirmed when Stripe cannot be asked', async () => {
    const { order, back, fake } = await world();
    await order(FIELDS);
    fake.failRead();
    assert.equal(
      (await back(ORDER_ID, 'cs_1')).headers.get('location'),
      'https://corner.sites.example/?order=pending',
    );
  });

  it('answers 404 for a session the order was not started with', async () => {
    const { order, back, fake } = await world();
    await order(FIELDS);
    fake.sessions.set('cs_9', 'paid');
    assert.equal((await back(ORDER_ID, 'cs_9')).status, 404);
    assert.equal((await back('not-an-id', 'cs_1')).status, 404);
  });
});

describe('the caps on stored orders (D320)', () => {
  const fill = async (db: SqliteD1Database, count: number, status: string) => {
    await db
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
         INSERT INTO form_submissions (id, project_id, form, data, status, created_at)
         SELECT 'fill-' || ?2 || '-' || i, 'p1', 'order', '{}', ?2, ?3 FROM n`,
      )
      .bind(count, status, NOW.toISOString())
      .run();
  };

  it('stops taking orders at the cap on unpaid ones, and only then', async () => {
    const { db, order, rows } = await world();
    await fill(db, MAX_UNPAID_ORDERS - 1, 'unpaid');
    assert.equal((await order(FIELDS)).status, 303);
    assert.equal((await order(FIELDS)).status, 503);
    assert.equal(
      (await rows()).filter((row) => row.status === 'unpaid').length,
      MAX_UNPAID_ORDERS,
    );
  });

  it('does not count unpaid orders toward the cap on stored responses', async () => {
    const { db, order } = await world();
    await fill(db, MAX_STORED_SUBMISSIONS - 1, 'new');
    await fill(db, 50, 'unpaid');
    assert.equal((await order(FIELDS)).status, 303);
    await fill(db, 1, 'won');
    assert.equal((await order(FIELDS)).status, 503);
  });
});

describe('settling orders left unpaid across sites (D320)', () => {
  it('asks about every site’s newest order however many one site has open', async () => {
    const { db, order, fake, env } = await world();
    await order(FIELDS);
    fake.sessions.set('cs_1', 'paid');
    // Another site with far more open carts, all newer than this one.
    const later = new Date(NOW.getTime() + 60_000).toISOString();
    await db
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60)
         INSERT INTO form_submissions
           (id, project_id, form, data, status, created_at,
            checkout_account, checkout_session)
         SELECT 'flood-' || i, 'p2', 'order', '{}', 'unpaid', ?1,
                'acct_x', 'cs_flood_' || i FROM n`,
      )
      .bind(later)
      .run();
    // And a third with more, all older, so the oldest rows are not it.
    const earlier = new Date(NOW.getTime() - 60_000).toISOString();
    await db
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
         INSERT INTO form_submissions
           (id, project_id, form, data, status, created_at,
            checkout_account, checkout_session)
         SELECT 'old-' || i, 'p3', 'order', '{}', 'unpaid', ?1,
                'acct_x', 'cs_old_' || i FROM n`,
      )
      .bind(earlier)
      .run();
    const result = await settleOrders(env, {
      stripe: fake.stripe,
      now: () => new Date(NOW.getTime() + 5 * 60_000),
    });
    assert.equal(result.paid, 1);
  });
});

describe('settling orders left unpaid (D302)', () => {
  it('confirms a paid one, removes an expired one, and leaves an open one', async () => {
    const { order, fake, rows, env } = await world();
    await order(FIELDS);
    await order(FIELDS);
    await order(FIELDS);
    fake.sessions.set('cs_1', 'paid');
    fake.sessions.set('cs_2', 'expired');
    const later = new Date(NOW.getTime() + 3 * 60_000);
    const result = await settleOrders(env, {
      stripe: fake.stripe,
      now: () => later,
    });
    assert.deepEqual(result, { paid: 1, dropped: 1 });
    assert.deepEqual(
      (await rows()).map((row) => [row.checkout_session, row.status]),
      [
        ['cs_1', 'new'],
        ['cs_3', 'unpaid'],
      ],
    );
  });

  it('waits two minutes before asking, so the visitor’s own return settles it', async () => {
    const { order, fake, env } = await world();
    await order(FIELDS);
    fake.sessions.set('cs_1', 'paid');
    assert.deepEqual(
      await settleOrders(env, { stripe: fake.stripe, now: () => NOW }),
      { paid: 0, dropped: 0 },
    );
  });

  it('removes an order that never got a session, or outlived its session', async () => {
    const { db, order, fake, rows, env } = await world();
    await order(FIELDS);
    await db
      .prepare(
        `INSERT INTO form_submissions
           (id, project_id, form, data, status, created_at)
         VALUES ('orphan', 'p1', 'order', '{}', 'unpaid', ?1)`,
      )
      .bind(NOW.toISOString())
      .run();
    const muchLater = new Date(NOW.getTime() + 91 * 60_000);
    const result = await settleOrders(env, {
      stripe: fake.stripe,
      now: () => muchLater,
    });
    assert.deepEqual(result, { paid: 0, dropped: 2 });
    assert.deepEqual(await rows(), []);
  });
});

describe('an unpaid order in the Forms tab (D272)', () => {
  it('is not shown, counted, exported, emailed, or changed by the owner', async () => {
    const { db, order, env } = await world();
    await order(FIELDS);
    const forms = (method: string, path: string, body?: unknown) =>
      handleSiteForms(
        new Request(`${ORIGIN}${path}`, {
          method,
          headers: {
            origin: ORIGIN,
            ...(body === undefined
              ? {}
              : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
        { DB: db as unknown as D1Database },
        {
          resolvePrincipal: async () =>
            ({
              denied: null,
              principal: { userId: 'alice' },
            }) as PrincipalGranted,
        },
      );
    const inbox = (await (
      await forms('GET', '/api/projects/p1/forms')
    ).json()) as Record<string, any>;
    assert.deepEqual(inbox.forms, []);
    assert.deepEqual(inbox.submissions, []);
    assert.equal(
      await (await forms('GET', '/api/projects/p1/forms/export')).text(),
      '"submitted_at","form"\r\n',
    );
    assert.equal(
      (
        await forms('PATCH', '/api/projects/p1/forms', {
          id: ORDER_ID,
          status: 'ready',
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await forms('PATCH', '/api/projects/p1/forms', {
          id: ORDER_ID,
          status: 'unpaid',
        })
      ).status,
      400,
    );
    const sent = await sendFormEmails(
      { ...env, RESEND_API_KEY: 're_x', CLERK_SECRET_KEY: 'sk_x' },
      {
        fetch: (async () => {
          throw new Error('nothing should be sent');
        }) as typeof fetch,
        now: () => NOW,
      },
    );
    assert.deepEqual(sent, { sent: 0, skipped: 0, failed: 0 });

    // Once paid, it is an order like any response, with its own statuses.
    await db.prepare(`UPDATE form_submissions SET status = 'new'`).run();
    const paid = (await (
      await forms('GET', '/api/projects/p1/forms')
    ).json()) as Record<string, any>;
    assert.equal(paid.forms[0].name, 'order');
    assert.equal(
      (
        await forms('PATCH', '/api/projects/p1/forms', {
          id: ORDER_ID,
          status: 'ready',
        })
      ).status,
      200,
    );
  });
});

describe('the order link in the sandbox (D302)', () => {
  it('reaches the code as VITE_PAY_ORDER when it has a menu', async () => {
    const { env } = await world();
    const files = await filesWithKeys(env, 'alice', 'p1', [menuFile()], ORIGIN);
    const keys = files.find((file) => file.path === KEYS_FILE_PATH);
    assert.equal(keys?.content, `VITE_PAY_ORDER=${ORIGIN}/api/order/p1\n`);
    const none = await filesWithKeys(
      env,
      'alice',
      'p1',
      [{ path: 'src/App.tsx', content: '' }],
      ORIGIN,
    );
    assert.equal(
      none.find((file) => file.path === KEYS_FILE_PATH),
      undefined,
    );
  });
});
