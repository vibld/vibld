import {
  rateLimitAddress,
  sameSecret,
  SITE_ACCESS_COOKIE,
  SITE_LINK_PARAM,
  siteAccessToken,
  verifySitePassword,
} from '@vibld/core';
import type { SiteAccess } from './publish-store.ts';
import { isNavigation } from './resolve-path.ts';

/**
 * Invite-only sites (D196, D295): the gate in front of a site whose owner
 * chose a private link or a password.
 *
 * A visitor who gets in keeps a cookie (`siteAccessToken`), an HMAC of the
 * slug keyed by the site's link key or password hash, so this Worker keeps
 * no session and needs no secret of its own, and a new link or password
 * turns every cookie handed out before it off. The cookie is the host's
 * own, so a site reached on the owner's domain asks once there too.
 *
 * Everything the gate answers is `no-store` and `noindex`: a private
 * site's form must not be cached as its page, and must not be indexed as
 * what the site is.
 */

/** Where the password form posts. Only a password site answers it. */
export const ACCESS_PATH = '/__vibld/access';

/** A month: guests come back to a wedding site more than once. */
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export interface AccessLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * Undefined when the request may go on to the site, or the response that
 * stands in for it: the password form, a redirect that sets the cookie, or
 * a page saying the site is private.
 */
export async function gate(
  request: Request,
  slug: string,
  access: SiteAccess,
  limiter: AccessLimiter | undefined,
): Promise<Response | undefined> {
  if (access.mode === 'public') return undefined;
  const url = new URL(request.url);
  const secure = url.protocol === 'https:';
  const { secret } = access;
  const token = secret ? await siteAccessToken(secret, slug) : undefined;
  const cookie = readCookie(request.headers.get('cookie'), SITE_ACCESS_COOKIE);
  if (token && cookie && sameSecret(cookie, token)) return undefined;

  if (access.mode === 'link') {
    const key = url.searchParams.get(SITE_LINK_PARAM);
    if (secret && token && key && sameSecret(key, secret)) {
      // Into the site, at the same address without the key, so the key is
      // not left in the address bar, the history or a copied link.
      url.searchParams.delete(SITE_LINK_PARAM);
      return letIn(onSite(url), token, secure);
    }
    return closed(request, 'link');
  }

  if (url.pathname === ACCESS_PATH && request.method === 'POST') {
    const form = await request.formData().catch(() => undefined);
    const password = form?.get('password');
    const next = safeNext(form?.get('next'), url);
    if (!(await allowed(limiter, slug, request))) {
      return passwordForm(
        next,
        'Too many tries. Wait a minute and try again.',
        429,
      );
    }
    if (
      secret &&
      token &&
      typeof password === 'string' &&
      (await verifySitePassword(password, secret))
    ) {
      return letIn(next, token, secure);
    }
    return passwordForm(next, 'That password is not right.', 401);
  }
  if (!secret) return closed(request, 'password');
  return isNavigation(request.headers)
    ? passwordForm(`${url.pathname}${url.search}`, undefined, 401)
    : plain('Password required.', 401);
}

/** The cookie a request carries under `name`, or undefined. */
export function readCookie(
  header: string | null,
  name: string,
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at === -1) continue;
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

/** A path on this site to go back to, never somewhere else. */
function safeNext(value: unknown, url: URL): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/';
  try {
    const next = new URL(value, url.origin);
    if (next.origin !== url.origin) return '/';
    return onSite(next);
  } catch {
    return '/';
  }
}

/**
 * `target`'s path and query, starting with exactly one slash. A path that
 * normalizes to `//host/...` would otherwise be read by the browser as
 * another host's address.
 */
function onSite(target: URL): string {
  return `${target.pathname.replace(/^[/\\]+/, '/')}${target.search}`;
}

/**
 * Per visitor and site, so one guest's typos do not lock out the others,
 * and gives way when it cannot be asked, as the render limiter does.
 */
async function allowed(
  limiter: AccessLimiter | undefined,
  slug: string,
  request: Request,
): Promise<boolean> {
  if (!limiter) return true;
  const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown';
  try {
    const { success } = await limiter.limit({
      key: `site-access:${slug}:${rateLimitAddress(visitor)}`,
    });
    return success;
  } catch (error) {
    console.error('publish: access limiter unavailable', error);
    return true;
  }
}

const PRIVATE_HEADERS = {
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex',
};

function letIn(location: string, token: string, secure: boolean): Response {
  return new Response(null, {
    status: 303,
    headers: {
      ...PRIVATE_HEADERS,
      location,
      'set-cookie': [
        `${SITE_ACCESS_COOKIE}=${token}`,
        'Path=/',
        `Max-Age=${COOKIE_MAX_AGE}`,
        'HttpOnly',
        'SameSite=Lax',
        ...(secure ? ['Secure'] : []),
      ].join('; '),
    },
  });
}

function plain(text: string, status: number): Response {
  return new Response(text, {
    status,
    headers: {
      ...PRIVATE_HEADERS,
      'content-type': 'text/plain; charset=utf-8',
    },
  });
}

function closed(request: Request, mode: 'link' | 'password'): Response {
  const message =
    mode === 'link'
      ? 'This site is private. Open it with the link you were sent.'
      : 'This site is private.';
  if (!isNavigation(request.headers)) return plain(message, 403);
  return page(
    'Private site',
    `<h1>This site is private</h1><p>${
      mode === 'link'
        ? 'Open it with the link you were sent. If it stopped working, ask whoever sent it for a new one.'
        : 'Ask whoever sent you here how to get in.'
    }</p>`,
    403,
  );
}

function passwordForm(
  next: string,
  error: string | undefined,
  status: number,
): Response {
  return page(
    'Password required',
    `<h1>This site is private</h1>
<p>Enter the password you were given.</p>
<form method="post" action="${ACCESS_PATH}">
<input type="hidden" name="next" value="${escapeHtml(next)}">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
<button type="submit">Open the site</button>
</form>`,
    status,
  );
}

function page(title: string, body: string, status: number): Response {
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title}</title>
<style>
:root { color-scheme: light dark; font-family: system-ui, sans-serif; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: Canvas; color: CanvasText; }
main { width: min(22rem, calc(100% - 2rem)); }
h1 { font-size: 1.4rem; margin: 0 0 0.5rem; }
p { line-height: 1.5; }
form { display: grid; gap: 0.5rem; margin-top: 1rem; }
input[type="password"] { font: inherit; padding: 0.6rem; border: 1px solid GrayText; border-radius: 0.4rem; }
button { font: inherit; padding: 0.6rem; border: 0; border-radius: 0.4rem; background: CanvasText; color: Canvas; cursor: pointer; }
.error { color: #c62828; margin: 0; }
</style>
</head>
<body><main>${body}</main></body>
</html>`,
    {
      status,
      headers: {
        ...PRIVATE_HEADERS,
        'content-type': 'text/html; charset=utf-8',
      },
    },
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
