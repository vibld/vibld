import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { SiteBadge } from '../src/components/SiteBadge.tsx';

/**
 * The "Built with vibld" switch in the Ship menu (D237): on unless the
 * owner switched it off, saved as soon as it changes, and put back when the
 * save fails.
 */

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function mount(badge?: boolean) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(<SiteBadge projectId="p1" badge={badge} />);
  });
  const box = container.querySelector<HTMLInputElement>(
    'input[type="checkbox"]',
  )!;
  return { container, box };
}

describe('SiteBadge', () => {
  it('is on when the Worker does not say', async () => {
    const { box } = await mount();
    assert.equal(box.checked, true);
  });

  it('saves the change at once and shows what was saved', async () => {
    const sent: unknown[] = [];
    globalThis.fetch = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const body = JSON.parse(String(init?.body));
      sent.push(body);
      return reply({
        project: {
          id: 'p1',
          name: 'Bakery',
          archived: false,
          editedAt: '2026-10-12T00:00:00.000Z',
          settings: {},
          badge: body.badge,
        },
      });
    }) as typeof fetch;
    const { box } = await mount(true);
    await act(async () => box.click());
    assert.deepEqual(sent, [{ badge: false }]);
    assert.equal(box.checked, false);
  });

  it('puts the box back and says why when the save fails', async () => {
    globalThis.fetch = (async () =>
      reply({ error: 'Not found.' }, 404)) as typeof fetch;
    const { box, container } = await mount(false);
    await act(async () => box.click());
    assert.equal(box.checked, false);
    assert.ok(container.querySelector('[role="alert"]'));
  });
});
