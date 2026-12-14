import { z } from 'zod';

import type { PlanImage, PlanUsage } from './client.ts';
import type { DesignFinding } from './design-checks.ts';
import type { DesignSpec } from './design-spec.ts';
import type { PlanOutput } from './plan-output.ts';

/**
 * Looking at what a build made (docs/decisions.md, D266).
 *
 * Every other check a build gets reads its files: `design-checks.ts`
 * against the spec, the build service against the compiler. None of them
 * sees the page, so a hero whose text sits on the busy half of its photo,
 * a phone layout that scrolls sideways or a display face that never loaded
 * all pass. This is the half that looks, in two layers.
 *
 * The rendered check is free of any model: the built page is loaded at a
 * desktop and a phone width and the browser is asked what went wrong
 * (`RenderReport`), and `renderFindings` turns that into findings the
 * repair turn already knows how to act on. The visual review is one call
 * to a model that reads images: the two screenshots, the spec and a rubric,
 * answered with scores and at most three changes written as values
 * (`VisualReview`). A page that clears the bar is left alone; one that does
 * not has its changes handed to the same repair turn.
 *
 * The rubric and the bar (an average of 8 with nothing under 7, the three
 * weakest fixed with values rather than adjectives) are adapted from the
 * MIT-licensed MotionSites Web Builder skill's `references/review.md`
 * (Copyright (c) 2026 MotionSites, THIRD_PARTY_NOTICES.md).
 *
 * Pure: the Worker renders (`apps/web/worker/render-check.ts`) and calls
 * the model; this says what to ask and what the answers mean.
 */

/** The two windows a build is looked at in: a laptop and a phone. */
export const RENDER_VIEWS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
] as const;
export type RenderViewName = (typeof RENDER_VIEWS)[number]['name'];

/** What one window of the built page reported. */
export interface RenderView {
  name: RenderViewName;
  /** Console errors and uncaught exceptions, first few, each cut short. */
  errors: string[];
  /** Requests for the project's own files that failed, by path. */
  failedRequests: string[];
  /** Whether the page is wider than the window. */
  horizontalOverflow: boolean;
  /** The first few elements that reach past the window's right edge. */
  overflowing: string[];
  /** Images that finished loading with no pixels, by URL. */
  brokenImages: string[];
  /** Videos that report a media error, by URL. */
  brokenVideos: string[];
  /** Font families the document reports as loaded. */
  fontsLoaded: string[];
  /** The first h1's computed font-family, when there is one. */
  h1Font?: string;
  /** Characters of visible text on the page. */
  visibleText: number;
}

export interface RenderReport {
  views: RenderView[];
}

/** How many entries of each list a report keeps. */
export const MAX_RENDER_ENTRIES = 5;
/** How long one reported message or path may be. */
export const MAX_RENDER_ENTRY_CHARS = 200;

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  '-apple-system',
  'blinkmacsystemfont',
]);

/** A URL's path, or the string itself when it is not a URL. */
function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function familyName(family: string): string {
  return family
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .toLowerCase();
}

/**
 * The display face the spec names: the font whose role says display or
 * heading, else the first one listed.
 */
export function displayFamily(
  spec: DesignSpec | undefined,
): string | undefined {
  const fonts = spec?.tokens.fonts ?? [];
  const display =
    fonts.find((font) => /display|heading|headline|title/i.test(font.role)) ??
    fonts[0];
  return display ? display.family : undefined;
}

/**
 * What a rendered page got wrong, as findings the repair turn acts on.
 * Every one is an error: each is something a visitor sees, and none is a
 * matter of taste.
 */
