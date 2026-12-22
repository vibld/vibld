/**
 * The name a published site goes out under (ADR-0010).
 *
 * A slug becomes `<slug>.vibld-preview.dev` -- a DNS label, not a
 * free-text name -- so it is checked against DNS label rules (RFC 1035,
 * lowercase since DNS is case-insensitive but a mixed-case slug would be
 * confusing to type) plus a short reserved list so a published project can
 * never claim a hostname this Worker or a neighboring one already gives
 * meaning to.
 *
 * Here rather than in apps/publish because two places need the same rule:
 * the publish Worker, which decides, and the builder, which says what is
 * wrong before anything is built or sent (D328).
 */

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?$/;

/** The longest DNS label. */
export const MAX_SLUG_CHARS = 63;

/**
 * `share` is apps/preview's own reserved label on the neighboring
 * `vibld-preview.dev` zone (share-token.ts) -- reserved here too in case
 * the two Workers ever end up sharing a route. `www`/`api`/`admin`/
 * `internal`/`status` are reserved on general precedent: a published
 * project's slug should never be mistaken for Vibld's own infrastructure.
 */
const RESERVED_SLUGS = new Set([
  'www',
  'api',
  'admin',
  'internal',
  'status',
  'share',
  'published',
  // The fallback origin owners' own domains point their CNAME at (D189).
  'domains',
]);

/**
 * The shapes apps/preview answers itself on the same domain: a sandbox
 * preview, `{port}-{sandboxId}-{token}` with a 4-5 digit port first, and a
 * share origin, `sh-<uuid>`. apps/preview hands a host to the publish
 * Worker only when it is neither (apps/preview/worker/publish-route.ts), so
 * a slug in either shape could never be reached.
 */
export function isPreviewShaped(slug: string): boolean {
  return /^\d{4,5}-/.test(slug) || slug.startsWith('sh-');
}

export function isValidSlug(slug: string): boolean {
  return (
    SLUG_PATTERN.test(slug) &&
    !RESERVED_SLUGS.has(slug) &&
    !isPreviewShaped(slug)
  );
}

/**
 * What somebody is typing, as an address: "Creek Cleanup" is
 * "creek-cleanup". A hyphen at the end is kept, because the next word may
 * be on its way; `slugFrom` drops it.
 */
export function slugAsTyped(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_SLUG_CHARS);
}

/** A name as a finished address; empty where nothing in it can be one. */
export function slugFrom(text: string): string {
  return slugAsTyped(text).replace(/-+$/, '');
}

/** The address offered for a project's name, one that can be used. */
export function suggestedSlug(name: string): string {
  const slug = slugFrom(name);
  // "2027 Fun Run" is shaped like a preview address on its own.
  return isPreviewShaped(slug) ? slugFrom(`the-${slug}`) : slug;
}

/** Why a slug cannot be used, in words for the person choosing it. */
export function slugProblem(slug: string): string | null {
  if (slug === '') return 'Choose a web address to publish at.';
  if (isValidSlug(slug)) return null;
  if (RESERVED_SLUGS.has(slug)) {
    return `"${slug}" is reserved. Choose another web address.`;
  }
  if (isPreviewShaped(slug)) {
    return `"${slug}" cannot be used. Choose a web address that does not start with "sh-" or with four or five digits and a hyphen.`;
  }
  return `A web address is 3 to ${MAX_SLUG_CHARS} letters, numbers and hyphens, such as "creek-cleanup".`;
}
