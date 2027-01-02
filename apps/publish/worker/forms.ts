/**
 * Forms on published sites (docs/decisions.md D281): a site posts a form to
 * `/__vibld/forms/<name>` on its own origin, and this keeps the response
 * for its owner. The contract a site's code writes to is in
 * `@vibld/core`'s site-forms.ts; this file is the storing half.
 *
 * Every response passes, in order: the same-origin check (another site
 * cannot post into this inbox through its visitors' browsers), a per-site,
 * per-address rate limit, the honeypot, Cloudflare Turnstile where the site
 * is served under the publish domain, and the sign-up sheet's limit. The
 * limit and the project's own ceiling are checked inside the INSERT, so two
 * visitors cannot both take the last place.
 *
 * Turnstile only under the publish domain, because a widget names the
 * hostnames it may run on and an owner's own domain is not one of them.
 * There the honeypot and the rate limit stand alone.
 *
 * A place on a sign-up sheet can be given back (D328) with the secret in
 * the confirmation apps/web emails (`signup-confirmations.ts`).
 */

import {
  afterSubmitPath,
  chooseSlot,
  FORM_TURNSTILE_ACTION,
  FORMS_CONFIG_PATH,
  FORMS_PATH_PREFIX,
  isOrderForm,
  MAX_FORM_BODY_BYTES,
  MAX_STORED_SUBMISSIONS,
  parseFormsConfig,
  rateLimitAddress,
  readSubmission,
  STORED_SUBMISSION_SQL,
  visitorEmail,
} from '@vibld/core';
import type { FormRoute, FormsConfig, SubmissionData } from '@vibld/core';
import type { PublishD1Database } from './types.ts';

export interface FormsEnv {
  DB: PublishD1Database;
  PUBLISH_HOSTNAME?: string;
  /** The forms widget's site key: public, and set in wrangler.jsonc. */
  FORMS_TURNSTILE_SITE_KEY?: string;
  /** Its secret, a Worker secret. Both or neither turn Turnstile on. */
  FORMS_TURNSTILE_SECRET_KEY?: string;
  /** Responses from one address to one site. */
  FORM_SUBMIT_BURST?: {
    limit(options: { key: string }): Promise<{ success: boolean }>;
  };
}

export interface FormSite {
  slug: string;
  projectId: string;
  /** Reads one of the served revision's files, for the limits file. */
  readFile: (path: string) => Promise<string | undefined>;
}

export interface FormsDeps {
  fetch?: typeof fetch;
  now?: () => Date;
  newId?: () => string;
  newToken?: () => string;
}

const NO_STORE = { 'cache-control': 'no-store' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...NO_STORE },
  });
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
}

