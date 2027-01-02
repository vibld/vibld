import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { stockPhotoQuery } from '@vibld/ai/stock-photos';
import { withFacts } from '../src/generation/organizer-facts.ts';
import { requestSubject, withDesign } from '../src/templates/design-request.ts';

const DESIGN = {
  name: 'Linden Creek Cleanup',
  brief:
    '### Goal\nBuild **Linden Creek Cleanup Day**: a one-page sign-up sheet for a volunteer-run creek cleanup.',
};
const FACTS = {
  when: 'Saturday, March 13',
  where: 'Miller Park',
  slots: 'Three 2-hour shifts',
  contact: 'sam@example.org',
};

/** What the stock photo search reads of a request (D176, D325, D328). */
describe('requestSubject', () => {
  it("is the person's own words, without what vibld put after them", () => {
    const words = 'A potluck.';
    for (const sent of [
      words,
      withFacts(words, FACTS),
      withDesign(words, DESIGN),
      withDesign(withFacts(words, FACTS), DESIGN),
    ]) {
      assert.equal(requestSubject(sent), words);
    }
  });

  it('is the design where the person wrote nothing', () => {
    for (const sent of [
      withDesign('', DESIGN),
      withDesign(withFacts('', FACTS), DESIGN),
    ]) {
      assert.equal(requestSubject(sent), DESIGN.brief);
      assert.equal(
        stockPhotoQuery(requestSubject(sent)),
        'volunteer-run creek cleanup',
      );
    }
  });

  it('is what a build searches photos for', () => {
    const worker = readFileSync(
      new URL('../worker/index.ts', import.meta.url),
      'utf8',
    );
    assert.match(worker, /findStockPhotos\(\s*requestSubject\(/);
  });
});
