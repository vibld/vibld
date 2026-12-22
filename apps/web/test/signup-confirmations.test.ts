import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CONFIRMATIONS_PER_ADDRESS,
  sendSignupConfirmations,
} from '../worker/signup-confirmations.ts';
import { sendFormEmails } from '../worker/site-forms.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * The email to somebody who took a place (D328): sent once, a few a day to
 * one address at most, and never where the owner has switched it off.
 */

const NOW = new Date('2026-12-22T12:00:00.000Z');
const TOKEN = 'ab'.repeat(32);

async function world() {
  const db = new SqliteD1Database(schemaSql());
  for (const [id, name] of [
    ['p1', 'Creek Cleanup'],
    ['p2', 'Untitled project'],
  ]) {
    await db
      .prepare(
        `INSERT INTO projects
           (id, user_id, name, created_at, updated_at, last_opened_at)
         VALUES (?1, 'alice', ?2, 'now', 'now', 'now')`,
      )
      .bind(id, name)
      .run();
  }
  const add = (
    id: string,
    {
      project = 'p1',
      to = 'ada@example.org',
      at = '2026-12-22T11:59:00.000Z',
      canceledAt = null as string | null,
    } = {},
  ) =>
    db
      .prepare(
        `INSERT INTO form_submissions
           (id, project_id, form, data, slot, created_at, cancel_token,
            confirm_to, site_origin, canceled_at)
         VALUES (?1, ?2, 'volunteer', ?3, '8 to 10 AM', ?4, ?5, ?6,
                 'https://creek.vibld-preview.dev', ?7)`,
      )
      .bind(
        id,
        project,
        JSON.stringify({ name: 'BUY PILLS', email: to }),
        at,
        `${id}${TOKEN}`.slice(0, 64),
        to,
        canceledAt,
      )
      .run();
  const sent: { headers: Headers; body: Record<string, string> }[] = [];
  let status = 200;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith('https://api.clerk.com/')) {
      return Response.json({
        primary_email_address_id: 'e1',
        email_addresses: [{ id: 'e1', email_address: 'owner@example.com' }],
      });
    }
    sent.push({
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    });
    return new Response('{}', { status });
  }) as typeof fetch;
  const env = {
    DB: db as unknown as D1Database,
    RESEND_API_KEY: 're_x',
    CLERK_SECRET_KEY: 'sk_x',
  };
  return {
    db,
    env,
    add,
    sent,
    fetchImpl,
    answer: (next: number) => void (status = next),
    run: (at = NOW, over = {}) =>
      sendSignupConfirmations(
        { ...env, ...over },
        { fetch: fetchImpl, now: () => at },
      ),
  };
}

describe('the email to somebody who signed up (D328)', () => {
  it('says what they signed up for and how to cancel, once', async () => {
    const { add, run, sent } = await world();
    await add('a');
    assert.deepEqual(await run(), { sent: 1, skipped: 0, failed: 0 });
    const { body, headers } = sent[0]!;
    assert.equal(body.to, 'ada@example.org');
    assert.equal(body.subject, 'You are signed up: 8 to 10 AM, Creek Cleanup');
    assert.match(
      body.text!,
      /https:\/\/creek\.vibld-preview\.dev\/__vibld\/forms\/volunteer\/cancel\?t=[a-f0-9]{64}/,
    );
    assert.equal(headers.get('idempotency-key'), 'signup-a');
    // Nothing a stranger typed is mailed on, nor the owner's address.
    assert.doesNotMatch(JSON.stringify(body), /PILLS|owner@/);
    assert.equal(body.reply_to, undefined);
    assert.deepEqual(await run(), { sent: 0, skipped: 0, failed: 0 });
  });

  it('calls an unnamed project by its address', async () => {
    const { add, run, sent } = await world();
    await add('a', { project: 'p2' });
    await run();
    assert.match(sent[0]!.body.subject!, /creek\.vibld-preview\.dev$/);
  });

  it('skips what is canceled, old, switched off, ownerless or cannot be sent', async () => {
    const { db, add, run, sent } = await world();
    await add('a', { canceledAt: '2026-12-22T11:59:30.000Z' });
    await add('b', { at: '2026-12-21T11:00:00.000Z' });
    await add('c', { project: 'gone' });
    await add('d', { project: 'p2' });
    await db
      .prepare(`UPDATE projects SET confirm_email_off = 1 WHERE id = 'p2'`)
      .run();
    assert.deepEqual(await run(), { sent: 0, skipped: 4, failed: 0 });
    await add('e');
    assert.deepEqual(await run(NOW, { RESEND_API_KEY: undefined }), {
      sent: 0,
      skipped: 1,
      failed: 0,
    });
    assert.equal(sent.length, 0);
  });

  it('stops at a few a day to one address, across projects', async () => {
    const { add, run } = await world();
    for (let i = 0; i < CONFIRMATIONS_PER_ADDRESS + 2; i += 1) {
      await add(`s${i}`, { project: i % 2 ? 'p1' : 'p2' });
    }
    await add('other', { to: 'bo@example.org' });
    assert.deepEqual(await run(), {
      sent: CONFIRMATIONS_PER_ADDRESS + 1,
      skipped: 2,
      failed: 0,
    });
  });

  it('tries a failed send again later, not at once', async () => {
    const { add, run, answer } = await world();
    await add('a');
    answer(500);
    assert.deepEqual(await run(), { sent: 0, skipped: 0, failed: 1 });
    answer(200);
    const after = (minutes: number) => new Date(NOW.getTime() + minutes * 6e4);
    assert.deepEqual(await run(after(1)), { sent: 0, skipped: 0, failed: 0 });
    assert.deepEqual(await run(after(16)), { sent: 1, skipped: 0, failed: 0 });
  });

  it('tells the owner of a cancellation as one, however old the sign-up', async () => {
    const { env, add, sent, fetchImpl } = await world();
    await add('a', {
      at: '2026-12-01T09:00:00.000Z',
      canceledAt: '2026-12-22T11:59:30.000Z',
    });
    await sendFormEmails(env, { fetch: fetchImpl, now: () => NOW });
    assert.equal(
      sent[0]!.body.subject,
      'Cancellation on Creek Cleanup: volunteer',
    );
    assert.match(sent[0]!.body.text!, /Canceled: volunteer, 2026-12-22 11:59/);
  });
});
