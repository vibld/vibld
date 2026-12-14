import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { applyStripeEvent } from '../worker/billing-events.ts';
import type { ClawbackDeps } from '../worker/billing-events.ts';
import { BillingStore } from '../worker/billing-store.ts';
import {
  addMonths,
  EventPassStore,
  remindEndingPasses,
  resendSender,
} from '../worker/event-pass.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * The Event pass (D297, D298): 12 months for one project, bought once, and
 * gone again with the money if the payment is refunded or disputed.
 */

const SCHEMA = schemaSql();

describe('addMonths', () => {
  it('keeps the day, or the last day of a shorter month', () => {
    assert.equal(
      addMonths('2026-10-27T02:00:00.000Z', 12),
      '2027-10-27T02:00:00.000Z',
    );
    assert.equal(
      addMonths('2028-02-29T00:00:00.000Z', 12),
      '2029-02-28T00:00:00.000Z',
    );
    assert.equal(
      addMonths('2026-01-31T00:00:00.000Z', 1),
      '2026-02-28T00:00:00.000Z',
    );
  });
});

describe('EventPassStore', () => {
  const NOW = '2026-10-27T00:00:00.000Z';

  it('gives a project 12 months, and a second pass 12 more', async () => {
    const passes = new EventPassStore(new SqliteD1Database(SCHEMA));
    assert.equal(await passes.forProject('p1', NOW), null);
    await passes.record('cs_1', 'u1', 'p1', NOW);
    assert.deepEqual(await passes.forProject('p1', NOW), {
      projectId: 'p1',
      userId: 'u1',
      endsAt: '2027-10-27T00:00:00.000Z',
    });
    // Redelivered: nothing changes.
    await passes.record('cs_1', 'u1', 'p1', '2026-11-01T00:00:00.000Z');
    await passes.record('cs_2', 'u1', 'p1', '2027-03-01T00:00:00.000Z');
    assert.equal(
      (await passes.forProject('p1', '2027-03-01T00:00:00.000Z'))?.endsAt,
      '2028-10-27T00:00:00.000Z',
    );
    assert.deepEqual(await passes.liveProjectIds('u1', NOW), ['p1']);
    assert.deepEqual(await passes.liveProjectIds('u2', NOW), []);
  });

  it('ends at its end, and when revoked', async () => {
    const passes = new EventPassStore(new SqliteD1Database(SCHEMA));
    await passes.record('cs_1', 'u1', 'p1', NOW);
    assert.equal(
      await passes.forProject('p1', '2027-10-27T00:00:00.000Z'),
      null,
    );
    await passes.revoke('cs_1', NOW);
    assert.equal(await passes.forProject('p1', NOW), null);
    assert.deepEqual(await passes.liveProjectIds('u1', NOW), []);
  });
});

describe('an Event pass bought through Checkout', () => {
  const USER = 'user_a';
  const CUSTOMER = 'cus_a';

  function settled() {
    return {
      id: 'evt_pass',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_pass',
          mode: 'payment',
          payment_status: 'paid',
          customer: CUSTOMER,
          client_reference_id: USER,
          payment_intent: 'pi_pass',
          amount_total: 4900,
          metadata: {
            vibld_credit_usd_cents: '800',
            vibld_event_pass_project: 'proj_wedding',
          },
        },
      },
    } as never;
  }

  const deps: ClawbackDeps = {
    creditSpentMicroUsd: async () => 0,
    cancelSubscription: async () => 'cancelled',
    resolveInvoice: async () => null,
  };

  it('records the pass and its $8 credit, and a refund takes both back', async () => {
    const db = new SqliteD1Database(SCHEMA);
    const store = new BillingStore(db);
    const passes = new EventPassStore(db);
    assert.equal(await applyStripeEvent(store, settled()), 'applied');
    assert.equal(await applyStripeEvent(store, settled()), 'applied');
    const now = new Date().toISOString();
    assert.ok(await passes.forProject('proj_wedding', now));
    assert.equal(
      Math.round((await store.totalSpendableCreditMicroUsd(USER)) / 10_000),
      800,
    );

    const outcome = await applyStripeEvent(
      store,
      {
        id: 'evt_refund',
        type: 'charge.refunded',
        data: {
          object: {
            id: 'ch_pass',
            object: 'charge',
            customer: CUSTOMER,
            payment_intent: 'pi_pass',
            amount: 4900,
            amount_refunded: 4900,
            refunded: true,
          },
        },
      } as never,
      undefined,
      undefined,
      undefined,
      undefined,
      deps,
    );
    assert.equal(outcome, 'applied');
    assert.equal(await passes.forProject('proj_wedding', now), null);
    assert.equal(await store.totalSpendableCreditMicroUsd(USER), 0);
  });

  it('records nothing for a top-up that names no project', async () => {
    const db = new SqliteD1Database(SCHEMA);
    const store = new BillingStore(db);
    const event = settled() as unknown as {
      data: { object: { metadata: Record<string, string> } };
    };
    delete event.data.object.metadata.vibld_event_pass_project;
    await applyStripeEvent(store, event as never);
    const { results } = await db.prepare('SELECT * FROM project_passes').all();
    assert.equal(results.length, 0);
  });
});

