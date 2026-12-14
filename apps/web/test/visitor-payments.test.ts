import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { KEYS_FILE_PATH, MAX_PAYMENT_ITEMS } from '@vibld/core';

import { filesWithKeys } from '../worker/project-keys.ts';
import {
  handlePay,
  handlePaymentsConnect,
  handleProjectPayments,
  paymentKeysFor,
} from '../worker/visitor-payments.ts';
import type {
  ConnectStripe,
  PaymentsDeps,
  PaymentsEnv,
} from '../worker/visitor-payments.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * Visitor payments (D282, D286, D287), on this Worker's side: only the
 * owner sets a project's payments up, a payment's link keeps its address
 * through a change, the link reaches the sandbox as a browser key, and a
 * visitor following it goes on to Checkout on the owner's account with
 * vibld's fee decided by the owner's plan at that moment.
 */

const ORIGIN = 'https://app.example.com';

interface Recorded {
  created: string[];
  links: { accountId: string; returnUrl: string; refreshUrl: string }[];
  checkouts: {
    accountId: string;
    label: string;
    amountCents: number;
    feeCents: number;
    successUrl: string;
    cancelUrl: string;
  }[];
}

function fakeStripe(
  account: { chargesEnabled: boolean; detailsSubmitted: boolean } | 'gone' = {
    chargesEnabled: true,
    detailsSubmitted: true,
  },
): { stripe: ConnectStripe; recorded: Recorded } {
  const recorded: Recorded = { created: [], links: [], checkouts: [] };
  let next = 0;
  return {
    recorded,
    stripe: {
      createAccount: async (userId) => {
        recorded.created.push(userId);
        next += 1;
        return `acct_${userId}_${next}`;
      },
      readAccount: async () => account,
      onboardingLink: async (accountId, urls) => {
        recorded.links.push({ accountId, ...urls });
        return `https://connect.stripe.com/setup/${accountId}`;
      },
      createCheckout: async (accountId, checkout) => {
        recorded.checkouts.push({ accountId, ...checkout });
        return `https://checkout.stripe.com/c/pay/${recorded.checkouts.length}`;
      },
    },
  };
}