/** A page of vibld's own on the site: a heading, and what `body` holds. */
function page(
  title: string,
  heading: string,
  body: string,
  status: number,
  headers: Record<string, string> = {},
): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head><body style="font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem"><h1 style="font-size:1.4rem">${escapeHtml(heading)}</h1>${body}</body></html>`;
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      ...NO_STORE,
      ...headers,
    },
  });
}

/** A plain post's error page: the reason, and the way back. */
function errorPage(message: string, status: number): Response {
  return page(
    'Not sent',
    'Your response was not sent',
    `<p>${escapeHtml(message)}</p><p><a href="javascript:history.back()">Go back</a> and try again.</p>`,
    status,
  );
}

/**
 * Whether the browser is navigating (a plain form post) rather than a
 * script asking for JSON. `Sec-Fetch-Mode` says so where it is sent; an
 * older browser says it by asking for HTML.
 */
export function isPlainPost(headers: Headers): boolean {
  const mode = headers.get('sec-fetch-mode');
  if (mode) return mode === 'navigate';
  const accept = headers.get('accept') ?? '';
  return accept.includes('text/html') && !accept.includes('application/json');
}

/** Whether Turnstile applies to a request on this host. */
export function turnstileApplies(env: FormsEnv, host: string): boolean {
  if (!env.FORMS_TURNSTILE_SITE_KEY || !env.FORMS_TURNSTILE_SECRET_KEY) {
    return false;
  }
  const hostname = env.PUBLISH_HOSTNAME ?? 'vibld-preview.dev';
  return host.toLowerCase().endsWith(`.${hostname}`);
}

async function readConfig(site: FormSite): Promise<FormsConfig> {
  try {
    return parseFormsConfig(await site.readFile(FORMS_CONFIG_PATH));
  } catch (error) {
    console.error('forms: limits file unreadable', site.slug, error);
    return { forms: {} };
  }
}

async function takenPerSlot(
  db: PublishD1Database,
  projectId: string,
  form: string,
): Promise<Map<string, number>> {
  const rows = await db
    .prepare(
      `SELECT slot, COUNT(*) AS taken FROM form_submissions
        WHERE project_id = ?1 AND form = ?2 AND slot IS NOT NULL
        GROUP BY slot`,
    )
    .bind(projectId, form)
    .all<{ slot: string; taken: number }>();
  return new Map(rows.results.map((row) => [row.slot, Number(row.taken)]));
}

async function handleSlots(
  env: FormsEnv,
  site: FormSite,
  form: string,
): Promise<Response> {
  const slots = (await readConfig(site)).forms[form]?.slots;
  if (!slots) return json({ error: 'This form has no limits.' }, 404);
  const taken = await takenPerSlot(env.DB, site.projectId, form);
  return json({
    form,
    field: slots.field,
    options: slots.options.map((option) => {
      const count = taken.get(option.value) ?? 0;
      return {
        value: option.value,
        capacity: option.capacity,
        taken: count,
        left: Math.max(0, option.capacity - count),
      };
    }),
  });
}

/** The request body's fields, or why there are none. */
async function bodyEntries(
  request: Request,
): Promise<
  | { ok: true; entries: [string, unknown][] }
  | { ok: false; error: string; status: number }
> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_FORM_BODY_BYTES) {
    return { ok: false, error: 'The form sent too much.', status: 413 };
  }
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_FORM_BODY_BYTES) {
    return { ok: false, error: 'The form sent too much.', status: 413 };
  }
  const type = (request.headers.get('content-type') ?? '').toLowerCase();
  try {
    if (type.includes('application/json')) {
      const raw: unknown = JSON.parse(new TextDecoder().decode(bytes));
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return { ok: false, error: 'Send the form as an object.', status: 400 };
      }
      return { ok: true, entries: Object.entries(raw) };
    }
    if (
      type.includes('application/x-www-form-urlencoded') ||
      type.includes('multipart/form-data')
    ) {
      const form = await new Request('https://form.invalid/', {
        method: 'POST',
        headers: { 'content-type': request.headers.get('content-type')! },
        body: bytes,
      }).formData();
      return { ok: true, entries: [...form.entries()] };
    }
  } catch {
    return { ok: false, error: 'The form could not be read.', status: 400 };
  }
  return {
    ok: false,
    error: 'Send the form as a form post or JSON.',
    status: 415,
  };
}

async function turnstilePasses(
  env: FormsEnv,
  token: string,
  host: string,
  ip: string | null,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const body = new URLSearchParams({
    secret: env.FORMS_TURNSTILE_SECRET_KEY!,
    response: token,
  });
  if (ip) body.set('remoteip', ip);
  try {
    const response = await fetchImpl(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      },
    );
    const result = (await response.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
    };
    // A token issued to another widget, action or site is refused too.
    return (
      result.success === true &&
      result.action === FORM_TURNSTILE_ACTION &&
      result.hostname === host.toLowerCase()
    );
  } catch (error) {
    console.error('forms: Turnstile unreachable', error);
    return false;
  }
}

async function handleSubmit(
  request: Request,
  env: FormsEnv,
  site: FormSite,
  form: string,
  deps: FormsDeps,
): Promise<Response> {
  const plain = isPlainPost(request.headers);
  const fail = (error: string, status: number): Response =>
    plain ? errorPage(error, status) : json({ ok: false, error }, status);
  const url = new URL(request.url);

  const origin = request.headers.get('origin');
  if (origin !== null && origin !== url.origin) {
    return fail('This form only takes responses from its own site.', 403);
  }

  // Pickup orders (D302) are written by vibld once a visitor starts paying,
  // never posted here: a post to the order form would land in the owner's
  // inbox looking like a paid order.
  if (isOrderForm(form)) {
    return fail("Orders are placed from the site's order page.", 403);
  }

  const ip = request.headers.get('cf-connecting-ip');
  if (env.FORM_SUBMIT_BURST) {
    try {
      const { success } = await env.FORM_SUBMIT_BURST.limit({
        key: `form:${site.slug}:${rateLimitAddress(ip ?? 'unknown')}`,
      });
      if (!success) {
        return fail(
          'Too many responses at once. Wait a minute and try again.',
          429,
        );
      }
    } catch (error) {
      console.error('forms: rate limiter unavailable', error);
    }
  }

  const body = await bodyEntries(request);
  if (!body.ok) return fail(body.error, body.status);
  const read = readSubmission(body.entries);
  if (!read.ok) return fail(read.error, 400);

  const done = (id: string | undefined): Response =>
    plain
      ? new Response(null, {
          status: 303,
          headers: {
            location: afterSubmitPath(
              read.next,
              request.headers.get('referer'),
              url.origin,
              form,
            ),
            ...NO_STORE,
          },
        })
      : json({ ok: true, ...(id ? { id } : {}) });

  // A bot is told it worked, so it learns nothing to try differently.
  if (read.bot) return done(undefined);

  if (turnstileApplies(env, url.host)) {
    if (!read.token) {
      return fail('Complete the check on the form, then send it again.', 400);
    }
    const passed = await turnstilePasses(
      env,
      read.token,
      url.hostname,
      ip,
      deps.fetch ?? fetch,
    );
    if (!passed) {
      return fail('The check on the form did not pass. Try again.', 400);
    }
  }

  const slots = (await readConfig(site)).forms[form]?.slots;
  let slot: { value: string; capacity: number } | null = null;
  if (slots) {
    const chosen = chooseSlot(slots, read.data);
    if (!chosen.ok) return fail(chosen.error, 400);
    slot = chosen.slot;
  }

  // The same answers sent twice take one place (D333): a second press of the
  // button, or a resend after a slow reply. Only where an address was given,
  // and only when every answer matches, so one parent can still sign up two
  // children. A canceled response has no slot, so signing up again works.
  const data = JSON.stringify(read.data);
  const once = slot !== null && visitorEmail(read.data) !== null;

  const id = (deps.newId ?? (() => crypto.randomUUID()))();
  const createdAt = (deps.now?.() ?? new Date()).toISOString();
  const written = await env.DB.prepare(
    `INSERT INTO form_submissions (id, project_id, form, data, slot, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6
      WHERE (SELECT COUNT(*) FROM form_submissions
              WHERE project_id = ?2 AND ${STORED_SUBMISSION_SQL}) < ?7
        AND (?5 IS NULL OR (
              SELECT COUNT(*) FROM form_submissions
               WHERE project_id = ?2 AND form = ?3 AND slot = ?5
            ) < ?8)
        AND (?9 = 0 OR NOT EXISTS (
              SELECT 1 FROM form_submissions
               WHERE project_id = ?2 AND form = ?3 AND slot = ?5 AND data = ?4
            ))`,
  )
    .bind(
      id,
      site.projectId,
      form,
      data,
      slot?.value ?? null,
      createdAt,
      MAX_STORED_SUBMISSIONS,
      slot?.capacity ?? 0,
      once ? 1 : 0,
    )
    .run();
  if (written.meta.changes === 0) {
    if (slot && once) {
      const earlier = await env.DB.prepare(
        `SELECT id FROM form_submissions
          WHERE project_id = ?1 AND form = ?2 AND slot = ?3 AND data = ?4`,
      )
        .bind(site.projectId, form, slot.value, data)
        .first<{ id: string }>();
      if (earlier) return done(earlier.id);
    }
    if (slot) {
      const taken = await takenPerSlot(env.DB, site.projectId, form);
      if ((taken.get(slot.value) ?? 0) >= slot.capacity) {
        return fail(`"${slot.value}" is full. Choose another.`, 409);
      }
    }
    return fail('This site is not taking more responses right now.', 409);
  }
  if (slot) await askToConfirm(env, id, read.data, url.origin, deps);
  return done(id);
}

/** 256 random bits, as the cancel link carries them. */
function randomToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Leaves a sign-up for apps/web to confirm by email (D328), where the
 * visitor gave an address. After the response is kept and apart from it:
 * the place is taken whether or not a confirmation can follow.
 */
async function askToConfirm(
  env: FormsEnv,
  id: string,
  data: SubmissionData,
  origin: string,
  deps: FormsDeps,
): Promise<void> {
  const email = visitorEmail(data);
  if (!email) return;
  try {
    await env.DB.prepare(
      `UPDATE form_submissions
          SET cancel_token = ?2, confirm_to = ?3, site_origin = ?4
        WHERE id = ?1`,
    )
      .bind(id, (deps.newToken ?? randomToken)(), email.toLowerCase(), origin)
      .run();
  } catch (error) {
    console.error('forms: confirmation not queued', id, error);
  }
}

const CANCEL_TOKEN = /^[a-f0-9]{64}$/;

/**
 * Gives a place back (D328). The link in the email opens a page that asks,
 * and only its button cancels, because mail scanners open every link.
 *
 * The response stays, marked and without its slot, so the place is free and
 * the owner can still see who canceled; clearing `notified_at` puts it in
 * the owner's next email. Reads nothing of the site, only the row the
 * secret names, so the link still works once the address has been moved to
 * another project (D238).
 */
export async function handleCancel(
  request: Request,
  env: FormsEnv,
  form: string,
  deps: FormsDeps = {},
): Promise<Response> {
  // The address holds the secret, so nothing linked from here is told it.
  const headers = { 'referrer-policy': 'no-referrer' };
  const home = '<p><a href="/">Go to the page</a></p>';
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
    return json({ error: 'Use GET or POST.' }, 405);
  }
  const url = new URL(request.url);
  const token = url.searchParams.get('t') ?? '';
  const row = CANCEL_TOKEN.test(token)
    ? await env.DB.prepare(
        `SELECT id, slot, canceled_at FROM form_submissions
          WHERE cancel_token = ?1 AND form = ?2`,
      )
        .bind(token, form)
        .first<{
          id: string;
          slot: string | null;
          canceled_at: string | null;
        }>()
    : null;
  if (!row) {
    return page(
      'Link not found',
      'This link does not match a sign-up',
      `<p>The organizer may have removed it already.</p>${home}`,
      404,
      headers,
    );
  }
  const canceled = (): Response =>
    page(
      'Canceled',
      'Your sign-up is canceled',
      `<p>Your place is open for somebody else.</p>${home}`,
      200,
      headers,
    );
  if (row.canceled_at) return canceled();
  if (method !== 'POST') {
    return page(
      'Cancel your sign-up',
      'Cancel your sign-up?',
      `<p>You are signed up for <strong>${escapeHtml(row.slot ?? 'a place')}</strong>. Canceling opens your place for somebody else.</p><form method="post"><button style="font:inherit;padding:.6rem 1.1rem;cursor:pointer">Cancel my sign-up</button></form><p><a href="/">Keep my place</a></p>`,
      200,
      headers,
    );
  }
  const now = (deps.now?.() ?? new Date()).toISOString();
  await env.DB.prepare(
    `UPDATE form_submissions
        SET canceled_at = ?2, slot = NULL, notified_at = NULL,
            notify_after = NULL
      WHERE id = ?1 AND canceled_at IS NULL`,
  )
    .bind(row.id, now)
    .run();
  return canceled();
}

/** A request for a form route on a site: a response, or a slots count. */
export async function handleForm(
  request: Request,
  env: FormsEnv,
  site: FormSite,
  route: FormRoute,
  deps: FormsDeps = {},
): Promise<Response> {
  if (route.kind === 'cancel') {
    return handleCancel(request, env, route.form, deps);
  }
  const method = request.method.toUpperCase();
  if (route.kind === 'slots') {
    if (method !== 'GET' && method !== 'HEAD') {
      return json({ error: 'Use GET.' }, 405);
    }
    return handleSlots(env, site, route.form);
  }
  if (method !== 'POST') {
    return json(
      {
        error: `Send the form with POST to ${FORMS_PATH_PREFIX}${route.form}.`,
      },
      405,
    );
  }
  return handleSubmit(request, env, site, route.form, deps);
}

/** The loader's element id, which also marks a page that has it. */
export const FORMS_LOADER_ID = 'vibld-forms';

/**
 * A small script for each served page under the publish domain: it waits
 * for a form that posts to `/__vibld/forms/`, including one a script draws
 * later, and only then loads Turnstile and renders a widget inside it, so
 * the token goes with the form's own fields. After a script sends a form,
 * the widget is reset, since a token is good once.
 *
 * Most visitors never see the widget, and until one has to tick it, it sits
 * outside the layout: a grid or a one-line form would give it a cell or a
 * gap, and move the button. One who is asked finds it on a line of its own
 * above the send button, with room around it, light or dark as the page
 * behind the form is (the browser's own background, when the page sets
 * none). A form whose button shares a wrapper with its fields gets it at the
 * end instead.
 */
export function formsLoader(siteKey: string): string {
  const key = JSON.stringify(siteKey);
  const action = JSON.stringify(FORM_TURNSTILE_ACTION);
  const prefix = JSON.stringify(FORMS_PATH_PREFIX);
  return `<script id="${FORMS_LOADER_ID}">(function(){var K=${key},A=${action},P=${prefix},q=[],L=0;function f(n){var a=n.getAttribute&&n.getAttribute("action");if(!a)return 0;try{return new URL(a,location.href).pathname.indexOf(P)===0}catch(e){return 0}}function r(){var t=window.turnstile;if(!t)return;while(q.length){var n=q.shift();c(n,t)}}function c(n,t){var d=document.createElement("div");d.setAttribute("data-vibld-turnstile","");d.style.position="absolute";var b=n.querySelector('button[type="submit"],input[type="submit"],button:not([type])');while(b&&b.parentNode!==n)b=b.parentNode;if(b&&(b.matches("button,input")||!b.querySelector('input:not([type="submit"]),select,textarea')))n.insertBefore(d,b);else n.appendChild(d);g(n,t.render(d,{sitekey:K,action:A,appearance:"interaction-only",theme:h(n),"before-interactive-callback":function(){d.style.cssText="margin:12px 0;flex:none;width:100%;grid-column:1/-1";if(getComputedStyle(n).flexDirection==="row")n.style.flexWrap="wrap"}}))}function h(e){try{var x=document.createElement("canvas").getContext("2d");for(;e&&e.nodeType===1;e=e.parentNode){x.clearRect(0,0,1,1);x.fillStyle=getComputedStyle(e).backgroundColor;x.fillRect(0,0,1,1);var m=x.getImageData(0,0,1,1).data;if(m[3]>127)return m[0]*.299+m[1]*.587+m[2]*.114<128?"dark":"light"}var k=getComputedStyle(document.documentElement).colorScheme;if(!/dark/.test(k))return"light";if(!/light/.test(k))return"dark"}catch(_){}return"auto"}function g(n,id){n.addEventListener("submit",function(){setTimeout(function(){try{window.turnstile.reset(id)}catch(e){}},0)})}function s(n){if(n.__vibldTs||!f(n))return;n.__vibldTs=1;q.push(n);if(window.turnstile)return r();if(L)return;L=1;window.__vibldTsReady=r;var e=document.createElement("script");e.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__vibldTsReady";e.async=1;document.head.appendChild(e)}function w(root){if(root.tagName==="FORM")s(root);if(root.querySelectorAll){var l=root.querySelectorAll("form");for(var i=0;i<l.length;i++)s(l[i])}}w(document);new MutationObserver(function(m){for(var i=0;i<m.length;i++){var a=m[i].addedNodes;for(var j=0;j<a.length;j++)if(a[j].nodeType===1)w(a[j]);if(m[i].type==="attributes")w(m[i].target)}}).observe(document.documentElement,{childList:1,subtree:1,attributes:1,attributeFilter:["action"]})})();</script>`;
}

/** The page with the loader before its last `</body>`, once. */
export function injectFormsLoader(html: string, siteKey: string): string {
  if (html.includes(`id="${FORMS_LOADER_ID}"`)) return html;
  const close = html.toLowerCase().lastIndexOf('</body');
  if (close === -1) return html;
  return `${html.slice(0, close)}${formsLoader(siteKey)}${html.slice(close)}`;
}
