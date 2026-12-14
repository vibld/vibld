import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { handleSiteMove } from '../worker/site-move.ts';
import type { SiteMoveEnv } from '../worker/site-move.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import { InMemoryR2Bucket } from './fakes/memory-r2.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * Moving a site's address onto a project (D238), on this Worker's side:
 * only the caller's own project, unarchived, and the publish service's
 * answer passed through.
 */

const ORIGIN = 'https://app.example.com';

async function world(answer: { status: number; body: unknown }) {
  const db = new SqliteD1Database(schemaSql());
  for (const [id, user, archived] of [
    ['new', 'alice', null],
    ['shelved', 'alice', 'now'],
    ['bobs', 'bob', null],
  ] as const) {
    await db
      .prepare(
        `INSERT INTO projects
           (id, user_id, name, created_at, updated_at, last_opened_at, archived_at)
         VALUES (?1, ?2, 'P', 'now', 'now', 'now', ?3)`,
      )
      .bind(id, user, archived)
      .run();
  }
  const sent: unknown[] = [];
  const env: SiteMoveEnv = {
    DB: db as unknown as D1Database,
    PROJECT_CONTENT: new InMemoryR2Bucket() as unknown as R2Bucket,
    PREVIEW: { fetch: async () => new Response('{}') } as never,
    PREVIEW_INTERNAL_SECRET: 's',
    PUBLISH: {
      fetch: async (request: Request) => {
        sent.push({
          path: new URL(request.url).pathname,
          body: await request.json(),
        });
        return new Response(JSON.stringify(answer.body), {
          status: answer.status,
        });
      },
    } as never,
    PUBLISH_INTERNAL_SECRET: 's',
  };
  const call = (project: string, body: unknown, user = 'alice') =>
    handleSiteMove(
      new Request(`${ORIGIN}/api/projects/${project}/site/move`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify(body),
      }),
      env,
      {
        resolvePrincipal: async () =>
          ({ denied: null, principal: { userId: user } }) as PrincipalGranted,
      },
    );
  return { call, sent };
}

describe('moving a site address (D238)', () => {
  it("asks the publish service to move it onto the caller's project", async () => {
    const w = await world({
      status: 200,
      body: {
        slug: 'northlight',
        url: 'https://northlight.vibld-preview.dev/',
        fromProjectId: 'old',
        displaced: 'northlight-app',
      },
    });
    const response = await w.call('new', { slug: 'northlight' });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      site: {
        slug: 'northlight',
        state: 'down',
        url: 'https://northlight.vibld-preview.dev/',
      },
      fromProjectId: 'old',
      displaced: 'northlight-app',
    });
    assert.deepEqual(w.sent, [
      {
        path: '/internal/move',
        body: { userId: 'alice', projectId: 'new', slug: 'northlight' },
      },
    ]);
  });

  it("refuses somebody else's project, an archived one, and no slug", async () => {
    const w = await world({ status: 200, body: {} });
    assert.equal((await w.call('bobs', { slug: 'x' })).status, 404);
    assert.equal((await w.call('missing', { slug: 'x' })).status, 404);
    assert.equal((await w.call('shelved', { slug: 'x' })).status, 409);
    assert.equal((await w.call('new', {})).status, 400);
    assert.deepEqual(w.sent, []);
  });

  it("passes on the publish service's refusal", async () => {
    const w = await world({
      status: 403,
      body: { error: 'That address belongs to another account.' },
    });
    const response = await w.call('new', { slug: 'acme' });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: 'That address belongs to another account.',
    });
  });
});
