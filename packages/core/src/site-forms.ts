/**
 * Forms on published sites (docs/decisions.md D281): what a site's code
 * writes, what the publish Worker accepts, and what the builder exports.
 *
 * A site posts a form to its own origin, at `/__vibld/forms/<name>`, with
 * named fields and nothing else to set up:
 *
 *     <form method="post" action="/__vibld/forms/volunteer">
 *       <input name="name" required /> <input name="email" type="email" />
 *       <button>Sign up</button>
 *     </form>
 *
 * apps/publish stores each response for the owner, who reads them in the
 * builder's Forms tab, gets an email for new ones and exports them as CSV
 * or JSON. Without a script, the browser is sent back to the page (or to
 * `_next`) with `?submitted=<name>` added. A script that sends the form's
 * own `FormData` with `fetch` gets JSON back instead.
 *
 * A sign-up sheet limits how many responses take each option of one field.
 * The limits are in the site's own files, `public/vibld.forms.json`, so they
 * go wherever the code goes and a visitor cannot send their own:
 *
 *     { "forms": { "potluck": { "slots": { "field": "dish",
 *       "options": { "Main dish": 6, "Salad": 4, "Dessert": 4 } } } } }
 *
 * `GET /__vibld/forms/<name>/slots` answers how many of each are left. A
 * gift list is the same thing with a limit of one per gift.
 *
 * Somebody who takes a place and gives an email address is sent a
 * confirmation with a link to `/__vibld/forms/<name>/cancel` (D328), which
 * gives the place back.
 *
 * Pure: the Workers do the storing and the sending.
 */

/** Where a site posts a form, on its own origin. */
export const FORMS_PATH_PREFIX = '/__vibld/forms/';

/** The limits file, as the built site has it: `public/` in the code. */
export const FORMS_CONFIG_PATH = 'vibld.forms.json';

/** The same file as the project's code has it. */
export const FORMS_CONFIG_SOURCE_PATH = `public/${FORMS_CONFIG_PATH}`;

/** A form's name: lowercase words with hyphens, as it appears in the path. */
export const FORM_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** A field's name, as the inbox and the CSV header show it. */
export const FIELD_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _.:\-[\]]{0,63}$/;

/** The most fields one response keeps. */
export const MAX_FORM_FIELDS = 40;

/** The most characters one field's value keeps. */
export const MAX_FIELD_VALUE_CHARS = 5_000;

/** The largest request body a form may send. */
export const MAX_FORM_BODY_BYTES = 64 * 1024;

/** The most options one sign-up sheet has, and the most each option takes. */
export const MAX_SLOT_OPTIONS = 100;
export const MAX_SLOT_CAPACITY = 10_000;

/** The most responses one project keeps, across its forms. */
export const MAX_STORED_SUBMISSIONS = 10_000;

/** A field only a bot fills in: a response with it is dropped unsaid. */
export const HONEYPOT_FIELD = '_gotcha';

/** Where the browser goes after a plain form post: a path on the site. */
export const NEXT_FIELD = '_next';

/** Where Cloudflare Turnstile puts its token in the form. */
export const TURNSTILE_FIELD = 'cf-turnstile-response';

/** The Turnstile action a form's widget is rendered with and checked for. */
export const FORM_TURNSTILE_ACTION = 'vibld-form';

/** The query parameter a plain form post comes back with. */
export const SUBMITTED_PARAM = 'submitted';

export type FormRoute =
  | { kind: 'submit'; form: string }
  | { kind: 'slots'; form: string }
  | { kind: 'cancel'; form: string };

/** Which form route a path is, or null for any other path. */
export function formRoute(pathname: string): FormRoute | null {
  if (!pathname.startsWith(FORMS_PATH_PREFIX)) return null;
  const rest = pathname.slice(FORMS_PATH_PREFIX.length).replace(/\/$/, '');
  const [form, tail, ...more] = rest.split('/');
  if (!form || !FORM_NAME_PATTERN.test(form) || more.length > 0) return null;
  if (tail === undefined) return { kind: 'submit', form };
  if (tail === 'slots') return { kind: 'slots', form };
  if (tail === 'cancel') return { kind: 'cancel', form };
  return null;
}

