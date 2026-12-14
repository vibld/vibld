/**
 * Each figure template's page (app/figures.ts), read at build time from the
 * file the site also serves (`public/figures/<slug>/index.html`), so the
 * frame on /templates and the page on its own cannot differ. Server-only:
 * no bundle ships the engine.
 */
const PAGES = import.meta.glob<string>('../public/figures/*/index.html', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export function figurePageHtml(slug: string): string {
  const page = PAGES[`../public/figures/${slug}/index.html`];
  if (page === undefined) throw new Error(`No page for figure ${slug}`);
  return page;
}
