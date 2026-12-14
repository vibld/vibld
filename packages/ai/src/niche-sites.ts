/**
 * The niche site series (docs/decisions.md, D283 to D285, D291, D293, D296,
 * D303, D305) as catalog designs: whole sites for the kinds of owner vibld
 * targets first. Community organizations, portfolios, events and real
 * estate without listing feeds; life events with their RSVPs, registries
 * and gift funds; and the service businesses the catalog lacked.
 *
 * `../data/niche-sites.ts` holds each design as vibld wrote it: who it is
 * for, its pages, its collections and forms, palette, faces and motion.
 * This module gives each one the shape every catalog design has
 * (`DesignTemplate`): tokens solved from its palette, every text pair
 * measured, and a ten-section build prompt after the series baseline, so a
 * niche design is listed, previewed, picked and built exactly as an
 * imported one is.
 *
 * No two designs share a layout, palette, pair of faces or signature
 * motion (D205); the test beside this file holds them to it.
 */
import data from '../data/niche-sites.ts';
import {
  type BatchFace,
  type DrawnTokens,
  contrastChecks,
  derivedTokens,
  fontsUrl,
  solveTokens,
  type TokenColors,
} from './batch-tokens.ts';
import type {
  DesignContrastCheck,
  DesignSource,
  DesignTemplate,
  DesignUseCase,
} from './design-templates.ts';

/** The catalog categories the series is listed under. */
export type NicheCategory =
  | 'community'
  | 'real-estate'
  | 'celebrations'
  | 'portfolio'
  | 'music'
  | 'events'
  | 'services';

export interface NicheCollection {
  /** `src/content/<file>.json`, a D211 collection. */
  file: string;
  /** What one record is, and its fields. */
  record: string;
  /** Where each record's page lives, or omitted for a list with no pages. */
  page?: string;
}

export interface NicheForm {
  /** The form's name in `/__vibld/forms/<name>` (D281). */
  name: string;
  purpose: string;
  fields: string;
  /** Limits per option of one select or radio field (`vibld.forms.json`). */
  slots?: { field: string; options: Readonly<Record<string, number>> };
}

export interface NicheSpec {
  id: string;
  name: string;
  summary: string;
  category: NicheCategory;
  useCase: DesignUseCase;
  purpose: string;
  audience: readonly string[];
  mood: string;
  imagery: string;
  spacing: string;
  palette: readonly { role: string; hex: string }[];
  tokens: DrawnTokens;
  /** Corners, in px: small controls, cards, large panels. */
  corners: readonly [number, number, number];
  display: BatchFace;
  body: BatchFace;
  typeWhy: string;
  headline: string;
  subcopy: string;
  cta: string;
  /** Every page, with what is on it. */
  pages: readonly { path: string; title: string; sections: string }[];
  /** The home page, top to bottom. */
  layout: readonly string[];
  collections: readonly NicheCollection[];
  forms: readonly NicheForm[];
  /** Tools the owner already uses, linked or framed rather than rebuilt. */
  outbound: readonly string[];
  /** A registry section of links to stores (D291, D292). */
  registry?: boolean;
  /** Gift or cash fund buttons to payment apps (D293). */
  cashFunds?: boolean;
  /** A health site: no health data is collected (D303). */
  phiFree?: boolean;
  /** Languages beyond English the site is written in (D210). */
  languages?: readonly string[];
  components: readonly string[];
  interactions: readonly string[];
  signatureMotion: string;
  avoid: string;
}

export const NICHE_SPECS = data as unknown as readonly NicheSpec[];

export const NICHE_BATCH = 'niche-sites';
export const NICHE_ADDED_ON = '2026-10-27';

/**
 * How a form posts on a published vibld site (D281): to the site's own
 * origin, where vibld keeps every answer in the owner's inbox.
 */
export const NICHE_FORMS_RULE = `Every form is a plain HTML form, \`<form method="post" action="/__vibld/forms/<name>">\`, named as the brief names it (lowercase letters, digits and hyphens). Fields are ordinary named inputs; checkboxes repeat their name; no file uploads. Add a hidden \`_next\` input with the path to land on, and show a thank-you there when the address has \`?submitted=<name>\`. Add an empty hidden \`_gotcha\` input. A script may post it instead with \`fetch(form.action, { method: 'POST', body: new FormData(form), headers: { accept: 'application/json' } })\`, which answers \`{ ok: true }\` or \`{ ok: false, error }\`. A form with limited places lists them in \`public/vibld.forms.json\` (\`{"forms":{"<name>":{"slots":{"field":"<field>","options":{"<value>":<places>}}}}}\`), the field a select or radio whose values match those keys exactly; \`GET /__vibld/forms/<name>/slots\` returns \`{ field, options: [{ value, capacity, taken, left }] }\`, which the page reads to show what is left and disable full options. vibld adds bot protection when the page is served.`;

