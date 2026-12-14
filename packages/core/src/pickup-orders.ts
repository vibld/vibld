/**
 * Pickup ordering on published sites (docs/decisions.md D302, D272): a
 * visitor builds a cart from the owner's menu, picks a pickup time and pays
 * through Stripe Checkout on the owner's connected account (D282).
 *
 * The menu is one content file the owner edits in the Content tab,
 * `src/content/order.json`. vibld keeps a copy of it as last published, and
 * prices every cart from that copy, so a visitor cannot send their own
 * prices and a change in the builder takes effect when the site is
 * published, the same moment the visitor sees it:
 *
 *     { "items": [{ "id": "latte", "name": "Latte", "price": 4.5,
 *                   "section": "Coffee" }],
 *       "pickup": { "timeZone": "America/Chicago", "leadMinutes": 15,
 *                   "hours": { "mon": ["07:00-15:00"] } } }
 *
 * A paid order is a response to the `order` form in the owner's Forms tab
 * (D272).
 *
 * Pure: the Workers do the storing, the charging and the sending.
 */

import { MAX_PAYMENT_CENTS, MIN_PAYMENT_CENTS } from './payments.ts';

/** The menu as the project's code has it. */
export const ORDER_MENU_PATH = 'src/content/order.json';

/** Where a site sends an order: `<origin>/api/order/<project id>`. */
export const ORDER_ROUTE_PREFIX = '/api/order/';

/** The browser key the site's code reads that link as. */
export const ORDER_KEY_NAME = 'VITE_PAY_ORDER';

/** Pickup times are on the quarter hour. */
export const PICKUP_STEP_MINUTES = 15;

/** How far ahead a visitor may order, in hours. */
export const PICKUP_HORIZON_HOURS = 48;

export const MAX_ORDER_ITEMS = 200;
export const MAX_CART_LINES = 50;
export const MAX_LINE_QUANTITY = 50;
export const MAX_ORDER_NOTE_CHARS = 500;
const MAX_NAME_CHARS = 80;
const MAX_TEXT_CHARS = 300;
const MAX_LEAD_MINUTES = 24 * 60;

export const ORDER_ITEM_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;

export const WEEKDAYS = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface OrderItem {
  id: string;
  name: string;
  priceCents: number;
  section: string | null;
  description: string | null;
  soldOut: boolean;
}

export interface OrderMenu {
  items: OrderItem[];
  pickup: {
    timeZone: string;
    leadMinutes: number;
    /** Each day's open spans, as minutes from local midnight. */
    hours: Partial<Record<Weekday, { open: number; close: number }[]>>;
  };
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; problem: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > max) return null;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  return trimmed;
}

export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > 64) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function clock(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return value === '24:00' ? 24 * 60 : null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** "07:00-15:00" as minutes from midnight; null for anything else. */
export function parseSpan(
  value: unknown,
): { open: number; close: number } | null {
  if (typeof value !== 'string') return null;
  const [from, to, extra] = value.split('-').map((part) => part.trim());
  if (from === undefined || to === undefined || extra !== undefined) {
    return null;
  }
  const open = clock(from);
  const close = clock(to);
  if (open === null || close === null || close <= open) return null;
  return { open, close };
}

/** The menu file as the owner wrote it, checked, with prices in cents. */
export function parseOrderMenu(raw: unknown): Parsed<OrderMenu> {
  if (!isRecord(raw))
    return { ok: false, problem: 'The menu is not an object.' };
  const { items, pickup } = raw;
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, problem: 'The menu lists no items.' };
  }
  if (items.length > MAX_ORDER_ITEMS) {
    return {
      ok: false,
      problem: `The menu lists more than ${MAX_ORDER_ITEMS} items.`,
    };
  }
  const parsed: OrderItem[] = [];
  const ids = new Set<string>();
  for (const [at, item] of items.entries()) {
    if (!isRecord(item)) {
      return { ok: false, problem: `Item ${at + 1} is not an object.` };
    }
    const { id, name, price, section, description, soldOut } = item;
    if (typeof id !== 'string' || !ORDER_ITEM_ID_PATTERN.test(id)) {
      return {
        ok: false,
        problem: `Item ${at + 1} needs an id of lowercase letters, digits and hyphens.`,
      };
    }
    if (ids.has(id)) {
      return { ok: false, problem: `Two items have the id "${id}".` };
    }
    ids.add(id);
    const label = text(name, MAX_NAME_CHARS);
    if (label === null) {
      return { ok: false, problem: `Item "${id}" needs a name.` };
    }
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
      return { ok: false, problem: `Item "${id}" needs a price above 0.` };
    }
    const priceCents = Math.round(price * 100);
    if (priceCents > MAX_PAYMENT_CENTS) {
      return { ok: false, problem: `Item "${id}" costs too much.` };
    }
    parsed.push({
      id,
      name: label,
      priceCents,
      section: text(section, MAX_NAME_CHARS),
      description: text(description, MAX_TEXT_CHARS),
      soldOut: soldOut === true,
    });
  }
  if (!isRecord(pickup)) {
    return { ok: false, problem: 'The menu says nothing about pickup.' };
  }
  const { timeZone, leadMinutes, hours } = pickup;
  if (!isTimeZone(timeZone)) {
    return {
      ok: false,
      problem: 'pickup.timeZone must be a time zone such as America/Chicago.',
    };
  }
  const lead = leadMinutes === undefined ? 15 : leadMinutes;
  if (
    typeof lead !== 'number' ||
    !Number.isInteger(lead) ||
    lead < 0 ||
    lead > MAX_LEAD_MINUTES
  ) {
    return {
      ok: false,
      problem: 'pickup.leadMinutes must be a whole number of minutes.',
    };
  }
  if (!isRecord(hours)) {
    return { ok: false, problem: 'pickup.hours must list the opening hours.' };
  }
  const days: OrderMenu['pickup']['hours'] = {};
  for (const [day, spans] of Object.entries(hours)) {
    if (!(WEEKDAYS as readonly string[]).includes(day)) {
      return { ok: false, problem: `"${day}" is not a day (mon to sun).` };
    }
    if (!Array.isArray(spans)) {
      return { ok: false, problem: `pickup.hours.${day} must be a list.` };
    }
    const open: { open: number; close: number }[] = [];
    for (const span of spans) {
      const one = parseSpan(span);
      if (!one) {
        return {
          ok: false,
          problem: `pickup.hours.${day} has "${String(span)}"; write hours as "07:00-15:00".`,
        };
      }
      open.push(one);
    }
    if (open.length > 0) days[day as Weekday] = open;
  }
  if (Object.keys(days).length === 0) {
    return { ok: false, problem: 'pickup.hours has no open hours.' };
  }
  return {
    ok: true,
    value: {
      items: parsed,
      pickup: { timeZone, leadMinutes: lead, hours: days },
    },
  };
}

