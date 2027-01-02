import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';
import { MAX_STORED_SUBMISSIONS } from '@vibld/core';
import worker, { type Env } from '../worker/index.ts';
import {
  FORMS_LOADER_ID,
  formsLoader,
  handleForm,
  injectFormsLoader,
  isPlainPost,
} from '../worker/forms.ts';
import { InMemoryR2Bucket } from './fakes/memory-r2.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';

const MIGRATIONS = join(import.meta.dirname, '..', '..', 'web', 'migrations');
const SCHEMA = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(join(MIGRATIONS, name), 'utf8'))
  .join('\n');

const SECRET = 'test-secret';
const SITE = 'https://acme.vibld-preview.dev';

const LIMITS = JSON.stringify({
  forms: {
    potluck: {
      slots: { field: 'dish', options: { Main: 2, Salad: 1 } },
    },
  },
});

function newEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: new SqliteD1Database(SCHEMA),
    PROJECT_CONTENT: new InMemoryR2Bucket(),
    PUBLISH_INTERNAL_SECRET: SECRET,
    PUBLISH_HOSTNAME: 'vibld-preview.dev',
    ...overrides,
  };
}

async function publish(env: Env): Promise<void> {
  const response = await worker.fetch(
    new Request('https://internal.example/internal/publish', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${SECRET}`,
      },
      body: JSON.stringify({
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [
          {
            path: 'index.html',
            content:
              '<html><body><form action="/__vibld/forms/rsvp"></form></body></html>',
          },
          { path: 'vibld.forms.json', content: LIMITS },
        ],
      }),
    }),
    env,
  );
  assert.equal(response.status, 200);
}

function post(
  path: string,
  body: Record<string, string>,
  headers: Record<string, string> = {},
): Request {
  return new Request(`${SITE}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      origin: SITE,
      ...headers,
    },
    body: new URLSearchParams(body),
  });
}

async function rows(env: Env): Promise<Record<string, unknown>[]> {
  return (
    await env.DB.prepare(
      'SELECT project_id, form, data, slot FROM form_submissions ORDER BY created_at',
    ).all()
  ).results.map((row) => ({ ...row }));
}

