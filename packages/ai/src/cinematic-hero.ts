/**
 * The Cinematic Hero series (docs/decisions.md, D256) as catalog designs.
 *
 * `../data/cinematic-hero.ts` holds each design as vibld wrote it: what it
 * is for, its image, palette, faces, layout and motion. This module gives
 * each one the shape every catalog design has (`DesignTemplate`): its
 * tokens solved from its palette, every text pair measured, and a build
 * prompt with the ten sections, so a Cinematic design is listed, previewed,
 * picked and built exactly as an imported one is.
 */
import data from '../data/cinematic-hero.ts';
import { contrastRatio } from './contrast.ts';
import type {
  DesignContrastCheck,
  DesignHero,
  DesignSource,
  DesignTemplate,
  DesignUseCase,
} from './design-templates.ts';
import type { StyleTokens } from './style-presets.ts';

interface CinematicFace {
  family: string;
  /** The Google Fonts axis to load (`wght@400;700`), or '' for one style. */
  axis: string;
  use: string;
}

export interface CinematicSpec {
  id: string;
  name: string;
  summary: string;
  useCase: DesignUseCase;
  purpose: string;
  audience: readonly string[];
  mood: string;
  imagery: string;
  /** What the series' image (D259) shows, as its alt text. */
  imageAlt: string;
  spacing: string;
  palette: readonly { role: string; hex: string }[];
  /** The tokens drawn by hand; the rest are solved from these. */
  tokens: {
    background: string;
    foreground: string;
    primary: string;
    onPrimary?: string;
    card?: string;
    cardForeground?: string;
    accent?: string;
    onAccent?: string;
  };
  display: CinematicFace;
  body: CinematicFace;
  typeWhy: string;
  headline: string;
  subcopy: string;
  cta: string;
  layout: readonly string[];
  components: readonly string[];
  interactions: readonly string[];
  signatureMotion: string;
  avoid: string;
}

export const CINEMATIC_SPECS = data as readonly CinematicSpec[];

export const CINEMATIC_BATCH = 'cinematic-hero';
export const CINEMATIC_ADDED_ON = '2026-10-22';
/** The catalog category, and the Websites subcategory, they are listed in. */
export const CINEMATIC_CATEGORY = 'cinematic';

/**
 * Where the series' hero images are served (D264): vibld.com's own static
 * files, one WebP per width, at paths that never change, so a site built
 * from a design can keep using its image by URL.
 */
export const CINEMATIC_IMAGE_ORIGIN = 'https://vibld.com';
/** The widths each image is served at, the largest its own. */
export const CINEMATIC_IMAGE_WIDTHS = [800, 1600, 2688] as const;
export const CINEMATIC_IMAGE_SIZE = { width: 2688, height: 1535 } as const;

/** A design's hero image at one of `CINEMATIC_IMAGE_WIDTHS`, from the site root. */
export function cinematicImagePath(
  id: string,
  width: (typeof CINEMATIC_IMAGE_WIDTHS)[number] = CINEMATIC_IMAGE_SIZE.width,
): string {
  const suffix = width === CINEMATIC_IMAGE_SIZE.width ? '' : `-${width}`;
  return `/img/cinematic/${id}${suffix}.webp`;
}

/** What every Cinematic build prompt assumes, first in its brief. */
export const CINEMATIC_BASELINE = `### How to use these prompts
Each Cinematic Hero prompt describes one page: a full-bleed hero built around a single generated image, and one supporting section in the same style. The rules below apply to every one of them.

### Cinematic Hero principles
- One full-bleed hero per page. The image is the subject, not decoration.
- An oversized display headline of two to four words that runs past an edge or overlaps the subject. It is live text, never part of the image.
- A tiny nav: a wordmark and three or four small links, one pill-shaped primary action, and at most one quiet secondary action.
- The hero image returns as the page background, blurred 40 to 80px and darkened, so the hero sits in a card with 24 to 32px corners.
- A tight palette: two or three colors taken from the image and one accent, used mostly on the primary action.
- A distinct display face with a quiet body face. Small labels get wide tracking.
- Small glass or chip details (a stat, a tag, an avatar row, a counter), never a wall of features.
- One signature motion and a staggered text reveal. prefers-reduced-motion turns every loop off and shows still frames.
- On phones the headline keeps its bleed at a clamp() size, the subject stays in frame, a video becomes its poster, and chips stack under the action.

### Engineering baseline
- TypeScript strict mode, small typed components, and one source of truth for design tokens (CSS variables consumed by Tailwind).
- All copy lives in one typed content file, so the owner can edit words without touching layout.
- Every form validates on the client, says what went wrong in plain words beside the field, and never claims success it has not had.
- No secrets in the bundle and no third-party scripts beyond Google Fonts.`;