async function world(
  options: {
    stripe?: ConnectStripe | null;
    paid?: boolean;
    allowVisitor?: () => Promise<boolean>;
  } = {},
) {
  const db = new SqliteD1Database(schemaSql());
  for (const [id, user] of [
    ['p1', 'alice'],
    ['p2', 'alice'],
    ['bobs', 'bob'],
  ] as const) {
    await db
      .prepare(
        `INSERT INTO projects
           (id, user_id, name, created_at, updated_at, last_opened_at)
         VALUES (?1, ?2, 'P', 'now', 'now', 'now')`,
      )
      .bind(id, user)
      .run();
  }
  const fake = fakeStripe();
  const env: PaymentsEnv = {
    DB: db as unknown as D1Database,
    PUBLISH_HOSTNAME: 'sites.example',
  };
  let ids = 0;
  const deps = (user: string): PaymentsDeps => ({
    resolvePrincipal: async () =>
      ({ denied: null, principal: { userId: user } }) as PrincipalGranted,
    stripe: options.stripe === undefined ? fake.stripe : options.stripe,
    paidPlan: async () => options.paid ?? false,
    ...(options.allowVisitor ? { allowVisitor: options.allowVisitor } : {}),
    now: () => new Date('2026-10-27T12:00:00.000Z'),
    newItemId: () => `pay_${String((ids += 1)).padStart(20, '0')}`,
  });
  const request = (method: string, path: string, body?: unknown) =>
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: {
        origin: ORIGIN,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const call = async (
    user: string,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    const response = await handleProjectPayments(
      request(method, path, body),
      env,
      deps(user),
    );
    return {
      status: response.status,
      body: (await response.json()) as Record<string, any>,
    };
  };
  const connect = async (user: string, projectId: string) => {
    const response = await handlePaymentsConnect(
      request('POST', '/api/payments/connect', { projectId }),
      env,
      deps(user),
    );
    return {
      status: response.status,
      body: (await response.json()) as Record<string, any>,
    };
  };
  const pay = (path: string, headers: Record<string, string> = {}) =>
    handlePay(
      new Request(`${ORIGIN}${path}`, { headers }),
      env,
      deps('visitor'),
      '203.0.113.9',
    );
  /** The project's site up at its slug, and alice's account able to charge. */
  const ready = async (projectId = 'p1') => {
    await db
      .prepare(
        `INSERT INTO published_projects
           (slug, project_id, user_id, created_at, updated_at)
         VALUES (?1, ?2, 'alice', 'now', 'now')`,
      )
      .bind(`site-${projectId}`, projectId)
      .run();
    await db
      .prepare(
        `INSERT INTO payment_accounts
           (user_id, stripe_account_id, charges_enabled, details_submitted,
            created_at, updated_at)
         VALUES ('alice', 'acct_alice', 1, 1, 'now', 'now')
         ON CONFLICT (user_id) DO NOTHING`,
      )
      .run();
  };
  return { db, env, call, connect, pay, ready, recorded: fake.recorded };
}

describe('setting up payments (D282)', () => {
  it('saves a payment and keeps its link through a change of price', async () => {
    const { call } = await world();
    const first = await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_TICKET',
      label: 'Gala ticket',
      amountCents: 4500,
    });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body.item, {
      name: 'VITE_PAY_TICKET',
      label: 'Gala ticket',
      amountCents: 4500,
      url: `${ORIGIN}/api/pay/pay_00000000000000000001`,
    });
    const changed = await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_TICKET',
      label: 'Gala ticket (early)',
      amountCents: 3500,
    });
    assert.equal(changed.body.item.url, first.body.item.url);
    assert.equal(changed.body.item.amountCents, 3500);
    const listed = await call('alice', 'GET', '/api/projects/p1/payments');
    assert.equal(listed.body.items.length, 1);
    assert.equal(listed.body.available, true);
    assert.equal(listed.body.feePercent, 1);
  });

  it('takes an amount the visitor chooses as null', async () => {
    const { call } = await world();
    const saved = await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_DONATE',
      label: 'Donation',
      amountCents: null,
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.item.amountCents, null);
  });

  it('refuses a bad name, label or amount', async () => {
    const { call } = await world();
    for (const body of [
      { name: 'VITE_DONATE', label: 'Donation', amountCents: 500 },
      { name: 'VITE_PAY_DONATE', label: ' ', amountCents: 500 },
      { name: 'VITE_PAY_DONATE', label: 'Donation', amountCents: 50 },
      { name: 'VITE_PAY_DONATE', label: 'Donation', amountCents: 12.5 },
      { name: 'VITE_PAY_DONATE', label: 'Donation', amountCents: 2_000_000 },
    ]) {
      const refused = await call(
        'alice',
        'POST',
        '/api/projects/p1/payments',
        body,
      );
      assert.equal(refused.status, 400, JSON.stringify(body));
    }
  });

  it("answers 404 for somebody else's project", async () => {
    const { call } = await world();
    const read = await call('alice', 'GET', '/api/projects/bobs/payments');
    assert.equal(read.status, 404);
    const write = await call('alice', 'POST', '/api/projects/bobs/payments', {
      name: 'VITE_PAY_DONATE',
      label: 'Donation',
      amountCents: 500,
    });
    assert.equal(write.status, 404);
  });

  it(`holds up to ${MAX_PAYMENT_ITEMS} payments a project`, async () => {
    const { call } = await world();
    for (let i = 0; i < MAX_PAYMENT_ITEMS; i++) {
      const saved = await call('alice', 'POST', '/api/projects/p1/payments', {
        name: `VITE_PAY_ITEM_${i}`,
        label: 'Item',
        amountCents: 500,
      });
      assert.equal(saved.status, 200);
    }
    const over = await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_ONE_MORE',
      label: 'Item',
      amountCents: 500,
    });
    assert.equal(over.status, 409);
  });

  it('removes a payment', async () => {
    const { call } = await world();
    await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_DONATE',
      label: 'Donation',
      amountCents: null,
    });
    const removed = await call(
      'alice',
      'DELETE',
      '/api/projects/p1/payments?name=VITE_PAY_DONATE',
    );
    assert.equal(removed.status, 200);
    const listed = await call('alice', 'GET', '/api/projects/p1/payments');
    assert.deepEqual(listed.body.items, []);
  });

  it('shows no fee to an owner on a paid plan (D286)', async () => {
    const { call } = await world({ paid: true });
    const listed = await call('alice', 'GET', '/api/projects/p1/payments');
    assert.equal(listed.body.feePercent, 0);
  });

  it('says payments are not available where Stripe Connect is off', async () => {
    const { call, connect } = await world({ stripe: null });
    const listed = await call('alice', 'GET', '/api/projects/p1/payments');
    assert.equal(listed.body.available, false);
    const refused = await connect('alice', 'p1');
    assert.equal(refused.status, 503);
  });

  it("puts each payment's link in the keys file, over a key of the same name", async () => {
    const { call, env } = await world();
    await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_DONATE',
      label: 'Donation',
      amountCents: null,
    });
    const keys = await paymentKeysFor(env, 'alice', 'p1', ORIGIN);
    assert.deepEqual(keys, [
      {
        name: 'VITE_PAY_DONATE',
        value: `${ORIGIN}/api/pay/pay_00000000000000000001`,
      },
    ]);
    assert.deepEqual(await paymentKeysFor(env, 'bob', 'p1', ORIGIN), []);
    const files = await filesWithKeys(
      env,
      'alice',
      'p1',
      [{ path: 'src/App.tsx', content: '' }],
      ORIGIN,
    );
    const keysFile = files.find((file) => file.path === KEYS_FILE_PATH);
    assert.equal(
      keysFile?.content,
      `VITE_PAY_DONATE=${ORIGIN}/api/pay/pay_00000000000000000001\n`,
    );
  });
});

