import assert from 'node:assert/strict';
import { EventPassStore } from '../worker/event-pass.ts';
import { describe, it } from 'node:test';

import { revisionFor } from '@vibld/core';
import type { TranscriptTurn } from '@vibld/core';

import {
  handleProjects,
  privatePublishRefusal,
  SITE_ACCESS_PLAN_CODE,
} from '../worker/project-handlers.ts';
import type { ProjectsDeps } from '../worker/project-handlers.ts';
import { ProjectStore, resolveRunProject } from '../worker/project-store.ts';
import { D1GenerationStore } from '../worker/generation-store.ts';
import { recordPublish } from '../worker/publish-history.ts';
import { ACTIVE_PROJECT_LIMIT } from '../worker/entitlement.ts';
import type { Tier } from '../worker/entitlement.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import { InMemoryR2Bucket } from './fakes/memory-r2.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql, schemaSqlBetween } from './fakes/schema.ts';

/**
 * `/api/projects` and the rules behind it (docs/decisions.md, "Resolved
 * 2026-09-28", projects), against the real schema over SQLite and an
 * in-memory R2.
 *
 * In the order somebody would notice them broken: the work built before
 * projects existed comes back as a project; a project is only ever its
 * owner's; a free account holds three active projects and no more, however
 * it tries; deleting a project leaves nothing of it behind, anywhere; a
 * copy is a whole copy; and a builder older than projects still builds in
 * the project it was showing.
 */

const ORIGIN = 'https://app.vibld.com';
const ALICE = 'user_alice00000000000000000001';
const BOB = 'user_bob0000000000000000000002';