export const CINEMATIC_SOURCE: DesignSource = {
  batch: CINEMATIC_BATCH as DesignSource['batch'],
  repository: 'vibld/vibld-internal',
  path: 'packages/ai/data/cinematic-hero.ts',
  commit: '',
  updated: CINEMATIC_ADDED_ON,
  baseline: CINEMATIC_BASELINE,
};

const WHITE = '#ffffff';
const BLACK = '#000000';

function channel(hex: string, at: number): number {
  return Number.parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16);
}

/** `a` moved `amount` of the way to `b`, in sRGB. */
function mix(a: string, b: string, amount: number): string {
  let out = '#';
  for (let at = 0; at < 3; at++) {
    const value = Math.round(
      channel(a, at) + (channel(b, at) - channel(a, at)) * amount,
    );
    out += value.toString(16).padStart(2, '0');
  }
  return out;
}

const ratio = (a: string, b: string) => contrastRatio(a, b) ?? 1;

/** Of the candidates, the first that reads at 4.5:1 on `surface`, else the best. */
function readableOn(surface: string, candidates: readonly string[]): string {
  const found = candidates.find((c) => ratio(c, surface) >= 4.5);
  if (found) return found;
  return [...candidates].sort(
    (a, b) => ratio(b, surface) - ratio(a, surface),
  )[0]!;
}

function solveTokens(spec: CinematicSpec): StyleTokens['colors'] {
  const t = spec.tokens;
  const { background, foreground, primary } = t;
  const ink = [foreground, background, WHITE, BLACK];
  const card = t.card ?? mix(background, foreground, 0.08);
  const cardForeground = t.cardForeground ?? readableOn(card, ink);
  const accent = t.accent ?? card;
  const muted = mix(background, foreground, 0.1);
  let mutedForeground = mix(foreground, background, 0.25);
  if (
    ratio(mutedForeground, muted) < 4.5 ||
    ratio(mutedForeground, background) < 4.5
  ) {
    mutedForeground = foreground;
  }
  const destructive = '#d93a3a';
  return {
    primary,
    onPrimary: t.onPrimary ?? readableOn(primary, ink),
    secondary: card,
    onSecondary: cardForeground,
    accent,
    onAccent: t.onAccent ?? readableOn(accent, ink),
    background,
    foreground,
    card,
    cardForeground,
    muted,
    mutedForeground,
    border: mix(background, foreground, 0.2),
    destructive,
    onDestructive: readableOn(destructive, [WHITE, BLACK]),
  };
}

/** The pairs a reader reads, each measured. */
const TEXT_PAIRS: readonly [
  keyof StyleTokens['colors'],
  keyof StyleTokens['colors'],
  string,
][] = [
  ['foreground', 'background', 'body text on the page'],
  ['cardForeground', 'card', 'text on cards and chips'],
  ['mutedForeground', 'muted', 'secondary text on muted surfaces'],
  ['mutedForeground', 'background', 'secondary text on the page'],
  ['onPrimary', 'primary', 'label on the primary action'],
  ['onSecondary', 'secondary', 'label on secondary surfaces'],
  ['onAccent', 'accent', 'label on the accent'],
  ['onDestructive', 'destructive', 'error label'],
];

