/**
 * Every style in the style gallery by name, and no more (D143): its id,
 * name, theme, group and category. For code that runs on every page and
 * must not carry the gallery itself (`data/style-gallery.json` is several
 * megabytes). Generated beside it by `bin/import-style-gallery.ts`.
 */
import index from '../data/style-gallery-index.ts';
import { hiddenStyle } from './catalog-curation.ts';
import type { StyleGalleryName } from './style-gallery.ts';

export type { StyleGalleryName } from './style-gallery.ts';

/** Every style the gallery has, listed or not. */
export const STYLE_GALLERY_INDEX_ALL: readonly StyleGalleryName[] =
  index as unknown as StyleGalleryName[];

/** The styles the gallery lists: all of them but those hidden (D253). */
export const STYLE_GALLERY_INDEX: readonly StyleGalleryName[] =
  STYLE_GALLERY_INDEX_ALL.filter((style) => !hiddenStyle(style.id));
