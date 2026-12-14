import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import {
  beginSupabaseConnect,
  finishSupabaseReturn,
  forgetSupabaseReturn,
  readSupabaseReturn,
} from '../src/projects/supabase-return.ts';

/**
 * The browser's half of Connect Supabase (D193): the `state` waits while
 * the browser is at Supabase, and only a return carrying it is finished.
 */

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size;
    },
  };
}

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Connect Supabase in the browser', () => {
  beforeEach(() => forgetSupabaseReturn());

  it('reads a return from the fragment', () => {
    assert.deepEqual(readSupabaseReturn('#supabase=c%201&state=s.t'), {
      kind: 'code',
      code: 'c 1',
      state: 's.t',
    });
    assert.deepEqual(readSupabaseReturn('#supabase=denied'), {
      kind: 'denied',
    });
    assert.deepEqual(readSupabaseReturn('#supabase=incomplete'), {
      kind: 'incomplete',
    });
    assert.deepEqual(readSupabaseReturn('#supabase=c'), { kind: 'incomplete' });
    assert.equal(readSupabaseReturn('#github=c&state=s'), null);
    assert.equal(readSupabaseReturn(''), null);
  });

  it('finishes only a return carrying the state it stored, once', async () => {
    const storage = memoryStorage();
    const posted: unknown[] = [];
    const fetchImpl = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      if ((init?.method ?? 'GET') === 'GET') {
        return reply({
          url: 'https://api.supabase.com/v1/oauth/authorize',
          state: 's1',
        });
      }
      posted.push(JSON.parse(String(init?.body)));
      return reply({
        key: {
          name: 'SUPABASE_REFRESH_TOKEN',
          last4: 'abcd',
          updatedAt: 'now',
        },
        projects: [],
      });
    }) as typeof fetch;
    const deps = { fetchImpl, getToken: async () => 't' };
    let went = '';
    const begun = await beginSupabaseConnect('p1', deps, storage, (url) => {
      went = url;
    });
    assert.equal(begun.ok, true);
    assert.equal(went, 'https://api.supabase.com/v1/oauth/authorize');

    const forged = await finishSupabaseReturn(
      'p1',
      { code: 'c', state: 'someone-else' },
      deps,
      storage,
    );
    assert.equal(forged.ok, false);
    assert.deepEqual(posted, []);

    // The forged return spent the stored state, as any return does.
    await beginSupabaseConnect('p1', deps, storage, () => undefined);
    const first = finishSupabaseReturn(
      'p1',
      { code: 'c', state: 's1' },
      deps,
      storage,
    );
    const again = finishSupabaseReturn(
      'p1',
      { code: 'c', state: 's1' },
      deps,
      storage,
    );
    assert.equal((await first).ok, true);
    assert.equal(await again, await first);
    assert.deepEqual(posted, [{ code: 'c', state: 's1' }]);
  });
});
