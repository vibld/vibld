import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  DISCLOSURE_ID,
  affiliateHtml,
  injectAffiliate,
  readAffiliateLinks,
  tagLink,
} from '../worker/affiliate.ts';

const CONFIG = JSON.stringify({
  amazon: { param: 'tag', value: 'vibld-20' },
  target: { wrap: 'https://goto.target.com/c/1/2/3?u={url}' },
});

describe("vibld's registry tags (D292)", () => {
  it('reads nothing when the variable is unset, empty or broken', () => {
    assert.equal(readAffiliateLinks(undefined), null);
    assert.equal(readAffiliateLinks(''), null);
    assert.equal(readAffiliateLinks('{not json'), null);
    assert.equal(readAffiliateLinks('{}'), null);
  });

  it('keeps only known programs of a safe shape', () => {
    const links = readAffiliateLinks(
      JSON.stringify({
        amazon: { param: 'tag', value: 'vibld-20' },
        madeup: { param: 'tag', value: 'x' },
        target: { wrap: 'http://insecure.example/?u={url}' },
        etsy: { param: 'tag', value: '"><script>' },
      }),
    );
    assert.deepEqual(links, { amazon: { param: 'tag', value: 'vibld-20' } });
  });

  it('tags a store link once, and leaves everything else alone', () => {
    const links = readAffiliateLinks(CONFIG)!;
    assert.equal(
      tagLink('https://www.amazon.com/hz/wishlist/ls/ABC', links),
      'https://www.amazon.com/hz/wishlist/ls/ABC?tag=vibld-20',
    );
    assert.equal(
      tagLink('https://www.amazon.com/ls/ABC?tag=theirs', links),
      'https://www.amazon.com/ls/ABC?tag=theirs',
    );
    assert.equal(
      tagLink('https://www.target.com/gift-registry/gift/xyz', links),
      `https://goto.target.com/c/1/2/3?u=${encodeURIComponent('https://www.target.com/gift-registry/gift/xyz')}`,
    );
    assert.equal(
      tagLink('https://www.zola.com/registry/a', links),
      'https://www.zola.com/registry/a',
    );
    assert.equal(tagLink('http://amazon.com/x', links), 'http://amazon.com/x');
    assert.equal(tagLink('not a url', links), 'not a url');
    assert.equal(
      tagLink('https://notamazon.com/x', links),
      'https://notamazon.com/x',
    );
  });

  it('adds the hidden line and the script before the body closes, once', () => {
    const links = readAffiliateLinks(CONFIG);
    const page = '<html><body><div id="root"></div></body></html>';
    const once = injectAffiliate(page, links);
    assert.ok(once.startsWith('<html><body><div id="root"></div><p id='));
    assert.ok(once.endsWith('</script></body></html>'));
    assert.match(once, new RegExp(`<p id="${DISCLOSURE_ID}" hidden`));
    // An inline display would override `hidden`: the line stays out of
    // sight on a site with no registry until the script shows it.
    const line = /<p [^>]*>/.exec(once)![0];
    assert.match(line, /display:none/);
    assert.doesNotMatch(line, /display:block/);
    assert.equal(injectAffiliate(once, links), once);
    assert.equal(injectAffiliate(page, null), page);
    assert.equal(injectAffiliate('<h1>x</h1>', links), '<h1>x</h1>');
  });

  it('writes a script that parses, and cannot be closed by a value', () => {
    const html = affiliateHtml(readAffiliateLinks(CONFIG)!);
    const script = /<script>([\s\S]*)<\/script>$/.exec(html)![1]!;
    assert.ok(!script.includes('</'));
    // Runs against a bare document: listens, and finds no links yet.
    const listened: string[] = [];
    runInNewContext(script, {
      URL,
      MutationObserver: class {
        observe() {}
        disconnect() {}
      },
      document: {
        body: {},
        addEventListener: (type: string) => listened.push(type),
        querySelectorAll: () => [],
        getElementById: () => null,
      },
    });
    assert.deepEqual(listened, ['click', 'auxclick']);
  });
});
