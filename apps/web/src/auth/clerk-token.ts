/**
 * The framework-free half of Clerk access: everything `remote-provider.ts`
 * and `useBuilderSession.ts` need, with no JSX.
 *
 * That split is not stylistic. `node --test --experimental-strip-types`
 * (this project's test runner) strips TypeScript *types* only -- it does not
 * transform JSX, and errors on it. Anything imported, even transitively,
 * from a `*.test.ts` file must therefore stay JSX-free all the way down. The
 * components that do need JSX (`ClerkRoot`, `AuthStatus`) live in
 * `clerk.tsx` instead, which imports from here rather than the other way
 * round.
 */

import { usablePublishableKey } from './publishable-key.ts';

/**
 * Present only once the deployment has been given a publishable key -- see
 * apps/web/README.md's Clerk setup section. Absent means "not configured
 * yet", not broken: every Clerk-touching component degrades to rendering (or
 * doing) nothing rather than throwing.
 *
 * docs/decisions.md L5: Clerk is now the only thing that gates `/api/plan`
 * and `/api/config` -- Cloudflare Access is off.
 */
export const PUBLISHABLE_KEY =
  usablePublishableKey(import.meta.env?.VITE_CLERK_PUBLISHABLE_KEY) ??
  undefined;

/*
 * `Boolean(key)` before, which called a key of one space configured and
 * handed that space to `ClerkProvider`: not the unconfigured fallback that
 * renders without Clerk on purpose, but a provider that cannot mint a
 * session, on a deployment whose Worker refuses every request without one.
 */
export const clerkConfigured =
  PUBLISHABLE_KEY !== undefined &&
  clerkModeFor(import.meta.env?.VITE_VIBLD_AUTH);

/**
 * Whether a build names Clerk as its sign-in, or names none (D123). A copy
 * built for the owner's password or for Cloudflare Access shows none of
 * Clerk's UI even if a Clerk key is still in its build environment (Codex
 * review of internal PR 337), since its Worker would refuse every Clerk session.
 */
export function clerkModeFor(named: string | undefined): boolean {
  const mode = named?.trim().toLowerCase();
  return !mode || mode === 'clerk';
}

/**
 * Where a signed-out visitor finds the sign-up form rather than the sign-in
 * one. vibld.com's "Sign up" links here (`SITE.signUpUrl`), and so does the
 * link under the sign-in form. The open beta (2026-09-27) is what made it
 * worth a path of its own: until then nobody could sign up unprompted.
 */
export const SIGN_UP_PATH = '/sign-up';

/** Where the sign-up form's "Sign in" goes when it stands in for `/` (D328). */
export const SIGN_IN_PATH = '/sign-in';

/**
 * Which form a signed-out visitor sees. The path decides, except at the
 * root: somebody who arrives there with something waiting to be built came
 * from "Start yours" or a prompt on vibld.com, and most likely has no
 * account yet, so that is the sign-up form (D328).
 */
export function showsSignUp(pathname: string, waiting: boolean): boolean {
  if (isSignUpPath(pathname)) return true;
  if (pathname === SIGN_IN_PATH || pathname.startsWith(`${SIGN_IN_PATH}/`)) {
    return false;
  }
  return waiting;
}

/**
 * Whether this path shows the sign-up form. Anything below it counts too,
 * because Clerk may carry the form's own steps in the path.
 */
export function isSignUpPath(pathname: string): boolean {
  return pathname === SIGN_UP_PATH || pathname.startsWith(`${SIGN_UP_PATH}/`);
}

/**
 * `ClerkProvider` (in clerk.tsx) sets `window.Clerk` -- the SDK's own
 * documented escape hatch for code outside React. Only the slice each
 * function below actually reads is typed here; the rest of Clerk's `Clerk`
 * class is deliberately not modelled.
 */
interface ClerkGlobal {
  session?: { getToken(): Promise<string | null> } | null;
  addListener(callback: (emission: { session?: unknown }) => void): () => void;
}

function clerkGlobal(): ClerkGlobal | undefined {
  return (globalThis as unknown as { Clerk?: ClerkGlobal }).Clerk;
}

/**
 * `remote-provider.ts` is framework-free (ADR-0006-era code that predates
 * any React dependency), so this is read directly rather than threaded
 * through as a prop -- the same reason `PUBLISHABLE_KEY` above is a
 * module-level read, not a context value. It is what Clerk's own "making
 * authenticated requests" guide recommends for a cross-origin `fetch`, which
 * `/api/plan` and `/api/config` are here: the Worker's origin is not
 * `CLERK_FRONTEND_API_URL`'s, so the session cookie never arrives on its
 * own.
 *
 * Returns `null`, not a rejected promise, when signed out or not yet loaded:
 * both are "no token available" to a caller, not an error.
 */
export async function getClerkToken(): Promise<string | null> {
  if (!clerkConfigured) return null;
  const clerk = clerkGlobal();
  if (!clerk?.session) return null;
  return clerk.session.getToken();
}

/**
 * Notifies `callback` whenever the caller signs in or out, so code outside
 * React (`useBuilderSession.ts`) can re-probe `/api/config` the moment a
 * token becomes available -- without this, the model picker would stay
 * empty after signing in through the header's modal until a full reload,
 * because nothing else invalidates the cached probe.
 *
 * `ClerkProvider` loads the underlying SDK asynchronously, so `window.Clerk`
 * is not guaranteed to exist yet when this is called; it is polled briefly
 * rather than missing an early sign-in. Returns an unsubscribe function.
 */
export function onClerkSessionChange(
  callback: (signedIn: boolean) => void,
): () => void {
  if (!clerkConfigured) return () => {};

  let unsubscribe: (() => void) | undefined;
  let cancelled = false;

  const attach = (clerk: ClerkGlobal): void => {
    unsubscribe = clerk.addListener(({ session }) => {
      // `session` is `undefined` while Clerk is still loading its initial
      // state -- not yet a known answer, so it is not reported either way.
      if (session === undefined) return;
      callback(session !== null);
    });
  };

  const existing = clerkGlobal();
  if (existing) {
    attach(existing);
  } else {
    const interval = setInterval(() => {
      if (cancelled) {
        clearInterval(interval);
        return;
      }
      const clerk = clerkGlobal();
      if (clerk) {
        clearInterval(interval);
        attach(clerk);
      }
    }, 50);
  }

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}
