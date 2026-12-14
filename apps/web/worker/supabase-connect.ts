import {
  SUPABASE_OAUTH_KEY,
  SUPABASE_TOKEN_KEY,
  keyValueProblem,
} from '@vibld/core';
import type { ProjectKey } from '@vibld/core';

import {
  PROJECT_SUPABASE_CONNECT_ROUTE,
  PROJECT_SUPABASE_PROJECTS_ROUTE,
  projectIdInPath,
  routeKeyFor,
} from './access-gate.ts';
import {
  base64Url,
  hmac,
  signPayload,
  verifyPayload,
} from './github-connect.ts';
import type { PrincipalDenied, PrincipalGranted } from './principal.ts';
import {
  projectKeysFor,
  replaceProjectKey,
  storeProjectKey,
  storeProjectKeys,
} from './project-keys.ts';
import type { ProjectKeysEnv } from './project-keys.ts';
import { encryptionKey } from './provider-keys.ts';
import { checkRequestOrigin, isProjectId } from './request-guard.ts';

/**
 * Connect Supabase: the owner signs in to Supabase and picks a project,
 * instead of pasting an access token (docs/decisions.md D193, "Token, then
 * button"):
 *
 *     GET  /api/projects/:id/supabase/connect    where to send the browser,
 *                                                `{ url, state }`
 *     GET  /api/supabase/callback                where Supabase sends it back
 *     POST /api/projects/:id/supabase/connect    finish, `{ code, state }`;
 *                                                answers the owner's projects
 *     GET  /api/projects/:id/supabase/projects   the owner's projects again
 *     POST /api/projects/:id/supabase/projects   use one, `{ ref }`: sets
 *                                                VITE_SUPABASE_URL and
 *                                                VITE_SUPABASE_ANON_KEY
 *
 * This is Supabase's OAuth for apps that manage a person's projects, with
 * this deployment's own OAuth app (`SUPABASE_OAUTH_CLIENT_ID` and
 * `SUPABASE_OAUTH_CLIENT_SECRET`); without both, none of it is offered and
 * a pasted token still works. The grant is kept as one more of the
 * project's keys, `SUPABASE_REFRESH_TOKEN`, sealed like the rest, and
 * nothing here returns it. When a sync or a secret's removal needs an
 * access token and none was pasted, `withSupabaseConnection` makes one from
 * the grant.
 *
 * The browser leg follows Connect GitHub (`github-handlers.ts`): the start
 * hands back a URL rather than redirecting, because the caller is a fetch
 * with a bearer token; the callback holds no authority and passes the code
 * on in the fragment; and the finish is authenticated, with a `state` that
 * must name the caller and the project.
 */

export const SUPABASE_OAUTH = 'https://api.supabase.com/v1/oauth';
const SUPABASE_API = 'https://api.supabase.com';

/** How long the `state` on the authorize leg stays good. */
const STATE_LIFETIME_MS = 10 * 60 * 1000;

/** An access token this close to expiring is refreshed rather than used. */
const EXPIRY_MARGIN_MS = 60 * 1000;

/** Supabase's project refs: twenty lowercase letters. */
const PROJECT_REF = /^[a-z]{20}$/;

export interface SupabaseOAuthEnv {
  SUPABASE_OAUTH_CLIENT_ID?: string;
  SUPABASE_OAUTH_CLIENT_SECRET?: string;
}

