import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  isOrderForm,
  ORDER_KEY_NAME,
  ORDER_MENU_PATH,
  parseContentSchema,
  parseOrderMenu,
  pickupSlots,
  validateContent,
} from '@vibld/core';

import { VIBLD_MARK } from '../src/backdrops.ts';
import {
  ORDER_PATH,
  ORDER_SCHEMA,
  ORDER_SOURCE,
  asksForOrdering,
  isOrderPath,
  orderFiles,
  orderingGuidance,
} from '../src/ordering.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';
import {
  isTemplatedPath,
  isVibldFile,
  projectFileCount,
  withScaffold,
} from '../src/scaffold.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const INPUT = { title: 'Corner Cafe', description: 'Coffee.' };
const PAGE = {
  path: 'src/pages/Order.tsx',
  content:
    "import { PickupOrder } from '@/components/order';\nimport menu from '@/content/order.json';\nexport default function Order() { return <PickupOrder menu={menu} />; }\n",
};

const SAMPLE = {
  items: [
    { id: 'latte', name: 'Latte', price: 4.5, section: 'Coffee' },
    {
      id: 'scone',
      name: 'Scone',
      price: 3.25,
      section: 'Bakery',
      description: 'Blueberry',
    },
    { id: 'pie', name: 'Whole pie', price: 28, soldOut: true },
  ],
  pickup: {
    timeZone: 'America/Chicago',
    leadMinutes: 20,
    hours: {
      mon: ['07:00-11:00', '12:00-15:00'],
      tue: ['07:00-15:00'],
      sat: ['08:00-12:00'],
    },
  },
  note: 'Orders are ready at the counter.',
};

/** The pickup times, imported from the very text a project gets. */
async function shipped(): Promise<{
  pickupTimes: (menu: typeof SAMPLE, now?: Date) => Date[];
  formatPrice: (dollars: number) => string;
}> {
  const start = ORDER_SOURCE.indexOf('export interface OrderItem');
  const end = ORDER_SOURCE.indexOf('const box =');
  const dir = mkdtempSync(join(tmpdir(), 'vibld-order-'));
  const file = join(dir, 'times.ts');
  writeFileSync(file, ORDER_SOURCE.slice(start, end));
  return import(file);
}

describe('asksForOrdering', () => {
  it('is a request to order ahead', () => {
    assert.ok(asksForOrdering('Coffee shop with online ordering for pickup'));
    assert.ok(asksForOrdering('Taqueria site, customers order ahead'));
    assert.ok(asksForOrdering('Bakery that takes pickup orders'));
    assert.ok(asksForOrdering('Pizza place with click and collect'));
  });

  it('is not a menu alone, or an order of another kind', () => {
    assert.ok(!asksForOrdering('Restaurant with a menu and hours'));
    assert.ok(!asksForOrdering('Agency site listing services in order'));
    assert.ok(!asksForOrdering('Print shop, order prints by email'));
  });
});

