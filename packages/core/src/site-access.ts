/**
 * Who may open a published site (docs/decisions.md D196, D295).
 *
 * Three modes, chosen by the owner and saved on the project:
 *
 * - `public`: anyone, as every site was before.
 * - `link`: anyone holding the site's private link, which is the address
 *   with `?key=<key>`. The key is random and the owner can make a new one,
 *   which turns every link already sent off.
 * - `password`: anyone who types the password the owner set.
 *
 * apps/web stores the password as a PBKDF2 hash (`hashSitePassword`), never
 * the password itself. apps/publish checks a visitor against it
 * (`verifySitePassword`) and then sets a cookie whose value is an HMAC of
 * the site's address keyed by that hash or by the link's key
 * (`siteAccessToken`). So the cookie needs no secret of its own, and a new
 * password or a new link turns every cookie handed out before it off.
 *
 * Web Crypto only, so the same code runs in both Workers and in Node.
 */

export type SiteAccessMode = 'public' | 'link' | 'password';

export const SITE_ACCESS_MODES: readonly SiteAccessMode[] = [
  'public',
  'link',
  'password',
];

export function isSiteAccessMode(value: unknown): value is SiteAccessMode {
  return (
    typeof value === 'string' &&
    (SITE_ACCESS_MODES as readonly string[]).includes(value)
  );
}

/** Long enough to resist guessing at the rate apps/publish allows. */
export const SITE_PASSWORD_MIN = 6;
export const SITE_PASSWORD_MAX = 200;

/** The query parameter a private link carries its key in. */
export const SITE_LINK_PARAM = 'key';

/** The cookie a visitor who got in keeps. */
export const SITE_ACCESS_COOKIE = 'vibld_site_access';

/**
 * The most Cloudflare Workers allow for PBKDF2. Each check costs a few
 * milliseconds of CPU, which is what a password form can afford.
 */
const ITERATIONS = 100_000;

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return undefined;
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}

/** Equal strings, compared in time that does not depend on where they differ. */
export function sameSecret(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return difference === 0;
}

/** What is wrong with a password the owner typed, or undefined. */
export function sitePasswordProblem(password: unknown): string | undefined {
  if (typeof password !== 'string') return 'The password must be text.';
  if (password.length < SITE_PASSWORD_MIN) {
    return `The password must be at least ${SITE_PASSWORD_MIN} characters.`;
  }
  if (password.length > SITE_PASSWORD_MAX) {
    return `The password must be at most ${SITE_PASSWORD_MAX} characters.`;
  }
  return undefined;
}

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

/** `pbkdf2-sha256$<iterations>$<salt>$<hash>`, salt and hash in base64url. */
export async function hashSitePassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  return `pbkdf2-sha256$${ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(hash)}`;
}

/** Whether `password` is the one `stored` was made from. */
export async function verifySitePassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [scheme, rounds, saltText, hashText] = stored.split('$');
  const iterations = Number(rounds);
  const salt = saltText === undefined ? undefined : fromBase64Url(saltText);
  if (
    scheme !== 'pbkdf2-sha256' ||
    !Number.isSafeInteger(iterations) ||
    iterations < 1 ||
    iterations > ITERATIONS ||
    !salt ||
    hashText === undefined
  ) {
    return false;
  }
  const hash = await derive(password, salt, iterations);
  return sameSecret(toBase64Url(hash), hashText);
}

/** A new private link's key: 24 random bytes, 32 characters. */
export function newSiteLinkKey(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(24)));
}

/**
 * The cookie value that lets a visitor into the site at `slug`: an HMAC of
 * the slug keyed by the site's password hash or link key. Bound to the
 * slug so a cookie from one site is no use on another.
 */
export async function siteAccessToken(
  secret: string,
  slug: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`vibld-site-access:${slug}`),
  );
  return toBase64Url(new Uint8Array(mac));
}
