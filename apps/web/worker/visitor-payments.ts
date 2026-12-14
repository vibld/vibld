import {
  MAX_PAYMENT_ITEMS,
  applicationFeeCents,
  parseDollars,
  paymentAmountProblem,
  paymentLabelProblem,
  paymentNameProblem,
} from '@vibld/core';
import type { ProjectKey } from '@vibld/core';

import {
  PAY_ROUTE,
  PROJECT_PAYMENTS_ROUTE,
  payItemIdInPath,
  projectIdInPath,
  routeKeyFor,
} from './access-gate.ts';
import type { PrincipalDenied, PrincipalGranted } from './principal.ts';
import { checkRequestOrigin, isProjectId } from './request-guard.ts';

/**
 * Visitor payments on published sites (docs/decisions.md D282, D286,
 * D287), through Stripe Connect with vibld as the platform:
 *
 *     GET    /api/projects/:id/payments          the owner's Stripe account
 *                                                and the project's payments
 *     POST   /api/projects/:id/payments          set or replace one,
 *                                                `{ "name", "label",
 *                                                "amountCents" }`
 *     DELETE /api/projects/:id/payments?name=    remove one
 *     POST   /api/payments/connect               connect a Stripe account,
 *                                                or finish connecting it,
 *                                                `{ "projectId" }`
 *     GET    /api/pay/:id                        a visitor paying: on to
 *                                                Stripe Checkout
 *
 * The account is the owner's (D287): vibld creates it with Stripe's own
 * dashboard, Stripe's own pricing, Stripe collecting what it is owed and
 * Stripe holding any negative balance (the controller properties that were
 * once "Standard"), and Stripe's hosted onboarding collects everything
 * about the business. So no Connect fee falls on vibld, no business or bank
 * detail reaches vibld, and the account stays the owner's if they leave.
 *
 * A payment is a direct charge on that account, made by Checkout, so card
 * data never reaches vibld (L12) and the money never passes through it.
 * vibld's fee (D286) is an application fee on the charge, worked out when
 * the visitor starts paying, from the owner's plan at that moment: 1% on
 * Free and nothing on a paid plan. Because it is decided then rather than
 * stamped on a link, an owner who changes plan pays the new rate from
 * their next payment, with nothing to update.
 *
 * No Connect webhook: the one thing vibld keeps about the account, whether
 * it can take payments, is read from Stripe whenever the owner opens the
 * Payments tab, which is where they arrive back from onboarding. A visitor
 * who pays is the owner's customer, recorded in the owner's Stripe, and
 * vibld keeps no record of them.
 */

export interface PaymentsEnv {
  DB?: D1Database;
  /** Where published sites live (`index.ts`'s `PUBLISH_HOSTNAME`). */
  PUBLISH_HOSTNAME?: string;
}

/** The Stripe calls this file makes, so tests need no Stripe. */
export interface ConnectStripe {
  /** A new owner-controlled account; its id. */
  createAccount(userId: string): Promise<string>;
  /** Stripe's flags for an account, or `gone` once vibld can no longer reach it. */
  readAccount(
    accountId: string,
  ): Promise<{ chargesEnabled: boolean; detailsSubmitted: boolean } | 'gone'>;
  /** Where the owner goes to fill in, or finish, Stripe's onboarding. */
  onboardingLink(
    accountId: string,
    urls: { returnUrl: string; refreshUrl: string },
  ): Promise<string>;
  /** A Checkout Session on the account; its URL. */
  createCheckout(
    accountId: string,
    checkout: {
      label: string;
      amountCents: number;
      feeCents: number;
      successUrl: string;
      cancelUrl: string;
      metadata: Record<string, string>;
    },
  ): Promise<string>;
}

export interface PaymentsDeps {
  resolvePrincipal: (
    request: Request,
  ) => Promise<PrincipalDenied | PrincipalGranted>;
  /** Null where Stripe is not configured here. */
  stripe: ConnectStripe | null;
  /** Whether the account is on a paid plan, gift included (D286). */
  paidPlan: (userId: string) => Promise<boolean>;
  /** The per-address limit on visitors starting a payment. */
  allowVisitor?: (address: string) => Promise<boolean>;
  now?: () => Date;
  /** A new payment's id. */
  newItemId?: () => string;
}

export interface PaymentItemView {
  name: string;
  label: string;
  /** Null: the visitor chooses. */
  amountCents: number | null;
  /** The link the code reads as `name`. */
  url: string;
}

