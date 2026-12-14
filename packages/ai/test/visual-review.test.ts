import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  REVIEW_AXES,
  VisualReviewSchema,
  addUsage,
  displayFamily,
  readVisualReview,
  renderFindings,
  reviewAverage,
  reviewFindings,
  reviewPasses,
  visualReviewPrompt,
} from '../src/visual-review.ts';
import type { RenderView, VisualReview } from '../src/visual-review.ts';
import { mediaSection } from '../src/plan-provider.ts';
import { PLAN_SYSTEM_PROMPT } from '../src/plan-schema.ts';
import { MEDIA_PLACEMENT_RULE } from '../src/stock-photos.ts';
import { SPEC } from './fixtures/design-spec.ts';

/** A window that saw nothing wrong, with the spec's fonts loaded. */
function view(
  name: RenderView['name'],
  over: Partial<RenderView> = {},
): RenderView {
  return {
    name,
    errors: [],
    failedRequests: [],
    horizontalOverflow: false,
    overflowing: [],
    brokenImages: [],
    brokenVideos: [],
    fontsLoaded: ['Playfair Display', 'DM Sans'],
    h1Font: '"Playfair Display", serif',
    visibleText: 1200,
    ...over,
  };
}

function review(score: number, over: Partial<VisualReview> = {}): VisualReview {
  return {
    scores: Object.fromEntries(
      REVIEW_AXES.map((axis) => [axis.key, score]),
    ) as VisualReview['scores'],
    blocking: [],
    fixes: [],
    ...over,
  };
}

describe('the rendered check (D266)', () => {
  it('finds nothing on a clean page', () => {
    assert.deepEqual(
      renderFindings({ views: [view('desktop'), view('phone')] }, SPEC),
      [],
    );
  });

  it('names a fault seen at both widths once, with both widths', () => {
    const findings = renderFindings(
      {
        views: [
          view('desktop', { errors: ['boom'] }),
          view('phone', { errors: ['boom'] }),
        ],
      },
      SPEC,
    );
    assert.equal(findings.length, 1);
    assert.equal(findings[0]?.check, 'render-error');
    assert.match(findings[0]?.detail ?? '', /desktop and phone width: boom/);
  });

  it('does not name a broken image twice when its file is missing', () => {
    const findings = renderFindings({
      views: [
        view('desktop', {
          failedRequests: ['/hero.jpg'],
          brokenImages: [
            'https://site.vibld-render.invalid/hero.jpg',
            'https://images.example.com/other.jpg',
          ],
        }),
      ],
    });
    assert.deepEqual(
      findings.map((finding) => finding.check),
      ['render-request', 'render-image'],
    );
    assert.doesNotMatch(findings[1]?.detail ?? '', /hero\.jpg/);
  });

  it('reports sideways scrolling on the phone only', () => {
    const wide = { horizontalOverflow: true, overflowing: ['div.marquee'] };
    assert.deepEqual(
      renderFindings({ views: [view('desktop', wide), view('phone')] }),
      [],
    );
    const findings = renderFindings({ views: [view('phone', wide)] });
    assert.equal(findings[0]?.check, 'render-overflow');
    assert.match(findings[0]?.detail ?? '', /div\.marquee/);
  });

  it('reports a page with no visible text', () => {
    const findings = renderFindings({
      views: [view('desktop', { visibleText: 0 }), view('phone')],
    });
    assert.equal(findings[0]?.check, 'render-blank');
    assert.match(findings[0]?.detail ?? '', /at desktop width/);
  });

  it("reports the spec's display face when it did not load", () => {
    const findings = renderFindings(
      {
        views: [
          view('desktop', {
            fontsLoaded: ['DM Sans'],
            h1Font: 'Georgia, serif',
          }),
        ],
      },
      SPEC,
    );
    assert.equal(findings.length, 1);
    assert.equal(findings[0]?.check, 'render-font');
    assert.match(findings[0]?.detail ?? '', /Playfair Display.*Georgia/);
  });

  it('takes the display role, else the first font', () => {
    assert.equal(displayFamily(SPEC), 'Playfair Display');
    assert.equal(displayFamily(undefined), undefined);
    const plain = {
      ...SPEC,
      tokens: {
        ...SPEC.tokens,
        fonts: [{ ...SPEC.tokens.fonts[1]!, role: 'body' }],
      },
    };
    assert.equal(displayFamily(plain), 'DM Sans');
  });
});

