import {
  finishSupabaseConnect,
  startSupabaseConnect,
} from './projects-client.ts';
import type {
  ClientDeps,
  ProjectKeyView,
  ProjectResult,
  SupabaseProjectView,
} from './projects-client.ts';

/**
 * The browser's half of Connect Supabase's round trip (D193,
 * `supabase-connect.ts` in the Worker), shaped like Connect GitHub's
 * (`github-client.ts`): the `state` waits in `sessionStorage` while the
 * browser is at Supabase, and only a return carrying that same `state` is
 * finished. A link somebody else started carries one this browser never
 * stored, so its code is never exchanged.
 */

const STATE_KEY = 'vibld.supabase.state';

/** What Supabase put on the URL, by way of the callback. */
export type SupabaseReturn =
  | { kind: 'code'; code: string; state: string }
  | { kind: 'denied' }
  | { kind: 'incomplete' };

function safeStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Sends the browser to sign in to Supabase, for this project. */
export async function beginSupabaseConnect(
  projectId: string,
  deps: ClientDeps = {},
  storage: Storage | null = safeStorage(),
  go: (url: string) => void = (url) => globalThis.location.assign(url),
): Promise<ProjectResult<true>> {
  const started = await startSupabaseConnect(projectId, deps);
  if (!started.ok) return started;
  try {
    storage?.setItem(STATE_KEY, started.value.state);
  } catch {
    // Without it the return is refused, which says to start again.
  }
  go(started.value.url);
  return { ok: true, value: true };
}

/** The return in a URL fragment, if it is one. */
export function readSupabaseReturn(hash: string): SupabaseReturn | null {
  const params = new URLSearchParams(
    hash.startsWith('#') ? hash.slice(1) : hash,
  );
  const code = params.get('supabase');
  if (!code) return null;
  if (code === 'denied') return { kind: 'denied' };
  const state = params.get('state');
  if (code === 'incomplete' || !state) return { kind: 'incomplete' };
  return { kind: 'code', code, state };
}

/**
 * This page load's return, read once however often this is called, and
 * taken off the address bar: a single-use code left there invites a reload
 * that can only fail. Cached because React runs effects twice in
 * development, and the second pass would find the fragment gone.
 */
let claimed: SupabaseReturn | null = null;
let completion: {
  state: string;
  result: Promise<
    ProjectResult<{ key: ProjectKeyView; projects: SupabaseProjectView[] }>
  >;
} | null = null;

export function claimSupabaseReturn(
  hash: string = globalThis.location?.hash ?? '',
): SupabaseReturn | null {
  const fresh = readSupabaseReturn(hash);
  if (fresh) {
    claimed = fresh;
    try {
      globalThis.history?.replaceState(
        null,
        '',
        globalThis.location.pathname + globalThis.location.search,
      );
    } catch {
      // Nothing here is worth failing the connection over.
    }
  }
  return claimed;
}

const ELSEWHERE =
  'That Supabase sign-in did not start in this browser. Use Connect Supabase again.';

/**
 * Finishes a return, once per `state`, and only for the `state` this
 * browser stored.
 */
export function finishSupabaseReturn(
  projectId: string,
  handoff: { code: string; state: string },
  deps: ClientDeps = {},
  storage: Storage | null = safeStorage(),
): Promise<
  ProjectResult<{ key: ProjectKeyView; projects: SupabaseProjectView[] }>
> {
  if (completion && completion.state === handoff.state) {
    return completion.result;
  }
  let stored: string | null = null;
  try {
    stored = storage?.getItem(STATE_KEY) ?? null;
    storage?.removeItem(STATE_KEY);
  } catch {
    stored = null;
  }
  const result =
    stored !== handoff.state
      ? Promise.resolve({
          ok: false as const,
          failure: { kind: 'failed' as const, message: ELSEWHERE, status: 400 },
        })
      : finishSupabaseConnect(projectId, handoff.code, handoff.state, deps);
  completion = { state: handoff.state, result };
  return result;
}

/**
 * Lets go of this page load's return once its outcome is shown, so a later
 * mount of the panel (a trip to another tab and back) does not show it
 * again over whatever has changed since. Tests use it too, to start each
 * case from nothing.
 */
export function forgetSupabaseReturn(): void {
  claimed = null;
  completion = null;
}