interface ItemRow {
  id: string;
  name: string;
  label: string;
  amount_cents: number | null;
}

interface AccountRow {
  stripe_account_id: string;
  charges_enabled: number;
  details_submitted: number;
}

const PAY_ITEM_ID = /^pay_[a-z0-9]{20}$/;

export function isPayItemId(id: unknown): id is string {
  return typeof id === 'string' && PAY_ITEM_ID.test(id);
}

function randomItemId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let id = 'pay_';
  for (const byte of bytes) id += alphabet[byte % alphabet.length];
  return id;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/** A payment's link, at this deployment's own origin. */
export function payUrl(origin: string, itemId: string): string {
  return `${origin}/api/pay/${itemId}`;
}

async function owns(
  db: D1Database,
  userId: string,
  projectId: string,
): Promise<boolean> {
  const row = await db
    .prepare(`SELECT id FROM projects WHERE id = ?1 AND user_id = ?2`)
    .bind(projectId, userId)
    .first<{ id: string }>();
  return row !== null;
}

async function itemRows(db: D1Database, projectId: string): Promise<ItemRow[]> {
  const result = await db
    .prepare(
      `SELECT id, name, label, amount_cents FROM payment_items
        WHERE project_id = ?1 ORDER BY name`,
    )
    .bind(projectId)
    .all<ItemRow>();
  return result.results ?? [];
}

async function accountRow(
  db: D1Database,
  userId: string,
): Promise<AccountRow | null> {
  return db
    .prepare(
      `SELECT stripe_account_id, charges_enabled, details_submitted
         FROM payment_accounts WHERE user_id = ?1`,
    )
    .bind(userId)
    .first<AccountRow>();
}

/**
 * The project's payments as the keys file carries them: each name with its
 * link. Empty where the project is not this account's or has none, and
 * where they cannot be read, so a fault here costs the links, never the
 * preview or the publish.
 */
