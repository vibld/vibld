import type Stripe from 'stripe';
import { resolvePrincipal } from './principal.ts';
import type { Principal } from './principal.ts';
import { BILLABLE_STATUSES, BillingStore } from './billing-store.ts';
import {
  applyStripeEvent,
  invoicePaymentIds,
  ownerOfSubscription,
  stripeCollectedUsdCents,
  subscriptionOfInvoice,
  subscriptionRecordFrom,
} from './billing-events.ts';
import { clawBackReferral, payReferralIfEarned } from './referral-payout.ts';
import { ReferralStore } from './referral-store.ts';
import {
  createCancelSession,
  createCardSetupSession,
  AutoSubscribeInFlightError,
  createCheckoutSession,
  createPortalSession,
} from './billing-checkout.ts';
import { createStripeClient, stripeConfigured } from './stripe-client.ts';
import type { PurchaseOption } from './stripe-client.ts';
import { signupCreditCents, signupCreditStatus } from './signup-credit.ts';
import type { SignupCreditEnv } from './signup-credit.ts';
import type {
  CancelSubscription,
  ClawbackDeps,
  ResolveInvoiceOfPayment,
  ResolveSetupIntent,
} from './billing-events.ts';
import type { ClawbackRecord } from './billing-store.ts';
import {
  AUTO_RELOAD_DEFAULT_CAP_USD_CENTS,
  resolveReusableCard,
  validAutoReloadCap,
} from './auto-reload.ts';
import type { AutoReloadOutcome } from './auto-reload.ts';
import { SUSPENDED_MESSAGE } from './spendable.ts';
import { EventPassStore } from './event-pass.ts';
import { topupKeyFor } from './reserve.ts';
import type { UserBudget } from './budget.ts';

/**
 * The Worker-facing half of Stripe billing (docs/decisions.md L12-L15):
 * four HTTP handlers wired into `index.ts`'s router, plus the nightly
 * reconcile the scheduled export calls. Every real decision -- which price a
 * purchase maps to, how a webhook becomes a mirror row -- lives in
 * `stripe-client.ts`/`billing-checkout.ts`/`billing-events.ts`; this file
 * only authenticates, validates a request body, and shapes the response.
 */

export interface BillingEnv {
  CLERK_FRONTEND_API_URL?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  DB?: D1Database;
  /**
   * The spend ledger, read only for how much top-up credit an account has
   * spent: a refund removes at most what is left (`ClawbackDeps`). Absent,
   * a refunded top-up parks rather than guessing.
   */
  USER_BUDGET?: DurableObjectNamespace<Pick<UserBudget, 'usageFor'>>;
}

export function billingConfigured(env: BillingEnv): boolean {
  return Boolean(stripeConfigured(env) && env.STRIPE_WEBHOOK_SECRET && env.DB);
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function parsePurchaseOption(
  body: unknown,
): PurchaseOption | { error: string } {
  if (typeof body !== 'object' || body === null)
    return { error: 'Body must be a JSON object.' };
  const { tier, interval, topup, eventPass } = body as {
    tier?: unknown;
    interval?: unknown;
    topup?: unknown;
    eventPass?: unknown;
  };

  if (topup === true) return { kind: 'topup' };
  if (eventPass !== undefined) {
    const projectId =
      typeof eventPass === 'object' && eventPass !== null
        ? (eventPass as { projectId?: unknown }).projectId
        : undefined;
    if (typeof projectId !== 'string' || projectId.length === 0) {
      return { error: '"eventPass.projectId" is required.' };
    }
    return { kind: 'event-pass', projectId };
  }

  if (tier !== 'build' && tier !== 'ship') {
    return {
      error: '"tier" must be "build" or "ship" (or set "topup": true).',
    };
  }
  if (interval !== 'monthly' && interval !== 'annual') {
    return { error: '"interval" must be "monthly" or "annual".' };
  }
  return { kind: 'subscription', tier, interval };
}

/**
 * POST { tier, interval }, { topup: true } or { eventPass: { projectId } }
 * -> { url } to redirect the
 * browser to. Authenticated the same way `/api/plan` is (ADR-0006): this
 * Worker verifies the caller's own Clerk session, never trusts a userId the
 * browser could supply itself.
 */
export async function handleBillingCheckout(
  request: Request,
  env: BillingEnv,
  selfOrigin: string,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!billingConfigured(env)) {
    return json(
      { error: 'Billing is not configured for this deployment.' },
      503,
    );
  }

  const resolved = await resolvePrincipal(request, env);
  if (resolved.denied) return resolved.denied;
  const { principal } = resolved;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be valid JSON.' }, 400);
  }

  const option = parsePurchaseOption(body);
  if ('error' in option) return json({ error: option.error }, 400);
  // A pass is for one of the buyer's own projects, which they can see:
  // anything else answers as a project that does not exist.
  if (
    option.kind === 'event-pass' &&
    !(await new EventPassStore(env.DB!).owns(
      principal.userId,
      option.projectId,
    ))
  ) {
    return json({ error: 'Not found.' }, 404);
  }

  try {
    const stripe = createStripeClient(env);
    const store = new BillingStore(env.DB!);
    const url = await createCheckoutSession(
      stripe,
      store,
      principal.userId,
      option,
      {
        successUrl: `${selfOrigin}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${selfOrigin}/billing/cancelled`,
      },
    );
    return json({ url });
  } catch (error) {
    if (error instanceof AutoSubscribeInFlightError) {
      return json(
        {
          error:
            'Auto-subscribe is starting the Build plan for this account. Check back in a few minutes.',
          autoSubscribing: true,
        },
        409,
      );
    }
    console.error('failed to create checkout session', error);
    return json({ error: 'Could not start checkout. Try again shortly.' }, 502);
  }
}

