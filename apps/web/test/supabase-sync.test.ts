import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  entrypointFor,
  functionsOf,
  handleSupabaseSync,
  historyProblem,
  migrationBatch,
  migrationsOf,
  needsNoTransaction,
  projectRefOf,
  removeSupabaseSecret,
  splitStatements,
  syncSupabase,
  verifyJwtFor,
} from '../worker/supabase-sync.ts';
import { handleProjectKeys } from '../worker/project-keys.ts';
import type { ProjectKeysEnv } from '../worker/project-keys.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * Bringing the owner's own Supabase project up to date (D232, D234, D193):
 * secrets set, new migrations run with the CLI's own record, tables
 * without row level security reported, functions deployed, against a fake
 * Management API.
 */

const REF = 'abcdefghijklmnopqrst';
const URL_KEY = {
  name: 'VITE_SUPABASE_URL',
  value: `https://${REF}.supabase.co`,
};
const TOKEN = { name: 'SUPABASE_ACCESS_TOKEN', value: 'sbp_token1234' };
const STRIPE = { name: 'STRIPE_SECRET_KEY', value: 'sk_live_abcd' };
const MAPS = { name: 'VITE_MAPS_KEY', value: 'pk_maps' };

const FILES = [
  { path: 'src/App.tsx', content: 'x' },
  {
    path: 'supabase/migrations/20261021000002_add_notes.sql',
    content: 'alter table todos add column note text;',
  },
  {
    path: 'supabase/migrations/20261021000001_create_todos.sql',
    content:
      'create table todos (id bigint primary key);\nalter table todos enable row level security;',
  },
  { path: 'supabase/migrations/README.md', content: 'not a migration' },
  {
    path: 'supabase/functions/checkout/index.ts',
    content: "import { cors } from '../_shared/cors.ts';",
  },
  { path: 'supabase/functions/checkout/prices.ts', content: 'export {}' },
  {
    path: 'supabase/functions/stripe-webhook/index.ts',
    content: 'Deno.serve(() => new Response())',
  },
  {
    path: 'supabase/functions/_shared/cors.ts',
    content: 'export const cors = {}',
  },
  {
    path: 'supabase/config.toml',
    content:
      '[functions.checkout]\nverify_jwt = true\n\n[functions.stripe-webhook] # a webhook\nverify_jwt = false\n',
  },
];

interface Seen {
  method: string;
  path: string;
  authorization: string | null;
  body: unknown;
}

