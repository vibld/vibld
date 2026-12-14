import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { FakeModelProvider } from '@vibld/core';
import type { GenerationPlan } from '@vibld/core';

import { ReferenceScreenshots } from '../src/components/ReferenceScreenshots.tsx';
import {
  referenceImagesBody,
  screenshotProblem,
  uploadScreenshot,
} from '../src/generation/reference-images-client.ts';
import type { AttachedScreenshot } from '../src/generation/reference-images-client.ts';
import { BuilderSession } from '../src/generation/session.ts';

/** Reference screenshots in the builder (D251). */

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_2 = '22222222-2222-4222-8222-222222222222';

function shot(over: Partial<AttachedScreenshot> = {}): AttachedScreenshot {
  return {
    id: ID_1,
    name: 'hero.png',
    takeFrom: '',
    previewUrl: 'data:image/png;base64,',
    ...over,
  };
}

describe('a screenshot before it is uploaded', () => {
  it('is refused for a type the model cannot read, or over 4 MB', () => {
    assert.equal(screenshotProblem({ type: 'image/png', size: 10 }), null);
    assert.match(
      screenshotProblem({ type: 'image/gif', size: 10 })!,
      /PNG, JPEG or WebP/,
    );
    assert.match(
      screenshotProblem({ type: 'image/png', size: 5 * 1024 * 1024 })!,
      /under 4 MB/,
    );
  });

  it('is uploaded as the raw body, and answers with its id', async () => {
    const seen: RequestInit[] = [];
    const result = await uploadScreenshot(
      new Blob(['x'], { type: 'image/png' }),
      (async (_url: string, init: RequestInit) => {
        seen.push(init);
        return new Response(JSON.stringify({ id: ID_1 }), { status: 201 });
      }) as unknown as typeof fetch,
      async () => 'token',
    );
    assert.deepEqual(result, { ok: true, id: ID_1 });
    assert.equal(
      (seen[0]!.headers as Record<string, string>)['content-type'],
      'image/png',
    );
  });

  it('reports a failed sign-in token as an upload error, not a throw', async () => {
    const result = await uploadScreenshot(
      new Blob(['x'], { type: 'image/png' }),
      (async () => new Response('{}')) as unknown as typeof fetch,
      async () => {
        throw new Error('token unavailable');
      },
    );
    assert.equal(result.ok, false);
  });

  it('names only what to take from it, and nothing when that is the layout', () => {
    assert.deepEqual(
      referenceImagesBody([
        shot(),
        shot({ id: ID_2, takeFrom: 'pricing layout' }),
      ]),
      [{ id: ID_1 }, { id: ID_2, takeFrom: 'pricing layout' }],
    );
  });
});

describe('the session and the screenshots', () => {
  function createSession() {
    const built: unknown[][] = [];
    let tick = 0;
    const session = new BuilderSession({
      delay: async () => {},
      now: () => (tick += 1),
      stageDelayMs: 0,
      resolveProvider: (async (plan: GenerationPlan, ...rest: unknown[]) => {
        built.push(rest);
        // The Worker answering with the build's id: the build has them now.
        (rest[9] as (id: string) => void)('run-1');
        return new FakeModelProvider([plan]);
      }) as never,
    });
    session.setGeneration('model');
    return { session, built };
  }

  it('sends them with the next build, and lets go of them once it starts', async () => {
    const { session, built } = createSession();
    session.setReferenceImages([shot({ takeFrom: 'hero layout' })]);
    await session.submit('a compliance tool for small businesses');
    assert.deepEqual(built[0]![12], [{ id: ID_1, takeFrom: 'hero layout' }]);
    assert.deepEqual(session.getState().referenceImages, []);
  });

  it('drops a change made from a list another project has since replaced', async () => {
    const { session } = createSession();
    const before = [shot()];
    session.setReferenceImages(before);
    // Started over while an upload ran: the session's list is a new one.
    session.reset();
    session.setReferenceImages([...before, shot({ id: ID_2 })], before);
    assert.deepEqual(session.getState().referenceImages, []);
  });

  it('lets go of their previews when the session starts over', async () => {
    const { session } = createSession();
    const revoked: string[] = [];
    const original = URL.revokeObjectURL;
    URL.revokeObjectURL = (url: string) => void revoked.push(url);
    try {
      session.setReferenceImages([shot({ previewUrl: 'blob:one' })]);
      session.reset();
    } finally {
      URL.revokeObjectURL = original;
    }
    assert.deepEqual(revoked, ['blob:one']);
  });

  it('sends none when none are attached, as before', async () => {
    const { session, built } = createSession();
    await session.submit('a bakery');
    assert.equal(built[0]![12], null);
  });
});

