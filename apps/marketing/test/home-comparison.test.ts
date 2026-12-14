import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const CLIENT = new URL('../build/client', import.meta.url).pathname;
const HOME = join(CLIENT, 'index.html');

describe(
  'the home page "Yes! / But..." section (D258)',
  {
    skip: !existsSync(HOME) && 'no build',
  },
  () => {
    const html = existsSync(HOME) ? readFileSync(HOME, 'utf8') : '';

    it('loads every face its design draws with, and no others', () => {
      const used = new Set(
        [
          ...html.matchAll(/--tp-(?:display|body):\s*(?:&quot;|")(tf-[^&"]+)/g),
        ].map((m) => m[1]!),
      );
      assert.ok(used.size > 0, 'the drawing names a template face');
      const loaded = new Set(
        [...html.matchAll(/@font-face\{font-family:"(tf-[^"]+)"/g)].map(
          (m) => m[1]!,
        ),
      );
      assert.deepEqual([...loaded].sort(), [...used].sort());
    });
  },
);