/**
 * The one way this deployment reads a SetupIntent: with its PaymentMethod
 * expanded, since the card's fingerprint is the whole reason for asking.
 * Shared by the webhook and the nightly replay, so the two cannot read the
 * same saved card differently.
 */
export function readSetupIntent(stripe: Stripe): ResolveSetupIntent {
  return (setupIntentId) =>
    stripe.setupIntents.retrieve(setupIntentId, {
      expand: ['payment_method'],
    });
}

/**
 * The invoice a payment intent paid, read the one way the current Stripe
 * API allows: its invoice payments, with the invoice expanded so its
 * subscription comes back in the same request.
 */
export function readInvoiceOfPayment(stripe: Stripe): ResolveInvoiceOfPayment {
  return async (paymentIntentId) => {
    const page = await stripe.invoicePayments.list({
      payment: { type: 'payment_intent', payment_intent: paymentIntentId },
      limit: 1,
      expand: ['data.invoice'],
    });
    const invoice = page.data[0]?.invoice;
    if (!invoice) return null;
    if (typeof invoice === 'string') {
      return { invoiceId: invoice, subscriptionId: null };
    }
    if (!invoice.id) return null;
    return {
      invoiceId: invoice.id,
      subscriptionId:
        'deleted' in invoice ? null : subscriptionOfInvoice(invoice),
    };
  };
}

/**
 * End a subscription now, the way account deletion does: no final invoice
 * and no proration. Asked of Stripe first, so a subscription already over
 * is reported rather than cancelled twice, which Stripe refuses.
 */
export function cancelSubscriptionNow(stripe: Stripe): CancelSubscription {
  return async (stripeSubscriptionId) => {
    const current = await stripe.subscriptions.retrieve(stripeSubscriptionId);
    if (!BILLABLE_STATUSES.includes(current.status)) return 'already-ended';
    await stripe.subscriptions.cancel(stripeSubscriptionId, {
      invoice_now: false,
      prorate: false,
    });
    return 'cancelled';
  };
}

/**
 * Everything a reversal needs to remove what the payment bought, from one
 * Stripe client and the spend ledger. Shared by the webhook and the nightly
 * pass, so the two cannot remove different things for the same refund.
 */
export function clawbackDepsFor(
  stripe: Stripe,
  ledger: BillingEnv['USER_BUDGET'],
): ClawbackDeps {
  return {
    cancelSubscription: cancelSubscriptionNow(stripe),
    resolveInvoice: readInvoiceOfPayment(stripe),
    ...(ledger
      ? {
          creditSpentMicroUsd: async (userId: string) =>
            (await ledger.getByName(topupKeyFor(userId)).usageFor('lifetime'))
              .spentMicroUsd,
        }
      : {}),
  };
}

/**
 * POST -> { url } for a Stripe-hosted page that saves a card and charges
 * nothing, which is what the welcome credit waits for (Chris, 2026-09-27),
 * and what the Free plan's monthly allowance waits for (D159).
 *
 * Refused unless saving a card would give the caller something: the
 * welcome credit it is offered, or the monthly allowance, which an account
 * without a card on file does not yet have. Refusing here is so nobody is
 * sent to enter a card for nothing.
 */
export async function handleBillingCard(
  request: Request,
  env: BillingEnv & SignupCreditEnv,
  selfOrigin: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!billingConfigured(env)) {
    return json(
      { error: 'Billing is not configured for this deployment.' },
      503,
    );
  }

  const resolved = await resolvePrincipal(request, env);
  if (resolved.denied) return resolved.denied;
  const { principal } = resolved;

  const store = new BillingStore(env.DB!);
  // A card for auto-reload (D166) is asked for by an account that may
  // already count as having one: a top-up bought through Checkout counts
  // (`freeCardOf`) and saves nothing Stripe can charge again. Saving another
  // card grants nothing a second time, since every grant is once per card.
  const forAutoReload =
    ((await request.json().catch(() => null)) as { purpose?: unknown } | null)
      ?.purpose === 'auto-reload';
  const offer = await signupCreditStatus(store, principal, env, fetchImpl);
  if (
    !forAutoReload &&
    offer.state !== 'needs-card' &&
    (await store.freeCardOf(principal.userId)).onFile
  ) {
    return json(
      {
        error:
          offer.state === 'granted'
            ? 'This account already has its welcome credit and a card on file.'
            : 'This account already has a card on file.',
      },
      409,
    );
  }

  try {
    const url = await createCardSetupSession(
      createStripeClient(env),
      store,
      principal.userId,
      {
        successUrl: `${selfOrigin}/billing/card-added`,
        cancelUrl: `${selfOrigin}/billing/cancelled`,
      },
    );
    return json({ url });
  } catch (error) {
    console.error('failed to create card setup session', error);
    return json(
      { error: 'Could not open the card form. Try again shortly.' },
      502,
    );
  }
}

/**
 * POST { enabled, monthlyCapUsdCents? } -> the account's auto-reload
 * settings (D166).
 *
 * Turning it on finds the card it will charge, and refuses with `needsCard`
 * when Stripe holds none that can be charged without the person there. When
 * the account is already below the threshold, the first reload is asked for
 * at once (`reloadNow`): turning it on while out of credit is asking for it.
 */
