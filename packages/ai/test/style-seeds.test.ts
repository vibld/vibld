import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { takenNames } from '../bin/import-style-gallery.ts';
import { FONTSOURCE_WEIGHTS } from '../src/fontsource-weights.ts';
import { checkStyleGallery } from '../src/style-gallery.ts';
import {
  STYLE_SEEDS,
  STYLE_SEED_IDS,
  isStyleSeedId,
  seedEntry,
  styleSeedEntries,
  suggestStyleSeed,
} from '../src/style-seeds.ts';

const EM_DASH = String.fromCodePoint(0x2014);

describe('the starting styles (D250)', () => {
  const entries = styleSeedEntries();

  it('are the six seeds, in id order', () => {
    assert.deepEqual(
      [...STYLE_SEED_IDS].sort(),
      entries.map((e) => e.id),
    );
    assert.deepEqual(
      entries.map((e) => e.id),
      [
        'bold-playful',
        'commerce-clean',
        'dark-technical',
        'editorial-calm',
        'swiss-grid',
        'warm-trust',
      ],
    );
  });

  it('pass every check a gallery style must, against the other catalogs too', () => {
    assert.deepEqual(
      checkStyleGallery(
        {
          title: 'seeds',
          updated: '2026-10-21',
          source: { repository: 'vibld', path: 'seeds', commit: null },
          baseline_rules_markdown: 'rules',
          entries,
        },
        { taken: takenNames() },
      ),
      [],
    );
  });

  it('use only families Fontsource ships', () => {
    for (const seed of STYLE_SEEDS) {
      const t = seed.tokens;
      for (const family of [t.headingFont, t.bodyFont, t.monoFont]) {
        if (family) assert.ok(FONTSOURCE_WEIGHTS[family], family);
      }
    }
  });

  it('carry each section rule and each thing to avoid into the build prompt', () => {
    for (const seed of STYLE_SEEDS) {
      const prompt = seedEntry(seed).build_prompt;
      for (const rule of Object.values(seed.sections)) {
        assert.ok(prompt.includes(rule), `${seed.id}: ${rule}`);
      }
      for (const item of seed.avoid) {
        assert.ok(prompt.includes(`Avoid ${item}.`), `${seed.id}: ${item}`);
      }
    }
  });

  it('have no em-dash and no URL', () => {
    const text = JSON.stringify(entries);
    assert.equal(text.includes(EM_DASH), false);
    assert.equal(/https?:\/\//.test(text), false);
  });

  it('know their own ids', () => {
    assert.equal(isStyleSeedId('editorial-calm'), true);
    assert.equal(isStyleSeedId('ashvale'), false);
    assert.equal(isStyleSeedId(null), false);
  });
});

describe('the suggested starting style', () => {
  it('reads the description for the words each seed is best for', () => {
    assert.equal(
      suggestStyleSeed('Compliance software for small businesses')?.id,
      'editorial-calm',
    );
    assert.equal(
      suggestStyleSeed('An API for log observability')?.id,
      'dark-technical',
    );
    assert.equal(
      suggestStyleSeed('Online store for candles')?.id,
      'commerce-clean',
    );
    assert.equal(
      suggestStyleSeed('Portfolio for a design studio')?.id,
      'swiss-grid',
    );
    assert.equal(
      suggestStyleSeed('A wellness clinic in Austin')?.id,
      'warm-trust',
    );
  });

  it('matches whole words only, and suggests nothing when none match', () => {
    assert.equal(suggestStyleSeed('a happy bakery'), null);
    assert.equal(suggestStyleSeed(''), null);
  });
});
