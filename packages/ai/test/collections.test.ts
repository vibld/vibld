import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { asksForCollection, collectionGuidance } from '../src/collections.ts';
import { CHAT_SYSTEM_PROMPT } from '../src/chat-schema.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';

const EM_DASH = String.fromCodePoint(0x2014);

describe('a request for items that each get a page (D211)', () => {
  it('is told about content collections', () => {
    for (const prompt of [
      'A bakery site with a blog',
      'Portfolio with case studies',
      'A food site with recipes',
      'Product pages for our three mattresses',
      'A real estate agent site with listings',
      'A team page with a page for each person',
      'Every service gets its own page',
      'Add a changelog to the app site',
    ]) {
      assert.equal(asksForCollection(prompt), true, prompt);
      assert.match(collectionGuidance(prompt) ?? '', /^COLLECTIONS\n/, prompt);
    }
  });

  it('is not inferred from an ordinary site', () => {
    for (const prompt of [
      'A bakery website',
      'A landing page for a newsletter',
      'A dentist site with a contact form',
      'A portfolio for a photographer',
    ]) {
      assert.equal(asksForCollection(prompt), false, prompt);
      assert.equal(collectionGuidance(prompt), null, prompt);
    }
  });

  it('reaches the prompt only when asked for', () => {
    assert.ok(
      buildUserPrompt({ prompt: 'A cafe site with a blog' }).includes(
        '\nCOLLECTIONS\n',
      ),
    );
    assert.ok(
      !buildUserPrompt({ prompt: 'A cafe website' }).includes('COLLECTIONS'),
    );
  });

  it('names the files, the slug rules, the routes and the redirect', () => {
    const guidance = collectionGuidance('A site with a blog')!;
    assert.match(guidance, /src\/content\/<name>\.json/);
    assert.match(guidance, /src\/content\/<name>\.schema\.json/);
    assert.match(guidance, /"required": \["slug"/);
    assert.match(guidance, /lowercase letters and digits/);
    assert.match(guidance, /"redirectFrom"/);
    assert.match(guidance, /\/<name>\/<slug>/);
    assert.match(guidance, /Never a page file per record/);
    assert.match(guidance, /<Redirect to=/);
    assert.match(guidance, /<Navigate to=.* replace \/>/);
    assert.ok(!guidance.includes(EM_DASH));
  });

  it('is offered by the chat when it writes a brief', () => {
    assert.match(CHAT_SYSTEM_PROMPT, /content collection/);
    assert.match(CHAT_SYSTEM_PROMPT, /"redirectFrom"/);
  });
});
