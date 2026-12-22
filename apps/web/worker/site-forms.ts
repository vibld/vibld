import {
  FORMS_CONFIG_PATH,
  isEmailAddress,
  isOrderForm,
  isSubmissionStatus,
  parseSubmissionData,
  SUBMISSION_STATUSES,
  submissionsCsv,
  UNPAID_STATUS,
} from '@vibld/core';
import type { StoredSubmission } from '@vibld/core';

import {
  PROJECT_FORMS_EXPORT_ROUTE,
  PROJECT_FORMS_ROUTE,
  projectIdInPath,
  routeKeyFor,
} from './access-gate.ts';
import { fetchClerkUser } from './clerk-lookup.ts';
import type { PrincipalDenied, PrincipalGranted } from './principal.ts';
import { checkRequestOrigin, isProjectId } from './request-guard.ts';

const STATUS_PROBLEM = `"status" is one of ${SUBMISSION_STATUSES.join(', ')}.`;

/**
 * The inbox for the forms on a project's published site (docs/decisions.md
 * D281). apps/publish keeps each response (`apps/publish/worker/forms.ts`);
 * this is the owner's side of them:
 *
 *     GET    /api/projects/:id/forms           the email setting, each
 *                                              form's count, and responses
 *                                              newest first (`form`,
 *                                              `status`, `before`, `limit`)
 *     PATCH  /api/projects/:id/forms           `{ "email": false }` stops
 *                                              the email about new ones;
 *                                              `{ "confirmations": false }`
 *                                              stops the email to visitors
 *                                              who sign up (D328);
 *                                              `{ "id", "status" }` marks a
 *                                              response quoted, won or lost
 *                                              (D304)
 *     DELETE /api/projects/:id/forms?id=       remove one response, or
 *            /api/projects/:id/forms?form=     every response to one form
 *     GET    /api/projects/:id/forms/export    every response as CSV, or
 *                                              JSON with `format=json`
 *
 * And the email: `sendFormEmails`, every minute, one email per project
 * with what came in since the last, to the address the owner signs in with.
 * The email to a visitor who took a place is `signup-confirmations.ts`.
 *
 * A project that is not the caller's answers 404, as every project route
 * does.
 */

export interface SiteFormsEnv {
  DB?: D1Database;
  /** Where apps/publish keeps each published revision's files. */
  PROJECT_CONTENT?: Pick<R2Bucket, 'get'>;
  RESEND_API_KEY?: string;
  CLERK_SECRET_KEY?: string;
  /** The email's From address. Default: forms@notifications.vibld.com. */
  VIBLD_FORMS_FROM?: string;
  /** The builder's origin, for the link in the email. */
  VIBLD_APP_ORIGIN?: string;
}

export interface SiteFormsDeps {
  resolvePrincipal: (
    request: Request,
  ) => Promise<PrincipalDenied | PrincipalGranted>;
  /**
   * Refund a paid pickup order in full on the owner's Stripe account (D317),
   * given the account and the order's Checkout Session. `key` makes a retry
   * the same refund. Rejects when Stripe did not refund it. Absent where
   * this deployment has no Stripe, and then a paid order cannot be canceled.
   * Answers the refund Stripe made, if it made one here, and whether it is
   * still `pending` (a refund Stripe accepted but has not sent, which can
   * still fail: `checkPendingRefunds` asks again).
   */
  refundOrder?: (
    accountId: string,
    sessionId: string,
    key: string,
  ) => Promise<RefundOutcome | void>;
}

/** The refund `refundOrder` made (D317). */
export interface RefundOutcome {
  /** Stripe's refund id; null when the charge was already refunded. */
  id: string | null;
  /** Accepted by Stripe but not sent yet, so it can still fail. */
  pending: boolean;
}

/** Where a pending refund stands now, by Stripe's word. */
export type RefundState = 'succeeded' | 'pending' | 'failed';

export const DEFAULT_FORMS_FROM = 'vibld <forms@notifications.vibld.com>';
const DEFAULT_APP_ORIGIN = 'https://app.vibld.com';

/** The most responses one page of the inbox shows. */
export const MAX_INBOX_PAGE = 200;
const DEFAULT_INBOX_PAGE = 50;

