import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { describe, it } from 'node:test';

import { SHOWCASE_PROMPTS } from '@vibld/ai/showcase';

import { SHOWCASE_RESULTS } from '../app/showcase-results.ts';

/** What each showcase prompt built (D225), held to what it claims. */

describe('the showcase results', () => {
  it('belong to a showcase prompt, and open with that prompt exactly as sent', () => {
    for (const [id, result] of Object.entries(SHOWCASE_RESULTS)) {
      const entry = SHOWCASE_PROMPTS.find((prompt) => prompt.id === id);
      assert.ok(entry, `${id} is not a showcase prompt`);
      assert.equal(result.conversation[0]?.from, 'person', id);
      assert.equal(result.conversation[0]?.text, entry.prompt, id);
      assert.ok(
        result.conversation.some((turn) => turn.from === 'vibld'),
        `${id} has no answer from vibld`,
      );
    }
  });

  it('point at a published site and a screenshot that ships', () => {
    for (const [id, result] of Object.entries(SHOWCASE_RESULTS)) {
      assert.match(result.siteUrl, /^https:\/\//, id);
      assert.match(
        result.screenshot,
        /^\/showcase\/[a-z0-9-]+\.(webp|png|jpg)$/,
        id,
      );
      assert.ok(
        existsSync(new URL(`../public${result.screenshot}`, import.meta.url)),
        `${id}: ${result.screenshot} is missing`,
      );
      assert.match(result.builtOn, /^\d{4}-\d{2}-\d{2}$/, id);
    }
  });
});