describe('the visual review (D266)', () => {
  it('passes at an average of 8 with nothing under 7', () => {
    assert.equal(reviewPasses(review(8)), true);
    assert.equal(reviewAverage(review(8)), 8);
    const low = review(9, {
      scores: { ...review(9).scores, mobile: 6 },
    });
    assert.ok(reviewAverage(low) >= 8);
    assert.equal(reviewPasses(low), false);
    assert.equal(reviewPasses(review(7)), false);
  });

  it('fails on anything blocking, whatever the scores', () => {
    assert.equal(
      reviewPasses(review(10, { blocking: ['The nav wraps onto two lines.'] })),
      false,
    );
  });

  it('turns a failing review into findings, and a passing one into none', () => {
    assert.deepEqual(reviewFindings(review(9)), []);
    const failing = review(7, {
      scores: { ...review(7).scores, typography: 5 },
      blocking: ['The headline is unreadable over the photo.'],
      fixes: [{ axis: 'typography', change: 'h1 from 48px to 96px' }],
    });
    const findings = reviewFindings(failing);
    assert.equal(findings.length, 2);
    assert.ok(findings.every((finding) => finding.severity === 'error'));
    assert.match(findings[0]?.detail ?? '', /^Seen in the screenshots:/);
    assert.equal(
      findings[1]?.detail,
      'Typography scored 5/10: h1 from 48px to 96px',
    );
  });

  it('reads only a reply that matches the schema', () => {
    assert.deepEqual(readVisualReview(review(8)), review(8));
    assert.equal(readVisualReview({ scores: {} }), undefined);
    assert.equal(
      readVisualReview({ ...review(8), fixes: [1, 2, 3, 4] }),
      undefined,
    );
    assert.equal(VisualReviewSchema.safeParse(review(11)).success, false);
  });

  it('reads a reply that is right in substance and off in form', () => {
    const fix = { axis: 'typography', change: 'h1 from 40px to 72px' };
    const read = readVisualReview({
      ...review(8),
      scores: { ...review(8).scores, typography: 7.5 },
      blocking: ['a', 'b', 'c', 'd'],
      fixes: [fix, fix, fix, fix],
    });
    assert.ok(read);
    assert.equal(read.scores.typography, 8);
    assert.equal(read.blocking.length, 3);
    assert.equal(read.fixes.length, 3);
  });

  it("tells the model the page's intent, sections and fonts", () => {
    const prompt = visualReviewPrompt(SPEC);
    assert.match(prompt, /What the page is for:/);
    assert.match(prompt, /Playfair Display/);
    assert.match(visualReviewPrompt(undefined), /no spec/);
  });

  it('adds two calls into one usage', () => {
    const one = {
      inputTokens: 10,
      outputTokens: 2,
      cacheReadInputTokens: 1,
      cacheWriteInputTokens: 0,
    };
    assert.equal(addUsage(undefined, one), one);
    assert.equal(addUsage(one, undefined), one);
    assert.deepEqual(addUsage(one, { ...one, reasoningTokens: 5 }), {
      inputTokens: 20,
      outputTokens: 4,
      cacheReadInputTokens: 2,
      cacheWriteInputTokens: 0,
      reasoningTokens: 5,
    });
  });
});

describe('the craft rules that came with D266', () => {
  it('asks the spec for one signature and at most one heavy technique', () => {
    assert.match(PLAN_SYSTEM_PROMPT, /The first\s+names the signature/);
    assert.match(PLAN_SYSTEM_PROMPT, /at\s+most one heavy technique/);
  });

  it('builds a section around its media wherever media is offered', () => {
    assert.match(MEDIA_PLACEMENT_RULE, /never a flat 50% black wash/);
    assert.match(MEDIA_PLACEMENT_RULE, /re-aim object-position/);
    const section = mediaSection([
      { path: 'media/hero.jpg', kind: 'image', alt: 'Waves at dusk' },
    ]);
    assert.ok(section?.includes(MEDIA_PLACEMENT_RULE));
    assert.ok(!PLAN_SYSTEM_PROMPT.includes(MEDIA_PLACEMENT_RULE));
  });

  it('shapes calls to action and the nav', () => {
    assert.match(PLAN_SYSTEM_PROMPT, /two or three words, verb first/);
    assert.match(
      PLAN_SYSTEM_PROMPT,
      /three to five one- or\s+two-word\s+links/,
    );
  });

  it("tells a build how to play the owner's video", () => {
    const section = mediaSection([
      {
        path: 'media/hero.mp4',
        kind: 'video',
        alt: 'Waves at dusk',
        posterPath: 'media/hero.jpg',
      },
    ]);
    assert.match(section ?? '', /fades in over about 600ms on loadeddata/);
    assert.match(section ?? '', /no CSS transition of its own/);
  });
});
