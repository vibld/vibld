/**
 * Templates whose page is a live, interactive figure: a hand-inked isometric
 * object a visitor plays with, drawn with April Zhu's Colorfigures engine
 * (https://april-zhu.com/colorfigures, MIT; docs/decisions.md, D246, D247).
 *
 * A build draws one when its request asks for it (packages/ai/src/figures.ts),
 * and the model designs the object for that site. A template here is the
 * builder's own example figure, so its page shows what such a request gets,
 * and its brief is a request that asks for one.
 *
 * The figure is generated into `public/<livePath>/index.html` by
 * scripts/figures.ts, with the engine and its license inlined. The page on
 * `/templates/<slug>` runs that file in a sandboxed `srcdoc` frame, since
 * this site refuses to be framed even by itself (packages/security-headers);
 * the file is also served as it is at `livePath`, kept out of search
 * indexes by the Worker, as a layer's reference page is (app/layers.ts).
 */

export interface FigureTemplate {
  slug: string;
  name: string;
  /** One sentence, for the card and the page's description. */
  summary: string;
  /** The websites subcategory its card is listed in (D161). */
  subcategory: string;
  /** What "Use this template" puts in the builder's composer. */
  brief: string;
  /** The figure page, served as it is. */
  livePath: string;
  /** Under public/, 1440 by 900, of the figure page. */
  screenshot: string;
  /** When it was added to /templates. */
  addedOn: string;
}

const figure = (
  slug: string,
  fields: Omit<FigureTemplate, 'slug' | 'livePath' | 'screenshot'>,
): FigureTemplate => ({
  slug,
  ...fields,
  livePath: `/figures/${slug}`,
  screenshot: `/figures/${slug}/screenshot.webp`,
});

export const FIGURE_TEMPLATES: readonly FigureTemplate[] = [
  figure('order-kiosk', {
    name: 'Order kiosk',
    summary:
      'A cafe website with an interactive, hand-inked order kiosk a visitor plays with: tap the menu, pay with the card and take the receipt.',
    subcategory: 'services',
    brief: [
      'A one-page website for a neighborhood cafe where people order at a self-service kiosk.',
      '',
      'Near the top, an interactive illustration of the order kiosk: an isometric, hand-inked figure a visitor plays with. They tap a drink or a bagel on its screen, pay with a card at the reader and take the printed receipt.',
      '',
      'Below it: the menu with prices, the opening hours, the address with directions, and a short note on how ordering at the kiosk works. Warm, plain and friendly.',
    ].join('\n'),
    addedOn: '2026-10-21',
  }),
];
