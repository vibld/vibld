/**
 * vibld's affiliate tags on registry links (docs/decisions.md D292), with
 * a disclosure line on every site that carries them.
 *
 * A published site is drawn by its scripts, so its registry links are not
 * in the HTML this Worker serves. What is added here, to each HTML page as
 * it is served (as the badge is, `badge.ts`), is a small inline script: a
 * capture-phase listener that, as a visitor clicks or middle-clicks a link
 * inside a `[data-vibld-registry]` section, points it at the same store
 * page with vibld's tag. Links elsewhere on the site, such as a shop's own
 * products, are never touched, and neither is a link that already carries
 * a tag. Exported code carries none of it.
 *
 * The tags are one Worker variable, `VIBLD_AFFILIATE_LINKS`, a JSON object
 * with one entry per program. Unset, empty or unreadable means no script and
 * no disclosure, and every registry link goes to the store as written.
 *
 *   {
 *     "amazon": { "param": "tag", "value": "<associate id>" },
 *     "target": { "wrap": "https://goto.target.com/c/<id>/<ad>/<campaign>?u={url}" },
 *     "etsy": { "wrap": "https://www.awin1.com/cread.php?awinmid=<mid>&awinaffid=<id>&ued={url}" }
 *   }
 *
 * `param` adds one query parameter to the store link; `wrap` sends the
 * visitor through the program's tracking link, with the store link, encoded,
 * in place of `{url}`.
 */

/** The stores a program covers, by the hostnames their links use. */
export const AFFILIATE_STORES: Readonly<Record<string, readonly string[]>> = {
  amazon: ['amazon.com', 'amzn.to'],
  target: ['target.com'],
  walmart: ['walmart.com'],
  babylist: ['babylist.com'],
  etsy: ['etsy.com'],
  crateandbarrel: ['crateandbarrel.com'],
  williamssonoma: ['williams-sonoma.com'],
  potterybarn: ['potterybarn.com', 'potterybarnkids.com'],
  rei: ['rei.com'],
};

export type AffiliateProgram =
  { param: string; value: string } | { wrap: string };

export type AffiliateLinks = Record<string, AffiliateProgram>;

/** The element id of the disclosure line, which also marks a tagged page. */
export const DISCLOSURE_ID = 'vibld-affiliate-disclosure';

/**
 * What the line says. Placeholder wording until Chris approves it (D292);
 * some programs prescribe their own sentence.
 */
export const DISCLOSURE_TEXT =
  'Some registry links on this site earn vibld a commission on qualifying purchases, at no cost to you.';

const SAFE_PARAM = /^[A-Za-z0-9_-]{1,40}$/;
const SAFE_VALUE = /^[A-Za-z0-9._-]{1,80}$/;