/** "latte:2,muffin:1" as item id to quantity. */
export function parseCart(value: unknown): Parsed<Map<string, number>> {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return { ok: false, problem: 'The cart is empty.' };
  }
  const cart = new Map<string, number>();
  const lines = value.split(',');
  if (lines.length > MAX_CART_LINES) {
    return { ok: false, problem: 'The cart has too many lines.' };
  }
  for (const line of lines) {
    const match = /^([a-z0-9][a-z0-9-]{0,47}):(\d{1,3})$/.exec(line.trim());
    if (!match) return { ok: false, problem: 'The cart could not be read.' };
    const id = match[1]!;
    const quantity = Number(match[2]) + (cart.get(id) ?? 0);
    if (quantity < 1 || quantity > MAX_LINE_QUANTITY) {
      return {
        ok: false,
        problem: `Order from 1 to ${MAX_LINE_QUANTITY} of each item.`,
      };
    }
    cart.set(id, quantity);
  }
  return { ok: true, value: cart };
}

export interface PricedLine {
  id: string;
  name: string;
  quantity: number;
  unitCents: number;
}

/** A cart priced from the menu, or why it cannot be ordered. */
export function priceCart(
  menu: OrderMenu,
  cart: Map<string, number>,
): Parsed<{ lines: PricedLine[]; totalCents: number }> {
  const byId = new Map(menu.items.map((item) => [item.id, item]));
  const lines: PricedLine[] = [];
  let totalCents = 0;
  for (const [id, quantity] of cart) {
    const item = byId.get(id);
    if (!item) {
      return {
        ok: false,
        problem: 'Something in the cart is no longer on the menu.',
      };
    }
    if (item.soldOut) {
      return { ok: false, problem: `${item.name} is sold out.` };
    }
    lines.push({ id, name: item.name, quantity, unitCents: item.priceCents });
    totalCents += item.priceCents * quantity;
  }
  if (totalCents < MIN_PAYMENT_CENTS) {
    return {
      ok: false,
      problem: `An order is at least $${MIN_PAYMENT_CENTS / 100}.`,
    };
  }
  if (totalCents > MAX_PAYMENT_CENTS) {
    return { ok: false, problem: 'The order is too large.' };
  }
  return { ok: true, value: { lines, totalCents } };
}

/** The local weekday and minutes from midnight of `at` in `timeZone`. */
function localTime(
  at: Date,
  timeZone: string,
): { day: Weekday; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const part = (type: string) => parts.find((one) => one.type === type)?.value;
  const day = (part('weekday') ?? '').toLowerCase().slice(0, 3) as Weekday;
  return {
    day,
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  };
}

const STEP_MS = PICKUP_STEP_MINUTES * 60_000;

/**
 * The pickup times a visitor may choose at `now`: every quarter hour from
 * the lead time on, for the next two days, while the place is open. Every
 * time zone's offset is a whole number of quarter hours, so a quarter hour
 * in UTC is one in local time too.
 */
export function pickupSlots(menu: OrderMenu, now: Date): Date[] {
  const { timeZone, leadMinutes, hours } = menu.pickup;
  const earliest = now.getTime() + leadMinutes * 60_000;
  const first = Math.ceil(earliest / STEP_MS) * STEP_MS;
  const last = now.getTime() + PICKUP_HORIZON_HOURS * 3_600_000;
  const slots: Date[] = [];
  for (let at = first; at <= last; at += STEP_MS) {
    const when = new Date(at);
    const { day, minutes } = localTime(when, timeZone);
    if (
      (hours[day] ?? []).some(
        (span) => minutes >= span.open && minutes < span.close,
      )
    ) {
      slots.push(when);
    }
  }
  return slots;
}

/**
 * What is wrong with a pickup time a visitor chose, if anything. A page
 * left open a few minutes keeps its times: the lead time is held to five
 * minutes less than the menu says.
 */
export function pickupProblem(
  menu: OrderMenu,
  value: unknown,
  now: Date,
): string | null {
  const at = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(at) || at % STEP_MS !== 0) {
    return 'Choose a pickup time.';
  }
  const grace = new Date(now.getTime() - 5 * 60_000);
  if (!pickupSlots(menu, grace).some((slot) => slot.getTime() === at)) {
    return 'That pickup time is no longer available. Choose another.';
  }
  return null;
}

/** A pickup time as the owner and the visitor read it, in the place's zone. */
export function formatPickup(at: Date, timeZone: string): string {
  return at.toLocaleString('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