export async function handleBillingAutoReload(
  request: Request,
  env: BillingEnv,
  reloadNow?: (userId: string) => Promise<AutoReloadOutcome>,
  client?: Pick<Stripe, 'customers'>,
  /**
   * The access decision for turning it on, which the route table leaves to
   * this handler (access-gate.ts): a refusal, or undefined when admitted.
   */
  gate?: (principal: Principal) => Promise<Response | undefined>,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!billingConfigured(env)) {
    return json(
      { error: 'Billing is not configured for this deployment.' },
      503,
    );
  }
  const resolved = await resolvePrincipal(request, env);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;

  const body = (await request.json().catch(() => null)) as {
    enabled?: unknown;
    monthlyCapUsdCents?: unknown;
  } | null;
  if (typeof body?.enabled !== 'boolean') {
    return json({ error: 'enabled must be true or false.' }, 400);
  }
  const cap = body.monthlyCapUsdCents ?? AUTO_RELOAD_DEFAULT_CAP_USD_CENTS;
  if (!validAutoReloadCap(cap)) {
    return json(
      {
        error:
          'monthlyCapUsdCents must be a whole number of $10 top-ups, from $10 to $100.',
      },
      400,
    );
  }

  const store = new BillingStore(env.DB!);
  if (!body.enabled) {
    await store.saveAutoReloadSettings(userId, {
      enabled: false,
      monthlyCapUsdCents: cap,
    });
    return json({ enabled: false, monthlyCapUsdCents: cap });
  }
  const refused = await gate?.(resolved.principal);
  if (refused) return refused;
  if (await store.isSuspended(userId)) {
    return json({ error: SUSPENDED_MESSAGE }, 403);
  }
  const customer = await store.findCustomerId(userId);
  let card: Awaited<ReturnType<typeof resolveReusableCard>>;
  try {
    card = customer
      ? await resolveReusableCard(client ?? createStripeClient(env), customer)
      : undefined;
  } catch (error) {
    console.error('could not read saved cards for auto-reload', error);
    return json(
      { error: 'Could not read your saved card. Try again shortly.' },
      502,
    );
  }
  if (!card) {
    return json(
      {
        error:
          'Add a card first: auto-reload charges a card saved to this account.',
        needsCard: true,
      },
      409,
    );
  }
  await store.saveAutoReloadSettings(userId, {
    enabled: true,
    monthlyCapUsdCents: cap,
    card,
  });
  let reload: AutoReloadOutcome | undefined;
  if (reloadNow) {
    reload = await reloadNow(userId).catch((error: unknown) => {
      console.error('auto-reload on enable failed', error);
      return undefined;
    });
  }
  return json({
    enabled: (await store.autoReloadSettings(userId))?.enabled ?? false,
    monthlyCapUsdCents: cap,
    card: { brand: card.brand, last4: card.last4 },
    ...(reload ? { reload } : {}),
  });
}

/**
 * POST { enabled } -> the account's auto-subscribe setting (D167).
 *
 * Offered on Free only: an account on a plan already has what this would
 * start. Turning it on finds the card the plan will start on, and refuses
 * with `needsCard` when Stripe holds none that can be charged without the
 * person there. When the account is already out, the plan is started at
 * once (`subscribeNow`): turning it on while out is asking for it.
 */
export async function handleBillingAutoSubscribe(
  request: Request,
  env: BillingEnv,
  subscribeNow?: (userId: string) => Promise<unknown>,
  client?: Pick<Stripe, 'customers'>,
  /**
   * The access decision for turning it on, which the route table leaves to
   * this handler (access-gate.ts): a refusal, or undefined when admitted.
   */
  gate?: (principal: Principal) => Promise<Response | undefined>,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!billingConfigured(env)) {
    return json(
      { error: 'Billing is not configured for this deployment.' },
      503,
    );
  }
  const resolved = await resolvePrincipal(request, env);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;

  const body = (await request.json().catch(() => null)) as {
    enabled?: unknown;
  } | null;
  if (typeof body?.enabled !== 'boolean') {
    return json({ error: 'enabled must be true or false.' }, 400);
  }

  const store = new BillingStore(env.DB!);
  if (!body.enabled) {
    await store.saveAutoSubscribeSettings(userId, { enabled: false });
    return json({ enabled: false });
  }
  const refused = await gate?.(resolved.principal);
  if (refused) return refused;
  if (await store.isSuspended(userId)) {
    return json({ error: SUSPENDED_MESSAGE }, 403);
  }
  // On Free as the claim sees it: a past_due or paused subscription, which
  // grants nothing, still counts as a plan, and the switch could never act.
  if (!(await store.onFree(userId))) {
    return json(
      { error: 'This account is already on a plan.', alreadySubscribed: true },
      409,
    );
  }
  const alreadyUsed = () =>
    json(
      {
        error:
          'Auto-subscribe has already started a plan for this account, and it does that only once.',
        alreadyUsed: true,
      },
      409,
    );
  if ((await store.autoSubscribeSettings(userId))?.used) return alreadyUsed();
  const customer = await store.findCustomerId(userId);
  let card: Awaited<ReturnType<typeof resolveReusableCard>>;
  try {
    card = customer
      ? await resolveReusableCard(client ?? createStripeClient(env), customer)
      : undefined;
  } catch (error) {
    console.error('could not read saved cards for auto-subscribe', error);
    return json(
      { error: 'Could not read your saved card. Try again shortly.' },
      502,
    );
  }
  if (!card) {
    return json(
      {
        error:
          'Add a card first: auto-subscribe starts the plan on a card saved to this account.',
        needsCard: true,
      },
      409,
    );
  }
  // Asked again in the write itself: a plan started while the card was
  // being read leaves it off.
  if (
    !(await store.saveAutoSubscribeSettings(userId, { enabled: true, card }))
  ) {
    return alreadyUsed();
  }
  if (subscribeNow) {
    await subscribeNow(userId).catch((error: unknown) => {
      console.error('auto-subscribe on enable failed', error);
    });
  }
  const settings = await store.autoSubscribeSettings(userId);
  return json({
    enabled: settings?.enabled ?? false,
    card: { brand: card.brand, last4: card.last4 },
    disabledReason: settings?.disabledReason ?? null,
  });
}

