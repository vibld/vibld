import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CURATION,
  TELL_CORRECTIONS,
  curatedRedirect,
  designFixes,
  hiddenDesign,
  hiddenStyle,
} from '../src/catalog-curation.ts';
import {
  TEMPLATE_GROUPS,
  TEMPLATE_SUBCATEGORIES,
} from '../src/design-categories.ts';
import {
  DESIGN_TEMPLATE_INDEX,
  DESIGN_TEMPLATE_INDEX_ALL,
} from '../src/design-template-index.ts';
import { designBrief, listedDesignTemplates } from '../src/design-templates.ts';
import {
  STYLE_GALLERY_INDEX,
  STYLE_GALLERY_INDEX_ALL,
} from '../src/style-gallery-index.ts';
import { STYLE_SEED_IDS } from '../src/style-seeds.ts';

const listedStyles = new Set(STYLE_GALLERY_INDEX.map((s) => s.id));
const listedDesigns = new Set(DESIGN_TEMPLATE_INDEX.map((t) => t.id));
const listingPaths = new Set([
  '/templates',
  ...TEMPLATE_GROUPS.map((g) => `/templates/${g.slug}`),
  ...TEMPLATE_SUBCATEGORIES.map((s) => `/templates/${s.group}/${s.slug}`),
]);

describe('catalog curation (D253, D254)', () => {
  it('hides only styles and designs the catalog has', () => {
    const styles = new Set(STYLE_GALLERY_INDEX_ALL.map((s) => s.id));
    const designs = new Set(DESIGN_TEMPLATE_INDEX_ALL.map((t) => t.id));
    for (const id of Object.keys(CURATION.styles))
      assert.ok(styles.has(id), id);
    for (const id of Object.keys(CURATION.designs))
      assert.ok(designs.has(id), id);
  });

  it('says why each entry is hidden', () => {
    for (const entry of [
      ...Object.values(CURATION.styles),
      ...Object.values(CURATION.designs),
    ]) {
      assert.match(entry.why, /^(near-twin|dated: .+)$/);
    }
  });

  it('leaves hidden entries out of every listing', () => {
    assert.equal(
      STYLE_GALLERY_INDEX.length,
      STYLE_GALLERY_INDEX_ALL.length - Object.keys(CURATION.styles).length,
    );
    assert.equal(
      DESIGN_TEMPLATE_INDEX.length,
      DESIGN_TEMPLATE_INDEX_ALL.length - Object.keys(CURATION.designs).length,
    );
    for (const id of Object.keys(CURATION.styles))
      assert.ok(!listedStyles.has(id), id);
    for (const t of listedDesignTemplates())
      assert.ok(!hiddenDesign(t.id), t.id);
  });

  it('keeps the starting styles listed (D250)', () => {
    for (const id of STYLE_SEED_IDS) assert.ok(listedStyles.has(id), id);
  });

  it('redirects every hidden page to a page that is still built', () => {
    for (const [id, entry] of Object.entries(CURATION.styles)) {
      const to = /^\/styles\/gallery\/([a-z0-9-]+)$/.exec(entry.to);
      assert.ok(to && listedStyles.has(to[1]!), `${id} -> ${entry.to}`);
    }
    for (const [id, entry] of Object.entries(CURATION.designs)) {
      const to = /^\/templates\/([a-z0-9-]+)$/.exec(entry.to);
      assert.ok(
        listingPaths.has(entry.to) || (to && listedDesigns.has(to[1]!)),
        `${id} -> ${entry.to}`,
      );
    }
  });

  it('answers a hidden page with its redirect and anything else with null', () => {
    const [style, entry] = Object.entries(CURATION.styles)[0]!;
    assert.equal(curatedRedirect(`/styles/gallery/${style}`), entry.to);
    assert.equal(curatedRedirect(`/styles/gallery/${style}/`), entry.to);
    const [design, d] = Object.entries(CURATION.designs)[0]!;
    assert.equal(curatedRedirect(`/templates/${design}`), d.to);
    assert.equal(
      curatedRedirect(`/styles/gallery/${[...listedStyles][0]}`),
      null,
    );
    assert.equal(curatedRedirect(`/templates/${[...listedDesigns][0]}`), null);
    assert.equal(curatedRedirect('/templates/websites'), null);
    assert.equal(hiddenStyle('constructor'), undefined);
  });
});

describe('brief corrections (D254)', () => {
  it('corrects only listed designs, for tells it has a line for', () => {
    for (const [id, tells] of Object.entries(CURATION.fixes)) {
      assert.ok(listedDesigns.has(id), `${id} is not a listed design`);
      assert.ok(tells.length > 0, id);
      for (const tell of tells)
        assert.ok(Object.hasOwn(TELL_CORRECTIONS, tell), `${id}: ${tell}`);
    }
  });

  it('ends a corrected brief with its corrections, and leaves others alone', () => {
    const [id, tells] = Object.entries(CURATION.fixes)[0]!;
    const brief = designBrief(id)!;
    const tail = brief.slice(brief.lastIndexOf('### Corrections'));
    assert.match(tail, /override anything above/);
    for (const tell of tells) assert.ok(tail.includes(TELL_CORRECTIONS[tell]));
    const plain = DESIGN_TEMPLATE_INDEX.find(
      (t) => designFixes(t.id).length === 0,
    )!;
    assert.doesNotMatch(designBrief(plain.id)!, /### Corrections/);
  });
});
