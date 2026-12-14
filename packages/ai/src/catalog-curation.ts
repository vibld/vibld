/**
 * What the catalog no longer lists (docs/decisions.md, D253, D254).
 *
 * The style gallery and the design catalog are imported from
 * Drummond-IT/designs-v1 and never edited by hand, so what vibld hides is
 * kept beside them in `data/catalog-curation.ts`: each hidden style or
 * design, why, and the page its old address redirects to. A hidden entry
 * is left out of every listing (the gallery, the builder's picker, a
 * build's inspiration, the sitemap) but stays in the data, so a project
 * already built on one keeps building.
 *
 * A design with one dated tell stays listed with a correction appended to
 * its brief instead (D254, `fixes`): one line per tell, in our own words,
 * that overrides what the catalog's build prompt says about it.
 */
import data from '../data/catalog-curation.ts';

export interface HiddenEntry {
  /** Why it is hidden: "near-twin", or "dated: " and the tells found. */
  why: string;
  /** The path its page now redirects to. */
  to: string;
}

/** The dated tells a design's brief can be corrected for (D254). */
export type DesignTell =
  | 'emoji-clipart'
  | 'hard-shadow'
  | 'heavy-nav'
  | 'hero-carousel'
  | 'meaningless-motion'
  | 'purple-blue-gradient'
  | 'stock-photos';

interface Curation {
  styles: Record<string, HiddenEntry>;
  designs: Record<string, HiddenEntry>;
  fixes: Record<string, readonly DesignTell[]>;
}

export const CURATION = data as Curation;

/** The curation of a style gallery entry, if it is hidden. */
export function hiddenStyle(id: string): HiddenEntry | undefined {
  return Object.hasOwn(CURATION.styles, id) ? CURATION.styles[id] : undefined;
}

/** The curation of a catalog design, if it is hidden. */
export function hiddenDesign(id: string): HiddenEntry | undefined {
  return Object.hasOwn(CURATION.designs, id) ? CURATION.designs[id] : undefined;
}

/** What each tell's correction tells the builder, as one line. */
export const TELL_CORRECTIONS: Readonly<Record<DesignTell, string>> = {
  'emoji-clipart':
    'Icons are inline SVG line icons from one set at one stroke weight. No emoji and no clip art as icons, badges or decoration.',
  'hard-shadow':
    'No hard offset shadows (zero blur). Depth comes from soft, low-opacity shadows or from borders.',
  'heavy-nav':
    'Navigation is one row of at most six links and one action. No mega menu: deeper pages are linked from their section and the footer.',
  'hero-carousel':
    'The hero is one still composition with one message and one action. No carousel, slider or auto-rotating images in it.',
  'meaningless-motion':
    'Motion only shows a change of state, 150 to 300ms. Nothing bounces, wobbles or loops for decoration, and prefers-reduced-motion turns motion off.',
  'purple-blue-gradient':
    "No purple-to-blue gradient, in text or behind it. Color comes from the product's own subject, and a gradient is used only where it means something.",
  'stock-photos':
    'No stock photography of people (office teams, handshakes, smiling portraits). Show the product, the place or the work itself, or a drawn composition.',
};

/** The corrections a listed design's brief carries, or an empty list. */
export function designFixes(id: string): readonly DesignTell[] {
  return Object.hasOwn(CURATION.fixes, id) ? CURATION.fixes[id]! : [];
}

/**
 * The section appended to a corrected design's brief, or an empty string.
 * It comes last so it is the instruction the model reads as final.
 */
export function correctionSection(id: string): string {
  const tells = designFixes(id);
  if (tells.length === 0) return '';
  return `### Corrections\n\nThese override anything above.\n\n${tells
    .map((tell) => `- ${TELL_CORRECTIONS[tell]}`)
    .join('\n')}\n`;
}

const STYLE_PAGE = /^\/styles\/gallery\/([a-z0-9-]+)\/?$/;
const DESIGN_PAGE = /^\/templates\/([a-z0-9-]+)\/?$/;

/**
 * Where a hidden entry's old page now lives, for vibld.com's worker to
 * redirect to, or null for any other path.
 */
export function curatedRedirect(pathname: string): string | null {
  const style = STYLE_PAGE.exec(pathname);
  if (style) return hiddenStyle(style[1]!)?.to ?? null;
  const design = DESIGN_PAGE.exec(pathname);
  if (design) return hiddenDesign(design[1]!)?.to ?? null;
  return null;
}
