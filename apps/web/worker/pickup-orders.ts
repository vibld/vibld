import {
  MAX_ORDER_NOTE_CHARS,
  MAX_STORED_SUBMISSIONS,
  MAX_UNPAID_ORDERS,
  ORDER_FORM,
  ORDER_MENU_PATH,
  STORED_SUBMISSION_SQL,
  UNPAID_STATUS,
  applicationFeeCents,
  formatCents,
  formatPickup,
  parseCart,
  parseOrderMenu,
  pickupProblem,
  priceCart,
} from '@vibld/core';
import type { OrderMenu, PricedLine } from '@vibld/core';

import {
  ORDER_PAID_ROUTE,
  ORDER_ROUTE,
  orderIdInPath,
  projectIdInPath,
  routeKeyFor,
} from './access-gate.ts';
import { isProjectId } from './request-guard.ts';
import { closed, escapeHtml, page, returnPage } from './visitor-payments.ts';

/**
 * Pickup ordering on published sites (docs/decisions.md D302, D272):
 *
 *     POST /api/order/:projectId          a visitor's order, as a plain form
 *                                         post from the site: priced from
 *                                         the menu as last published, then
 *                                         on to Stripe Checkout
 *     GET  /api/order/:orderId/paid       where Checkout sends the visitor
 *                                         back: the order is confirmed with
 *                                         Stripe, then back to the site
 *
 * The site's code reads the first link as `VITE_PAY_ORDER`. The menu is
 * `src/content/order.json` in the site's code, kept here as it was last
 * published (`saveOrderMenu`), so every cart is priced from what the site
 * showed rather than from anything the visitor sends.
 *
 * The payment is a direct charge on the owner's connected account (D282,
 * D287), with vibld's fee as an application fee (D286), as a payment link
 * is. The order is a response to the `order` form in the owner's Forms tab
 * (D272), written as `unpaid` when the visitor starts paying and kept out
 * of the inbox and its email until Stripe says the session is paid. No
 * Connect webhook, as for payment links: the visitor's return confirms it,
 * and for a visitor who closes the tab before coming back the per-minute
 * check (`settleOrders`) asks Stripe instead.
 */

export interface OrdersEnv {
  DB?: D1Database;
  PUBLISH_HOSTNAME?: string;
}

/** The Stripe calls this file makes, so tests need no Stripe. */
export interface OrderStripe {
  createOrderCheckout(
    accountId: string,
    checkout: {
      lines: readonly PricedLine[];
      feeCents: number;
      customerEmail: string;
      successUrl: string;
      cancelUrl: string;
      /** Unix seconds; Stripe allows 30 minutes to 24 hours ahead. */
      expiresAt: number;
      metadata: Record<string, string>;
    },
  ): Promise<{ id: string; url: string }>;
  /** Where a session stands; `gone` once vibld can no longer read it. */
  readCheckout(
    accountId: string,
    sessionId: string,
  ): Promise<'paid' | 'open' | 'expired' | 'gone'>;
}

export interface OrdersDeps {
  stripe: OrderStripe | null;
  paidPlan: (userId: string) => Promise<boolean>;
  allowVisitor?: (address: string) => Promise<boolean>;
  now?: () => Date;
  newId?: () => string;
}

/** How long a visitor has to pay before the session expires. */
export const CHECKOUT_MINUTES = 30;
/**
 * Added to the session's life when it is created: Stripe's minimum is 30
 * minutes from when it records the session, which is a little after `now`
 * was read here, so exactly 30 could be refused.
 */
const CHECKOUT_EXPIRY_MARGIN_SECONDS = 120;

/** The largest order body read. */
const MAX_ORDER_BODY_BYTES = 16 * 1024;

const ORDER_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{2,63}$/;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function back(to: string, status = 303): Response {
  return new Response(null, {
    status,
    headers: { location: to, 'cache-control': 'no-store' },
  });
}

/**
 * The menu in `files`, checked, to keep as the published one; `null` where
 * the code has none, and a problem where it has one that does not read.
 */
export function orderMenuIn(
  files: readonly { path: string; content: string }[],
): { menu: string | null; problem: string | null } {
  const file = files.find((one) => one.path === ORDER_MENU_PATH);
  if (!file) return { menu: null, problem: null };
  let raw: unknown;
  try {
    raw = JSON.parse(file.content);
  } catch {
    return { menu: null, problem: `${ORDER_MENU_PATH} is not valid JSON.` };
  }
  const parsed = parseOrderMenu(raw);
  if (!parsed.ok) return { menu: null, problem: parsed.problem };
  return { menu: JSON.stringify(raw), problem: null };
}

