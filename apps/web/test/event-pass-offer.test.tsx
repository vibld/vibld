import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import {
  EventPassOffer,
  EventPassStatus,
} from '../src/components/EventPassOffer.tsx';

/** The Event pass offer beside a Free site's domain settings (D297). */

async function mount(node: React.ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(node);
  });
  return container;
}

describe('EventPassOffer', () => {
  it('opens Checkout for this project', async () => {
    const asked: unknown[] = [];
    const went: string[] = [];
    const container = await mount(
      <EventPassOffer
        projectId="p1"
        checkout={async (option) => {
          asked.push(option);
          return 'https://checkout.stripe.com/x';
        }}
        go={(url) => went.push(url)}
      />,
    );
    assert.match(container.textContent!, /\$49 one time/);
    await act(async () => container.querySelector('button')!.click());
    assert.deepEqual(asked, [{ kind: 'event-pass', projectId: 'p1' }]);
    assert.deepEqual(went, ['https://checkout.stripe.com/x']);
  });

  it('offers 12 more months on a project that has a pass', async () => {
    const asked: unknown[] = [];
    const container = await mount(
      <EventPassOffer
        projectId="p1"
        renew
        checkout={async (option) => {
          asked.push(option);
          return 'https://checkout.stripe.com/x';
        }}
        go={() => {}}
      />,
    );
    assert.match(container.textContent!, /adds 12 months from the day/);
    const button = container.querySelector('button')!;
    assert.equal(button.textContent, 'Add 12 months');
    await act(async () => button.click());
    assert.deepEqual(asked, [{ kind: 'event-pass', projectId: 'p1' }]);
  });

  it('says why when Checkout could not start', async () => {
    const container = await mount(
      <EventPassOffer
        projectId="p1"
        checkout={async () => {
          throw new Error('Not found.');
        }}
        go={() => assert.fail('went somewhere')}
      />,
    );
    await act(async () => container.querySelector('button')!.click());
    assert.equal(
      container.querySelector('[role="alert"]')!.textContent,
      'Not found.',
    );
    assert.equal(container.querySelector('button')!.disabled, false);
  });

  it('shows when a pass ends', async () => {
    const container = await mount(
      <EventPassStatus endsAt="2027-10-27T02:00:00.000Z" />,
    );
    assert.equal(container.textContent, 'Event pass until October 27, 2027.');
  });
});
