import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BADGE_HTML, BADGE_ID, injectBadge } from '../worker/badge.ts';

describe('the "Built with vibld" badge (D237)', () => {
  it('goes last in the body', () => {
    assert.equal(
      injectBadge('<html><body><main>Hi</main></body></html>'),
      `<html><body><main>Hi</main>${BADGE_HTML}</body></html>`,
    );
    assert.equal(
      injectBadge('<BODY><p>a</p></BODY>'),
      `<BODY><p>a</p>${BADGE_HTML}</BODY>`,
    );
  });

  it('is added once, and only to a page with a body', () => {
    const once = injectBadge('<body></body>');
    assert.equal(injectBadge(once), once);
    assert.equal(injectBadge('<h1>Home</h1>'), '<h1>Home</h1>');
  });

  it('is one well-formed link with its style quoted inside its attribute', () => {
    assert.match(BADGE_HTML, new RegExp(`^<a id="${BADGE_ID}" `));
    const style = /style="([^"]*)"/.exec(BADGE_HTML)?.[1] ?? '';
    assert.match(style, /position:fixed/);
    assert.equal(BADGE_HTML.split('"').length % 2, 1);
    assert.match(BADGE_HTML, /rel="noopener"/);
  });
});
