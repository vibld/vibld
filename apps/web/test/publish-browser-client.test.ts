import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PUBLISH_CHECK_BUDGET_MS,
  PUBLISH_CHECK_INTERVAL_MS,
  publishProject,
  unpublishProject,
  waitForPublish,
} from '../src/generation/publish-client.ts';

function jsonFetch(body: unknown, status = 200): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

describe('publishProject', () => {
  it('sends the Clerk bearer token, files and slug', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return new Response(
        JSON.stringify({
          slug: 'acme',
          url: 'https://acme.vibld-preview.dev/',
          skipped: [],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const result = await publishProject(
      [{ path: 'index.html', content: 'hi' }],
      'acme',
      fetchImpl,
      async () => 'a-token',
    );

    assert.deepEqual(result, {
      ok: true,
      slug: 'acme',
      url: 'https://acme.vibld-preview.dev/',
      skipped: [],
    });
    const [url, init] = calls[0]!;
    assert.equal(url, '/api/publish');
    assert.equal(init?.method, 'POST');
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      'Bearer a-token',
    );
    assert.deepEqual(JSON.parse(String(init?.body)), {
      files: [{ path: 'index.html', content: 'hi' }],
      slug: 'acme',
    });
  });

  it('omits slug from the body on a republish', async () => {
    const calls: Array<RequestInit | undefined> = [];
    await publishProject([], undefined, (async (
      _url: string,
      init?: RequestInit,
    ) => {
      calls.push(init);
      return new Response(
        JSON.stringify({
          slug: 'acme',
          url: 'https://acme.vibld-preview.dev/',
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch);
    assert.deepEqual(JSON.parse(String(calls[0]?.body)), { files: [] });
  });

  it('reports skipped binary paths', async () => {
    const result = await publishProject(
      [],
      'acme',
      jsonFetch({
        slug: 'acme',
        url: 'https://acme.vibld-preview.dev/',
        skipped: ['logo.png'],
      }),
    );
    assert.deepEqual(result, {
      ok: true,
      slug: 'acme',
      url: 'https://acme.vibld-preview.dev/',
      skipped: ['logo.png'],
    });
  });

  it('surfaces the server error message rather than a generic one', async () => {
    const result = await publishProject(
      [],
      'acme',
      jsonFetch({ error: 'That slug is already taken.' }, 409),
    );
    assert.deepEqual(result, {
      ok: false,
      error: 'That slug is already taken.',
    });
  });

  it('falls back to a generic message when the error body is unreadable', async () => {
    const result = await publishProject(
      [],
      'acme',
      (async () =>
        new Response('not json', { status: 500 })) as unknown as typeof fetch,
    );
    assert.deepEqual(result, {
      ok: false,
      error: 'The publish request failed. Try again shortly.',
      // Not the Worker's answer, so not proof the publish failed (D239).
      unsure: 'lost',
    });
  });

  it('treats a 200 response with no readable slug/url as a failure, not a crash', async () => {
    const result = await publishProject([], 'acme', jsonFetch({}));
    assert.deepEqual(result, {
      ok: false,
      error: 'The publish service returned an unexpected response.',
      unsure: 'lost',
    });
  });

  it('does not crash on an unreadable success body', async () => {
    const result = await publishProject(
      [],
      'acme',
      (async () =>
        new Response('not json', { status: 200 })) as unknown as typeof fetch,
    );
    assert.deepEqual(result, {
      ok: false,
      error: 'The publish service returned an unreadable response.',
      unsure: 'lost',
    });
  });
});

describe('unpublishProject', () => {
  it('deletes, sends the Clerk bearer token, and names no site', async () => {
    // What comes down is whatever this caller has up. A body naming a slug
    // would be a caller choosing a site, which is not theirs to choose.
    const calls: Array<[string, RequestInit | undefined]> = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify({ slug: 'acme' }), { status: 200 });
    }) as unknown as typeof fetch;

    const result = await unpublishProject(fetchImpl, async () => 'a-token');

    assert.deepEqual(result, { ok: true, slug: 'acme' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.[0], '/api/publish');
    assert.equal(calls[0]?.[1]?.method, 'DELETE');
    assert.equal(calls[0]?.[1]?.body, undefined);
    assert.deepEqual(calls[0]?.[1]?.headers, {
      Authorization: 'Bearer a-token',
    });
  });

  it('sends no Authorization header when there is no token', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify({ slug: 'acme' }), { status: 200 });
    }) as unknown as typeof fetch;

    await unpublishProject(fetchImpl, async () => null);

    assert.deepEqual(calls[0]?.[1]?.headers, {});
  });

  it("reports the server's own refusal", async () => {
    const result = await unpublishProject(
      jsonFetch({ error: 'This project is published by another user.' }, 403),
      async () => 'a-token',
    );
    assert.deepEqual(result, {
      ok: false,
      error: 'This project is published by another user.',
    });
  });

  it('treats a 200 with no slug as a failure, not a success', async () => {
    // Answering "it is down" on a reply that never said so is the one
    // outcome worth guarding here: somebody stops checking.
    const result = await unpublishProject(jsonFetch({}), async () => 'a-token');
    assert.deepEqual(result, {
      ok: false,
      error: 'The publish service returned an unexpected response.',
    });
  });

  it('does not crash on an unreadable success body', async () => {
    const result = await unpublishProject(
      (async () =>
        new Response('not json', { status: 200 })) as unknown as typeof fetch,
      async () => 'a-token',
    );
    assert.deepEqual(result, {
      ok: false,
      error: 'The publish service returned an unreadable response.',
    });
  });
});