/** POST -> { url } for the Stripe-hosted Billing Portal (L12). */
export async function handleBillingPortal(
  request: Request,
  env: BillingEnv,
  selfOrigin: string,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!billingConfigured(env)) {
    return json(
      { error: 'Billing is not configured for this deployment.' },
      503,
    );
  }

  const resolved = await resolvePrincipal(request, env);
  if (resolved.denied) return resolved.denied;
  const { principal } = resolved;

  try {
    const stripe = createStripeClient(env);
    const store = new BillingStore(env.DB!);
    const url = await createPortalSession(
      stripe,
      store,
      principal.userId,
      `${selfOrigin}/`,
    );
    return json({ url });
  } catch (error) {
    console.error('failed to create billing portal session', error);
    return json(
      { error: 'Could not open the billing portal. Try again shortly.' },
      502,
    );
  }
}

/**
 * POST -> { url } for the Stripe-hosted page that cancels this account's
 * subscription, carrying the retention offer when the plan is monthly
 * (`createCancelSession`). Authenticated, answered and failed the way the
 * portal above is, and open to the same callers for the same reason
 * (`access-gate.ts`).
 */
export async function handleBillingCancel(
  request: Request,
  env: BillingEnv,
  selfOrigin: string,
  /**
   * Injectable so a test can put a request through the real handler without
   * a network, the same seam `handleStripeWebhook` has. Production always
   * takes the default.
   */
  client?: Stripe,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!billingConfigured(env)) {
    return json(
      { error: 'Billing is not configured for this deployment.' },
      503,
    );
  }

  const resolved = await resolvePrincipal(request, env);
  if (resolved.denied) return resolved.denied;
  const { principal } = resolved;

  try {
    const stripe = client ?? createStripeClient(env);
    const store = new BillingStore(env.DB!);
    const url = await createCancelSession(
      stripe,
      store,
      principal.userId,
      `${selfOrigin}/`,
    );
    return json({ url });
  } catch (error) {
    console.error('failed to create billing cancel session', error);
    return json(
      { error: 'Could not open the cancellation page. Try again shortly.' },
      502,
    );
  }
}

/**
 * Stripe's own POST, not a browser's: no Clerk session exists to check, so
 * the `Stripe-Signature` header is the entire authentication (L30) -- the
 * raw body is read and verified before anything about it is parsed or
 * trusted, exactly the order L30 requires.
 */
export async function handleStripeWebhook(
  request: Request,
  env: BillingEnv & SignupCreditEnv,
  /**
   * Injectable so a test can put a signed event through the real
   * verification and answer the one lookup a saved card needs, without a
   * network. Production always takes the default.
   */
  client?: Stripe,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!billingConfigured(env)) {
    return json(
      { error: 'Billing is not configured for this deployment.' },
      503,
    );
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature)
    return json({ error: 'Missing Stripe-Signature header.' }, 400);

  const rawBody = await request.text();
  const stripe = client ?? createStripeClient(env);
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch (error) {
    // Never echo the failure detail: it would tell a forger which part of
    // their forged signature was wrong.
    console.error('stripe webhook signature verification failed', error);
    return json({ error: 'Invalid signature.' }, 400);
  }

  const store = new BillingStore(env.DB!);
  // Checked before applying, not after: Stripe redelivers, and the same
  // event applied twice must be a no-op, not a second write.
  if (await store.wasEventProcessed(event.id)) {
    return json({ received: true });
  }

  try {
    // The referral payout rides the same delivery that records the money,
    // because "their first purchase cleared" is exactly what this event
    // means and there is no second moment that knows it. A payout failure
    // therefore fails the delivery, on purpose: `markEventProcessed` below
    // runs only when the whole of this succeeded, so swallowing the failure
    // here would mark the event done and lose a payout that was owed. The
    // retry Stripe then makes re-runs an idempotent path.
    const referrals = new ReferralStore(env.DB!);
    const deps = { referrals, billing: store };
    const outcome = await applyStripeEvent(
      store,
      event,
      (userId, fundedBy) =>
        payReferralIfEarned(deps, userId, fundedBy).then(() => undefined),
      // A reversal rides its own delivery on the same terms, and fails it
      // the same way. The reward was funded by a payment that has gone
      // back out, so a clawback that is swallowed here leaves credit this
      // deployment is paying for with an event marked done and nothing to
      // come back to it. `clawBackReferral` is idempotent, so the retry
      // Stripe makes writes the same rows once.
      (userId, reason, refundedIds) =>
        clawBackReferral(deps, userId, reason, refundedIds).then(
          () => undefined,
        ),
      // A dispute names its charge by id, and the customer is only on the
      // charge. One request, on the rarest event type this deployment
      // handles.
      (chargeId) => stripe.charges.retrieve(chargeId),
      // A saved card is known only by its fingerprint, which is on the
      // PaymentMethod and on neither event that reports the card.
      readSetupIntent(stripe),
      // What a refunded or disputed payment bought comes off with it, on the
      // same terms as the referral above: a clawback that cannot finish
      // answers `unresolved`, so this delivery fails and Stripe retries it.
      clawbackDepsFor(stripe, env.USER_BUDGET),
      // Asked here rather than trusted from the offer row: a card form opened
      // while the welcome credit was offered can be submitted after it was
      // switched off (D163).
      signupCreditCents(env) > 0,
    );

    // `unresolved` means the handler wrote nothing, so the event is not
    // done. Marking it processed on a normal return is how it is lost for
    // good: the replay skips a processed event, so nothing ever revisits it.
    //
    // A 5xx is what makes Stripe try again, which is the only retry a
    // webhook has. Thrown rather than returned so the one handler below
    // covers both this and an unexpected D1 failure, and so
    // `markEventProcessed` stays unreachable for anything that did not
    // finish.
    if (outcome === 'unresolved') {
      throw new Error(`stripe event ${event.id} could not be applied yet`);
    }
  } catch (error) {
    // A 5xx here makes Stripe retry, which is what an unexpected D1/R2
    // failure should do -- succeeding despite a write that never happened
    // would let this event age out of Stripe's own retry window unmirrored.
    console.error('failed to apply stripe webhook event', event.type, error);
    return json({ error: 'Could not process this event.' }, 500);
  }

  await store.markEventProcessed(event.id, event.type);
  return json({ received: true });
}

