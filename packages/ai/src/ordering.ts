import type { ProjectFile } from '@vibld/core';
import { ORDER_FORM, ORDER_KEY_NAME, ORDER_MENU_PATH } from '@vibld/core';

import { importSpecifiers, importTarget, mentions } from './backdrops.ts';

/**
 * Pickup ordering for cafes, bakeries, food trucks and small restaurants
 * (D302, D272).
 *
 * The visitor builds a cart from the owner's menu, src/content/order.json,
 * picks a pickup time and pays on Stripe Checkout on the owner's own Stripe
 * account (D282). vibld prices the cart from the menu as last published,
 * so the site sends item ids and quantities and never a price; the paid
 * order lands in the owner's Forms tab (`isOrderForm` in @vibld/core).
 *
 * The cart, the pickup times and the form's terms are one file Vibld
 * writes, on the terms of the Markdown file (D241): `ORDER_SOURCE` at
 * `ORDER_PATH`, added when a file imports it.
 */

/** Where the order component goes, and what a project imports it as. */
export const ORDER_PATH = 'src/components/order.tsx';
export const ORDER_IMPORT = '@/components/order';

/** Phrases that ask for ordering ahead on their own. */
const ORDER_PHRASES = [
  'online ordering',
  'order online',
  'order ahead',
  'pickup order',
  'pickup orders',
  'pickup ordering',
  'order for pickup',
  'orders for pickup',
  'order pickup',
  'pick-up order',
  'pick-up orders',
  'takeout order',
  'takeout orders',
  'takeout ordering',
  'take-out order',
  'mobile order',
  'mobile ordering',
  'click and collect',
] as const;

/** Whether a request asks for visitors to order ahead and pay. */
export function asksForOrdering(promptText: string): boolean {
  return ORDER_PHRASES.some((phrase) => mentions(promptText, phrase));
}

