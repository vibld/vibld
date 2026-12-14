/**
 * The starting styles (docs/decisions.md, D250): six style seeds Chris
 * wrote for vibld, kept in the style gallery beside the imported styles
 * and offered first, with one suggested from what the person describes.
 *
 * A seed is the short form a person can read and edit: its faces, a base
 * size and modular scale, a density, one corner radius, a palette, a rule
 * for each of four sections and what to avoid. `seedEntry` expands it into
 * a full gallery entry (tokens, type scale, contrast pairs measured here,
 * and a build prompt in the gallery's ten sections), so a build in a seed
 * gets exactly what a build in any gallery style gets (D145, D146) and the
 * color editor works on it (D147).
 *
 * The importer adds the expanded seeds to every import
 * (`bin/import-style-gallery.ts`), so an import from designs-v1 never
 * drops them. The seeds are abstracted rules: no text, screenshots or
 * assets from any gallery site are in them.
 */
import { contrastRatio, parseHex } from './contrast.ts';
import type {
  StyleColorToken,
  StyleContrastCheck,
  StyleGalleryCategory,
  StyleGalleryEntry,
  StyleGalleryGroup,
  StyleGalleryTheme,
  StyleTypeStep,
} from './style-gallery.ts';

export type StyleSeedSection = 'hero' | 'pricing' | 'socialProof' | 'nav';

export interface StyleSeed {
  id: string;
  name: string;
  /** Words in a description that make this seed the suggested one. */
  bestFor: string[];
  summary: string;
  group: StyleGalleryGroup;
  category: StyleGalleryCategory;
  theme: StyleGalleryTheme;
  signature: string[];
  tokens: {
    headingFont: string;
    headingWeight: number;
    bodyFont: string;
    monoFont?: string;
    typeScale: number;
    baseSize: number;
    density: 'airy' | 'medium' | 'dense';
    radius: number;
    palette: {
      bg: string;
      surface: string;
      text: string;
      muted: string;
      accent: string;
      /** A second accent, for marks only. */
      accent2?: string;
    };
  };
  sections: Record<StyleSeedSection, string>;
  avoid: string[];
}