/**
 * Keeps the menu a publish went out with, or removes the one kept when the
 * code no longer has one (or has one that does not read, which takes no
 * orders rather than old ones). Called once the site is up; a failure here
 * is logged, and orders go on at the last menu kept.
 */
export async function saveOrderMenu(
  db: D1Database,
  projectId: string,
  files: readonly { path: string; content: string }[],
  now: Date,
): Promise<void> {
  const { menu, problem } = orderMenuIn(files);
  if (problem) {
    console.error('order menu not kept', { projectId, problem });
  }
  if (menu === null) {
    await db
      .prepare(`DELETE FROM order_menus WHERE project_id = ?1`)
      .bind(projectId)
      .run();
    return;
  }
  await db
    .prepare(
      `INSERT INTO order_menus (project_id, menu, updated_at)
       VALUES (?1, ?2, ?3)
       ON CONFLICT (project_id) DO UPDATE SET
         menu = excluded.menu, updated_at = excluded.updated_at`,
    )
    .bind(projectId, menu, now.toISOString())
    .run();
}

interface Shop {
  userId: string;
  accountId: string;
  site: string;
  menu: OrderMenu;
}

/**
 * The site an order is for, and what it needs to take one: a site that is
 * up, an owner who is not banned, an account that can take payments, and a
 * menu that was published.
 */
async function shopFor(
  db: D1Database,
  env: OrdersEnv,
  projectId: string,
): Promise<Shop | null> {
  const row = await db
    .prepare(
      `SELECT p.user_id, a.stripe_account_id, a.charges_enabled, s.slug,
              d.hostname, m.menu
         FROM projects p
         JOIN payment_accounts a ON a.user_id = p.user_id
         JOIN published_projects s ON s.project_id = p.id
         JOIN order_menus m ON m.project_id = p.id
         LEFT JOIN custom_domains d
           ON d.project_id = p.id AND d.served_at IS NOT NULL
        WHERE p.id = ?1
          AND s.unpublished_at IS NULL AND s.held_at IS NULL
          AND NOT EXISTS (
                SELECT 1 FROM user_bans b
                 WHERE b.user_id = p.user_id AND b.lifted_at IS NULL
              )`,
    )
    .bind(projectId)
    .first<{
      user_id: string;
      stripe_account_id: string;
      charges_enabled: number;
      slug: string;
      hostname: string | null;
      menu: string;
    }>();
  if (!row || row.charges_enabled !== 1) return null;
  let menu: OrderMenu;
  try {
    const parsed = parseOrderMenu(JSON.parse(row.menu));
    if (!parsed.ok) return null;
    menu = parsed.value;
  } catch {
    return null;
  }
  const host =
    row.hostname ??
    `${row.slug}.${env.PUBLISH_HOSTNAME || 'vibld-preview.dev'}`;
  return {
    userId: row.user_id,
    accountId: row.stripe_account_id,
    site: `https://${host}`,
    menu,
  };
}

/** A visitor's order that cannot go ahead: what is wrong, and the way back. */
function refused(problem: string, to: string): Response {
  return page(
    'Order not placed',
    `<h1>Your order was not placed.</h1><p role="alert">${escapeHtml(problem)}</p><p>Nothing was charged.</p><p><a href="${escapeHtml(to)}">Back to the menu</a></p>`,
    400,
  );
}

function field(
  form: URLSearchParams,
  name: string,
  max: number,
): string | null {
  const value = form.get(name);
  if (value === null) return null;
  const trimmed = value
    .trim()
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, max);
}

