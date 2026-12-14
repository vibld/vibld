import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { TEMPLATE_SUBCATEGORIES } from '@vibld/ai/design-categories';
import { DESIGN_TEMPLATE_INDEX } from '@vibld/ai/design-template-index';
import { asksForFigure } from '@vibld/ai/figures';
import { MAX_PROMPT_CHARS } from '@vibld/ai/limits';

import { FIGURE_TEMPLATES } from '../app/figures.ts';
import { LAYERS } from '../app/layers.ts';
import { ROUTES } from '../app/site.ts';
import { PUBLIC_DIR, figurePage } from '../scripts/figures.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const pageOf = (livePath: string) =>
  readFileSync(`${PUBLIC_DIR}${livePath}/index.html`, 'utf8');

describe('the figure templates on /templates (D247)', () => {
  it('serves exactly the page the builder’s example is', () => {
    for (const figure of FIGURE_TEMPLATES) {
      assert.equal(
        pageOf(figure.livePath),
        figurePage(figure.slug),
        `${figure.slug} differs from packages/ai: run scripts/figures.ts`,
      );
      assert.ok(existsSync(PUBLIC_DIR + figure.screenshot), figure.slug);
    }
  });

  it('keeps each page one file, with the engine’s license in it', () => {
    for (const figure of FIGURE_TEMPLATES) {
      const html = pageOf(figure.livePath);
      assert.doesNotMatch(html, /<script[^>]+src=/i, figure.slug);
      assert.equal(html.match(/<\/script>/g)?.length, 2, figure.slug);
      assert.match(html, /MIT License/);
      assert.match(html, /Copyright \(c\) 2026 April Zhu/);
      assert.match(html, /Made with Colorfigures/);
      const hosts = new Set(
        [...html.matchAll(/https:\/\/([^/"'\s)]+)/g)].map((m) => m[1]),
      );
      assert.deepEqual([...hosts], ['april-zhu.com'], figure.slug);
    }
  });

  it('gives each a brief that asks a build for a figure', () => {
    for (const figure of FIGURE_TEMPLATES) {
      assert.ok(asksForFigure(figure.brief), figure.slug);
      assert.ok(figure.brief.length <= MAX_PROMPT_CHARS, figure.slug);
      for (const text of [figure.brief, figure.summary, figure.name]) {
        assert.ok(!text.includes(EM_DASH), figure.slug);
      }
    }
  });

  it('lists each in a websites subcategory, with a page of its own', () => {
    const paths = new Set(ROUTES.map((route) => route.path));
    const ids = new Set([
      ...DESIGN_TEMPLATE_INDEX.map((t) => t.id),
      ...LAYERS.map((layer) => layer.slug),
    ]);
    for (const figure of FIGURE_TEMPLATES) {
      assert.ok(
        TEMPLATE_SUBCATEGORIES.some(
          (sub) => sub.group === 'websites' && sub.slug === figure.subcategory,
        ),
        figure.subcategory,
      );
      assert.ok(paths.has(`/templates/${figure.slug}`), figure.slug);
      assert.ok(!ids.has(figure.slug), figure.slug);
    }
  });
});
