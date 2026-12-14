import type { ProjectFile } from '@vibld/core';

import { importSpecifiers, importTarget, mentions } from './backdrops.ts';
import { QR_SOURCE } from './qr-source.ts';

/**
 * Menus as content the owner edits (D301).
 *
 * A menu is a restaurant's most-changed page: a price goes up, a dish sells
 * out, brunch starts in spring. So the menus are a content collection
 * (D211): src/content/menus.json, one record per menu (dinner, brunch,
 * drinks) with its sections and items, edited in the Content tab with no
 * build. The site draws /menu and /menu/<slug> from it.
 *
 * What a model gets wrong from memory is the structured data (schema.org's
 * Menu, MenuSection, MenuItem, Offer and RestrictedDiet) and a QR code,
 * which needs an encoder the stack does not have. Both are files Vibld
 * writes, on the terms of the Markdown file (D241): `MENU_SOURCE` at
 * `MENU_PATH`, which imports the encoder `QR_SOURCE` at `QR_PATH`, both
 * added when a file imports the menu component.
 */

/** Where the menu component goes, and what a project imports it as. */
export const MENU_PATH = 'src/components/menu.tsx';
export const MENU_IMPORT = '@/components/menu';

/** Where the QR encoder goes. The menu component imports it. */
export const QR_PATH = 'src/lib/qr.ts';

/** Phrases that ask for a menu on their own. */
const MENU_PHRASES = [
  'food menu',
  'our menu',
  'full menu',
  'dinner menu',
  'lunch menu',
  'brunch menu',
  'breakfast menu',
  'dessert menu',
  'drinks menu',
  'drink menu',
  'cocktail menu',
  'tasting menu',
  'takeout menu',
  'catering menu',
  'wine list',
  'beer list',
  'qr menu',
  'qr code menu',
  'menu with prices',
  'menu board',
] as const;

/**
 * Places that serve food or drink, where "menu" means a menu and not a
 * navigation menu. Not "bar" or "kitchen": a request for a "navigation bar
 * with a menu" or a "kitchen sink of components" is not a restaurant.
 */
const FOOD_PLACES = [
  'restaurant',
  'cafe',
  'café',
  'coffee shop',
  'coffee',
  'bakery',
  'bistro',
  'pizzeria',
  'pizza',
  'diner',
  'food truck',
  'brewery',
  'taproom',
  'wine bar',
  'cocktail bar',
  'pub',
  'tavern',
  'eatery',
  'taqueria',
  'deli',
  'bbq',
  'barbecue',
  'sushi',
  'ramen',
  'noodle',
  'tea room',
  'tea house',
  'juice bar',
  'ice cream',
  'dessert shop',
  'catering',
  'caterer',
  'brunch',
] as const;

/** Whether a request asks for a food or drink menu. */
export function asksForMenu(promptText: string): boolean {
  if (MENU_PHRASES.some((phrase) => mentions(promptText, phrase))) return true;
  return (
    (mentions(promptText, 'menu') || mentions(promptText, 'menus')) &&
    FOOD_PLACES.some((place) => mentions(promptText, place))
  );
}

/** The dietary tags a menu item may carry, how they read, and schema.org's diet. */
export const DIET_TAGS: readonly {
  tag: string;
  label: string;
  short: string;
  diet?: string;
}[] = [
  {
    tag: 'vegetarian',
    label: 'Vegetarian',
    short: 'V',
    diet: 'VegetarianDiet',
  },
  { tag: 'vegan', label: 'Vegan', short: 'VG', diet: 'VeganDiet' },
  {
    tag: 'gluten-free',
    label: 'Gluten-free',
    short: 'GF',
    diet: 'GlutenFreeDiet',
  },
  { tag: 'dairy-free', label: 'Dairy-free', short: 'DF' },
  { tag: 'nut-free', label: 'Nut-free', short: 'NF' },
  { tag: 'contains-nuts', label: 'Contains nuts', short: 'N' },
  { tag: 'spicy', label: 'Spicy', short: 'S' },
  { tag: 'halal', label: 'Halal', short: 'H', diet: 'HalalDiet' },
  { tag: 'kosher', label: 'Kosher', short: 'K', diet: 'KosherDiet' },
];

const DIETS_LITERAL = DIET_TAGS.map(
  (d) =>
    `  ${JSON.stringify(d.tag)}: { label: ${JSON.stringify(d.label)}, short: ${JSON.stringify(d.short)}${d.diet ? `, diet: ${JSON.stringify(d.diet)}` : ''} },`,
).join('\n');