/** A Management API that answers each path as told, and records each call. */
function fakeSupabase(
  answer: (seen: Seen) => { status?: number; body?: unknown } = () => ({}),
) {
  const seen: Seen[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body;
    const call: Seen = {
      method: init?.method ?? 'GET',
      path: `${url.pathname}${url.search}`,
      authorization: new Headers(init?.headers).get('authorization'),
      body:
        body instanceof FormData
          ? body
          : typeof body === 'string'
            ? JSON.parse(body)
            : body,
    };
    seen.push(call);
    const reply = answer(call);
    return new Response(JSON.stringify(reply.body ?? []), {
      status: reply.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return { seen, fetcher };
}

const base = `/v1/projects/${REF}`;
const queryOf = (call: Seen) => (call.body as { query: string }).query;

describe('reading the supabase folder', () => {
  it('finds the project ref only in a project address', () => {
    assert.equal(projectRefOf(`https://${REF}.supabase.co`), REF);
    assert.equal(projectRefOf(`https://${REF}.supabase.co/`), REF);
    for (const url of [
      undefined,
      '',
      `http://${REF}.supabase.co`,
      `https://${REF}.supabase.co.evil.com`,
      'https://short.supabase.co',
      `https://${REF}.supabase.co/rest/v1`,
    ]) {
      assert.equal(projectRefOf(url), null, String(url));
    }
  });

  it('orders migrations by name and skips files that are not one', () => {
    assert.deepEqual(
      migrationsOf(FILES).map((m) => [m.version, m.name, m.file]),
      [
        ['20261021000001', 'create_todos', '20261021000001_create_todos.sql'],
        ['20261021000002', 'add_notes', '20261021000002_add_notes.sql'],
      ],
    );
  });

  it('gives each function its own files and the shared ones', () => {
    assert.deepEqual(
      functionsOf(FILES).map((fn) => ({
        name: fn.name,
        verifyJwt: fn.verifyJwt,
        paths: fn.files.map((file) => file.path),
      })),
      [
        {
          name: 'checkout',
          verifyJwt: true,
          paths: ['checkout/index.ts', 'checkout/prices.ts', '_shared/cors.ts'],
        },
        {
          name: 'stripe-webhook',
          verifyJwt: false,
          paths: ['stripe-webhook/index.ts', '_shared/cors.ts'],
        },
      ],
    );
  });

  it('takes an entrypoint from config.toml, and flags a function without one', () => {
    const config = {
      path: 'supabase/config.toml',
      content: '[functions.hello]\nentrypoint = "./functions/hello/main.js"\n',
    };
    assert.equal(
      entrypointFor(config.content, 'hello'),
      'supabase/functions/hello/main.js',
    );
    assert.equal(
      entrypointFor('', 'hello'),
      'supabase/functions/hello/index.ts',
    );
    const [hello, lost] = functionsOf([
      config,
      { path: 'supabase/functions/hello/main.js', content: '' },
      { path: 'supabase/functions/lost/helper.ts', content: '' },
    ]);
    assert.equal(hello!.entrypoint, 'hello/main.js');
    assert.equal(hello!.problem, undefined);
    assert.match(
      String(lost!.problem),
      /lost has no supabase\/functions\/lost\/index\.ts/,
    );
  });

  it('stops before changing Supabase when a function has no entry point', async () => {
    const { seen, fetcher } = fakeSupabase();
    const report = await syncSupabase(
      [...FILES, { path: 'supabase/functions/lost/helper.ts', content: '' }],
      [URL_KEY, TOKEN, STRIPE],
      fetcher,
    );
    assert.equal(report.ok, false);
    assert.match(String(report.error), /lost has no/);
    assert.equal(seen.length, 0);
  });

  it('checks the JWT unless config.toml turns it off for that function', () => {
    assert.equal(verifyJwtFor('', 'a'), true);
    assert.equal(verifyJwtFor('[functions.a]\nverify_jwt = false', 'a'), false);
    assert.equal(verifyJwtFor('[functions."a"]\nverify_jwt=false', 'a'), false);
    assert.equal(verifyJwtFor('[functions.b]\nverify_jwt = false', 'a'), true);
    assert.equal(
      verifyJwtFor('[functions.a]\n# verify_jwt = false\n', 'a'),
      true,
    );
    assert.equal(
      verifyJwtFor('[functions.a]\n[functions.b]\nverify_jwt = false', 'a'),
      true,
    );
  });

  it('runs a migration and its record together, quoted so nothing breaks out', () => {
    const [plain, ...rest] = migrationBatch({
      version: '1',
      name: 'a',
      sql: 'create table t (id int)\n-- no semicolon, then a comment',
    });
    assert.deepEqual(rest, []);
    assert.match(plain!, /^begin;\n/);
    assert.match(plain!, /\n;\ninsert into supabase_migrations/);
    assert.match(plain!, /array\[\$vibld\$create table t/);
    assert.match(plain!, /\ncommit;$/);
    const [tricky] = migrationBatch({
      version: '2',
      name: 'b',
      sql: "select '$vibld$'; select $vibld0$x$vibld0$;",
    });
    assert.match(tricky!, /array\[\$vibld1\$select/);
    assert.match(tricky!, /\$vibld1\$\]\);/);
  });

  it('runs a migration that cannot be in a transaction alone, then its record', () => {
    for (const sql of [
      'create index concurrently todos_owner on todos (owner);',
      'CREATE UNIQUE INDEX CONCURRENTLY a ON t (b);',
      "-- no-transaction\nalter type mood add value 'ok';",
      "-- pg-delta: transaction=false\nalter type mood add value 'ok';",
    ]) {
      const queries = migrationBatch({ version: '3', name: 'c', sql });
      assert.equal(queries.length, 2, sql);
      assert.doesNotMatch(queries[0]!, /begin;/);
      assert.match(queries[1]!, /^insert into supabase_migrations/);
    }
  });

  it('runs each statement of a migration without a transaction on its own', () => {
    const queries = migrationBatch({
      version: '4',
      name: 'd',
      sql: 'create index concurrently a on t (b);\n-- done; next\ncreate index concurrently c on t (d);\n',
    });
    assert.equal(queries.length, 3);
    assert.equal(queries[0], 'create index concurrently a on t (b)');
    assert.equal(
      queries[1],
      '-- done; next\ncreate index concurrently c on t (d)',
    );
    assert.match(queries[2]!, /^insert into supabase_migrations/);
  });

  it('reads the no-transaction signs from the statements, not comments or strings', () => {
    assert.equal(
      needsNoTransaction(
        '-- adds an index\n/* note */ create index concurrently a on t (b);',
      ),
      true,
    );
    for (const sql of [
      'create table t (id int);\n-- later: create index concurrently a on t (id);',
      "create function f() returns text as $$ select 'create index concurrently' $$ language sql;",
      "select 'create unique index concurrently x';",
      'create table t (id int);\n-- no-transaction',
      '/* outer /* inner */ create index concurrently fake on t (b); */ create table t (id int);',
    ]) {
      assert.equal(needsNoTransaction(sql), false, sql);
      assert.match(
        migrationBatch({ version: '5', name: 'e', sql })[0]!,
        /^begin;/,
      );
    }
  });

  it('splits statements only at top-level semicolons', () => {
    assert.deepEqual(
      splitStatements(
        [
          "select 'a;b', \"c;d\", E'e\\';f';",
          'create function f() returns int as $body$ select 1; $body$ language sql;',
          'select $$x;y$$ /* z; /* nested; */ w; */;',
          '-- only a comment;',
          'select 1',
        ].join('\n'),
      ),
      [
        "select 'a;b', \"c;d\", E'e\\';f'",
        'create function f() returns int as $body$ select 1; $body$ language sql',
        'select $$x;y$$ /* z; /* nested; */ w; */',
        '-- only a comment;\nselect 1',
      ],
    );
  });

  it('refuses a migration history that differs from the database', () => {
    const local = [{ version: '1' }, { version: '2' }, { version: '3' }];
    assert.equal(historyProblem(local, new Set()), null);
    assert.equal(historyProblem(local, new Set(['1', '2'])), null);
    assert.match(
      String(historyProblem(local, new Set(['1', '9']))),
      /does not have \(9\)/,
    );
    assert.match(
      String(historyProblem(local, new Set(['1', '3']))),
      /Migrations 2 are older than ones Supabase has already run/,
    );
  });
});

describe('syncing to Supabase', () => {
  it('asks for the address and the token before calling anything', async () => {
    const { seen, fetcher } = fakeSupabase();
    const noToken = await syncSupabase(FILES, [URL_KEY, STRIPE], fetcher);
    assert.equal(noToken.ok, false);
    assert.match(String(noToken.error), /SUPABASE_ACCESS_TOKEN/);
    const noUrl = await syncSupabase(FILES, [TOKEN], fetcher);
    assert.match(String(noUrl.error), /VITE_SUPABASE_URL/);
    const badUrl = await syncSupabase(
      FILES,
      [{ name: 'VITE_SUPABASE_URL', value: 'https://example.com' }, TOKEN],
      fetcher,
    );
    assert.match(String(badUrl.error), /project's address/);
    assert.equal(badUrl.ref, undefined);
    assert.equal(seen.length, 0);
  });

  it('sets only secrets, runs new migrations, reports open tables and deploys', async () => {
    const { seen, fetcher } = fakeSupabase((call) => {
      if (call.path !== `${base}/database/query`) return {};
      const query = queryOf(call);
      if (query.includes('select version from')) {
        return { body: [{ version: '20261021000001' }] };
      }
      if (query.includes('not rowsecurity')) {
        return { body: [{ tablename: 'notes' }] };
      }
      return {};
    });
    const report = await syncSupabase(
      FILES,
      [URL_KEY, TOKEN, STRIPE, MAPS],
      fetcher,
    );
    assert.deepEqual(report, {
      ok: true,
      ref: REF,
      secrets: 1,
      migrations: ['20261021000002_add_notes.sql'],
      unprotectedTables: ['notes'],
      functions: ['checkout', 'stripe-webhook'],
    });
    assert.ok(
      seen.every((call) => call.authorization === `Bearer ${TOKEN.value}`),
    );
    assert.deepEqual(
      seen.map((call) => `${call.method} ${call.path}`),
      [
        `POST ${base}/secrets`,
        `POST ${base}/database/query`,
        `POST ${base}/database/query`,
        `POST ${base}/database/query`,
        `POST ${base}/functions/deploy?slug=checkout`,
        `POST ${base}/functions/deploy?slug=stripe-webhook`,
      ],
    );
    // Only the secret: never a browser key, never the token itself.
    assert.deepEqual(seen[0]!.body, [
      { name: 'STRIPE_SECRET_KEY', value: 'sk_live_abcd' },
    ]);
    // A history table from an older CLI gains the columns the record needs.
    assert.match(
      queryOf(seen[1]!),
      /add column if not exists statements text\[\];\n.*add column if not exists name text;/,
    );
    assert.match(queryOf(seen[2]!), /alter table todos add column note text/);
    assert.match(queryOf(seen[2]!), /values \('20261021000002', 'add_notes'/);

    const form = seen[5]!.body as FormData;
    assert.deepEqual(JSON.parse(String(form.get('metadata'))), {
      name: 'stripe-webhook',
      entrypoint_path: 'stripe-webhook/index.ts',
      verify_jwt: false,
    });
    assert.deepEqual(
      form.getAll('file').map((file) => (file as File).name),
      ['stripe-webhook/index.ts', '_shared/cors.ts'],
    );
  });

  it('stops at the first step Supabase refuses, and says why', async () => {
    const refused = fakeSupabase(() => ({ status: 401 }));
    const report = await syncSupabase(
      FILES,
      [URL_KEY, TOKEN, STRIPE],
      refused.fetcher,
    );
    assert.equal(report.ok, false);
    assert.equal(report.ref, REF);
    assert.match(String(report.error), /did not accept the access token/);
    assert.equal(refused.seen.length, 1);

    const broken = fakeSupabase((call) =>
      call.path === `${base}/database/query` &&
      queryOf(call).includes('add column note')
        ? { status: 400, body: { message: 'column "note" already exists' } }
        : {},
    );
    const failed = await syncSupabase(FILES, [URL_KEY, TOKEN], broken.fetcher);
    assert.equal(failed.ok, false);
    assert.deepEqual(failed.migrations, ['20261021000001_create_todos.sql']);
    assert.equal(
      failed.error,
      'The migration 20261021000002_add_notes.sql failed: column "note" already exists.',
    );
    assert.deepEqual(failed.functions, []);
  });

  it('runs nothing when the database has migrations the project does not', async () => {
    const { seen, fetcher } = fakeSupabase((call) =>
      call.path === `${base}/database/query` &&
      queryOf(call).includes('select version from')
        ? {
            body: [
              { version: '20261021000001' },
              { version: '20261022000000' },
            ],
          }
        : {},
    );
    const report = await syncSupabase(FILES, [URL_KEY, TOKEN], fetcher);
    assert.equal(report.ok, false);
    assert.match(String(report.error), /does not have \(20261022000000\)/);
    assert.deepEqual(report.migrations, []);
    assert.equal(seen.length, 1);
  });

  it('reads CLI-generated names, and stops on a migration it cannot read', async () => {
    assert.deepEqual(
      migrationsOf([
        {
          path: 'supabase/migrations/20261021000003_add-status_1.sql',
          content: '',
        },
      ]).map((m) => m.name),
      ['add-status_1'],
    );
    const { seen, fetcher } = fakeSupabase();
    const report = await syncSupabase(
      [...FILES, { path: "supabase/migrations/2026 o'clock.sql", content: '' }],
      [URL_KEY, TOKEN],
      fetcher,
    );
    assert.equal(report.ok, false);
    assert.match(String(report.error), /2026 o'clock\.sql\. Rename them/);
    assert.equal(seen.length, 0);
  });

  it('stops before changing Supabase when two migrations share a timestamp', async () => {
    const { seen, fetcher } = fakeSupabase();
    const report = await syncSupabase(
      [
        ...FILES,
        { path: 'supabase/migrations/20261021000001_again.sql', content: '' },
      ],
      [URL_KEY, TOKEN, STRIPE],
      fetcher,
    );
    assert.equal(report.ok, false);
    assert.match(String(report.error), /timestamp 20261021000001\./);
    assert.equal(seen.length, 0);
  });

  it('reports a network failure without what it was carrying', async () => {
    const report = await syncSupabase(
      FILES,
      [URL_KEY, TOKEN, STRIPE],
      (async () => {
        throw new Error(`boom ${STRIPE.value}`);
      }) as typeof fetch,
    );
    assert.equal(
      report.error,
      'Supabase could not be reached. Try again shortly.',
    );
  });

  it('takes a removed secret out of Supabase where it is connected', async () => {
    const { seen, fetcher } = fakeSupabase();
    assert.equal(
      await removeSupabaseSecret(
        [URL_KEY, TOKEN],
        'STRIPE_SECRET_KEY',
        fetcher,
      ),
      null,
    );
    assert.deepEqual(
      seen.map((call) => [call.method, call.path, call.body]),
      [['DELETE', `${base}/secrets`, ['STRIPE_SECRET_KEY']]],
    );
    assert.equal(
      await removeSupabaseSecret([TOKEN], 'STRIPE_SECRET_KEY', fetcher),
      null,
    );
    assert.equal(seen.length, 1);
    assert.match(
      String(
        await removeSupabaseSecret(
          [URL_KEY, TOKEN],
          'STRIPE_SECRET_KEY',
          fakeSupabase(() => ({ status: 401 })).fetcher,
        ),
      ),
      /did not accept the access token/,
    );
  });
});

describe('the sync route', () => {
  const ORIGIN = 'https://app.example.com';
  const SECRET = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));

  async function world(
    files: typeof FILES | null | 'none' = FILES,
    answer?: Parameters<typeof fakeSupabase>[0],
  ) {
    const db = new SqliteD1Database(schemaSql());
    await db
      .prepare(
        `INSERT INTO projects
           (id, user_id, name, created_at, updated_at, last_opened_at)
         VALUES ('p1', 'alice', 'P', 'now', 'now', 'now')`,
      )
      .run();
    const env: ProjectKeysEnv = {
      DB: db as unknown as D1Database,
      VIBLD_KEY_ENCRYPTION_KEY: SECRET,
    };
    const supabase = fakeSupabase(answer);
    const principal = async () =>
      ({ denied: null, principal: { userId: 'alice' } }) as PrincipalGranted;
    const setKey = (key: { name: string; value: string }) =>
      handleProjectKeys(
        new Request(`${ORIGIN}/api/projects/p1/keys`, {
          method: 'POST',
          headers: { origin: ORIGIN, 'content-type': 'application/json' },
          body: JSON.stringify(key),
        }),
        env,
        { resolvePrincipal: principal, fetch: supabase.fetcher },
      );
    const removeKey = (name: string) =>
      handleProjectKeys(
        new Request(`${ORIGIN}/api/projects/p1/keys?name=${name}`, {
          method: 'DELETE',
          headers: { origin: ORIGIN },
        }),
        env,
        { resolvePrincipal: principal, fetch: supabase.fetcher },
      );
    const sync = (
      path = '/api/projects/p1/supabase/sync',
      init: RequestInit = {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json' },
        body: '{}',
      },
    ) =>
      handleSupabaseSync(new Request(`${ORIGIN}${path}`, init), env, {
        resolvePrincipal: principal,
        projectFiles: async (userId, projectId) =>
          userId === 'alice' && projectId === 'p1' ? files : null,
        fetch: supabase.fetcher,
      });
    return { supabase, setKey, removeKey, sync };
  }

  it('syncs with the stored keys and answers with the report', async () => {
    const { supabase, setKey, sync } = await world();
    for (const key of [URL_KEY, TOKEN, STRIPE]) {
      assert.equal((await setKey(key)).status, 200);
    }
    const response = await sync();
    assert.equal(response.status, 200);
    const report = (await response.json()) as Record<string, unknown>;
    assert.equal(report.ok, true);
    assert.equal(report.secrets, 1);
    assert.ok(supabase.seen.some((call) => call.path === `${base}/secrets`));
    assert.doesNotMatch(JSON.stringify(report), /sk_live|sbp_/);
  });

  it('answers 409 until it is connected, and 502 when Supabase refuses', async () => {
    const unconnected = await world();
    assert.equal((await unconnected.sync()).status, 409);

    const refusing = await world(FILES, (call) =>
      call.path.endsWith('/secrets') ? {} : { status: 403 },
    );
    for (const key of [URL_KEY, TOKEN]) await refusing.setKey(key);
    const refused = await refusing.sync();
    assert.equal(refused.status, 502);
    assert.match(
      String(((await refused.json()) as { error: string }).error),
      /cannot reach this Supabase project/,
    );
  });

  it('answers 503 where keys are not set up on the deployment', async () => {
    const response = await handleSupabaseSync(
      new Request(`${ORIGIN}/api/projects/p1/supabase/sync`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json' },
        body: '{}',
      }),
      {},
      {
        resolvePrincipal: async () =>
          ({
            denied: null,
            principal: { userId: 'alice' },
          }) as PrincipalGranted,
        projectFiles: async () => FILES,
        fetch: fakeSupabase().fetcher,
      },
    );
    assert.equal(response.status, 503);
  });

  it('refuses another method, a cross-site request, and a project not theirs', async () => {
    const { sync } = await world();
    assert.equal(
      (await sync(undefined, { method: 'GET', headers: { origin: ORIGIN } }))
        .status,
      405,
    );
    assert.equal(
      (
        await sync(undefined, {
          method: 'POST',
          headers: {
            origin: 'https://evil.example',
            'content-type': 'application/json',
          },
          body: '{}',
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await sync('/api/projects/p2/supabase/sync', {
          method: 'POST',
          headers: { origin: ORIGIN, 'content-type': 'application/json' },
          body: '{}',
        })
      ).status,
      404,
    );
    const empty = await world('none');
    assert.equal((await empty.sync()).status, 409);
  });

  it('removes a deleted secret from Supabase too, but not a browser key', async () => {
    const { supabase, setKey, removeKey } = await world();
    for (const key of [URL_KEY, TOKEN, STRIPE, MAPS]) await setKey(key);
    assert.equal((await removeKey('VITE_MAPS_KEY')).status, 200);
    assert.equal(supabase.seen.length, 0);
    assert.equal((await removeKey('STRIPE_SECRET_KEY')).status, 200);
    assert.deepEqual(
      supabase.seen.map((call) => [call.method, call.path, call.body]),
      [['DELETE', `${base}/secrets`, ['STRIPE_SECRET_KEY']]],
    );
  });

  it('keeps a secret Supabase would not remove, so removing it can be retried', async () => {
    const { setKey, removeKey } = await world(FILES, () => ({ status: 503 }));
    for (const key of [URL_KEY, TOKEN, STRIPE]) await setKey(key);
    const refused = await removeKey('STRIPE_SECRET_KEY');
    assert.equal(refused.status, 502);
    assert.match(
      String(((await refused.json()) as { error: string }).error),
      /kept here/,
    );
    // Still there: a second try reaches Supabase again.
    assert.equal((await removeKey('STRIPE_SECRET_KEY')).status, 502);
  });
});
