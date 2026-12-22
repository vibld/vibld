import { DEFAULT_PROJECT_NAME, FORMS_PATH_PREFIX } from '@vibld/core';

import { DEFAULT_FORMS_FROM } from './site-forms.ts';
import type { FormEmailResult, SiteFormsEnv } from './site-forms.ts';

/**
 * The email to somebody who took a place on a sign-up sheet
 * (docs/decisions.md D328): what they signed up for, and a link that gives
 * the place back. apps/publish leaves the row for it
 * (`apps/publish/worker/forms.ts`, `askToConfirm`) and answers the link.
 *
 * Anybody can type anybody's address into a public form, so this is written
 * to be no use for bothering people: it repeats nothing the visitor typed,
 * only the owner's own project name and the option chosen; one address is
 * sent a few a day at most, across every site; and one project a bounded
 * number.
 */

/** Confirmations one address, and one project, are sent in a day. */
export const CONFIRMATIONS_PER_ADDRESS = 5;
export const CONFIRMATIONS_PER_PROJECT = 500;

/** Rows one run of the every-minute sweep takes. */
const SWEEP_ROWS = 40;

const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 15 * 60 * 1000;

/** The most of a name or an option a subject line repeats. */
const SUBJECT_PART_CHARS = 80;

interface WaitingSignup {
  id: string;
  project_id: string;
  form: string;
  slot: string | null;
  created_at: string;
  cancel_token: string;
  confirm_to: string;
  site_origin: string;
  name: string | null;
  confirm_email_off: number | null;
}

function oneLine(text: string, max = SUBJECT_PART_CHARS): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

export function confirmationEmail(signup: {
  form: string;
  slot: string | null;
  token: string;
  origin: string;
  projectName: string | null;
}): { subject: string; text: string } {
  // A project nobody has named is called by the address people know.
  const site = oneLine(
    signup.projectName && signup.projectName !== DEFAULT_PROJECT_NAME
      ? signup.projectName
      : new URL(signup.origin).host,
  );
  const place = oneLine(signup.slot ?? 'a place');
  const cancel = `${signup.origin}${FORMS_PATH_PREFIX}${signup.form}/cancel?t=${signup.token}`;
  return {
    subject: `You are signed up: ${place}, ${site}`,
    text: [
      `You are signed up for ${place} on ${site}.`,
      '',
      `See the details: ${signup.origin}/`,
      '',
      `Cannot make it, or did not sign up? Cancel here to open the place for somebody else: ${cancel}`,
      '',
      'Replies to this email are not read. To reach the organizer, use the contact on the page.',
    ].join('\n'),
  };
}

export async function sendSignupConfirmations(
  env: SiteFormsEnv,
  deps: { fetch?: typeof fetch; now?: () => Date } = {},
): Promise<FormEmailResult> {
  const result: FormEmailResult = { sent: 0, skipped: 0, failed: 0 };
  if (!env.DB) return result;
  const db = env.DB;
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now?.() ?? new Date();
  const at = now.toISOString();
  const dayAgo = new Date(now.getTime() - DAY_MS).toISOString();
  const waiting = await db
    .prepare(
      `SELECT f.id, f.project_id, f.form, f.slot, f.created_at, f.cancel_token,
              f.confirm_to, f.site_origin, p.name, p.confirm_email_off
         FROM form_submissions AS f
         LEFT JOIN projects AS p ON p.id = f.project_id
        WHERE f.cancel_token IS NOT NULL AND f.confirm_state IS NULL
          AND (f.confirm_after IS NULL OR f.confirm_after <= ?2)
        ORDER BY f.created_at LIMIT ?1`,
    )
    .bind(SWEEP_ROWS, at)
    .all<WaitingSignup>();

  for (const row of waiting.results ?? []) {
    try {
      // Claimed before it is sent, so two runs that overlap cannot both
      // send it. Refused where it should not go: canceled meanwhile, its
      // project gone, switched off, a day old, or over a limit.
      const wanted =
        Boolean(env.RESEND_API_KEY) &&
        row.name !== null &&
        row.confirm_email_off !== 1 &&
        row.created_at > dayAgo;
      const claimed = wanted
        ? await db
            .prepare(
              `UPDATE form_submissions SET confirm_state = 'sent', confirm_at = ?2
                WHERE id = ?1 AND confirm_state IS NULL AND canceled_at IS NULL
                  AND (SELECT COUNT(*) FROM form_submissions
                        WHERE confirm_to = ?3 AND confirm_state = 'sent'
                          AND confirm_at > ?4) < ?5
                  AND (SELECT COUNT(*) FROM form_submissions
                        WHERE project_id = ?6 AND confirm_state = 'sent'
                          AND confirm_at > ?4) < ?7`,
            )
            .bind(
              row.id,
              at,
              row.confirm_to,
              dayAgo,
              CONFIRMATIONS_PER_ADDRESS,
              row.project_id,
              CONFIRMATIONS_PER_PROJECT,
            )
            .run()
        : null;
      if (!claimed?.meta.changes) {
        await db
          .prepare(
            `UPDATE form_submissions SET confirm_state = 'skipped', confirm_at = ?2
              WHERE id = ?1 AND confirm_state IS NULL`,
          )
          .bind(row.id, at)
          .run();
        result.skipped += 1;
        continue;
      }
      if (await send(env, row, fetchImpl)) {
        result.sent += 1;
        continue;
      }
      await db
        .prepare(
          `UPDATE form_submissions
              SET confirm_state = NULL, confirm_at = NULL, confirm_after = ?2
            WHERE id = ?1`,
        )
        .bind(row.id, new Date(now.getTime() + RETRY_MS).toISOString())
        .run();
      result.failed += 1;
    } catch (error) {
      console.error('signup confirmation failed', row.id, error);
      result.failed += 1;
    }
  }
  return result;
}

async function send(
  env: SiteFormsEnv,
  row: WaitingSignup,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        // A send whose answer was lost and is tried again is one email.
        'Idempotency-Key': `signup-${row.id}`,
      },
      body: JSON.stringify({
        from: env.VIBLD_FORMS_FROM ?? DEFAULT_FORMS_FROM,
        to: row.confirm_to,
        ...confirmationEmail({
          form: row.form,
          slot: row.slot,
          token: row.cancel_token,
          origin: row.site_origin,
          projectName: row.name,
        }),
      }),
    });
    if (!response.ok) {
      console.error('signup confirmation not sent', row.id, response.status);
    }
    return response.ok;
  } catch (error) {
    console.error('signup confirmation not sent', row.id, error);
    return false;
  }
}