describe('the screenshots option', () => {
  let unmount: (() => void) | null = null;
  afterEach(() => {
    unmount?.();
    unmount = null;
  });

  async function mount(props: {
    value?: AttachedScreenshot[];
    canRead?: boolean;
    upload?: (file: File) => ReturnType<typeof uploadScreenshot>;
  }) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const changes: AttachedScreenshot[][] = [];
    const busy: boolean[] = [];
    const froms: AttachedScreenshot[][] = [];
    let root!: Root;
    await act(async () => {
      root = createRoot(container);
      root.render(
        <ReferenceScreenshots
          value={props.value ?? []}
          onChange={(list, from) => {
            changes.push(list);
            froms.push(from);
          }}
          canRead={props.canRead ?? true}
          disabled={false}
          onBusyChange={(b) => busy.push(b)}
          {...(props.upload ? { upload: props.upload } : {})}
        />,
      );
    });
    unmount = () => {
      act(() => root.unmount());
      container.remove();
    };
    return { container, changes, busy, froms };
  }

  it('says when an upload is running, so Send can wait for it', async () => {
    let finish!: () => void;
    const view = await mount({
      upload: () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, id: ID_1 });
        }),
      value: [shot({ id: ID_2 })],
    });
    const input =
      view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['x'], 'hero.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', {
      value: [file],
      configurable: true,
    });
    URL.createObjectURL ??= () => 'blob:test';
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.deepEqual(view.busy, [true]);
    assert.equal(view.changes.length, 0);
    // The attached one cannot change under the upload, which adds to the
    // list as it was when the upload began.
    const remove = [...view.container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Remove',
    )!;
    assert.equal(remove.disabled, true);
    await act(async () => finish());
    assert.deepEqual(view.busy, [true, false]);
    assert.deepEqual(
      view.changes.at(-1)!.map((s) => s.id),
      [ID_2, ID_1],
    );
    // Named as made from the list the upload began with.
    assert.deepEqual(
      view.froms.at(-1)!.map((s) => s.id),
      [ID_2],
    );
  });

  it('is not offered for a model that cannot read images', async () => {
    const view = await mount({ canRead: false });
    assert.equal(view.container.querySelector('input[type="file"]'), null);
    assert.match(view.container.textContent!, /cannot read screenshots/);
  });

  it('still lets attached ones be removed after switching to such a model', async () => {
    const view = await mount({ value: [shot()], canRead: false });
    assert.equal(view.container.querySelector('input[type="file"]'), null);
    const remove = [...view.container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Remove',
    )!;
    await act(async () => remove.click());
    assert.deepEqual(view.changes.at(-1), []);
  });

  it('offers no more files once three are attached', async () => {
    const view = await mount({
      value: [
        shot(),
        shot({ id: ID_2 }),
        shot({ id: '33333333-3333-4333-8333-333333333333' }),
      ],
    });
    assert.equal(view.container.querySelector('input[type="file"]'), null);
    assert.equal(view.container.querySelectorAll('img').length, 3);
  });

  it('removes one', async () => {
    const view = await mount({ value: [shot(), shot({ id: ID_2 })] });
    const remove = [...view.container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Remove',
    )!;
    await act(async () => remove.click());
    assert.deepEqual(
      view.changes.at(-1)!.map((s) => s.id),
      [ID_2],
    );
  });
});