interface World {
  db: SqliteD1Database;
  bucket: InMemoryR2Bucket;
  tiers: Map<string, Tier>;
  clock: { now: Date };
  /** What each run's Workflow instance says of itself, where it says. */
  statuses: Map<string, string>;
  /** Accounts whose file edits the burst limit refuses (D190). */
  editLimited: Set<string>;
  call(
    user: string,
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<{ status: number; body: Record<string, any> }>;
}

function world(db = new SqliteD1Database(schemaSql())): World {
  const bucket = new InMemoryR2Bucket();
  const tiers = new Map<string, Tier>();
  const clock = { now: new Date('2026-09-28T12:00:00.000Z') };
  const statuses = new Map<string, string>();
  const editLimited = new Set<string>();
  let ids = 0;
  const deps = (user: string): ProjectsDeps => ({
    resolvePrincipal: async () =>
      ({ denied: null, principal: { userId: user } }) as PrincipalGranted,
    now: () => clock.now,
    newId: () => `project-${String((ids += 1)).padStart(3, '0')}`,
    tierOf: async (who) => tiers.get(who) ?? 'free',
    instanceStatus: async (runId) => {
      const status = statuses.get(runId);
      if (status === undefined) throw new Error('no such instance');
      return status;
    },
    editAllowed: async (who) => !editLimited.has(who),
  });
  return {
    db,
    bucket,
    tiers,
    clock,
    statuses,
    editLimited,
    async call(user, method, path, body, headers = {}) {
      const response = await handleProjects(
        new Request(`${ORIGIN}${path}`, {
          method,
          headers: {
            ...(body !== undefined
              ? { 'content-type': 'application/json', origin: ORIGIN }
              : {}),
            ...headers,
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
        { DB: db, PROJECT_CONTENT: bucket },
        deps(user),
      );
      return {
        status: response.status,
        body: (await response.json()) as Record<string, any>,
      };
    },
  };
}

async function count(
  db: D1Database,
  sql: string,
  ...values: unknown[]
): Promise<number> {
  const row = await db
    .prepare(sql)
    .bind(...values)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

const turn = (over: Partial<TranscriptTurn> = {}): TranscriptTurn => ({
  id: 1,
  runId: 'run-1',
  prompt: 'A landing page for a bakery',
  at: 1_790_000_000_000,
  status: 'accepted',
  agentMessage: null,
  summary: 'Built a one-page site.',
  fileCount: 1,
  revision: 'r1',
  problem: null,
  providerId: 'remote',
  ...over,
});

/** A project with an accepted build, the way the generation store makes one. */
async function build(w: World, projectId: string, revision = 'r1') {
  const store = new D1GenerationStore(w.db, w.bucket);
  const runId = `run-${projectId}-${revision}`;
  const base = (await store.loadAccepted(projectId))?.revision ?? null;
  await store.saveStage({
    runId,
    projectId,
    baseRevision: base,
    state: 'validating',
  });
  const snapshot = {
    revision,
    files: [{ path: 'index.html', content: `<h1>${projectId}</h1>` }],
  };
  const promoted = await store.promote(projectId, runId, base, snapshot);
  assert.ok(promoted.promoted);
  return snapshot;
}

async function create(w: World, user: string, body: unknown = {}) {
  const made = await w.call(user, 'POST', '/api/projects', body);
  assert.equal(made.status, 201, JSON.stringify(made.body));
  return made.body.project as { id: string; name: string };
}

describe('the backfill', () => {
  it("turns each account's one project into its first project, named and owned", async () => {
    // The schema as it stood before projects, with the rows `handlePlan`
    // made under it: one project per account, its id the Clerk user id.
    const db = new SqliteD1Database(schemaSqlBetween('', '0033'));
    await db
      .prepare(
        `INSERT INTO generation_projects VALUES
           (?1, 'r1', '2026-09-01T00:00:00.000Z', '2026-09-20T00:00:00.000Z'),
           (?2, NULL, '2026-09-05T00:00:00.000Z', '2026-09-05T00:00:00.000Z')`,
      )
      .bind(ALICE, BOB)
      .run();

    db.exec(schemaSqlBetween('0033', '0034'));

    const rows =
      (
        await db
          .prepare(
            `SELECT id, user_id, name, archived_at, created_at, updated_at,
                    last_opened_at, transcript_key
               FROM projects ORDER BY id`,
          )
          .all<Record<string, string | null>>()
      ).results ?? [];
    assert.deepEqual(
      rows.map((row) => ({ ...row })),
      [
        {
          id: ALICE,
          user_id: ALICE,
          name: 'Untitled project',
          archived_at: null,
          created_at: '2026-09-01T00:00:00.000Z',
          updated_at: '2026-09-20T00:00:00.000Z',
          // When it was last really worked on, so it sorts as such.
          last_opened_at: '2026-09-20T00:00:00.000Z',
          transcript_key: null,
        },
        {
          id: BOB,
          user_id: BOB,
          name: 'Untitled project',
          archived_at: null,
          created_at: '2026-09-05T00:00:00.000Z',
          updated_at: '2026-09-05T00:00:00.000Z',
          last_opened_at: '2026-09-05T00:00:00.000Z',
          transcript_key: null,
        },
      ],
    );
  });

  it('gives back what was built: the old project opens with its code', async () => {
    // What this migration is for. The code was in R2 all along, under the
    // user id; nothing could name it as a project until now.
    const db = new SqliteD1Database(schemaSqlBetween('', '0033'));
    const w = world(db);
    await build(w, ALICE, 'r7');
    // 0033 and everything after it, since the routes read today's schema.
    db.exec(schemaSqlBetween('0033', '￿'));

    const listed = await w.call(ALICE, 'GET', '/api/projects');
    assert.equal(listed.status, 200);
    assert.deepEqual(
      listed.body.projects.map((p: any) => [p.id, p.name, p.hasCode]),
      [[ALICE, 'Untitled project', true]],
    );

    const opened = await w.call(ALICE, 'GET', `/api/projects/${ALICE}`);
    assert.equal(opened.status, 200);
    assert.equal(opened.body.snapshot.revision, 'r7');
    assert.deepEqual(opened.body.snapshot.files, [
      { path: 'index.html', content: `<h1>${ALICE}</h1>` },
    ]);
    assert.deepEqual(opened.body.transcript, []);
  });

  it('applies to an empty database without complaint', () => {
    const db = new SqliteD1Database(schemaSql());
    assert.ok(db);
  });
});

describe('whose a project is', () => {
  it("answers 404, not 403, for every route on somebody else's project", async () => {
    const w = world();
    const mine = await create(w, ALICE);
    for (const [method, path, body] of [
      ['GET', `/api/projects/${mine.id}`, undefined],
      ['PATCH', `/api/projects/${mine.id}`, { name: 'Taken' }],
      ['DELETE', `/api/projects/${mine.id}`, undefined],
      ['POST', `/api/projects/${mine.id}/duplicate`, {}],
    ] as const) {
      const answer = await w.call(BOB, method, path, body);
      assert.equal(answer.status, 404, `${method} ${path}`);
      assert.equal(answer.body.error, 'That project does not exist.');
    }
    // And nothing of Alice's moved.
    const still = await w.call(ALICE, 'GET', `/api/projects/${mine.id}`);
    assert.equal(still.body.project.name, 'Untitled project');
  });

  it("lists only the caller's own projects", async () => {
    const w = world();
    await create(w, ALICE, { name: 'Bakery' });
    await create(w, BOB, { name: 'Garage' });
    const listed = await w.call(BOB, 'GET', '/api/projects');
    assert.deepEqual(
      listed.body.projects.map((p: any) => p.name),
      ['Garage'],
    );
  });

  it('answers 404 for an id that could not be a project', async () => {
    const w = world();
    for (const id of ['..', 'a%2Fb', 'x'.repeat(200)]) {
      const answer = await w.call(ALICE, 'GET', `/api/projects/${id}`);
      assert.equal(answer.status, 404, id);
    }
  });

  it('refuses a cross-site write before looking anyone up', async () => {
    const w = world();
    const answer = await w.call(
      ALICE,
      'POST',
      '/api/projects',
      {},
      { origin: 'https://evil.example' },
    );
    assert.equal(answer.status, 403);
    assert.equal(await count(w.db, `SELECT COUNT(*) AS n FROM projects`), 0);
  });
});

describe('the limit on active projects', () => {
  it('holds a free account to three, with a reason and a code the builder can act on', async () => {
    const w = world();
    for (let n = 0; n < ACTIVE_PROJECT_LIMIT.free!; n += 1)
      await create(w, ALICE);
    const refused = await w.call(ALICE, 'POST', '/api/projects', {});
    assert.equal(refused.status, 403);
    assert.equal(refused.body.code, 'project-limit');
    assert.equal(refused.body.limit, 3);
    assert.match(refused.body.error, /Archive one .* or upgrade/);
    assert.equal(
      await count(
        w.db,
        `SELECT COUNT(*) AS n FROM projects WHERE user_id = ?1`,
        ALICE,
      ),
      3,
    );
  });

  it('does not limit a paid account', async () => {
    for (const tier of ['build', 'ship'] as const) {
      const w = world();
      w.tiers.set(ALICE, tier);
      for (let n = 0; n < 6; n += 1) await create(w, ALICE);
      const listed = await w.call(ALICE, 'GET', '/api/projects');
      assert.equal(listed.body.projects.length, 6, tier);
      assert.equal(listed.body.limits.maxActive, null);
    }
  });

  it('reads the tier from the mirrored subscription by default', async () => {
    // The same reading the allowance makes (`tierFor` over
    // `findActiveSubscription`), so the two cannot disagree.
    const db = new SqliteD1Database(schemaSql());
    const bucket = new InMemoryR2Bucket();
    await db
      .prepare(
        `INSERT INTO billing_subscriptions
           (stripe_subscription_id, user_id, stripe_customer_id, tier, status,
            price_id, current_period_end, cancel_at_period_end, created_at,
            updated_at)
         VALUES ('sub_1', ?1, 'cus_1', 'build', 'active', 'price_build', NULL,
                 0, '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z')`,
      )
      .bind(ALICE)
      .run();
    let ids = 0;
    const deps = (user: string): ProjectsDeps => ({
      resolvePrincipal: async () =>
        ({ denied: null, principal: { userId: user } }) as PrincipalGranted,
      newId: () => `p${(ids += 1)}`,
    });
    const post = (user: string) =>
      handleProjects(
        new Request(`${ORIGIN}/api/projects`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: ORIGIN },
          body: '{}',
        }),
        { DB: db, PROJECT_CONTENT: bucket },
        deps(user),
      );
    for (let n = 0; n < 5; n += 1) {
      assert.equal((await post(ALICE)).status, 201, `paid project ${n + 1}`);
    }
    for (let n = 0; n < 3; n += 1) assert.equal((await post(BOB)).status, 201);
    assert.equal((await post(BOB)).status, 403, 'a free account made a fourth');
  });

  it('does not count a project with an Event pass in force (D297)', async () => {
    const w = world();
    const made: { id: string }[] = [];
    for (let n = 0; n < 3; n += 1) made.push(await create(w, ALICE));
    await new EventPassStore(w.db).record(
      'cs_pass',
      ALICE,
      made[0]!.id,
      new Date().toISOString(),
    );
    await create(w, ALICE);
    const listed = await w.call(ALICE, 'GET', '/api/projects');
    assert.equal(listed.body.projects.length, 4);
    assert.equal(listed.body.limits.active, 3);
    const passed = listed.body.projects.find(
      (project: { id: string }) => project.id === made[0]!.id,
    );
    assert.match(passed.eventPass.endsAt, /^\d{4}-/);
    const refused = await w.call(ALICE, 'POST', '/api/projects', {});
    assert.equal(refused.body.code, 'project-limit');
  });

  it('brings back a project with an Event pass in force at the limit (D297)', async () => {
    const w = world();
    const passed = await create(w, ALICE);
    await new EventPassStore(w.db).record(
      'cs_pass',
      ALICE,
      passed.id,
      new Date().toISOString(),
    );
    await w.call(ALICE, 'PATCH', `/api/projects/${passed.id}`, {
      archived: true,
    });
    for (let n = 0; n < 3; n += 1) await create(w, ALICE);
    const back = await w.call(ALICE, 'PATCH', `/api/projects/${passed.id}`, {
      archived: false,
    });
    assert.equal(back.status, 200);
    assert.equal(back.body.project.archived, false);
  });

  it('frees a slot when a project is archived, and archiving is never limited', async () => {
    const w = world();
    const made = [];
    for (let n = 0; n < 3; n += 1) made.push(await create(w, ALICE));
    const archived = await w.call(
      ALICE,
      'PATCH',
      `/api/projects/${made[0]!.id}`,
      {
        archived: true,
      },
    );
    assert.equal(archived.status, 200);
    assert.equal(archived.body.project.archived, true);
    await create(w, ALICE);

    const listed = await w.call(ALICE, 'GET', '/api/projects');
    assert.equal(listed.body.projects.length, 4);
    assert.deepEqual(listed.body.limits, {
      tier: 'free',
      active: 3,
      maxActive: 3,
    });
  });

  it('refuses to unarchive past the limit, and changes nothing else in that request', async () => {
    const w = world();
    const first = await create(w, ALICE, { name: 'First' });
    await w.call(ALICE, 'PATCH', `/api/projects/${first.id}`, {
      archived: true,
    });
    for (let n = 0; n < 3; n += 1) await create(w, ALICE);

    const refused = await w.call(ALICE, 'PATCH', `/api/projects/${first.id}`, {
      archived: false,
      name: 'Renamed anyway',
    });
    assert.equal(refused.status, 403);
    assert.equal(refused.body.code, 'project-limit');
    const still = await w.call(ALICE, 'GET', `/api/projects/${first.id}`);
    assert.equal(still.body.project.archived, true);
    assert.equal(still.body.project.name, 'First');
  });

  it('unarchives inside the limit', async () => {
    const w = world();
    const first = await create(w, ALICE);
    await w.call(ALICE, 'PATCH', `/api/projects/${first.id}`, {
      archived: true,
    });
    const back = await w.call(ALICE, 'PATCH', `/api/projects/${first.id}`, {
      archived: false,
    });
    assert.equal(back.status, 200);
    assert.equal(back.body.project.archived, false);
  });

  it('holds a duplicate to the limit as well', async () => {
    const w = world();
    const made = [];
    for (let n = 0; n < 3; n += 1) made.push(await create(w, ALICE));
    const refused = await w.call(
      ALICE,
      'POST',
      `/api/projects/${made[0]!.id}/duplicate`,
      {},
    );
    assert.equal(refused.status, 403);
    assert.equal(refused.body.code, 'project-limit');
    assert.equal(
      await count(w.db, `SELECT COUNT(*) AS n FROM projects`),
      3,
      'a refused copy left a project behind',
    );
  });
});

describe('what a project remembers', () => {
  it('keeps its settings and its conversation, and gives them back on opening', async () => {
    const w = world();
    const made = await create(w, ALICE, {
      settings: { model: 'no-such-model', knowledge: 'Keep it dark.' },
    });
    const transcript = [
      turn(),
      turn({
        id: 2,
        runId: 'chat-1',
        status: 'replied',
        agentMessage: 'Would you like a menu page?',
        summary: null,
        fileCount: 0,
        revision: null,
      }),
    ];
    const saved = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      settings: {
        style: 'brutalism',
        referenceUrl: 'https://example.com/',
        styleDna: { corners: 'sharp', nonsense: 'x' },
      },
      transcript,
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.project.turns, 2);

    // In R2, beside the code, not in the row.
    assert.ok(
      w.bucket
        .keys()
        .some((key) => key.startsWith(`projects/${made.id}/transcript-`)),
    );

    const opened = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.deepEqual(opened.body.transcript, transcript);
    const settings = opened.body.project.settings;
    // An unknown model is dropped rather than refusing the whole save; a
    // field left out of a PATCH is left as it was.
    assert.equal(settings.model, null);
    assert.equal(settings.knowledge, 'Keep it dark.');
    assert.equal(settings.referenceUrl, 'https://example.com/');
    assert.equal(settings.style, 'brutalism');
    assert.deepEqual(settings.styleDna, { corners: 'sharp' });

    // A preset renamed since the builder saved costs that one choice.
    await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      settings: { style: 'no-longer-a-preset' },
    });
    const later = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.equal(later.body.project.settings.style, null);
    assert.equal(later.body.project.settings.knowledge, 'Keep it dark.');
  });

  it('keeps a preset or a gallery style, never both (D144)', async () => {
    const w = world();
    const made = await create(w, ALICE, {});
    const path = `/api/projects/${made.id}`;
    const settingsNow = async () =>
      (await w.call(ALICE, 'GET', path)).body.project.settings;

    await w.call(ALICE, 'PATCH', path, {
      settings: { galleryStyle: 'harbor' },
    });
    assert.equal((await settingsNow()).galleryStyle, 'harbor');

    // A builder older than the gallery saves only the preset.
    await w.call(ALICE, 'PATCH', path, { settings: { style: 'brutalism' } });
    let settings = await settingsNow();
    assert.equal(settings.style, 'brutalism');
    assert.equal(settings.galleryStyle, null);

    await w.call(ALICE, 'PATCH', path, {
      settings: { galleryStyle: 'harbor' },
    });
    settings = await settingsNow();
    assert.equal(settings.style, null);
    assert.equal(settings.galleryStyle, 'harbor');

    const both = await w.call(ALICE, 'PATCH', path, {
      settings: { style: 'brutalism', galleryStyle: 'harbor' },
    });
    assert.equal(both.status, 400);
  });

  it("clears a gallery style's color edits when a save names a style without them (D147)", async () => {
    const w = world();
    const made = await create(w, ALICE, {});
    const path = `/api/projects/${made.id}`;
    const settingsNow = async () =>
      (await w.call(ALICE, 'GET', path)).body.project.settings;
    const edits = { '--color-text': '#000000' };

    await w.call(ALICE, 'PATCH', path, {
      settings: { galleryStyle: 'harbor', galleryColors: edits },
    });
    assert.deepEqual((await settingsNow()).galleryColors, edits);

    // A builder older than the edits saves only the style.
    await w.call(ALICE, 'PATCH', path, {
      settings: { galleryStyle: 'amberbrae' },
    });
    const settings = await settingsNow();
    assert.equal(settings.galleryStyle, 'amberbrae');
    assert.equal(settings.galleryColors, null);
  });

  it('refuses a malformed conversation rather than saving part of it', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const refused = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      transcript: [turn(), { id: 2, prompt: 'no status' }],
    });
    assert.equal(refused.status, 400);
    const opened = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.deepEqual(opened.body.transcript, []);
  });

  it('holds standing instructions to the bound a build holds them to', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const refused = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      settings: { knowledge: 'x'.repeat(10_000) },
    });
    assert.equal(refused.status, 413);
  });

  it('renames, keeping a name on one line, and refuses a blank one', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const renamed = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      name: '  Corner\nbakery ',
    });
    assert.equal(renamed.body.project.name, 'Corner bakery');
    const blank = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      name: '   ',
    });
    assert.equal(blank.status, 400);
  });

  it('saves what search engines are told about the site, field by field (D194)', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const url = `/api/projects/${made.id}`;
    const fresh = await w.call(ALICE, 'GET', url);
    assert.deepEqual(fresh.body.project.seo, {
      title: null,
      description: null,
      image: null,
      indexing: true,
    });
    const saved = await w.call(ALICE, 'PATCH', url, {
      seo: {
        title: '  Corner\nbakery ',
        description: 'Bread',
        image: '/og.png',
        indexing: false,
      },
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.project.seo, {
      title: 'Corner bakery',
      description: 'Bread',
      image: '/og.png',
      indexing: false,
    });
    // Absent is unchanged; null and empty clear.
    const cleared = await w.call(ALICE, 'PATCH', url, {
      seo: { title: null, image: '' },
    });
    assert.deepEqual(cleared.body.project.seo, {
      title: null,
      description: 'Bread',
      image: null,
      indexing: false,
    });
    // Another account's project is not found, and nothing is written.
    const other = await w.call(BOB, 'PATCH', url, { seo: { title: 'Mine' } });
    assert.equal(other.status, 404);
  });

  it('refuses SEO fields that could not be served as they are', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const url = `/api/projects/${made.id}`;
    for (const seo of [
      { title: 'x'.repeat(121) },
      { description: 'x'.repeat(321) },
      { image: 'http://example.com/a.png' },
      { image: '//example.com/a.png' },
      { image: 'javascript:alert(1)' },
      { image: 'https://user:pass@example.com/a.png' },
      { image: '/a b.png' },
      { indexing: 'no' },
      { title: 5 },
      'yes',
    ]) {
      const refused = await w.call(ALICE, 'PATCH', url, { seo });
      assert.equal(refused.status, 400, JSON.stringify(seo));
    }
    const ok = await w.call(ALICE, 'PATCH', url, {
      seo: { image: 'https://cdn.example.com/og.png' },
    });
    assert.equal(ok.body.project.seo.image, 'https://cdn.example.com/og.png');
  });

  it('switches the "Built with vibld" badge on its site off and on (D237)', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const url = `/api/projects/${made.id}`;
    const fresh = await w.call(ALICE, 'GET', url);
    assert.equal(fresh.body.project.badge, true);
    const off = await w.call(ALICE, 'PATCH', url, { badge: false });
    assert.equal(off.status, 200);
    assert.equal(off.body.project.badge, false);
    const on = await w.call(ALICE, 'PATCH', url, { badge: true });
    assert.equal(on.body.project.badge, true);
    const refused = await w.call(ALICE, 'PATCH', url, { badge: 'no' });
    assert.equal(refused.status, 400);
    const other = await w.call(BOB, 'PATCH', url, { badge: false });
    assert.equal(other.status, 404);
    const after = await w.call(ALICE, 'GET', url);
    assert.equal(after.body.project.badge, true);
  });

  it('makes its site invite-only by a private link or a password (D295)', async () => {
    const w = world();
    w.tiers.set(ALICE, 'build');
    const made = await create(w, ALICE);
    const url = `/api/projects/${made.id}`;
    const fresh = await w.call(ALICE, 'GET', url);
    assert.deepEqual(fresh.body.project.access, {
      mode: 'public',
      passwordSet: false,
      linkKey: null,
      link: null,
      privateAllowed: true,
    });

    // No password yet: refused, and nothing else in the save is written.
    const early = await w.call(ALICE, 'PATCH', url, {
      name: 'Renamed',
      access: { mode: 'password' },
    });
    assert.equal(early.status, 400);
    assert.match(early.body.error, /Set a password/);
    assert.notEqual(
      (await w.call(ALICE, 'GET', url)).body.project.name,
      'Renamed',
    );
    for (const access of [
      { mode: 'secret' },
      { password: 'short' },
      { newLink: false },
      'link',
    ]) {
      const refused = await w.call(ALICE, 'PATCH', url, { access });
      assert.equal(refused.status, 400, JSON.stringify(access));
    }

    const locked = await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'password', password: 'june wedding' },
    });
    assert.equal(locked.status, 200);
    assert.deepEqual(locked.body.project.access, {
      mode: 'password',
      passwordSet: true,
      linkKey: null,
      link: null,
      privateAllowed: true,
    });
    const row = await w.db
      .prepare(
        `SELECT site_password_hash, site_link_key FROM projects WHERE id = ?1`,
      )
      .bind(made.id)
      .first<{ site_password_hash: string; site_link_key: string | null }>();
    assert.match(row!.site_password_hash, /^pbkdf2-sha256\$/);
    assert.equal(row!.site_password_hash.includes('june'), false);
    assert.equal(row!.site_link_key, null);

    // Published, the link is the site's address with its key.
    await w.db
      .prepare(
        `INSERT INTO published_projects (slug, project_id, user_id, created_at, updated_at)
           VALUES ('acme', ?1, ?2, 'now', 'now')`,
      )
      .bind(made.id, ALICE)
      .run();
    const linked = await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'link' },
    });
    const link: string = linked.body.project.access.link;
    assert.match(link, /^https:\/\/acme\.vibld-preview\.dev\/\?key=[\w-]{32}$/);
    assert.equal(linked.body.project.access.passwordSet, true);
    // Switching back keeps the link; a new one replaces it.
    await w.call(ALICE, 'PATCH', url, { access: { mode: 'public' } });
    const again = await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'link' },
    });
    assert.equal(again.body.project.access.link, link);
    const renewed = await w.call(ALICE, 'PATCH', url, {
      access: { newLink: true },
    });
    assert.notEqual(renewed.body.project.access.link, link);
    assert.equal(renewed.body.project.access.mode, 'link');

    const other = await w.call(BOB, 'PATCH', url, {
      access: { mode: 'public' },
    });
    assert.equal(other.status, 404);
  });

  it('makes a site private only on a paid plan or with an Event pass (D299)', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const url = `/api/projects/${made.id}`;
    const free = await w.call(ALICE, 'GET', url);
    assert.equal(free.body.project.access.privateAllowed, false);
    const listed = await w.call(ALICE, 'GET', '/api/projects');
    assert.equal(listed.body.projects[0].access.privateAllowed, false);

    // Refused before anything in the save is written.
    for (const access of [
      { mode: 'link' },
      { mode: 'password', password: 'june wedding' },
    ]) {
      const refused = await w.call(ALICE, 'PATCH', url, {
        name: 'Renamed',
        access,
      });
      assert.equal(refused.status, 403, JSON.stringify(access));
      assert.equal(refused.body.code, 'site_access_plan');
      assert.match(refused.body.error, /Build or Ship plan, or an Event pass/);
    }
    const after = await w.call(ALICE, 'GET', url);
    assert.equal(after.body.project.name, made.name);
    assert.equal(after.body.project.access.mode, 'public');
    // Public is always allowed.
    const open = await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'public' },
    });
    assert.equal(open.status, 200);

    // An Event pass for this project lets it go private.
    await new EventPassStore(w.db).record(
      'cs_pass',
      ALICE,
      made.id,
      new Date().toISOString(),
    );
    const passed = await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'link' },
    });
    assert.equal(passed.status, 200);
    assert.equal(passed.body.project.access.privateAllowed, true);

    // Another free project, without a pass, is still refused.
    const other = await create(w, ALICE);
    const refused = await w.call(ALICE, 'PATCH', `/api/projects/${other.id}`, {
      access: { mode: 'link' },
    });
    assert.equal(refused.status, 403);
  });

  it('keeps a private site private when the plan lapses (D299)', async () => {
    const w = world();
    w.tiers.set(ALICE, 'ship');
    const made = await create(w, ALICE);
    const url = `/api/projects/${made.id}`;
    await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'password', password: 'june wedding' },
    });
    w.tiers.set(ALICE, 'free');
    const lapsed = await w.call(ALICE, 'GET', url);
    assert.equal(lapsed.body.project.access.mode, 'password');
    assert.equal(lapsed.body.project.access.privateAllowed, false);
    // The mode it has: a new password is fine.
    const changed = await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'password', password: 'new password' },
    });
    assert.equal(changed.status, 200);
    const rotated = await w.call(ALICE, 'PATCH', url, {
      access: { newLink: true },
    });
    assert.equal(rotated.status, 200);
    // Another private mode is not.
    const switched = await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'link' },
    });
    assert.equal(switched.status, 403);
    // And open to anyone, then private again, is not either.
    await w.call(ALICE, 'PATCH', url, { access: { mode: 'public' } });
    const again = await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'password' },
    });
    assert.equal(again.status, 403);
  });

  it('refuses new publishes to a private site once the plan lapses (D321)', async () => {
    const w = world();
    w.tiers.set(ALICE, 'ship');
    const made = await create(w, ALICE);
    const url = `/api/projects/${made.id}`;
    const store = new ProjectStore(w.db as never, w.bucket as never);
    const tierOf = async (who: string) => w.tiers.get(who) ?? 'free';
    const refusal = () => privatePublishRefusal(store, tierOf, ALICE, made.id);
    // Public, on any plan: published as ever.
    assert.equal(await refusal(), null);
    await w.call(ALICE, 'PATCH', url, {
      access: { mode: 'password', password: 'june wedding' },
    });
    // Private on a paid plan: published as ever.
    assert.equal(await refusal(), null);
    w.tiers.set(ALICE, 'free');
    assert.equal((await refusal())?.code, SITE_ACCESS_PLAN_CODE);
    // Not the caller's project: left to the publish route's own refusal.
    assert.equal(
      await privatePublishRefusal(store, tierOf, BOB, made.id),
      null,
    );
    // Made public again, it publishes.
    await w.call(ALICE, 'PATCH', url, { access: { mode: 'public' } });
    assert.equal(await refusal(), null);
  });

  it("switches vibld's affiliate tags on its site off and on (D263)", async () => {
    const w = world();
    const made = await create(w, ALICE);
    const url = `/api/projects/${made.id}`;
    const fresh = await w.call(ALICE, 'GET', url);
    assert.equal(fresh.body.project.affiliate, true);
    const off = await w.call(ALICE, 'PATCH', url, { affiliate: false });
    assert.equal(off.status, 200);
    assert.equal(off.body.project.affiliate, false);
    assert.equal(off.body.project.badge, true);
    const refused = await w.call(ALICE, 'PATCH', url, { affiliate: 'no' });
    assert.equal(refused.status, 400);
    const other = await w.call(BOB, 'PATCH', url, { affiliate: true });
    assert.equal(other.status, 404);
    const after = await w.call(ALICE, 'GET', url);
    assert.equal(after.body.project.affiliate, false);
  });

  it('orders the list by when each project was last opened', async () => {
    const w = world();
    const a = await create(w, ALICE, { name: 'A' });
    w.clock.now = new Date('2026-09-28T13:00:00.000Z');
    await create(w, ALICE, { name: 'B' });
    w.clock.now = new Date('2026-09-28T14:00:00.000Z');
    await w.call(ALICE, 'GET', `/api/projects/${a.id}`);
    const listed = await w.call(ALICE, 'GET', '/api/projects');
    assert.deepEqual(
      listed.body.projects.map((p: any) => p.name),
      ['A', 'B'],
    );
  });

  it('shows the later of a save and a build as when it was last edited', async () => {
    const w = world();
    const made = await create(w, ALICE);
    await build(w, made.id);
    const listed = await w.call(ALICE, 'GET', '/api/projects');
    const project = listed.body.projects[0];
    assert.equal(project.hasCode, true);
    assert.ok(project.editedAt >= project.createdAt);
  });
});