export interface SupabaseOAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface SupabaseConnectDeps {
  resolvePrincipal: (
    request: Request,
  ) => Promise<PrincipalDenied | PrincipalGranted>;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** One of the owner's Supabase projects, as the picker shows it. */
export interface SupabaseProjectView {
  ref: string;
  name: string;
  region: string;
}

/** What the grant is stored as: refresh token, access token, its expiry. */
interface Grant {
  r: string;
  a: string;
  e: number;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/** This deployment's Supabase OAuth app, or null where it has none. */
export function supabaseOAuthCredentials(
  env: SupabaseOAuthEnv,
): SupabaseOAuthCredentials | null {
  const clientId = env.SUPABASE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.SUPABASE_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/** The `state` for the authorize leg: who, for which project, and when. */
export function signConnectState(
  credentials: SupabaseOAuthCredentials,
  userId: string,
  projectId: string,
  now: number,
): Promise<string> {
  return signPayload(credentials, { u: userId, p: projectId }, now);
}

/** Who started a `state` and for which project, if this deployment did. */
export async function verifyConnectState(
  credentials: SupabaseOAuthCredentials,
  state: string,
  now: number,
): Promise<{ userId: string; projectId: string } | null> {
  const parsed = await verifyPayload(
    credentials,
    state,
    now,
    STATE_LIFETIME_MS,
  );
  return parsed && typeof parsed.u === 'string' && typeof parsed.p === 'string'
    ? { userId: parsed.u, projectId: parsed.p }
    : null;
}

/**
 * The PKCE verifier for a `state`: derived from it with the client secret,
 * so the finish can make it again and nothing has to be stored. It never
 * goes on a URL; only its hash does.
 */
export async function pkceVerifier(
  credentials: SupabaseOAuthCredentials,
  state: string,
): Promise<string> {
  return base64Url(await hmac(credentials.clientSecret, `pkce:${state}`));
}

async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  return base64Url(new Uint8Array(digest));
}

/**
 * Where Supabase sends the browser back to. Derived from the request, so
 * preview and production each come back to themselves, and the same at
 * the start and the finish, as Supabase requires.
 */
export function supabaseCallbackUrl(request: Request): string {
  return new URL(
    '/api/supabase/callback',
    new URL(request.url).origin,
  ).toString();
}

type TokenResult = { ok: true; grant: Grant } | { ok: false; refused: boolean };

/** Supabase's token endpoint, for a code or a refresh. */
async function requestToken(
  credentials: SupabaseOAuthCredentials,
  params: Record<string, string>,
  fetcher: typeof fetch,
  now: number,
  previous?: Grant,
): Promise<TokenResult> {
  let response: Response;
  try {
    response = await fetcher(`${SUPABASE_OAUTH}/token`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        authorization: `Basic ${btoa(`${credentials.clientId}:${credentials.clientSecret}`)}`,
      },
      body: new URLSearchParams(params).toString(),
    });
  } catch {
    return { ok: false, refused: false };
  }
  if (!response.ok) {
    // A code or a grant Supabase will not take is the owner's to redo; any
    // other failure may pass.
    return {
      ok: false,
      refused: response.status === 400 || response.status === 401,
    };
  }
  const body = (await response.json().catch(() => null)) as {
    access_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
  } | null;
  const access = body?.access_token;
  // A refresh may or may not hand out a new refresh token; without one,
  // the old one stays good.
  const refresh =
    typeof body?.refresh_token === 'string' ? body.refresh_token : previous?.r;
  if (typeof access !== 'string' || !access || !refresh) {
    return { ok: false, refused: false };
  }
  const seconds =
    typeof body?.expires_in === 'number' && body.expires_in > 0
      ? body.expires_in
      : 3600;
  return {
    ok: true,
    grant: { r: refresh, a: access, e: now + seconds * 1000 },
  };
}

function readGrant(value: string | undefined): Grant | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<Grant>;
    return typeof parsed.r === 'string' &&
      typeof parsed.a === 'string' &&
      typeof parsed.e === 'number'
      ? { r: parsed.r, a: parsed.a, e: parsed.e }
      : null;
  } catch {
    return null;
  }
}

const RECONNECT =
  'Supabase no longer accepts the connection. Use Connect Supabase again.';
const DISCONNECTED = 'Supabase was disconnected. Use Connect Supabase again.';
const UNREACHABLE = 'Supabase could not be reached. Try again shortly.';

/**
 * The project's keys as a sync needs them: with `SUPABASE_ACCESS_TOKEN`
 * made from Connect Supabase's grant where none was pasted, and without the
 * grant itself. A pasted token wins, as the owner set it on purpose. A
 * grant whose access token is about to expire is refreshed, and the new
 * one stored, since Supabase may not take the old refresh token again.
 * `preferGrant` turns the precedence round, for the project picker, which
 * must choose with the account it listed after signing in.
 */