function contrastChecks(colors: StyleTokens['colors']): DesignContrastCheck[] {
  const round = (n: number) => Math.floor(n * 100) / 100;
  return [
    ...TEXT_PAIRS.map(([fg, bg, use]) => ({
      use,
      fg: colors[fg],
      bg: colors[bg],
      ratio: round(ratio(colors[fg], colors[bg])),
      target: 4.5,
    })),
    {
      use: 'primary action against the page',
      fg: colors.primary,
      bg: colors.background,
      ratio: round(ratio(colors.primary, colors.background)),
      target: 3,
    },
    {
      use: 'blurred hero echo behind the card, decorative, exempt',
      exempt: true,
    },
  ];
}

function fontsUrl(faces: readonly CinematicFace[]): string {
  const families = faces
    .map(
      (f) =>
        `family=${f.family.replace(/ /g, '+')}${f.axis ? `:${f.axis}` : ''}`,
    )
    .join('&');
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

function buildPrompt(
  spec: CinematicSpec,
  colors: StyleTokens['colors'],
  checks: readonly DesignContrastCheck[],
  googleFontsUrl: string,
): string {
  const list = (items: readonly string[]) =>
    items.map((i) => `- ${i}`).join('\n');
  const srcset = cinematicSrcset(spec.id);
  const verified = checks
    .filter((c) => c.ratio !== undefined)
    .map((c) => `${c.use} ${c.fg} on ${c.bg} ${c.ratio!.toFixed(2)}:1`)
    .join('; ');
  return `### Goal
Build **${spec.name}**: ${spec.purpose} It is one cinematic hero and one supporting section, in the Cinematic Hero series.

### Stack
React + TypeScript + Vite and Tailwind CSS. Motion in CSS and the Web Animations API. No backend: the page is static, and any form keeps its result on the page until the owner connects an endpoint.

### Pages & layout
${spec.layout.map((line, at) => `${at + 1}. ${line}.`).join('\n')}

Copy to start from, all in \`content.ts\`: headline "${spec.headline}", subcopy "${spec.subcopy}", primary action "${spec.cta}". On phones the headline keeps its bleed at a clamp() size, the subject stays in frame, and chips stack under the action.

### Design system
Mood: ${spec.mood}

Palette: ${spec.palette.map((p) => `${p.role} \`${p.hex}\``).join(', ')}. Tokens: background \`${colors.background}\`, foreground \`${colors.foreground}\`, primary \`${colors.primary}\` with \`${colors.onPrimary}\` labels, cards \`${colors.card}\`.

Type: ${spec.display.family} for ${spec.display.use}; ${spec.body.family} for ${spec.body.use}. Load both from ${googleFontsUrl}. Small labels in ${spec.body.family} with 0.12em tracking.

Corners: 28px on the hero card, 16px on cards, pills fully round. Spacing: ${spec.spacing}

Hero image: ${spec.imagery} The series made this image for the design: ${CINEMATIC_IMAGE_ORIGIN}${cinematicImagePath(spec.id)}, ${CINEMATIC_IMAGE_SIZE.width} by ${CINEMATIC_IMAGE_SIZE.height}, alt text "${spec.imageAlt}". Use it by that absolute URL, with \`srcset="${srcset}"\`, unless the person has uploaded a hero image of their own, which then takes its place. Never a placeholder photo or a stock image of people.

### Components & interactions
${list(spec.components)}

Motion:
${list(spec.interactions)}

The signature motion is: ${spec.signatureMotion} Keep it to that one; everything else is a 150 to 300ms state change. With prefers-reduced-motion, loops stop, videos show their poster and reveals are instant.

### Data & state
All copy and the supporting section's items live in one typed \`content.ts\`. Inputs validate as the visitor types and report a result inline; nothing is sent anywhere until the owner connects a form endpoint.

### Accessibility
WCAG 2.2 AA. The headline is real text, not part of the image, and the image has alt text describing it. Every control has a visible focus ring and a 44px target. Verified contrast: ${verified}.

### Security
No third-party scripts other than Google Fonts. Forms carry a hidden honeypot field and cap input length.

### Performance & SEO
Serve the hero image as AVIF or WebP with its width and height, \`fetchpriority="high"\` and no lazy loading; the blurred echo reuses the same file with a CSS filter. Preconnect to Google Fonts. Title and meta description come from \`content.ts\`. Largest contentful paint under 2.5s on a mid-range phone.

### Guardrails
- Avoid: ${spec.avoid}
- One accent color, one primary action, at most four nav links.
- No carousel or slider in the hero, no mega menu, no emoji or clip-art icons, no hard offset shadows.
- No purple-to-blue gradient and no stock photos of people at desks.
- The brand is invented. Use no real company's name, logo or trademark.
`;
}

