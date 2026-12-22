import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  checkPendingRefunds,
  exportFileName,
  formEmailText,
  handleSiteForms,
  sendFormEmails,
} from '../worker/site-forms.ts';
import type { SiteFormsDeps, SiteFormsEnv } from '../worker/site-forms.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * The owner's side of the forms on a published site (D281): only the owner
 * reads, exports, removes or stops the email about responses, and the
 * minute's sweep emails each project once with what came in.
 */

const ORIGIN = 'https://app.example.com';
const NOW = new Date('2026-10-27T12:00:00.000Z');

async function world(
  overrides: Partial<SiteFormsEnv> = {},
  refundOrder?: SiteFormsDeps['refundOrder'],
) {
  const db = new SqliteD1Database(schemaSql());
  for (const [id, user, name] of [
    ['p1', 'alice', 'Grace Church'],
    ['bobs', 'bob', 'Bob'],
  ] as const) {
    await db
      .prepare(
        `INSERT INTO projects
           (id, user_id, name, created_at, updated_at, last_opened_at)
         VALUES (?1, ?2, ?3, 'now', 'now', 'now')`,
      )
      .bind(id, user, name)
      .run();
  }
  const add = async (
    id: string,
    project: string,
    form: string,
    data: Record<string, unknown>,
    createdAt: string,
  ) =>
    db
      .prepare(
        `INSERT INTO form_submissions (id, project_id, form, data, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)`,
      )
      .bind(id, project, form, JSON.stringify(data), createdAt)
      .run();
  const env: SiteFormsEnv = { DB: db as unknown as D1Database, ...overrides };
  const call = async (
    user: string,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    const response = await handleSiteForms(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: {
          origin: ORIGIN,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      env,
      {
        resolvePrincipal: async () =>
          ({ denied: null, principal: { userId: user } }) as PrincipalGranted,
        ...(refundOrder ? { refundOrder } : {}),
      },
    );
    return response;
  };
  return { db, env, add, call };
}

describe('the forms inbox (D281)', () => {
  it("gives the published site's limits, not a checkpoint's (D328)", async () => {
    const files = new Map([['published/creek/g1/vibld.forms.json', '{"a":1}']]);
    const { db, call } = await world({
      PROJECT_CONTENT: {
        get: async (key: string) =>
          files.has(key) ? { text: async () => files.get(key)! } : null,
      } as unknown as SiteFormsEnv['PROJECT_CONTENT'],
    });
    const limits = async () =>
      (
        (await (
          await call('alice', 'GET', '/api/projects/p1/forms')
        ).json()) as { limits: string | null }
      ).limits;
    assert.equal(await limits(), null);
    await db
      .prepare(
        `INSERT INTO published_projects
           (slug, project_id, user_id, created_at, updated_at, generation)
         VALUES ('creek', 'p1', 'alice', 'now', 'now', 'g1')`,
      )
      .run();
    assert.equal(await limits(), '{"a":1}');
    files.clear();
    assert.equal(await limits(), '');
    await db
      .prepare(`UPDATE published_projects SET unpublished_at = 'now'`)
      .run();
    assert.equal(await limits(), null);
  });

  it('lists forms and responses newest first, in pages, to the owner only', async () => {
    const { add, call } = await world();
    await add(
      'a',
      'p1',
      'volunteer',
      { name: 'Ada' },
      '2026-10-27T10:00:00.000Z',
    );
    await add(
      'b',
      'p1',
      'volunteer',
      { name: 'Bo' },
      '2026-10-27T11:00:00.000Z',
    );
    await add('c', 'p1', 'contact', { msg: 'Hi' }, '2026-10-27T09:00:00.000Z');
    await add('z', 'bobs', 'contact', { msg: 'x' }, '2026-10-27T09:00:00.000Z');

    const first = await call('alice', 'GET', '/api/projects/p1/forms?limit=2');
    assert.equal(first.status, 200);
    const page = (await first.json()) as Record<string, any>;
    assert.equal(page.email, true);
    assert.deepEqual(page.forms, [
      { name: 'volunteer', count: 2, lastAt: '2026-10-27T11:00:00.000Z' },
      { name: 'contact', count: 1, lastAt: '2026-10-27T09:00:00.000Z' },
    ]);
    assert.deepEqual(
      page.submissions.map((s: { id: string }) => s.id),
      ['b', 'a'],
    );
    assert.deepEqual(page.submissions[0].data, { name: 'Bo' });
    const second = (await (
      await call(
        'alice',
        'GET',
        `/api/projects/p1/forms?limit=2&before=${encodeURIComponent(page.next)}`,
      )
    ).json()) as Record<string, any>;
    assert.deepEqual(
      second.submissions.map((s: { id: string }) => s.id),
      ['c'],
    );
    assert.equal(second.next, null);

    const one = (await (
      await call('alice', 'GET', '/api/projects/p1/forms?form=contact')
    ).json()) as Record<string, any>;
    assert.deepEqual(
      one.submissions.map((s: { id: string }) => s.id),
      ['c'],
    );

    assert.equal(
      (await call('bob', 'GET', '/api/projects/p1/forms')).status,
      404,
    );
    assert.equal(
      (await call('alice', 'GET', '/api/projects/p1/forms?form=Bad Name'))
        .status,
      400,
    );
  });

  it('exports CSV and JSON as downloads', async () => {
    const { add, call } = await world();
    await add(
      'a',
      'p1',
      'rsvp',
      { name: 'Ada', days: ['Sat', 'Sun'] },
      '2026-10-27T10:00:00.000Z',
    );
    const csv = await call('alice', 'GET', '/api/projects/p1/forms/export');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type')!, /text\/csv/);
    assert.equal(
      csv.headers.get('content-disposition'),
      'attachment; filename="grace-church-responses.csv"',
    );
    assert.equal(
      await csv.text(),
      '"submitted_at","form","name","days"\r\n"2026-10-27T10:00:00.000Z","rsvp","Ada","Sat; Sun"\r\n',
    );
    const asJson = await call(
      'alice',
      'GET',
      '/api/projects/p1/forms/export?format=json&form=rsvp',
    );
    const body = (await asJson.json()) as { responses: { id: string }[] };
    assert.deepEqual(
      body.responses.map((r) => r.id),
      ['a'],
    );
    assert.equal(
      (await call('alice', 'GET', '/api/projects/p1/forms/export?format=xml'))
        .status,
      400,
    );
    assert.equal(
      (await call('bob', 'GET', '/api/projects/p1/forms/export')).status,
      404,
    );
    assert.equal(
      (await call('alice', 'DELETE', '/api/projects/p1/forms/export')).status,
      405,
    );
  });

  it('removes one response or a whole form, only the owner’s', async () => {
    const { db, add, call } = await world();
    await add('a', 'p1', 'rsvp', { n: '1' }, '2026-10-27T10:00:00.000Z');
    await add('b', 'p1', 'rsvp', { n: '2' }, '2026-10-27T10:00:00.000Z');
    await add('c', 'p1', 'contact', { n: '3' }, '2026-10-27T10:00:00.000Z');
    await add('z', 'bobs', 'rsvp', { n: '4' }, '2026-10-27T10:00:00.000Z');
    const ids = async () =>
      (
        await db.prepare('SELECT id FROM form_submissions ORDER BY id').all<{
          id: string;
        }>()
      ).results.map((row) => row.id);
    assert.equal(
      (await call('alice', 'DELETE', '/api/projects/p1/forms?id=a')).status,
      200,
    );
    assert.deepEqual(await ids(), ['b', 'c', 'z']);
    assert.equal(
      (await call('alice', 'DELETE', '/api/projects/p1/forms?form=rsvp'))
        .status,
      200,
    );
    assert.deepEqual(await ids(), ['c', 'z']);
    assert.equal(
      (await call('alice', 'DELETE', '/api/projects/p1/forms?id=z')).status,
      200,
    );
    assert.deepEqual(await ids(), ['c', 'z']);
    assert.equal(
      (await call('alice', 'DELETE', '/api/projects/p1/forms')).status,
      400,
    );
    assert.equal(
      (await call('bob', 'DELETE', '/api/projects/p1/forms?id=c')).status,
      404,
    );
  });

  it('switches the email off and on', async () => {
    const { call } = await world();
    const off = await call('alice', 'PATCH', '/api/projects/p1/forms', {
      email: false,
    });
    assert.deepEqual(await off.json(), { email: false });
    const read = (await (
      await call('alice', 'GET', '/api/projects/p1/forms')
    ).json()) as {
      email: boolean;
    };
    assert.equal(read.email, false);
    assert.equal(
      (await call('alice', 'PATCH', '/api/projects/p1/forms', { email: 'no' }))
        .status,
      400,
    );
    assert.equal(
      (await call('bob', 'PATCH', '/api/projects/p1/forms', { email: true }))
        .status,
      404,
    );
  });

  it('marks a quote request quoted, won or lost, and lists by status (D304)', async () => {
    const { add, call } = await world();
    await add('q1', 'p1', 'quote', { job: 'Roof' }, '2026-10-27T10:00:00.000Z');
    await add(
      'q2',
      'p1',
      'quote',
      { job: 'Gutter' },
      '2026-10-27T11:00:00.000Z',
    );
    await add('z', 'bobs', 'quote', { job: 'x' }, '2026-10-27T11:00:00.000Z');

    const listed = (await (
      await call('alice', 'GET', '/api/projects/p1/forms')
    ).json()) as { submissions: { id: string; status: string }[] };
    assert.deepEqual(
      listed.submissions.map((s) => [s.id, s.status]),
      [
        ['q2', 'new'],
        ['q1', 'new'],
      ],
    );

    const won = await call('alice', 'PATCH', '/api/projects/p1/forms', {
      id: 'q1',
      status: 'won',
    });
    assert.deepEqual(await won.json(), { id: 'q1', status: 'won' });
    const onlyWon = (await (
      await call('alice', 'GET', '/api/projects/p1/forms?form=quote&status=won')
    ).json()) as { submissions: { id: string }[] };
    assert.deepEqual(
      onlyWon.submissions.map((s) => s.id),
      ['q1'],
    );
    assert.equal(
      await (
        await call('alice', 'GET', '/api/projects/p1/forms/export')
      ).text(),
      '"submitted_at","form","status","job"\r\n' +
        '"2026-10-27T10:00:00.000Z","quote","won","Roof"\r\n' +
        '"2026-10-27T11:00:00.000Z","quote","new","Gutter"\r\n',
    );

    for (const body of [
      { id: 'q1', status: 'maybe' },
      { id: 7, status: 'won' },
      { status: 'won' },
    ]) {
      assert.equal(
        (await call('alice', 'PATCH', '/api/projects/p1/forms', body)).status,
        400,
      );
    }
    assert.equal(
      (await call('alice', 'GET', '/api/projects/p1/forms?status=maybe'))
        .status,
      400,
    );
    // Another account's response, or none, is not found.
    assert.equal(
      (
        await call('alice', 'PATCH', '/api/projects/p1/forms', {
          id: 'z',
          status: 'won',
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await call('bob', 'PATCH', '/api/projects/p1/forms', {
          id: 'q2',
          status: 'lost',
        })
      ).status,
      404,
    );
  });

  describe('canceling a paid order (D317)', () => {
    const paidOrder = async (db: SqliteD1Database) =>
      db
        .prepare(
          `INSERT INTO form_submissions
             (id, project_id, form, data, created_at, status,
              checkout_account, checkout_session)
           VALUES ('o1', 'p1', 'order', '{"name":"Ada"}',
                   '2026-10-27T10:00:00.000Z', 'new', 'acct_1', 'cs_1')`,
        )
        .run();
    const cancel = { id: 'o1', status: 'canceled' };

    it('refunds it once, then keeps it canceled', async () => {
      const refunds: string[][] = [];
      const { db, call } = await world({}, async (account, session, key) => {
        refunds.push([account, session, key]);
      });
      await paidOrder(db);

      const canceled = await call(
        'alice',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.deepEqual(await canceled.json(), {
        id: 'o1',
        status: 'canceled',
        refunded: true,
      });
      assert.deepEqual(refunds, [['acct_1', 'cs_1', 'order-refund:p1:o1:0']]);

      // Asked again (a second tab): no second refund.
      const again = await call(
        'alice',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.equal(again.status, 200);
      assert.equal(refunds.length, 1);

      // Reopening a refunded order is refused.
      const reopened = await call('alice', 'PATCH', '/api/projects/p1/forms', {
        id: 'o1',
        status: 'new',
      });
      assert.equal(reopened.status, 409);

      const listed = (await (
        await call('alice', 'GET', '/api/projects/p1/forms')
      ).json()) as { submissions: { id: string; refunded?: boolean }[] };
      assert.equal(listed.submissions[0]!.refunded, true);
    });

    it('leaves the order as it was when Stripe does not refund it', async () => {
      const { db, call } = await world({}, async () => {
        throw new Error('card_declined');
      });
      await paidOrder(db);
      const response = await call(
        'alice',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.equal(response.status, 502);
      const row = await db
        .prepare(
          `SELECT status, refunded_at FROM form_submissions WHERE id = 'o1'`,
        )
        .first<{ status: string; refunded_at: string | null }>();
      assert.deepEqual({ ...row }, { status: 'new', refunded_at: null });
    });

    it('tries again under a new key after a failed refund', async () => {
      const keys: string[] = [];
      const { db, call } = await world({}, async (_a, _s, key) => {
        keys.push(key);
        if (keys.length === 1) throw new Error('api_error');
      });
      await paidOrder(db);
      const first = await call(
        'alice',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.equal(first.status, 502);
      const second = await call(
        'alice',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.equal(second.status, 200);
      assert.deepEqual(keys, ['order-refund:p1:o1:0', 'order-refund:p1:o1:1']);
    });

    it('answers 409 while another request is refunding the order', async () => {
      const { db, call } = await world({}, async () => {
        throw Object.assign(new Error('busy'), { refundInProgress: true });
      });
      await paidOrder(db);
      const response = await call(
        'alice',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.equal(response.status, 409);
    });

    it('puts a refunded order back to canceled when a racing edit moved it', async () => {
      const { db, call } = await world({}, async () => {});
      await paidOrder(db);
      await db
        .prepare(
          `UPDATE form_submissions SET status = 'ready',
             refunded_at = '2026-12-14T06:00:00.000Z' WHERE id = 'o1'`,
        )
        .run();
      const response = await call(
        'alice',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.equal(response.status, 200);
      const row = await db
        .prepare(`SELECT status FROM form_submissions WHERE id = 'o1'`)
        .first<{ status: string }>();
      assert.equal(row?.status, 'canceled');
    });

    it('refuses to cancel a paid order where nothing can refund it', async () => {
      const { db, call } = await world();
      await paidOrder(db);
      const response = await call(
        'alice',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.equal(response.status, 503);
    });

    it('marks an order ready or picked up without refunding', async () => {
      let refunds = 0;
      const { db, call } = await world({}, async () => {
        refunds += 1;
      });
      await paidOrder(db);
      for (const status of ['ready', 'picked-up']) {
        const response = await call(
          'alice',
          'PATCH',
          '/api/projects/p1/forms',
          {
            id: 'o1',
            status,
          },
        );
        assert.deepEqual(await response.json(), { id: 'o1', status });
      }
      assert.equal(refunds, 0);
    });

    it("never refunds another account's order", async () => {
      let refunds = 0;
      const { db, call } = await world({}, async () => {
        refunds += 1;
      });
      await paidOrder(db);
      const response = await call(
        'bob',
        'PATCH',
        '/api/projects/p1/forms',
        cancel,
      );
      assert.equal(response.status, 404);
      assert.equal(refunds, 0);
    });

    describe('a refund Stripe accepted but had not sent', () => {
      const pendingRefund = async () => {
        const keys: string[] = [];
        const w = await world({}, async (_a, _s, key) => {
          keys.push(key);
          return { id: `re_${keys.length}`, pending: keys.length === 1 };
        });
        await paidOrder(w.db);
        const canceled = await w.call(
          'alice',
          'PATCH',
          '/api/projects/p1/forms',
          cancel,
        );
        assert.equal(canceled.status, 200);
        return { ...w, keys };
      };
      const order = (db: SqliteD1Database) =>
        db
          .prepare(
            `SELECT status, refunded_at, refund_id, refund_pending,
                    refund_failed_at, refund_attempts
               FROM form_submissions WHERE id = 'o1'`,
          )
          .first<{
            status: string;
            refunded_at: string | null;
            refund_id: string | null;
            refund_pending: number;
            refund_failed_at: string | null;
            refund_attempts: number;
          }>();

      it('is kept to be asked about again', async () => {
        const { db } = await pendingRefund();
        const row = await order(db);
        assert.equal(row?.refund_id, 're_1');
        assert.equal(row?.refund_pending, 1);
        assert.ok(row?.refunded_at);
      });

      it('is settled once Stripe sends it', async () => {
        const { db } = await pendingRefund();
        const asked: string[][] = [];
        const result = await checkPendingRefunds(
          { DB: db },
          async (account, refund) => {
            asked.push([account, refund]);
            return 'succeeded';
          },
        );
        assert.deepEqual(result, { succeeded: 1, failed: 0 });
        assert.deepEqual(asked, [['acct_1', 're_1']]);
        const row = await order(db);
        assert.equal(row?.refund_pending, 0);
        assert.equal(row?.status, 'canceled');
        assert.ok(row?.refunded_at);
        // Settled rows are not asked about again.
        await checkPendingRefunds({ DB: db }, async () => {
          throw new Error('asked again');
        });
      });

      it('waits while Stripe still says pending, or cannot be read', async () => {
        const { db } = await pendingRefund();
        for (const check of [
          async () => 'pending' as const,
          async () => {
            throw new Error('api_error');
          },
        ]) {
          assert.deepEqual(await checkPendingRefunds({ DB: db }, check), {
            succeeded: 0,
            failed: 0,
          });
          const row = await order(db);
          assert.equal(row?.refund_pending, 1);
          assert.equal(row?.status, 'canceled');
        }
      });

      it('asks about the refunds asked about least recently first', async () => {
        const { db } = await pendingRefund();
        await db
          .prepare(
            `INSERT INTO form_submissions
               (id, project_id, form, data, created_at, status,
                checkout_account, checkout_session, refunded_at, refund_id,
                refund_pending, refund_checked_at)
             VALUES ('o0', 'p1', 'order', '{}', '2026-10-27T09:00:00.000Z',
                     'canceled', 'acct_1', 'cs_0', '2026-10-27T09:30:00.000Z',
                     're_0', 1, '2026-10-27T11:00:00.000Z')`,
          )
          .run();
        const asked: string[] = [];
        await checkPendingRefunds(
          { DB: db },
          async (_account, refund) => {
            asked.push(refund);
            throw new Error('api_error');
          },
          NOW,
        );
        // re_1 was never asked about, so it goes before the older re_0.
        assert.deepEqual(asked, ['re_1', 're_0']);
        const checked = await db
          .prepare(
            `SELECT refund_checked_at FROM form_submissions WHERE id = 'o1'`,
          )
          .first<{ refund_checked_at: string }>();
        assert.equal(checked?.refund_checked_at, NOW.toISOString());
      });

      it('refunds afresh when canceled after the check undid a refund', async () => {
        const { db, call } = await pendingRefund();
        await checkPendingRefunds({ DB: db }, async () => 'failed', NOW);
        const response = await call(
          'alice',
          'PATCH',
          '/api/projects/p1/forms',
          cancel,
        );
        // With refunded_at cleared this is a fresh cancel, which refunds.
        assert.equal(response.status, 200);
        const row = await order(db);
        assert.equal(row?.refund_id, 're_2');
        assert.ok(row?.refunded_at);
      });

      it('keeps a newer refund when a slower earlier attempt answers late', async () => {
        // While this request waits on Stripe, another attempt finishes and
        // records its own refund; this one's answer must not replace it.
        let db!: SqliteD1Database;
        const w = await world({}, async () => {
          await db
            .prepare(
              `UPDATE form_submissions
                  SET refund_attempts = refund_attempts + 1,
                      refund_id = 're_new'
                WHERE id = 'o1'`,
            )
            .run();
          return { id: 're_old', pending: true };
        });
        db = w.db;
        await paidOrder(db);
        const response = await w.call(
          'alice',
          'PATCH',
          '/api/projects/p1/forms',
          cancel,
        );
        assert.equal(response.status, 409);
        const row = await order(db);
        assert.equal(row?.refund_id, 're_new');
      });

      it('undoes the refund mark when it fails, and can be canceled again', async () => {
        const { db, call, keys } = await pendingRefund();
        const result = await checkPendingRefunds(
          { DB: db },
          async () => 'failed',
          NOW,
        );
        assert.deepEqual(result, { succeeded: 0, failed: 1 });
        const row = await order(db);
        assert.deepEqual(
          { ...row },
          {
            status: 'new',
            refunded_at: null,
            refund_id: 're_1',
            refund_pending: 0,
            refund_failed_at: NOW.toISOString(),
            refund_attempts: 1,
          },
        );
        const listed = (await (
          await call('alice', 'GET', '/api/projects/p1/forms')
        ).json()) as {
          submissions: { refunded?: boolean; refundFailed?: boolean }[];
        };
        assert.equal(listed.submissions[0]!.refunded, undefined);
        assert.equal(listed.submissions[0]!.refundFailed, true);

        // Canceling again is a new attempt, under a new key.
        const again = await call(
          'alice',
          'PATCH',
          '/api/projects/p1/forms',
          cancel,
        );
        assert.equal(again.status, 200);
        assert.deepEqual(keys, [
          'order-refund:p1:o1:0',
          'order-refund:p1:o1:1',
        ]);
        const after = await order(db);
        assert.equal(after?.refund_id, 're_2');
        assert.equal(after?.refund_pending, 0);
        assert.equal(after?.refund_failed_at, null);
        assert.equal(after?.status, 'canceled');
      });
    });
  });

  it('names an export after the project and form', () => {
    assert.equal(
      exportFileName('Grace Church!', null, 'csv'),
      'grace-church-responses.csv',
    );
    assert.equal(exportFileName('A', 'rsvp', 'json'), 'a-rsvp-responses.json');
    assert.equal(exportFileName('***', null, 'csv'), 'site-responses.csv');
  });
});

describe('the email about new responses', () => {
  function fakeFetch(resendStatus = 200) {
    const sent: Record<string, any>[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://api.clerk.com/v1/users/')) {
        return Response.json({
          primary_email_address_id: 'e1',
          email_addresses: [{ id: 'e1', email_address: 'owner@example.com' }],
        });
      }
      if (url === 'https://api.resend.com/emails') {
        sent.push(JSON.parse(String(init?.body)));
        return new Response('{}', { status: resendStatus });
      }
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;
    return { sent, fetchImpl };
  }
  const keys = { RESEND_API_KEY: 're_x', CLERK_SECRET_KEY: 'sk_x' };
  const waiting = async (db: SqliteD1Database) =>
    (
      await db
        .prepare(
          'SELECT id FROM form_submissions WHERE notified_at IS NULL ORDER BY id',
        )
        .all<{ id: string }>()
    ).results.map((row) => row.id);

  it('sends one email per project and marks what it sent', async () => {
    const { db, env, add } = await world(keys);
    await add(
      'a',
      'p1',
      'rsvp',
      { name: 'Ada', email: 'ada@example.org' },
      '2026-10-27T11:59:00.000Z',
    );
    await add('z', 'bobs', 'contact', { msg: 'x' }, '2026-10-27T11:58:00.000Z');
    await add('old', 'p1', 'rsvp', { name: 'Old' }, '2026-10-25T11:00:00.000Z');
    const { sent, fetchImpl } = fakeFetch();
    const result = await sendFormEmails(env, {
      fetch: fetchImpl,
      now: () => NOW,
    });
    assert.deepEqual(result, { sent: 2, skipped: 1, failed: 0 });
    const toAlice = sent.find((email) =>
      email.subject.includes('Grace Church'),
    )!;
    assert.equal(toAlice.to, 'owner@example.com');
    assert.equal(toAlice.subject, 'New response on Grace Church: rsvp');
    assert.equal(toAlice.reply_to, 'ada@example.org');
    assert.match(toAlice.text, /name: Ada/);
    assert.match(toAlice.text, /https:\/\/app\.vibld\.com\/p\/p1\?tab=forms/);
    assert.deepEqual(await waiting(db), []);
    const again = await sendFormEmails(env, {
      fetch: fetchImpl,
      now: () => NOW,
    });
    assert.deepEqual(again, { sent: 0, skipped: 0, failed: 0 });
  });

  it('keeps a failed send for the next run', async () => {
    const { db, env, add } = await world(keys);
    await add('a', 'p1', 'rsvp', { name: 'Ada' }, '2026-10-27T11:59:00.000Z');
    const { fetchImpl } = fakeFetch(500);
    const result = await sendFormEmails(env, {
      fetch: fetchImpl,
      now: () => NOW,
    });
    assert.deepEqual(result, { sent: 0, skipped: 0, failed: 1 });
    assert.deepEqual(await waiting(db), ['a']);
    // Held back for a while, so other owners get their turn meanwhile.
    const soon = await sendFormEmails(env, {
      fetch: fetchImpl,
      now: () => new Date(NOW.getTime() + 60_000),
    });
    assert.deepEqual(soon, { sent: 0, skipped: 0, failed: 0 });
    const ok = fakeFetch();
    const later = await sendFormEmails(env, {
      fetch: ok.fetchImpl,
      now: () => new Date(NOW.getTime() + 16 * 60_000),
    });
    assert.deepEqual(later, { sent: 1, skipped: 0, failed: 0 });
    assert.deepEqual(await waiting(db), []);
  });

  it('sends nothing where the email is off or cannot be sent', async () => {
    const { db, env, add, call } = await world(keys);
    await call('alice', 'PATCH', '/api/projects/p1/forms', { email: false });
    await add('a', 'p1', 'rsvp', { name: 'Ada' }, '2026-10-27T11:59:00.000Z');
    const { sent, fetchImpl } = fakeFetch();
    await sendFormEmails(env, { fetch: fetchImpl, now: () => NOW });
    assert.equal(sent.length, 0);
    assert.deepEqual(await waiting(db), []);

    const bare = await world();
    await bare.add(
      'b',
      'p1',
      'rsvp',
      { name: 'Bo' },
      '2026-10-27T11:59:00.000Z',
    );
    const none = await sendFormEmails(bare.env, {
      fetch: fetchImpl,
      now: () => NOW,
    });
    assert.deepEqual(none, { sent: 0, skipped: 1, failed: 0 });
  });

  it('lists ten responses and counts the rest', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      id: String(i),
      form: 'potluck',
      createdAt: '2026-10-27T11:00:00.000Z',
      slot: null,
      status: 'new' as const,
      data: { dish: `Dish ${i}` },
    }));
    const text = formEmailText('Grace Church', rows, 'https://x/');
    assert.match(text, /^12 new responses on Grace Church\./);
    assert.match(text, /dish: Dish 9/);
    assert.doesNotMatch(text, /Dish 10/);
    assert.match(text, /And 2 more\./);
  });
});