export async function handleOrder(
  request: Request,
  env: OrdersEnv,
  deps: OrdersDeps,
  address: string,
): Promise<Response> {
  const url = new URL(request.url);
  if (routeKeyFor(url.pathname) !== ORDER_ROUTE) {
    return json({ error: 'Not found.' }, 404);
  }
  if (request.method.toUpperCase() !== 'POST') {
    return json({ error: 'Use POST.' }, 405);
  }
  const projectId = projectIdInPath(url.pathname);
  if (!isProjectId(projectId)) {
    return page('Not found', '<h1>This order link does not exist.</h1>', 404);
  }
  if (deps.allowVisitor && !(await deps.allowVisitor(address))) {
    return page(
      'Too many requests',
      '<h1>Too many orders from this connection.</h1><p>Wait a minute and try again.</p>',
      429,
    );
  }
  if (!env.DB || !deps.stripe) return closed();
  const db = env.DB;
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_ORDER_BODY_BYTES) {
    return page('Order too large', '<h1>That order is too large.</h1>', 413);
  }
  const shop = await shopFor(db, env, projectId);
  if (!shop) return closed();
  let menuPage = returnPage(request, shop.site);

  const body = await request.text().catch(() => null);
  if (body === null) return refused('The order could not be read.', menuPage);
  if (body.length > MAX_ORDER_BODY_BYTES) {
    return page('Order too large', '<h1>That order is too large.</h1>', 413);
  }
  const form = new URLSearchParams(body);
  // The page the order came from. A browser posting across origins sends
  // only the site's origin as the Referer, so the order component says
  // which page it is on.
  const fromPage = field(form, '_back', 300);
  if (fromPage !== null && SAFE_PATH.test(fromPage)) {
    menuPage = `${shop.site}${fromPage}`;
  }
  // A field only a bot fills in: nothing is ordered, and nothing said.
  if (field(form, '_gotcha', 10) !== null) return back(menuPage);

  const now = deps.now?.() ?? new Date();
  const cart = parseCart(form.get('cart'));
  if (!cart.ok) return refused(cart.problem, menuPage);
  const priced = priceCart(shop.menu, cart.value);
  if (!priced.ok) return refused(priced.problem, menuPage);
  const pickup = form.get('pickup');
  const pickupIssue = pickupProblem(shop.menu, pickup, now);
  if (pickupIssue) return refused(pickupIssue, menuPage);
  const name = field(form, 'name', 80);
  if (!name) return refused('Enter your name.', menuPage);
  const email = field(form, 'email', 254);
  if (!email || !EMAIL.test(email)) {
    return refused('Enter your email address.', menuPage);
  }
  const phone = field(form, 'phone', 40);
  const notes = field(form, 'notes', MAX_ORDER_NOTE_CHARS);

  const pickupAt = new Date(pickup as string);
  const data: Record<string, string | string[]> = {
    name,
    email,
    ...(phone ? { phone } : {}),
    pickup: formatPickup(pickupAt, shop.menu.pickup.timeZone),
    items: priced.value.lines.map(
      (line) =>
        `${line.quantity} x ${line.name} (${formatCents(line.unitCents * line.quantity)})`,
    ),
    total: formatCents(priced.value.totalCents),
    ...(notes ? { notes } : {}),
  };
  const orderId = (deps.newId ?? (() => crypto.randomUUID()))();
  // The project's cap on stored responses holds for orders too, checked in
  // the write as apps/publish checks it for a form. Unpaid orders are not
  // counted in it, so orders nobody pays for cannot close the site's other
  // forms; they have their own, smaller cap (D320).
  const written = await db
    .prepare(
      `INSERT INTO form_submissions
         (id, project_id, form, data, slot, status, created_at,
          checkout_account)
       SELECT ?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7
        WHERE (SELECT COUNT(*) FROM form_submissions
                WHERE project_id = ?2 AND ${STORED_SUBMISSION_SQL}) < ?8
          AND (SELECT COUNT(*) FROM form_submissions
                WHERE project_id = ?2 AND status = '${UNPAID_STATUS}') < ?9`,
    )
    .bind(
      orderId,
      projectId,
      ORDER_FORM,
      JSON.stringify(data),
      UNPAID_STATUS,
      now.toISOString(),
      shop.accountId,
      MAX_STORED_SUBMISSIONS,
      MAX_UNPAID_ORDERS,
    )
    .run();
  if ((written.meta?.changes ?? 0) === 0) return closed();

  const paid = await deps.paidPlan(shop.userId);
  let session: { id: string; url: string };
  try {
    session = await deps.stripe.createOrderCheckout(shop.accountId, {
      lines: priced.value.lines,
      feeCents: applicationFeeCents(priced.value.totalCents, paid),
      customerEmail: email,
      successUrl: `${url.origin}/api/order/${orderId}/paid?back=${encodeURIComponent(new URL(menuPage).pathname)}&session={CHECKOUT_SESSION_ID}`,
      cancelUrl: menuPage,
      expiresAt:
        Math.floor(now.getTime() / 1000) +
        CHECKOUT_MINUTES * 60 +
        CHECKOUT_EXPIRY_MARGIN_SECONDS,
      metadata: { vibld_order: orderId },
    });
  } catch (error) {
    console.error('order Checkout could not be started', {
      projectId,
      error: error instanceof Error ? error.message : String(error),
    });
    await db
      .prepare(`DELETE FROM form_submissions WHERE id = ?1`)
      .bind(orderId)
      .run();
    return closed();
  }
  await db
    .prepare(`UPDATE form_submissions SET checkout_session = ?2 WHERE id = ?1`)
    .bind(orderId, session.id)
    .run();
  return back(session.url);
}