export const ORDER_SOURCE = `/**
 * Order ahead for pickup: a cart from the owner's menu in
 * src/content/order.json, a pickup time, and payment on Stripe's checkout.
 * vibld prices the order from the menu as last published, so this sends
 * item ids and quantities, never prices. Paid orders land in the owner's
 * Forms tab.
 * Written by Vibld: change the menu in src/content, not this file.
 */
import { useEffect, useMemo, useState } from 'react';

export interface OrderItem {
  /** Lowercase letters, digits and hyphens; unique. */
  id: string;
  name: string;
  /** Dollars. */
  price: number;
  section?: string;
  description?: string;
  soldOut?: boolean;
}

export interface OrderMenu {
  items: OrderItem[];
  pickup: {
    /** Where the shop is: "America/Chicago". */
    timeZone: string;
    /** Minutes the kitchen needs. Default 15. */
    leadMinutes?: number;
    /** Each day's opening hours: { "mon": ["07:00-15:00"] }. */
    hours: Partial<Record<'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat', string[]>>;
  };
  note?: string;
}

const STEP = 15 * 60_000;
const HORIZON = 48 * 3_600_000;

function minutesOf(clock: string): number {
  if (clock === '24:00') return 24 * 60;
  const [hours, minutes] = clock.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** Pickup times from the lead time on, every quarter hour, while open. */
export function pickupTimes(menu: OrderMenu, now = new Date()): Date[] {
  const { timeZone, leadMinutes = 15, hours } = menu.pickup;
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const first = Math.ceil((now.getTime() + leadMinutes * 60_000) / STEP) * STEP;
  const times: Date[] = [];
  for (let at = first; at <= now.getTime() + HORIZON; at += STEP) {
    const parts = local.formatToParts(new Date(at));
    const part = (type: string) => parts.find((one) => one.type === type)?.value ?? '';
    const day = part('weekday').toLowerCase().slice(0, 3) as keyof OrderMenu['pickup']['hours'];
    const minutes = Number(part('hour')) * 60 + Number(part('minute'));
    const open = (hours[day] ?? []).some((span) => {
      const [from = '', to = ''] = span.split('-').map((one) => one.trim());
      return minutes >= minutesOf(from) && minutes < minutesOf(to);
    });
    if (open) times.push(new Date(at));
  }
  return times;
}

export function formatPrice(dollars: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(dollars);
}

const box = 'rounded-lg border border-border bg-card p-4 text-card-foreground sm:p-6';
const field =
  'mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const small =
  'inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-sm hover:bg-muted disabled:opacity-40';
const button =
  'inline-flex w-full items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50';

/**
 * The whole order flow: the menu by section with quantities, the cart, a
 * pickup time, the visitor's details, then on to pay.
 */
export function PickupOrder({ menu, className = '' }: { menu: OrderMenu; className?: string }) {
  const items = Array.isArray(menu.items) ? menu.items : [];
  const [cart, setCart] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => new Date());
  const [placed, setPlaced] = useState<string | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    const asked = new URLSearchParams(window.location.search).get('order');
    if (asked === 'placed' || asked === 'pending') setPlaced(asked);
    return () => clearInterval(timer);
  }, []);
  const times = useMemo(() => pickupTimes(menu, now), [menu, now]);
  const sections = useMemo(() => {
    const bySection = new Map<string, OrderItem[]>();
    for (const item of items) {
      const name = item.section ?? 'Menu';
      bySection.set(name, [...(bySection.get(name) ?? []), item]);
    }
    return [...bySection];
  }, [items]);
  const lines = items.filter((item) => (cart[item.id] ?? 0) > 0);
  const total = lines.reduce((sum, item) => sum + item.price * (cart[item.id] ?? 0), 0);
  const action = import.meta.env.${ORDER_KEY_NAME} as string | undefined;
  const timeLabel = (at: Date) =>
    at.toLocaleString('en-US', {
      timeZone: menu.pickup.timeZone,
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  const change = (id: string, by: number) =>
    setCart((current) => {
      const next = Math.min(Math.max((current[id] ?? 0) + by, 0), 50);
      return { ...current, [id]: next };
    });

  if (placed) {
    return (
      <div className={box + ' ' + className} role="status">
        <p className="text-lg font-semibold">
          {placed === 'placed' ? 'Thank you, your order is in.' : 'Thank you. We are confirming your payment.'}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          A receipt is on its way to your email. See you at pickup.
        </p>
      </div>
    );
  }

  return (
    <form method="post" action={action} className={'grid gap-6 lg:grid-cols-[1fr_22rem] ' + className}>
      <div className="grid content-start gap-6">
        {sections.map(([section, list]) => (
          <section key={section} className="grid gap-3">
            <h3 className="text-lg font-semibold">{section}</h3>
            {list.map((item) => (
              <div key={item.id} className={box + ' flex items-start justify-between gap-4'}>
                <div>
                  <p className="font-medium">{item.name}</p>
                  {item.description ? (
                    <p className="text-sm text-muted-foreground">{item.description}</p>
                  ) : null}
                  <p className="mt-1 text-sm">{formatPrice(item.price)}</p>
                </div>
                {item.soldOut ? (
                  <span className="text-sm text-muted-foreground">Sold out</span>
                ) : (
                  <div className="flex items-center gap-2">
                    <button type="button" className={small} aria-label={'One less ' + item.name} disabled={!cart[item.id]} onClick={() => change(item.id, -1)}>
                      -
                    </button>
                    <span className="w-6 text-center text-sm" aria-live="polite">{cart[item.id] ?? 0}</span>
                    <button type="button" className={small} aria-label={'One more ' + item.name} onClick={() => change(item.id, 1)}>
                      +
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>

      <aside className={box + ' grid h-fit gap-4 lg:sticky lg:top-6'}>
        <h3 className="text-lg font-semibold">Your order</h3>
        {lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add something from the menu.</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {lines.map((item) => (
              <li key={item.id} className="flex justify-between gap-2">
                <span>{cart[item.id]} x {item.name}</span>
                <span>{formatPrice(item.price * (cart[item.id] ?? 0))}</span>
              </li>
            ))}
            <li className="mt-2 flex justify-between border-t border-border pt-2 font-semibold">
              <span>Total</span>
              <span>{formatPrice(total)}</span>
            </li>
          </ul>
        )}
        <input type="hidden" name="cart" value={lines.map((item) => item.id + ':' + cart[item.id]).join(',')} />
        <label className="text-sm">
          Pickup time
          <select name="pickup" required className={field} defaultValue="">
            <option value="" disabled>
              {times.length ? 'Choose a time' : 'No pickup times right now'}
            </option>
            {times.map((at) => (
              <option key={at.toISOString()} value={at.toISOString()}>
                {timeLabel(at)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Name
          <input name="name" required autoComplete="name" className={field} />
        </label>
        <label className="text-sm">
          Email
          <input name="email" type="email" required autoComplete="email" className={field} />
        </label>
        <label className="text-sm">
          Phone (optional)
          <input name="phone" type="tel" autoComplete="tel" className={field} />
        </label>
        <label className="text-sm">
          Notes (optional)
          <textarea name="notes" rows={2} maxLength={500} className={field} />
        </label>
        <input type="hidden" name="_back" value={typeof window === 'undefined' ? '/' : window.location.pathname} />
        <input name="_gotcha" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden" />
        {menu.note ? <p className="text-xs text-muted-foreground">{menu.note}</p> : null}
        {action ? null : (
          <p className="text-xs text-muted-foreground">Ordering opens once the site is published with payments connected.</p>
        )}
        <button type="submit" className={button} disabled={!action || lines.length === 0 || times.length === 0}>
          {lines.length ? 'Pay ' + formatPrice(total) : 'Pay'}
        </button>
        <p className="text-xs text-muted-foreground">You pay on Stripe's secure checkout page.</p>
      </aside>
    </form>
  );
}
`;

