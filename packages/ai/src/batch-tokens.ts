/**
 * The palette work a design batch vibld writes itself needs (the niche
 * sites, D283): the fifteen tokens solved from the few colors a design
 * draws by hand, every text pair measured, and the Google Fonts address
 * for its faces. The imported catalog arrives with all of this done.
 */
import { contrastRatio } from './contrast.ts';
import type { DesignContrastCheck } from './design-templates.ts';
import type { StyleTokens } from './style-presets.ts';

export type TokenColors = StyleTokens['colors'];

/** The tokens drawn by hand; the rest are solved from these. */
export interface DrawnTokens {
  background: string;
  foreground: string;
  primary: string;
  onPrimary?: string;
  card?: string;
  cardForeground?: string;
  accent?: string;
  onAccent?: string;
}

export interface BatchFace {
  family: string;
  /** The Google Fonts axis to load (`wght@400;700`), or '' for one style. */
  axis: string;
  use: string;
}

const WHITE = '#ffffff';
const BLACK = '#000000';

function channel(hex: string, at: number): number {
  return Number.parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16);
}

/** `a` moved `amount` of the way to `b`, in sRGB. */
export function mix(a: string, b: string, amount: number): string {
  let out = '#';
  for (let at = 0; at < 3; at++) {
    const value = Math.round(
      channel(a, at) + (channel(b, at) - channel(a, at)) * amount,
    );
    out += value.toString(16).padStart(2, '0');
  }
  return out;
}

export const ratio = (a: string, b: string) => contrastRatio(a, b) ?? 1;

/** Of the candidates, the first that reads at 4.5:1 on `surface`, else the best. */
export function readableOn(
  surface: string,
  candidates: readonly string[],
): string {
  const found = candidates.find((c) => ratio(c, surface) >= 4.5);
  if (found) return found;
  return [...candidates].sort(
    (a, b) => ratio(b, surface) - ratio(a, surface),
  )[0]!;
}

export function solveTokens(t: DrawnTokens): TokenColors {
  const { background, foreground, primary } = t;
  const ink = [foreground, background, WHITE, BLACK];
  const card = t.card ?? mix(background, foreground, 0.06);
  const cardForeground = t.cardForeground ?? readableOn(card, ink);
  const accent = t.accent ?? card;
  const muted = mix(background, foreground, 0.08);
  let mutedForeground = mix(foreground, background, 0.25);
  if (
    ratio(mutedForeground, muted) < 4.5 ||
    ratio(mutedForeground, background) < 4.5
  ) {
    mutedForeground = foreground;
  }
  const destructive = '#c62f2f';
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
    border: mix(background, foreground, 0.18),
    destructive,
    onDestructive: readableOn(destructive, [WHITE, BLACK]),
  };
}

/** The pairs a reader reads, each measured. */
export const TEXT_PAIRS: readonly [
  keyof TokenColors,
  keyof TokenColors,
  string,
][] = [
  ['foreground', 'background', 'body text on the page'],
  ['cardForeground', 'card', 'text on cards'],
  ['mutedForeground', 'muted', 'secondary text on muted surfaces'],
  ['mutedForeground', 'background', 'secondary text on the page'],
  ['onPrimary', 'primary', 'label on the primary action'],
  ['onSecondary', 'secondary', 'label on secondary surfaces'],
  ['onAccent', 'accent', 'label on the accent'],
  ['onDestructive', 'destructive', 'error label'],
];

export function contrastChecks(colors: TokenColors): DesignContrastCheck[] {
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
  ];
}

export function fontsUrl(faces: readonly BatchFace[]): string {
  const families = faces
    .map(
      (f) =>
        `family=${f.family.replace(/ /g, '+')}${f.axis ? `:${f.axis}` : ''}`,
    )
    .join('&');
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

/** The tokens that are none of the palette's own swatches. */
export function derivedTokens(
  colors: TokenColors,
  palette: readonly { hex: string }[],
): (keyof TokenColors)[] {
  const drawn = new Set(palette.map((p) => p.hex.toLowerCase()));
  return (Object.keys(colors) as (keyof TokenColors)[]).filter(
    (token) =>
      !drawn.has(colors[token].toLowerCase()) && colors[token] !== WHITE,
  );
}
