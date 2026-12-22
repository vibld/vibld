/**
 * Slug validation for the Cloudflare auto-publish primary path (ADR-0010).
 * The rule is `@vibld/core`'s site-slug.ts, which the builder reads too.
 */
export { isPreviewShaped, isValidSlug } from '@vibld/core';
