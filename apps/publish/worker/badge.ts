/**
 * The "Built with vibld" badge on published sites (docs/decisions.md D237):
 * on every site, and the owner can switch it off from the Ship menu.
 *
 * Added here, to each HTML page as it is served, rather than written into
 * the site's code: exported code carries no badge, a site never has to be
 * published again for the switch to take effect, and a build cannot drop or
 * restyle it by accident.
 *
 * A small link fixed to the bottom corner, styled inline in full so the
 * site's own CSS cannot hide it or lay it out wrongly, and above the site's
 * own layers. Nothing is loaded for it: no script, font or image.
 */

/** The badge's element id, which also marks a page that already has one. */
export const BADGE_ID = 'vibld-badge';

/** Where the badge leads, tagged so visits from it can be told apart. */
export const BADGE_HREF =
  'https://vibld.com/?utm_source=built-with-vibld&utm_medium=badge';

const STYLE = [
  'all:initial',
  'position:fixed',
  'right:12px',
  'bottom:12px',
  'z-index:2147483647',
  'display:inline-block',
  'padding:6px 10px',
  'border-radius:999px',
  'background:#1c1c1e',
  'color:#fafafa',
  "font:500 12px/1.2 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
  'text-decoration:none',
  'box-shadow:0 1px 4px rgba(0,0,0,.25)',
  'cursor:pointer',
].join(';');

export const BADGE_HTML = `<a id="${BADGE_ID}" href="${BADGE_HREF}" target="_blank" rel="noopener" style="${STYLE}">Built with vibld</a>`;

/**
 * The page with the badge as the last thing in its body, before the last
 * `</body>`. A fragment with no `</body>` (not a page a browser shows on
 * its own) and a page that already carries the badge are returned as they
 * are.
 */
export function injectBadge(html: string): string {
  if (html.includes(`id="${BADGE_ID}"`)) return html;
  const close = html.toLowerCase().lastIndexOf('</body');
  if (close === -1) return html;
  return `${html.slice(0, close)}${BADGE_HTML}${html.slice(close)}`;
}