export function renderFindings(
  report: RenderReport,
  spec?: DesignSpec,
): DesignFinding[] {
  const findings: DesignFinding[] = [];
  const display = displayFamily(spec);
  const finding = (check: string, detail: string) =>
    findings.push({ severity: 'error', check, detail });

  // Each kind of fault once, with the widths it was seen at: the same
  // missing file at both widths is one thing to fix, not two.
  const across = (
    check: string,
    pick: (view: RenderView) => readonly string[],
    say: (entries: string, at: string) => string,
  ) => {
    const seen = new Map<string, RenderViewName[]>();
    for (const view of report.views) {
      for (const entry of pick(view)) {
        seen.set(entry, [...(seen.get(entry) ?? []), view.name]);
      }
    }
    if (seen.size === 0) return;
    const widths = [...new Set([...seen.values()].flat())];
    const at = `at ${widths.join(' and ')} width`;
    finding(
      check,
      say([...seen.keys()].slice(0, MAX_RENDER_ENTRIES).join(', '), at),
    );
  };
  const missing = new Set(report.views.flatMap((view) => view.failedRequests));
  across(
    'render-error',
    (view) => view.errors,
    (entries, at) => `The page logs errors ${at}: ${entries}`,
  );
  across(
    'render-request',
    (view) => view.failedRequests,
    (entries, at) =>
      `These files the page asks for are missing ${at}: ${entries}`,
  );
  across(
    'render-image',
    // An image whose file is missing is already named above.
    (view) => view.brokenImages.filter((url) => !missing.has(pathOf(url))),
    (entries, at) => `These images do not load ${at}: ${entries}`,
  );
  across(
    'render-video',
    (view) => view.brokenVideos,
    (entries, at) => `These videos do not play ${at}: ${entries}`,
  );
  const phone = report.views.find((view) => view.name === 'phone');
  if (phone?.horizontalOverflow) {
    finding(
      'render-overflow',
      `The page scrolls sideways on a 390px phone. Elements reaching past the right edge: ${phone.overflowing.join(', ') || 'unknown'}`,
    );
  }
  const blank = report.views.filter((view) => view.visibleText === 0);
  if (blank.length > 0) {
    finding(
      'render-blank',
      `The page shows no text at all at ${blank.map((view) => view.name).join(' and ')} width: it may be blank, or its content may stay hidden when an animation does not run.`,
    );
  }

  // Once, from the desktop view: a font that loaded loads at every width.
  const desktop = report.views.find((view) => view.name === 'desktop');
  if (display && desktop && !GENERIC_FAMILIES.has(familyName(display))) {
    const wanted = familyName(display);
    const loaded = desktop.fontsLoaded.map(familyName);
    if (!loaded.includes(wanted)) {
      finding(
        'render-font',
        `The spec's display face ${display} is not loaded on the page${desktop.h1Font ? `; the h1 renders in ${desktop.h1Font}` : ''}. Load it (with the weights used) at the top of src/styles.css.`,
      );
    }
  }
  return findings;
}

/** The ten things a page is scored on, 1 to 10 each. */
export const REVIEW_AXES = [
  {
    key: 'firstGlance',
    label: 'First glance',
    asks: 'One clear focal point; you know what it is and where to look within three seconds; it looks made for this subject, not a template.',
  },
  {
    key: 'signature',
    label: 'Signature',
    asks: 'One memorable element (the media, an interaction, a type moment) someone would screenshot.',
  },
  {
    key: 'typography',
    label: 'Typography',
    asks: 'Display type large, confident and tightly tracked; body calm and readable; a consistent scale; nothing default-looking.',
  },
  {
    key: 'composition',
    label: 'Composition and space',
    asks: 'Deliberate negative space, aligned edges, the eye travels headline to message to action; no clutter, nothing equal-weight.',
  },
  {
    key: 'color',
    label: 'Color and light',
    asks: 'A small palette with one accent used with intent; text protected over imagery; depth from light, not decoration.',
  },
  {
    key: 'media',
    label: 'Media integration',
    asks: 'Images and video cropped, placed and layered on purpose, with no text over the busy part of a photo; not rectangles dropped in.',
  },
  {
    key: 'mobile',
    label: 'Mobile',
    asks: 'The phone view is designed, not just stacked: type rescaled, media re-cropped, tap targets at least 44px.',
  },
  {
    key: 'copy',
    label: 'Copy',
    asks: 'Specific, short, believable for this subject; a headline with a point of view; calls to action that start with a verb.',
  },
  {
    key: 'polish',
    label: 'Polish',
    asks: 'Consistent radii, borders and spacing; no stray scrollbars, clipped text or misaligned elements.',
  },
  {
    key: 'fit',
    label: 'Fit to the spec',
    asks: 'What the spec says should be visible is visible, as the spec describes it.',
  },
] as const;
export type ReviewAxis = (typeof REVIEW_AXES)[number]['key'];