describe('two tabs on one project (D63)', () => {
  const WRITER_A = '0b6f3c1e-0000-4000-8000-00000000000a';
  const WRITER_B = '0b6f3c1e-0000-4000-8000-00000000000b';

  function transcriptObjects(w: World, id: string): string[] {
    return w.bucket
      .keys()
      .filter((key) => key.startsWith(`projects/${id}/transcript`));
  }

  it('gives the version on opening and on every save', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const opened = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.equal(opened.body.project.version, 0);
    const saved = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      transcript: [turn()],
      version: 0,
      writer: WRITER_A,
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.project.version, 1);
  });

  it('refuses a save made from an older version, and writes nothing of it', async () => {
    const w = world();
    const made = await create(w, ALICE);
    // Both tabs open the project at version 0; tab B saves first.
    const first = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      settings: { style: 'brutalism' },
      transcript: [turn()],
      version: 0,
      writer: WRITER_B,
    });
    assert.equal(first.body.project.version, 1);

    const stale = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      name: 'From tab A',
      settings: { style: 'editorial' },
      transcript: [turn({ prompt: 'Tab A wrote this' })],
      version: 0,
      writer: WRITER_A,
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'project-changed');
    assert.equal(stale.body.error, 'This project changed in another tab.');
    assert.equal(stale.body.version, 1);

    // Tab B's conversation, settings and version are as tab B left them,
    // and the refused save left no object behind.
    const opened = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.deepEqual(opened.body.transcript, [turn()]);
    assert.equal(opened.body.project.settings.style, 'brutalism');
    assert.equal(opened.body.project.version, 1);
    assert.equal(opened.body.project.name, made.name);
    assert.equal(transcriptObjects(w, made.id).length, 1);
  });

  it("lets one tab's saves follow each other, each from the version the last one gave", async () => {
    const w = world();
    const made = await create(w, ALICE);
    let version = 0;
    for (let n = 1; n <= 3; n += 1) {
      const saved = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
        transcript: Array.from({ length: n }, (_, i) => turn({ id: i + 1 })),
        version,
        writer: WRITER_A,
      });
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      version = saved.body.project.version;
    }
    assert.equal(version, 3);
    // Each save replaced the object the one before it wrote.
    assert.equal(transcriptObjects(w, made.id).length, 1);
    const opened = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.equal(opened.body.transcript.length, 3);
  });

  it('accepts a retry of a save that landed but whose answer was lost, until another tab saves', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const body = { transcript: [turn()], version: 0, writer: WRITER_A };
    const landed = await w.call(
      ALICE,
      'PATCH',
      `/api/projects/${made.id}`,
      body,
    );
    assert.equal(landed.status, 200);
    // The page never heard back, so it still holds version 0.
    const retried = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      ...body,
      transcript: [turn(), turn({ id: 2 })],
    });
    assert.equal(retried.status, 200, JSON.stringify(retried.body));
    assert.equal(retried.body.project.version, 2);

    // Another tab saves; the first page's stale version is now refused.
    await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      settings: { model: null },
      version: 2,
      writer: WRITER_B,
    });
    const refused = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      ...body,
      transcript: [turn({ prompt: 'too late' })],
    });
    assert.equal(refused.status, 409);
  });

  it('does not count a rename, an archive or a build as a change to the content', async () => {
    const w = world();
    const made = await create(w, ALICE);
    await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      name: 'Renamed in tab B',
    });
    await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      archived: true,
    });
    await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      archived: false,
    });
    // A build promotes into `generation_projects`, never this row.
    await build(w, made.id, 'r1');
    await build(w, made.id, 'r2');
    const opened = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.equal(opened.body.project.version, 0);
    assert.equal(opened.body.snapshot.revision, 'r2');

    const saved = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      transcript: [turn()],
      version: 0,
      writer: WRITER_A,
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    // A rename carrying a stale version is not refused either: it
    // overwrites nothing another tab saved.
    const renamed = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      name: 'Renamed in tab C',
      version: 0,
      writer: WRITER_B,
    });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.project.name, 'Renamed in tab C');
  });

  it('lets a builder older than versions save as it always did, and moves the version for everyone else', async () => {
    const w = world();
    const made = await create(w, ALICE);
    await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      transcript: [turn()],
      version: 0,
      writer: WRITER_A,
    });
    // No version: the last write wins, whatever came before it.
    const old = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      transcript: [turn({ prompt: 'From an old tab' })],
    });
    assert.equal(old.status, 200);
    assert.equal(old.body.project.version, 2);
    // And the newer tab, still at 1, is told rather than overwriting it.
    const refused = await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      transcript: [turn({ prompt: 'From tab A' })],
      version: 1,
      writer: WRITER_A,
    });
    assert.equal(refused.status, 409);
    const opened = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.equal(opened.body.transcript[0].prompt, 'From an old tab');
  });

  it('lets exactly one of two saves racing from the same version win', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const store = new ProjectStore(w.db, w.bucket);
    const now = w.clock.now.toISOString();
    const outcomes = await Promise.all([
      store.saveContent(
        ALICE,
        made.id,
        { transcript: [turn({ prompt: 'A' })] },
        now,
        { version: 0, writer: WRITER_A },
      ),
      store.saveContent(
        ALICE,
        made.id,
        { transcript: [turn({ prompt: 'B' })] },
        now,
        { version: 0, writer: WRITER_B },
      ),
    ]);
    assert.deepEqual(outcomes.map((o) => o.outcome).sort(), [
      'changed',
      'saved',
    ]);
    const winner = outcomes[0]!.outcome === 'saved' ? 'A' : 'B';
    const opened = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.equal(opened.body.transcript[0].prompt, winner);
    assert.equal(opened.body.project.version, 1);
    assert.equal(transcriptObjects(w, made.id).length, 1);
  });

  it('refuses a version or a writer that is not one', async () => {
    const w = world();
    const made = await create(w, ALICE);
    for (const body of [
      { transcript: [], version: -1 },
      { transcript: [], version: 1.5 },
      { transcript: [], version: '0' },
      { transcript: [], version: 0, writer: 'not a/page id' },
    ]) {
      const refused = await w.call(
        ALICE,
        'PATCH',
        `/api/projects/${made.id}`,
        body,
      );
      assert.equal(refused.status, 400, JSON.stringify(body));
    }
  });
});

