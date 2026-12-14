import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { parseContentSchema, validateContent } from '@vibld/core';

import { VIBLD_MARK } from '../src/backdrops.ts';
import {
  DIET_TAGS,
  MENUS_SCHEMA,
  MENU_PATH,
  MENU_SOURCE,
  QR_PATH,
  asksForMenu,
  isMenuPath,
  menuFiles,
  menuGuidance,
} from '../src/menus.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';
import { QR_SOURCE } from '../src/qr-source.ts';
import {
  isTemplatedPath,
  isVibldFile,
  projectFileCount,
  withScaffold,
} from '../src/scaffold.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const INPUT = { title: 'Nopa', description: 'Dinner.' };

/** The encoder, imported from the very text a project gets. */
async function encoder(): Promise<{
  qrMatrix: (text: string) => boolean[][];
  qrPath: (matrix: boolean[][], quiet?: number) => string;
}> {
  const dir = mkdtempSync(join(tmpdir(), 'vibld-qr-'));
  const file = join(dir, 'qr.ts');
  writeFileSync(file, QR_SOURCE);
  return import(file);
}

/** Reads the 15 format bits back from beside the top-left finder. */
function formatBits(m: boolean[][]): number {
  let bits = 0;
  const at: [number, number][] = [
    [0, 8],
    [1, 8],
    [2, 8],
    [3, 8],
    [4, 8],
    [5, 8],
    [7, 8],
    [8, 8],
    [8, 7],
    [8, 5],
    [8, 4],
    [8, 3],
    [8, 2],
    [8, 1],
    [8, 0],
  ];
  at.forEach(([r, c], i) => {
    if (m[r]![c]) bits |= 1 << i;
  });
  return bits;
}

describe('a food or drink menu (D301)', () => {
  it('is asked for by a menu at a place that serves food', () => {
    for (const prompt of [
      'A restaurant site with our dinner menu',
      'Coffee shop with a menu and hours',
      'Taqueria website, menu with prices',
      'Wine bar, put the wine list online',
      'Food truck site with the menu',
      'A QR menu for my cafe',
    ]) {
      assert.equal(asksForMenu(prompt), true, prompt);
      assert.match(menuGuidance(prompt) ?? '', /^MENUS\n/, prompt);
    }
  });

  it('is not a navigation menu', () => {
    for (const prompt of [
      'A SaaS site with a dropdown menu in the navigation bar',
      'Portfolio with a hamburger menu',
      'Add a menu to the kitchen sink of components',
      'A bakery website',
    ]) {
      assert.equal(asksForMenu(prompt), false, prompt);
    }
    assert.ok(
      !buildUserPrompt({ prompt: 'Docs site with a sidebar menu' }).includes(
        '\nMENUS\n',
      ),
    );
    assert.ok(
      buildUserPrompt({ prompt: 'Pizzeria with our menu' }).includes(
        '\nMENUS\n',
      ),
    );
  });

  it('gives a collection schema the Content tab draws', () => {
    const parsed = parseContentSchema(MENUS_SCHEMA);
    assert.ok(parsed.ok, JSON.stringify(parsed));
    if (!parsed.ok) return;
    const menus = [
      {
        slug: 'dinner',
        redirectFrom: [],
        title: 'Dinner',
        note: 'Daily from 5 PM',
        sections: [
          {
            name: 'Small plates',
            items: [
              {
                name: 'Flatbread',
                description: 'Tomato, basil',
                price: 14.5,
                tags: ['vegetarian'],
                available: true,
              },
              { name: 'Oysters', priceNote: 'market price' },
            ],
          },
        ],
      },
    ];
    assert.deepEqual(validateContent(parsed.schema, menus), []);
    const priced = structuredClone(menus);
    (priced[0]!.sections[0]!.items[0] as { price: unknown }).price = '$14';
    assert.notDeepEqual(validateContent(parsed.schema, priced), []);
    assert.ok(menuGuidance('our menu')!.includes(JSON.stringify(MENUS_SCHEMA)));
  });

  it('writes every dietary tag into the component', () => {
    for (const diet of DIET_TAGS) {
      assert.ok(MENU_SOURCE.includes(JSON.stringify(diet.tag)), diet.tag);
      if (diet.diet) assert.ok(MENU_SOURCE.includes(diet.diet), diet.diet);
    }
  });

  it('is templated with its encoder, not counted, written on import', () => {
    for (const path of [MENU_PATH, QR_PATH]) {
      assert.equal(isMenuPath(path), true);
      assert.equal(isTemplatedPath(path), true);
    }
    const files = [
      { path: MENU_PATH, content: MENU_SOURCE },
      { path: QR_PATH, content: QR_SOURCE },
    ];
    for (const file of files) {
      assert.equal(isVibldFile(file), true, file.path);
      assert.ok(file.content.includes(VIBLD_MARK), file.path);
      assert.ok(!file.content.includes(EM_DASH), file.path);
      assert.doesNotMatch(file.content, /dangerouslySetInnerHTML|innerHTML/);
    }
    assert.equal(projectFileCount(files), 0);
    const page = {
      path: 'src/pages/Menu.tsx',
      content:
        "import { MenuQr } from '@/components/menu';\nexport const Q = MenuQr;\n",
    };
    assert.deepEqual(
      menuFiles([page]).map((f) => f.path),
      [MENU_PATH, QR_PATH],
    );
    for (const followUp of [false, true]) {
      const built = withScaffold([page], INPUT, followUp);
      assert.equal(built.find((f) => f.path === QR_PATH)?.content, QR_SOURCE);
      assert.equal(
        built.find((f) => f.path === MENU_PATH)?.content,
        MENU_SOURCE,
      );
    }
    assert.ok(MENU_SOURCE.includes(".replace(/</g, '\\\\u003c')"));
    assert.ok(!menuGuidance('our menu')!.includes(EM_DASH));
  });
});