/**
 * The one reconcile walk this deployment runs, named so a second one is a
 * new row rather than a schema change (0017_reconcile_cursor.sql).
 */
const RECONCILE_WALK = 'subscriptions';

/**
 * Re-read every mirrored subscription from Stripe and correct drift (L13).
 * Called from `index.ts`'s `scheduled` export, on a nightly Cron Trigger.
 * Stripe, not this deployment's own copy, is authoritative -- a subscription
 * Stripe no longer recognises is left alone rather than deleted, matching
 * L32's general preference for keeping a record over erasing one silently.
 */
export async function reconcileSubscriptions(
  stripe: Stripe,
  store: BillingStore,
  /**
   * Called for every subscription Stripe has actually taken money for, so a
   * payout whose webhook never arrived at all is still made. The webhook is
   * the fast path; this is the one that does not depend on a delivery having
   * happened, which is why it reads the invoices back from Stripe rather
   * than trusting anything mirrored locally. It is idempotent, so calling it
   * nightly costs one read each and changes nothing for the ones already
   * paid.
   */
  onClearedPayment?: (userId: string) => Promise<void>,
  /**
   * How many subscriptions this run may check (internal PR 47).
   *
   * It used to check all of them, every night, with nothing bounding it.
   * The three phases before this one in the same invocation share one D1
   * allowance and this one took whatever was left; past about a hundred
   * subscriptions D1 throws, `scheduled` catches the throw and logs it, and
   * the reconcile quietly stops happening.
   *
   * The bound is only safe because of the cursor below. A bound on its own
   * is the failure `0009_event_replay.sql` was written from: it turns "never
   * finishes" into "stops early and reports success", and everything past it
   * is never reached on any night.
   */
  limit = Number.POSITIVE_INFINITY,
): Promise<{
  checked: number;
  corrected: number;
  failed: number;
  discovered: number;
  /** Subscriptions this run did not reach. The next one starts there. */
  remaining: number;
}> {
  const found = await discoverSubscriptionIds(stripe, store);
  let corrected = 0;
  let failed = 0;

  // A discovery that stopped early is a reconcile that cannot have covered
  // everything, so it is counted as a failure rather than reported as a
  // clean run over a short list. The subscriptions it did find are still
  // worth checking, which is why this does not throw.
  if (found.truncated) {
    console.error('reconcile: subscription discovery stopped early');
    failed += 1;
  }

  /*
   * One stable order, so "after this id" means the same thing on every run.
   * `discoverSubscriptionIds` merges the mirror with Stripe's own list, and
   * neither order is stable across nights: the mirror's is whatever D1
   * returns and Stripe's is newest-first, which shifts every time somebody
   * subscribes. Sorting makes the walk a walk rather than a re-shuffle.
   */
  const all = [...found.ids].sort();
  const { afterId: after, attempted: retried } =
    await store.reconcileCursor(RECONCILE_WALK);
  // The first id past where the last run stopped. An id that has since
  // disappeared costs nothing: the search is for the next one above it.
  const start = after === undefined ? 0 : all.findIndex((id) => id > after);
  const from = start === -1 ? all.length : start;
  const ids = Number.isFinite(limit)
    ? all.slice(from, from + limit)
    : all.slice(from);
  const reachedEnd = from + ids.length >= all.length;

  /**
   * Where the earliest subscription that threw sits in this slice, if any.
   *
   * A failure used to be walked straight past: the cursor advanced over the
   * whole slice whatever happened inside it, so the subscription was not
   * looked at again until the walk lapped (0019_reconcile_attempted.sql).
   */
  let firstFailed = -1;
  /**
   * The earliest failure this run is seeing for the first time.
   *
   * "First time" is settled by membership of the set that *failed* on the
   * parked run (0019_reconcile_attempted.sql), because that is what "has
   * had its retry" means. A subscription that succeeded last night and
   * throws tonight is failing for the first time and is owed one, so
   * recording the whole slice would have counted it as spent.
   *
   * Three earlier answers, each wrong in its own way. A boolean could not
   * tell a retry from a first failure at all. A single id told them apart
   * for the earliest casualty only, so a second failure in the same slice
   * parked the cursor again and a slice of failures advanced one id a
   * night. A watermark fixed that and assumed the membership of a range,
   * which changes between runs: Stripe ids are random, so a subscription
   * created overnight can sort below the mark and be read as a retry it
   * never had.
   */
  let firstNewFailure = -1;
  /** Which subscriptions threw, which is what the next run has to know. */
  const failures: string[] = [];
  for (const [index, id] of ids.entries()) {
    try {
      const subscription = await stripe.subscriptions.retrieve(id);
      const current = await store.getSubscription(id);
      // The local row first, since it is the cheapest answer, then the
      // subscription's own metadata and the customer mapping. A subscription
      // discovered above has no local row by definition, so without the
      // fallback every discovered one would count as unresolvable.
      const record = subscriptionRecordFrom(
        subscription,
        current?.userId ?? (await ownerOfSubscription(store, subscription)),
      );
      if (!record) {
        console.error('reconcile: subscription no longer resolvable', id);
        failed += 1;
        continue;
      }
      if (
        !current ||
        current.status !== record.status ||
        current.priceId !== record.priceId ||
        current.tier !== record.tier ||
        current.currentPeriodEnd !== record.currentPeriodEnd ||
        current.cancelAtPeriodEnd !== record.cancelAtPeriodEnd
      ) {
        await store.upsertSubscription(record);
        corrected += 1;
      }
      // Deliberately not gated on `record.status`. The bug this recovers
      // from is a subscriber who paid and then cancelled: their status
      // reads `canceled` for ever, and reading status was exactly how the
      // sweep came to skip them. What they have is a recorded payment.
      //
      // The local answer first, and one Stripe question when it is no.
      //
      // Before this change the payout fired on `record.status === 'active'`,
      // which needed no webhook at all. Requiring a recorded payment is
      // right (an active subscription can be a trial or a full coupon and
      // have taken nothing) but on its own it would lose the case that
      // reading status got correct: a subscriber who really is paying and
      // whose `invoice.paid` was never delivered. That is a payout silently
      // never made, so it is not something to fix later.
      //
      // Walking their invoice history is what could not be made to work
      // inside a scheduled run, so this does not walk it. One request, the
      // most recent paid invoice, no pagination and no cursor, which is why
      // it has none of the stop-early-and-report-success behaviour that
      // shape kept producing. Its limit is honest: a subscriber whose
      // latest paid invoice is zero but who paid earlier is not recovered
      // here, and recovering them needs the history read this deliberately
      // does not do.
      const cleared =
        (await store.hasClearedPayment(record.userId)) ||
        (await recordLatestPaidInvoice(stripe, store, id, record.userId));
      if (cleared && onClearedPayment) {
        // Counted as a failure of this subscription's reconcile, not thrown:
        // a reward that cannot be paid tonight must not stop the remaining
        // subscriptions being corrected.
        try {
          await onClearedPayment(record.userId);
        } catch (error) {
          console.error('reconcile: referral payout failed', id, error);
          failed += 1;
        }
      }
    } catch (error) {
      console.error('reconcile: failed to check subscription', id, error);
      failed += 1;
      if (firstFailed === -1) firstFailed = index;
      failures.push(id);
      if (firstNewFailure === -1 && !retried.has(id)) {
        firstNewFailure = index;
      }
    }
  }

  /*
   * The cursor moves after the walk, not during it. A run that dies partway
   * re-reads the same slice tomorrow, which costs a repeat of idempotent
   * work; advancing per subscription would instead skip whatever was in
   * flight when it died, and a skipped subscription is one nothing revisits
   * until the next lap.
   *
   * Cleared at the end of the list rather than left pointing at the last id,
   * so the next run starts from the top. That is what makes this a lap: the
   * walk comes round to the beginning instead of stopping at the end.
   */
  /*
   * One retry, then past it (0019_reconcile_attempted.sql).
   *
   * A run that saw a subscription throw parks the cursor before it, so the
   * next run starts there rather than leaving a transient failure until the
   * walk laps. Holding indefinitely would be worse and the codebase has
   * already been bitten by it: a row that fails every night would hold the
   * front of the queue and starve every one behind it, which is what
   * `resumeStrandedPayouts` stamps each attempt to avoid. So the hold lasts
   * one night: a parked run records how far it got, and the next one walks
   * past everything at or below that watermark whatever happens inside it,
   * reporting the failures in `failed` and picking them up again on the
   * next lap.
   *
   * What is recorded is the whole slice rather than its first casualty, so
   * a slice with several failures retries all of them in one night instead
   * of parking once per failure and advancing one id a night.
   */
  /**
   * Failures from the parked run that this slice never got to.
   *
   * They are still owed their second attempt, so they stay recorded even
   * when this run is not parking for anything of its own.
   */
  const carried = [...retried].filter((id) => !ids.includes(id));
  /**
   * Failures this run is the first to see.
   *
   * A marker records that a subscription is owed a second attempt, so the
   * attempt is what spends it. Writing every failure back left the ones it
   * had just retried still marked, which is a marker that is never
   * consumed: the set only ever grew, carried run after run for every row
   * that fails permanently, and the bound this column was given
   * (0019_reconcile_attempted.sql) stopped being true. It also cost the
   * thing the marker exists for. A subscription still marked is one the
   * walk refuses to park for, so after its one retry it never got another
   * next-run attempt on any later lap, only the lap itself.
   */
  const unretried = failures.filter((id) => !retried.has(id));
  const holding = firstNewFailure !== -1;
  const resumeAt = holding
    ? // The id before the earliest new failure, so the next run re-reads it.
      // Falling back to the incoming cursor when it was first in the slice,
      // which leaves the walk exactly where it started.
      (ids[firstNewFailure - 1] ?? after)
    : reachedEnd
      ? undefined
      : ids.at(-1);
  await store.saveReconcileCursor(
    RECONCILE_WALK,
    resumeAt,
    // What newly failed, plus what the slice never reached. Everything
    // else has spent its marker.
    //
    // Failures rather than attempts, because the whole slice would count a
    // subscription that succeeded tonight as having spent a retry it never
    // needed, and walk past its first real failure tomorrow.
    //
    // And carried, because a slice is a window that other subscriptions can
    // push things out of. A failure recorded last night that this slice did
    // not reach has still not had its second attempt: dropping it makes its
    // next failure look like a first one, so the walk parks again and it
    // takes a third go while everything behind it waits. Named rather than
    // bounded for the same reason as before: a subscription created
    // overnight can sort anywhere, and a range would count it as retried
    // without it ever having been tried.
    [...carried, ...unretried],
  );

  return {
    checked: ids.length,
    corrected,
    failed,
    discovered: found.discovered,
    // What this run did not reach. A held cursor puts the failure and
    // everything after it back on the list rather than reporting it covered.
    remaining: holding
      ? all.length - (from + firstNewFailure)
      : all.length - (from + ids.length),
  };
}

