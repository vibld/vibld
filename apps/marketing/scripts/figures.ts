/**
 * Writes each interactive figure on /templates (app/figures.ts) into this
 * site, from the engine and the example a build is given
 * (packages/ai/src/figures.ts), so the page runs exactly what a project
 * gets:
 *
 *   node --experimental-strip-types scripts/figures.ts
 *
 * A project loads the engine from /colorfigures/core.js; here it is inlined,
 * license and all, so the page is one self-contained file. The files are
 * generated, never edited: test/figures.test.ts fails when one differs, and
 * says to run this. The screenshot beside each is taken by hand, in headless
 * Chromium at 1080 by 675 and a scale of 4/3.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { FIGURE_ENGINE_SOURCE } from '@vibld/ai/figure-engine';
import { FIGURE_ENGINE_URL, FIGURE_EXAMPLE } from '@vibld/ai/figures';

import { FIGURE_TEMPLATES } from '../app/figures.ts';

export const PUBLIC_DIR = join(import.meta.dirname, '..', 'public');

/** The Order kiosk's page: the builder's example, with the engine inlined. */
function kioskPage(): string {
  const tag = `<script src="${FIGURE_ENGINE_URL}"></script>`;
  if (!FIGURE_EXAMPLE.includes(tag)) throw new Error(`no ${tag} to inline`);
  // The engine's own comment names the tag it replaces, and a closing tag
  // inside a script ends it, so both are escaped there.
  const engine = FIGURE_ENGINE_SOURCE.replace(/<(\/?script)/gi, '<\\$1');
  return FIGURE_EXAMPLE.replace(tag, () => `<script>\n${engine}\n</script>`);
}

const PAGES: Record<string, () => string> = { 'order-kiosk': kioskPage };

/** The page a figure template shows, as this script writes it. */
export function figurePage(slug: string): string {
  const page = PAGES[slug];
  if (!page) throw new Error(`no page for the figure ${slug}`);
  return page();
}

if (import.meta.main) {
  for (const figure of FIGURE_TEMPLATES) {
    const dir = join(PUBLIC_DIR, figure.livePath);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), figurePage(figure.slug));
  }
  console.log(`Wrote ${FIGURE_TEMPLATES.length} figures.`);
}
