import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isGated } from '../worker/access-gate.ts';
import { handleProjectKeys } from '../worker/project-keys.ts';
import type { ProjectKeysEnv } from '../worker/project-keys.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import {
  anonKeyOf,
  handleSupabaseCallback,
  handleSupabaseConnect,
  signConnectState,
  verifyConnectState,
} from '../worker/supabase-connect.ts';
import { handleSupabaseSync } from '../worker/supabase-sync.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';
import { schemaSql } from './fakes/schema.ts';

/**
 * Connect Supabase (D193, "Token, then button"): the owner signs in to
 * Supabase, the grant is kept sealed as SUPABASE_REFRESH_TOKEN, choosing a
 * project sets its URL and anon key, and a sync makes its access token from
 * the grant, against a fake Supabase.
 */

const ORIGIN = 'https://app.example.com';
const SECRET = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const CREDENTIALS = { clientId: 'client-1', clientSecret: 'shh-secret' };
const REF = 'abcdefghijklmnopqrst';
const T0 = Date.parse('2026-10-27T00:00:00Z');

interface Call {
  method: string;
  path: string;
  authorization: string | null;
  form: URLSearchParams | null;
}

/** Supabase's OAuth and Management API, answering as told. */
function fakeSupabase(
  options: {
    refreshStatus?: number;
    rotate?: boolean;
    keys?: unknown;
    /** Runs while a refresh is out, before Supabase answers it. */
    duringRefresh?: () => Promise<unknown>;
  } = {},
) {
  const calls: Call[] = [];
  let issued = 0;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      authorization: new Headers(init?.headers).get('authorization'),
      form:
        typeof init?.body === 'string' && url.pathname.endsWith('/token')
          ? new URLSearchParams(init.body)
          : null,
    };
    calls.push(call);
    const reply = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    if (url.pathname === '/v1/oauth/token') {
      const grant = call.form?.get('grant_type');
      if (grant === 'refresh_token') await options.duringRefresh?.();
      if (grant === 'refresh_token' && options.refreshStatus) {
        return reply({ error: 'invalid_grant' }, options.refreshStatus);
      }
      issued += 1;
      return reply({
        access_token: `access-${issued}`,
        ...(grant === 'authorization_code' || options.rotate !== false
          ? { refresh_token: `refresh-${issued}` }
          : {}),
        expires_in: 3600,
        token_type: 'Bearer',
      });
    }
    if (url.pathname === '/v1/projects') {
      return reply([
        { id: REF, name: 'Shop', region: 'us-east-1' },
        { ref: 'zyxwvutsrqponmlkjihg', name: 'Another', region: 'eu-west-1' },
        { id: 'not-a-ref', name: 'Odd' },
      ]);
    }
    if (url.pathname === `/v1/projects/${REF}/api-keys`) {
      return reply(
        options.keys ?? [
          { name: 'service_role', api_key: 'eyJservice' },
          { name: 'anon', api_key: 'eyJanon.key-1' },
        ],
      );
    }
    return reply([]);
  }) as typeof fetch;
  return { calls, fetcher };
}

