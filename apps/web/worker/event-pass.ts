/**
 * The Event pass (docs/decisions.md D297, D298): one payment, no renewal,
 * that gives one project 12 months of what a paid plan gives a site.
 *
 * While a project's pass is in force, and whatever the account's plan:
 *
 * - it may connect its own domain (D189, `domain-handlers.ts`), and the
 *   nightly check keeps it connected;
 * - it does not count toward the account's active projects
 *   (`project-handlers.ts`), so a Free account keeps its three for
 *   everything else.
 *
 * The pass's credit is an ordinary top-up (`billing_topups`), so it is
 * spent and refunded as any top-up is. When the pass ends, the project is a
 * normal project again, as when a plan ends: the nightly check disconnects
 * its domain and the site goes on at its vibld address.
 */

/** How long one pass lasts. Buying another adds the same again. */
export const EVENT_PASS_MONTHS = 12;

/** The model credit a pass includes, in US cents ($8, as a top-up gives). */
export const EVENT_PASS_CREDIT_USD_CENTS = 800;

/** The Checkout metadata that names the project a pass is for. */
export const EVENT_PASS_PROJECT_METADATA_KEY = 'vibld_event_pass_project';

export interface EventPass {
  projectId: string;
  userId: string;
  /** ISO 8601, exclusive: the end of the last pass bought. */
  endsAt: string;
}

/** `months` calendar months after `iso`, clamped to the month's last day. */
export function addMonths(iso: string, months: number): string {
  const at = new Date(iso);
  const day = at.getUTCDate();
  at.setUTCDate(1);
  at.setUTCMonth(at.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0),
  ).getUTCDate();
  at.setUTCDate(Math.min(day, last));
  return at.toISOString();
}

export class EventPassStore {
  #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  /**
   * Record a pass bought for a project. It starts where the project's
   * latest pass in force ends, or now, so a second pass adds 12 months
   * rather than overlapping the first.
   *
   * Keyed on the Checkout Session, so a redelivered event changes nothing.
   * Two passes for one project settling in the same instant could both
   * start now; that needs two Checkouts for one project paid at once, and
   * would cost the owner the overlap: rare enough not to lock for.
   */
  async record(
    stripeCheckoutSessionId: string,
    userId: string,
    projectId: string,
    now: string,
  ): Promise<void> {
    const latest = await this.#db
      .prepare(
        `SELECT MAX(ends_at) AS ends_at FROM project_passes
          WHERE project_id = ?1 AND revoked_at IS NULL AND ends_at > ?2
            AND stripe_checkout_session_id != ?3`,
      )
      .bind(projectId, now, stripeCheckoutSessionId)
      .first<{ ends_at: string | null }>();
    const startsAt = latest?.ends_at ?? now;
    await this.#db
      .prepare(
        `INSERT INTO project_passes
           (stripe_checkout_session_id, project_id, user_id, starts_at,
            ends_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(stripe_checkout_session_id) DO NOTHING`,
      )
      .bind(
        stripeCheckoutSessionId,
        projectId,
        userId,
        startsAt,
        addMonths(startsAt, EVENT_PASS_MONTHS),
        now,
      )
      .run();
  }

  /** End a pass whose payment was refunded or disputed. */
  async revoke(stripeCheckoutSessionId: string, now: string): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE project_passes SET revoked_at = COALESCE(revoked_at, ?2)
          WHERE stripe_checkout_session_id = ?1`,
      )
      .bind(stripeCheckoutSessionId, now)
      .run();
  }

  /**
   * The project's pass in force at `now`, with the end of the last one
   * bought, or null for none.
   */
  async forProject(projectId: string, now: string): Promise<EventPass | null> {
    const row = await this.#db
      .prepare(
        `SELECT project_id, user_id, MAX(ends_at) AS ends_at
           FROM project_passes
          WHERE project_id = ?1 AND revoked_at IS NULL
            AND ends_at > ?2
          GROUP BY project_id, user_id
          HAVING MIN(starts_at) <= ?2`,
      )
      .bind(projectId, now)
      .first<{ project_id: string; user_id: string; ends_at: string }>();
    return row
      ? { projectId: row.project_id, userId: row.user_id, endsAt: row.ends_at }
      : null;
  }

  /** Whether the project is the account's own and not archived. */
  async owns(userId: string, projectId: string): Promise<boolean> {
    const row = await this.#db
      .prepare(
        `SELECT 1 AS ok FROM projects
          WHERE id = ?1 AND user_id = ?2 AND archived_at IS NULL`,
      )
      .bind(projectId, userId)
      .first<{ ok: number }>();
    return row !== null;
  }

  /** The account's projects whose pass is in force at `now`. */
  async liveProjectIds(userId: string, now: string): Promise<string[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT DISTINCT project_id FROM project_passes
          WHERE user_id = ?1 AND revoked_at IS NULL
            AND starts_at <= ?2 AND ends_at > ?2`,
      )
      .bind(userId, now)
      .all<{ project_id: string }>();
    return results.map((row) => row.project_id);
  }
}

/** A pass ending this many days from now gets a reminder, once each. */
export const EVENT_PASS_REMINDER_DAYS = [30, 7] as const;

