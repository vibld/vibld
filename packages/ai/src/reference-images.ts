/**
 * Reference screenshots (docs/decisions.md, D251): up to three images a
 * person attaches to one build, each with what to take from it. They are
 * sent to the model as image input with the build's first call, the one
 * that writes the spec, and are not kept once the build is over.
 *
 * Pure: the bounds, the choices offered, and the words the build is given
 * about them. Storage is the Worker's (`apps/web/worker/reference-images.ts`).
 */
import { CHARS_PER_OUTPUT_TOKEN } from './limits.ts';
import type { PlanImage } from './client.ts';

export const MAX_REFERENCE_IMAGES = 3;

/**
 * Whether a provider's client sends reference screenshots: Anthropic and
 * OpenAI read images; DeepSeek and a local model do not. By name, so the
 * builder can ask without loading any client.
 */
export function supportsImageInput(provider: string): boolean {
  return provider === 'anthropic' || provider === 'openai';
}

/** 4 MB a screenshot, as uploaded. */
export const MAX_REFERENCE_IMAGE_BYTES = 4 * 1024 * 1024;

/** What a person can ask to be taken from a screenshot, by value. */
export const REFERENCE_TAKE_FROM = [
  { value: '', label: 'Overall layout' },
  { value: 'hero layout', label: 'Hero' },
  { value: 'pricing layout', label: 'Pricing' },
  { value: 'social proof layout', label: 'Social proof' },
  { value: 'navigation', label: 'Navigation' },
  { value: 'typography and spacing', label: 'Type and spacing' },
] as const;

export type ReferenceTakeFrom = (typeof REFERENCE_TAKE_FROM)[number]['value'];

export function isReferenceTakeFrom(
  value: unknown,
): value is ReferenceTakeFrom {
  return REFERENCE_TAKE_FROM.some((option) => option.value === value);
}

/** One screenshot as the build reads it. */
export interface ReferenceImage extends PlanImage {
  takeFrom?: ReferenceTakeFrom;
}

/**
 * What an image is counted as against a call's input budget, in
 * characters. A provider scales a large screenshot down to about 1,600
 * tokens, so this is the most one can cost.
 */
export const REFERENCE_IMAGE_INPUT_CHARS = 1600 * CHARS_PER_OUTPUT_TOKEN;

/**
 * What the build is told about the screenshots it was sent, after the
 * request: take their structure, never their words or brand. With a
 * gallery style as well, the screenshots lead on layout and the style on
 * tokens.
 */
export function referenceImagesSection(
  images: readonly Pick<ReferenceImage, 'takeFrom'>[],
  withStyle: boolean,
): string {
  const lines = [
    images.length === 1
      ? 'A reference screenshot is attached.'
      : `${images.length} reference screenshots are attached, in order.`,
    'Take their structure, grid, spacing rhythm, type hierarchy and component shapes.',
    'Do not copy their text, logos, brand names, photos, illustrations or exact color values. Write all copy fresh for this product.',
    ...images.flatMap((image, i) =>
      image.takeFrom ? [`Reference ${i + 1}: take the ${image.takeFrom}.`] : [],
    ),
    ...(withStyle
      ? [
          'Where a reference and the style conflict, follow the reference for layout and the style for colors, type and corners.',
        ]
      : []),
  ];
  return `--- BEGIN REFERENCE SCREENSHOTS ---
${lines.join('\n')}
--- END REFERENCE SCREENSHOTS ---`;
}