export async function paymentKeysFor(
  env: PaymentsEnv,
  userId: string,
  projectId: string,
  origin: string,
): Promise<ProjectKey[]> {
  if (!env.DB) return [];
  try {
    if (!(await owns(env.DB, userId, projectId))) return [];
    return (await itemRows(env.DB, projectId)).map((row) => ({
      name: row.name,
      value: payUrl(origin, row.id),
    }));
  } catch (error) {
    console.error('payments could not be read', {
      projectId,
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

/** The account as the builder shows it, refreshed from Stripe. */
async function accountView(
  db: D1Database,
  stripe: ConnectStripe | null,
  userId: string,
  now: Date,
): Promise<{
  connected: boolean;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
}> {
  const row = await accountRow(db, userId);
  if (!row) {
    return { connected: false, chargesEnabled: false, detailsSubmitted: false };
  }
  let chargesEnabled = row.charges_enabled === 1;
  let detailsSubmitted = row.details_submitted === 1;
  if (stripe) {
    try {
      const read = await stripe.readAccount(row.stripe_account_id);
      if (read === 'gone') {
        // The owner disconnected vibld from their Stripe account. Theirs to
        // do; the row goes so that connecting again starts fresh.
        await db
          .prepare(`DELETE FROM payment_accounts WHERE user_id = ?1`)
          .bind(userId)
          .run();
        return {
          connected: false,
          chargesEnabled: false,
          detailsSubmitted: false,
        };
      }
      if (
        read.chargesEnabled !== chargesEnabled ||
        read.detailsSubmitted !== detailsSubmitted
      ) {
        chargesEnabled = read.chargesEnabled;
        detailsSubmitted = read.detailsSubmitted;
        await db
          .prepare(
            `UPDATE payment_accounts
                SET charges_enabled = ?2, details_submitted = ?3, updated_at = ?4
              WHERE user_id = ?1`,
          )
          .bind(
            userId,
            chargesEnabled ? 1 : 0,
            detailsSubmitted ? 1 : 0,
            now.toISOString(),
          )
          .run();
      }
    } catch (error) {
      // Stripe unreachable: show what was last read rather than nothing.
      console.error('Stripe account could not be read', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { connected: true, chargesEnabled, detailsSubmitted };
}

export async function handleProjectPayments(
  request: Request,
  env: PaymentsEnv,
  deps: PaymentsDeps,
): Promise<Response> {
  const url = new URL(request.url);
  if (routeKeyFor(url.pathname) !== PROJECT_PAYMENTS_ROUTE) {
    return json({ error: 'Not found.' }, 404);
  }
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'POST' && method !== 'DELETE') {
    return json({ error: 'Use GET, POST or DELETE.' }, 405);
  }
  const projectId = projectIdInPath(url.pathname);
  if (!isProjectId(projectId)) return json({ error: 'Not found.' }, 404);
  if (method === 'POST') {
    const origin = checkRequestOrigin(request.headers, url.origin);
    if (!origin.ok) return json({ error: origin.error }, origin.status);
  } else if (method === 'DELETE') {
    const origin = request.headers.get('origin');
    if (origin !== null && origin !== url.origin) {
      return json({ error: 'Cross-site requests are not allowed.' }, 403);
    }
  }
  if (!env.DB) {
    return json(
      { error: 'Projects are not configured for this deployment.' },
      503,
    );
  }
  const db = env.DB;

  const resolved = await deps.resolvePrincipal(request);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;
  if (!(await owns(db, userId, projectId))) {
    return json({ error: 'Not found.' }, 404);
  }
  const now = deps.now?.() ?? new Date();

  if (method === 'GET') {
    const [account, rows, paid] = await Promise.all([
      accountView(db, deps.stripe, userId, now),
      itemRows(db, projectId),
      deps.paidPlan(userId),
    ]);
    return json({
      available: deps.stripe !== null,
      account,
      feePercent: applicationFeeCents(10_000, paid) / 100,
      items: rows.map((row): PaymentItemView => ({
        name: row.name,
        label: row.label,
        amountCents: row.amount_cents,
        url: payUrl(url.origin, row.id),
      })),
    });
  }

  if (method === 'DELETE') {
    const name = url.searchParams.get('name');
    const problem = paymentNameProblem(name);
    if (problem) return json({ error: problem }, 400);
    await db
      .prepare(`DELETE FROM payment_items WHERE project_id = ?1 AND name = ?2`)
      .bind(projectId, name)
      .run();
    return json({ ok: true });
  }

  const body: unknown = await request.json().catch(() => null);
  const { name, label, amountCents } = (body ?? {}) as {
    name?: unknown;
    label?: unknown;
    amountCents?: unknown;
  };
  const problem =
    paymentNameProblem(name) ??
    paymentLabelProblem(label) ??
    paymentAmountProblem(amountCents === undefined ? null : amountCents);
  if (problem) return json({ error: problem }, 400);
  const row = {
    id: (deps.newItemId ?? randomItemId)(),
    name: name as string,
    label: (label as string).trim(),
    amount_cents: (amountCents ?? null) as number | null,
  };
  // The count is checked in the write, so two added at once cannot both
  // take the last place. A name already set keeps its id, and so its link:
  // a published site goes on working through a change of price.
  const written = await db
    .prepare(
      `INSERT INTO payment_items
         (id, project_id, name, label, amount_cents, created_at, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?6
        WHERE EXISTS (
                SELECT 1 FROM payment_items WHERE project_id = ?2 AND name = ?3
              )
           OR (SELECT COUNT(*) FROM payment_items WHERE project_id = ?2) < ?7
       ON CONFLICT (project_id, name) DO UPDATE SET
         label = excluded.label,
         amount_cents = excluded.amount_cents,
         updated_at = excluded.updated_at`,
    )
    .bind(
      row.id,
      projectId,
      row.name,
      row.label,
      row.amount_cents,
      now.toISOString(),
      MAX_PAYMENT_ITEMS,
    )
    .run();
  if ((written.meta?.changes ?? 0) === 0) {
    return json(
      {
        error: `A project takes up to ${MAX_PAYMENT_ITEMS} payments. Remove one first.`,
      },
      409,
    );
  }
  const saved = await db
    .prepare(
      `SELECT id, name, label, amount_cents FROM payment_items
        WHERE project_id = ?1 AND name = ?2`,
    )
    .bind(projectId, row.name)
    .first<ItemRow>();
  if (!saved) return json({ error: 'The payment was not saved.' }, 500);
  return json({
    item: {
      name: saved.name,
      label: saved.label,
      amountCents: saved.amount_cents,
      url: payUrl(url.origin, saved.id),
    } satisfies PaymentItemView,
  });
}

/**
 * `POST /api/payments/connect`: where the owner goes next to connect a
 * Stripe account, creating the account on the first visit. The same link
 * finishes an onboarding left part-way, which is also where Stripe sends
 * an owner whose link expired (`refreshUrl`).
 */
export async function handlePaymentsConnect(
  request: Request,
  env: PaymentsEnv,
  deps: PaymentsDeps,
): Promise<Response> {
  if (request.method.toUpperCase() !== 'POST') {
    return json({ error: 'Use POST.' }, 405);
  }
  const url = new URL(request.url);
  const origin = checkRequestOrigin(request.headers, url.origin);
  if (!origin.ok) return json({ error: origin.error }, origin.status);
  if (!env.DB || !deps.stripe) {
    return json(
      { error: 'Payments are not set up on this deployment yet.' },
      503,
    );
  }
  const db = env.DB;
  const stripe = deps.stripe;
  const resolved = await deps.resolvePrincipal(request);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;

  const body: unknown = await request.json().catch(() => null);
  const projectId = (body as { projectId?: unknown } | null)?.projectId;
  if (!isProjectId(projectId) || !(await owns(db, userId, projectId))) {
    return json({ error: 'Not found.' }, 404);
  }

  const now = (deps.now?.() ?? new Date()).toISOString();
  let accountId = (await accountRow(db, userId))?.stripe_account_id;
  if (!accountId) {
    accountId = await stripe.createAccount(userId);
    // A second tab that got here first keeps its account; this one is left
    // unused in Stripe, with no business details, and this request carries
    // on with the one kept.
    await db
      .prepare(
        `INSERT INTO payment_accounts
           (user_id, stripe_account_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?3)
         ON CONFLICT (user_id) DO NOTHING`,
      )
      .bind(userId, accountId, now)
      .run();
    accountId = (await accountRow(db, userId))?.stripe_account_id ?? accountId;
  }
  const back = `${url.origin}/p/${encodeURIComponent(projectId)}?payments=`;
  const link = await stripe.onboardingLink(accountId, {
    returnUrl: `${back}connected`,
    refreshUrl: `${back}refresh`,
  });
  return json({ url: link });
}

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function page(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem;color:#1a1a1a}h1{font-size:1.25rem}label{display:block;margin:1rem 0 .25rem}input{font:inherit;padding:.5rem;width:10rem;border:1px solid #888;border-radius:6px}button{font:inherit;margin-top:1rem;padding:.5rem 1rem;border:0;border-radius:6px;background:#1a1a1a;color:#fff;cursor:pointer}p.note{color:#555;font-size:.875rem}</style></head><body>${body}</body></html>`,
    { status, headers: PAGE_HEADERS },
  );
}

export function closed(): Response {
  return page(
    'Payments unavailable',
    '<h1>This site is not taking payments right now.</h1><p>Nothing was charged. Try again later, or contact the site.</p>',
    503,
  );
}

interface PayTarget {
  item: ItemRow;
  userId: string;
  accountId: string;
  site: string;
}

/**
 * The payment a link names, and where it goes: the owner's account, which
 * must be able to take payments, and the site, which must be up. A site
 * taken down or held by an operator takes no payments, and neither does an
 * owner who is banned.
 */
async function payTarget(
  db: D1Database,
  env: PaymentsEnv,
  itemId: string,
): Promise<PayTarget | null> {
  const row = await db
    .prepare(
      `SELECT i.id, i.name, i.label, i.amount_cents, p.user_id,
              a.stripe_account_id, a.charges_enabled, s.slug, d.hostname
         FROM payment_items i
         JOIN projects p ON p.id = i.project_id
         JOIN payment_accounts a ON a.user_id = p.user_id
         JOIN published_projects s ON s.project_id = i.project_id
         LEFT JOIN custom_domains d
           ON d.project_id = i.project_id AND d.served_at IS NOT NULL
        WHERE i.id = ?1
          AND s.unpublished_at IS NULL AND s.held_at IS NULL
          AND NOT EXISTS (
                SELECT 1 FROM user_bans b
                 WHERE b.user_id = p.user_id AND b.lifted_at IS NULL
              )`,
    )
    .bind(itemId)
    .first<
      ItemRow & {
        user_id: string;
        stripe_account_id: string;
        charges_enabled: number;
        slug: string;
        hostname: string | null;
      }
    >();
  if (!row || row.charges_enabled !== 1) return null;
  const host =
    row.hostname ??
    `${row.slug}.${env.PUBLISH_HOSTNAME || 'vibld-preview.dev'}`;
  return {
    item: {
      id: row.id,
      name: row.name,
      label: row.label,
      amount_cents: row.amount_cents,
    },
    userId: row.user_id,
    accountId: row.stripe_account_id,
    site: `https://${host}`,
  };
}

/** The page the visitor came from on the site, or the site's home page. */
export function returnPage(request: Request, site: string): string {
  const referrer = request.headers.get('referer');
  if (referrer) {
    try {
      const from = new URL(referrer);
      if (from.origin === site) return `${site}${from.pathname}`;
    } catch {
      // Not a URL: the home page, below.
    }
  }
  return `${site}/`;
}

function amountForm(item: ItemRow, action: string, error?: string): Response {
  return page(
    item.label,
    `<h1>${escapeHtml(item.label)}</h1><form method="get" action="${escapeHtml(action)}"><label for="amount">Amount (USD)</label><input id="amount" name="amount" inputmode="decimal" autocomplete="off" required placeholder="25.00">${error ? `<p role="alert">${escapeHtml(error)}</p>` : ''}<div><button type="submit">Continue to payment</button></div></form><p class="note">You pay on Stripe's secure checkout page.</p>`,
    error ? 400 : 200,
  );
}

/**
 * `GET /api/pay/:id`: a visitor on a published site paying for something.
 * A link the site's code holds (D282), so it works from any page, a plain
 * link or a form, with no script.
 *
 * A fixed amount goes straight on to Checkout. An amount the visitor
 * chooses comes as `?amount=` in dollars, from a form on the site; without
 * one, this answers with a one-field page that asks.
 */
export async function handlePay(
  request: Request,
  env: PaymentsEnv,
  deps: PaymentsDeps,
  address: string,
): Promise<Response> {
  const url = new URL(request.url);
  if (routeKeyFor(url.pathname) !== PAY_ROUTE) {
    return json({ error: 'Not found.' }, 404);
  }
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return json({ error: 'Use GET.' }, 405);
  }
  const itemId = payItemIdInPath(url.pathname);
  if (!isPayItemId(itemId)) {
    return page('Not found', '<h1>This payment link does not exist.</h1>', 404);
  }
  if (deps.allowVisitor && !(await deps.allowVisitor(address))) {
    return page(
      'Too many requests',
      '<h1>Too many payment attempts from this connection.</h1><p>Wait a minute and try again.</p>',
      429,
    );
  }
  if (!env.DB || !deps.stripe) return closed();
  const target = await payTarget(env.DB, env, itemId);
  if (!target) {
    const exists = await env.DB.prepare(
      `SELECT 1 AS found FROM payment_items WHERE id = ?1`,
    )
      .bind(itemId)
      .first<{ found: number }>();
    return exists
      ? closed()
      : page('Not found', '<h1>This payment link does not exist.</h1>', 404);
  }

  const action = `${url.origin}${url.pathname}`;
  let amount = target.item.amount_cents;
  if (amount === null) {
    const typed = url.searchParams.get('amount');
    if (typed === null) return amountForm(target.item, action);
    const cents = parseDollars(typed);
    const problem =
      cents === null
        ? 'Enter an amount in dollars, such as 25 or 25.50.'
        : paymentAmountProblem(cents, false);
    if (problem) return amountForm(target.item, action, problem);
    amount = cents as number;
  }
  // A HEAD (a link checker, a preview card) starts nothing in Stripe.
  if (method === 'HEAD') return new Response(null, { status: 200 });

  const back = returnPage(request, target.site);
  const paid = await deps.paidPlan(target.userId);
  let checkout: string;
  try {
    checkout = await deps.stripe.createCheckout(target.accountId, {
      label: target.item.label,
      amountCents: amount,
      feeCents: applicationFeeCents(amount, paid),
      successUrl: `${back}${back.includes('?') ? '&' : '?'}payment=success`,
      cancelUrl: back,
      metadata: { vibld_payment: target.item.id },
    });
  } catch (error) {
    console.error('Checkout could not be started', {
      itemId,
      error: error instanceof Error ? error.message : String(error),
    });
    return closed();
  }
  return new Response(null, {
    status: 303,
    headers: { location: checkout, 'cache-control': 'no-store' },
  });
}
