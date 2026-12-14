/**
 * Every design in the template catalog by name, and no more: its id, name,
 * one-line summary, kind, use case, catalog category, format, batch and
 * where it is merged. For code that runs on every page and
 * must not carry the catalog itself (`design-templates.ts` is 6.5 MB).
 * Generated beside it by `bin/import-design-catalog.ts`, followed by the
 * Cinematic Hero series (D256), kept by hand, and the niche site series
 * (D283), written by `bin/niche-sites-index.ts`.
 */
import cinematic from '../data/cinematic-hero-index.ts';
import index from '../data/design-template-index.ts';
import niche from '../data/niche-sites-index.ts';
import { hiddenDesign } from './catalog-curation.ts';
import type { DesignFormat, DesignUseCase } from './design-templates.ts';

export interface DesignTemplateName {
  id: string;
  name: string;
  summary: string;
  kind: 'site' | 'app';
  useCase: DesignUseCase;
  /** The catalog's own category, which places it in a subcategory (D161). */
  category: string;
  format: DesignFormat;
  batch: string;
  addedOn: string;
  /**
   * Where it is shown instead of on its own: one of vibld's examples (D85)
   * or another design (D107).
   */
  mergedInto?: { collection: 'examples' | 'templates'; slug: string };
}

/** Every design the catalog has, listed or not. */
export const DESIGN_TEMPLATE_INDEX_ALL: readonly DesignTemplateName[] = [
  ...(index as DesignTemplateName[]),
  ...(cinematic as DesignTemplateName[]),
  ...(niche as DesignTemplateName[]),
];

/** The designs the catalog lists: all of them but those hidden (D254). */
export const DESIGN_TEMPLATE_INDEX: readonly DesignTemplateName[] =
  DESIGN_TEMPLATE_INDEX_ALL.filter((t) => !hiddenDesign(t.id));