export interface SlotOption {
  value: string;
  capacity: number;
}

export interface FormSlots {
  /** The field whose value takes a place. */
  field: string;
  options: SlotOption[];
}

export interface FormConfig {
  slots?: FormSlots;
}

export interface FormsConfig {
  forms: Record<string, FormConfig>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function slotsOf(raw: unknown): FormSlots | undefined {
  if (!isRecord(raw)) return undefined;
  const { field, options } = raw;
  if (typeof field !== 'string' || !FIELD_NAME_PATTERN.test(field)) {
    return undefined;
  }
  if (!isRecord(options)) return undefined;
  const parsed: SlotOption[] = [];
  for (const [value, capacity] of Object.entries(options)) {
    if (parsed.length >= MAX_SLOT_OPTIONS) break;
    if (value.length === 0 || value.length > MAX_FIELD_VALUE_CHARS) continue;
    if (
      !Number.isSafeInteger(capacity) ||
      (capacity as number) < 0 ||
      (capacity as number) > MAX_SLOT_CAPACITY
    ) {
      continue;
    }
    parsed.push({ value, capacity: capacity as number });
  }
  return parsed.length > 0 ? { field, options: parsed } : undefined;
}

/**
 * The limits file, read leniently: a form or an option it cannot read is
 * left out, so a mistake in one does not stop every form on the site. A
 * missing or unreadable file is no limits at all.
 */
export function parseFormsConfig(text: string | undefined): FormsConfig {
  const config: FormsConfig = { forms: {} };
  if (!text) return config;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return config;
  }
  if (!isRecord(raw) || !isRecord(raw.forms)) return config;
  for (const [name, entry] of Object.entries(raw.forms)) {
    if (!FORM_NAME_PATTERN.test(name) || !isRecord(entry)) continue;
    const slots = slotsOf(entry.slots);
    config.forms[name] = slots ? { slots } : {};
  }
  return config;
}

/** One response's fields: a repeated name (checkboxes) keeps every value. */
export type SubmissionData = Record<string, string | string[]>;

export type ReadSubmission =
  | {
      ok: true;
      data: SubmissionData;
      /** The honeypot was filled in: say it worked, keep nothing. */
      bot: boolean;
      token?: string;
      next?: string;
    }
  | { ok: false; error: string };

/** A value that is not text, which is a file the form tried to send. */
function isFileLike(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'size' in value;
}

/**
 * A response's fields, from a form's entries or a JSON object's. Fields
 * that start with `_` or `cf-` are the form's own controls and are not
 * kept; neither are empty ones. Files are refused: a published site has
 * nowhere to keep them.
 */
export function readSubmission(
  entries: Iterable<[string, unknown]>,
): ReadSubmission {
  const data: SubmissionData = {};
  let bot = false;
  let token: string | undefined;
  let next: string | undefined;
  let fields = 0;
  for (const [name, value] of entries) {
    if (isFileLike(value)) {
      if ((value as { size: number }).size === 0) continue;
      return { ok: false, error: 'This form cannot take files.' };
    }
    // JSON can send numbers and checkboxes as true; a form sends text.
    const texts: string[] = [];
    for (const one of Array.isArray(value) ? value : [value]) {
      if (one === null || one === undefined || one === false) continue;
      if (one === true) texts.push('yes');
      else if (typeof one === 'string' || typeof one === 'number') {
        texts.push(String(one).replace(/\0/g, '').trim());
      } else
        return { ok: false, error: `"${name.slice(0, 64)}" must be text.` };
    }
    if (name === HONEYPOT_FIELD) {
      if (texts.some((text) => text.length > 0)) bot = true;
      continue;
    }
    if (name === TURNSTILE_FIELD) {
      token = texts[0];
      continue;
    }
    if (name === NEXT_FIELD) {
      next = texts[0];
      continue;
    }
    if (name.startsWith('_') || name.startsWith('cf-')) continue;
    const kept = texts.filter((text) => text.length > 0);
    if (kept.length === 0) continue;
    if (!FIELD_NAME_PATTERN.test(name)) {
      return {
        ok: false,
        error: `"${name.slice(0, 64)}" is not a field name this form can keep.`,
      };
    }
    if (kept.some((text) => text.length > MAX_FIELD_VALUE_CHARS)) {
      return {
        ok: false,
        error: `"${name}" is longer than ${MAX_FIELD_VALUE_CHARS.toLocaleString('en-US')} characters.`,
      };
    }
    const existing = data[name];
    if (existing === undefined) {
      fields += 1;
      if (fields > MAX_FORM_FIELDS) {
        return {
          ok: false,
          error: `A form can send up to ${MAX_FORM_FIELDS} fields.`,
        };
      }
      data[name] = kept.length === 1 ? kept[0]! : kept;
    } else {
      data[name] = [
        ...(Array.isArray(existing) ? existing : [existing]),
        ...kept,
      ];
    }
  }
  if (!bot && fields === 0) {
    return { ok: false, error: 'The form was sent empty.' };
  }
  return {
    ok: true,
    data,
    bot,
    ...(token ? { token } : {}),
    ...(next ? { next } : {}),
  };
}

