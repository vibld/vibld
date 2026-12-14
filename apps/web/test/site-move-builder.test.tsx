import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { SiteMove } from '../src/components/SiteMove.tsx';
import type { ProjectSite } from '../src/projects/projects-client.ts';

/**
 * "Use an address from another project" in the Ship menu (D238): the
 * other projects' addresses to choose from, a sentence naming what comes
 * down, and the moved site handed up once the move lands.
 */

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function project(id: string, name: string, slug: string | null) {
  return {
    id,
    name,
    archived: false,
    editedAt: '2026-10-12T00:00:00.000Z',
    settings: {},
    site: slug
      ? { slug, state: 'live', url: `https://${slug}.vibld-preview.dev/` }
      : null,
  };
}

describe('SiteMove', () => {
  it("lists the other projects' addresses, says what comes down, and moves one", async () => {
    const sent: { url: string; body: unknown }[] = [];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      if (url === '/api/projects') {
        return reply({
          projects: [
            project('new', 'Northlight v2', 'northlight-app'),
            project('old', 'Northlight', 'northlight'),
            project('none', 'Draft', null),
          ],
          limits: { tier: 'free', active: 3, maxActive: 10 },
        });
      }
      sent.push({ url, body: JSON.parse(String(init?.body)) });
      return reply({
        site: {
          slug: 'northlight',
          state: 'down',
          url: 'https://northlight.vibld-preview.dev/',
        },
      });
    }) as typeof fetch;
    const moved: ProjectSite[] = [];
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(
        <SiteMove
          projectId="new"
          slug="northlight-app"
          onMoved={(site) => moved.push(site)}
        />,
      );
    });
    const details = container.querySelector('details')!;
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
    const options = [...container.querySelectorAll('option')].map(
      (option) => option.value,
    );
    assert.deepEqual(options, ['', 'northlight']);
    const select = container.querySelector('select')!;
    await act(async () => {
      select.value = 'northlight';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const sentence = container.querySelector('[role="status"]')!.textContent!;
    assert.match(
      sentence,
      /https:\/\/northlight\.vibld-preview\.dev\/ moves to this project/,
    );
    assert.match(sentence, /northlight-app, goes to Northlight/);
    const button = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Move address',
    )!;
    await act(async () => button.click());
    assert.deepEqual(sent, [
      { url: '/api/projects/new/site/move', body: { slug: 'northlight' } },
    ]);
    assert.deepEqual(moved, [
      {
        slug: 'northlight',
        state: 'down',
        url: 'https://northlight.vibld-preview.dev/',
      },
    ]);
  });
});
