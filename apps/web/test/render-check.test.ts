import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { answerFor, renderBuild } from '../worker/render-check.ts';
import type { RenderBrowser } from '../worker/render-check.ts';

const files = new Map([
  ['index.html', '<!doctype html><div id="root"></div>'],
  ['assets/app.js', 'console.log(1)'],
  ['about/index.html', '<!doctype html><p>about</p>'],
]);
const skipped = new Set(['assets/hero.png']);

describe('serving a build to the browser (D266)', () => {
  it('answers the root and files from the build', () => {
    assert.deepEqual(answerFor(files, skipped, '/'), {
      kind: 'file',
      path: 'index.html',
      body: files.get('index.html'),
    });
    assert.equal(answerFor(files, skipped, '/assets/app.js').kind, 'file');
    assert.deepEqual(answerFor(files, skipped, '/about'), {
      kind: 'file',
      path: 'about/index.html',
      body: files.get('about/index.html'),
    });
  });

  it("answers a client-side route with the app's index", () => {
    const answer = answerFor(files, skipped, '/pricing/team');
    assert.equal(answer.kind === 'file' && answer.path, 'index.html');
  });

  it("ignores the owner's media, skipped binaries and the favicon", () => {
    for (const path of ['/media/a.mp4', '/assets/hero.png', '/favicon.ico']) {
      assert.deepEqual(answerFor(files, skipped, path), { kind: 'ignored' });
    }
  });

  it('reports a missing file that has an extension', () => {
    assert.deepEqual(answerFor(files, skipped, '/assets/gone.js'), {
      kind: 'missing',
    });
    assert.deepEqual(answerFor(files, skipped, '/%E0%A4%A'), {
      kind: 'missing',
    });
  });
});

describe('rendering a build (D266)', () => {
  it('needs an index and launches nothing without one', async () => {
    let launched = false;
    const result = await renderBuild(
      async () => {
        launched = true;
        throw new Error('unreachable');
      },
      [{ path: 'assets/app.js', content: '' }],
      [],
    );
    assert.equal(result, undefined);
    assert.equal(launched, false);
  });

  it('comes back empty, with the browser closed, when the browser fails', async () => {
    let closed = false;
    const browser: RenderBrowser = {
      newPage: async () => {
        throw new Error('no page');
      },
      close: async () => {
        closed = true;
      },
    };
    const original = console.error;
    console.error = () => undefined;
    try {
      const result = await renderBuild(
        async () => browser,
        [{ path: 'index.html', content: '' }],
        [],
      );
      assert.equal(result, undefined);
      assert.equal(closed, true);
    } finally {
      console.error = original;
    }
  });
});