/** Reminders sent a night, so the pass costs the same however many end. */
const REMINDERS_PER_NIGHT = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface EventPassReminder {
  sessionId: string;
  userId: string;
  projectId: string;
  projectName: string;
  endsAt: string;
  days: (typeof EVENT_PASS_REMINDER_DAYS)[number];
}

/**
 * The passes due a reminder: the last one bought for each project, ending
 * within 30 days (or 7) and not yet told so. An earlier pass a later one
 * extends is not ending, so it is never named.
 */
export async function dueReminders(
  db: D1Database,
  now: string,
  limit = REMINDERS_PER_NIGHT,
): Promise<EventPassReminder[]> {
  const due: EventPassReminder[] = [];
  // 7 days first, so a pass bought with under a month left is told the
  // nearer date rather than the 30-day one.
  for (const days of [...EVENT_PASS_REMINDER_DAYS].sort((a, b) => a - b)) {
    const column = days === 7 ? 'reminded_7_at' : 'reminded_30_at';
    const by = new Date(Date.parse(now) + days * DAY_MS).toISOString();
    const { results } = await db
      .prepare(
        `SELECT pass.stripe_checkout_session_id, pass.user_id,
                pass.project_id, pass.ends_at, p.name
           FROM project_passes AS pass
           JOIN projects AS p ON p.id = pass.project_id
          WHERE pass.revoked_at IS NULL AND pass.${column} IS NULL
            AND pass.ends_at > ?1 AND pass.ends_at <= ?2
            AND pass.reminded_7_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM project_passes AS later
               WHERE later.project_id = pass.project_id
                 AND later.revoked_at IS NULL
                 AND later.ends_at > pass.ends_at)
          ORDER BY pass.ends_at
          LIMIT ?3`,
      )
      .bind(now, by, limit - due.length)
      .all<{
        stripe_checkout_session_id: string;
        user_id: string;
        project_id: string;
        ends_at: string;
        name: string;
      }>();
    for (const row of results) {
      if (due.some((d) => d.sessionId === row.stripe_checkout_session_id)) {
        continue;
      }
      due.push({
        sessionId: row.stripe_checkout_session_id,
        userId: row.user_id,
        projectId: row.project_id,
        projectName: row.name,
        endsAt: row.ends_at,
        days,
      });
    }
    if (due.length >= limit) break;
  }
  return due;
}

/**
 * Tell owners their Event pass is ending (D297): 30 days before, and 7.
 *
 * Marked as sent only once the send succeeded, so a failed send is tried
 * again the next night. The 7-day reminder also marks the 30-day one, so a
 * pass that reached 7 days without the first never sends it late.
 */
export async function remindEndingPasses(
  db: D1Database,
  deps: {
    emailOf: (userId: string) => Promise<string | null>;
    send: (message: {
      to: string;
      subject: string;
      text: string;
    }) => Promise<boolean>;
    now?: () => Date;
  },
): Promise<{ due: number; sent: number }> {
  const now = (deps.now ?? (() => new Date()))().toISOString();
  const due = await dueReminders(db, now);
  let sent = 0;
  for (const reminder of due) {
    const to = await deps.emailOf(reminder.userId);
    if (!to) continue;
    const date = new Date(reminder.endsAt).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const ok = await deps.send({
      to,
      subject: `Your Event pass for ${reminder.projectName} ends ${date}`,
      text: [
        `The Event pass for "${reminder.projectName}" ends on ${date}.`,
        '',
        'After that the site stays published at its vibld address, and its own domain is disconnected unless your account is on the Build or Ship plan.',
        '',
        'To keep it for another 12 months, buy another Event pass from the Ship menu at https://app.vibld.com.',
      ].join('\n'),
    });
    if (!ok) continue;
    sent += 1;
    await db
      .prepare(
        reminder.days === 7
          ? `UPDATE project_passes
                SET reminded_7_at = ?2,
                    reminded_30_at = COALESCE(reminded_30_at, ?2)
              WHERE stripe_checkout_session_id = ?1`
          : `UPDATE project_passes SET reminded_30_at = ?2
              WHERE stripe_checkout_session_id = ?1`,
      )
      .bind(reminder.sessionId, now)
      .run();
  }
  return { due: due.length, sent };
}

/** Where an Event pass reminder comes from; replies go to support. */
export const EVENT_PASS_REMINDER_FROM =
  'vibld <notices@notifications.vibld.com>';

/**
 * Sends one reminder through Resend, the provider the alerts use. False
 * when it is not configured or Resend refuses, which leaves the reminder
 * due for the next night.
 */
export function resendSender(
  env: { RESEND_API_KEY?: string; VIBLD_NOTICE_FROM?: string },
  fetchImpl: typeof fetch = fetch,
) {
  return async (message: {
    to: string;
    subject: string;
    text: string;
  }): Promise<boolean> => {
    if (!env.RESEND_API_KEY) return false;
    try {
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.VIBLD_NOTICE_FROM ?? EVENT_PASS_REMINDER_FROM,
          reply_to: 'support@vibld.com',
          ...message,
        }),
        signal: AbortSignal.timeout(8_000),
      });
      return response.ok;
    } catch {
      return false;
    }
  };
}