/**
 * Record this subscription's most recent paid invoice, and say whether it
 * was a real charge.
 *
 * One Stripe request, `limit: 1`. No loop, no cursor, no page budget and
 * nothing persisted between runs, because every previous attempt to make
 * this delivery-independent walked history and every bound placed on that
 * walk turned "never finishes" into "stops early while reporting success".
 * A single request cannot do either.
 *
 * What it buys is the case that reading subscription status used to get
 * right: a subscriber who is genuinely paying and whose `invoice.paid`
 * never arrived. What it does not buy is a full audit. A subscriber whose
 * most recent paid invoice took nothing, a coupon month say, but who paid
 * before it, is not recovered here. That needs the history walk, and the
 * history walk needs a design rather than a few lines.
 */
async function recordLatestPaidInvoice(
  stripe: Stripe,
  store: BillingStore,
  subscriptionId: string,
  userId: string,
): Promise<boolean> {
  const page = await stripe.invoices.list({
    subscription: subscriptionId,
    status: 'paid',
    limit: 1,
  });

  const invoice = page.data[0];
  if (!invoice?.id) return false;

  const collected = stripeCollectedUsdCents(invoice);
  await store.recordPayment(
    invoice.id,
    userId,
    collected,
    invoice.status_transitions?.paid_at
      ? new Date(invoice.status_transitions.paid_at * 1000).toISOString()
      : new Date().toISOString(),
    // The same aliases the webhook path records, so a payment recovered by
    // the reconcile is as reversible as one that arrived by delivery.
    invoicePaymentIds(invoice),
    // Known here without reading the invoice: it was listed by subscription.
    subscriptionOfInvoice(invoice) ?? subscriptionId,
  );

  return collected > 0;
}