export async function withSupabaseConnection(
  env: ProjectKeysEnv,
  projectId: string,
  keys: readonly ProjectKey[],
  fetcher: typeof fetch = fetch,
  now: Date = new Date(),
  preferGrant = false,
): Promise<{ ok: true; keys: ProjectKey[] } | { ok: false; error: string }> {
  const stored = keys.find((key) => key.name === SUPABASE_OAUTH_KEY);
  const rest = keys.filter(
    (key) =>
      key.name !== SUPABASE_OAUTH_KEY &&
      !(stored && preferGrant && key.name === SUPABASE_TOKEN_KEY),
  );
  if (!stored || rest.some((key) => key.name === SUPABASE_TOKEN_KEY)) {
    return { ok: true, keys: rest };
  }
  const grant = readGrant(stored.value);
  if (!grant) return { ok: false, error: RECONNECT };
  if (grant.e - EXPIRY_MARGIN_MS > now.getTime()) {
    return {
      ok: true,
      keys: [...rest, { name: SUPABASE_TOKEN_KEY, value: grant.a }],
    };
  }
  const credentials = supabaseOAuthCredentials(env);
  const key = await encryptionKey(env.VIBLD_KEY_ENCRYPTION_KEY);
  if (!credentials || !key || !env.DB) {
    return {
      ok: false,
      error: `Connect Supabase is not set up on this deployment. Enter ${SUPABASE_TOKEN_KEY} instead.`,
    };
  }
  const refreshed = await requestToken(
    credentials,
    { grant_type: 'refresh_token', refresh_token: grant.r },
    fetcher,
    now.getTime(),
    grant,
  );
  if (!refreshed.ok) {
    return { ok: false, error: refreshed.refused ? RECONNECT : UNREACHABLE };
  }
  const kept = await replaceProjectKey(
    env.DB,
    key,
    projectId,
    SUPABASE_OAUTH_KEY,
    JSON.stringify(refreshed.grant),
    now.toISOString(),
  );
  // Disconnected while the refresh was out: the owner's choice stands.
  if (!kept) return { ok: false, error: DISCONNECTED };
  return {
    ok: true,
    keys: [...rest, { name: SUPABASE_TOKEN_KEY, value: refreshed.grant.a }],
  };
}

type Answer<T> = { ok: true; value: T } | { ok: false; response: Response };

