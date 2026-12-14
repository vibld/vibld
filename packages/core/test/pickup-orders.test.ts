import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatPickup,
  MAX_LINE_QUANTITY,
  parseCart,
  parseOrderMenu,
  parseSpan,
  pickupProblem,
  pickupSlots,
  priceCart,
} from '../src/index.ts';
import type { OrderMenu } from '../src/index.ts';

/**
 * Pickup ordering (D302): the menu the owner writes, the cart a visitor
 * sends, and the pickup times a visitor may choose, all checked here before
 * anything is charged.
 */

const RAW = {
  items: [
    { id: 'latte', name: 'Latte', price: 4.5, section: 'Coffee' },
    { id: 'scone', name: 'Scone', price: 3.25, description: 'Blueberry' },
    { id: 'pie', name: 'Whole pie', price: 28, soldOut: true },
  ],
  pickup: {
    timeZone: 'America/Chicago',
    leadMinutes: 15,
    hours: { tue: ['07:00-15:00'] },
  },
};

function menu(raw: unknown = RAW): OrderMenu {
  const parsed = parseOrderMenu(raw);
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.problem);
  return parsed.value;
}

/** Tuesday 2026-10-27, 07:00 in Chicago (CDT, UTC-5). */
const OPENING = new Date('2026-10-27T12:00:00.000Z');

describe('the order menu (D302)', () => {
  it('reads items with prices in cents and the opening hours in minutes', () => {
    const value = menu();
    assert.deepEqual(value.items[0], {
      id: 'latte',
      name: 'Latte',
      priceCents: 450,
      section: 'Coffee',
      description: null,
      soldOut: false,
    });
    assert.equal(value.items[2]!.soldOut, true);
    assert.deepEqual(value.pickup, {
      timeZone: 'America/Chicago',
      leadMinutes: 15,
      hours: { tue: [{ open: 420, close: 900 }] },
    });
  });

  it('takes a lead time of 15 minutes when the menu gives none', () => {
    const value = menu({
      ...RAW,
      pickup: { timeZone: 'UTC', hours: { mon: ['09:00-17:00'] } },
    });
    assert.equal(value.pickup.leadMinutes, 15);
  });

  it('refuses a menu it cannot price or schedule from', () => {
    const cases: [unknown, RegExp][] = [
      [null, /not an object/],
      [{ ...RAW, items: [] }, /no items/],
      [{ ...RAW, items: [{ id: 'Latte', name: 'L', price: 1 }] }, /id/],
      [
        {
          ...RAW,
          items: [
            { id: 'a', name: 'A', price: 1 },
            { id: 'a', name: 'B', price: 2 },
          ],
        },
        /Two items/,
      ],
      [{ ...RAW, items: [{ id: 'a', name: '', price: 1 }] }, /needs a name/],
      [{ ...RAW, items: [{ id: 'a', name: 'A', price: 0 }] }, /price above 0/],
      [{ ...RAW, items: [{ id: 'a', name: 'A', price: '4' }] }, /price/],
      [{ ...RAW, pickup: undefined }, /nothing about pickup/],
      [{ ...RAW, pickup: { ...RAW.pickup, timeZone: 'Mars/Base' } }, /zone/],
      [{ ...RAW, pickup: { ...RAW.pickup, leadMinutes: 2.5 } }, /leadMinutes/],
      [{ ...RAW, pickup: { ...RAW.pickup, hours: { tues: [] } } }, /not a day/],
      [
        { ...RAW, pickup: { ...RAW.pickup, hours: { tue: ['7am-3pm'] } } },
        /07:00-15:00/,
      ],
      [
        { ...RAW, pickup: { ...RAW.pickup, hours: { tue: [] } } },
        /no open hours/,
      ],
    ];
    for (const [raw, problem] of cases) {
      const parsed = parseOrderMenu(raw);
      assert.equal(parsed.ok, false, JSON.stringify(raw));
      if (!parsed.ok) assert.match(parsed.problem, problem);
    }
  });

  it('reads an opening span, through midnight', () => {
    assert.deepEqual(parseSpan('07:00-15:30'), { open: 420, close: 930 });
    assert.deepEqual(parseSpan('18:00-24:00'), { open: 1080, close: 1440 });
    assert.equal(parseSpan('15:00-07:00'), null);
    assert.equal(parseSpan('7:00-15:00'), null);
    assert.equal(parseSpan('07:00-15:00-16:00'), null);
  });
});