const EMAIL_ADDRESS =
  /^[^\s@<>()",;]{1,64}@[^\s@<>()",;]{1,255}\.[^\s@<>()",;]{2,}$/;

export function isEmailAddress(value: unknown): value is string {
  return typeof value === 'string' && EMAIL_ADDRESS.test(value);
}

/**
 * The address a visitor gave, for the confirmation of a sign-up (D328): the
 * field named `email`, or the first whose name says it is one.
 */
export function visitorEmail(data: SubmissionData): string | null {
  if (isEmailAddress(data.email)) return data.email;
  for (const [name, value] of Object.entries(data)) {
    if (/e-?mail/i.test(name) && isEmailAddress(value)) return value;
  }
  return null;
}

export type SlotChoice =
  { ok: true; slot: SlotOption } | { ok: false; error: string };

/** Which option a response takes on a sign-up sheet. */
export function chooseSlot(slots: FormSlots, data: SubmissionData): SlotChoice {
  const value = data[slots.field];
  if (value === undefined) {
    return { ok: false, error: `Choose a "${slots.field}".` };
  }
  if (Array.isArray(value)) {
    return { ok: false, error: `Choose one "${slots.field}".` };
  }
  const slot = slots.options.find((option) => option.value === value);
  if (!slot) {
    return { ok: false, error: `"${value}" is not one of the choices.` };
  }
  return { ok: true, slot };
}

/**
 * A path on the site to send the browser to after a plain post: `_next`
 * where it is one, else the page the form was on, else the home page.
 * Never another origin, so the form cannot be used to bounce a visitor
 * somewhere else.
 */
export function afterSubmitPath(
  next: string | undefined,
  referer: string | null,
  origin: string,
  form: string,
): string {
  for (const candidate of [next, referer]) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate, origin);
      if (url.origin !== origin) continue;
      if (url.pathname.startsWith(FORMS_PATH_PREFIX)) continue;
      url.searchParams.set(SUBMITTED_PARAM, form);
      // One leading slash, so `//evil.example/x` on this origin stays a
      // path here rather than becoming a link to another host.
      const path = url.pathname.replace(/^\/+/, '/');
      return `${path}${url.search}${url.hash}`;
    } catch {
      continue;
    }
  }
  return `/?${SUBMITTED_PARAM}=${encodeURIComponent(form)}`;
}

/**
 * Where the owner has got with a response that carries a status: a quote
 * request (D304) is new until they mark it quoted, then won or lost; a
 * pickup order (D302) is new until it is ready, then picked up, or
 * canceled. `statusesFor` says which a form's responses take.
 */