describe('deleting a project', () => {
  it('removes its code, its conversation and its rows, and nothing of anyone else', async () => {
    const w = world();
    const doomed = await create(w, ALICE);
    const kept = await create(w, ALICE);
    await build(w, doomed.id, 'r1');
    await build(w, kept.id, 'r1');
    await w.call(ALICE, 'PATCH', `/api/projects/${doomed.id}`, {
      transcript: [turn()],
    });
    await w.db
      .prepare(
        `INSERT INTO generation_run_traces
           (run_id, project_id, stop, model, input_tokens, cached_input_tokens,
            output_tokens, context_window, cost_micro_usd, elapsed_ms, ended_at)
           VALUES ('trace-1', ?1, 'applied', 'm', 1, 0, 1, 100, 5, 10, ?2)`,
      )
      .bind(doomed.id, '2026-09-28T12:00:00.000Z')
      .run();

    const deleted = await w.call(ALICE, 'DELETE', `/api/projects/${doomed.id}`);
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.body, { deleted: true });

    assert.deepEqual(
      w.bucket.keys().filter((key) => key.includes(doomed.id)),
      [],
    );
    assert.ok(
      w.bucket.keys().some((key) => key.startsWith(`projects/${kept.id}/`)),
    );
    for (const [table, column] of [
      ['projects', 'id'],
      ['generation_projects', 'id'],
      ['generation_stages', 'project_id'],
      ['generation_run_traces', 'project_id'],
    ] as const) {
      assert.equal(
        await count(
          w.db,
          `SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?1`,
          doomed.id,
        ),
        0,
        table,
      );
    }
    assert.equal(
      (await w.call(ALICE, 'GET', `/api/projects/${doomed.id}`)).status,
      404,
    );
  });

  it('waits for a build that is still running in it', async () => {
    // Deleting under a run would let the run recreate the project's rows
    // with no owner, and its code would then outlive the account itself.
    const w = world();
    const busy = await create(w, ALICE);
    await new D1GenerationStore(w.db, w.bucket).saveStage({
      runId: 'run-live',
      projectId: busy.id,
      baseRevision: null,
      state: 'planning',
    });
    w.clock.now = new Date(Date.now());
    const refused = await w.call(ALICE, 'DELETE', `/api/projects/${busy.id}`);
    assert.equal(refused.status, 409);

    // A run that stopped between steps and never came back does not hold
    // the project for ever.
    w.clock.now = new Date(Date.now() + 31 * 60_000);
    const deleted = await w.call(ALICE, 'DELETE', `/api/projects/${busy.id}`);
    assert.equal(deleted.status, 200);
  });
});

