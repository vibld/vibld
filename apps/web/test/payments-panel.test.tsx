import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ProjectSnapshot } from '@vibld/core';

import { PaymentsPanel } from '../src/components/PaymentsPanel.tsx';

/**
 * The Payments tab (D282): the payments the code reads, the owner's Stripe
 * account, and a payment saved with its label and amount in cents.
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
    {
      path: '.env.example',
      content: 'VITE_MAPS_KEY=\nVITE_PAY_TICKET=\nVITE_PAY_DONATE=\n',
    },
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

async function render(view: unknown, sent: { body: unknown }[] = []) {
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') return reply(view);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push({ body });
    return reply({
      item: { ...body, url: 'https://app.example.com/api/pay/pay_x' },
    });
  }) as typeof fetch;
  const container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <PaymentsPanel projectId="p1" snapshot={snapshot} />,
    );
  });
  return container;
}

describe('PaymentsPanel', () => {
  it('lists the payments the code reads, not its keys, and saves one', async () => {
    const sent: { body: unknown }[] = [];
    const container = await render(
      {
        available: true,
        account: {
          connected: true,
          chargesEnabled: true,
          detailsSubmitted: true,
        },
        feePercent: 1,
        items: [
          {
            name: 'VITE_PAY_DONATE',
            label: 'Donation',
            amountCents: null,
            url: 'https://app.example.com/api/pay/pay_d',
          },
        ],
      },
      sent,
    );
    const rows = [...container.querySelectorAll('.keys__row')].map(
      (row) => row.querySelector('label')!.textContent,
    );
    assert.deepEqual(rows, [
      'VITE_PAY_TICKET not set up',
      'VITE_PAY_DONATE Donation, visitor chooses the amount',
    ]);
    assert.match(container.textContent ?? '', /1% of each payment/);

    const ticket = container.querySelectorAll('.keys__row')[0]!;
    const [label, amount] = [
      ...ticket.querySelectorAll<HTMLInputElement>('input[type="text"]'),
    ];
    await type(label!, 'Gala ticket');
    await type(amount!, '45.50');
    await act(async () => {
      ticket
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    assert.deepEqual(sent, [
      {
        body: {
          name: 'VITE_PAY_TICKET',
          label: 'Gala ticket',
          amountCents: 4550,
        },
      },
    ]);
  });

  it('offers to connect Stripe before anything else, and says when payments are off', async () => {
    const unconnected = await render({
      available: true,
      account: {
        connected: false,
        chargesEnabled: false,
        detailsSubmitted: false,
      },
      feePercent: 0,
      items: [],
    });
    assert.ok(
      [...unconnected.querySelectorAll('button')].some(
        (button) => button.textContent === 'Connect Stripe',
      ),
    );
    assert.match(unconnected.textContent ?? '', /No vibld fee/);

    const off = await render({
      available: false,
      account: {
        connected: false,
        chargesEnabled: false,
        detailsSubmitted: false,
      },
      feePercent: 1,
      items: [],
    });
    assert.match(off.textContent ?? '', /not set up on this deployment/);
  });
});