describe('connecting Stripe (D287)', () => {
  it('creates one owner-controlled account and sends the owner to onboarding', async () => {
    const { connect, recorded, db } = await world();
    const first = await connect('alice', 'p1');
    assert.equal(first.status, 200);
    assert.equal(
      first.body.url,
      'https://connect.stripe.com/setup/acct_alice_1',
    );
    assert.deepEqual(recorded.links[0], {
      accountId: 'acct_alice_1',
      returnUrl: `${ORIGIN}/p/p1?payments=connected`,
      refreshUrl: `${ORIGIN}/p/p1?payments=refresh`,
    });
    // A second project of the same owner reuses the account.
    await connect('alice', 'p2');
    assert.deepEqual(recorded.created, ['alice']);
    assert.equal(recorded.links[1]?.accountId, 'acct_alice_1');
    const row = await db
      .prepare(
        `SELECT stripe_account_id FROM payment_accounts WHERE user_id = 'alice'`,
      )
      .first<{ stripe_account_id: string }>();
    assert.equal(row?.stripe_account_id, 'acct_alice_1');
  });

  it("refuses somebody else's project", async () => {
    const { connect, recorded } = await world();
    const refused = await connect('alice', 'bobs');
    assert.equal(refused.status, 404);
    assert.deepEqual(recorded.created, []);
  });

  it('reads the account again when the owner opens the tab', async () => {
    const fake = fakeStripe({ chargesEnabled: true, detailsSubmitted: true });
    const { call, db } = await world({ stripe: fake.stripe });
    await db
      .prepare(
        `INSERT INTO payment_accounts
           (user_id, stripe_account_id, created_at, updated_at)
         VALUES ('alice', 'acct_alice', 'now', 'now')`,
      )
      .run();
    const listed = await call('alice', 'GET', '/api/projects/p1/payments');
    assert.deepEqual(listed.body.account, {
      connected: true,
      chargesEnabled: true,
      detailsSubmitted: true,
    });
    const row = await db
      .prepare(
        `SELECT charges_enabled FROM payment_accounts WHERE user_id = 'alice'`,
      )
      .first<{ charges_enabled: number }>();
    assert.equal(row?.charges_enabled, 1);
  });

  it('forgets an account the owner disconnected from vibld', async () => {
    const fake = fakeStripe('gone');
    const { call, db } = await world({ stripe: fake.stripe });
    await db
      .prepare(
        `INSERT INTO payment_accounts
           (user_id, stripe_account_id, charges_enabled, details_submitted,
            created_at, updated_at)
         VALUES ('alice', 'acct_alice', 1, 1, 'now', 'now')`,
      )
      .run();
    const listed = await call('alice', 'GET', '/api/projects/p1/payments');
    assert.equal(listed.body.account.connected, false);
    const row = await db
      .prepare(
        `SELECT 1 AS found FROM payment_accounts WHERE user_id = 'alice'`,
      )
      .first();
    assert.equal(row, null);
  });
});