async function world(options: Parameters<typeof fakeSupabase>[0] = {}) {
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
    SUPABASE_OAUTH_CLIENT_ID: CREDENTIALS.clientId,
    SUPABASE_OAUTH_CLIENT_SECRET: CREDENTIALS.clientSecret,
  };
  const supabase = fakeSupabase(options);
  let now = T0;
  const as = (userId: string) => async () =>
    ({ denied: null, principal: { userId } }) as PrincipalGranted;
  const connect = (
    path: string,
    init: { method?: string; body?: unknown } = {},
    userId = 'alice',
  ) =>
    handleSupabaseConnect(
      new Request(`${ORIGIN}${path}`, {
        method: init.method ?? 'GET',
        headers: {
          origin: ORIGIN,
          ...(init.body !== undefined
            ? { 'content-type': 'application/json' }
            : {}),
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
      env,
      {
        resolvePrincipal: as(userId),
        fetch: supabase.fetcher,
        now: () => new Date(now),
      },
    );
  const keys = (method = 'GET', query = '', body?: unknown) =>
    handleProjectKeys(
      new Request(`${ORIGIN}/api/projects/p1/keys${query}`, {
        method,
        headers: {
          origin: ORIGIN,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
      env,
      { resolvePrincipal: as('alice'), fetch: supabase.fetcher },
    );
  /** Signs in and finishes, as the builder does. */
  const signIn = async () => {
    const started = (await (
      await connect('/api/projects/p1/supabase/connect')
    ).json()) as { url: string; state: string };
    return connect('/api/projects/p1/supabase/connect', {
      method: 'POST',
      body: { code: 'code-1', state: started.state },
    });
  };
  return {
    env,
    supabase,
    connect,
    keys,
    signIn,
    later: (ms: number) => {
      now += ms;
    },
  };
}

describe('Connect Supabase', () => {
  it('signs a state for the caller and the project, and refuses any other', async () => {
    const state = await signConnectState(CREDENTIALS, 'alice', 'p1', T0);
    assert.deepEqual(await verifyConnectState(CREDENTIALS, state, T0 + 1000), {
      userId: 'alice',
      projectId: 'p1',
    });
    assert.equal(
      await verifyConnectState(CREDENTIALS, state, T0 + 11 * 60 * 1000),
      null,
    );
    assert.equal(
      await verifyConnectState(
        { ...CREDENTIALS, clientSecret: 'other' },
        state,
        T0,
      ),
      null,
    );
  });

  it('starts with a URL to Supabase, PKCE and the callback on this origin', async () => {
    const { connect } = await world();
    const response = await connect('/api/projects/p1/supabase/connect');
    assert.equal(response.status, 200);
    const { url, state } = (await response.json()) as {
      url: string;
      state: string;
    };
    const authorize = new URL(url);
    assert.equal(
      `${authorize.origin}${authorize.pathname}`,
      'https://api.supabase.com/v1/oauth/authorize',
    );
    assert.equal(authorize.searchParams.get('client_id'), 'client-1');
    assert.equal(
      authorize.searchParams.get('redirect_uri'),
      `${ORIGIN}/api/supabase/callback`,
    );
    assert.equal(authorize.searchParams.get('response_type'), 'code');
    assert.equal(authorize.searchParams.get('state'), state);
    assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
    assert.match(
      authorize.searchParams.get('code_challenge') ?? '',
      /^[A-Za-z0-9_-]{43}$/,
    );
    assert.doesNotMatch(url, /shh-secret/);
  });

  it('is not offered without the OAuth app, and not for a project not theirs', async () => {
    const { connect, env, keys } = await world();
    assert.equal(
      (await connect('/api/projects/p1/supabase/connect', {}, 'mallory'))
        .status,
      404,
    );
    assert.equal(
      ((await (await keys()).json()) as { supabaseConnect: boolean })
        .supabaseConnect,
      true,
    );
    delete env.SUPABASE_OAUTH_CLIENT_SECRET;
    assert.equal(
      (await connect('/api/projects/p1/supabase/connect')).status,
      503,
    );
    assert.equal(
      ((await (await keys()).json()) as { supabaseConnect: boolean })
        .supabaseConnect,
      false,
    );
  });

  it('sends the browser back to the project with the code in the fragment', async () => {
    const env = {
      SUPABASE_OAUTH_CLIENT_ID: CREDENTIALS.clientId,
      SUPABASE_OAUTH_CLIENT_SECRET: CREDENTIALS.clientSecret,
    };
    const state = await signConnectState(CREDENTIALS, 'alice', 'p1', T0);
    const back = await handleSupabaseCallback(
      new Request(
        `${ORIGIN}/api/supabase/callback?code=c-1&state=${encodeURIComponent(state)}`,
      ),
      env,
      new Date(T0),
    );
    assert.equal(back.status, 302);
    const location = new URL(back.headers.get('location')!);
    assert.equal(location.origin, ORIGIN);
    assert.equal(location.pathname, '/p/p1');
    assert.equal(location.searchParams.get('key'), 'SUPABASE_REFRESH_TOKEN');
    const fragment = new URLSearchParams(location.hash.slice(1));
    assert.equal(fragment.get('supabase'), 'c-1');
    assert.equal(fragment.get('state'), state);

    const denied = await handleSupabaseCallback(
      new Request(
        `${ORIGIN}/api/supabase/callback?error=access_denied&state=${encodeURIComponent(state)}`,
      ),
      env,
      new Date(T0),
    );
    assert.match(
      denied.headers.get('location')!,
      /\/p\/p1\?.*#supabase=denied$/,
    );

    const forged = await handleSupabaseCallback(
      new Request(`${ORIGIN}/api/supabase/callback?code=c-1&state=made.up`),
      env,
      new Date(T0),
    );
    assert.equal(
      forged.headers.get('location'),
      `${ORIGIN}/#supabase=incomplete`,
    );
  });

  it('finishes with the code and verifier, keeps the grant sealed, and lists projects', async () => {
    const { signIn, supabase, keys } = await world();
    const response = await signIn();
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      key: { name: string };
      projects: { ref: string; name: string }[];
    };
    assert.equal(body.key.name, 'SUPABASE_REFRESH_TOKEN');
    assert.deepEqual(
      body.projects.map((project) => project.ref),
      ['zyxwvutsrqponmlkjihg', REF],
    );

    const exchange = supabase.calls.find((call) => call.form !== null)!;
    assert.equal(
      exchange.authorization,
      `Basic ${btoa('client-1:shh-secret')}`,
    );
    assert.equal(exchange.form!.get('grant_type'), 'authorization_code');
    assert.equal(exchange.form!.get('code'), 'code-1');
    assert.equal(
      exchange.form!.get('redirect_uri'),
      `${ORIGIN}/api/supabase/callback`,
    );
    assert.match(exchange.form!.get('code_verifier') ?? '', /^[\w-]{43}$/);
    const listed = supabase.calls.find((call) => call.path === '/v1/projects')!;
    assert.equal(listed.authorization, 'Bearer access-1');

    const shown = JSON.stringify(await (await keys()).json());
    assert.match(shown, /SUPABASE_REFRESH_TOKEN/);
    assert.doesNotMatch(shown, /refresh-1"|access-1/);
  });

  it('refuses a state that names someone else or another project', async () => {
    const { connect } = await world();
    for (const state of [
      await signConnectState(CREDENTIALS, 'mallory', 'p1', T0),
      await signConnectState(CREDENTIALS, 'alice', 'p2', T0),
      'made.up',
    ]) {
      const response = await connect('/api/projects/p1/supabase/connect', {
        method: 'POST',
        body: { code: 'code-1', state },
      });
      assert.equal(response.status, 400);
    }
  });

  it('sets the URL and anon key of the project chosen', async () => {
    const { signIn, connect, keys, supabase } = await world();
    await signIn();
    const response = await connect('/api/projects/p1/supabase/projects', {
      method: 'POST',
      body: { ref: REF },
    });
    assert.equal(response.status, 200);
    const { keys: set } = (await response.json()) as {
      keys: { name: string; last4: string }[];
    };
    assert.deepEqual(
      set.map((key) => [key.name, key.last4]),
      [
        ['VITE_SUPABASE_URL', 'e.co'],
        ['VITE_SUPABASE_ANON_KEY', 'ey-1'],
      ],
    );
    // The access token from signing in was still good, so no refresh.
    assert.equal(supabase.calls.filter((call) => call.form).length, 1);
    const names = (
      (await (await keys()).json()) as { keys: { name: string }[] }
    ).keys.map((key) => key.name);
    assert.ok(names.includes('VITE_SUPABASE_ANON_KEY'));

    const bad = await connect('/api/projects/p1/supabase/projects', {
      method: 'POST',
      body: { ref: 'https://evil' },
    });
    assert.equal(bad.status, 400);
  });

  it('sets neither key when the project has room for only one', async () => {
    const { signIn, connect, keys } = await world();
    await signIn();
    // The grant and 18 more: room for one key, not two.
    for (let i = 0; i < 18; i += 1) {
      await keys('POST', '', { name: `EXTRA_${i}`, value: 'x' });
    }
    const full = await connect('/api/projects/p1/supabase/projects', {
      method: 'POST',
      body: { ref: REF },
    });
    assert.equal(full.status, 409);
    const names = (
      (await (await keys()).json()) as { keys: { name: string }[] }
    ).keys.map((key) => key.name);
    assert.ok(!names.some((name) => name.startsWith('VITE_SUPABASE_')));

    // With one of them already set, replacing both fits.
    await keys('DELETE', '?name=EXTRA_0');
    await keys('POST', '', { name: 'VITE_SUPABASE_URL', value: 'https://x' });
    const fits = await connect('/api/projects/p1/supabase/projects', {
      method: 'POST',
      body: { ref: REF },
    });
    assert.equal(fits.status, 200);
  });

  it('lists and chooses with the signed-in account over a pasted token', async () => {
    const { signIn, connect, keys, supabase } = await world();
    await keys('POST', '', {
      name: 'SUPABASE_ACCESS_TOKEN',
      value: 'sbp_expired',
    });
    await signIn();
    const before = supabase.calls.length;
    assert.equal(
      (await connect('/api/projects/p1/supabase/projects')).status,
      200,
    );
    assert.equal(
      (
        await connect('/api/projects/p1/supabase/projects', {
          method: 'POST',
          body: { ref: REF },
        })
      ).status,
      200,
    );
    assert.ok(
      supabase.calls
        .slice(before)
        .every((call) => call.authorization === 'Bearer access-1'),
    );
  });

  it('prefers the anon key, then a publishable one', () => {
    assert.equal(
      anonKeyOf([
        { name: 'default', type: 'publishable', api_key: 'sb_publishable_x' },
        { name: 'anon', type: 'legacy', api_key: 'eyJanon' },
      ]),
      'eyJanon',
    );
    assert.equal(
      anonKeyOf([
        { name: 'default', type: 'publishable', api_key: 'sb_publishable_x' },
      ]),
      'sb_publishable_x',
    );
    assert.equal(anonKeyOf([{ name: 'service_role', api_key: 'x' }]), null);
    assert.equal(anonKeyOf(null), null);
  });

  it('refreshes an expired access token and keeps the new refresh token', async () => {
    const { signIn, connect, supabase, later } = await world();
    await signIn();
    later(2 * 60 * 60 * 1000);
    assert.equal(
      (await connect('/api/projects/p1/supabase/projects')).status,
      200,
    );
    later(2 * 60 * 60 * 1000);
    assert.equal(
      (await connect('/api/projects/p1/supabase/projects')).status,
      200,
    );
    const refreshes = supabase.calls
      .filter((call) => call.form?.get('grant_type') === 'refresh_token')
      .map((call) => call.form!.get('refresh_token'));
    assert.deepEqual(refreshes, ['refresh-1', 'refresh-2']);
  });

  it('syncs with a token made from the grant, and a pasted token wins', async () => {
    const { signIn, keys, supabase, env, later } = await world();
    await signIn();
    await keys('POST', '', {
      name: 'VITE_SUPABASE_URL',
      value: `https://${REF}.supabase.co`,
    });
    later(2 * 60 * 60 * 1000);
    const sync = () =>
      handleSupabaseSync(
        new Request(`${ORIGIN}/api/projects/p1/supabase/sync`, {
          method: 'POST',
          headers: { origin: ORIGIN, 'content-type': 'application/json' },
          body: '{}',
        }),
        env,
        {
          resolvePrincipal: async () =>
            ({
              denied: null,
              principal: { userId: 'alice' },
            }) as PrincipalGranted,
          projectFiles: async () => [{ path: 'src/App.tsx', content: 'x' }],
          fetch: supabase.fetcher,
        },
      );
    const first = await sync();
    assert.equal(first.status, 200);
    const query = supabase.calls.find((call) =>
      call.path.startsWith(`/v1/projects/${REF}/`),
    )!;
    assert.equal(query.authorization, 'Bearer access-2');

    await keys('POST', '', {
      name: 'SUPABASE_ACCESS_TOKEN',
      value: 'sbp_pasted',
    });
    const before = supabase.calls.length;
    assert.equal((await sync()).status, 200);
    const after = supabase.calls.slice(before);
    assert.ok(
      after.every((call) => call.authorization === 'Bearer sbp_pasted'),
    );
  });

  it('says to connect again when Supabase refuses the grant', async () => {
    const { signIn, connect, env, supabase, later } = await world({
      refreshStatus: 400,
    });
    await signIn();
    later(2 * 60 * 60 * 1000);
    const listed = await connect('/api/projects/p1/supabase/projects');
    assert.equal(listed.status, 502);
    assert.match(
      ((await listed.json()) as { error: string }).error,
      /Connect Supabase again/,
    );
    const synced = await handleSupabaseSync(
      new Request(`${ORIGIN}/api/projects/p1/supabase/sync`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json' },
        body: '{}',
      }),
      env,
      {
        resolvePrincipal: async () =>
          ({
            denied: null,
            principal: { userId: 'alice' },
          }) as PrincipalGranted,
        projectFiles: async () => [{ path: 'src/App.tsx', content: 'x' }],
        fetch: supabase.fetcher,
      },
    );
    assert.equal(synced.status, 502);
    assert.match(
      ((await synced.json()) as { error: string }).error,
      /Connect Supabase again/,
    );
  });

  it('does not bring back a grant removed while it was being refreshed', async () => {
    const hooks: { duringRefresh?: () => Promise<unknown> } = {};
    const { signIn, connect, keys, later } = await world({
      duringRefresh: () => hooks.duringRefresh?.() ?? Promise.resolve(),
    });
    await signIn();
    hooks.duringRefresh = () => keys('DELETE', '?name=SUPABASE_REFRESH_TOKEN');
    later(2 * 60 * 60 * 1000);
    const listed = await connect('/api/projects/p1/supabase/projects');
    assert.equal(listed.status, 502);
    assert.match(
      ((await listed.json()) as { error: string }).error,
      /disconnected/,
    );
    const names = (
      (await (await keys()).json()) as { keys: { name: string }[] }
    ).keys.map((key) => key.name);
    assert.deepEqual(names, []);
  });

  it('disconnects by removing the grant, which cannot be entered by hand', async () => {
    const { signIn, keys } = await world();
    await signIn();
    const entered = await keys('POST', '', {
      name: 'SUPABASE_REFRESH_TOKEN',
      value: 'x',
    });
    assert.equal(entered.status, 400);
    assert.equal(
      (await keys('DELETE', '?name=SUPABASE_REFRESH_TOKEN')).status,
      200,
    );
    const names = (
      (await (await keys()).json()) as { keys: { name: string }[] }
    ).keys.map((key) => key.name);
    assert.deepEqual(names, []);
  });

  it('is behind the invite gate', () => {
    for (const method of ['GET', 'POST']) {
      assert.equal(
        isGated('/api/projects/p1/supabase/connect', method),
        true,
        method,
      );
      assert.equal(
        isGated('/api/projects/p1/supabase/projects', method),
        true,
        method,
      );
    }
    assert.equal(isGated('/api/supabase/callback', 'GET'), false);
  });
});
