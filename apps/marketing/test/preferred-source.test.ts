import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { SITE } from '../app/site.ts';

describe('Google preferred sources', () => {
  it('opens the source preferences tool on the production domain', () => {
    const url = new URL(SITE.googlePreferredSourceUrl);
    assert.equal(url.origin, 'https://www.google.com');
    assert.equal(url.pathname, '/preferences/source');
    assert.equal(url.searchParams.get('q'), 'vibld.com');
  });

  it("is a plain link, never Google's button script", () => {
    // The button loads news.google.com before any consent; see the comment
    // on `googlePreferredSourceUrl`.
    const chrome = readFileSync(
      new URL('../app/components/SiteChrome.tsx', import.meta.url),
      'utf8',
    );
    const root = readFileSync(
      new URL('../app/root.tsx', import.meta.url),
      'utf8',
    );
    assert.match(chrome, /SITE\.googlePreferredSourceUrl/);
    for (const source of [chrome, root]) {
      assert.doesNotMatch(
        source,
        /news\.google\.com|google-add-preferred-source-btn/,
      );
    }
  });
});