/** How many responses one email lists before "and N more". */
export const EMAIL_LISTED = 10;

/** A response older than this when the sweep reaches it is not news. */
const EMAIL_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Rows one sweep reads, and emails it sends. */
const SWEEP_ROWS = 500;
const SWEEP_EMAILS = 25;

/** How long a project whose email failed waits before its next try. */
const EMAIL_RETRY_MS = 15 * 60 * 1000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

interface SubmissionRow {
  id: string;
  form: string;
  data: string;
  slot: string | null;
  status: string | null;
  created_at: string;
  refunded_at?: string | null;
  refund_failed_at?: string | null;
  canceled_at?: string | null;
}

function viewOf(row: SubmissionRow): StoredSubmission {
  return {
    id: row.id,
    form: row.form,
    createdAt: row.created_at,
    slot: row.slot,
    status: isSubmissionStatus(row.status) ? row.status : 'new',
    data: parseSubmissionData(row.data),
    ...(row.refunded_at ? { refunded: true } : {}),
    ...(row.refund_failed_at && !row.refunded_at ? { refundFailed: true } : {}),
    ...(row.canceled_at ? { canceledAt: row.canceled_at } : {}),
  };
}

/** The project's name and email setting, if it is this account's. */
async function ownedProject(
  db: D1Database,
  userId: string,
  projectId: string,
): Promise<{
  name: string;
  emailOff: boolean;
  confirmOff: boolean;
} | null> {
  const row = await db
    .prepare(
      `SELECT name, COALESCE(form_email_off, 0) AS form_email_off,
              COALESCE(confirm_email_off, 0) AS confirm_email_off
         FROM projects WHERE id = ?1 AND user_id = ?2`,
    )
    .bind(projectId, userId)
    .first<{
      name: string;
      form_email_off: number;
      confirm_email_off: number;
    }>();
  return row
    ? {
        name: row.name,
        emailOff: row.form_email_off === 1,
        confirmOff: row.confirm_email_off === 1,
      }
    : null;
}

/**
 * The limits file visitors' sign-ups are held to: the published revision's,
 * at the key apps/publish writes (`objectKey` in its publish-store.ts), not
 * the latest checkpoint's, which can be ahead of the site. Empty when the
 * published site has none, null when no site is up or it cannot be read.
 */
async function publishedLimits(
  env: SiteFormsEnv,
  projectId: string,
): Promise<string | null> {
  if (!env.DB || !env.PROJECT_CONTENT) return null;
  try {
    const site = await env.DB.prepare(
      `SELECT slug, generation FROM published_projects
        WHERE project_id = ?1 AND unpublished_at IS NULL
          AND generation IS NOT NULL`,
    )
      .bind(projectId)
      .first<{ slug: string; generation: string }>();
    if (!site) return null;
    const file = await env.PROJECT_CONTENT.get(
      `published/${site.slug}/${site.generation}/${FORMS_CONFIG_PATH}`,
    );
    return file ? await file.text() : '';
  } catch (error) {
    console.error('forms: published limits unreadable', projectId, error);
    return null;
  }
}

