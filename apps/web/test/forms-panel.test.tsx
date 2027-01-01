import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { FormsPanel } from '../src/components/FormsPanel.tsx';

/**
 * The Forms tab (D281): a published site's responses, newest first, with
 * the email switch, removing one, and the form filter asking the Worker.
 */

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const INBOX = {
  email: true,
  forms: [
    { name: 'volunteer', count: 2, lastAt: '2026-10-27T11:00:00.000Z' },
    { name: 'contact', count: 1, lastAt: '2026-10-27T09:00:00.000Z' },
  ],
  submissions: [
    {
      id: 'b',
      form: 'volunteer',
      createdAt: '2026-10-27T11:00:00.000Z',
      slot: null,
      data: { name: 'Bo', days: ['Sat', 'Sun'] },
    },
    {
      id: 'a',
      form: 'volunteer',
      createdAt: '2026-10-27T10:00:00.000Z',
      slot: null,
      data: { name: 'Ada' },
    },
  ],
  next: null,
};

describe('FormsPanel', () => {
  it('shows responses, switches the email, filters and removes one', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = [];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({
        url,
        method,
        ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      if (method === 'PATCH') return reply({ email: false });
      if (method === 'DELETE') return reply({ ok: true });
      return reply(INBOX);
    }) as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<FormsPanel projectId="p1" />);
    });

    assert.match(container.textContent ?? '', /Bo/);
    assert.match(container.textContent ?? '', /Sat, Sun/);
    assert.match(container.textContent ?? '', /All forms \(3\)/);

    const email = container.querySelector(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    assert.equal(email.checked, true);
    await act(async () => {
      email.click();
    });
    assert.deepEqual(calls.at(-1), {
      url: '/api/projects/p1/forms',
      method: 'PATCH',
      body: { email: false },
    });
    assert.equal(email.checked, false);

    const remove = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Remove',
    )!;
    await act(async () => {
      remove.click();
    });
    assert.notEqual(calls.at(-1)?.method, 'DELETE', 'asks first');
    await act(async () => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Delete response')!
        .click();
    });
    assert.deepEqual(calls.at(-1), {
      url: '/api/projects/p1/forms?id=b',
      method: 'DELETE',
    });
    assert.doesNotMatch(container.textContent ?? '', /Bo/);

    const select = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      select.value = 'contact';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(calls.at(-1)?.url, '/api/projects/p1/forms?form=contact');
    container.remove();
  });

  it("sets a quote request's status and filters by it (D304)", async () => {
    const calls: { url: string; method: string; body?: unknown }[] = [];
    const quotes = {
      ...INBOX,
      forms: [{ name: 'quote', count: 1, lastAt: '2026-10-27T11:00:00.000Z' }],
      submissions: [
        {
          id: 'q',
          form: 'quote',
          createdAt: '2026-10-27T11:00:00.000Z',
          slot: null,
          status: 'new',
          data: { job: 'Roof' },
        },
      ],
    };
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({
        url,
        method,
        ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      if (method === 'PATCH') return reply({ id: 'q', status: 'quoted' });
      return reply(quotes);
    }) as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<FormsPanel projectId="p1" />);
    });
    const status = container.querySelector(
      '.forms-inbox__status select',
    ) as HTMLSelectElement;
    assert.equal(status.value, 'new');
    await act(async () => {
      status.value = 'quoted';
      status.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.deepEqual(calls.at(-1), {
      url: '/api/projects/p1/forms',
      method: 'PATCH',
      body: { id: 'q', status: 'quoted' },
    });
    assert.equal(
      (
        container.querySelector(
          '.forms-inbox__status select',
        ) as HTMLSelectElement
      ).value,
      'quoted',
    );

    // The status filter shows once the quote form is picked.
    const formSelect = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      formSelect.value = 'quote';
      formSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const filter = container.querySelectorAll(
      '.forms-inbox__bar select',
    )[1] as HTMLSelectElement;
    await act(async () => {
      filter.value = 'won';
      filter.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(
      calls.at(-1)?.url,
      '/api/projects/p1/forms?form=quote&status=won',
    );
    container.remove();
  });

  it('drops a request marked out of the status the list shows', async () => {
    const quotes = {
      ...INBOX,
      forms: [{ name: 'quote', count: 1, lastAt: '2026-10-27T11:00:00.000Z' }],
      submissions: [
        {
          id: 'q',
          form: 'quote',
          createdAt: '2026-10-27T11:00:00.000Z',
          slot: null,
          status: 'new',
          data: { job: 'Roof' },
        },
      ],
    };
    globalThis.fetch = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) =>
      init?.method === 'PATCH'
        ? reply({ id: 'q', status: 'quoted' })
        : reply(quotes)) as typeof fetch;
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<FormsPanel projectId="p1" />);
    });
    const formSelect = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      formSelect.value = 'quote';
      formSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const filter = container.querySelectorAll(
      '.forms-inbox__bar select',
    )[1] as HTMLSelectElement;
    await act(async () => {
      filter.value = 'new';
      filter.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(container.querySelectorAll('.forms-inbox__item').length, 1);
    const status = container.querySelector(
      '.forms-inbox__status select',
    ) as HTMLSelectElement;
    await act(async () => {
      status.value = 'quoted';
      status.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(container.querySelectorAll('.forms-inbox__item').length, 0);
    container.remove();
  });

  it('keeps a list asked for under another filter while a mark saves', async () => {
    const row = (id: string, status: string) => ({
      id,
      form: 'quote',
      createdAt: '2026-10-27T11:00:00.000Z',
      slot: null,
      status,
      data: { job: 'Roof' },
    });
    const forms = [
      { name: 'quote', count: 2, lastAt: '2026-10-27T11:00:00.000Z' },
    ];
    let release: (() => void) | undefined;
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      if (init?.method === 'PATCH') {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return reply({ id: 'a', status: 'quoted' });
      }
      const quoted = String(input).includes('status=quoted');
      return reply({
        ...INBOX,
        forms,
        submissions: [quoted ? row('b', 'quoted') : row('a', 'new')],
      });
    }) as typeof fetch;
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<FormsPanel projectId="p1" />);
    });
    const formSelect = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      formSelect.value = 'quote';
      formSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const filter = () =>
      container.querySelectorAll(
        '.forms-inbox__bar select',
      )[1] as HTMLSelectElement;
    await act(async () => {
      filter().value = 'new';
      filter().dispatchEvent(new Event('change', { bubbles: true }));
    });
    const status = container.querySelector(
      '.forms-inbox__status select',
    ) as HTMLSelectElement;
    await act(async () => {
      status.value = 'quoted';
      status.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      filter().value = 'quoted';
      filter().dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      release?.();
    });
    assert.equal(container.querySelectorAll('.forms-inbox__item').length, 1);
    container.remove();
  });

  it('shows no status on other forms', async () => {
    globalThis.fetch = (async () => reply(INBOX)) as typeof fetch;
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<FormsPanel projectId="p1" />);
    });
    assert.equal(container.querySelector('.forms-inbox__status'), null);
    container.remove();
  });

  it('drops older responses asked for under another filter', async () => {
    let releaseOlder: (() => void) | undefined;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('before=')) {
        await new Promise<void>((resolve) => (releaseOlder = resolve));
        return reply({
          ...INBOX,
          submissions: [
            { ...INBOX.submissions[1], id: 'old', data: { name: 'Old' } },
          ],
          next: null,
        });
      }
      if (url.includes('form=contact')) {
        return reply({
          ...INBOX,
          submissions: [
            {
              id: 'c',
              form: 'contact',
              createdAt: '2026-10-27T09:00:00.000Z',
              slot: null,
              data: { name: 'Cy' },
            },
          ],
          next: null,
        });
      }
      return reply({ ...INBOX, next: 'cursor' });
    }) as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<FormsPanel projectId="p1" />);
    });
    const older = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Show older',
    )!;
    await act(async () => {
      older.click();
    });
    const select = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      select.value = 'contact';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.match(container.textContent ?? '', /Cy/);
    await act(async () => {
      releaseOlder!();
    });
    assert.match(container.textContent ?? '', /Cy/);
    assert.doesNotMatch(container.textContent ?? '', /Old/);
    container.remove();
  });

  it('goes back to all forms when the filtered form loses its last response', async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      urls.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'DELETE') return reply({ ok: true });
      if (url.includes('form=contact')) {
        return reply({
          ...INBOX,
          submissions: [
            {
              id: 'c',
              form: 'contact',
              createdAt: '2026-10-27T09:00:00.000Z',
              slot: null,
              data: { name: 'Cy' },
            },
          ],
        });
      }
      return reply(INBOX);
    }) as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<FormsPanel projectId="p1" />);
    });
    const select = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      select.value = 'contact';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const remove = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Remove',
    )!;
    await act(async () => {
      remove.click();
    });
    await act(async () => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Delete response')!
        .click();
    });
    assert.equal(urls.at(-1), 'GET /api/projects/p1/forms');
    assert.equal(
      (container.querySelector('select') as HTMLSelectElement).value,
      '',
    );
    assert.match(container.textContent ?? '', /Bo/);
    container.remove();
  });

  it('says when there are none yet', async () => {
    globalThis.fetch = (async () =>
      reply({
        email: true,
        forms: [],
        submissions: [],
        next: null,
      })) as typeof fetch;
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<FormsPanel projectId="p1" />);
    });
    assert.match(container.textContent ?? '', /No responses yet/);
    assert.equal(container.querySelector('select'), null);
    container.remove();
  });

  it('shows a sign-up sheet as a roster, and switches confirmations (D328)', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = [];
    const row = (id: string, slot: string | null, name: string, more = {}) => ({
      id,
      form: 'volunteer',
      createdAt: '2026-10-27T11:00:00.000Z',
      slot,
      data: { full_name: name, shift: slot ?? '8 AM', phone: '555-0100' },
      ...more,
    });
    const responses = [
      row('a', '8 AM', 'Ada'),
      row('b', '8 AM', 'Bo'),
      row('c', null, 'Cy', { canceledAt: '2026-10-27T12:00:00.000Z' }),
      row('d', 'Dawn', 'Dee'),
    ];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({
        url,
        method,
        ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      if (method === 'PATCH') return reply({ confirmations: false });
      if (url.includes('format=json')) return reply({ responses });
      return reply({
        ...INBOX,
        confirmations: true,
        // What is live. The checkpoint below has other limits, unpublished.
        limits: JSON.stringify({
          forms: {
            volunteer: {
              slots: { field: 'shift', options: { '8 AM': 12, '10 AM': 3 } },
            },
          },
        }),
        submissions: responses,
      });
    }) as typeof fetch;

    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(
        <FormsPanel
          projectId="p1"
          snapshot={{
            revision: 'r1',
            files: [
              {
                path: 'public/vibld.forms.json',
                content: JSON.stringify({
                  forms: {
                    volunteer: {
                      slots: {
                        field: 'shift',
                        options: { '8 AM': 20 },
                      },
                    },
                  },
                }),
              },
            ],
          }}
        />,
      );
    });
    assert.match(container.textContent ?? '', /Canceled by the visitor/);

    const [, confirmations] = container.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    assert.equal(confirmations!.checked, true);
    await act(async () => confirmations!.click());
    assert.deepEqual(calls.at(-1)?.body, { confirmations: false });
    assert.equal(confirmations!.checked, false);

    const roster = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Roster',
    )!;
    await act(async () => roster.click());
    const text = container.querySelector('.roster')?.textContent ?? '';
    assert.match(text, /8 AM 2 of 12 filled/);
    assert.match(text, /10 AM 0 of 3 filledNobody yet/);
    assert.match(text, /Dawn 1 signed up, no longer on the sheet/);
    assert.match(text, /Ada 555-0100/);
    assert.doesNotMatch(text, /Cy/);
    // The printed copy sits outside the builder, so it can print alone.
    assert.match(
      document.querySelector('body > .roster-print')?.textContent ?? '',
      /Roster: volunteer.*Ada/,
    );
    await act(async () => roster.click());
    assert.equal(document.querySelector('.roster-print'), null);
    container.remove();
  });
});