/** The registry section (D291, D292). */
export const NICHE_REGISTRY_RULE = `The registry section is a list of links to the stores where the registry lives, each one the store's name and the registry's own address, from \`content.ts\`. Wrap the section in an element with the attribute \`data-vibld-registry\`. Write each link exactly as the owner gives it, opening in a new tab with \`rel="noopener"\`, and add no tracking or referral parameters: vibld handles those. Start the owner's list with the stores people most often register at: Amazon, Target, Walmart, Babylist, Zola, Crate & Barrel, Williams Sonoma, Pottery Barn, REI, Etsy and MyRegistry, each with an empty address the owner fills in, and leave out any store whose address is empty.`;

/** Gift and cash funds (D293). */
export const NICHE_CASH_FUND_RULE = `Gift funds are buttons to the owner's payment apps, from \`content.ts\`: Venmo (\`https://venmo.com/u/<handle>\`), PayPal (\`https://paypal.me/<handle>\`) and Zelle, which has no web link, so it shows the email or phone the owner gives with a copy button. Each fund has a name, a line on what it is for and an optional goal shown as words, not a progress bar the page cannot keep true. Leave out any app the owner has not filled in. The site never takes a card number itself.`;

/** Health sites (D303). */
export const NICHE_PHI_RULE = `This is a health site, so it collects no health information. No form asks about symptoms, conditions, treatments, medications, insurance or date of birth, and nothing about anyone's health is stored. Appointments go to the practice's own booking tool by link; the only form asks for a name, a phone number, a preferred time and an optional short note, and its label says not to include medical details.`;

/** What every niche build prompt assumes, first in its brief. */
export const NICHE_BASELINE = `### How to use these prompts
Each niche site prompt describes a whole small site for one kind of owner: its pages, the records it keeps, the forms it collects and the tools it links to. The rules below apply to every one of them.

### Niche site principles
- The site does the one job its owner needs most (a sign-up, an RSVP, a request, a visit) on the first screen, and every page leads back to it.
- Records the owner adds often (sermons, events, listings, galleries, menus, tour dates) are content collections in \`src/content/\`, each record with a slug, so a new record gets its page with no code change.
- Tools the owner already pays for or uses (giving, tickets, booking, listing search, ordering) are linked, or framed in an \`<iframe>\` whose address is in \`content.ts\`, never rebuilt. With no address, a plain button links out instead, and nothing pretends to work.
- Copy is written for the owner's visitors, specific and plain. Dates, times and places are real fields, never baked into prose.
- The design is this site's own. Its layout, type and motion follow the brief, not a shared template.

### Forms
${NICHE_FORMS_RULE}

### Engineering baseline
- TypeScript strict mode, small typed components, and one source of truth for design tokens (CSS variables consumed by Tailwind).
- All copy lives in typed content files, so the owner can edit words without touching layout.
- Every form validates on the client, says what went wrong in plain words beside the field, and never claims success it has not had.
- No secrets in the bundle and no third-party scripts beyond Google Fonts; an owner's tool comes in only as a link or a framed page.`;

export const NICHE_SOURCE: DesignSource = {
  batch: NICHE_BATCH as DesignSource['batch'],
  repository: 'vibld/vibld-internal',
  path: 'packages/ai/data/niche-sites.ts',
  commit: '',
  updated: NICHE_ADDED_ON,
  baseline: NICHE_BASELINE,
};

const list = (items: readonly string[]) =>
  items.map((i) => `- ${i}`).join('\n');

function formLine(form: NicheForm): string {
  const slots = form.slots
    ? ` Places are limited per ${form.slots.field}: ${Object.entries(
        form.slots.options,
      )
        .map(([value, n]) => `${value} ${n}`)
        .join(', ')}.`
    : '';
  return `\`${form.name}\`: ${form.purpose} Fields: ${form.fields}.${slots}`;
}

function buildPrompt(
  spec: NicheSpec,
  colors: TokenColors,
  checks: readonly DesignContrastCheck[],
  googleFontsUrl: string,
): string {
  const verified = checks
    .filter((c) => c.ratio !== undefined)
    .map((c) => `${c.use} ${c.fg} on ${c.bg} ${c.ratio!.toFixed(2)}:1`)
    .join('; ');
  const [sm, md, lg] = spec.corners;
  const rules = [
    spec.registry ? `Registry: ${NICHE_REGISTRY_RULE}` : '',
    spec.cashFunds ? `Gift funds: ${NICHE_CASH_FUND_RULE}` : '',
    spec.phiFree ? `Health information: ${NICHE_PHI_RULE}` : '',
  ].filter(Boolean);
  const languages = spec.languages?.length
    ? `\n\nThe site is written in English and ${spec.languages.join(' and ')}, with a language switch in the header; every page and form exists in each language.`
    : '';
  return `### Goal
Build **${spec.name}**: ${spec.purpose}

### Stack
React + TypeScript + Vite, Tailwind CSS and React Router, one route per page. Content collections in \`src/content/\`, forms posting to vibld (see Forms in the baseline). No backend of its own.

### Pages & layout
${spec.pages.map((p) => `- \`${p.path}\` ${p.title}: ${p.sections}`).join('\n')}