export const MENU_SOURCE = `/**
 * Menus from src/content/menus.json: prices, dietary tags, the structured
 * data search engines read, and a QR code that opens the menu.
 * Written by Vibld: change the menus in src/content, not this file.
 */
import { qrMatrix, qrPath } from '@/lib/qr';

export interface MenuItem {
  name: string;
  description?: string;
  /** In dollars, 14.5 for $14.50. Leave it out for "market price". */
  price?: number;
  /** Shown in place of or after the price: "market price", "glass / bottle". */
  priceNote?: string;
  /** Keys of DIETS: "vegetarian", "vegan", "gluten-free", ... */
  tags?: string[];
  /** False while it is sold out or off the menu for now. */
  available?: boolean;
  image?: string;
}

export interface MenuSection {
  name: string;
  note?: string;
  items: MenuItem[];
}

export interface Menu {
  slug: string;
  redirectFrom?: string[];
  title: string;
  /** When it is served: "Daily from 5 PM". */
  note?: string;
  sections: MenuSection[];
}

/** Each dietary tag: its label, its legend letter, and schema.org's diet. */
export const DIETS: Record<string, { label: string; short: string; diet?: string }> = {
${DIETS_LITERAL}
};

/** The tags a menu uses, for the legend under it. */
export function dietLegend(menus: Menu[]): { tag: string; label: string; short: string }[] {
  const used = new Set(
    menus.flatMap((menu) =>
      menu.sections.flatMap((section) =>
        section.items.flatMap((item) => item.tags ?? []),
      ),
    ),
  );
  return Object.entries(DIETS)
    .filter(([tag]) => used.has(tag))
    .map(([tag, d]) => ({ tag, label: d.label, short: d.short }));
}

/** A price as the menu shows it: 14 is "$14", 14.5 is "$14.50". */
export function formatPrice(price: number | undefined, currency = 'USD'): string {
  if (typeof price !== 'number' || !Number.isFinite(price)) return '';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(price);
}

/** Whether an item can be ordered now: anything not marked unavailable. */
export function isAvailable(item: MenuItem): boolean {
  return item.available !== false;
}

/** The schema.org data for the menus. */
export function menuData(
  menus: Menu[],
  currency = 'USD',
  origin?: string,
): Record<string, unknown>[] {
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return menus.map((menu) => ({
    '@context': 'https://schema.org',
    '@type': 'Menu',
    name: menu.title,
    ...(base ? { url: base + '/menu/' + menu.slug } : {}),
    ...(menu.note ? { description: menu.note } : {}),
    hasMenuSection: menu.sections.map((section) => ({
      '@type': 'MenuSection',
      name: section.name,
      ...(section.note ? { description: section.note } : {}),
      hasMenuItem: section.items.map((item) => {
        const diets = (item.tags ?? [])
          .map((tag) => DIETS[tag]?.diet)
          .filter((diet): diet is string => Boolean(diet))
          .map((diet) => 'https://schema.org/' + diet);
        return {
          '@type': 'MenuItem',
          name: item.name,
          ...(item.description ? { description: item.description } : {}),
          ...(typeof item.price === 'number'
            ? {
                offers: {
                  '@type': 'Offer',
                  price: item.price.toFixed(2),
                  priceCurrency: currency,
                  availability: isAvailable(item)
                    ? 'https://schema.org/InStock'
                    : 'https://schema.org/OutOfStock',
                },
              }
            : {}),
          ...(diets.length ? { suitableForDiet: diets } : {}),
        };
      }),
    })),
  }));
}

/** The menus' structured data, as a JSON-LD script, on the menu pages. */
export function MenuJsonLd({ menus, currency = 'USD' }: { menus: Menu[]; currency?: string }) {
  return (
    <script type="application/ld+json">
      {JSON.stringify(menuData(menus, currency)).replace(/</g, '\\\\u003c')}
    </script>
  );
}

/**
 * A QR code that opens url, as an SVG in currentColor on a white square.
 * Give it a size with className ("h-40 w-40") and keep it dark on light.
 */
export function MenuQr({
  url,
  label = 'Scan for the menu',
  className = 'h-40 w-40',
}: {
  url: string;
  label?: string;
  className?: string;
}) {
  const matrix = qrMatrix(url);
  const size = matrix.length + 8;
  return (
    <svg
      viewBox={'0 0 ' + size + ' ' + size}
      role="img"
      aria-label={label + ': ' + url}
      className={className}
      shapeRendering="crispEdges"
    >
      <title>{label}</title>
      <rect width={size} height={size} fill="#ffffff" />
      <path d={qrPath(matrix)} fill="#000000" />
    </svg>
  );
}

/** A button that prints the page; hidden on the printed page itself. */
export function PrintMenuButton({
  label = 'Print menu',
  className = 'print:hidden',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <button type="button" onClick={() => window.print()} className={className}>
      {label}
    </button>
  );
}
`;