/** Every width a design's hero image is served at, by absolute URL. */
function cinematicSrcset(id: string): string {
  return CINEMATIC_IMAGE_WIDTHS.map(
    (width) =>
      `${CINEMATIC_IMAGE_ORIGIN}${cinematicImagePath(id, width)} ${width}w`,
  ).join(', ');
}

function heroOf(spec: CinematicSpec): DesignHero {
  return {
    headline: spec.headline,
    subcopy: spec.subcopy,
    cta: spec.cta,
    image: {
      path: cinematicImagePath(spec.id),
      url: `${CINEMATIC_IMAGE_ORIGIN}${cinematicImagePath(spec.id)}`,
      srcset: cinematicSrcset(spec.id),
      ...CINEMATIC_IMAGE_SIZE,
      alt: spec.imageAlt,
    },
  };
}

function toTemplate(spec: CinematicSpec): DesignTemplate {
  const colors = solveTokens(spec);
  const checks = contrastChecks(colors);
  const googleFontsUrl = fontsUrl([spec.display, spec.body]);
  const drawn = new Set(spec.palette.map((p) => p.hex.toLowerCase()));
  const derived = (
    Object.keys(colors) as (keyof StyleTokens['colors'])[]
  ).filter((token) => !drawn.has(colors[token]) && colors[token] !== WHITE);
  return {
    id: spec.id,
    name: spec.name,
    summary: spec.summary,
    kind: 'site',
    useCase: spec.useCase,
    category: CINEMATIC_CATEGORY,
    complexity: 'single page: hero and one section',
    format: 'design',
    batch: CINEMATIC_BATCH,
    addedOn: CINEMATIC_ADDED_ON,
    purpose: spec.purpose,
    audience: spec.audience,
    layout: spec.layout,
    components: spec.components,
    interactions: spec.interactions,
    dataModel: ['Content{headline, subcopy, cta, section items}'],
    stack: ['React', 'TypeScript', 'Tailwind CSS'],
    style: {
      mood: spec.mood,
      imagery: spec.imagery,
      spacing: spec.spacing,
      palette: spec.palette,
      typography: {
        display: `${spec.display.family}, ${spec.display.use}`,
        body: `${spec.body.family}, ${spec.body.use}`,
      },
      fonts: {
        display: {
          asWritten: spec.display.family,
          family: spec.display.family,
          onGoogleFonts: true,
        },
        body: {
          asWritten: spec.body.family,
          family: spec.body.family,
          onGoogleFonts: true,
        },
      },
      typeSet: [
        { family: spec.display.family, role: 'display', use: spec.display.use },
        { family: spec.body.family, role: 'body', use: spec.body.use },
      ],
      typeWhy: spec.typeWhy,
      contrastChecks: checks,
      tokens: {
        colors,
        typography: {
          headingFont: spec.display.family,
          bodyFont: spec.body.family,
          googleFontsUrl,
        },
        radius: { sm: '8px', md: '16px', lg: '28px', pill: '999px' },
      },
      derived,
    },
    hero: heroOf(spec),
    buildPrompt: buildPrompt(spec, colors, checks, googleFontsUrl),
  };
}

/** The 24 designs, in the order the series lists them. */
export const CINEMATIC_TEMPLATES: readonly DesignTemplate[] =
  CINEMATIC_SPECS.map(toTemplate);
