import type { ProjectFile } from '@vibld/core';
import { getClerkToken } from '../auth/clerk-token.ts';

/**
 * Calls the Worker's `/api/publish` (ADR-0010; docs/decisions.md L40).
 *
 * JSX-free for the same reason `preview-client.ts` and `billing-client.ts`
 * are (see the latter's own doc comment): this project's test runner
 * strips TypeScript types only and errors on JSX. `PublishButton.tsx` is
 * the JSX half that calls this from React.
 */

export type PublishResult =
  | { ok: true; slug: string; url: string; skipped: string[] }
  | {
      ok: false;
      error: string;
      /**
       * Set when this answer does not say the publish failed (D239):
       * `lost` when no answer from the Worker arrived (an error page from
       * in between, or a reply that could not be read), `busy` when another
       * build still held the lock, which is often an earlier publish of the
       * same project whose reply was lost. Either way the site may yet go
       * live, and `waitForPublish` is how the caller finds out.
       */
      unsure?: 'lost' | 'busy';
    };

async function authHeaders(
  getToken: () => Promise<string | null>,
): Promise<Record<string, string>> {
  const token = await getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const SIGN_IN_FAILED =
  'Your sign-in could not be checked, so nothing was published. Reload the page and try again.';

/** The Worker's own refusal, or null for anything else (an edge error page). */
async function problemOf(
  response: Response,
): Promise<{ error: string; reason?: unknown } | null> {
  const problem: unknown = await response.json().catch(() => null);
  return typeof problem === 'object' &&
    problem !== null &&
    typeof (problem as { error?: unknown }).error === 'string'
    ? (problem as { error: string; reason?: unknown })
    : null;
}

const REQUEST_FAILED = 'The publish request failed. Try again shortly.';

async function errorMessage(response: Response): Promise<string> {
  return (await problemOf(response))?.error ?? REQUEST_FAILED;
}

/**
 * Publish these files as `projectId`'s site. `slug` is required on a
 * project's first publish and optional after (the Worker reuses the
 * existing one) -- same contract `worker/index.ts`'s `handlePublish`
 * enforces server-side.
 *
 * Each project has its own site, so the project is named. Last and
 * optional, so the call reads as it always did: a builder with no server
 * projects (the in-browser fake) has none to name, and the Worker then
 * reads the request as an older builder's.
 *
 * `revision` names the checkpoint the files are, so the Worker can record
 * which one went out (D219). With `files` null it is a rollback: the
 * Worker reads that checkpoint back from the project's history and
 * publishes it, and nothing of the code is sent.
 *
 * Always the direct result of something the caller just clicked, so this
 * throws on failure rather than swallowing it, the same as
 * `startSandboxPreview`.
 */
export async function publishProject(
  files: ProjectFile[] | null,
  slug: string | undefined,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  getToken: () => Promise<string | null> = getClerkToken,
  projectId: string | null = null,
  revision: string | null = null,
): Promise<PublishResult> {
  // Before anything is sent: a failure here is a plain failure, not a
  // publish whose answer was lost (D239).
  let auth: Record<string, string>;
  try {
    auth = await authHeaders(getToken);
  } catch {
    return { ok: false, error: SIGN_IN_FAILED };
  }
  const response = await fetchImpl('/api/publish', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...auth,
    },
    body: JSON.stringify({
      ...(files ? { files } : {}),
      ...(slug ? { slug } : {}),
      ...(projectId ? { projectId } : {}),
      ...(revision ? { revision } : {}),
    }),
  });
  if (!response.ok) {
    const problem = await problemOf(response);
    if (problem?.reason === 'already-running') {
      return { ok: false, error: problem.error, unsure: 'busy' };
    }
    // A 5xx that is not the Worker's own JSON came from somewhere between
    // the browser and the Worker, which may still be publishing.
    if (!problem && response.status >= 500) {
      return { ok: false, error: REQUEST_FAILED, unsure: 'lost' };
    }
    return { ok: false, error: problem?.error ?? REQUEST_FAILED };
  }
  try {
    const body: unknown = await response.json();
    const record = (body ?? {}) as {
      slug?: unknown;
      url?: unknown;
      skipped?: unknown;
    };
    if (typeof record.slug === 'string' && typeof record.url === 'string') {
      return {
        ok: true,
        slug: record.slug,
        url: record.url,
        skipped: Array.isArray(record.skipped)
          ? record.skipped.filter(
              (entry): entry is string => typeof entry === 'string',
            )
          : [],
      };
    }
    return {
      ok: false,
      error: 'The publish service returned an unexpected response.',
      unsure: 'lost',
    };
  } catch {
    return {
      ok: false,
      error: 'The publish service returned an unreadable response.',
      unsure: 'lost',
    };
  }
}

export type UnpublishResult =
  { ok: true; slug: string } | { ok: false; error: string };

/**
 * Take this project's published site off the web (ADR-0013).
 *
 * `DELETE` on the same path publishing uses, naming the project whose site
 * comes down, which the Worker checks is the caller's. With no project
 * named (a builder with no server projects), no body, which the Worker
 * reads as an older builder's request for the account's first site.
 */
