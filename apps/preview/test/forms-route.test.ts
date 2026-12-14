import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { previewFormResponse } from '../worker/forms-route.ts';

const HOST = 'https://5173-abc-tok.vibld-preview.dev';

describe('forms in a preview (D281)', () => {
  it('answers a script with ok and keeps nothing', async () => {
    const response = previewFormResponse(
      new Request(`${HOST}/__vibld/forms/rsvp`, {
        method: 'POST',
        headers: { accept: 'application/json', 'sec-fetch-mode': 'cors' },
        body: 'name=x',
      }),
    )!;
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, preview: true });
  });

  it('sends a plain post back to its page', () => {
    const response = previewFormResponse(
      new Request(`${HOST}/__vibld/forms/rsvp`, {
        method: 'POST',
        headers: { 'sec-fetch-mode': 'navigate', referer: `${HOST}/events` },
        body: 'name=x',
      }),
    )!;
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/events?submitted=rsvp');
  });

  it('has no counts, and leaves other paths alone', () => {
    assert.equal(
      previewFormResponse(new Request(`${HOST}/__vibld/forms/potluck/slots`))!
        .status,
      404,
    );
    assert.equal(previewFormResponse(new Request(`${HOST}/contact`)), null);
  });
});