/** A Management API read with the owner's access token. */
async function managementGet(
  path: string,
  token: string,
  fetcher: typeof fetch,
): Promise<Answer<unknown>> {
  let response: Response;
  try {
    response = await fetcher(`${SUPABASE_API}${path}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    });
  } catch {
    return { ok: false, response: json({ error: UNREACHABLE }, 502) };
  }
  if (response.ok) {
    return { ok: true, value: await response.json().catch(() => null) };
  }
  const error =
    response.status === 401
      ? RECONNECT
      : response.status === 403
        ? 'The connection cannot reach that Supabase project. Connect Supabase again and allow it.'
        : response.status === 404
          ? 'Supabase has no such project.'
          : response.status === 429
            ? 'Supabase is limiting requests from this account. Try again in a minute.'
            : `Supabase answered ${response.status}.`;
  return { ok: false, response: json({ error }, 502) };
}

/** The owner's projects, as the picker shows them. */
async function listProjects(
  token: string,
  fetcher: typeof fetch,
): Promise<Answer<SupabaseProjectView[]>> {
  const answer = await managementGet('/v1/projects', token, fetcher);
  if (!answer.ok) return answer;
  const rows = Array.isArray(answer.value) ? answer.value : [];
  const projects = rows
    .map((row) => row as Record<string, unknown>)
    .map((row) => ({
      ref: String(row.ref ?? row.id ?? ''),
      name: typeof row.name === 'string' ? row.name : '',
      region: typeof row.region === 'string' ? row.region : '',
    }))
    .filter((project) => PROJECT_REF.test(project.ref))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, value: projects };
}

/**
 * The key a page reads the project with: the legacy anon key where the
 * project has one, as the generated code expects, else its publishable key.
 */
export function anonKeyOf(rows: unknown): string | null {
  if (!Array.isArray(rows)) return null;
  const keys = rows.map((row) => row as Record<string, unknown>);
  const pick =
    keys.find((key) => key.name === 'anon') ??
    keys.find((key) => key.type === 'publishable');
  return typeof pick?.api_key === 'string' && pick.api_key
    ? pick.api_key
    : null;
}

/**
 * Where Supabase lands, and the one route here with no session: it comes
 * back through a top-level navigation, which carries no Authorization
 * header. It does no work and holds no authority. It sends the browser to
 * the project the `state` names, on its Keys tab, with the code and state
 * in the fragment, which is never sent to a server; the builder finishes
 * with a request that can be authenticated. The target is built here from
 * a `state` this deployment signed, never taken from the request.
 */
export async function handleSupabaseCallback(
  request: Request,
  env: SupabaseOAuthEnv,
  now: Date = new Date(),
): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get('code') ?? '';
  const state = url.searchParams.get('state') ?? '';
  const credentials = supabaseOAuthCredentials(env);
  const started =
    credentials && state
      ? await verifyConnectState(credentials, state, now.getTime())
      : null;
  const target = new URL('/', url.origin);
  if (!started) {
    target.hash = 'supabase=incomplete';
  } else {
    target.pathname = `/p/${encodeURIComponent(started.projectId)}`;
    // Opens the Keys tab, where the connection is finished.
    target.searchParams.set('key', SUPABASE_OAUTH_KEY);
    target.hash = code
      ? `supabase=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`
      : 'supabase=denied';
  }
  return new Response(null, {
    status: 302,
    headers: { location: target.toString(), 'cache-control': 'no-store' },
  });
}

export async function handleSupabaseConnect(
  request: Request,
  env: ProjectKeysEnv,
  deps: SupabaseConnectDeps,
): Promise<Response> {
  const url = new URL(request.url);
  const route = routeKeyFor(url.pathname);
  if (
    route !== PROJECT_SUPABASE_CONNECT_ROUTE &&
    route !== PROJECT_SUPABASE_PROJECTS_ROUTE
  ) {
    return json({ error: 'Not found.' }, 404);
  }
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    return json({ error: 'Use GET or POST.' }, 405);
  }
  const projectId = projectIdInPath(url.pathname);
  if (!isProjectId(projectId)) return json({ error: 'Not found.' }, 404);
  if (method === 'POST') {
    const origin = checkRequestOrigin(request.headers, url.origin);
    if (!origin.ok) return json({ error: origin.error }, origin.status);
  } else {
    const origin = request.headers.get('origin');
    if (origin !== null && origin !== url.origin) {
      return json({ error: 'Cross-site requests are not allowed.' }, 403);
    }
  }
  const credentials = supabaseOAuthCredentials(env);
  const key = await encryptionKey(env.VIBLD_KEY_ENCRYPTION_KEY);
  if (!env.DB || !key || !credentials) {
    return json(
      { error: 'Connect Supabase is not set up on this deployment.' },
      503,
    );
  }
  const db = env.DB;
  const fetcher = deps.fetch ?? fetch;
  const now = deps.now?.() ?? new Date();

  const resolved = await deps.resolvePrincipal(request);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;
  const owned = await db
    .prepare(`SELECT id FROM projects WHERE id = ?1 AND user_id = ?2`)
    .bind(projectId, userId)
    .first<{ id: string }>();
  if (!owned) return json({ error: 'Not found.' }, 404);

  if (route === PROJECT_SUPABASE_CONNECT_ROUTE && method === 'GET') {
    const state = await signConnectState(
      credentials,
      userId,
      projectId,
      now.getTime(),
    );
    const authorize = new URL(`${SUPABASE_OAUTH}/authorize`);
    authorize.searchParams.set('client_id', credentials.clientId);
    authorize.searchParams.set('redirect_uri', supabaseCallbackUrl(request));
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('state', state);
    authorize.searchParams.set(
      'code_challenge',
      await pkceChallenge(await pkceVerifier(credentials, state)),
    );
    authorize.searchParams.set('code_challenge_method', 'S256');
    // The state goes back to the builder too, which keeps it and compares
    // it on the way back: a link somebody else started does not match.
    return json({ url: authorize.toString(), state });
  }

  const body: unknown =
    method === 'POST' ? await request.json().catch(() => null) : null;

  if (route === PROJECT_SUPABASE_CONNECT_ROUTE) {
    const { code, state } = (body ?? {}) as { code?: unknown; state?: unknown };
    if (typeof code !== 'string' || typeof state !== 'string' || !code) {
      return json({ error: 'That connection link is incomplete.' }, 400);
    }
    // Checked against the caller and the project, not merely checked: a
    // state that verifies but names somebody else is their authorization
    // being finished in this session.
    const started = await verifyConnectState(credentials, state, now.getTime());
    if (
      !started ||
      started.userId !== userId ||
      started.projectId !== projectId
    ) {
      return json(
        { error: 'That connection attempt has expired. Start again.' },
        400,
      );
    }
    const exchanged = await requestToken(
      credentials,
      {
        grant_type: 'authorization_code',
        code,
        redirect_uri: supabaseCallbackUrl(request),
        code_verifier: await pkceVerifier(credentials, state),
      },
      fetcher,
      now.getTime(),
    );
    if (!exchanged.ok) {
      return json(
        {
          error: exchanged.refused
            ? 'Supabase did not accept that sign-in. Start again.'
            : UNREACHABLE,
        },
        502,
      );
    }
    const view = await storeProjectKey(
      db,
      key,
      projectId,
      SUPABASE_OAUTH_KEY,
      JSON.stringify(exchanged.grant),
      now.toISOString(),
    );
    if (!view) {
      return json(
        {
          error: 'The project holds as many keys as it may. Remove one first.',
        },
        409,
      );
    }
    const projects = await listProjects(exchanged.grant.a, fetcher);
    if (!projects.ok) return projects.response;
    return json({ key: view, projects: projects.value });
  }

  const connection = await withSupabaseConnection(
    env,
    projectId,
    await projectKeysFor(env, userId, projectId),
    fetcher,
    now,
    true,
  );
  if (!connection.ok) return json({ error: connection.error }, 502);
  const token = connection.keys.find(
    (entry) => entry.name === SUPABASE_TOKEN_KEY,
  )?.value;
  if (!token) {
    return json(
      { error: 'Connect Supabase first, or enter SUPABASE_ACCESS_TOKEN.' },
      409,
    );
  }

  if (method === 'GET') {
    const projects = await listProjects(token, fetcher);
    if (!projects.ok) return projects.response;
    return json({ projects: projects.value });
  }

  const { ref } = (body ?? {}) as { ref?: unknown };
  if (typeof ref !== 'string' || !PROJECT_REF.test(ref)) {
    return json({ error: 'Choose one of your Supabase projects.' }, 400);
  }
  const answer = await managementGet(
    `/v1/projects/${ref}/api-keys`,
    token,
    fetcher,
  );
  if (!answer.ok) return answer.response;
  const anon = anonKeyOf(answer.value);
  if (!anon || keyValueProblem(anon, 'VITE_SUPABASE_ANON_KEY')) {
    return json(
      { error: 'That Supabase project has no anon or publishable key.' },
      502,
    );
  }
  const keys = await storeProjectKeys(
    db,
    key,
    projectId,
    [
      ['VITE_SUPABASE_URL', `https://${ref}.supabase.co`],
      ['VITE_SUPABASE_ANON_KEY', anon],
    ],
    now.toISOString(),
  );
  if (!keys) {
    return json(
      { error: 'The project holds as many keys as it may. Remove one first.' },
      409,
    );
  }
  return json({ keys });
}