/** The bar a page has to clear to be left alone. */
export const REVIEW_PASS_AVERAGE = 8;
export const REVIEW_PASS_MINIMUM = 7;
/** How many changes one review may ask for. */
export const MAX_REVIEW_FIXES = 3;
/** The review's output allowance: scores and three short changes. */
export const REVIEW_MAX_TOKENS = 3_000;

const Score = z.number().int().min(1).max(10);

export const VisualReviewSchema = z.object({
  scores: z.object(
    Object.fromEntries(REVIEW_AXES.map((axis) => [axis.key, Score])) as {
      [K in ReviewAxis]: typeof Score;
    },
  ),
  /** What a visitor would call broken, each in one sentence. */
  blocking: z.array(z.string().min(1)).max(MAX_REVIEW_FIXES),
  /** The changes that lift the weakest scores, each written as values. */
  fixes: z
    .array(
      z.object({
        axis: z.enum(
          REVIEW_AXES.map((axis) => axis.key) as [ReviewAxis, ...ReviewAxis[]],
        ),
        change: z.string().min(1),
      }),
    )
    .max(MAX_REVIEW_FIXES),
});
export type VisualReview = z.infer<typeof VisualReviewSchema>;

export const VISUAL_REVIEW_OUTPUT: PlanOutput = {
  name: 'visual_review',
  schema: VisualReviewSchema,
  instruction: `Reply with JSON only: {"scores": {${REVIEW_AXES.map((axis) => `"${axis.key}": 1-10`).join(', ')}}, "blocking": ["..."], "fixes": [{"axis": "<one of the score keys>", "change": "..."}]}. At most ${MAX_REVIEW_FIXES} blocking entries and ${MAX_REVIEW_FIXES} fixes.`,
};

export const VISUAL_REVIEW_SYSTEM_PROMPT = `You review a website a builder has just made, from two screenshots of it: a 1440px desktop window and a 390px phone window, each showing the first screen. Judge it the way a design jury that has seen a thousand landing pages this year would, honestly. Most first drafts score 6 or 7, and that is normal.

Score each of these from 1 to 10:
${REVIEW_AXES.map((axis) => `- ${axis.key} (${axis.label}): ${axis.asks}`).join('\n')}

blocking lists what a visitor would call broken, in one sentence each: text that cannot be read over an image or video, overlapping elements that should not overlap, a navigation wrapping onto two lines, a desktop hero so tall it hides its call to action, placeholder or filler copy. The owner's uploaded images and some binary files are left out of the screenshots, so an empty image box or a broken-image icon is not a finding. Leave it empty when nothing is broken.

fixes lists the changes that would lift the weakest scores, at most ${MAX_REVIEW_FIXES}, weakest first. Write each one as values a developer can apply without guessing, naming the element: "h1 from 64px to clamp(56px, 8vw, 128px) with letter-spacing -0.04em", "a gradient from rgba(0,0,0,.45) to transparent over the bottom 40% of the hero image", "the stats row on one line with 1px dividers". Never an adjective on its own. A fix keeps the spec's palette, fonts and copy unless the problem is one of them. Leave fixes empty when the page clears the bar.`;