describe('Event pass reminders', () => {
  const BOUGHT = '2026-10-27T00:00:00.000Z';

  async function withPass() {
    const db = new SqliteD1Database(SCHEMA);
    await db
      .prepare(
        `INSERT INTO projects (id, user_id, name, created_at, updated_at, last_opened_at)
         VALUES ('p1', 'u1', 'Our wedding', ?1, ?1, ?1)`,
      )
      .bind(BOUGHT)
      .run();
    await new EventPassStore(db).record('cs_1', 'u1', 'p1', BOUGHT);
    return db;
  }

  function run(db: SqliteD1Database, at: string, ok = true) {
    const sent: { to: string; subject: string; text: string }[] = [];
    return remindEndingPasses(db, {
      emailOf: async (userId) => (userId === 'u1' ? 'a@example.com' : null),
      send: async (message) => {
        sent.push(message);
        return ok;
      },
      now: () => new Date(at),
    }).then((result) => ({ result, sent }));
  }

  it('reminds 30 days out, then 7, once each', async () => {
    const db = await withPass();
    assert.deepEqual((await run(db, '2027-08-01T00:00:00.000Z')).sent, []);

    const month = await run(db, '2027-09-28T00:00:00.000Z');
    assert.equal(month.sent.length, 1);
    assert.equal(month.sent[0]?.to, 'a@example.com');
    assert.equal(
      month.sent[0]?.subject,
      'Your Event pass for Our wedding ends October 27, 2027',
    );
    assert.deepEqual(
      (await run(db, '2027-10-01T00:00:00.000Z')).sent,
      [],
      'the 30-day reminder goes once',
    );

    const week = await run(db, '2027-10-21T00:00:00.000Z');
    assert.equal(week.sent.length, 1);
    assert.deepEqual((await run(db, '2027-10-22T00:00:00.000Z')).sent, []);
    assert.deepEqual((await run(db, '2027-10-28T00:00:00.000Z')).sent, []);
  });

  it('tries again the next night when the send fails', async () => {
    const db = await withPass();
    const failed = await run(db, '2027-09-28T00:00:00.000Z', false);
    assert.deepEqual(failed.result, { due: 1, sent: 0 });
    const retried = await run(db, '2027-09-29T00:00:00.000Z');
    assert.equal(retried.sent.length, 1);
  });

  it('says nothing about a pass a later one extends, or a revoked one', async () => {
    const db = await withPass();
    const passes = new EventPassStore(db);
    await passes.record('cs_2', 'u1', 'p1', '2027-09-01T00:00:00.000Z');
    assert.deepEqual((await run(db, '2027-10-21T00:00:00.000Z')).sent, []);
    await passes.revoke('cs_2', '2027-10-21T00:00:00.000Z');
    await passes.revoke('cs_1', '2027-10-21T00:00:00.000Z');
    assert.deepEqual((await run(db, '2027-10-22T00:00:00.000Z')).sent, []);
  });

  it('sends through Resend only when it is configured', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const message = { to: 'a@example.com', subject: 's', text: 't' };
    assert.equal(await resendSender({}, fetchImpl)(message), false);
    assert.equal(
      await resendSender({ RESEND_API_KEY: 're_test' }, fetchImpl)(message),
      true,
    );
    assert.equal(calls[0]?.url, 'https://api.resend.com/emails');
    assert.equal(
      calls[0]?.body.from,
      'vibld <notices@notifications.vibld.com>',
    );
    assert.equal(calls[0]?.body.reply_to, 'support@vibld.com');
  });
});