function validWrap(wrap: unknown): wrap is string {
  if (typeof wrap !== 'string' || !wrap.includes('{url}')) return false;
  try {
    return new URL(wrap.replace('{url}', 'x')).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * The programs `VIBLD_AFFILIATE_LINKS` configures, each checked, or null
 * when none is. A program vibld does not know, or an entry of the wrong
 * shape, is left out rather than trusted.
 */
export function readAffiliateLinks(
  raw: string | undefined,
): AffiliateLinks | null {
  if (!raw?.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error('publish: VIBLD_AFFILIATE_LINKS is not JSON; no tags');
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const links: AffiliateLinks = {};
  for (const [name, entry] of Object.entries(parsed)) {
    if (!(name in AFFILIATE_STORES)) continue;
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as Record<string, unknown>;
    if (
      typeof e.param === 'string' &&
      typeof e.value === 'string' &&
      SAFE_PARAM.test(e.param) &&
      SAFE_VALUE.test(e.value)
    ) {
      links[name] = { param: e.param, value: e.value };
    } else if (validWrap(e.wrap)) {
      links[name] = { wrap: e.wrap };
    }
  }
  return Object.keys(links).length > 0 ? links : null;
}

/** The program that covers a hostname, if one is configured. */
function programFor(
  hostname: string,
  links: AffiliateLinks,
): string | undefined {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  return Object.keys(links).find((name) =>
    AFFILIATE_STORES[name]!.some((h) => host === h || host.endsWith(`.${h}`)),
  );
}

/**
 * A store link with vibld's tag, or the link as it is: not a store a
 * configured program covers, not https, or already tagged. The page's
 * script does the same in the visitor's browser; this is its reference,
 * and what the tests hold it to.
 */
export function tagLink(href: string, links: AffiliateLinks): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  if (url.protocol !== 'https:') return href;
  const name = programFor(url.hostname, links);
  if (!name) return href;
  const program = links[name]!;
  if ('param' in program) {
    if (url.searchParams.has(program.param)) return href;
    url.searchParams.set(program.param, program.value);
    return url.toString();
  }
  const base = new URL(program.wrap.replace('{url}', 'x'));
  if (url.hostname === base.hostname) return href;
  return program.wrap.replace('{url}', encodeURIComponent(href));
}

const DISCLOSURE_STYLE = [
  'all:initial',
  // Hidden until the script finds a registry link: `all:initial` would
  // otherwise let an inline display win over the `hidden` attribute.
  'display:none',
  'box-sizing:border-box',
  'width:100%',
  'padding:12px 16px 56px',
  'text-align:center',
  'color:#555',
  'background:transparent',
  "font:400 12px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
].join(';');

/**
 * The script and the hidden disclosure line for these programs. The
 * script shows the line once the page has a registry link it would tag,
 * and keeps watching while the page draws, since a single-page site draws
 * its sections after load.
 */
export function affiliateHtml(links: AffiliateLinks): string {
  const stores: Record<string, readonly string[]> = {};
  for (const name of Object.keys(links)) stores[name] = AFFILIATE_STORES[name]!;
  // JSON in a script: `<` is escaped so no value can close the element.
  const config = JSON.stringify({ links, stores }).replace(/</g, '\\u003c');
  const script = `(function(){var c=${config};
function prog(h){h=h.toLowerCase().replace(/^www\\./,'');for(var n in c.stores){var s=c.stores[n];for(var i=0;i<s.length;i++){if(h===s[i]||h.slice(-s[i].length-1)==='.'+s[i])return n}}}
function tag(href){var u;try{u=new URL(href)}catch(e){return href}if(u.protocol!=='https:')return href;var n=prog(u.hostname);if(!n)return href;var p=c.links[n];
if(p.param){if(u.searchParams.has(p.param))return href;u.searchParams.set(p.param,p.value);return u.toString()}
var b=new URL(p.wrap.replace('{url}','x'));if(u.hostname===b.hostname)return href;return p.wrap.replace('{url}',encodeURIComponent(href))}
function link(t){var a=t&&t.closest&&t.closest('a[href]');return a&&a.closest('[data-vibld-registry]')?a:null}
function go(e){var a=link(e.target);if(a){var t=tag(a.href);if(t!==a.href)a.href=t}}
document.addEventListener('click',go,true);document.addEventListener('auxclick',go,true);
function seen(){var as=document.querySelectorAll('[data-vibld-registry] a[href]');for(var i=0;i<as.length;i++){if(as[i].protocol==='https:'&&prog(as[i].hostname)){var d=document.getElementById('${DISCLOSURE_ID}');if(d){d.hidden=false;d.style.display='block'}return true}}return false}
function watch(){if(seen())return;var o=new MutationObserver(function(){if(seen())o.disconnect()});o.observe(document.body,{childList:true,subtree:true})}
if(document.body)watch();else document.addEventListener('DOMContentLoaded',watch)})();`;
  return `<p id="${DISCLOSURE_ID}" hidden style="${DISCLOSURE_STYLE}">${DISCLOSURE_TEXT}</p><script>${script}</script>`;
}

/**
 * The page with the disclosure line and the script before the last
 * `</body>`, outside the app's own root. A fragment with no `</body>`, and
 * a page that already carries them, are returned as they are.
 */
export function injectAffiliate(
  html: string,
  links: AffiliateLinks | null,
): string {
  if (!links || html.includes(`id="${DISCLOSURE_ID}"`)) return html;
  const close = html.toLowerCase().lastIndexOf('</body');
  if (close === -1) return html;
  return `${html.slice(0, close)}${affiliateHtml(links)}${html.slice(close)}`;
}