/**
 * Every subscription this reconcile should look at.
 *
 * The local mirror is not enough, and assuming it was is what this fixes. A
 * subscriber whose very first `customer.subscription.created` delivery was
 * missed has no row here at all, and a subscription-mode
 * `checkout.session.completed` only links the customer, so nothing else
 * writes one either. Iterating the mirror alone means that account is never
 * reconciled and its referral is never paid, which is the opposite of what a
 * missed-webhook recovery is for.
 *
 * Stripe is authoritative (L13), so this asks Stripe. Pagination is explicit
 * rather than using the SDK's auto-paging helper, because a reconcile that
 * silently stops after one page is a reconcile that covers the first hundred
 * subscribers.
 */
async function discoverSubscriptionIds(
  stripe: Stripe,
  store: BillingStore,
): Promise<{ ids: string[]; discovered: number; truncated: boolean }> {
  const mirrored = await store.listSubscriptionIds();
  const ids = new Set(mirrored);
  let discovered = 0;
  let startingAfter: string | undefined;

  for (;;) {
    const page = await stripe.subscriptions.list({
      limit: 100,
      status: 'all',
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    });
    for (const subscription of page.data) {
      if (!ids.has(subscription.id)) {
        ids.add(subscription.id);
        discovered += 1;
      }
    }
    // Stripe saying there is no more is the only clean end.
    if (!page.has_more) break;

    // Everything else is "there is more and I cannot reach it", which is
    // one condition with two shapes: a page with nothing to take a cursor
    // from, and a cursor identical to the one just used, which would
    // return this same page for ever.
    //
    // Both have to report it. Breaking out stops the spin; `truncated` is
    // what stops the stall being invisible. Returning a short list as
    // though it were the whole one means every night reads the same first
    // pages, stops at the same place, logs success, and every subscription
    // behind that page goes unreconciled with nothing anywhere saying so.
    const last = page.data[page.data.length - 1];
    if (!last || last.id === startingAfter) {
      return { ids: [...ids], discovered, truncated: true };
    }
    startingAfter = last.id;
  }

  return { ids: [...ids], discovered, truncated: false };
}

/**
 * What a parked event can say to a browser.
 *
 * Deliberately not the stored payload. `billing_unattributed_events.payload`
 * is the whole Stripe event, kept so the retry never depends on Stripe still
 * having it (0010_unattributed_events.sql), and an admin panel needs none of
 * that: it needs to know how much is stuck, how old it is, and enough per row
 * to recognise one. Shipping the payload would put a growing, unversioned
 * third-party object on a page, and every field Stripe adds to an event
 * would arrive in the browser without anybody deciding it should.
 *
 * So the fields are named one at a time. Anything Stripe sends that is not
 * on this list does not leave the Worker.
 */
export interface ParkedPayment {
  stripeEventId: string;
  type: string;
  /** Stripe's own creation second: when the money moved. */
  created: number;
  /** When this deployment took custody, which is what "ignored for N days" measures. */
  firstSeenAt: string;
  attempts: number;
  /** Present when the event carries one. Enough to find the payment in Stripe. */
  customerId?: string;
  amountCents?: number;
  currency?: string;
}

/** The two fields worth showing, dug out of whichever object the event carries. */
function moneyFrom(event: Stripe.Event): {
  customerId?: string;
  amountCents?: number;
  currency?: string;
} {
  const object = event.data?.object as
    | {
        customer?: unknown;
        amount_paid?: unknown;
        amount_total?: unknown;
        amount?: unknown;
        currency?: unknown;
      }
    | undefined;
  if (!object) return {};
  // Invoices carry `amount_paid`, Checkout sessions `amount_total`, charges
  // and refunds a bare `amount`. Taking the first that is a number rather
  // than switching on the event type, because the list of types that park is
  // whatever could not be attributed, not a fixed set.
  const amount = [object.amount_paid, object.amount_total, object.amount].find(
    (value) => typeof value === 'number',
  );
  return {
    ...(typeof object.customer === 'string'
      ? { customerId: object.customer }
      : {}),
    ...(typeof amount === 'number' ? { amountCents: amount } : {}),
    ...(typeof object.currency === 'string'
      ? { currency: object.currency }
      : {}),
  };
}