describe('duplicating a project', () => {
  it('copies the accepted code, the settings and the conversation into a new project', async () => {
    const w = world();
    const source = await create(w, ALICE, {
      name: 'Bakery',
      settings: { knowledge: 'Warm colours.' },
    });
    const snapshot = await build(w, source.id, 'r3');
    await w.call(ALICE, 'PATCH', `/api/projects/${source.id}`, {
      transcript: [turn({ revision: 'r3' })],
    });

    const copied = await w.call(
      ALICE,
      'POST',
      `/api/projects/${source.id}/duplicate`,
      {},
    );
    assert.equal(copied.status, 201);
    const copy = copied.body.project;
    assert.notEqual(copy.id, source.id);
    assert.equal(copy.name, 'Bakery (copy)');
    assert.equal(copy.hasCode, true);

    const opened = await w.call(ALICE, 'GET', `/api/projects/${copy.id}`);
    assert.deepEqual(opened.body.snapshot, snapshot);
    assert.deepEqual(opened.body.transcript, [turn({ revision: 'r3' })]);
    assert.equal(opened.body.project.settings.knowledge, 'Warm colours.');

    // A copy is its own project: building in it later cannot move the
    // original, because it has its own accepted pointer.
    await build(w, copy.id, 'r4');
    const original = await w.call(ALICE, 'GET', `/api/projects/${source.id}`);
    assert.equal(original.body.snapshot.revision, 'r3');
  });

  it('copies a project nobody has built in yet as an empty one', async () => {
    const w = world();
    const source = await create(w, ALICE, { name: 'Empty' });
    const copied = await w.call(
      ALICE,
      'POST',
      `/api/projects/${source.id}/duplicate`,
      {},
    );
    assert.equal(copied.status, 201);
    assert.equal(copied.body.project.hasCode, false);
  });
});

describe('the project a run builds in', () => {
  const options = (create: boolean, allowArchived = false) => {
    let ids = 0;
    return {
      create,
      allowArchived,
      newId: () => `fallback-${(ids += 1)}`,
      now: () => '2026-09-28T12:00:00.000Z',
      name: 'Untitled project',
    };
  };

  it('is the one the builder names, when it is the caller’s', async () => {
    const w = world();
    const store = new ProjectStore(w.db, w.bucket);
    const mine = await create(w, ALICE);
    assert.deepEqual(
      await resolveRunProject(store, ALICE, mine.id, options(true)),
      { ok: true, projectId: mine.id },
    );
    const theirs = await resolveRunProject(store, BOB, mine.id, options(true));
    assert.equal(theirs.ok, false);
    assert.equal(!theirs.ok && theirs.status, 404);
  });

  it('refuses an archived project for a run, and allows reading its history', async () => {
    const w = world();
    const store = new ProjectStore(w.db, w.bucket);
    const made = await create(w, ALICE);
    await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      archived: true,
    });
    const run = await resolveRunProject(store, ALICE, made.id, options(true));
    assert.equal(!run.ok && run.status, 409);
    assert.deepEqual(
      await resolveRunProject(store, ALICE, made.id, options(false, true)),
      { ok: true, projectId: made.id },
    );
  });

  it('falls back, for a builder that names none, to the most recently opened', async () => {
    // An old tab, open across the deploy: it keeps building in what it
    // was showing, which for somebody who built before projects is the
    // backfilled one.
    const w = world();
    const store = new ProjectStore(w.db, w.bucket);
    const older = await create(w, ALICE);
    w.clock.now = new Date('2026-09-28T13:00:00.000Z');
    await create(w, ALICE);
    w.clock.now = new Date('2026-09-28T14:00:00.000Z');
    await w.call(ALICE, 'GET', `/api/projects/${older.id}`);
    assert.deepEqual(
      await resolveRunProject(store, ALICE, null, options(true)),
      {
        ok: true,
        projectId: older.id,
      },
    );
  });

  it('makes one for an account that has none, and only when a run needs it', async () => {
    const w = world();
    const store = new ProjectStore(w.db, w.bucket);
    assert.deepEqual(
      await resolveRunProject(store, ALICE, null, options(false)),
      { ok: true, projectId: null },
    );
    assert.equal(await count(w.db, `SELECT COUNT(*) AS n FROM projects`), 0);

    const made = await resolveRunProject(store, ALICE, null, options(true));
    assert.deepEqual(made, { ok: true, projectId: 'fallback-1' });
    const listed = await w.call(ALICE, 'GET', '/api/projects');
    assert.deepEqual(
      listed.body.projects.map((p: any) => [p.id, p.name]),
      [['fallback-1', 'Untitled project']],
    );
  });
});