export const STYLE_SEEDS: readonly StyleSeed[] = [
  {
    id: 'editorial-calm',
    name: 'Editorial calm',
    bestFor: ['saas', 'b2b', 'fintech', 'compliance', 'software', 'finance'],
    summary:
      'Large serif headline, generous whitespace, one accent color, product view below the fold line.',
    group: 'saas',
    category: 'editorial-serif',
    theme: 'light',
    signature: [
      'serif headlines over a neutral sans-serif body',
      'one blue accent and nothing else saturated',
      'airy spacing on a warm off-white canvas',
      'product frame overlapping the next section',
    ],
    tokens: {
      headingFont: 'Fraunces',
      headingWeight: 500,
      bodyFont: 'Inter',
      typeScale: 1.333,
      baseSize: 17,
      density: 'airy',
      radius: 10,
      palette: {
        bg: '#f7f5f0',
        surface: '#ffffff',
        text: '#16181d',
        muted: '#5b6070',
        accent: '#2f5bea',
      },
    },
    sections: {
      hero: 'Left-aligned headline of 6 to 9 words, one-line subhead, primary and ghost action side by side, product frame overlapping the next section by 80px.',
      pricing:
        'Three or four cards, middle card raised 8px with a "Most popular" tag, annual toggle above the cards, comparison table collapsed below.',
      socialProof:
        'Metric strip of three numbers under the hero, each one the product can stand behind; quotes only when real and attributed.',
      nav: 'Logo left, 4 to 5 links center, Sign in plus filled action right; any mega menu grouped by job, not by module.',
    },
    avoid: [
      'gradient blobs',
      'centered everything',
      'more than one accent color',
      'stock photos of people pointing at screens',
    ],
  },
  {
    id: 'dark-technical',
    name: 'Dark technical',
    bestFor: [
      'devtools',
      'developer',
      'observability',
      'security',
      'api',
      'infrastructure',
    ],
    summary:
      'Near-black canvas, monospace accents, thin 1px borders, one bright signal color, code or terminal as hero art.',
    group: 'devtools',
    category: 'dark-technical',
    theme: 'dark',
    signature: [
      'near-black canvas with 1px borders instead of shadows',
      'monospace labels and figures',
      'one bright teal signal color',
      'code or terminal as hero art',
    ],
    tokens: {
      headingFont: 'Space Grotesk',
      headingWeight: 600,
      bodyFont: 'Inter',
      monoFont: 'Roboto Mono',
      typeScale: 1.25,
      baseSize: 16,
      density: 'medium',
      radius: 6,
      palette: {
        bg: '#0b0d12',
        surface: '#12151c',
        text: '#e8eaf0',
        muted: '#8a90a2',
        accent: '#5eead4',
      },
    },
    sections: {
      hero: 'Centered headline with a short email field and action in one row, a row of placeholder marks directly below, an animated diagram or terminal under that.',
      pricing:
        'Usage-based slider or per-unit table; plan cards in a bordered grid without shadows.',
      socialProof:
        'Placeholder marks in grayscale at 60% opacity, one single stat such as uptime.',
      nav: 'Compact 56px bar, docs link prominent, changelog link with a "new" dot.',
    },
    avoid: [
      'neon on every element',
      'gray text under 4.5:1 contrast',
      'glow effects on body copy',
    ],
  },
  {
    id: 'bold-playful',
    name: 'Bold playful',
    bestFor: ['consumer', 'education', 'kids', 'creator', 'app', 'game'],
    summary:
      'Chunky rounded type, saturated two-color palette, illustrated characters, sticker-style badges.',
    group: 'general',
    category: 'vivid-playful',
    theme: 'light',
    signature: [
      'chunky rounded headlines at 800 weight',
      'coral and blue on a cream canvas',
      'pill buttons with a hard offset shadow',
      'sticker-style badges, slightly tilted',
    ],
    tokens: {
      headingFont: 'Nunito',
      headingWeight: 800,
      bodyFont: 'Figtree',
      typeScale: 1.414,
      baseSize: 18,
      density: 'medium',
      radius: 20,
      palette: {
        bg: '#fff8ec',
        surface: '#ffffff',
        text: '#1e1b2e',
        muted: '#5e5873',
        accent: '#ff5a36',
        accent2: '#3b5bff',
      },
    },
    sections: {
      hero: 'Headline split over two lines with one word highlighted in a marker swash, illustration on the right, action as a pill button with a hard drop shadow.',
      pricing:
        'Two plans at most, free and paid, toggle styled as a big switch.',
      socialProof:
        'Review cards tilted slightly, star ratings, avatars as illustrations when no photo consent exists.',
      nav: 'Pill-shaped floating nav, centered, with the action inside the pill.',
    },
    avoid: ['corporate blue', 'thin 300-weight type', 'dense tables'],
  },
  {
    id: 'commerce-clean',
    name: 'Commerce clean',
    bestFor: [
      'ecommerce',
      'e-commerce',
      'shop',
      'store',
      'dtc',
      'product',
      'retail',
    ],
    summary:
      'Product photography leads, white or soft neutral ground, price and rating always visible, sticky add-to-cart.',
    group: 'ecommerce',
    category: 'clean-corporate',
    theme: 'light',
    signature: [
      'product photography leads every section',
      'black actions on white, one rust color for sale prices',
      'price and rating always beside the product name',
      'sticky add-to-cart bar on product pages',
    ],
    tokens: {
      headingFont: 'Manrope',
      headingWeight: 700,
      bodyFont: 'Inter',
      typeScale: 1.2,
      baseSize: 16,
      density: 'medium',
      radius: 8,
      palette: {
        bg: '#ffffff',
        surface: '#f4f4f2',
        text: '#111111',
        muted: '#6b6b6b',
        accent: '#111111',
        accent2: '#c2410c',
      },
    },
    sections: {
      hero: 'Full-bleed product image with the headline overlaid bottom-left, one action, an announcement bar above the nav for the free-shipping threshold.',
      pricing:
        'Bundle selector with 1, 2 and 3 pack radio cards and the per-unit saving.',
      socialProof:
        'Star average plus review count beside the price; photo reviews grid further down; press marks only if real.',
      nav: 'Centered logo, category links left, search, account and cart icons right, mega menu with product thumbnails.',
    },
    avoid: [
      'countdown timers that reset',
      'fake "people viewing" badges',
      'autoplaying video with sound',
    ],
  },
  {
    id: 'swiss-grid',
    name: 'Swiss grid',
    bestFor: [
      'agency',
      'portfolio',
      'studio',
      'editorial',
      'architecture',
      'design',
    ],
    summary:
      'Strict 12-column grid, oversized type, black and white with one spot color, numbers as section markers.',
    group: 'agency-portfolio',
    category: 'bold-graphic',
    theme: 'light',
    signature: [
      'strict 12-column grid with visible alignment',
      'oversized tight headlines',
      'black and white with one orange spot color',
      'numbers as section markers',
    ],
    tokens: {
      headingFont: 'Inter Tight',
      headingWeight: 700,
      bodyFont: 'Inter',
      typeScale: 1.5,
      baseSize: 16,
      density: 'airy',
      radius: 0,
      palette: {
        bg: '#ffffff',
        surface: '#f2f2f2',
        text: '#000000',
        muted: '#6e6e6e',
        accent: '#ff3b00',
      },
    },
    sections: {
      hero: 'Headline set at 9 to 12vw across the full grid, small meta text in a top-right column, no hero image.',
      pricing: 'Plain table with hairline rules, prices right-aligned.',
      socialProof: 'Client list as a text index with years, no logos.',
      nav: 'Text-only links in a single row, current page underlined.',
    },
    avoid: ['shadows', 'rounded corners', 'icons as decoration'],
  },
  {
    id: 'warm-trust',
    name: 'Warm trust',
    bestFor: [
      'health',
      'wellness',
      'clinic',
      'therapy',
      'local',
      'service',
      'nonprofit',
      'charity',
    ],
    summary:
      'Soft warm neutrals, real photography of people, a humanist serif, reassurance copy near every action.',
    group: 'general',
    category: 'warm-minimal',
    theme: 'light',
    signature: [
      'humanist serif headlines over a soft sans-serif body',
      'warm off-white canvas with a deep green accent',
      'photography of people, never clip art',
      'a line of reassurance under every action',
    ],
    tokens: {
      headingFont: 'Lora',
      headingWeight: 600,
      bodyFont: 'Nunito Sans',
      typeScale: 1.25,
      baseSize: 18,
      density: 'airy',
      radius: 14,
      palette: {
        bg: '#fbf6f1',
        surface: '#ffffff',
        text: '#2a2420',
        muted: '#6f625a',
        accent: '#2e7d6b',
      },
    },
    sections: {
      hero: 'Photo right, headline left, action with a line of microcopy under it (for example: no card needed, cancel anytime).',
      pricing: 'Single plan with a feature checklist and an FAQ beside it.',
      socialProof: 'Three outcome metrics plus two short attributed stories.',
      nav: 'Phone number or booking link visible in the nav on desktop.',
    },
    avoid: ['clinical blue and white', 'dense jargon', 'dark mode by default'],
  },
];