Home, top to bottom:
${spec.layout.map((line, at) => `${at + 1}. ${line}.`).join('\n')}

Copy to start from, in \`content.ts\`: headline "${spec.headline}", subcopy "${spec.subcopy}", primary action "${spec.cta}".${languages}

### Design system
Mood: ${spec.mood}

Palette: ${spec.palette.map((p) => `${p.role} \`${p.hex}\``).join(', ')}. Tokens: background \`${colors.background}\`, foreground \`${colors.foreground}\`, primary \`${colors.primary}\` with \`${colors.onPrimary}\` labels, cards \`${colors.card}\`, accent \`${colors.accent}\`.

Type: ${spec.display.family} for ${spec.display.use}; ${spec.body.family} for ${spec.body.use}. Load both from ${googleFontsUrl}.

Corners: ${sm}px on controls, ${md}px on cards, ${lg}px on large panels. Spacing: ${spec.spacing}

Imagery: ${spec.imagery} Use the owner's photos where the project has them. Without them, use the project's stock photos, or shapes and color from the palette; never a stock photo of people at desks.

### Components & interactions
${list(spec.components)}

Motion:
${list(spec.interactions)}

The signature motion is: ${spec.signatureMotion} Keep it to that one; everything else is a 150 to 300ms state change. With prefers-reduced-motion, it and every reveal are still.

### Data & state
Collections:
${spec.collections.length ? list(spec.collections.map((c) => `\`src/content/${c.file}.json\`: ${c.record}${c.page ? `; each has its page at \`${c.page}\`` : ''}`)) : '- None: every page reads `content.ts`.'}

Forms:
${spec.forms.length ? list(spec.forms.map(formLine)) : '- None.'}

Linked tools:
${spec.outbound.length ? list(spec.outbound) : '- None.'}${rules.length ? `\n\n${rules.join('\n\n')}` : ''}

### Accessibility
WCAG 2.2 AA. Every control has a visible focus ring and a 44px target, every form field a visible label, and errors are announced. Dates and times are written out ("Sunday, March 8, 10:30 AM"), not only shown in a grid. Images have alt text that says what is in them. Verified contrast: ${verified}.

### Security
No third-party scripts other than Google Fonts. Framed tools are \`<iframe>\`s from the owner's own address with a \`title\`, \`loading="lazy"\` and \`referrerpolicy="strict-origin-when-cross-origin"\`. Forms cap input length and carry the empty \`_gotcha\` field.

### Performance & SEO
Images as AVIF or WebP with width and height, the first one eager and the rest lazy. Preconnect to Google Fonts. Each page has its own title and description from content, and records' pages take theirs from the record. Structured data where it fits: ${spec.category === 'community' ? 'Organization and Event' : spec.category === 'real-estate' ? 'RealEstateAgent, and Place for a listing' : spec.category === 'celebrations' ? 'Event' : spec.category === 'services' ? 'LocalBusiness with opening hours' : spec.category === 'music' ? 'MusicGroup and Event' : spec.category === 'events' ? 'Event and Person' : 'Person and CreativeWork'}.

### Guardrails
- Avoid: ${spec.avoid}
- One primary action per screen, one accent color, at most six top-level links.
- No carousel in the hero, no mega menu, no emoji or clip-art icons, no hard offset shadows, no purple-to-blue gradient.
- The names in it are invented. Use no real organization's or person's name, logo or trademark.
`;
}

function toTemplate(spec: NicheSpec): DesignTemplate {
  const colors = solveTokens(spec.tokens);
  const checks = contrastChecks(colors);
  const googleFontsUrl = fontsUrl([spec.display, spec.body]);
  const [sm, md, lg] = spec.corners;
  return {
    id: spec.id,
    name: spec.name,
    summary: spec.summary,
    kind: 'site',
    useCase: spec.useCase,
    category: spec.category,
    complexity: `${spec.pages.length} pages`,
    format: 'design',
    batch: NICHE_BATCH,
    addedOn: NICHE_ADDED_ON,
    purpose: spec.purpose,
    audience: spec.audience,
    layout: spec.layout,
    components: spec.components,
    interactions: spec.interactions,
    dataModel: [
      ...spec.collections.map((c) => `${c.file}: ${c.record}`),
      ...spec.forms.map((f) => `form ${f.name}: ${f.fields}`),
    ],
    stack: ['React', 'TypeScript', 'Tailwind CSS', 'React Router'],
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
        radius: { sm: `${sm}px`, md: `${md}px`, lg: `${lg}px`, pill: '999px' },
      },
      derived: derivedTokens(colors, spec.palette),
    },
    buildPrompt: buildPrompt(spec, colors, checks, googleFontsUrl),
    headline: spec.headline,
    cta: spec.cta,
  };
}

/** Every niche design, in the order the series lists them. */
export const NICHE_TEMPLATES: readonly DesignTemplate[] =
  NICHE_SPECS.map(toTemplate);