describe('the routes themselves', () => {
  it('answers a method a route does not have with 405', async () => {
    const w = world();
    const made = await create(w, ALICE);
    assert.equal((await w.call(ALICE, 'PUT', '/api/projects')).status, 405);
    assert.equal(
      (await w.call(ALICE, 'GET', `/api/projects/${made.id}/duplicate`)).status,
      405,
    );
  });

  it('is unavailable, not open, without storage', async () => {
    const response = await handleProjects(
      new Request(`${ORIGIN}/api/projects`),
      {},
      {
        resolvePrincipal: async () =>
          ({ denied: null, principal: { userId: ALICE } }) as PrincipalGranted,
      },
    );
    assert.equal(response.status, 503);
  });
});

describe('the difference between unset and cleared', () => {
  it('keeps an emptied preference as empty, so the browser default does not come back', async () => {
    const w = world();
    const made = await create(w, ALICE);
    const fresh = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.equal(fresh.body.project.settings.knowledge, null);
    assert.equal(fresh.body.project.settings.styleDna, null);

    await w.call(ALICE, 'PATCH', `/api/projects/${made.id}`, {
      settings: { knowledge: '   ', styleDna: {} },
    });
    const cleared = await w.call(ALICE, 'GET', `/api/projects/${made.id}`);
    assert.equal(cleared.body.project.settings.knowledge, '');
    assert.deepEqual(cleared.body.project.settings.styleDna, {});
  });
});

describe('checkpoint history (D152)', () => {
  /** Lets the clock move, so newest-first is a real ordering. */
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

  /** A project built three times: r1, r2, then r3, which is accepted. */
  async function built(w: World) {
    const project = await create(w, ALICE);
    for (const revision of ['r1', 'r2', 'r3']) {
      await build(w, project.id, revision);
      await tick();
    }
    return project;
  }

  /** Every row of what a run spends or records, which a restore must not touch. */
  async function ledgerRows(w: World): Promise<number> {
    let total = 0;
    for (const table of [
      'generation_run_traces',
      'billing_payments',
      'billing_topups',
      'billing_admin_credits',
      'billing_clawbacks',
    ]) {
      total += await count(w.db, `SELECT COUNT(*) AS n FROM ${table}`);
    }
    return total;
  }

  it('lists every accepted checkpoint, newest first, with the current one', async () => {
    const w = world();
    const project = await built(w);
    const listed = await w.call(
      ALICE,
      'GET',
      `/api/projects/${project.id}/checkpoints`,
    );
    assert.equal(listed.status, 200);
    assert.equal(listed.body.current, 'r3');
    assert.deepEqual(
      listed.body.checkpoints.map((entry: any) => entry.revision),
      ['r3', 'r2', 'r1'],
    );
    assert.equal(listed.body.checkpoints[0].kind, 'build');
    assert.equal(typeof listed.body.checkpoints[0].acceptedAt, 'string');
  });

  it('restores one in a single step, and opening the project then shows it', async () => {
    const w = world();
    const project = await built(w);
    const before = await ledgerRows(w);

    const restored = await w.call(
      ALICE,
      'POST',
      `/api/projects/${project.id}/checkpoints/restore`,
      { revision: 'r1', base: 'r3' },
    );
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    assert.equal(restored.body.snapshot.revision, 'r1');
    assert.ok(Array.isArray(restored.body.snapshot.files));

    const opened = await w.call(ALICE, 'GET', `/api/projects/${project.id}`);
    assert.equal(opened.body.snapshot.revision, 'r1');
    // Nothing was spent or traced, and every checkpoint is still there.
    assert.equal(await ledgerRows(w), before);
    const listed = await w.call(
      ALICE,
      'GET',
      `/api/projects/${project.id}/checkpoints`,
    );
    assert.equal(listed.body.current, 'r1');
    assert.deepEqual(
      listed.body.checkpoints.map((entry: any) => entry.kind),
      ['rollback', 'build', 'build', 'build'],
    );
    assert.match(listed.body.checkpoints[0].runId, /^rollback-[^:]+$/);
  });

  it("answers 404, not 403, on somebody else's project", async () => {
    const w = world();
    const project = await built(w);
    const listed = await w.call(
      BOB,
      'GET',
      `/api/projects/${project.id}/checkpoints`,
    );
    assert.equal(listed.status, 404);
    const restored = await w.call(
      BOB,
      'POST',
      `/api/projects/${project.id}/checkpoints/restore`,
      { revision: 'r1', base: 'r3' },
    );
    assert.equal(restored.status, 404);
    assert.equal(restored.body.error, 'That project does not exist.');
    const opened = await w.call(ALICE, 'GET', `/api/projects/${project.id}`);
    assert.equal(opened.body.snapshot.revision, 'r3');
  });

  it('refuses a cross-site restore before looking anyone up', async () => {
    const w = world();
    const project = await built(w);
    const refused = await w.call(
      ALICE,
      'POST',
      `/api/projects/${project.id}/checkpoints/restore`,
      { revision: 'r1', base: 'r3' },
      { origin: 'https://evil.example' },
    );
    assert.equal(refused.status, 403);
    const opened = await w.call(ALICE, 'GET', `/api/projects/${project.id}`);
    assert.equal(opened.body.snapshot.revision, 'r3');
  });

  it('asks a long-quiet build of its Workflow before restoring past it', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/checkpoints/restore`;
    // A repair can go longer than half an hour without touching its row.
    await new D1GenerationStore(w.db, w.bucket).saveStage({
      runId: 'run-long:verify',
      projectId: project.id,
      baseRevision: 'r3',
      state: 'validating',
    });
    w.clock.now = new Date(Date.now() + 45 * 60_000);

    // An instance that cannot be read is not taken to have stopped.
    const unreadable = await w.call(ALICE, 'POST', path, {
      revision: 'r1',
      base: 'r3',
    });
    assert.equal(unreadable.status, 409);
    assert.match(unreadable.body.error, /build is still running/);

    w.statuses.set('run-long', 'running');
    const busy = await w.call(ALICE, 'POST', path, {
      revision: 'r1',
      base: 'r3',
    });
    assert.equal(busy.status, 409);
    assert.match(busy.body.error, /build is still running/);

    // Once the engine says it has stopped, its row is settled and the
    // restore goes ahead.
    w.statuses.set('run-long', 'errored');
    const restored = await w.call(ALICE, 'POST', path, {
      revision: 'r1',
      base: 'r3',
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.body.snapshot.revision, 'r1');
  });

  it('settles a run whose instance cannot be read only after a day', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/checkpoints/restore`;
    await new D1GenerationStore(w.db, w.bucket).saveStage({
      runId: 'run-lost',
      projectId: project.id,
      baseRevision: 'r3',
      state: 'planning',
    });
    w.clock.now = new Date(Date.now() + 25 * 60 * 60_000);
    const restored = await w.call(ALICE, 'POST', path, {
      revision: 'r1',
      base: 'r3',
    });
    assert.equal(restored.status, 200);
  });

  it('refuses a revision that is not one of the checkpoints, or not one at all', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/checkpoints/restore`;
    const unknown = await w.call(ALICE, 'POST', path, {
      revision: 'r-other',
      base: 'r3',
    });
    assert.equal(unknown.status, 404);
    for (const body of [
      { revision: '../r1', base: 'r3' },
      { revision: 'r1' },
      { revision: 'r1', base: 7 },
      [],
    ]) {
      const refused = await w.call(ALICE, 'POST', path, body);
      assert.equal(refused.status, 400, JSON.stringify(body));
    }
  });

  it('refuses while a build runs, for an archived project, and from a stale list', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/checkpoints/restore`;

    // Stale: the list said r2 was current, and r3 has been accepted since.
    const stale = await w.call(ALICE, 'POST', path, {
      revision: 'r1',
      base: 'r2',
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'checkpoint-moved');
    assert.equal(stale.body.current, 'r3');

    await new D1GenerationStore(w.db, w.bucket).saveStage({
      runId: 'run-live',
      projectId: project.id,
      baseRevision: 'r3',
      state: 'planning',
    });
    w.clock.now = new Date(Date.now());
    const busy = await w.call(ALICE, 'POST', path, {
      revision: 'r1',
      base: 'r3',
    });
    assert.equal(busy.status, 409);
    assert.match(busy.body.error, /build is still running/);

    w.clock.now = new Date(Date.now() + 31 * 60_000);
    await w.call(ALICE, 'PATCH', `/api/projects/${project.id}`, {
      archived: true,
    });
    const archived = await w.call(ALICE, 'POST', path, {
      revision: 'r1',
      base: 'r3',
    });
    assert.equal(archived.status, 409);
    assert.match(archived.body.error, /archived/);

    const opened = await w.call(ALICE, 'GET', `/api/projects/${project.id}`);
    assert.equal(opened.body.snapshot.revision, 'r3');
    assert.equal(
      await count(
        w.db,
        `SELECT COUNT(*) AS n FROM generation_stages WHERE run_id LIKE 'rollback-%'`,
      ),
      0,
    );
  });

  it('answers a restore to the checkpoint already current as done, writing nothing', async () => {
    const w = world();
    const project = await built(w);
    const again = await w.call(
      ALICE,
      'POST',
      `/api/projects/${project.id}/checkpoints/restore`,
      { revision: 'r3', base: 'r2' },
    );
    assert.equal(again.status, 200);
    assert.equal(again.body.snapshot.revision, 'r3');
    assert.equal(
      await count(
        w.db,
        `SELECT COUNT(*) AS n FROM generation_stages WHERE run_id LIKE 'rollback-%'`,
      ),
      0,
    );
  });

  it('answers 405 for a method the routes do not have', async () => {
    const w = world();
    const project = await built(w);
    const posted = await w.call(
      ALICE,
      'POST',
      `/api/projects/${project.id}/checkpoints`,
      {},
    );
    assert.equal(posted.status, 405);
    const read = await w.call(
      ALICE,
      'GET',
      `/api/projects/${project.id}/checkpoints/restore`,
    );
    assert.equal(read.status, 405);
  });
});

