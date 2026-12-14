import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hashSitePassword,
  isSiteAccessMode,
  newSiteLinkKey,
  sameSecret,
  siteAccessToken,
  sitePasswordProblem,
  verifySitePassword,
} from '../src/site-access.ts';

describe('who may open a published site (D196, D295)', () => {
  it('checks a password against its hash and nothing else', async () => {
    const stored = await hashSitePassword('june wedding');
    assert.match(stored, /^pbkdf2-sha256\$100000\$[\w-]+\$[\w-]+$/);
    assert.equal(stored.includes('june wedding'), false);
    assert.equal(await verifySitePassword('june wedding', stored), true);
    assert.equal(await verifySitePassword('June wedding', stored), false);
    assert.equal(await verifySitePassword('', stored), false);
  });

  it('salts each hash, so one password hashes two ways', async () => {
    const [a, b] = [await hashSitePassword('x'), await hashSitePassword('x')];
    assert.notEqual(a, b);
  });

  it('refuses a stored value it did not make', async () => {
    for (const stored of [
      '',
      'plain',
      'md5$1$aa$bb',
      'pbkdf2-sha256$999999999$aa$bb',
      'pbkdf2-sha256$0$aa$bb',
      'pbkdf2-sha256$1000$***$bb',
    ]) {
      assert.equal(await verifySitePassword('x', stored), false, stored);
    }
  });

  it('bounds a password the owner sets', () => {
    assert.match(sitePasswordProblem('12345')!, /at least 6/);
    assert.equal(sitePasswordProblem('123456'), undefined);
    assert.match(sitePasswordProblem('x'.repeat(201))!, /at most 200/);
    assert.match(sitePasswordProblem(42)!, /text/);
  });

  it('makes a fresh link key each time', () => {
    const key = newSiteLinkKey();
    assert.match(key, /^[\w-]{32}$/);
    assert.notEqual(key, newSiteLinkKey());
  });

  it("binds a visitor's token to the secret and to the site", async () => {
    const token = await siteAccessToken('secret', 'acme');
    assert.equal(token, await siteAccessToken('secret', 'acme'));
    assert.notEqual(token, await siteAccessToken('secret', 'other'));
    assert.notEqual(token, await siteAccessToken('changed', 'acme'));
  });

  it('compares secrets whatever their lengths', () => {
    assert.equal(sameSecret('abc', 'abc'), true);
    assert.equal(sameSecret('abc', 'abd'), false);
    assert.equal(sameSecret('abc', 'abcd'), false);
    assert.equal(sameSecret('', ''), true);
  });

  it('knows the three modes', () => {
    assert.equal(isSiteAccessMode('link'), true);
    assert.equal(isSiteAccessMode('private'), false);
  });
});