/** One parked row, reduced to what a person reading a queue needs. */
export function parkedPaymentOf(row: {
  stripeEventId: string;
  type: string;
  created: number;
  payload: string;
  attempts: number;
  firstSeenAt: string;
}): ParkedPayment {
  let money: ReturnType<typeof moneyFrom> = {};
  try {
    money = moneyFrom(JSON.parse(row.payload) as Stripe.Event);
  } catch {
    // A payload that will not parse is a row the retry cannot apply either.
    // It still belongs in the list: an operator seeing it is the only way it
    // gets noticed, and hiding it would make the count disagree with the rows.
  }
  return {
    stripeEventId: row.stripeEventId,
    type: row.type,
    created: row.created,
    firstSeenAt: row.firstSeenAt,
    attempts: row.attempts,
    ...money,
  };
}

/**
 * The parked queue, for an admin to look at (internal PR 46).
 *
 * Read-only on purpose. The nightly retry is what resolves these, and it
 * already runs; what was missing is anybody being able to see that it has
 * stopped resolving them. A route that could also attribute a payment by
 * hand is a route that credits money on an operator's say-so, which wants
 * its own confirmation and its own audit record, and is not this.
 *
 * Assumes the admin check already ran, like the other `/api/admin/*`
 * handlers in this repository.
 */
export async function handleUnattributedQueue(
  request: Request,
  env: BillingEnv,
): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Use GET.' }, 405);
  if (!env.DB) return json({ error: 'Billing is not configured here.' }, 503);
  const store = new BillingStore(env.DB);
  // The summary is counted in the database and the rows are a capped page of
  // it, so `parked` can exceed `events.length` and that is the honest answer
  // rather than a discrepancy: the panel says how many there are and shows
  // the ones most worth looking at.
  const summary = await store.unattributedSummary();
  const events = await store.listUnattributedEvents(50);
  return json({ ...summary, events: events.map(parkedPaymentOf) });
}

/**
 * One reversal as the admin panel shows it: what went back out, what was
 * removed for it, and whether it still has the account suspended.
 *
 * Named fields, for the reason `ParkedPayment` names its own: this is a page
 * an operator reads, and a row that grows a column should not reach it
 * without somebody deciding it should.
 */
export interface ClawbackView {
  cause: ClawbackRecord['cause'];
  kind: ClawbackRecord['kind'];
  stripeChargeId: string;
  /** The Checkout Session or Invoice the charge paid for. */
  stripeObjectId: string;
  reversedUsdCents: number;
  chargeUsdCents: number;
  creditRemovedUsdCents: number;
  creditShortfallUsdCents: number;
  stripeSubscriptionId: string | null;
  suspends: boolean;
  liftedAt: string | null;
  liftedByEmail: string | null;
  createdAt: string;
}

export function clawbackViewOf(record: ClawbackRecord): ClawbackView {
  return {
    cause: record.cause,
    kind: record.kind,
    stripeChargeId: record.stripeChargeId,
    stripeObjectId: record.stripeObjectId,
    reversedUsdCents: record.reversedUsdCents,
    chargeUsdCents: record.chargeUsdCents,
    creditRemovedUsdCents: record.creditRemovedUsdCents,
    creditShortfallUsdCents: record.creditShortfallUsdCents,
    stripeSubscriptionId: record.stripeSubscriptionId,
    suspends: record.suspends,
    liftedAt: record.liftedAt,
    liftedByEmail: record.liftedByEmail,
    createdAt: record.createdAt,
  };
}

/** Who an email belongs to, as the admin credit tool already asks Clerk. */
export type LookupUserId = (
  email: string,
) => Promise<{ ok: true; userId: string } | { ok: false; error: string }>;

/**
 * POST { email } -> lift the suspension a lost dispute put on an account.
 *
 * An operator's decision, made once the dispute is resolved with the
 * customer, so it is a deliberate request with its own record rather than
 * something the next payment does by itself: the row keeps who lifted it and
 * when (`BillingStore.liftSuspension`). Nothing that was removed comes back;
 * that is a credit grant or a new subscription, each with its own tool.
 *
 * Assumes the admin check already ran, like `handleUnattributedQueue`.
 */
export async function handleLiftSuspension(
  request: Request,
  env: BillingEnv,
  adminEmail: string,
  lookupUserId: LookupUserId,
): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (!env.DB) return json({ error: 'Billing is not configured here.' }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be valid JSON.' }, 400);
  }
  const email =
    typeof body === 'object' &&
    body !== null &&
    typeof (body as { email?: unknown }).email === 'string'
      ? (body as { email: string }).email.trim()
      : '';
  if (email === '') {
    return json({ error: 'A non-empty "email" is required.' }, 400);
  }

  const lookup = await lookupUserId(email);
  if (!lookup.ok) return json({ error: lookup.error }, 404);

  const lifted = await new BillingStore(env.DB).liftSuspension(
    lookup.userId,
    adminEmail,
  );
  // The row is the audit record; this line is for a live tail.
  console.log(
    JSON.stringify({
      event: 'billing.suspension_lifted',
      userId: lookup.userId,
      by: adminEmail,
      lifted,
    }),
  );
  return json({ ok: true, userId: lookup.userId, lifted });
}