describe('publishProject, when the answer is not a verdict (D239)', () => {
  it('says a refusal from a busy build is not a failed publish', async () => {
    const result = await publishProject(
      [],
      'acme',
      jsonFetch(
        { error: 'Another build is running.', reason: 'already-running' },
        422,
      ),
    );
    assert.deepEqual(result, {
      ok: false,
      error: 'Another build is running.',
      unsure: 'busy',
    });
  });

  it("takes the Worker's own 5xx at its word", async () => {
    const result = await publishProject(
      [],
      'acme',
      jsonFetch({ error: 'The build service is unavailable.' }, 503),
    );
    assert.deepEqual(result, {
      ok: false,
      error: 'The build service is unavailable.',
    });
  });
});

describe('publishProject before anything is sent (D239)', () => {
  it('fails plainly, not as a lost answer, when the sign-in cannot be read', async () => {
    let fetched = false;
    const result = await publishProject(
      null,
      undefined,
      (async () => {
        fetched = true;
        return new Response('{}');
      }) as unknown as typeof fetch,
      async () => {
        throw new Error('clerk offline');
      },
      'p1',
      'r2',
    );
    assert.equal(fetched, false);
    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.unsure, undefined);
  });
});

describe('waitForPublish (D239)', () => {
  const since = Date.parse('2026-10-12T14:48:00Z');

  function entry(overrides: Record<string, unknown> = {}) {
    return {
      revision: 'r2',
      slug: 'acme',
      publishedAt: '2026-10-12T14:49:39Z',
      available: true,
      live: true,
      url: 'https://acme.vibld-preview.dev/',
      ...overrides,
    };
  }

  /** Answers each read of the history in turn, the last one forever. */
  function history(...answers: Array<unknown[] | Error>) {
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      const answer = answers[Math.min(calls.length, answers.length) - 1];
      if (answer instanceof Error) throw answer;
      return new Response(JSON.stringify({ publishes: answer }), {
        status: 200,
      });
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }

  function clock() {
    let at = since;
    return {
      now: () => at,
      wait: async (ms: number) => {
        at += ms;
      },
    };
  }

  it('finds the publish once the site is serving that checkpoint', async () => {
    const { calls, fetchImpl } = history(
      [entry({ revision: 'r1' })],
      new Error('offline'),
      [entry({ live: false }), entry({ revision: 'r1', live: false })],
      [entry(), entry({ revision: 'r1', live: false })],
    );
    const landed = await waitForPublish('p1', 'r2', since, {
      current: () => true,
      fetchImpl,
      getToken: async () => null,
      ...clock(),
    });
    assert.equal(landed?.url, 'https://acme.vibld-preview.dev/');
    assert.equal(calls.length, 4);
    assert.equal(calls[0], '/api/projects/p1/publishes');
  });

  it('does not take an earlier publish of the same checkpoint for this one', async () => {
    const { fetchImpl } = history([
      entry({ publishedAt: '2026-10-12T14:30:00Z' }),
    ]);
    const landed = await waitForPublish('p1', 'r2', since, {
      current: () => true,
      fetchImpl,
      getToken: async () => null,
      ...clock(),
    });
    assert.equal(landed, null);
  });

  it('gives up once the Worker could no longer be publishing', async () => {
    const { calls, fetchImpl } = history([]);
    const time = clock();
    const landed = await waitForPublish('p1', 'r2', since, {
      current: () => true,
      fetchImpl,
      getToken: async () => null,
      ...time,
    });
    assert.equal(landed, null);
    assert.ok(time.now() - since <= PUBLISH_CHECK_BUDGET_MS);
    assert.equal(
      calls.length,
      Math.floor(PUBLISH_CHECK_BUDGET_MS / PUBLISH_CHECK_INTERVAL_MS) + 1,
    );
  });

  it('counts the budget from when the publish was sent', async () => {
    const { calls, fetchImpl } = history([]);
    let at = since + 13 * 60_000;
    const landed = await waitForPublish('p1', 'r2', since, {
      current: () => true,
      fetchImpl,
      getToken: async () => null,
      now: () => at,
      wait: async (ms) => {
        at += ms;
      },
    });
    assert.equal(landed, null);
    assert.ok(at - since <= PUBLISH_CHECK_BUDGET_MS);
    assert.equal(
      calls.length,
      Math.floor(
        (PUBLISH_CHECK_BUDGET_MS - 13 * 60_000) / PUBLISH_CHECK_INTERVAL_MS,
      ) + 1,
    );
  });

  it('stops when nobody is waiting any more', async () => {
    const { calls, fetchImpl } = history([]);
    let waiting = true;
    const time = clock();
    const landed = await waitForPublish('p1', 'r2', since, {
      current: () => waiting,
      fetchImpl,
      getToken: async () => null,
      now: time.now,
      wait: async (ms) => {
        await time.wait(ms);
        waiting = false;
      },
    });
    assert.equal(landed, null);
    assert.equal(calls.length, 1);
  });
});
