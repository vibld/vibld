import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import index from '../data/niche-sites-index.ts';
import {
  templateSubcategories,
  TEMPLATE_SUBCATEGORIES,
} from '../src/design-categories.ts';
import { DESIGN_TEMPLATE_INDEX } from '../src/design-template-index.ts';
import {
  BUILD_PROMPT_SECTIONS,
  baselineFor,
  designBrief,
  findDesignTemplate,
  listedDesignTemplates,
} from '../src/design-templates.ts';
import {
  NICHE_BASELINE,
  NICHE_PHI_RULE,
  NICHE_REGISTRY_RULE,
  NICHE_SPECS,
  NICHE_TEMPLATES,
} from '../src/niche-sites.ts';

describe('the niche site series (D283, D284, D296, D305)', () => {
  it('has the 29 designs, each listed under a subcategory', () => {
    assert.equal(NICHE_TEMPLATES.length, 29);
    const listed = new Set(listedDesignTemplates().map((t) => t.id));
    for (const t of NICHE_TEMPLATES) {
      assert.ok(listed.has(t.id), `${t.id} listed`);
      assert.ok(templateSubcategories(t).length > 0, `${t.id} subcategory`);
      assert.ok(
        DESIGN_TEMPLATE_INDEX.some((n) => n.id === t.id),
        t.id,
      );
    }
    for (const slug of ['community', 'real-estate', 'celebrations'])
      assert.ok(
        TEMPLATE_SUBCATEGORIES.some((s) => s.slug === slug),
        slug,
      );
  });

  it('counts the niches Chris chose', () => {
    const by = (c: string) => NICHE_SPECS.filter((s) => s.category === c);
    assert.equal(by('community').length, 5);
    assert.equal(by('real-estate').length, 2);
    assert.equal(by('celebrations').length, 10);
    assert.equal(by('services').length, 8);
  });

  it('keeps its index in step with the series', () => {
    assert.deepEqual(
      index,
      NICHE_TEMPLATES.map((t) => ({
        id: t.id,
        name: t.name,
        summary: t.summary,
        kind: t.kind,
        useCase: t.useCase,
        category: t.category,
        format: t.format,
        batch: t.batch,
        addedOn: t.addedOn,
      })),
      'run bin/niche-sites-index.ts',
    );
  });

  it('starts each brief with the series baseline and has the ten sections', () => {
    for (const t of NICHE_TEMPLATES) {
      assert.equal(baselineFor(t), NICHE_BASELINE);
      const brief = designBrief(t.id)!;
      assert.ok(brief.startsWith(NICHE_BASELINE.trim()), t.id);
      let at = 0;
      for (const section of BUILD_PROMPT_SECTIONS) {
        const next = t.buildPrompt.indexOf(`### ${section}\n`, at);
        assert.ok(next >= at, `${t.id}: ${section}`);
        at = next;
      }
    }
  });

  it('shares no layout, palette, pair of faces, headline or motion (D205)', () => {
    const unique = (label: string, values: string[]) =>
      assert.equal(new Set(values).size, values.length, label);
    unique(
      'ids',
      NICHE_SPECS.map((s) => s.id),
    );
    unique(
      'headlines',
      NICHE_SPECS.map((s) => s.headline),
    );
    unique(
      'motion',
      NICHE_SPECS.map((s) => s.signatureMotion),
    );
    unique(
      'layout',
      NICHE_SPECS.map((s) => s.layout.join('|')),
    );
    unique(
      'palettes',
      NICHE_SPECS.map((s) => s.palette.map((p) => p.hex).join()),
    );
    unique(
      'display faces',
      NICHE_SPECS.map((s) => s.display.family),
    );
    unique(
      'face pairs',
      NICHE_SPECS.map((s) => `${s.display.family}+${s.body.family}`),
    );
  });

  it('reads at AA on every text pair it measures', () => {
    for (const t of NICHE_TEMPLATES)
      for (const c of t.style.contrastChecks)
        if (c.ratio !== undefined)
          assert.ok(c.ratio >= c.target!, `${t.id}: ${c.use} ${c.ratio}`);
  });

  it('names forms the way vibld serves them, with slots on real options', () => {
    for (const s of NICHE_SPECS)
      for (const f of s.forms) {
        assert.match(f.name, /^[a-z0-9-]{1,48}$/, `${s.id}: ${f.name}`);
        if (f.slots) {
          assert.match(f.slots.field, /^[a-z0-9_-]+$/, `${s.id}: slot field`);
          assert.ok(
            f.fields.includes(f.slots.field),
            `${s.id}: slot field listed`,
          );
          for (const n of Object.values(f.slots.options))
            assert.ok(Number.isInteger(n) && n > 0);
        }
      }
  });

  it('marks registries for vibld, and collects no health data on health sites', () => {
    for (const s of NICHE_SPECS) {
      const prompt = findDesignTemplate(s.id)!.buildPrompt;
      assert.equal(prompt.includes(NICHE_REGISTRY_RULE), !!s.registry, s.id);
      assert.equal(prompt.includes(NICHE_PHI_RULE), !!s.phiFree, s.id);
      if (s.phiFree)
        for (const f of s.forms)
          assert.doesNotMatch(
            f.fields,
            /symptom|condition|insurance|medication|birth/i,
            `${s.id}: ${f.name}`,
          );
    }
    assert.match(NICHE_REGISTRY_RULE, /data-vibld-registry/);
  });

  it('is written without an em-dash', () => {
    const text = readFileSync(
      new URL('../data/niche-sites.ts', import.meta.url),
      'utf8',
    );
    assert.ok(!text.includes(String.fromCodePoint(0x2014)));
  });
});