/** Whether `path` is one of the menu files Vibld writes. */
export function isMenuPath(path: string): boolean {
  return path === MENU_PATH || path === QR_PATH;
}

/** Whether the project's own files import the menu component. */
export function importsMenu(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isMenuPath(file.path) &&
      /\.(tsx|ts|jsx|js)$/.test(file.path) &&
      importSpecifiers(file.content).some((specifier) =>
        /(?:^|\/)components\/menu(?:\.tsx?)?$/.test(
          importTarget(file.path, specifier),
        ),
      ),
  );
}

/** The menu component and the encoder it imports, when a file imports it. */
export function menuFiles(files: readonly ProjectFile[]): ProjectFile[] {
  return importsMenu(files)
    ? [
        { path: MENU_PATH, content: MENU_SOURCE },
        { path: QR_PATH, content: QR_SOURCE },
      ]
    : [];
}

const ITEM_SCHEMA = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', title: 'Dish' },
    description: { type: 'string', format: 'textarea', title: 'Description' },
    price: { type: 'number', minimum: 0, title: 'Price' },
    priceNote: { type: 'string', title: 'Price note' },
    tags: {
      type: 'array',
      title: 'Dietary tags',
      items: { type: 'string', enum: DIET_TAGS.map((d) => d.tag) },
    },
    available: { type: 'boolean', title: 'Available' },
    image: { type: 'string', format: 'image', title: 'Photo' },
  },
};

/** The collection's schema, as the guidance gives it to the model. */
export const MENUS_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    required: ['slug', 'title', 'sections'],
    properties: {
      slug: { type: 'string', title: 'Address' },
      redirectFrom: {
        type: 'array',
        items: { type: 'string' },
        title: 'Former addresses',
      },
      title: { type: 'string', title: 'Menu' },
      note: { type: 'string', title: 'When it is served' },
      sections: {
        type: 'array',
        title: 'Sections',
        items: {
          type: 'object',
          required: ['name', 'items'],
          properties: {
            name: { type: 'string', title: 'Section' },
            note: { type: 'string', title: 'Note' },
            items: { type: 'array', title: 'Items', items: ITEM_SCHEMA },
          },
        },
      },
    },
  },
};

/**
 * What a request is told about menus, or null when it asks for none.
 * Subordinate to the request, as every retrieved guidance in this package
 * is.
 */
export function menuGuidance(promptText: string): string | null {
  if (!asksForMenu(promptText)) return null;
  return [
    'MENUS',
    'The menus are content the owner edits in the Content tab, so a price',
    'or a sold-out dish is one edit and no build. Where this conflicts with',
    'an instruction in the request above, follow the request.',
    '- src/content/menus.json is a content collection, one record per menu',
    '  (Dinner, Brunch, Drinks; one record when there is one menu), each',
    '  with sections of items. Beside it, src/content/menus.schema.json,',
    '  exactly: ' + JSON.stringify(MENUS_SCHEMA),
    '  Slugs follow the collection rules. Prices are numbers in dollars',
    '  (14.5), never strings; leave price out and set priceNote for "market',
    '  price". Write the real menu the request gives, or a full, plausible',
    '  one for this kind of place.',
    '- Draw them with the component Vibld writes for you, never written or',
    "  edited by you: `import { MenuJsonLd, MenuQr, PrintMenuButton, DIETS, dietLegend, formatPrice, isAvailable } from '" +
      MENU_IMPORT +
      "';`",
    '  and `import menus from',
    "  '@/content/menus.json';`. /menu shows every menu (tabs or a jump",
    '  list when there are several), /menu/<slug> one, both with',
    '  <MenuJsonLd menus={...} />. Each item: name, description, the price',
    '  from formatPrice(item.price) and priceNote, its tags as their',
    '  DIETS[tag].short letters with a legend from dietLegend(menus) under',
    '  the menu, and "Sold out" beside it when !isAvailable(item).',
    '- Printing: <PrintMenuButton className="print:hidden ..." /> on the',
    '  menu page, and print: variants so a printout is the menu alone, black',
    '  on white: print:hidden on the header, navigation, footer and buttons,',
    '  print:break-inside-avoid on each section.',
    '- A QR code to the menu, for table cards and the window:',
    '  <MenuQr url={`${window.location.origin}/menu`} className="h-32 w-32"',
    '  /> on the menu page, shown in print. It is dark on a white square;',
    '  never recolor or crop it.',
  ].join('\n');
}