export const QUOTE_STATUSES = ['new', 'quoted', 'won', 'lost'] as const;
export const ORDER_STATUSES = [
  'new',
  'ready',
  'picked-up',
  'canceled',
] as const;
export const SUBMISSION_STATUSES = [
  'new',
  'quoted',
  'won',
  'lost',
  'ready',
  'picked-up',
  'canceled',
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

/**
 * A pickup order whose payment has not been confirmed: kept out of the
 * inbox, its counts, its export and its email until Stripe says it is paid
 * (D302), and never a status the owner sets.
 */
export const UNPAID_STATUS = 'unpaid';

/**
 * How many unpaid orders one project may hold at a time (D320). Unpaid
 * rows stay out of `MAX_STORED_SUBMISSIONS`, so orders nobody pays for
 * cannot close a site's other forms; this cap bounds them instead, and the
 * settle run drops each one once its Checkout session expires. Set well
 * above what one visitor can keep open: at the order limit (10 a minute
 * per address, an IPv6 /64) a row lives about half an hour, so one address
 * holds about 300 at most, and closing a shop's orders takes several.
 */
export const MAX_UNPAID_ORDERS = 1_000;

/**
 * The SQL condition that counts a row toward `MAX_STORED_SUBMISSIONS`:
 * every response except an unpaid order (D320).
 */
export const STORED_SUBMISSION_SQL = `status <> '${UNPAID_STATUS}'`;

export function isSubmissionStatus(value: unknown): value is SubmissionStatus {
  return (SUBMISSION_STATUSES as readonly unknown[]).includes(value);
}

/**
 * Whether a form takes quote requests, so the inbox shows each response's
 * status: a form named quote or estimate, alone or first ("quote",
 * "estimates", "quote-roofing").
 */
export function isQuoteForm(form: string): boolean {
  return /^(?:quote|estimate)s?(?:-|$)/.test(form);
}

/** The form a pickup order is a response to (D302, D272). */
export const ORDER_FORM = 'order';

export function isOrderForm(form: string): boolean {
  return form === ORDER_FORM;
}

/** The statuses a form's responses take; none for an ordinary form. */
export function statusesFor(form: string): readonly SubmissionStatus[] {
  if (isQuoteForm(form)) return QUOTE_STATUSES;
  if (isOrderForm(form)) return ORDER_STATUSES;
  return [];
}

export interface StoredSubmission {
  id: string;
  form: string;
  createdAt: string;
  slot: string | null;
  status: SubmissionStatus;
  data: SubmissionData;
  /** A paid order vibld refunded when it was canceled (D317). */
  refunded?: boolean;
  /** A refund Stripe accepted for this order and then failed (D317). */
  refundFailed?: boolean;
  /** When the visitor gave their place back (D328). */
  canceledAt?: string;
}

/**
 * One cell, quoted, and with a leading `= + - @` or control character set
 * off by an apostrophe so a spreadsheet shows a visitor's text rather than
 * running it as a formula.
 */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Responses as CSV: when, which form, the status where a quote form or
 * the order form is among them (D304, D302), when a visitor canceled where
 * one did (D328), then one column per field in the order the fields first
 * appear. Repeated values are joined with "; ".
 */
export function submissionsCsv(rows: readonly StoredSubmission[]): string {
  const fields: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const name of Object.keys(row.data)) {
      if (!seen.has(name)) {
        seen.add(name);
        fields.push(name);
      }
    }
  }
  const quotes = rows.some((row) => statusesFor(row.form).length > 0);
  const canceled = rows.some((row) => row.canceledAt);
  const header = [
    'submitted_at',
    'form',
    ...(quotes ? ['status'] : []),
    ...(canceled ? ['canceled_at'] : []),
    ...fields,
  ]
    .map(csvCell)
    .join(',');
  const lines = rows.map((row) =>
    [
      row.createdAt,
      row.form,
      ...(quotes ? [row.status] : []),
      ...(canceled ? [row.canceledAt ?? ''] : []),
      ...fields.map((name) => {
        const value = row.data[name];
        if (value === undefined) return '';
        return Array.isArray(value) ? value.join('; ') : value;
      }),
    ]
      .map(csvCell)
      .join(','),
  );
  return `${[header, ...lines].join('\r\n')}\r\n`;
}

/** A stored row's data column, read back; anything else reads as empty. */
export function parseSubmissionData(text: string): SubmissionData {
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw)) return {};
    const data: SubmissionData = {};
    for (const [name, value] of Object.entries(raw)) {
      if (typeof value === 'string') data[name] = value;
      else if (
        Array.isArray(value) &&
        value.every((one) => typeof one === 'string')
      ) {
        data[name] = value as string[];
      }
    }
    return data;
  } catch {
    return {};
  }
}
