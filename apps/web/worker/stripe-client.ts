import Stripe from 'stripe';

/**
 * Stripe billing (docs/decisions.md L12-L15).
 *
 * The official SDK, the same choice `@vibld/ai` makes for Anthropic and for
 * the same reason: a maintained client beats a hand-rolled one for a vendor
 * that already ships a good one (DeepSeek, with none, is the one exception
 * in this repo). `Stripe.createFetchHttpClient()` is what makes it work on
 * Workers -- the SDK's default HTTP client assumes Node's `http` module,
 * which does not exist here.
 */

export interface StripeEnv {
  STRIPE_SECRET_KEY?: string;
}

export function stripeConfigured(env: StripeEnv): boolean {
  return Boolean(env.STRIPE_SECRET_KEY);
}

export function createStripeClient(env: StripeEnv): Stripe {
  return new Stripe(env.STRIPE_SECRET_KEY!, {
    httpClient: Stripe.createFetchHttpClient(),
  });
}

export type Tier = 'build' | 'ship';

/**
 * Stripe `lookup_key`s, not price ids -- the ids are free to change (a price
 * correction, say) without a code change, which is the entire point of
 * naming a price at all. `scripts/configure-accounts.mjs` (apply) keeps the
 * live Vibld Stripe account's five prices at `PRICE_USD_CENTS` below, which
 * matches docs/decisions.md L36/L38 (amended by D155, D156):
 * Build $19/mo or $190/yr, Ship $49/mo or $490/yr, Top-up $10 one-time,
 * and the Event pass $49 one-time (D297, D298).
 */
export const PRICE_LOOKUP_KEYS = {
  buildMonthly: 'vibld_build_monthly',
  buildAnnual: 'vibld_build_annual',
  shipMonthly: 'vibld_ship_monthly',
  shipAnnual: 'vibld_ship_annual',
  topup: 'vibld_topup',
  eventPass: 'vibld_event_pass',
} as const;

/**
 * What each of those prices charges, in US cents, keyed exactly as
 * `PRICE_LOOKUP_KEYS` is.
 *
 * Nothing in this Worker charges from these: Stripe does, from the price the
 * lookup key names, and a checkout never trusts an amount written here. They
 * exist so the one other place that has to state them, the pricing page on
 * vibld.com (`apps/marketing/app/plans.ts`), reads them from beside the keys
 * rather than from a second copy. A test there pins every figure to
 * docs/decisions.md L36/L38, so a change here without a decision fails, and
 * so does a decision nobody carried into Stripe and this file.
 */
export const PRICE_USD_CENTS = {
  buildMonthly: 1900,
  buildAnnual: 19000,
  shipMonthly: 4900,
  shipAnnual: 49000,
  topup: 1000,
  eventPass: 4900,
} as const satisfies Record<keyof typeof PRICE_LOOKUP_KEYS, number>;

/**
 * The coupon offered to somebody cancelling a monthly plan: 50% off one
 * month, once (Chris, 2026-09-28). `scripts/configure-accounts.mjs` creates
 * it in Stripe under this id, and a test there pins the two together.
 *
 * The coupon itself applies to any product. Stripe keeps each tier's monthly
 * and annual prices on one product, so a coupon cannot be limited to the
 * monthly price by product, and a percentage off an annual invoice would be
 * half a year's fee rather than half a month's. What keeps it to monthly
 * subscribers is that the only place it is offered is vibld's own cancel
 * flow (`billing-checkout.ts`'s `createCancelSession`), which offers it only
 * for a price `isMonthlyPlanPrice` accepts. The Billing Portal's own
 * retention setting stays empty, because it cannot tell the two apart.
 */
export const RETENTION_COUPON_ID = 'vibld-retention-50-1mo';

/**
 * The price metadata key that remembers which lookup key a price was sold
 * under. A Stripe price's amount cannot change, so a new amount is a new
 * price that takes the lookup key over (`transfer_lookup_key`), and the old
 * price, which existing subscriptions stay on, is left with none.
 * `scripts/configure-accounts.mjs` stamps this on every plan price, old and
 * new, so those subscriptions keep their tier; a test there pins the name.
 */
export const PLAN_KEY_METADATA = 'vibld_lookup_key';

/**
 * Which of `PRICE_LOOKUP_KEYS` a price was sold under: its lookup key, or,
 * once that has moved to a newer price, the one stamped in its metadata.
 */