describe('editing files with no build (D190)', () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

  /** A project built once, at r1, with two files. */
  async function built(w: World) {
    const project = await create(w, ALICE);
    const store = new D1GenerationStore(w.db, w.bucket);
    await store.saveStage({
      runId: 'run-edit-1',
      projectId: project.id,
      baseRevision: null,
      state: 'validating',
    });
    const promoted = await store.promote(project.id, 'run-edit-1', null, {
      revision: 'r1',
      files: [
        { path: 'index.html', content: '<div id="root"></div>' },
        { path: 'src/App.tsx', content: 'export default 1;' },
      ],
    });
    assert.ok(promoted.promoted);
    await tick();
    return project;
  }

  const edits = (w: World) =>
    count(
      w.db,
      `SELECT COUNT(*) AS n FROM generation_stages WHERE run_id LIKE 'edit-%'`,
    );

  it('writes over a file in its place, adds one at the end, and deletes one', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    const edited = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [
        { path: 'src/App.tsx', content: 'export default 2;' },
        { path: 'src/new.ts', content: 'export const x = 1;' },
      ],
      delete: ['index.html'],
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const files = [
      { path: 'src/App.tsx', content: 'export default 2;' },
      { path: 'src/new.ts', content: 'export const x = 1;' },
    ];
    // Named by its files, as a build's revision is.
    assert.deepEqual(edited.body.snapshot, {
      revision: revisionFor({ files }),
      files,
    });

    const opened = await w.call(ALICE, 'GET', `/api/projects/${project.id}`);
    assert.deepEqual(opened.body.snapshot, edited.body.snapshot);
    const read = await w.call(ALICE, 'GET', path);
    assert.deepEqual(read.body.snapshot, edited.body.snapshot);
    const history = await w.call(
      ALICE,
      'GET',
      `/api/projects/${project.id}/checkpoints`,
    );
    assert.deepEqual(
      history.body.checkpoints.map((entry: any) => entry.kind),
      ['edit', 'build'],
    );
    assert.match(history.body.checkpoints[0].runId, /^edit-[^:]+$/);
    // Nothing was traced: an edit is not a run.
    assert.equal(
      await count(w.db, `SELECT COUNT(*) AS n FROM generation_run_traces`),
      0,
    );

    // The code it replaced is still a checkpoint, readable and restorable.
    const earlier = await w.call(ALICE, 'GET', `${path}?revision=r1`);
    assert.equal(earlier.status, 200);
    assert.equal(earlier.body.snapshot.files.length, 2);
    const restored = await w.call(
      ALICE,
      'POST',
      `/api/projects/${project.id}/checkpoints/restore`,
      { revision: 'r1', base: edited.body.snapshot.revision },
    );
    assert.equal(restored.status, 200);
  });

  it('refuses an edit past the burst limit and writes nothing', async () => {
    const w = world();
    const project = await built(w);
    w.editLimited.add(ALICE);
    const refused = await w.call(
      ALICE,
      'PUT',
      `/api/projects/${project.id}/files`,
      { base: 'r1', files: [{ path: 'src/App.tsx', content: 'x' }] },
    );
    assert.equal(refused.status, 429);
    assert.match(refused.body.error, /Too many file edits/);
    assert.equal(await edits(w), 0);
  });

  it('answers a dry run with the draft and its base, writing nothing (D212)', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    const before = await w.call(ALICE, 'GET', path);
    const dry = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [{ path: 'src/App.tsx', content: 'x' }],
      dryRun: true,
    });
    assert.equal(dry.status, 200);
    assert.equal(dry.body.dryRun, true);
    assert.equal(dry.body.base.revision, 'r1');
    assert.deepEqual(dry.body.base.files, before.body.snapshot.files);
    assert.match(dry.body.snapshot.revision, /^d[0-9a-f]{32}$/);
    assert.equal(
      dry.body.snapshot.files.find(
        (file: { path: string }) => file.path === 'src/App.tsx',
      ).content,
      'x',
    );
    assert.equal(await edits(w), 0);
    const after = await w.call(ALICE, 'GET', path);
    assert.deepEqual(after.body.snapshot, before.body.snapshot);

    const malformed = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [{ path: 'src/App.tsx', content: 'x' }],
      dryRun: 'yes',
    });
    assert.equal(malformed.status, 400);
    assert.match(malformed.body.error, /"dryRun" must be true or false/);
  });

  it('holds a content file to the schema beside it (D218)', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    const schema = {
      path: 'content/menu.schema.json',
      content: JSON.stringify({
        type: 'object',
        required: ['heading'],
        properties: { heading: { type: 'string', minLength: 1 } },
      }),
    };
    const unfit = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [schema, { path: 'content/menu.json', content: '{"heading":""}' }],
    });
    assert.equal(unfit.status, 422);
    assert.equal(
      unfit.body.error,
      'content/menu.json does not fit content/menu.schema.json: heading cannot be empty.',
    );
    const broken = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [schema, { path: 'content/menu.json', content: '{' }],
    });
    assert.equal(broken.status, 422);
    assert.match(broken.body.error, /content\/menu\.json is not valid JSON/);
    assert.equal(await edits(w), 0);

    const fits = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [
        schema,
        { path: 'content/menu.json', content: '{"heading":"Lunch"}\n' },
      ],
    });
    assert.equal(fits.status, 200, JSON.stringify(fits.body));
  });

  it('writes the module of a Markdown collection, and holds its records (D241)', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    const schema = {
      path: 'src/content/posts.schema.json',
      content: JSON.stringify({
        type: 'array',
        items: {
          type: 'object',
          required: ['slug', 'title'],
          properties: { slug: { type: 'string' }, title: { type: 'string' } },
        },
      }),
    };
    const bad = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [schema, { path: 'src/content/posts/Hi.md', content: 'title: x' }],
    });
    assert.equal(bad.status, 422);
    assert.match(bad.body.error, /src\/content\/posts\/ does not fit/);

    const fits = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [
        schema,
        {
          path: 'src/content/posts/hello.md',
          content: '---\ntitle: "Hello"\n---\n\nHi.\n',
        },
      ],
    });
    assert.equal(fits.status, 200, JSON.stringify(fits.body));
    const module = fits.body.snapshot.files.find(
      (file: { path: string }) => file.path === 'src/content/posts/index.ts',
    );
    assert.match(module?.content ?? '', /"hello": record0/);
    // The module imports the Markdown file, so the edit adds it (Codex
    // review of internal PR 440).
    assert.ok(
      fits.body.snapshot.files.some(
        (file: { path: string }) => file.path === 'src/lib/markdown.tsx',
      ),
    );

    // Deleting a record alone is held to the schema too (Codex review of
    // internal PR 440): here, below its minItems.
    const atLeastOne = {
      ...schema,
      content: JSON.stringify({ ...JSON.parse(schema.content), minItems: 1 }),
    };
    const set = await w.call(ALICE, 'PUT', path, {
      base: fits.body.snapshot.revision,
      files: [atLeastOne],
    });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    const emptied = await w.call(ALICE, 'PUT', path, {
      base: set.body.snapshot.revision,
      delete: ['src/content/posts/hello.md'],
    });
    assert.equal(emptied.status, 422);
    assert.match(emptied.body.error, /needs at least 1/);
  });

  it('reads the accepted code or a checkpoint, and nothing else', async () => {
    const w = world();
    const empty = await create(w, ALICE);
    const none = await w.call(ALICE, 'GET', `/api/projects/${empty.id}/files`);
    assert.equal(none.status, 404);
    assert.match(none.body.error, /no code yet/);

    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    assert.equal(
      (await w.call(ALICE, 'GET', path)).body.snapshot.revision,
      'r1',
    );
    for (const revision of ['r-other', '..%2Fr1']) {
      const unknown = await w.call(
        ALICE,
        'GET',
        `${path}?revision=${revision}`,
      );
      assert.equal(unknown.status, 404, revision);
    }
    assert.equal((await w.call(BOB, 'GET', path)).status, 404);
  });

  it('refuses an edit it cannot apply, writing nothing', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    for (const body of [
      { base: 'r1' },
      { base: 'r1', files: [], delete: [] },
      { files: [{ path: 'a.ts', content: '' }] },
      { base: '../r1', files: [{ path: 'a.ts', content: '' }] },
      { base: 'r1', files: [{ path: '../escape.ts', content: '' }] },
      { base: 'r1', files: [{ path: '/etc/passwd', content: '' }] },
      { base: 'r1', files: [{ path: 'src/./a.ts', content: '' }] },
      { base: 'r1', files: [{ path: 'a.ts' }] },
      { base: 'r1', delete: ['../index.html'] },
      { base: 'r1', delete: ['missing.ts'] },
      { base: 'r1', files: 'a.ts' },
      {
        base: 'r1',
        files: [
          { path: 'a.ts', content: '1' },
          { path: 'a.ts', content: '2' },
        ],
      },
      {
        base: 'r1',
        files: [{ path: 'index.html', content: '' }],
        delete: ['index.html'],
      },
      // Every file gone: no project left to build or preview.
      { base: 'r1', delete: ['index.html', 'src/App.tsx'] },
      [],
    ]) {
      const refused = await w.call(ALICE, 'PUT', path, body);
      assert.equal(refused.status, 400, JSON.stringify(body));
    }
    assert.equal(await edits(w), 0);
    assert.equal(
      (await w.call(ALICE, 'GET', path)).body.snapshot.revision,
      'r1',
    );
  });

  it('holds the project it would leave to the limits a build is held to', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    // One file of its own already (index.html is Vibld's and does not
    // count, D236), so 50 more is 51.
    const many = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: Array.from({ length: 50 }, (_, i) => ({
        path: `src/f${i}.ts`,
        content: '',
      })),
    });
    assert.equal(many.status, 413);
    assert.match(many.body.error, /^After this edit: .*at most 50 files/);
    const large = await w.call(ALICE, 'PUT', path, {
      base: 'r1',
      files: [{ path: 'src/big.ts', content: 'x'.repeat(159_990) }],
    });
    assert.equal(large.status, 413);
    assert.equal(await edits(w), 0);
  });

  it('refuses from a stale base, while a build runs, in an archived project, or with no code', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    const body = (base: string) => ({
      base,
      files: [{ path: 'src/App.tsx', content: 'export default 3;' }],
    });

    const stale = await w.call(ALICE, 'PUT', path, body('r0'));
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'checkpoint-moved');
    assert.equal(stale.body.current, 'r1');

    await new D1GenerationStore(w.db, w.bucket).saveStage({
      runId: 'run-live',
      projectId: project.id,
      baseRevision: 'r1',
      state: 'planning',
    });
    w.clock.now = new Date(Date.now());
    const busy = await w.call(ALICE, 'PUT', path, body('r1'));
    assert.equal(busy.status, 409);
    assert.match(busy.body.error, /build is still running/);

    w.statuses.set('run-live', 'errored');
    await w.call(ALICE, 'PATCH', `/api/projects/${project.id}`, {
      archived: true,
    });
    const archived = await w.call(ALICE, 'PUT', path, body('r1'));
    assert.equal(archived.status, 409);
    assert.match(archived.body.error, /archived/);

    const empty = await create(w, ALICE);
    const nothing = await w.call(
      ALICE,
      'PUT',
      `/api/projects/${empty.id}/files`,
      body('r1'),
    );
    assert.equal(nothing.status, 409);
    assert.match(nothing.body.error, /no code yet/);
    assert.equal(await edits(w), 0);
  });

  it('answers an edit that changes nothing as done, writing nothing', async () => {
    const w = world();
    const project = await built(w);
    const same = await w.call(
      ALICE,
      'PUT',
      `/api/projects/${project.id}/files`,
      {
        base: 'r1',
        files: [{ path: 'src/App.tsx', content: 'export default 1;' }],
      },
    );
    assert.equal(same.status, 200);
    assert.equal(same.body.snapshot.revision, 'r1');
    assert.equal(await edits(w), 0);
  });

  it("answers 404 on somebody else's project, 403 cross-site, and 405 otherwise", async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    const body = {
      base: 'r1',
      files: [{ path: 'src/App.tsx', content: 'export default 4;' }],
    };
    assert.equal((await w.call(BOB, 'PUT', path, body)).status, 404);
    assert.equal(
      (
        await w.call(ALICE, 'PUT', path, body, {
          origin: 'https://evil.example',
        })
      ).status,
      403,
    );
    assert.equal((await w.call(ALICE, 'POST', path, body)).status, 405);
    assert.equal(await edits(w), 0);
  });

  it('lets one of two edits from the same base through', async () => {
    const w = world();
    const project = await built(w);
    const path = `/api/projects/${project.id}/files`;
    const [one, two] = await Promise.all(
      ['a', 'b'].map((name) =>
        w.call(ALICE, 'PUT', path, {
          base: 'r1',
          files: [{ path: `src/${name}.ts`, content: name }],
        }),
      ),
    );
    assert.deepEqual([one!.status, two!.status].sort(), [200, 409]);
    assert.equal(await edits(w), 1);
  });
});

