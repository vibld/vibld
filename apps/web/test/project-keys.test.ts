import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { KEYS_FILE_PATH, MAX_PROJECT_KEYS } from '@vibld/core';

import {
  filesWithKeys,
  handleProjectKeys,
  projectKeysFor,
} from '../worker/project-keys.ts';
import type { ProjectKeysEnv } from '../worker/project-keys.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * A project's keys (D193), on this Worker's side: only the owner reads or
 * changes them, nothing answers with a value, the value is stored only
 * encrypted, and the sandbox gets them as `.env.local`.
 */

const ORIGIN = 'https://app.example.com';
const SECRET = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const MAPS = 'pk.live-maps_1234';

async function world(secret: string | null = SECRET) {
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
  const env: ProjectKeysEnv = {
    DB: db as unknown as D1Database,
    ...(secret === null ? {} : { VIBLD_KEY_ENCRYPTION_KEY: secret }),
  };
  const call = async (
    user: string,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    const response = await handleProjectKeys(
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
        now: () => new Date('2026-10-19T12:00:00.000Z'),
      },
    );
    return {
      status: response.status,
      body: (await response.json()) as Record<string, any>,
    };
  };
  return { db, env, call };
}

describe('project keys (D193)', () => {
  it('stores a key encrypted and answers with its name and last four only', async () => {
    const { db, call } = await world();
    const set = await call('alice', 'POST', '/api/projects/p1/keys', {
      name: 'VITE_MAPS_KEY',
      value: MAPS,
    });
    assert.equal(set.status, 200);
    assert.deepEqual(set.body, {
      key: {
        name: 'VITE_MAPS_KEY',
        last4: '1234',
        updatedAt: '2026-10-19T12:00:00.000Z',
      },
    });
    const listed = await call('alice', 'GET', '/api/projects/p1/keys');
    assert.deepEqual(listed.body, {
      available: true,
      keys: [set.body.key],
      supabaseConnect: false,
    });

    const row = await db
      .prepare(`SELECT * FROM project_keys`)
      .first<Record<string, string>>();
    assert.ok(row);
    assert.ok(!JSON.stringify(row).includes(MAPS));
    assert.doesNotMatch(JSON.stringify(listed.body), /live-maps/);
  });

  it('gives the sandbox the values, and only for the owner', async () => {
    const { env, call } = await world();
    await call('alice', 'POST', '/api/projects/p1/keys', {
      name: 'VITE_MAPS_KEY',
      value: MAPS,
    });
    assert.deepEqual(await projectKeysFor(env, 'alice', 'p1'), [
      { name: 'VITE_MAPS_KEY', value: MAPS },
    ]);
    assert.deepEqual(await projectKeysFor(env, 'bob', 'p1'), []);
    // Sealed to its project: the same row read as another project's is
    // not opened.
    assert.deepEqual(await projectKeysFor(env, 'alice', 'p2'), []);

    const files = [
      { path: 'src/App.tsx', content: 'x' },
      { path: KEYS_FILE_PATH, content: 'VITE_MAPS_KEY=from-the-model\n' },
    ];
    assert.deepEqual(await filesWithKeys(env, 'alice', 'p1', files), [
      { path: 'src/App.tsx', content: 'x' },
      { path: KEYS_FILE_PATH, content: `VITE_MAPS_KEY=${MAPS}\n` },
    ]);
    // Somebody else's project: none of its keys, and no keys file. None
    // named: the files as they came.
    assert.deepEqual(await filesWithKeys(env, 'bob', 'p1', files), [
      { path: 'src/App.tsx', content: 'x' },
    ]);
    assert.deepEqual(await filesWithKeys(env, 'alice', null, files), files);
  });

  it("drops the project's own keys file where its keys cannot be read", async () => {
    const env: ProjectKeysEnv = {
      DB: {
        prepare: () => {
          throw new Error('D1 is unwell');
        },
      } as unknown as D1Database,
      VIBLD_KEY_ENCRYPTION_KEY: SECRET,
    };
    assert.deepEqual(
      await filesWithKeys(env, 'alice', 'p1', [
        { path: 'src/App.tsx', content: 'x' },
        { path: KEYS_FILE_PATH, content: 'VITE_MAPS_KEY=removed\n' },
      ]),
      [{ path: 'src/App.tsx', content: 'x' }],
    );
  });

  it("answers 404 for a project that is not the caller's", async () => {
    const { call } = await world();
    for (const [method, path, body] of [
      ['GET', '/api/projects/bobs/keys', undefined],
      [
        'POST',
        '/api/projects/bobs/keys',
        { name: 'VITE_MAPS_KEY', value: MAPS },
      ],
      ['DELETE', '/api/projects/bobs/keys?name=VITE_MAPS_KEY', undefined],
      ['GET', '/api/projects/nope/keys', undefined],
    ] as const) {
      assert.equal((await call('alice', method, path, body)).status, 404);
    }
  });

  it('refuses names no key may have and values that would break the file', async () => {
    const { env, call } = await world();
    for (const name of ['SUPABASE_URL', 'VITE_', 'vite_x', 'VITE_A-B']) {
      const answer = await call('alice', 'POST', '/api/projects/p1/keys', {
        name,
        value: MAPS,
      });
      assert.equal(answer.status, 400, name);
    }
    for (const value of ['', 'a b', 'a"b', 'a#b', '$HOME', 'a\nVITE_X=1']) {
      const answer = await call('alice', 'POST', '/api/projects/p1/keys', {
        name: 'VITE_MAPS_KEY',
        value,
      });
      assert.equal(answer.status, 400, JSON.stringify(value));
    }
    // A secret goes to Supabase as it is, so it may be any text.
    const credentials = '{"type": "service_account", "key": "a#b$c\\nd"}';
    const secret = await call('alice', 'POST', '/api/projects/p1/keys', {
      name: 'GOOGLE_CREDENTIALS',
      value: credentials,
    });
    assert.equal(secret.status, 200);
    assert.deepEqual(await projectKeysFor(env, 'alice', 'p1'), [
      { name: 'GOOGLE_CREDENTIALS', value: credentials },
    ]);
  });

  it('replaces a key, removes one, and holds a project to its limit', async () => {
    const { call } = await world();
    for (let i = 0; i < MAX_PROJECT_KEYS; i += 1) {
      const answer = await call('alice', 'POST', '/api/projects/p1/keys', {
        name: `VITE_KEY_${i}`,
        value: `value-${i}`,
      });
      assert.equal(answer.status, 200);
    }
    const over = await call('alice', 'POST', '/api/projects/p1/keys', {
      name: 'VITE_ONE_MORE',
      value: 'v',
    });
    assert.equal(over.status, 409);
    const replaced = await call('alice', 'POST', '/api/projects/p1/keys', {
      name: 'VITE_KEY_0',
      value: 'replaced-9999',
    });
    assert.equal(replaced.body.key.last4, '9999');
    const removed = await call(
      'alice',
      'DELETE',
      '/api/projects/p1/keys?name=VITE_KEY_0',
    );
    assert.equal(removed.status, 200);
    const listed = await call('alice', 'GET', '/api/projects/p1/keys');
    assert.equal(listed.body.keys.length, MAX_PROJECT_KEYS - 1);
    assert.ok(
      !listed.body.keys.some(
        (key: { name: string }) => key.name === 'VITE_KEY_0',
      ),
    );
  });

  it('refuses a cross-site write', async () => {
    const { env } = await world();
    const response = await handleProjectKeys(
      new Request(`${ORIGIN}/api/projects/p1/keys`, {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ name: 'VITE_MAPS_KEY', value: MAPS }),
      }),
      env,
      {
        resolvePrincipal: async () =>
          ({
            denied: null,
            principal: { userId: 'alice' },
          }) as PrincipalGranted,
      },
    );
    assert.equal(response.status, 403);
  });

  it('stores nothing where the deployment has no encryption key, and says so', async () => {
    const { call, env } = await world(null);
    const listed = await call('alice', 'GET', '/api/projects/p1/keys');
    assert.deepEqual(listed.body, {
      available: false,
      keys: [],
      supabaseConnect: false,
    });
    const set = await call('alice', 'POST', '/api/projects/p1/keys', {
      name: 'VITE_MAPS_KEY',
      value: MAPS,
    });
    assert.equal(set.status, 503);
    assert.deepEqual(await projectKeysFor(env, 'alice', 'p1'), []);
  });
});