/** An unpaid order's row becomes a new one, once. */
async function markPaid(db: D1Database, orderId: string): Promise<void> {
  await db
    .prepare(
      `UPDATE form_submissions SET status = 'new'
        WHERE id = ?1 AND status = '${UNPAID_STATUS}'`,
    )
    .bind(orderId)
    .run();
}

/**
 * `GET /api/order/:orderId/paid?session=`: the visitor back from Checkout.
 * The session has to be the one the order was started with, and Stripe has
 * to say it is paid; then the order is the owner's to make, and the visitor
 * goes back to the site with `?order=placed`.
 */
export async function handleOrderPaid(
  request: Request,
  env: OrdersEnv,
  deps: OrdersDeps,
): Promise<Response> {
  const url = new URL(request.url);
  if (routeKeyFor(url.pathname) !== ORDER_PAID_ROUTE) {
    return json({ error: 'Not found.' }, 404);
  }
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return json({ error: 'Use GET.' }, 405);
  }
  const orderId = orderIdInPath(url.pathname);
  const sessionId = url.searchParams.get('session');
  if (!orderId || !ORDER_ID.test(orderId) || !sessionId) {
    return page('Not found', '<h1>This order does not exist.</h1>', 404);
  }
  if (!env.DB || !deps.stripe) return closed();
  const db = env.DB;
  const row = await db
    .prepare(
      `SELECT f.status, f.checkout_account, s.slug, d.hostname
         FROM form_submissions f
         JOIN published_projects s ON s.project_id = f.project_id
         LEFT JOIN custom_domains d
           ON d.project_id = f.project_id AND d.served_at IS NOT NULL
        WHERE f.id = ?1 AND f.form = ?2 AND f.checkout_session = ?3`,
    )
    .bind(orderId, ORDER_FORM, sessionId)
    .first<{
      status: string;
      checkout_account: string | null;
      slug: string;
      hostname: string | null;
    }>();
  if (!row) {
    return page('Not found', '<h1>This order does not exist.</h1>', 404);
  }
  // Back to the page the order was placed from, where the order component
  // shows its confirmation; only a path on the site, never another host.
  const backPath = url.searchParams.get('back') ?? '/';
  const site = `https://${
    row.hostname ?? `${row.slug}.${env.PUBLISH_HOSTNAME || 'vibld-preview.dev'}`
  }${SAFE_PATH.test(backPath) ? backPath : '/'}`;
  if (method === 'HEAD') return new Response(null, { status: 200 });
  if (row.status !== UNPAID_STATUS) return back(`${site}?order=placed`);
  if (!row.checkout_account) return back(site);
  let state: Awaited<ReturnType<OrderStripe['readCheckout']>>;
  try {
    state = await deps.stripe.readCheckout(row.checkout_account, sessionId);
  } catch (error) {
    // Stripe unreachable: the per-minute check settles it, and the site
    // tells the visitor the payment is being confirmed.
    console.error('order Checkout could not be read', {
      orderId,
      error: error instanceof Error ? error.message : String(error),
    });
    return back(`${site}?order=pending`);
  }
  if (state !== 'paid') return back(`${site}?order=pending`);
  await markPaid(db, orderId);
  return back(`${site}?order=placed`);
}

export interface SettleResult {
  paid: number;
  dropped: number;
}

/** How many unpaid orders one run asks Stripe about: the newest first. */
const SETTLE_NEWEST_ROWS = 20;
/**
 * Each project's newest few first of all (D320), so a flood of carts on
 * one site, or on a few, cannot push another site's paid order out of the
 * newest rows for longer than a run.
 */
const SETTLE_PER_PROJECT_ROWS = 2;
/** At most this many rows from the per-project part in one run. */
const SETTLE_PROJECT_ROWS = 30;
/** And the oldest, so abandoned carts still age out under load. */
const SETTLE_OLDEST_ROWS = 20;
/** And a few at random from the rest, so none is left out for long. */
const SETTLE_RANDOM_ROWS = 10;
/**
 * How long one run may spend asking Stripe, so the form emails that run
 * after it in the same cron are not held up by a slow Stripe.
 */
const SETTLE_BUDGET_MS = 30_000;
/** A row Stripe keeps erroring on is given up on after a day. */
const SETTLE_GIVE_UP_MS = 24 * 60 * 60_000;
/** A return path on the site: one leading slash, no scheme or host. */
const SAFE_PATH = /^\/(?![\/\\])[A-Za-z0-9\-._~/%]*$/;

