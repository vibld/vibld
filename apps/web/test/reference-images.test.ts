import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  REFERENCE_IMAGE_TTL_MS,
  checkReferenceImages,
  deleteReferenceImages,
  handleReferenceImages,
  loadReferenceImages,
  parseReferenceImages,
  MAX_OUTSTANDING_REFERENCE_IMAGES,
  referenceImageKey,
  sweepReferenceImages,
} from '../worker/reference-images.ts';
import type { PrincipalGranted } from '../worker/principal.ts';
import { InMemoryR2Bucket } from './fakes/memory-r2.ts';

/**
 * `/api/reference-images` and the life of a screenshot attached to one
 * build (D251): uploaded, named by the build, read by its outline step,
 * deleted after it, and swept a day later if no build used it.
 */

const ORIGIN = 'https://app.vibld.com';
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3, 4,
]);
const GIF = new TextEncoder().encode('GIF89a......');
const ID_A = '0f8fad5b-d9cb-469f-a165-70867728950e';
const ID_B = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

const as = (userId: string) => async () =>
  ({ denied: null, principal: { userId } }) as unknown as PrincipalGranted;

function upload(body: Uint8Array, headers: Record<string, string> = {}) {
  return new Request(`${ORIGIN}/api/reference-images`, {
    method: 'POST',
    headers: { 'content-type': 'image/png', origin: ORIGIN, ...headers },
    body: body as BodyInit,
  });
}

describe('uploading a screenshot', () => {
  it('stores a PNG under the caller, typed from its bytes', async () => {
    const bucket = new InMemoryR2Bucket();
    const response = await handleReferenceImages(
      upload(PNG, { 'content-type': 'application/octet-stream' }),
      { PROJECT_CONTENT: bucket },
      as('user_a'),
      { newId: () => ID_A },
    );
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      id: ID_A,
      mediaType: 'image/png',
    });
    assert.equal(
      bucket.contentTypeOf(referenceImageKey('user_a', ID_A)),
      'image/png',
    );
  });

  it('refuses a type the model cannot read, whatever it claims', async () => {
    const response = await handleReferenceImages(
      upload(GIF),
      { PROJECT_CONTENT: new InMemoryR2Bucket() },
      as('user_a'),
    );
    assert.equal(response.status, 415);
  });

  it('refuses a file over 4 MB', async () => {
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    big.set(PNG);
    const response = await handleReferenceImages(
      upload(big),
      { PROJECT_CONTENT: new InMemoryR2Bucket() },
      as('user_a'),
    );
    assert.equal(response.status, 413);
  });

  it('refuses more once an account holds its limit of unused uploads', async () => {
    const bucket = new InMemoryR2Bucket();
    for (let i = 0; i < MAX_OUTSTANDING_REFERENCE_IMAGES; i += 1) {
      await bucket.put(referenceImageKey('user_a', `held-${i}`), PNG);
    }
    const full = await handleReferenceImages(
      upload(PNG),
      { PROJECT_CONTENT: bucket },
      as('user_a'),
    );
    assert.equal(full.status, 429);
    // Another account's uploads are its own.
    const other = await handleReferenceImages(
      upload(PNG),
      { PROJECT_CONTENT: bucket },
      as('user_b'),
    );
    assert.equal(other.status, 201);
  });

  it('refuses a cross-site origin before asking who the caller is', async () => {
    let asked = false;
    const response = await handleReferenceImages(
      upload(PNG, { origin: 'https://evil.example' }),
      { PROJECT_CONTENT: new InMemoryR2Bucket() },
      async () => {
        asked = true;
        return as('user_a')();
      },
    );
    assert.equal(response.status, 403);
    assert.equal(asked, false);
  });
});

describe('naming screenshots on a build request', () => {
  it('takes up to three, each with an optional choice of what to take', () => {
    assert.deepEqual(
      parseReferenceImages({
        referenceImages: [{ id: ID_A, takeFrom: 'hero layout' }, { id: ID_B }],
      }),
      {
        ok: true,
        value: [{ id: ID_A, takeFrom: 'hero layout' }, { id: ID_B }],
      },
    );
    assert.deepEqual(parseReferenceImages({}), { ok: true, value: [] });
  });

  it('refuses more than three, a bad or repeated id, or an unknown choice', () => {
    const ids = [
      ID_A,
      ID_B,
      '1b4e28ba-2fa1-41d2-883f-0016d3cca427',
      'a3bb189e-8bf9-4888-9912-ace4e6543002',
    ];
    for (const referenceImages of [
      ids.map((id) => ({ id })),
      [{ id: 'not-a-uuid' }],
      [{ id: ID_A }, { id: ID_A }],
      [{ id: ID_A, takeFrom: 'the logo' }],
      'one',
    ]) {
      const parsed = parseReferenceImages({ referenceImages });
      assert.equal(parsed.ok, false, JSON.stringify(referenceImages));
    }
  });
});

describe('a build reading and dropping its screenshots', () => {
  it('reads only the caller’s own, as base64 with their type', async () => {
    const bucket = new InMemoryR2Bucket();
    await bucket.put(referenceImageKey('user_a', ID_A), PNG, {
      httpMetadata: { contentType: 'image/png' },
    });
    assert.equal(
      await checkReferenceImages(bucket, 'user_a', [{ id: ID_A }]),
      true,
    );
    assert.equal(
      await checkReferenceImages(bucket, 'user_b', [{ id: ID_A }]),
      false,
    );
    const [image] = await loadReferenceImages(bucket, 'user_a', [
      { id: ID_A, takeFrom: 'navigation' },
    ]);
    assert.equal(image!.mediaType, 'image/png');
    assert.equal(image!.takeFrom, 'navigation');
    assert.deepEqual(new Uint8Array(Buffer.from(image!.data, 'base64')), PNG);
    await assert.rejects(
      loadReferenceImages(bucket, 'user_b', [{ id: ID_A }]),
      /no longer stored/,
    );
  });

  it('deletes them after the build, and sweeps the ones no build used', async () => {
    const bucket = new InMemoryR2Bucket();
    const start = Date.parse('2026-10-21T00:00:00Z');
    bucket.now = () => new Date(start);
    await bucket.put(referenceImageKey('user_a', ID_A), PNG);
    await bucket.put(referenceImageKey('user_a', ID_B), PNG);
    await bucket.put('snapshots/keep', 'other');
    await deleteReferenceImages(bucket, 'user_a', [{ id: ID_A }]);
    assert.deepEqual(bucket.keys().sort(), [
      referenceImageKey('user_a', ID_B),
      'snapshots/keep',
    ]);
    assert.equal(await sweepReferenceImages(bucket, start + 60_000), 0);
    assert.equal(
      await sweepReferenceImages(bucket, start + REFERENCE_IMAGE_TTL_MS + 1),
      1,
    );
    assert.deepEqual(bucket.keys(), ['snapshots/keep']);
  });
});
