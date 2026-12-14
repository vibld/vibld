import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { COMPETITORS, ROWS } from '../app/competitors.ts';
import { ROUTE_PATHS } from '../app/site.ts';

const NOT_STATED = 'Not stated';

describe('comparison pages (D214)', () => {
  it('compares at least one builder, each with a unique slug', () => {
    assert.ok(COMPETITORS.length > 0);
    const slugs = COMPETITORS.map((competitor) => competitor.slug);
    assert.equal(new Set(slugs).size, slugs.length);
  });

  for (const competitor of COMPETITORS) {
    describe(competitor.name, () => {
      it('has a page and a check date', () => {
        assert.ok(ROUTE_PATHS.includes(`/compare/${competitor.slug}`));
        assert.match(competitor.checked, /^\d{4}-\d{2}-\d{2}$/);
        assert.match(competitor.url, /^https:\/\//);
      });

      for (const row of ROWS) {
        it(`${row.label}: has a public source and the words it rests on`, () => {
          const cell = competitor.cells[row.key];
          assert.ok(cell, `no cell for ${row.key}`);
          assert.ok(cell.text.trim().length > 0);
          assert.match(cell.source, /^https:\/\//, 'source is not a URL');
          if (!cell.text.startsWith(NOT_STATED)) {
            assert.ok(
              cell.quote && cell.quote.trim().length > 0,
              'a stated fact needs the quote it rests on',
            );
          }
        });
      }
    });
  }
});