describe('forms on a published site (D281)', () => {
  it('keeps a response sent with fetch and answers JSON', async () => {
    const env = newEnv();
    await publish(env);
    const response = await worker.fetch(
      post(
        '/__vibld/forms/rsvp',
        { name: 'Ada', _next: '/thanks' },
        {
          accept: 'application/json',
          'sec-fetch-mode': 'cors',
        },
      ),
      env,
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; id: string };
    assert.equal(body.ok, true);
    assert.equal(typeof body.id, 'string');
    assert.deepEqual(await rows(env), [
      { project_id: 'p1', form: 'rsvp', data: '{"name":"Ada"}', slot: null },
    ]);
  });

  it('sends a plain post back to _next with ?submitted', async () => {
    const env = newEnv();
    await publish(env);
    const response = await worker.fetch(
      post(
        '/__vibld/forms/rsvp',
        { name: 'Ada', _next: '/thanks' },
        {
          'sec-fetch-mode': 'navigate',
        },
      ),
      env,
    );
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/thanks?submitted=rsvp');
  });

  it('takes JSON bodies', async () => {
    const env = newEnv();
    await publish(env);
    const response = await worker.fetch(
      new Request(`${SITE}/__vibld/forms/rsvp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Ada', guests: 2 }),
      }),
      env,
    );
    assert.equal(response.status, 200);
    assert.equal((await rows(env))[0]!.data, '{"name":"Ada","guests":"2"}');
  });

  it('refuses another origin, an empty form and GET', async () => {
    const env = newEnv();
    await publish(env);
    const cross = await worker.fetch(
      post(
        '/__vibld/forms/rsvp',
        { name: 'x' },
        { origin: 'https://evil.example' },
      ),
      env,
    );
    assert.equal(cross.status, 403);
    const empty = await worker.fetch(post('/__vibld/forms/rsvp', {}), env);
    assert.equal(empty.status, 400);
    const get = await worker.fetch(
      new Request(`${SITE}/__vibld/forms/rsvp`),
      env,
    );
    assert.equal(get.status, 405);
    assert.deepEqual(await rows(env), []);
  });

  it('refuses a post to the pickup order form (D302)', async () => {
    // Orders are written by vibld once a visitor starts paying; one posted
    // here would look like a paid order in the owner's inbox.
    const env = newEnv();
    await publish(env);
    const response = await worker.fetch(
      post('/__vibld/forms/order', {
        name: 'x',
        items: '10 x Latte ($45.00)',
        total: '$45.00',
      }),
      env,
    );
    assert.equal(response.status, 403);
    assert.deepEqual(await rows(env), []);
  });

  it('pretends to keep a honeypot response', async () => {
    const env = newEnv();
    await publish(env);
    const response = await worker.fetch(
      post('/__vibld/forms/rsvp', { name: 'x', _gotcha: 'spam' }),
      env,
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await rows(env), []);
  });

  it('fills a sign-up sheet up to its limits and counts what is left', async () => {
    const env = newEnv();
    await publish(env);
    const send = (dish: string) =>
      worker.fetch(post('/__vibld/forms/potluck', { name: 'A', dish }), env);
    assert.equal((await send('Salad')).status, 200);
    const full = await send('Salad');
    assert.equal(full.status, 409);
    assert.match(
      ((await full.json()) as { error: string }).error,
      /Salad.*full/,
    );
    assert.equal((await send('Cake')).status, 400);
    assert.equal((await send('Main')).status, 200);
    const slots = await worker.fetch(
      new Request(`${SITE}/__vibld/forms/potluck/slots`),
      env,
    );
    assert.deepEqual(await slots.json(), {
      form: 'potluck',
      field: 'dish',
      options: [
        { value: 'Main', capacity: 2, taken: 1, left: 1 },
        { value: 'Salad', capacity: 1, taken: 1, left: 0 },
      ],
    });
    const none = await worker.fetch(
      new Request(`${SITE}/__vibld/forms/rsvp/slots`),
      env,
    );
    assert.equal(none.status, 404);
  });

  it('takes one place for the same sign-up sent twice (D333)', async () => {
    const env = newEnv();
    await publish(env);
    const send = (body: Record<string, string>) =>
      worker.fetch(post('/__vibld/forms/potluck', body), env);
    const ada = { name: 'Ada', email: 'ada@example.org', dish: 'Main' };
    const first = (await (await send(ada)).json()) as { id: string };
    const again = await send(ada);
    assert.equal(again.status, 200);
    assert.deepEqual(await again.json(), { ok: true, id: first.id });
    assert.equal((await rows(env)).length, 1);

    // Someone else with the same address is a second person.
    assert.equal((await send({ ...ada, name: 'Bo' })).status, 200);
    assert.equal((await rows(env)).length, 2);

    // A resend is still a success once the shift has filled.
    assert.equal((await send(ada)).status, 200);
    assert.equal((await send({ ...ada, name: 'Cy' })).status, 409);
    assert.equal((await rows(env)).length, 2);

    // Without an address, two matching answers may be two people.
    const env2 = newEnv();
    await publish(env2);
    const guest = { name: 'Guest', dish: 'Main' };
    for (let i = 0; i < 2; i++)
      await worker.fetch(post('/__vibld/forms/potluck', guest), env2);
    assert.equal((await rows(env2)).length, 2);
  });

  it('queues a confirmation for a sign-up with an address, and its link gives the place back (D328)', async () => {
    const env = newEnv();
    await publish(env);
    const send = (body: Record<string, string>, form = 'potluck') =>
      worker.fetch(post(`/__vibld/forms/${form}`, body), env);
    await send({ email: 'Ada@Example.org', dish: 'Salad' });
    await send({ name: 'No address', dish: 'Main' });
    await send({ email: 'bo@example.org' }, 'rsvp');
    const queued = (
      await env.DB.prepare(
        `SELECT id, cancel_token, confirm_to, site_origin FROM form_submissions
          WHERE cancel_token IS NOT NULL`,
      ).all<Record<string, string>>()
    ).results;
    assert.equal(queued.length, 1, 'only a place taken with an address');
    assert.equal(queued[0]!.confirm_to, 'ada@example.org');
    assert.equal(queued[0]!.site_origin, SITE);

    await env.DB.prepare(
      `UPDATE form_submissions SET notified_at = 'then' WHERE id = ?1`,
    )
      .bind(queued[0]!.id)
      .run();
    const link = `${SITE}/__vibld/forms/potluck/cancel?t=${queued[0]!.cancel_token}`;
    const row = () =>
      env.DB.prepare(
        'SELECT slot, canceled_at, notified_at FROM form_submissions WHERE id = ?1',
      )
        .bind(queued[0]!.id)
        .first<Record<string, string | null>>();

    // A mail scanner opening the link cancels nothing.
    const asked = await worker.fetch(new Request(link), env);
    assert.equal(asked.status, 200);
    assert.equal(asked.headers.get('referrer-policy'), 'no-referrer');
    assert.match(await asked.text(), /signed up for <strong>Salad<\/strong>/);
    assert.equal((await row())?.slot, 'Salad');

    const done = await worker.fetch(
      new Request(link, { method: 'POST', headers: { origin: 'null' } }),
      env,
    );
    assert.match(await done.text(), /Your sign-up is canceled/);
    const after = await row();
    assert.equal(after?.slot, null);
    assert.ok(after?.canceled_at);
    assert.equal(after?.notified_at, null, 'the owner hears of it');
    assert.equal((await send({ name: 'Cy', dish: 'Salad' })).status, 200);

    const again = await worker.fetch(new Request(link), env);
    assert.match(await again.text(), /Your sign-up is canceled/);
    for (const wrong of ['', 'x', 'a'.repeat(64)]) {
      const response = await worker.fetch(
        new Request(`${SITE}/__vibld/forms/potluck/cancel?t=${wrong}`),
        env,
      );
      assert.equal(response.status, 404);
    }
  });

  it('answers 404 for a site that is not published', async () => {
    const env = newEnv();
    const response = await worker.fetch(
      post('/__vibld/forms/rsvp', { name: 'x' }),
      env,
    );
    assert.equal(response.status, 404);
  });

  it('refuses when the rate limit says so', async () => {
    const env = newEnv({
      FORM_SUBMIT_BURST: { limit: async () => ({ success: false }) },
    });
    await publish(env);
    const response = await worker.fetch(
      post('/__vibld/forms/rsvp', { name: 'x' }),
      env,
    );
    assert.equal(response.status, 429);
  });

  it('keys the rate limit on an IPv6 visitor’s /64 (D320)', async () => {
    const keys: string[] = [];
    const env = newEnv({
      FORM_SUBMIT_BURST: {
        limit: async ({ key }: { key: string }) => {
          keys.push(key);
          return { success: true };
        },
      },
    });
    await publish(env);
    for (const ip of ['2001:db8:1:2::a', '2001:db8:1:2:ffff::b']) {
      await worker.fetch(
        post('/__vibld/forms/rsvp', { name: 'x' }, { 'cf-connecting-ip': ip }),
        env,
      );
    }
    assert.deepEqual(keys, [
      'form:acme:2001:db8:1:2::/64',
      'form:acme:2001:db8:1:2::/64',
    ]);
  });

  it('does not count unpaid orders toward the cap on responses (D320)', async () => {
    const env = newEnv();
    await publish(env);
    const fill = (count: number, status: string) =>
      env.DB.prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
         INSERT INTO form_submissions (id, project_id, form, data, status, created_at)
         SELECT 'fill-' || ?2 || '-' || i, 'p1', 'order', '{}', ?2, 'now' FROM n`,
      )
        .bind(count, status)
        .run();
    await fill(MAX_STORED_SUBMISSIONS - 1, 'new');
    await fill(100, 'unpaid');
    const send = () =>
      worker.fetch(
        post(
          '/__vibld/forms/rsvp',
          { name: 'x' },
          { accept: 'application/json', 'sec-fetch-mode': 'cors' },
        ),
        env,
      );
    assert.equal((await send()).status, 200);
    assert.notEqual((await send()).status, 200);
  });
});

describe('Turnstile on forms', () => {
  const keys = {
    FORMS_TURNSTILE_SITE_KEY: 'site-key',
    FORMS_TURNSTILE_SECRET_KEY: 'secret-key',
  };

  it('adds the loader to pages under the publish domain only', async () => {
    const env = newEnv(keys);
    await publish(env);
    const page = await worker.fetch(new Request(`${SITE}/`), env);
    const html = await page.text();
    assert.ok(html.includes(`id="${FORMS_LOADER_ID}"`));
    assert.ok(html.includes('"site-key"'));
    assert.ok(!html.includes('secret-key'));

    const plain = newEnv();
    await publish(plain);
    const without = await (
      await worker.fetch(new Request(`${SITE}/`), plain)
    ).text();
    assert.ok(!without.includes(FORMS_LOADER_ID));
  });

  it('requires a token that siteverify passes for this host and action', async () => {
    const env = newEnv(keys);
    const site = {
      slug: 'acme',
      projectId: 'p1',
      readFile: async () => undefined,
    };
    const route = { kind: 'submit', form: 'rsvp' } as const;
    const missing = await handleForm(
      post('/__vibld/forms/rsvp', { name: 'x' }),
      env,
      site,
      route,
    );
    assert.equal(missing.status, 400);

    const answers = [
      {
        success: true,
        action: 'vibld-form',
        hostname: 'acme.vibld-preview.dev',
      },
      { success: true, action: 'other', hostname: 'acme.vibld-preview.dev' },
      { success: true, action: 'vibld-form', hostname: 'evil.example' },
    ];
    const statuses: number[] = [];
    for (const answer of answers) {
      const response = await handleForm(
        post('/__vibld/forms/rsvp', {
          name: 'x',
          'cf-turnstile-response': 'tok',
        }),
        env,
        site,
        route,
        { fetch: (async () => Response.json(answer)) as typeof fetch },
      );
      statuses.push(response.status);
    }
    assert.deepEqual(statuses, [200, 400, 400]);
  });

  it('is not asked for on an owner domain', async () => {
    const env = newEnv(keys);
    const response = await handleForm(
      new Request('https://www.acme.org/__vibld/forms/rsvp', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'name=x',
      }),
      env,
      { slug: 'acme', projectId: 'p1', readFile: async () => undefined },
      { kind: 'submit', form: 'rsvp' },
    );
    assert.equal(response.status, 200);
  });

  it('puts the loader in once, before the body closes', () => {
    const once = injectFormsLoader('<body><p>a</p></body>', 'k');
    assert.ok(once.endsWith('</script></body>'));
    assert.equal(injectFormsLoader(once, 'k'), once);
    assert.equal(injectFormsLoader('<p>a</p>', 'k'), '<p>a</p>');
  });

  it('resets the widget of the form that was sent', () => {
    // A stand-in page with two forms already on it when the loader runs.
    const listeners: Array<() => void> = [];
    const form = () => ({
      tagName: 'FORM',
      getAttribute: () => '/__vibld/forms/rsvp',
      appendChild: () => {},
      querySelector: () => null,
      addEventListener: (_: string, listener: () => void) =>
        listeners.push(listener),
    });
    const forms = [form(), form()];
    const resets: number[] = [];
    const timers: Array<() => void> = [];
    const page: Record<string, unknown> = {
      location: { href: 'https://acme.vibld-preview.dev/' },
      URL,
      setTimeout: (run: () => void) => timers.push(run),
      MutationObserver: class {
        observe() {}
      },
      document: {
        documentElement: {},
        head: { appendChild: () => {} },
        querySelectorAll: () => forms,
        createElement: () => ({ setAttribute: () => {}, style: {} }),
      },
    };
    page.window = page;
    const script = formsLoader('k').replace(/^<script[^>]*>|<\/script>$/g, '');
    runInNewContext(script, page);
    let next = 0;
    page.turnstile = {
      render: () => ++next,
      reset: (id: number) => resets.push(id),
    };
    (page.__vibldTsReady as () => void)();
    for (const listener of listeners) listener();
    for (const run of timers) run();
    assert.deepEqual(resets, [1, 2]);
  });

  it('puts the widget above the send button, not among the fields', () => {
    const placed: string[] = [];
    // A stand-in form: its button is a child, or shares a wrapper.
    const form = (wrapped: boolean) => {
      const node: Record<string, unknown> = {
        tagName: 'FORM',
        getAttribute: () => '/__vibld/forms/rsvp',
        addEventListener: () => {},
        appendChild: () => placed.push('end'),
        insertBefore: () => placed.push('above the button'),
      };
      const wrapper = {
        parentNode: node,
        matches: () => false,
        querySelector: () => ({}),
      };
      node.querySelector = () =>
        wrapped
          ? { parentNode: wrapper, matches: () => true }
          : { parentNode: node, matches: () => true };
      return node;
    };
    const page: Record<string, unknown> = {
      location: { href: 'https://acme.vibld-preview.dev/' },
      URL,
      MutationObserver: class {
        observe() {}
      },
      document: {
        documentElement: {},
        head: { appendChild: () => {} },
        querySelectorAll: () => [form(false), form(true)],
        createElement: () => ({ setAttribute: () => {}, style: {} }),
      },
    };
    page.window = page;
    runInNewContext(
      formsLoader('k').replace(/^<script[^>]*>|<\/script>$/g, ''),
      page,
    );
    page.turnstile = { render: () => 1 };
    (page.__vibldTsReady as () => void)();
    assert.deepEqual(placed, ['above the button', 'end']);
  });

  /** Runs the loader on one stand-in form and returns what it rendered. */
  const renderOne = (colorScheme: string, flexDirection = 'row') => {
    const style: { position?: string; cssText?: string } = {};
    const widget = { setAttribute: () => {}, style };
    const form: Record<string, unknown> = {
      tagName: 'FORM',
      nodeType: 1,
      style: {},
      getAttribute: () => '/__vibld/forms/rsvp',
      addEventListener: () => {},
      appendChild: () => {},
      querySelector: () => null,
    };
    // A canvas that stays clear: nothing behind the form has a background.
    const canvas = {
      getContext: () => ({
        clearRect: () => {},
        fillRect: () => {},
        getImageData: () => ({ data: [0, 0, 0, 0] }),
      }),
    };
    let options: Record<string, unknown> = {};
    const page: Record<string, unknown> = {
      location: { href: 'https://acme.vibld-preview.dev/' },
      URL,
      MutationObserver: class {
        observe() {}
      },
      getComputedStyle: () => ({
        backgroundColor: '',
        colorScheme,
        flexDirection,
      }),
      document: {
        documentElement: {},
        head: { appendChild: () => {} },
        querySelectorAll: () => [form],
        createElement: (tag: string) => (tag === 'canvas' ? canvas : widget),
      },
    };
    page.window = page;
    runInNewContext(
      formsLoader('k').replace(/^<script[^>]*>|<\/script>$/g, ''),
      page,
    );
    page.turnstile = {
      render: (_: unknown, given: Record<string, unknown>) => {
        options = given;
        return 1;
      },
    };
    (page.__vibldTsReady as () => void)();
    return { widget, form, options };
  };

  it('keeps the widget out of the layout until a visitor has to tick it', () => {
    const { widget, form, options } = renderOne('normal');
    // In the flow it would take a grid cell or a gap and move the button.
    assert.equal(widget.style.position, 'absolute');

    (options['before-interactive-callback'] as () => void)();
    assert.match(widget.style.cssText ?? '', /margin:12px 0/);
    assert.match(widget.style.cssText ?? '', /grid-column:1\/-1/);
    assert.doesNotMatch(widget.style.cssText ?? '', /absolute/);
    assert.match(widget.style.cssText ?? '', /width:100%/);
    assert.deepEqual(form.style, { flexWrap: 'wrap' });

    // A column with a set height would wrap the button into a second column.
    const stacked = renderOne('normal', 'column');
    (stacked.options['before-interactive-callback'] as () => void)();
    assert.deepEqual(stacked.form.style, {});
  });

  it("matches the browser's own background when the page sets none", () => {
    assert.equal(renderOne('normal').options.theme, 'light');
    assert.equal(renderOne('dark').options.theme, 'dark');
    // That page follows the visitor's system, so the widget does too.
    assert.equal(renderOne('light dark').options.theme, 'auto');
  });

  it('tells a plain post from a script', () => {
    assert.equal(
      isPlainPost(new Headers({ 'sec-fetch-mode': 'navigate' })),
      true,
    );
    assert.equal(isPlainPost(new Headers({ 'sec-fetch-mode': 'cors' })), false);
    assert.equal(isPlainPost(new Headers({ accept: 'text/html,*/*' })), true);
    assert.equal(
      isPlainPost(new Headers({ accept: 'application/json' })),
      false,
    );
  });
});