describe('a visitor paying (D282, D286)', () => {
  it('goes on to Checkout on the owner account with 1% to vibld on Free', async () => {
    const { call, pay, ready, recorded } = await world();
    await ready();
    const saved = await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_TICKET',
      label: 'Gala ticket',
      amountCents: 4550,
    });
    const response = await pay(new URL(saved.body.item.url).pathname, {
      referer: 'https://site-p1.sites.example/events',
    });
    assert.equal(response.status, 303);
    assert.equal(
      response.headers.get('location'),
      'https://checkout.stripe.com/c/pay/1',
    );
    assert.deepEqual(recorded.checkouts[0], {
      accountId: 'acct_alice',
      label: 'Gala ticket',
      amountCents: 4550,
      feeCents: 45,
      successUrl: 'https://site-p1.sites.example/events?payment=success',
      cancelUrl: 'https://site-p1.sites.example/events',
      metadata: { vibld_payment: 'pay_00000000000000000001' },
    });
  });

  it('takes no fee for an owner on a paid plan', async () => {
    const { call, pay, ready, recorded } = await world({ paid: true });
    await ready();
    const saved = await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_TICKET',
      label: 'Gala ticket',
      amountCents: 4550,
    });
    await pay(new URL(saved.body.item.url).pathname);
    assert.equal(recorded.checkouts[0]?.feeCents, 0);
    // Not from another site: back to the site's home page.
    assert.equal(
      recorded.checkouts[0]?.cancelUrl,
      'https://site-p1.sites.example/',
    );
  });

  it('asks for an amount the visitor chooses, then charges what they typed', async () => {
    const { call, pay, ready, recorded } = await world();
    await ready();
    const saved = await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_DONATE',
      label: 'Donation <to the fund>',
      amountCents: null,
    });
    const path = new URL(saved.body.item.url).pathname;
    const form = await pay(path);
    assert.equal(form.status, 200);
    const html = await form.text();
    assert.match(html, /name="amount"/);
    assert.match(html, /Donation &lt;to the fund&gt;/);
    assert.equal(recorded.checkouts.length, 0);

    const bad = await pay(`${path}?amount=0.20`);
    assert.equal(bad.status, 400);
    assert.equal(recorded.checkouts.length, 0);

    const paid = await pay(`${path}?amount=%241%2C250.50`);
    assert.equal(paid.status, 303);
    assert.equal(recorded.checkouts[0]?.amountCents, 125050);
    assert.equal(recorded.checkouts[0]?.feeCents, 1250);
  });

  it('takes no payment where the site is down, the account cannot charge or the owner is banned', async () => {
    const { call, pay, ready, db, recorded } = await world();
    const saved = await call('alice', 'POST', '/api/projects/p1/payments', {
      name: 'VITE_PAY_TICKET',
      label: 'Ticket',
      amountCents: 1000,
    });
    const path = new URL(saved.body.item.url).pathname;
    // Not published, no account.
    assert.equal((await pay(path)).status, 503);
    await ready();
    assert.equal((await pay(path)).status, 303);

    await db
      .prepare(
        `UPDATE published_projects SET held_at = 'now' WHERE project_id = 'p1'`,
      )
      .run();
    assert.equal((await pay(path)).status, 503);
    await db
      .prepare(
        `UPDATE published_projects SET held_at = NULL WHERE project_id = 'p1'`,
      )
      .run();

    await db
      .prepare(
        `UPDATE payment_accounts SET charges_enabled = 0 WHERE user_id = 'alice'`,
      )
      .run();
    assert.equal((await pay(path)).status, 503);
    await db
      .prepare(
        `UPDATE payment_accounts SET charges_enabled = 1 WHERE user_id = 'alice'`,
      )
      .run();

    await db
      .prepare(
        `INSERT INTO user_bans (user_id, banned_at, banned_by, reason)
         VALUES ('alice', 'now', 'admin', 'test')`,
      )
      .run();
    assert.equal((await pay(path)).status, 503);
    assert.equal(recorded.checkouts.length, 1);
  });

  it('answers 404 for a link that does not exist, and 429 past the limit', async () => {
    const { pay } = await world();
    assert.equal((await pay('/api/pay/pay_zzzzzzzzzzzzzzzzzzzz')).status, 404);
    assert.equal((await pay('/api/pay/not-an-id')).status, 404);
    const limited = await world({ allowVisitor: async () => false });
    assert.equal(
      (await limited.pay('/api/pay/pay_zzzzzzzzzzzzzzzzzzzz')).status,
      429,
    );
  });
});
