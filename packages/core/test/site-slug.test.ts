import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { projectNameFromSite } from '../src/project.ts';
import {
  MAX_SLUG_CHARS,
  slugAsTyped,
  slugFrom,
  slugProblem,
  suggestedSlug,
} from '../src/site-slug.ts';

describe('a web address from what somebody typed (D328)', () => {
  it('takes capitals, spaces and punctuation', () => {
    assert.equal(slugFrom('Creek Cleanup'), 'creek-cleanup');
    assert.equal(slugFrom("  St. Mary's Bake Sale!  "), 'st-marys-bake-sale');
    // While typing, a hyphen at the end is a word about to follow.
    assert.equal(slugAsTyped('Creek '), 'creek-');
  });

  it('suggests one that can be used for a name that starts with a year', () => {
    assert.equal(suggestedSlug('2027 Fun Run'), 'the-2027-fun-run');
    assert.equal(suggestedSlug('Creek Cleanup'), 'creek-cleanup');
    assert.equal(suggestedSlug('!!'), '');
  });

  it('is never longer than the server takes', () => {
    const slug = slugFrom('a word '.repeat(40));
    assert.ok(slug.length <= MAX_SLUG_CHARS);
    assert.equal(slugProblem(slug), null);
  });

  it('says what is wrong with the rest', () => {
    assert.equal(slugProblem('creek-cleanup'), null);
    assert.match(slugProblem('') ?? '', /Choose a web address/);
    assert.match(slugProblem('ab') ?? '', /3 to 63/);
    assert.ok(slugProblem('sh-abc'));
    assert.ok(slugProblem('www'));
  });
});

describe("a project's name from its first build (D328)", () => {
  const named = (title: string) =>
    projectNameFromSite([
      {
        path: 'index.html',
        content: `<html><head><title>${title}</title></head></html>`,
      },
    ]);

  it('is the title without its tagline', () => {
    assert.equal(named('Creek Cleanup'), 'Creek Cleanup');
    assert.equal(named('Creek Cleanup | Sign up for a shift'), 'Creek Cleanup');
    assert.equal(named('Books &amp; Bread'), 'Books & Bread');
  });

  it('is nothing where there is no title', () => {
    assert.equal(named('  '), null);
    assert.equal(projectNameFromSite([]), null);
  });
});