describe('the QR encoder (D301)', () => {
  it('picks the smallest version that holds the text', async () => {
    const { qrMatrix } = await encoder();
    // Byte capacity at level M: version 1 holds 14, 2 holds 26, 10 holds 213.
    assert.equal(qrMatrix('x'.repeat(14)).length, 21);
    assert.equal(qrMatrix('x'.repeat(15)).length, 25);
    assert.equal(qrMatrix('x'.repeat(213)).length, 57);
    assert.throws(() => qrMatrix('x'.repeat(214)), /Too long/);
  });

  it('draws finders, timing and level M format bits', async () => {
    const { qrMatrix } = await encoder();
    const m = qrMatrix('https://nopa.vibld-preview.dev/menu');
    const n = m.length;
    for (const [r0, c0] of [
      [0, 0],
      [0, n - 7],
      [n - 7, 0],
    ] as const) {
      // A finder's outer ring is dark, its next ring light, its core dark.
      assert.equal(m[r0]![c0], true);
      assert.equal(m[r0 + 1]![c0 + 1], false);
      assert.equal(m[r0 + 3]![c0 + 3], true);
    }
    for (let i = 8; i < n - 8; i++) {
      assert.equal(m[6]![i], i % 2 === 0);
      assert.equal(m[i]![6], i % 2 === 0);
    }
    assert.equal(m[n - 8]![8], true);
    // Level M is 00 in the top two of the five data bits, under the mask.
    const data = (formatBits(m) ^ 0x5412) >>> 10;
    assert.equal(data >>> 3, 0b00);
  });

  it('turns the same text into the same code', async () => {
    const { qrMatrix, qrPath } = await encoder();
    const a = qrPath(qrMatrix('https://example.com/menu'));
    assert.equal(a, qrPath(qrMatrix('https://example.com/menu')));
    assert.match(a, /^M\d+ \d+h1v1h-1z/);
  });
});
