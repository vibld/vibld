import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  CINEMATIC_BASELINE,
  CINEMATIC_IMAGE_ORIGIN,
  CINEMATIC_IMAGE_WIDTHS,
  CINEMATIC_SPECS,
  CINEMATIC_TEMPLATES,
  cinematicImagePath,
} from '../src/cinematic-hero.ts';
import {
  TEMPLATE_SUBCATEGORIES,
  templateSubcategories,
} from '../src/design-categories.ts';
import { DESIGN_TEMPLATE_INDEX } from '../src/design-template-index.ts';
import {
  baselineFor,
  designBrief,
  listedDesignTemplates,
} from '../src/design-templates.ts';

describe('the Cinematic Hero series (D256)', () => {
  it('has the 24 designs, listed in the Cinematic subcategory, first', () => {
    assert.equal(CINEMATIC_TEMPLATES.length, 24);
    const first = TEMPLATE_SUBCATEGORIES[0]!;
    assert.equal(first.slug, 'cinematic');
    assert.equal(first.group, 'websites');
    const listed = listedDesignTemplates().filter((t) =>
      first.categories.includes(t.category),
    );
    assert.deepEqual(
      listed.map((t) => t.id),
      CINEMATIC_TEMPLATES.map((t) => t.id),
    );
    for (const t of CINEMATIC_TEMPLATES)
      assert.ok(
        DESIGN_TEMPLATE_INDEX.some((n) => n.id === t.id),
        t.id,
      );
  });

  it('starts each brief with the series baseline', () => {
    for (const t of CINEMATIC_TEMPLATES) {
      assert.equal(baselineFor(t), CINEMATIC_BASELINE);
      assert.ok(designBrief(t.id)!.startsWith(CINEMATIC_BASELINE.trim()));
    }
  });

  it('gives every design its own headline, image and palette', () => {
    for (const field of ['headline', 'imagery', 'avoid'] as const) {
      const values = CINEMATIC_SPECS.map((s) => s[field]);
      assert.equal(new Set(values).size, values.length, field);
    }
    const palettes = CINEMATIC_SPECS.map((s) =>
      s.palette.map((p) => p.hex).join(),
    );
    assert.equal(new Set(palettes).size, palettes.length);
  });

  it('keeps the live headline out of the image', () => {
    for (const s of CINEMATIC_SPECS) {
      assert.match(s.imagery, /No text/i, s.id);
      assert.ok(
        designBrief(s.id)!.includes(`headline "${s.headline}"`),
        `${s.id}: headline in the brief`,
      );
    }
  });

  it('serves every image at each width from vibld.com (D264)', () => {
    const publicDir = new URL(
      '../../../apps/marketing/public',
      import.meta.url,
    );
    for (const t of CINEMATIC_TEMPLATES) {
      const hero = t.hero!;
      assert.equal(hero.image.path, cinematicImagePath(t.id), t.id);
      assert.deepEqual(
        [hero.image.width, hero.image.height],
        [2688, 1535],
        t.id,
      );
      assert.ok(hero.image.alt.length > 20, `${t.id}: alt text`);
      for (const width of CINEMATIC_IMAGE_WIDTHS) {
        const path = cinematicImagePath(t.id, width);
        assert.ok(
          existsSync(new URL(`.${path}`, `${publicDir.href}/`)),
          `${t.id}: ${path}`,
        );
        assert.ok(
          designBrief(t.id)!.includes(
            `${CINEMATIC_IMAGE_ORIGIN}${path} ${width}w`,
          ),
          `${t.id}: ${width}w in the brief`,
        );
      }
      assert.ok(
        designBrief(t.id)!.includes(`alt text "${hero.image.alt}"`),
        `${t.id}: alt text in the brief`,
      );
    }
  });

  it('lists every design under a second subcategory too', () => {
    for (const t of CINEMATIC_TEMPLATES) {
      const slugs = templateSubcategories(t).map((s) => s.slug);
      assert.equal(slugs[0], 'cinematic', t.id);
      assert.ok(slugs.length >= 2, `${t.id}: ${slugs.join()}`);
    }
  });

  it('is written without an em-dash', () => {
    const text = readFileSync(
      new URL('../data/cinematic-hero.ts', import.meta.url),
      'utf8',
    );
    assert.ok(!text.includes(String.fromCodePoint(0x2014)));
  });
});