export function planKeyOf(price: {
  lookup_key: string | null;
  metadata?: Record<string, string> | null;
}): string | null {
  return price.lookup_key ?? price.metadata?.[PLAN_KEY_METADATA] ?? null;
}

const MONTHLY_PLAN_LOOKUP_KEYS: readonly string[] = [
  PRICE_LOOKUP_KEYS.buildMonthly,
  PRICE_LOOKUP_KEYS.shipMonthly,
];

/**
 * Whether a subscribed price is one of the monthly plans, and so one the
 * retention coupon may be offered against.
 *
 * Both tests, not either. The lookup key says which plan was sold, and the
 * interval says what the price actually bills: a key reused on a price with
 * a different interval (a correction made in the Dashboard, say) must not
 * turn a year's invoice into one the coupon halves.
 */
export function isMonthlyPlanPrice(price: {
  lookup_key: string | null;
  metadata?: Record<string, string> | null;
  recurring: { interval: string } | null;
}): boolean {
  const key = planKeyOf(price);
  return (
    price.recurring?.interval === 'month' &&
    key !== null &&
    MONTHLY_PLAN_LOOKUP_KEYS.includes(key)
  );
}

const TIER_LOOKUP_KEYS: Record<string, Tier> = {
  [PRICE_LOOKUP_KEYS.buildMonthly]: 'build',
  [PRICE_LOOKUP_KEYS.buildAnnual]: 'build',
  [PRICE_LOOKUP_KEYS.shipMonthly]: 'ship',
  [PRICE_LOOKUP_KEYS.shipAnnual]: 'ship',
};

/**
 * Which tier a subscribed price belongs to, from the price's own
 * `lookup_key` -- never from its id, which is free to change, and never
 * from its amount, which would silently misclassify a corrected price.
 * `undefined` for a price this deployment does not recognise (the top-up
 * price, or anything created outside `PRICE_LOOKUP_KEYS`) rather than a
 * guess: a subscription record with no tier is a bug to notice, not paper
 * over.
 */
export function tierForLookupKey(lookupKey: string | null): Tier | undefined {
  return lookupKey ? TIER_LOOKUP_KEYS[lookupKey] : undefined;
}

export type PurchaseOption =
  | {
      kind: 'subscription';
      tier: 'build' | 'ship';
      interval: 'monthly' | 'annual';
    }
  | { kind: 'topup' }
  /** An Event pass for one of the buyer's projects (D297). */
  | { kind: 'event-pass'; projectId: string };

/** The lookup_key for a chosen purchase -- the one place this mapping lives. */
export function lookupKeyFor(option: PurchaseOption): string {
  if (option.kind === 'topup') return PRICE_LOOKUP_KEYS.topup;
  if (option.kind === 'event-pass') return PRICE_LOOKUP_KEYS.eventPass;
  const key =
    `${option.tier}${option.interval === 'annual' ? 'Annual' : 'Monthly'}` as
      'buildMonthly' | 'buildAnnual' | 'shipMonthly' | 'shipAnnual';
  return PRICE_LOOKUP_KEYS[key];
}

/** L36's top-up (D155): $10 for $8 of included model spend, expiring in 12 months. */
export const TOPUP_CREDIT_USD_CENTS = 800;

/**
 * Stamped on the Checkout Session and the SetupIntent that save a card for
 * the welcome credit (`billing-checkout.ts`), and read back by the webhook
 * (`billing-events.ts`). A card saved any other way, through the Billing
 * Portal say, carries no such mark and pays nothing: the credit is for the
 * flow that offered it, not for every card that reaches Stripe.
 *
 * Stripe metadata can be written only with this deployment's secret key, so
 * the mark is ours to trust in a way a browser-supplied value never is.
 */
export const PURPOSE_METADATA_KEY = 'vibld_purpose';
export const SIGNUP_CARD_PURPOSE = 'signup_credit';

/**
 * Stamped on a PaymentIntent auto-reload makes (D166), beside the attempt it
 * settles, so the webhook credits that charge and no other.
 */
export const AUTO_RELOAD_PURPOSE = 'auto_reload';
export const AUTO_RELOAD_ATTEMPT_METADATA_KEY = 'vibld_auto_reload_attempt';

/**
 * Stamped on a subscription auto-subscribe starts (D167), beside the attempt
 * it settles, so the webhook and a check asking again recognize it.
 */
export const AUTO_SUBSCRIBE_PURPOSE = 'auto_subscribe';
export const AUTO_SUBSCRIBE_ATTEMPT_METADATA_KEY =
  'vibld_auto_subscribe_attempt';