/** Whether `path` is the order file Vibld writes. */
export function isOrderPath(path: string): boolean {
  return path === ORDER_PATH;
}

/** Whether the project's own files import the order component. */
export function importsOrder(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isOrderPath(file.path) &&
      /\.(tsx|ts|jsx|js)$/.test(file.path) &&
      importSpecifiers(file.content).some((specifier) =>
        /(?:^|\/)components\/order(?:\.tsx?)?$/.test(
          importTarget(file.path, specifier),
        ),
      ),
  );
}

/** The order component, when a file imports it. */
export function orderFiles(files: readonly ProjectFile[]): ProjectFile[] {
  return importsOrder(files)
    ? [{ path: ORDER_PATH, content: ORDER_SOURCE }]
    : [];
}

const HOURS_SCHEMA = { type: 'array', items: { type: 'string' } };

/** The content file's schema, as the guidance gives it to the model. */
export const ORDER_SCHEMA = {
  type: 'object',
  required: ['items', 'pickup'],
  properties: {
    items: {
      type: 'array',
      title: 'Menu items',
      items: {
        type: 'object',
        required: ['id', 'name', 'price'],
        properties: {
          id: { type: 'string', title: 'Id (lowercase)' },
          name: { type: 'string', title: 'Item' },
          price: { type: 'number', minimum: 0, title: 'Price' },
          section: { type: 'string', title: 'Section' },
          description: { type: 'string', title: 'Description' },
          soldOut: { type: 'boolean', title: 'Sold out' },
        },
      },
    },
    pickup: {
      type: 'object',
      title: 'Pickup',
      required: ['timeZone', 'hours'],
      properties: {
        timeZone: { type: 'string', title: 'Time zone (America/Chicago)' },
        leadMinutes: {
          type: 'number',
          minimum: 0,
          title: 'Prep minutes',
        },
        hours: {
          type: 'object',
          title: 'Hours ("07:00-15:00")',
          properties: {
            mon: HOURS_SCHEMA,
            tue: HOURS_SCHEMA,
            wed: HOURS_SCHEMA,
            thu: HOURS_SCHEMA,
            fri: HOURS_SCHEMA,
            sat: HOURS_SCHEMA,
            sun: HOURS_SCHEMA,
          },
        },
      },
    },
    note: { type: 'string', title: 'Note' },
  },
};

/**
 * What a request is told about pickup ordering, or null when it asks for
 * none. Subordinate to the request, as every retrieved guidance is.
 */
/**
 * What a request for online ordering is told where the owner cannot take
 * orders yet (D316): no cart, since its checkout could only refuse, and an
 * honest way to order instead. Null where the request does not ask.
 */
export function noOrderingGuidance(promptText: string): string | null {
  if (!asksForOrdering(promptText)) return null;
  return [
    'ONLINE ORDERING',
    'The request above wins over this section, except for this: this site',
    'cannot take payments yet. Never draw a cart, a basket, a checkout or a',
    'Pay button, and never collect card details. Where the request asks for',
    'ordering, show the menu and an "Order ahead" call to action that links to',
    "the place's phone number (a tel: link) or says to order in person.",
  ].join('\n');
}

export function orderingGuidance(promptText: string): string | null {
  if (!asksForOrdering(promptText)) return null;
  return [
    'PICKUP ORDERING',
    'The request above wins over this section.',
    '- The menu is ' + ORDER_MENU_PATH + ', edited in the Content tab, and',
    '  src/content/order.schema.json is exactly: ' +
      JSON.stringify(ORDER_SCHEMA),
    '  Ids are unique, lowercase-with-hyphens; prices are dollars as numbers;',
    '  pickup has the place\'s IANA timeZone and hours per day, "07:00-15:00".',
    "  Use the request's items, or plausible ones, and list them in sample.",
    "- Draw it with `import { PickupOrder } from '" + ORDER_IMPORT + "';` and",
    "  `import menu from '@/content/order.json';`: <PickupOrder menu={menu}",
    '  className="..." /> on an /order page the header links to. Vibld writes',
    '  it (it sends the ' +
      ORDER_FORM +
      ' form); never draw a cart or checkout.',
  ].join('\n');
}