export async function unpublishProject(
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  getToken: () => Promise<string | null> = getClerkToken,
  projectId: string | null = null,
): Promise<UnpublishResult> {
  const response = await fetchImpl('/api/publish', {
    method: 'DELETE',
    headers: projectId
      ? {
          'content-type': 'application/json',
          ...(await authHeaders(getToken)),
        }
      : await authHeaders(getToken),
    ...(projectId ? { body: JSON.stringify({ projectId }) } : {}),
  });
  if (!response.ok) {
    return { ok: false, error: await errorMessage(response) };
  }
  try {
    const body: unknown = await response.json();
    const record = (body ?? {}) as { slug?: unknown };
    if (typeof record.slug === 'string') {
      return { ok: true, slug: record.slug };
    }
    return {
      ok: false,
      error: 'The publish service returned an unexpected response.',
    };
  } catch {
    return {
      ok: false,
      error: 'The publish service returned an unreadable response.',
    };
  }
}

/** One publish of a project's site, as `/api/projects/:id/publishes` lists it. */
export interface SitePublish {
  revision: string;
  slug: string;
  publishedAt: string;
  /** Whether the project's history still holds it, so it can go out again. */
  available: boolean;
  /** Whether this is the publish the site is serving now. */
  live: boolean;
  /** The site's address under this publish's slug (D239). */
  url?: string;
}

/**
 * Which checkpoints this project's site went out at, newest first (D219).
 * Throws on failure, like the rest of this module's reads: the caller shows
 * the message.
 */
export async function listSitePublishes(
  projectId: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  getToken: () => Promise<string | null> = getClerkToken,
): Promise<SitePublish[]> {
  const response = await fetchImpl(
    `/api/projects/${encodeURIComponent(projectId)}/publishes`,
    { headers: await authHeaders(getToken) },
  );
  if (!response.ok) throw new Error(await errorMessage(response));
  const body = (await response.json().catch(() => null)) as {
    publishes?: unknown;
  } | null;
  if (!body || !Array.isArray(body.publishes)) {
    throw new Error('The publish history could not be read.');
  }
  return body.publishes
    .filter(
      (entry): entry is SitePublish =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as SitePublish).revision === 'string' &&
        typeof (entry as SitePublish).slug === 'string' &&
        typeof (entry as SitePublish).publishedAt === 'string' &&
        typeof (entry as SitePublish).available === 'boolean',
    )
    .map((entry) => ({ ...entry, live: entry.live === true }));
}

/** How often `waitForPublish` reads the history. */
export const PUBLISH_CHECK_INTERVAL_MS = 5_000;

/**
 * How long after the publish was sent `waitForPublish` keeps reading it:
 * the Worker's own bound on a publish (a build of up to thirteen minutes, after up to thirty seconds of
 * waiting for a busy workspace), and a minute more.
 */
export const PUBLISH_CHECK_BUDGET_MS = 14.5 * 60_000;

/**
 * How far the server's clock may be behind this one. A publish recorded
 * before the request was sent, by more than this, is an earlier one.
 */
export const PUBLISH_CLOCK_SKEW_MS = 5 * 60_000;

/**
 * Whether a publish of `revision` that this browser lost track of went
 * live after all (D239).
 *
 * A publish is one long request, a build of a minute or more, and the
 * reply can be lost on the way back while the Worker carries on and puts
 * the site up. Saying "failed" then was wrong, and the retry it invited
 * met the first publish's build lock. The history (D219) is written once
 * a publish has landed, so this reads it until the site is serving that
 * checkpoint, the budget runs out, or `current` says nobody is waiting.
 *
 * Resolves to the landed publish, or null. Read errors are not answers:
 * the history is read again on the next turn.
 */
export async function waitForPublish(
  projectId: string,
  revision: string,
  since: number,
  options: {
    current: () => boolean;
    wait?: (ms: number) => Promise<void>;
    now?: () => number;
    fetchImpl?: typeof fetch;
    getToken?: () => Promise<string | null>;
  },
): Promise<(SitePublish & { url: string }) | null> {
  const wait =
    options.wait ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  // From when the publish was sent, not from when its answer went
  // missing: by then the Worker may have spent most of its bound already.
  const deadline = since + PUBLISH_CHECK_BUDGET_MS;
  while (options.current()) {
    try {
      const publishes = await listSitePublishes(
        projectId,
        options.fetchImpl,
        options.getToken,
      );
      const landed = publishes.find(
        (entry): entry is SitePublish & { url: string } =>
          entry.live &&
          entry.revision === revision &&
          typeof entry.url === 'string' &&
          Date.parse(entry.publishedAt) >= since - PUBLISH_CLOCK_SKEW_MS,
      );
      if (landed) return landed;
    } catch {
      // Not an answer either way; asked again below.
    }
    if (now() + PUBLISH_CHECK_INTERVAL_MS > deadline) return null;
    await wait(PUBLISH_CHECK_INTERVAL_MS);
  }
  return null;
}
