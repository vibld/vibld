import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ProjectSnapshot } from '@vibld/core';

import { KeysPanel } from '../src/components/KeysPanel.tsx';

/**
 * The Keys tab (D193): the names the code reads, the one a link asked
 * for, and a value typed into it sent to the project's keys route and
 * nowhere else, with only its last four characters shown back.
 */

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const snapshot = {
  revision: 'r1',
  files: [
    { path: 'src/App.tsx', content: 'x' },
    { path: '.env.example', content: 'VITE_MAPS_KEY=\nVITE_STRIPE_KEY=\n' },
  ],
} as unknown as ProjectSnapshot;

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('KeysPanel', () => {
  it('lists the names the code reads and the one asked for, and saves a value', async () => {
    const sent: { url: string; method: string; body: unknown }[] = [];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        return reply({
          available: true,
          keys: [{ name: 'VITE_STRIPE_KEY', last4: 'wxyz', updatedAt: 'then' }],
        });
      }
      sent.push({ url, method, body: JSON.parse(String(init?.body)) });
      return reply({
        key: { name: 'VITE_MAPS_KEY', last4: '1234', updatedAt: 'now' },
      });
    }) as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(
        <KeysPanel
          projectId="p1"
          snapshot={snapshot}
          requested="VITE_SUPABASE_URL"
        />,
      );
    });
    const rows = [...container.querySelectorAll('.keys__row')].map(
      (row) => row.querySelector('label')!.textContent,
    );
    assert.deepEqual(rows, [
      'VITE_SUPABASE_URL browser not set',
      'VITE_MAPS_KEY browser not set',
      'VITE_STRIPE_KEY browser set, ends in wxyz',
    ]);

    const maps = container.querySelectorAll('.keys__row')[1]!;
    await type(maps.querySelector('input')!, 'pk.maps-1234');
    const save = [...maps.querySelectorAll('button')].find(
      (button) => button.textContent === 'Save',
    )!;
    await act(async () => save.click());
    assert.deepEqual(sent, [
      {
        url: '/api/projects/p1/keys',
        method: 'POST',
        body: { name: 'VITE_MAPS_KEY', value: 'pk.maps-1234' },
      },
    ]);
    assert.equal(
      container.querySelectorAll('.keys__row')[1]!.querySelector('label')!
        .textContent,
      'VITE_MAPS_KEY browser set, ends in 1234',
    );
    assert.equal((maps.querySelector('input') as HTMLInputElement).value, '');
    assert.ok(!container.textContent!.includes('pk.maps-1234'));
  });

  it('refuses a value with a space before sending it', async () => {
    let posts = 0;
    globalThis.fetch = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      if ((init?.method ?? 'GET') !== 'GET') posts += 1;
      return reply({ available: true, keys: [] });
    }) as typeof fetch;
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(
        <KeysPanel projectId="p1" snapshot={snapshot} />,
      );
    });
    const row = container.querySelector('.keys__row')!;
    await type(row.querySelector('input')!, 'has space');
    const form = row.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    assert.equal(posts, 0);
    assert.match(
      row.querySelector('[role="alert"]')!.textContent!,
      /no spaces/,
    );
  });

  it('syncs a project with a supabase folder and warns of open tables', async () => {
    const posted: string[] = [];
    let refuse = false;
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      if ((init?.method ?? 'GET') === 'GET') {
        return reply({ available: true, keys: [] });
      }
      posted.push(url);
      return refuse
        ? reply(
            {
              ok: false,
              secrets: 0,
              migrations: [],
              unprotectedTables: [],
              functions: [],
              error: 'Supabase did not accept the access token.',
            },
            502,
          )
        : reply({
            ok: true,
            secrets: 1,
            migrations: ['20261021000001_create_todos.sql'],
            unprotectedTables: ['notes'],
            functions: ['checkout'],
          });
    }) as typeof fetch;
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(
        <KeysPanel
          projectId="p1"
          snapshot={
            {
              revision: 'r1',
              files: [
                { path: '.env.example', content: 'VITE_SUPABASE_URL=\n' },
                {
                  path: 'supabase/functions/.env.example',
                  content: 'STRIPE_SECRET_KEY=\n',
                },
              ],
            } as unknown as ProjectSnapshot
          }
        />,
      );
    });
    const rows = [...container.querySelectorAll('.keys__row')].map(
      (row) => row.querySelector('label')!.textContent,
    );
    assert.deepEqual(rows, [
      'VITE_SUPABASE_URL browser not set',
      'STRIPE_SECRET_KEY secret, Supabase only not set',
      'SUPABASE_ACCESS_TOKEN Supabase access token not set',
    ]);
    // Browser keys in a password field; secrets in a text area, which
    // keeps the line breaks of a PEM key.
    const fields = [...container.querySelectorAll('.keys__row')].map(
      (row) => row.querySelector('input, textarea')!.tagName,
    );
    assert.deepEqual(fields, ['INPUT', 'TEXTAREA', 'TEXTAREA']);
    const button = () =>
      [...container.querySelectorAll('button')].find(
        (b) => b.textContent === 'Sync to Supabase',
      )!;
    await act(async () => button().click());
    assert.deepEqual(posted, ['/api/projects/p1/supabase/sync']);
    const status = container.querySelector('[role="status"]')!.textContent!;
    assert.match(status, /1 secret, 1 migration run, 1 function deployed/);
    assert.match(status, /row level security is off: notes/);

    refuse = true;
    await act(async () => button().click());
    assert.match(
      container.querySelector('[role="alert"]')!.textContent!,
      /did not accept the access token/,
    );
  });

  it('offers Connect Supabase, and shows the connection in place of the token', async () => {
    let stored: { name: string; last4: string; updatedAt: string }[] = [];
    const calls: string[] = [];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      if (url.endsWith('/keys') && method === 'GET') {
        return reply({ available: true, keys: stored, supabaseConnect: true });
      }
      if (url.endsWith('/supabase/projects') && method === 'GET') {
        return reply({
          projects: [
            { ref: 'abcdefghijklmnopqrst', name: 'Shop', region: 'us-east-1' },
          ],
        });
      }
      if (url.endsWith('/supabase/projects')) {
        return reply({
          keys: [
            { name: 'VITE_SUPABASE_URL', last4: 'e.co', updatedAt: 'now' },
            { name: 'VITE_SUPABASE_ANON_KEY', last4: 'ey-1', updatedAt: 'now' },
          ],
        });
      }
      return reply({ ok: true });
    }) as typeof fetch;
    const files = {
      revision: 'r1',
      files: [
        {
          path: '.env.example',
          content: 'VITE_SUPABASE_URL=\nVITE_SUPABASE_ANON_KEY=\n',
        },
        { path: 'supabase/migrations/1_a.sql', content: 'select 1;' },
      ],
    } as unknown as ProjectSnapshot;
    const render = async () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      await act(async () => {
        createRoot(container).render(
          <KeysPanel projectId="p1" snapshot={files} />,
        );
      });
      return container;
    };
    const names = (container: HTMLElement) =>
      [...container.querySelectorAll('.keys__row code')].map(
        (code) => code.textContent,
      );
    const button = (container: HTMLElement, text: string) =>
      [...container.querySelectorAll('button')].find(
        (b) => b.textContent === text,
      );

    const offered = await render();
    assert.ok(button(offered, 'Connect Supabase'));
    assert.deepEqual(names(offered), [
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_ANON_KEY',
      'SUPABASE_ACCESS_TOKEN',
    ]);

    stored = [
      { name: 'SUPABASE_REFRESH_TOKEN', last4: 'abcd', updatedAt: 'then' },
    ];
    const connected = await render();
    assert.match(connected.textContent!, /Connected to Supabase/);
    assert.equal(button(connected, 'Connect Supabase'), undefined);
    assert.deepEqual(names(connected), [
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_ANON_KEY',
    ]);

    await act(async () => button(connected, 'Choose a project')!.click());
    await act(async () => button(connected, 'Use this project')!.click());
    assert.ok(
      calls.includes('POST /api/projects/p1/supabase/projects'),
      calls.join(', '),
    );
    assert.match(connected.textContent!, /The site uses Shop/);
    assert.match(connected.textContent!, /set, ends in ey-1/);

    await act(async () => button(connected, 'Disconnect')!.click());
    assert.ok(
      calls.includes(
        'DELETE /api/projects/p1/keys?name=SUPABASE_REFRESH_TOKEN',
      ),
    );
    assert.ok(button(connected, 'Connect Supabase'));
  });

  it('finishes a return from Supabase once, and not again on the next visit', async () => {
    let stored: { name: string; last4: string; updatedAt: string }[] = [];
    const calls: string[] = [];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      if (url.endsWith('/supabase/connect')) {
        stored = [
          { name: 'SUPABASE_REFRESH_TOKEN', last4: 'abcd', updatedAt: 'now' },
        ];
        return reply({ key: stored[0], projects: [] });
      }
      return reply({ available: true, keys: stored, supabaseConnect: true });
    }) as typeof fetch;
    // The component reads the page's own globals, as a browser has them.
    const page = globalThis as unknown as Record<string, unknown>;
    for (const name of ['sessionStorage', 'history', 'location']) {
      page[name] ??= (window as unknown as Record<string, unknown>)[name];
    }
    window.sessionStorage.setItem('vibld.supabase.state', 's1');
    window.history.replaceState(
      null,
      '',
      '/p/p1?key=SUPABASE_REFRESH_TOKEN#supabase=c1&state=s1',
    );
    // Only a browser reads this project: no supabase folder, no secret.
    const files = {
      revision: 'r1',
      files: [
        {
          path: '.env.example',
          content: 'VITE_SUPABASE_URL=\nVITE_SUPABASE_ANON_KEY=\n',
        },
      ],
    } as unknown as ProjectSnapshot;
    const mount = async () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      await act(async () => {
        root.render(<KeysPanel projectId="p1" snapshot={files} />);
      });
      return { container, root };
    };
    const button = (container: HTMLElement, text: string) =>
      [...container.querySelectorAll('button')].find(
        (b) => b.textContent === text,
      );

    const first = await mount();
    assert.equal(window.location.hash, '');
    assert.equal(
      calls.filter((call) => call.endsWith('/supabase/connect')).length,
      1,
    );
    assert.match(first.container.textContent!, /Connected to Supabase/);
    assert.equal(button(first.container, 'Sync to Supabase'), undefined);
    await act(async () => first.root.unmount());

    // Disconnected elsewhere, then back on the Keys tab.
    stored = [];
    const second = await mount();
    assert.equal(
      calls.filter((call) => call.endsWith('/supabase/connect')).length,
      1,
    );
    assert.ok(button(second.container, 'Connect Supabase'));
    assert.doesNotMatch(second.container.textContent!, /Connected/);
  });
});