describe('a cart (D302)', () => {
  it('reads item ids and quantities, adding a repeated id', () => {
    const cart = parseCart('latte:2, scone:1,latte:1');
    assert.ok(cart.ok);
    assert.deepEqual(
      [...cart.value],
      [
        ['latte', 3],
        ['scone', 1],
      ],
    );
  });

  it('refuses an empty, unreadable or oversized cart', () => {
    for (const value of [
      '',
      null,
      'latte',
      'latte:x',
      'latte:0',
      `latte:${MAX_LINE_QUANTITY + 1}`,
      `latte:${MAX_LINE_QUANTITY},latte:1`,
      Array.from({ length: 51 }, (_, i) => `i${i}:1`).join(','),
    ]) {
      assert.equal(parseCart(value).ok, false, String(value));
    }
  });

  it('is priced from the menu, never from the visitor', () => {
    const cart = parseCart('latte:2,scone:1');
    assert.ok(cart.ok);
    const priced = priceCart(menu(), cart.value);
    assert.ok(priced.ok);
    assert.equal(priced.value.totalCents, 2 * 450 + 325);
    assert.deepEqual(priced.value.lines[0], {
      id: 'latte',
      name: 'Latte',
      quantity: 2,
      unitCents: 450,
    });
  });

  it('refuses an item no longer on the menu, sold out, or a total below $1', () => {
    const off = parseCart('mocha:1');
    assert.ok(off.ok);
    const gone = priceCart(menu(), off.value);
    assert.ok(!gone.ok && /no longer on the menu/.test(gone.problem));

    const pie = parseCart('pie:1');
    assert.ok(pie.ok);
    const sold = priceCart(menu(), pie.value);
    assert.ok(!sold.ok && /sold out/.test(sold.problem));

    const small = menu({
      ...RAW,
      items: [{ id: 'mint', name: 'Mint', price: 0.25 }],
    });
    const one = parseCart('mint:1');
    assert.ok(one.ok);
    const below = priceCart(small, one.value);
    assert.ok(!below.ok && /at least \$1/.test(below.problem));
  });
});

describe('pickup times (D302)', () => {
  it('offers each quarter hour from the lead time on, while open', () => {
    const slots = pickupSlots(menu(), OPENING);
    // 07:15 to 14:45 local on Tuesday; the next Tuesday is past 48 hours.
    assert.equal(slots.length, 31);
    assert.equal(slots[0]!.toISOString(), '2026-10-27T12:15:00.000Z');
    assert.equal(slots.at(-1)!.toISOString(), '2026-10-27T19:45:00.000Z');
  });

  it('rounds the lead time up to the next quarter hour', () => {
    const slots = pickupSlots(menu(), new Date('2026-10-27T12:01:00.000Z'));
    assert.equal(slots[0]!.toISOString(), '2026-10-27T12:30:00.000Z');
  });

  it('keeps local opening hours through a change of clocks', () => {
    // Chicago falls back on Sunday 2026-11-01: 09:00 local is 15:00 UTC.
    const sunday = menu({
      ...RAW,
      pickup: { ...RAW.pickup, hours: { sun: ['09:00-10:00'] } },
    });
    const slots = pickupSlots(sunday, new Date('2026-10-31T17:00:00.000Z'));
    assert.deepEqual(
      slots.map((slot) => slot.toISOString()),
      [
        '2026-11-01T15:00:00.000Z',
        '2026-11-01T15:15:00.000Z',
        '2026-11-01T15:30:00.000Z',
        '2026-11-01T15:45:00.000Z',
      ],
    );
  });

  it('takes an offered time, and one a few minutes stale', () => {
    assert.equal(
      pickupProblem(menu(), '2026-10-27T12:15:00.000Z', OPENING),
      null,
    );
    // The page was loaded at 07:00; it is now 07:03.
    assert.equal(
      pickupProblem(
        menu(),
        '2026-10-27T12:15:00.000Z',
        new Date('2026-10-27T12:03:00.000Z'),
      ),
      null,
    );
  });

  it('refuses a time that is not offered', () => {
    for (const value of [
      undefined,
      'soon',
      '2026-10-27T12:20:00.000Z',
      '2026-10-27T12:00:00.000Z',
      '2026-10-27T20:00:00.000Z',
      '2026-10-28T14:00:00.000Z',
    ]) {
      assert.notEqual(pickupProblem(menu(), value, OPENING), null, value);
    }
  });

  it('reads a pickup time in the place’s own zone', () => {
    assert.equal(
      formatPickup(new Date('2026-10-27T12:15:00.000Z'), 'America/Chicago'),
      'Tue, Oct 27, 7:15 AM',
    );
  });
});