/** A file name for an export: the project's name, made safe. */
export function exportFileName(
  name: string,
  form: string | null,
  ext: string,
): string {
  const base =
    `${name}${form ? `-${form}` : ''}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'site';
  return `${base}-responses.${ext}`;
}

const CURSOR = /^(\d{4}-\d{2}-\d{2}T[0-9:.]+Z)\|([A-Za-z0-9-]{1,64})$/;

export async function handleSiteForms(
  request: Request,
  env: SiteFormsEnv,
  deps: SiteFormsDeps,
): Promise<Response> {
  const url = new URL(request.url);
  const route = routeKeyFor(url.pathname);
  if (route !== PROJECT_FORMS_ROUTE && route !== PROJECT_FORMS_EXPORT_ROUTE) {
    return json({ error: 'Not found.' }, 404);
  }
  const method = request.method.toUpperCase();
  const allowed =
    route === PROJECT_FORMS_EXPORT_ROUTE ? ['GET'] : ['GET', 'PATCH', 'DELETE'];
  if (!allowed.includes(method)) {
    return json({ error: `Use ${allowed.join(', ')}.` }, 405);
  }
  const projectId = projectIdInPath(url.pathname);
  if (!isProjectId(projectId)) return json({ error: 'Not found.' }, 404);
  if (method === 'PATCH') {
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
  const project = await ownedProject(db, userId, projectId);
  if (!project) return json({ error: 'Not found.' }, 404);

  const form = url.searchParams.get('form');
  if (form !== null && !/^[a-z0-9][a-z0-9-]{0,47}$/.test(form)) {
    return json({ error: '"form" is not a form name.' }, 400);
  }
  const status = url.searchParams.get('status');
  if (status !== null && !isSubmissionStatus(status)) {
    return json({ error: STATUS_PROBLEM }, 400);
  }

  if (route === PROJECT_FORMS_EXPORT_ROUTE) {
    const format = url.searchParams.get('format') ?? 'csv';
    if (format !== 'csv' && format !== 'json') {
      return json({ error: '"format" is csv or json.' }, 400);
    }
    const result = await db
      .prepare(
        `SELECT id, form, data, slot, status, created_at, refunded_at,
                refund_failed_at, canceled_at
           FROM form_submissions
          WHERE project_id = ?1 AND (?2 IS NULL OR form = ?2)
            AND status <> '${UNPAID_STATUS}'
          ORDER BY created_at, id`,
      )
      .bind(projectId, form)
      .all<SubmissionRow>();
    const rows = (result.results ?? []).map(viewOf);
    const body =
      format === 'csv'
        ? submissionsCsv(rows)
        : `${JSON.stringify({ responses: rows }, null, 2)}\n`;
    return new Response(body, {
      headers: {
        'content-type':
          format === 'csv'
            ? 'text/csv; charset=utf-8'
            : 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="${exportFileName(project.name, form, format)}"`,
        'cache-control': 'no-store',
      },
    });
  }

  if (method === 'PATCH') {
    const body: unknown = await request.json().catch(() => null);
    const asked = (body ?? {}) as {
      email?: unknown;
      confirmations?: unknown;
      id?: unknown;
      status?: unknown;
    };
    if (asked.status !== undefined || asked.id !== undefined) {
      if (typeof asked.id !== 'string' || asked.id.length > 64) {
        return json({ error: '"id" names a response.' }, 400);
      }
      if (!isSubmissionStatus(asked.status)) {
        return json({ error: STATUS_PROBLEM }, 400);
      }
      const row = await db
        .prepare(
          `SELECT form, checkout_account, checkout_session, refunded_at,
                  refund_attempts
             FROM form_submissions
            WHERE project_id = ?1 AND id = ?2 AND status <> '${UNPAID_STATUS}'`,
        )
        .bind(projectId, asked.id)
        .first<{
          form: string;
          checkout_account: string | null;
          checkout_session: string | null;
          refunded_at: string | null;
          refund_attempts: number | null;
        }>();
      if (!row) return json({ error: 'No such response.' }, 404);
      // A refunded order (D317) has given the money back; reopening it
      // would show an order nobody paid for.
      if (row.refunded_at) {
        if (asked.status !== 'canceled') {
          return json(
            { error: 'This order was refunded, so it stays canceled.' },
            409,
          );
        }
        // Repairs a status a racing edit wrote after the refund, unless the
        // refund check found meanwhile that the refund failed.
        const repaired = await db
          .prepare(
            `UPDATE form_submissions SET status = 'canceled'
              WHERE project_id = ?1 AND id = ?2 AND status <> '${UNPAID_STATUS}'
                AND refunded_at IS NOT NULL`,
          )
          .bind(projectId, asked.id)
          .run();
        if (!repaired.meta.changes) {
          return json(
            { error: 'This order changed meanwhile. Reload and try again.' },
            409,
          );
        }
        return json({ id: asked.id, status: 'canceled', refunded: true });
      }
      // Canceling a paid order refunds it (D317), before the status moves:
      // an order marked canceled with the visitor still charged is the
      // outcome this exists to prevent.
      const refund =
        asked.status === 'canceled' &&
        isOrderForm(row.form) &&
        row.checkout_account !== null &&
        row.checkout_session !== null;
      let outcome: RefundOutcome | void = undefined;
      if (refund) {
        if (!deps.refundOrder) {
          return json(
            {
              error:
                'Refunds are not available here, so the order was not canceled. Refund it in your Stripe dashboard first.',
            },
            503,
          );
        }
        try {
          // Stripe replays a key's first result, failures included, so
          // each failed attempt moves to a new key. A second refund of a
          // refunded charge is refused by Stripe, so this cannot pay twice.
          outcome = await deps.refundOrder(
            row.checkout_account!,
            row.checkout_session!,
            `order-refund:${projectId}:${asked.id}:${row.refund_attempts ?? 0}`,
          );
        } catch (error) {
          if ((error as { refundInProgress?: boolean })?.refundInProgress) {
            return json(
              {
                error:
                  'This order is already being refunded. Reload in a moment.',
              },
              409,
            );
          }
          console.error('forms: order refund failed', projectId, error);
          await db
            .prepare(
              `UPDATE form_submissions SET refund_attempts = refund_attempts + 1
                WHERE project_id = ?1 AND id = ?2`,
            )
            .bind(projectId, asked.id)
            .run();
          return json(
            {
              error:
                'Stripe did not refund this order, so it was not canceled. Try again, or refund it in your Stripe dashboard.',
            },
            502,
          );
        }
      }
      const changed = await db
        .prepare(
          `UPDATE form_submissions
              SET status = ?3,
                  refunded_at = CASE WHEN ?4 = 1 THEN ?5 ELSE refunded_at END,
                  refund_id = CASE WHEN ?4 = 1 THEN ?6 ELSE refund_id END,
                  refund_pending = CASE WHEN ?4 = 1 THEN ?7
                                        ELSE refund_pending END,
                  refund_failed_at = CASE WHEN ?4 = 1 THEN NULL
                                          ELSE refund_failed_at END
            WHERE project_id = ?1 AND id = ?2 AND status <> '${UNPAID_STATUS}'
              AND (refunded_at IS NULL OR ?3 = 'canceled')
              AND (?4 = 0 OR refund_attempts = ?8)`,
        )
        .bind(
          projectId,
          asked.id,
          asked.status,
          refund ? 1 : 0,
          new Date().toISOString(),
          outcome?.id ?? null,
          outcome?.pending && outcome.id ? 1 : 0,
          // The attempt this refund was made under: a slower request from
          // an earlier attempt must not overwrite a newer refund's result.
          row.refund_attempts ?? 0,
        )
        .run();
      if (!changed.meta.changes) {
        if (refund) {
          const still = await db
            .prepare(
              `SELECT 1 AS here FROM form_submissions
                WHERE project_id = ?1 AND id = ?2`,
            )
            .bind(projectId, asked.id)
            .first<{ here: number }>();
          if (still) {
            return json(
              { error: 'This order changed meanwhile. Reload and try again.' },
              409,
            );
          }
          // Refunded, then removed by the owner meanwhile. The refund
          // stands; there is nothing left to mark.
          console.error('forms: refunded order vanished', projectId, asked.id);
        }
        return json({ error: 'No such response.' }, 404);
      }
      return json({
        id: asked.id,
        status: asked.status,
        ...(refund ? { refunded: true } : {}),
      });
    }
    if (asked.confirmations !== undefined) {
      const { confirmations } = asked;
      if (typeof confirmations !== 'boolean') {
        return json({ error: '"confirmations" must be true or false.' }, 400);
      }
      await db
        .prepare(
          `UPDATE projects SET confirm_email_off = ?3
            WHERE id = ?1 AND user_id = ?2`,
        )
        .bind(projectId, userId, confirmations ? 0 : 1)
        .run();
      return json({ confirmations });
    }
    const email = asked.email;
    if (typeof email !== 'boolean') {
      return json({ error: '"email" must be true or false.' }, 400);
    }
    await db
      .prepare(
        `UPDATE projects SET form_email_off = ?3 WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(projectId, userId, email ? 0 : 1)
      .run();
    return json({ email });
  }

  if (method === 'DELETE') {
    const id = url.searchParams.get('id');
    if (id !== null) {
      await db
        .prepare(
          `DELETE FROM form_submissions WHERE project_id = ?1 AND id = ?2`,
        )
        .bind(projectId, id)
        .run();
      return json({ ok: true });
    }
    if (form !== null) {
      await db
        .prepare(
          `DELETE FROM form_submissions WHERE project_id = ?1 AND form = ?2`,
        )
        .bind(projectId, form)
        .run();
      return json({ ok: true });
    }
    return json({ error: 'Name a response ("id") or a form ("form").' }, 400);
  }

  const limitParam = Number(
    url.searchParams.get('limit') ?? DEFAULT_INBOX_PAGE,
  );
  const limit =
    Number.isSafeInteger(limitParam) && limitParam > 0
      ? Math.min(limitParam, MAX_INBOX_PAGE)
      : DEFAULT_INBOX_PAGE;
  const before = url.searchParams.get('before');
  const cursor = before === null ? null : CURSOR.exec(before);
  if (before !== null && !cursor) {
    return json({ error: '"before" is not a cursor this inbox gave.' }, 400);
  }
  const forms = await db
    .prepare(
      `SELECT form, COUNT(*) AS count, MAX(created_at) AS last_at
         FROM form_submissions
        WHERE project_id = ?1 AND status <> '${UNPAID_STATUS}'
        GROUP BY form ORDER BY last_at DESC`,
    )
    .bind(projectId)
    .all<{ form: string; count: number; last_at: string }>();
  const page = await db
    .prepare(
      `SELECT id, form, data, slot, status, created_at, refunded_at,
                refund_failed_at, canceled_at
           FROM form_submissions
        WHERE project_id = ?1 AND (?2 IS NULL OR form = ?2)
          AND status <> '${UNPAID_STATUS}'
          AND (?6 IS NULL OR status = ?6)
          AND (?3 IS NULL OR created_at < ?3 OR (created_at = ?3 AND id < ?4))
        ORDER BY created_at DESC, id DESC LIMIT ?5`,
    )
    .bind(
      projectId,
      form,
      cursor?.[1] ?? null,
      cursor?.[2] ?? null,
      limit + 1,
      status,
    )
    .all<SubmissionRow>();
  const rows = page.results ?? [];
  const more = rows.length > limit;
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  return json({
    email: !project.emailOff,
    confirmations: !project.confirmOff,
    limits: await publishedLimits(env, projectId),
    forms: (forms.results ?? []).map((row) => ({
      name: row.form,
      count: Number(row.count),
      lastAt: row.last_at,
    })),
    submissions: shown.map(viewOf),
    next: more && last ? `${last.created_at}|${last.id}` : null,
  });
}

interface WaitingRow extends SubmissionRow {
  project_id: string;
  user_id: string | null;
  name: string | null;
  form_email_off: number | null;
}

/** What an email is about: responses, sign-ups given back (D328), or both. */
function newsOf(rows: readonly StoredSubmission[]): string {
  const canceled = rows.filter((row) => row.canceledAt).length;
  const added = rows.length - canceled;
  const parts = [
    ...(added > 0
      ? [added === 1 ? 'A new response' : `${added} new responses`]
      : []),
    ...(canceled > 0
      ? [canceled === 1 ? 'a cancellation' : `${canceled} cancellations`]
      : []),
  ];
  const text = parts.join(' and ');
  return `${text[0]!.toUpperCase()}${text.slice(1)}`;
}

/** The email's text: what came in, with each response's fields. */
export function formEmailText(
  projectName: string,
  rows: readonly StoredSubmission[],
  inboxUrl: string,
): string {
  const listed = rows.slice(0, EMAIL_LISTED);
  const blocks = listed.map((row) => {
    const fields = Object.entries(row.data).map(
      ([name, value]) =>
        `${name}: ${Array.isArray(value) ? value.join(', ') : value}`,
    );
    return [
      row.canceledAt
        ? `Canceled: ${row.form}, ${row.canceledAt.replace('T', ' ').slice(0, 16)} UTC`
        : `${row.form}, ${row.createdAt.replace('T', ' ').slice(0, 16)} UTC`,
      ...fields,
    ].join('\n');
  });
  const more = rows.length - listed.length;
  return [
    `${newsOf(rows)} on ${projectName}.`,
    '',
    blocks.join('\n\n'),
    ...(more > 0 ? ['', `And ${more} more.`] : []),
    '',
    `See them all and export them: ${inboxUrl}`,
    '',
    `To stop these emails, switch them off in the same place.`,
  ].join('\n');
}

/** A reply goes to the visitor, where exactly one response gave an email. */
function replyTo(rows: readonly StoredSubmission[]): string | undefined {
  if (rows.length !== 1) return undefined;
  const value = rows[0]!.data.email;
  return isEmailAddress(value) ? value : undefined;
}

/** Holds rows back from the sweep until `after`, once their email failed. */
async function retryLater(
  db: D1Database,
  ids: readonly string[],
  after: string,
): Promise<void> {
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    await db
      .prepare(
        `UPDATE form_submissions SET notify_after = ?1
          WHERE id IN (${chunk.map((_, n) => `?${n + 2}`).join(', ')})`,
      )
      .bind(after, ...chunk)
      .run();
  }
}

async function markNotified(
  db: D1Database,
  ids: readonly string[],
  at: string,
): Promise<void> {
  // D1 binds up to 100 values a statement.
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    await db
      .prepare(
        `UPDATE form_submissions SET notified_at = ?1
          WHERE id IN (${chunk.map((_, n) => `?${n + 2}`).join(', ')})`,
      )
      .bind(at, ...chunk)
      .run();
  }
}

export interface FormEmailResult {
  sent: number;
  skipped: number;
  failed: number;
}

/**
 * Emails owners about new responses: one email per project per run, to
 * the primary address on their sign-in. A response is marked once it is
 * emailed, or once it will not be (the email is off, the project is gone,
 * it is a day old, or this deployment cannot send). A failed send is
 * tried again on the next run. Never throws for one project's failure.
 */
export async function sendFormEmails(
  env: SiteFormsEnv,
  deps: { fetch?: typeof fetch; now?: () => Date } = {},
): Promise<FormEmailResult> {
  const result: FormEmailResult = { sent: 0, skipped: 0, failed: 0 };
  if (!env.DB) return result;
  const db = env.DB;
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now?.() ?? new Date();
  const waiting = await db
    .prepare(
      `SELECT f.id, f.project_id, f.form, f.data, f.slot, f.created_at,
              f.canceled_at,
              p.user_id, p.name, p.form_email_off
         FROM form_submissions AS f
         LEFT JOIN projects AS p ON p.id = f.project_id
        WHERE f.notified_at IS NULL AND f.status <> '${UNPAID_STATUS}'
          AND (f.notify_after IS NULL OR f.notify_after <= ?2)
        ORDER BY f.created_at LIMIT ?1`,
    )
    .bind(SWEEP_ROWS, now.toISOString())
    .all<WaitingRow>();
  const byProject = new Map<string, WaitingRow[]>();
  for (const row of waiting.results ?? []) {
    const list = byProject.get(row.project_id) ?? [];
    list.push(row);
    byProject.set(row.project_id, list);
  }
  const at = now.toISOString();
  const canSend = Boolean(env.RESEND_API_KEY && env.CLERK_SECRET_KEY);
  let emails = 0;
  for (const [projectId, rows] of byProject) {
    const fresh = rows.filter(
      (row) =>
        now.getTime() - Date.parse(row.canceled_at ?? row.created_at) <
        EMAIL_WINDOW_MS,
    );
    const owner = rows[0]!;
    const stale = rows.filter((row) => !fresh.includes(row));
    if (
      !canSend ||
      !owner.user_id ||
      owner.form_email_off === 1 ||
      fresh.length === 0
    ) {
      await markNotified(
        db,
        rows.map((row) => row.id),
        at,
      );
      result.skipped += rows.length;
      continue;
    }
    if (stale.length > 0) {
      await markNotified(
        db,
        stale.map((row) => row.id),
        at,
      );
      result.skipped += stale.length;
    }
    if (emails >= SWEEP_EMAILS) continue;
    emails += 1;
    const later = () =>
      retryLater(
        db,
        fresh.map((row) => row.id),
        new Date(now.getTime() + EMAIL_RETRY_MS).toISOString(),
      );
    try {
      const user = await fetchClerkUser(env, owner.user_id, fetchImpl);
      if (!user?.email) {
        await later();
        result.failed += 1;
        continue;
      }
      const submissions = fresh.map(viewOf);
      const name = (owner.name ?? 'your site').replace(/[\r\n]+/g, ' ');
      const inbox = `${env.VIBLD_APP_ORIGIN ?? DEFAULT_APP_ORIGIN}/p/${encodeURIComponent(projectId)}?tab=forms`;
      const reply = replyTo(submissions);
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.VIBLD_FORMS_FROM ?? DEFAULT_FORMS_FROM,
          to: user.email,
          subject:
            submissions.length === 1
              ? `${submissions[0]!.canceledAt ? 'Cancellation' : 'New response'} on ${name}: ${submissions[0]!.form}`
              : `${newsOf(submissions)} on ${name}`,
          text: formEmailText(name, submissions, inbox),
          ...(reply ? { reply_to: reply } : {}),
        }),
      });
      if (!response.ok) {
        console.error('forms: email not sent', projectId, response.status);
        await later();
        result.failed += 1;
        continue;
      }
      await markNotified(
        db,
        fresh.map((row) => row.id),
        at,
      );
      result.sent += 1;
    } catch (error) {
      console.error('forms: email failed', projectId, error);
      await later().catch(() => {});
      result.failed += 1;
    }
  }
  return result;
}

/** How many pending refunds one sweep asks Stripe about. */
const REFUND_CHECK_ROWS = 20;

export interface RefundCheckResult {
  succeeded: number;
  failed: number;
}

/**
 * The quarter-hourly check of refunds Stripe accepted but had not sent
 * (D317). One that went through is done; one that failed undoes the
 * refund's mark: the order goes back to new, so the owner sees the visitor
 * was not refunded and can cancel it again (a new attempt, under a new
 * key), and the inbox says the refund failed. A row Stripe will not answer
 * for is left for the next sweep.
 */
export async function checkPendingRefunds(
  env: { DB?: D1Database },
  check: (accountId: string, refundId: string) => Promise<RefundState>,
  now: Date = new Date(),
): Promise<RefundCheckResult> {
  const result: RefundCheckResult = { succeeded: 0, failed: 0 };
  if (!env.DB) return result;
  const db = env.DB;
  const rows = await db
    .prepare(
      `SELECT id, checkout_account, refund_id FROM form_submissions
        WHERE refund_pending = 1 AND refunded_at IS NOT NULL
          AND refund_id IS NOT NULL AND checkout_account IS NOT NULL
        ORDER BY refund_checked_at IS NOT NULL, refund_checked_at, refunded_at
        LIMIT ?1`,
    )
    .bind(REFUND_CHECK_ROWS)
    .all<{ id: string; checkout_account: string; refund_id: string }>();
  for (const row of rows.results ?? []) {
    // Asked now, whatever Stripe answers, so the next sweep starts with the
    // rows asked about least recently.
    await db
      .prepare(
        `UPDATE form_submissions SET refund_checked_at = ?3
          WHERE id = ?1 AND refund_id = ?2`,
      )
      .bind(row.id, row.refund_id, now.toISOString())
      .run();
    let state: RefundState;
    try {
      state = await check(row.checkout_account, row.refund_id);
    } catch (error) {
      console.error('forms: pending refund could not be read', row.id, error);
      continue;
    }
    if (state === 'succeeded') {
      const settled = await db
        .prepare(
          `UPDATE form_submissions SET refund_pending = 0
            WHERE id = ?1 AND refund_id = ?2 AND refund_pending = 1`,
        )
        .bind(row.id, row.refund_id)
        .run();
      if (settled.meta.changes) result.succeeded += 1;
    } else if (state === 'failed') {
      const undone = await db
        .prepare(
          `UPDATE form_submissions
              SET refunded_at = NULL, refund_pending = 0, status = 'new',
                  refund_failed_at = ?3,
                  refund_attempts = refund_attempts + 1
            WHERE id = ?1 AND refund_id = ?2 AND refund_pending = 1`,
        )
        .bind(row.id, row.refund_id, now.toISOString())
        .run();
      if (undone.meta.changes) {
        console.error(
          'forms: order refund failed after Stripe accepted it',
          row.id,
        );
        result.failed += 1;
      }
    }
  }
  return result;
}