/** The user message: what the page is for and what it should show. */
export function visualReviewPrompt(spec: DesignSpec | undefined): string {
  if (!spec) {
    return 'The page has no spec. Score it on what it shows.';
  }
  const lines = [
    `What the page is for: ${spec.intent}`,
    `Sections, in order: ${spec.sections.map((section) => section.id).join(', ')}`,
  ];
  const fonts = spec.tokens.fonts
    .map((font) => `${font.role}: ${font.family}`)
    .join('; ');
  if (fonts) lines.push(`Fonts: ${fonts}`);
  if (spec.checks.length > 0) {
    lines.push(
      `What the spec says should be visible:\n${spec.checks
        .slice(0, 12)
        .map((check) => `- ${check}`)
        .join('\n')}`,
    );
  }
  return lines.join('\n\n');
}

export function reviewAverage(review: VisualReview): number {
  const scores = Object.values(review.scores);
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

/** Whether a page clears the bar and is left alone. */
export function reviewPasses(review: VisualReview): boolean {
  return (
    review.blocking.length === 0 &&
    reviewAverage(review) >= REVIEW_PASS_AVERAGE &&
    Math.min(...Object.values(review.scores)) >= REVIEW_PASS_MINIMUM
  );
}

/** A review that did not clear the bar, as findings for the repair turn. */
export function reviewFindings(review: VisualReview): DesignFinding[] {
  if (reviewPasses(review)) return [];
  return [
    ...review.blocking.map((detail) => ({
      severity: 'error' as const,
      check: 'visual-review',
      detail: `Seen in the screenshots: ${detail}`,
    })),
    ...review.fixes.map((fix) => ({
      severity: 'error' as const,
      check: 'visual-review',
      detail: `${REVIEW_AXES.find((axis) => axis.key === fix.axis)?.label ?? fix.axis} scored ${review.scores[fix.axis]}/10: ${fix.change}`,
    })),
  ];
}

/** The review's reply, or undefined when it is not one. */
export function readVisualReview(plan: unknown): VisualReview | undefined {
  const parsed = VisualReviewSchema.safeParse(tidyReview(plan));
  return parsed.success ? parsed.data : undefined;
}

/**
 * A reply that is right in substance and off in form is still read: a score
 * of 7.5 is rounded into 1 to 10, and a fourth blocking item or fix is cut,
 * so a paid review is not thrown away over a detail.
 */
function tidyReview(plan: unknown): unknown {
  if (!plan || typeof plan !== 'object') return plan;
  const reply = plan as Record<string, unknown>;
  const scores =
    reply.scores && typeof reply.scores === 'object'
      ? Object.fromEntries(
          Object.entries(reply.scores as Record<string, unknown>).map(
            ([key, value]) => [
              key,
              typeof value === 'number' && Number.isFinite(value)
                ? Math.min(10, Math.max(1, Math.round(value)))
                : value,
            ],
          ),
        )
      : reply.scores;
  const cut = (list: unknown) =>
    Array.isArray(list) ? list.slice(0, MAX_REVIEW_FIXES) : list;
  return {
    ...reply,
    scores,
    blocking: cut(reply.blocking),
    fixes: cut(reply.fixes),
  };
}

/** Two calls' usage as one, for a hold that paid for both. */
export function addUsage(
  a: PlanUsage | undefined,
  b: PlanUsage | undefined,
): PlanUsage | undefined {
  if (!a) return b;
  if (!b) return a;
  const reasoning =
    a.reasoningTokens === undefined && b.reasoningTokens === undefined
      ? undefined
      : (a.reasoningTokens ?? 0) + (b.reasoningTokens ?? 0);
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadInputTokens: a.cacheReadInputTokens + b.cacheReadInputTokens,
    cacheWriteInputTokens: a.cacheWriteInputTokens + b.cacheWriteInputTokens,
    ...(reasoning === undefined ? {} : { reasoningTokens: reasoning }),
  };
}

/** The screenshots a review is sent: what the render step captured. */
export type ReviewShots = readonly PlanImage[];
