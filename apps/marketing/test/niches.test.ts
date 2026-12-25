import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TEMPLATE_SUBCATEGORIES } from '@vibld/ai/design-categories';
import { DESIGN_TEMPLATE_INDEX } from '@vibld/ai/design-template-index';

import { FORMS_LINE, NICHES } from '../app/niches.ts';

const GALLERIES = new Set(
  TEMPLATE_SUBCATEGORIES.map((sub) => `/templates/${sub.group}/${sub.slug}`),
);

describe('the niche pages (D285)', () => {
  it('names designs and galleries that exist', () => {
    const ids = new Set(DESIGN_TEMPLATE_INDEX.map((t) => t.id));
    for (const niche of NICHES) {
      assert.ok(niche.templates.length > 0, niche.slug);
      for (const id of niche.templates) assert.ok(ids.has(id), id);
      if (niche.start)
        assert.ok(niche.templates.includes(niche.start), niche.start);
      assert.ok(GALLERIES.has(niche.gallery), niche.gallery);
      for (const also of niche.also ?? [])
        assert.ok(GALLERIES.has(also.href), also.href);
    }
  });

  it('has one page per slug, each saying how its forms reach the owner', () => {
    const slugs = NICHES.map((niche) => niche.slug);
    assert.equal(new Set(slugs).size, slugs.length);
    for (const niche of NICHES) {
      assert.match(niche.slug, /^[a-z-]+$/);
      assert.ok(niche.limits.includes(FORMS_LINE), niche.slug);
    }
  });

  it('leads with the sign-up sheet page and starts it from its design (D318)', () => {
    const [first] = NICHES;
    assert.equal(first?.slug, 'sign-up-sheets');
    assert.equal(first?.start, 'linden-creek-cleanup');
  });

  it('links the sign-up sheet page to the playbook in the builder (D326)', () => {
    // The builder's PLAYBOOK_PATH; a different path would open the builder.
    const guide = NICHES.find(
      (niche) => niche.slug === 'sign-up-sheets',
    )?.guide;
    assert.equal(guide?.path, '/playbook/sign-up-sheets');
  });

  it('is written without an em-dash', () => {
    const text = JSON.stringify(NICHES);
    assert.ok(!text.includes(String.fromCodePoint(0x2014)));
  });
});