/**
 * The per-minute check of orders still unpaid a few minutes after they
 * were started: Stripe's word on each session decides it. A paid one
 * becomes new, and its email goes with the next sweep; an expired one, or
 * one never given a session, or one past its session's life, is removed,
 * since nothing was charged.
 */
export async function settleOrders(
  env: OrdersEnv,
  deps: Pick<OrdersDeps, 'stripe' | 'now'>,
): Promise<SettleResult> {
  const result: SettleResult = { paid: 0, dropped: 0 };
  if (!env.DB || !deps.stripe) return result;
  const db = env.DB;
  const now = deps.now?.() ?? new Date();
  const asked = new Date(now.getTime() - 2 * 60_000).toISOString();
  const rows = await db
    .prepare(
      // The newest unpaid orders first, so a paid order whose visitor never
      // came back is confirmed within a minute or two however many carts
      // are open, a few of the oldest, so abandoned ones still go, and a
      // few at random, so none in between waits for its session to lapse.
      // A UNION hands rows back in its own order, so each part says where
      // it stands and the newest are asked about first under the budget.
      `SELECT id, checkout_account, checkout_session, created_at,
              MIN(rank) AS rank FROM (
         SELECT * FROM (
           SELECT id, checkout_account, checkout_session, created_at, rank
             FROM (
               SELECT id, checkout_account, checkout_session, created_at,
                      -1 AS rank,
                      ROW_NUMBER() OVER (
                        PARTITION BY project_id ORDER BY created_at DESC
                      ) AS place
                 FROM form_submissions
                WHERE status = '${UNPAID_STATUS}' AND created_at <= ?1)
            WHERE place <= ?5
            ORDER BY created_at DESC LIMIT ?6)
         UNION ALL
         SELECT * FROM (
           SELECT id, checkout_account, checkout_session, created_at, 0 AS rank
             FROM form_submissions
            WHERE status = '${UNPAID_STATUS}' AND created_at <= ?1
            ORDER BY created_at DESC LIMIT ?2)
         UNION ALL
         SELECT * FROM (
           SELECT id, checkout_account, checkout_session, created_at, 1 AS rank
             FROM form_submissions
            WHERE status = '${UNPAID_STATUS}' AND created_at <= ?1
            ORDER BY created_at LIMIT ?3)
         UNION ALL
         SELECT * FROM (
           SELECT id, checkout_account, checkout_session, created_at, 2 AS rank
             FROM form_submissions
            WHERE status = '${UNPAID_STATUS}' AND created_at <= ?1
            ORDER BY RANDOM() LIMIT ?4))
       GROUP BY id
       ORDER BY rank, created_at DESC`,
    )
    .bind(
      asked,
      SETTLE_NEWEST_ROWS,
      SETTLE_OLDEST_ROWS,
      SETTLE_RANDOM_ROWS,
      SETTLE_PER_PROJECT_ROWS,
      SETTLE_PROJECT_ROWS,
    )
    .all<{
      id: string;
      checkout_account: string | null;
      checkout_session: string | null;
      created_at: string;
    }>();
  const drop = async (id: string) => {
    await db
      .prepare(
        `DELETE FROM form_submissions WHERE id = ?1 AND status = '${UNPAID_STATUS}'`,
      )
      .bind(id)
      .run();
    result.dropped += 1;
  };
  const startedAt = Date.now();
  for (const row of rows.results ?? []) {
    if (Date.now() - startedAt > SETTLE_BUDGET_MS) break;
    const age = now.getTime() - Date.parse(row.created_at);
    if (!row.checkout_account || !row.checkout_session) {
      if (age > 10 * 60_000) await drop(row.id);
      continue;
    }
    let state: Awaited<ReturnType<OrderStripe['readCheckout']>>;
    try {
      state = await deps.stripe.readCheckout(
        row.checkout_account,
        row.checkout_session,
      );
    } catch (error) {
      console.error('order Checkout could not be read', {
        orderId: row.id,
        error: error instanceof Error ? error.message : String(error),
      });
      if (age > SETTLE_GIVE_UP_MS) await drop(row.id);
      continue;
    }
    if (state === 'paid') {
      await markPaid(db, row.id);
      result.paid += 1;
    } else if (
      state === 'expired' ||
      state === 'gone' ||
      age > (CHECKOUT_MINUTES + 60) * 60_000
    ) {
      await drop(row.id);
    }
  }
  return result;
}
