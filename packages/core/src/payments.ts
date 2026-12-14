/**
 * Visitor payments on published sites (docs/decisions.md D282, D286,
 * D287): a site's visitors pay its owner through Stripe Connect, with vibld
 * as the platform.
 *
 * The owner connects a Stripe account they control (D287) and names each
 * thing the site takes money for (a donation, a ticket, dues, a deposit) in
 * the builder's Payments tab. Each one is a link,
 * `https://app.vibld.com/api/pay/<id>`, that starts a Stripe Checkout on
 * the owner's account. The code reads the link as a browser key,
 * `VITE_PAY_NAME`, which reaches the sandbox in the keys file beside the
 * owner's own browser keys (`withKeysFile`). So the code holds no link of
 * its own, and an export runs anywhere once the owner writes the links into
 * its `.env.local`.
 */

/** What every payment's key name starts with. */
export const PAY_KEY_PREFIX = 'VITE_PAY_';

/** A payment's key name: `VITE_PAY_` and what the code calls it. */
export const PAY_KEY_NAME_PATTERN = /^VITE_PAY_[A-Z0-9_]{1,51}$/;

/** How many payments one project takes. */
export const MAX_PAYMENT_ITEMS = 20;

/** The longest label Checkout shows for a payment. */
export const MAX_PAYMENT_LABEL_CHARS = 80;

/** The least one payment can be, in US cents ($1). */
export const MIN_PAYMENT_CENTS = 100;

/** The most one payment can be, in US cents ($10,000). */
export const MAX_PAYMENT_CENTS = 1_000_000;

/**
 * vibld's application fee on a payment to a site whose owner is on the
 * Free plan, in percent (D286). An owner on a paid plan pays none.
 */
export const FREE_PLAN_FEE_PERCENT = 1;

/**
 * The longest line a payment adds to the keys file: the longest name, `=`,
 * and a link with room for any origin. The preview service adds this much
 * per payment to what it lets the keys file hold.
 */
export const MAX_PAYMENT_LINE_CHARS = PAY_KEY_PREFIX.length + 51 + 1 + 200 + 1;

export function isPaymentKeyName(name: string): boolean {
  return name.startsWith(PAY_KEY_PREFIX);
}

/** What is wrong with a payment's key name, if anything. */
export function paymentNameProblem(name: unknown): string | null {
  if (typeof name !== 'string' || !PAY_KEY_NAME_PATTERN.test(name)) {
    return 'A payment is named VITE_PAY_ and then capital letters, digits and underscores, such as VITE_PAY_DONATE.';
  }
  // The pickup ordering link's name (D302, `ORDER_KEY_NAME`).
  if (name === 'VITE_PAY_ORDER') {
    return 'VITE_PAY_ORDER is the name pickup ordering uses. Choose another name.';
  }
  return null;
}

/** What is wrong with a payment's label, if anything. */
export function paymentLabelProblem(label: unknown): string | null {
  if (typeof label !== 'string' || label.trim().length === 0) {
    return 'Enter what the visitor is paying for.';
  }
  if (label.length > MAX_PAYMENT_LABEL_CHARS) {
    return `A label must be ${MAX_PAYMENT_LABEL_CHARS} characters or fewer.`;
  }
  if (/[\u0000-\u001f\u007f]/.test(label)) {
    return 'A label cannot contain control characters.';
  }
  return null;
}

/**
 * What is wrong with an amount in cents, if anything. `null` is an amount
 * the visitor chooses, and is allowed where `allowOpen` says so.
 */
export function paymentAmountProblem(
  cents: unknown,
  allowOpen = true,
): string | null {
  if (cents === null && allowOpen) return null;
  if (
    typeof cents !== 'number' ||
    !Number.isInteger(cents) ||
    cents < MIN_PAYMENT_CENTS ||
    cents > MAX_PAYMENT_CENTS
  ) {
    return `An amount is from $${MIN_PAYMENT_CENTS / 100} to $${(MAX_PAYMENT_CENTS / 100).toLocaleString('en-US')}, in whole cents.`;
  }
  return null;
}

/**
 * An amount a visitor typed, in dollars ("25", "25.50", "$1,000"), as
 * cents; null for anything that is not one.
 */
export function parseDollars(input: string | null | undefined): number | null {
  if (typeof input !== 'string') return null;
  const cleaned = input.trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ''] = cleaned.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/**
 * vibld's fee on a payment of `cents` (D286): 1% for an owner on the Free
 * plan, rounded down to the cent, and nothing for one on a paid plan.
 */
export function applicationFeeCents(cents: number, paidPlan: boolean): number {
  if (paidPlan) return 0;
  return Math.floor((cents * FREE_PLAN_FEE_PERCENT) / 100);
}

/** `cents` as the builder and Checkout's own pages show it: "$25.00". */
export function formatCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