describe("a project's publish history (D219)", () => {
  it('lists what went out, newest first, and which of it can go out again', async () => {
    const w = world();
    const project = await create(w, ALICE);
    await build(w, project.id, 'r1');
    await build(w, project.id, 'r2');
    const now = new Date('2026-10-11T12:00:00.000Z');
    await recordPublish(w.db, {
      projectId: project.id,
      slug: 'bakery',
      revision: 'r1',
      generation: null,
      now,
    });
    await recordPublish(w.db, {
      projectId: project.id,
      slug: 'bakery',
      revision: 'r2',
      generation: 'g2',
      now,
    });
    // A checkpoint the history no longer holds stays on the record.
    await recordPublish(w.db, {
      projectId: project.id,
      slug: 'bakery',
      revision: 'r0',
      generation: null,
      now,
    });

    // The site serves r2's publish. The newest row (r0) is not what is
    // up, so it is not the one called live (D219).
    await w.db
      .prepare(
        `INSERT INTO published_projects
           (slug, project_id, user_id, created_at, updated_at, generation)
         VALUES ('bakery', ?1, ?2, ?3, ?3, 'g2')`,
      )
      .bind(project.id, ALICE, now.toISOString())
      .run();

    const listed = await w.call(
      ALICE,
      'GET',
      `/api/projects/${project.id}/publishes`,
    );
    assert.equal(listed.status, 200, JSON.stringify(listed.body));
    assert.deepEqual(
      listed.body.publishes.map((entry: any) => [
        entry.revision,
        entry.available,
        entry.live,
      ]),
      [
        ['r0', false, false],
        ['r2', true, true],
        ['r1', true, false],
      ],
    );
    assert.equal('generation' in listed.body.publishes[0], false);
    assert.equal(listed.body.publishes[0].slug, 'bakery');
    assert.equal(listed.body.publishes[0].publishedAt, now.toISOString());
    // Where the site is, for a builder that lost a publish's reply (D239).
    assert.equal(
      listed.body.publishes[0].url,
      'https://bakery.vibld-preview.dev/',
    );
  });

  it("answers 404 on somebody else's project, and forgets it with the project", async () => {
    const w = world();
    const project = await create(w, ALICE);
    await recordPublish(w.db, {
      projectId: project.id,
      slug: 'bakery',
      revision: 'r1',
      generation: null,
      now: new Date(),
    });
    const peeked = await w.call(
      BOB,
      'GET',
      `/api/projects/${project.id}/publishes`,
    );
    assert.equal(peeked.status, 404);

    const deleted = await w.call(
      ALICE,
      'DELETE',
      `/api/projects/${project.id}`,
    );
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.equal(
      await count(
        w.db,
        'SELECT COUNT(*) AS n FROM site_publishes WHERE project_id = ?',
        project.id,
      ),
      0,
    );
  });
});