describe('orderingGuidance', () => {
  const withOrdering = (prompt: string, ordering?: boolean) =>
    buildUserPrompt(
      { prompt },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      ordering,
    );

  it('builds no cart where the owner cannot take orders (D316)', () => {
    const prompt = 'Coffee shop with online ordering';
    for (const text of [
      buildUserPrompt({ prompt }),
      withOrdering(prompt, false),
    ]) {
      assert.ok(!text.includes('PICKUP ORDERING'));
      assert.ok(!text.includes('PickupOrder'));
      assert.ok(text.includes('ONLINE ORDERING'));
      assert.match(text, /Never draw a cart/);
      assert.ok(!text.includes(EM_DASH));
    }
    assert.ok(
      !buildUserPrompt({ prompt: 'Portfolio site' }).includes(
        'ONLINE ORDERING',
      ),
    );
    assert.ok(!withOrdering(prompt, true).includes('ONLINE ORDERING'));
  });

  it('rides with an ordering request into the prompt', () => {
    const prompt = withOrdering('Coffee shop with online ordering', true);
    assert.ok(prompt.includes('PICKUP ORDERING'));
    assert.ok(prompt.includes("from '@/components/order'"));
    assert.ok(prompt.includes('src/content/order.schema.json'));
    assert.ok(!withOrdering('Portfolio site', true).includes('PickupOrder'));
  });

  it('names the menu file and the schema, and never an em dash', () => {
    const text = orderingGuidance('Order ahead for pickup') ?? '';
    assert.ok(text.includes(ORDER_MENU_PATH));
    assert.ok(text.includes(JSON.stringify(ORDER_SCHEMA)));
    assert.ok(text.includes('order form'));
    assert.ok(isOrderForm('order'));
    assert.ok(!text.includes(EM_DASH));
    assert.equal(orderingGuidance('Portfolio site'), null);
  });

  it('gives a schema the Content tab draws, that a sample passes, and vibld reads the sample', () => {
    const parsed = parseContentSchema(ORDER_SCHEMA);
    assert.ok(parsed.ok, JSON.stringify(parsed));
    if (!parsed.ok) return;
    assert.deepEqual(validateContent(parsed.schema, SAMPLE), []);
    const menu = parseOrderMenu(SAMPLE);
    assert.ok(menu.ok, menu.ok ? '' : menu.problem);
  });
});

describe('the shipped pickup times', () => {
  it('are the times vibld takes an order for', async () => {
    const { pickupTimes } = await shipped();
    const menu = parseOrderMenu(SAMPLE);
    assert.ok(menu.ok);
    for (const now of [
      '2026-10-26T11:52:00.000Z',
      '2026-10-27T19:30:00.000Z',
      '2026-10-31T17:00:00.000Z',
    ]) {
      const at = new Date(now);
      assert.deepEqual(
        pickupTimes(SAMPLE, at).map((one) => one.toISOString()),
        pickupSlots(menu.value, at).map((one) => one.toISOString()),
        now,
      );
    }
    // Monday 06:52 in Chicago, 20 minutes to prepare: 07:15 is first.
    assert.equal(
      pickupTimes(
        SAMPLE,
        new Date('2026-10-26T11:52:00.000Z'),
      )[0]!.toISOString(),
      '2026-10-26T12:15:00.000Z',
    );
  });

  it('reads dollars and cents', async () => {
    const { formatPrice } = await shipped();
    assert.equal(formatPrice(4.5), '$4.50');
    assert.equal(formatPrice(1250), '$1,250.00');
  });
});

describe('orderFiles', () => {
  it('writes the component when a page imports it, and it never counts', () => {
    const files = orderFiles([PAGE]);
    assert.deepEqual(
      files.map((file) => file.path),
      [ORDER_PATH],
    );
    const [file] = files;
    assert.ok(file!.content.includes(VIBLD_MARK));
    assert.ok(!file!.content.includes(EM_DASH));
    assert.ok(isOrderPath(file!.path));
    assert.ok(isTemplatedPath(file!.path));
    assert.ok(isVibldFile(file!));
    assert.deepEqual(orderFiles([{ path: 'src/App.tsx', content: '' }]), []);

    const built = withScaffold([PAGE], INPUT, false);
    assert.ok(built.some((one) => one.path === ORDER_PATH));
    assert.equal(projectFileCount(built), 1);
  });

  it('posts ids and quantities to the order link, never prices', () => {
    for (const part of [
      'method="post"',
      `import.meta.env.${ORDER_KEY_NAME}`,
      'name="cart"',
      'name="pickup"',
      'name="name"',
      'name="email"',
      'name="phone"',
      'name="notes"',
      'name="_gotcha"',
      "item.id + ':' + cart[item.id]",
      "asked === 'placed' || asked === 'pending'",
    ]) {
      assert.ok(ORDER_SOURCE.includes(part), part);
    }
    assert.ok(!/name="(price|total|amount)"/.test(ORDER_SOURCE));
  });
});
