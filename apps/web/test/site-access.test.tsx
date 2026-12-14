import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { SiteAccess } from '../src/components/SiteAccess.tsx';
import type { ProjectAccess } from '../src/projects/projects-client.ts';

/**
 * Who can open the published site, in the Ship menu (D295): saved as soon
 * as a mode is picked, except a password, which waits for one.
 */

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const PUBLIC: ProjectAccess = {
  mode: 'public',
  passwordSet: false,
  linkKey: null,
  link: null,
};

/** A Worker that applies each save and answers with the result. */
function worker(start: ProjectAccess) {
  const sent: unknown[] = [];
  let access = start;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    sent.push(body);
    const change = body.access;
    access = {
      ...access,
      ...(change.mode ? { mode: change.mode } : {}),
      ...(change.password ? { passwordSet: true } : {}),
      ...(change.mode === 'link' || change.newLink
        ? { linkKey: change.newLink ? 'k2' : (access.linkKey ?? 'k1') }
        : {}),
    };
    return reply({
      project: {
        id: 'p1',
        name: 'Wedding',
        archived: false,
        editedAt: '2026-10-27T00:00:00.000Z',
        settings: {},
        access,
      },
    });
  }) as typeof fetch;
  return sent;
}

async function mount(access?: ProjectAccess, siteUrl: string | null = null) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <SiteAccess projectId="p1" access={access} siteUrl={siteUrl} />,
    );
  });
  const radio = (mode: string) =>
    container.querySelector<HTMLInputElement>(`input[value="${mode}"]`)!;
  return { container, radio };
}

describe('SiteAccess', () => {
  it('is open to anyone when the Worker does not say', async () => {
    const { radio } = await mount();
    assert.equal(radio('public').checked, true);
  });

  it('makes a private link and shows it on the site address', async () => {
    const sent = worker(PUBLIC);
    const { container, radio } = await mount(
      PUBLIC,
      'https://acme.vibld-preview.dev/',
    );
    await act(async () => radio('link').click());
    assert.deepEqual(sent, [{ access: { mode: 'link' } }]);
    const shown = container.querySelector<HTMLInputElement>(
      'input[aria-label="Private link"]',
    )!;
    assert.equal(shown.value, 'https://acme.vibld-preview.dev/?key=k1');
    const renew = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Make a new link',
    )!;
    await act(async () => renew.click());
    assert.deepEqual(sent[1], { access: { newLink: true } });
    assert.equal(
      container.querySelector<HTMLInputElement>(
        'input[aria-label="Private link"]',
      )!.value,
      'https://acme.vibld-preview.dev/?key=k2',
    );
  });

  it('builds the link on the address on screen, not the one it was saved with', async () => {
    // A site moved to another address (D238) keeps its key.
    const { container } = await mount(
      {
        mode: 'link',
        passwordSet: false,
        linkKey: 'k1',
        link: 'https://old.vibld-preview.dev/?key=k1',
      },
      'https://new.vibld-preview.dev/',
    );
    assert.equal(
      container.querySelector<HTMLInputElement>(
        'input[aria-label="Private link"]',
      )!.value,
      'https://new.vibld-preview.dev/?key=k1',
    );
  });

  it('waits for a password before making the site ask for one', async () => {
    const sent = worker(PUBLIC);
    const { container, radio } = await mount(PUBLIC);
    await act(async () => radio('password').click());
    assert.deepEqual(sent, []);
    const field = container.querySelector<HTMLInputElement>(
      'input[type="password"]',
    )!;
    const form = container.querySelector('form')!;
    const type = async (value: string) => {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!;
        setter.call(field, value);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };
    await type('short');
    await act(async () => form.requestSubmit());
    assert.deepEqual(sent, []);
    assert.match(
      container.querySelector('[role="alert"]')!.textContent!,
      /at least 6/,
    );
    await type('june wedding');
    await act(async () => form.requestSubmit());
    assert.deepEqual(sent, [
      { access: { mode: 'password', password: 'june wedding' } },
    ]);
    assert.match(container.textContent!, /Visitors are asked for the password/);
  });

  it('locks the private modes without a paid plan or an Event pass (D299)', async () => {
    const { container, radio } = await mount({
      ...PUBLIC,
      privateAllowed: false,
    });
    assert.equal(radio('public').disabled, false);
    assert.equal(radio('link').disabled, true);
    assert.equal(radio('password').disabled, true);
    assert.match(container.textContent!, /Build or Ship plan/);
    assert.ok(
      [...container.querySelectorAll('button')].some(
        (button) => button.textContent === 'Buy an Event pass',
      ),
    );
  });

  it('offers the Event pass whether or not the site is live, domain included', async () => {
    // The custom domain panel points here rather than offering it again,
    // so a live site, or one taken down or held, still sees the offer.
    const { container } = await mount(
      { ...PUBLIC, privateAllowed: false },
      'https://acme.vibld-preview.dev/',
    );
    assert.match(container.textContent!, /use your own domain/);
    assert.equal(
      [...container.querySelectorAll('button')].filter(
        (button) => button.textContent === 'Buy an Event pass',
      ).length,
      1,
    );
  });

  it('keeps a lapsed private site its mode and lets it open to anyone', async () => {
    const { radio } = await mount({
      mode: 'link',
      passwordSet: false,
      linkKey: 'k1',
      link: null,
      privateAllowed: false,
    });
    assert.equal(radio('link').checked, true);
    assert.equal(radio('link').disabled, false);
    assert.equal(radio('public').disabled, false);
    assert.equal(radio('password').disabled, true);
  });

  it('opens every mode on a paid plan or with an Event pass', async () => {
    const { radio } = await mount({ ...PUBLIC, privateAllowed: true });
    assert.equal(radio('link').disabled, false);
    assert.equal(radio('password').disabled, false);
  });

  it('goes back to what was saved when a save fails', async () => {
    globalThis.fetch = (async () =>
      reply({ error: 'Not found.' }, 404)) as typeof fetch;
    const { container, radio } = await mount(PUBLIC);
    await act(async () => radio('link').click());
    assert.equal(radio('public').checked, true);
    assert.ok(container.querySelector('[role="alert"]'));
  });
});