export const STYLE_SEED_IDS: readonly string[] = STYLE_SEEDS.map((s) => s.id);

export function isStyleSeedId(id: string | null | undefined): boolean {
  return typeof id === 'string' && STYLE_SEED_IDS.includes(id);
}

/**
 * The seed suggested for what the person has described, or null when no
 * seed's words appear in it. Whole words only, so "app" does not match
 * "happy"; the first seed with the most matches wins.
 */
export function suggestStyleSeed(text: string): StyleSeed | null {
  const words = new Set(text.toLowerCase().match(/[a-z0-9-]+/g) ?? []);
  let best: StyleSeed | null = null;
  let bestScore = 0;
  for (const seed of STYLE_SEEDS) {
    const score = seed.bestFor.filter((word) => words.has(word)).length;
    if (score > bestScore) {
      best = seed;
      bestScore = score;
    }
  }
  return best;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function ratio(fg: string, bg: string): number {
  const measured = contrastRatio(fg, bg);
  if (measured === null) throw new Error(`style seed: ${fg} or ${bg} not hex`);
  return measured;
}

/** `fg` blended over `bg` at `amount` (0 to 1), as lowercase #rrggbb. */
function mix(fg: string, bg: string, amount: number): string {
  const a = parseHex(fg);
  const b = parseHex(bg);
  if (!a || !b) throw new Error(`style seed: ${fg} or ${bg} not hex`);
  return `#${a
    .map((c, i) => Math.round((c * amount + b[i]! * (1 - amount)) * 255))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** The type steps: the small sizes, 16px, the body size, then the scale. */
function typeScaleOf(seed: StyleSeed): StyleTypeStep[] {
  const t = seed.tokens;
  const body = (size: number): StyleTypeStep => ({
    token: `--text-${size}`,
    size: `${size}px`,
    font: t.bodyFont,
    weight: 400,
    line_height: 1.5,
    tracking: '0',
  });
  const sizes = [...new Set([12, 14, 16, t.baseSize])].sort((a, b) => a - b);
  const steps = sizes.map(body);
  for (let n = 1; n <= 5; n += 1) {
    const size = Math.round(t.baseSize * t.typeScale ** n);
    if (steps.some((step) => step.size === `${size}px`)) continue;
    const display = n >= 2;
    steps.push({
      token: `--text-${size}`,
      size: `${size}px`,
      font: display ? t.headingFont : t.bodyFont,
      weight: display ? t.headingWeight : 500,
      line_height: display ? round2(Math.max(1, 1.3 - n * 0.06)) : 1.4,
      tracking: display ? '-0.020em' : '0',
    });
  }
  return steps;
}

/**
 * The colors and the contrast pairs they were chosen by. Text, links and
 * the focus ring use the accent only where it passes; otherwise the text
 * color carries them, so every seed passes the gallery's checks whatever
 * its accent is.
 */
function colorsOf(seed: StyleSeed): {
  colors: StyleColorToken[];
  checks: StyleContrastCheck[];
  fill: string;
  label: string;
  link: string;
  focus: string;
  divider: string;
} {
  const p = seed.tokens.palette;
  const passes = (fg: string, target: number) =>
    ratio(fg, p.bg) >= target && ratio(fg, p.surface) >= target;
  const link = passes(p.accent, 4.5) ? p.accent : p.text;
  const focus = passes(p.accent, 3) ? p.accent : p.text;
  // The primary action: the accent as its fill, labeled in whichever of
  // the canvas or text color reads on it, else the text color as its fill.
  const labels = [p.bg, p.text].filter((c) => ratio(c, p.accent) >= 4.5);
  const fill = labels.length > 0 ? p.accent : p.text;
  const label =
    labels.length > 0
      ? labels.sort((a, b) => ratio(b, p.accent) - ratio(a, p.accent))[0]!
      : p.bg;
  const divider = mix(p.text, p.bg, seed.theme === 'dark' ? 0.16 : 0.12);

  // One token per hex: a hex several roles share is one swatch naming them
  // all, because the color editor edits by hex (D147).
  const roles = new Map<string, string[]>();
  const add = (hex: string, role: string) => {
    const list = roles.get(hex) ?? [];
    if (!list.includes(role)) list.push(role);
    roles.set(hex, list);
  };
  add(p.bg, 'canvas');
  add(p.surface, 'surface');
  add(p.text, 'text');
  add(p.muted, 'muted text');
  add(p.accent, passes(p.accent, 3) ? 'accent' : 'accent (decorative)');
  add(fill, 'primary action fill');
  add(label, 'primary action label');
  add(link, 'link text');
  add(focus, 'focus ring');
  add(divider, 'divider (decorative)');
  if (p.accent2) {
    add(
      p.accent2,
      passes(p.accent2, 3) ? 'second accent' : 'second accent (decorative)',
    );
  }
  const tokenName = (role: string) =>
    `--color-${role
      .replace(/\s*\(decorative\)/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}`;
  const colors: StyleColorToken[] = [...roles.entries()].map(([hex, list]) => {
    // A decorative role shares a swatch only with roles that carry
    // nothing, which never happens here, so mark it carried when mixed.
    const carried = list.some((role) => !role.includes('(decorative)'));
    const role = (
      carried ? list.map((r) => r.replace(' (decorative)', '')) : list
    ).join(' / ');
    return { token: tokenName(list[0]!), role, hex };
  });

  const check = (use: string, fg: string, bg: string, target: number) => ({
    use,
    fg,
    bg,
    ratio: round2(ratio(fg, bg)),
    target,
  });
  const checks: StyleContrastCheck[] = [
    check('body text on canvas', p.text, p.bg, 4.5),
    check('body text on surface', p.text, p.surface, 4.5),
    check('muted text on canvas', p.muted, p.bg, 4.5),
    check('muted text on surface', p.muted, p.surface, 4.5),
    check('primary action label on fill', label, fill, 4.5),
    check('link text on canvas', link, p.bg, 4.5),
    check('focus ring on canvas', focus, p.bg, 3),
    check('focus ring on surface', focus, p.surface, 3),
    ...(passes(p.accent, 3)
      ? [check('accent marks on canvas', p.accent, p.bg, 3)]
      : []),
    ...(p.accent2 && passes(p.accent2, 3)
      ? [check('second accent marks on canvas', p.accent2, p.bg, 3)]
      : []),
    // Exempt, so measured by nobody and recorded the way the imported
    // styles record theirs: with no ratio and no target.
    {
      use: 'hairline divider, exempt (decorative)',
      fg: divider,
      bg: p.bg,
    } as StyleContrastCheck,
  ];
  return { colors, checks, fill, label, link, focus, divider };
}

const SPACING: Record<StyleSeed['tokens']['density'], string> = {
  airy: 'airy',
  medium: 'comfortable',
  dense: 'compact',
};

const SECTION_GAP: Record<StyleSeed['tokens']['density'], string> = {
  airy: '112px',
  medium: '80px',
  dense: '56px',
};

const SECTION_NAMES: Record<StyleSeedSection, string> = {
  nav: 'navigation',
  hero: 'hero',
  socialProof: 'social proof',
  pricing: 'pricing',
};

/** A seed as a full gallery entry, ready for the importer's checks. */
export function seedEntry(seed: StyleSeed): StyleGalleryEntry {
  const t = seed.tokens;
  const { colors, checks, fill, label, focus } = colorsOf(seed);
  const typeScale = typeScaleOf(seed);
  const radius = `${t.radius}px`;
  const gap = SECTION_GAP[t.density];
  const density = SPACING[t.density];
  const shadowless = seed.avoid.includes('shadows');
  const sectionOrder: StyleSeedSection[] = [
    'nav',
    'hero',
    'socialProof',
    'pricing',
  ];
  const layout = [
    ...sectionOrder.map((k) => `${SECTION_NAMES[k]}: ${seed.sections[k]}`),
    'footer with grouped link columns and a legal line',
    `content sits in a 1200px centered container with 24px side padding (16px on mobile)`,
    `sections are separated by ${gap} of vertical space on desktop, roughly half that on mobile`,
  ];
  const faces = [
    `display ${t.headingFont}`,
    `body ${t.bodyFont}`,
    ...(t.monoFont ? [`mono ${t.monoFont}`] : []),
  ].join(', ');
  const ux = [
    `Keep one primary action style (${fill} fill, ${label} label) and use it once per view.`,
    ...sectionOrder.map(
      (k) => `The ${SECTION_NAMES[k]} follows its rule: ${seed.sections[k]}`,
    ),
    ...seed.avoid.map((item) => `Avoid ${item}.`),
    'Every number, quote, rating and partner mark is a placeholder the owner replaces; never invent real customers, logos or results.',
  ];
  const accessibility = [
    'Text, links, focus rings and input borders use only the verified pairs listed in contrast checks.',
    `Focus ring: 2px solid ${focus} with 2px offset on every interactive element.`,
    'Body text is 16px or larger at 1.5 line height; nothing is smaller than 12px.',
    'Decorative colors never carry text or the only signal of state.',
    'Respect prefers-reduced-motion; no autoplay video without a pause control.',
  ];
  const security = [
    'Validate every form on the client and again on the server; reject unknown fields.',
    'Open external links with rel="noopener noreferrer" and never put secrets or API keys in client code.',
  ];
  const typeLine = typeScale
    .map(
      (s) =>
        `${s.size}/${s.weight}/${s.line_height}${s.tracking === '0' ? '' : ` ${s.tracking}`}`,
    )
    .join(', ');
  const css = [
    ':root {',
    ...colors.map((c) => `  ${c.token}: ${c.hex};`),
    ...typeScale.map((s) => `  ${s.token}: ${s.size};`),
    `  --radius: ${radius};`,
    '  --space-unit: 4px;',
    '  --container: 1200px;',
    '}',
  ].join('\n');
  const verified = checks
    .filter((c) => typeof c.ratio === 'number')
    .map((c) => `${c.use} ${c.fg} on ${c.bg} = ${c.ratio}:1`)
    .join('; ');
  const build_prompt = [
    '### Goal',
    `Build a responsive ${seed.theme}-theme site in the "${seed.name}" starting style: ${seed.summary} Write all copy fresh for the product in the request.`,
    '',
    '### Stack',
    'Use the stack the request and the project already have. Design tokens live as CSS variables mapped into the Tailwind theme.',
    '',
    '### Pages & layout',
    'Home page sections, in order:',
    ...layout.map((line) => `- ${line}`),
    'Leave out pricing when the product has none to show. Test at 375px, 768px and 1280px.',
    '',
    '### Design system',
    '```css',
    css,
    '```',
    `Fonts: ${faces} (Google Fonts, self-hosted).`,
    `Type scale (size/weight/line-height tracking): ${typeLine}.`,
    `Spacing: ${density} density on a 4px base unit; container 1200px; section gap ${gap}; one corner radius, ${radius}, on cards, images, inputs and buttons.`,
    `Signature moves: ${seed.signature.join('; ')}.`,
    '',
    '### Components & interactions',
    `- **primary button**: fill ${fill}, label ${label}; ${radius} radius; padding 14px 24px; type 16px/600`,
    `- **secondary button**: transparent fill, 1px border in the text color, ${radius} radius`,
    `- **card**: surface fill, ${radius} radius, padding 24px${shadowless ? ', no shadow' : ''}`,
    '- links underline on hover',
    `- every interactive element shows a 2px ${focus} focus ring with 2px offset`,
    '- navigation collapses to a menu sheet under 768px, trapping focus while open',
    '',
    '### Data & state',
    'Content comes from typed local data. Handle hover, focus-visible, active and disabled states for every button, the mobile menu open and closed, and form validation, sending, success and error.',
    '',
    '### Accessibility',
    ...accessibility.map((line) => `- ${line}`),
    `Verified contrast: ${verified}.`,
    '',
    '### Security',
    ...security.map((line) => `- ${line}`),
    '',
    '### Performance & SEO',
    '- Images with explicit width and height, lazy-loaded below the fold; preload the display font only.',
    '- One h1 per page, a descriptive title and meta description.',
    '',
    '### Guardrails',
    ...ux.map((line) => `- ${line}`),
  ].join('\n');

  const tags = [
    `${density} density`,
    seed.theme,
    t.radius === 0 ? 'square corners' : `${radius} corners`,
    ...(shadowless ? ['shadowless'] : []),
    'starting style',
  ].sort();

  return {
    id: seed.id,
    name: seed.name,
    kind: seed.summary.replace(/\.$/, ''),
    group: seed.group,
    category: seed.category,
    theme: seed.theme,
    style_tags: tags,
    signature: seed.signature,
    screen_types: ['landing', 'pricing', 'contact', 'not-found'],
    patterns: sectionOrder.map((k) => SECTION_NAMES[k]),
    purpose: `A starting style vibld wrote for ${seed.bestFor.slice(0, 4).join(', ')} sites. ${seed.summary}`,
    audience: [`people looking for ${seed.bestFor.slice(0, 3).join(', ')}`],
    layout,
    visual_style: {
      palette: colors.map(({ role, hex }) => ({ role, hex })),
      typography: {
        display: `${t.headingFont} ${t.headingWeight}`,
        body: `${t.bodyFont} 400, ${t.baseSize}px with 1.5 line height`,
        notes: `modular scale ${t.typeScale}; no text below 12px`,
      },
      spacing: `${density} density on a 4px base unit; container 1200px; section gap ${gap}; radius ${radius}`,
      mood: seed.summary,
      imagery:
        'Placeholder or generated imagery only; partner marks are neutral placeholders.',
    },
    design_tokens: {
      theme: seed.theme,
      colors,
      fonts: {
        display: t.headingFont,
        body: t.bodyFont,
        ...(t.monoFont ? { mono: t.monoFont } : {}),
      },
      type_scale: typeScale,
      spacing: {
        base_unit: '4px',
        density,
        scale: ['4px', '8px', '12px', '16px', '24px', '32px', '48px', '64px'],
      },
      radius: {
        cards: radius,
        images: radius,
        inputs: radius,
        buttons: radius,
      },
      shadows: [],
      gradients: [],
      layout: {
        max_width: '1200px',
        section_gap: gap,
        card_padding: '24px',
        element_gap: '16px',
      },
    },
    key_components: [
      'primary button',
      'secondary button',
      'top navigation bar',
      'hero block',
      'card',
      'footer',
    ],
    component_specs: [
      {
        component: 'primary button',
        spec: `fill ${fill}, label ${label}; ${radius} radius; padding 14px 24px; type 16px/600`,
      },
      {
        component: 'card',
        spec: `surface fill; ${radius} radius; padding 24px`,
      },
    ],
    interactions: [
      'links underline on hover',
      `every interactive element shows a 2px ${focus} focus ring with 2px offset`,
      'all motion is disabled under prefers-reduced-motion',
    ],
    states: [
      'hover, focus-visible, active and disabled states for every button style',
      'mobile menu open and closed states',
      'forms: inline validation, sending, success and retryable error',
    ],
    data_model: ['Feature{title, body}', 'Metric{value, label}'],
    stack_suggested: ['TypeScript', 'Tailwind CSS'],
    complexity: 'static site',
    guardrails: { ux, accessibility, security },
    contrast_checks: checks,
    build_prompt,
  };
}

/** Every seed as a gallery entry, in id order. */
export function styleSeedEntries(): StyleGalleryEntry[] {
  return STYLE_SEEDS.map(seedEntry).sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
}
