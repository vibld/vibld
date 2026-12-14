import {
  MAX_PROJECT_KEYS,
  SUPABASE_OAUTH_KEY,
  isPaymentKeyName,
  ORDER_KEY_NAME,
  ORDER_MENU_PATH,
  ORDER_ROUTE_PREFIX,
  keyKind,
  keyNameProblem,
  keyValueProblem,
  withKeysFile,
} from '@vibld/core';
import type { ProjectFile, ProjectKey } from '@vibld/core';

import {
  PROJECT_KEYS_ROUTE,
  projectIdInPath,
  routeKeyFor,
} from './access-gate.ts';
import type { PrincipalDenied, PrincipalGranted } from './principal.ts';
import { encryptionKey, lastFour, openKey, sealKey } from './provider-keys.ts';
import { checkRequestOrigin, isProjectId } from './request-guard.ts';
import {
  supabaseOAuthCredentials,
  withSupabaseConnection,
} from './supabase-connect.ts';
import type { SupabaseOAuthEnv } from './supabase-connect.ts';
import { removeSupabaseSecret } from './supabase-sync.ts';
import { paymentKeysFor } from './visitor-payments.ts';

/**
 * A project's keys for third-party services (docs/decisions.md D193):
 *
 *     GET    /api/projects/:id/keys          each key's name and last four
 *                                            characters
 *     POST   /api/projects/:id/keys          set or replace one,
 *                                            `{ "name", "value" }`
 *     DELETE /api/projects/:id/keys?name=    remove one; with
 *                                            SUPABASE_REFRESH_TOKEN,
 *                                            disconnect Supabase
 *
 * The owner enters a value in the builder, and it comes straight here: it
 * is never part of a conversation, so no model sees it. It is stored only
 * as its encryption under `VIBLD_KEY_ENCRYPTION_KEY`, as the admin panel's
 * provider keys are (`provider-keys.ts`), and nothing here returns it. The
 * one place a value is opened is `projectKeysFor`, for the sandbox that
 * previews or builds the project (`filesWithKeys`, browser keys only) and
 * for the owner's own Supabase project (`supabase-sync.ts`, secret keys
 * and the connection).
 *
 * A project that is not the caller's answers 404, as every project route
 * does.
 */

export interface ProjectKeysEnv extends SupabaseOAuthEnv {
  DB?: D1Database;
  VIBLD_KEY_ENCRYPTION_KEY?: string;
}

export interface ProjectKeysDeps {
  resolvePrincipal: (
    request: Request,
  ) => Promise<PrincipalDenied | PrincipalGranted>;
  now?: () => Date;
  /** Reaches the owner's Supabase project, to take a removed secret out. */
  fetch?: typeof fetch;
}

export interface ProjectKeyView {
  name: string;
  last4: string;
  updatedAt: string;
}

interface KeyRow {
  name: string;
  ciphertext: string;
  iv: string;
  last4: string;
  updated_at: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/** What a key is sealed as: its project and its name. */
function labelFor(projectId: string, name: string): string {
  return `project-key:${projectId}:${name}`;
}

function viewOf(row: KeyRow): ProjectKeyView {
  return { name: row.name, last4: row.last4, updatedAt: row.updated_at };
}

/** The project's rows, if the project is this account's; null if not. */
async function ownedRows(
  db: D1Database,
  userId: string,
  projectId: string,
): Promise<KeyRow[] | null> {
  const owned = await db
    .prepare(`SELECT id FROM projects WHERE id = ?1 AND user_id = ?2`)
    .bind(projectId, userId)
    .first<{ id: string }>();
  if (!owned) return null;
  const result = await db
    .prepare(
      `SELECT name, ciphertext, iv, last4, updated_at FROM project_keys
        WHERE project_id = ?1 ORDER BY name`,
    )
    .bind(projectId)
    .all<KeyRow>();
  return result.results ?? [];
}

/**
 * Sets or replaces one key, sealed, and its view; null where the project
 * already holds as many keys as it may. The count is checked in the write,
 * so two keys added at once cannot both take the last place.
 */
export async function storeProjectKey(
  db: D1Database,
  key: CryptoKey,
  projectId: string,
  name: string,
  value: string,
  updatedAt: string,
): Promise<ProjectKeyView | null> {
  const sealed = await sealKey(key, labelFor(projectId, name), value);
  const row: KeyRow = {
    name,
    ciphertext: sealed.ciphertext,
    iv: sealed.iv,
    last4: lastFour(value),
    updated_at: updatedAt,
  };
  const written = await db
    .prepare(
      `INSERT INTO project_keys
         (project_id, name, ciphertext, iv, last4, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6
        WHERE EXISTS (
                SELECT 1 FROM project_keys WHERE project_id = ?1 AND name = ?2
              )
           OR (SELECT COUNT(*) FROM project_keys WHERE project_id = ?1) < ?7
       ON CONFLICT (project_id, name) DO UPDATE SET
         ciphertext = excluded.ciphertext,
         iv = excluded.iv,
         last4 = excluded.last4,
         updated_at = excluded.updated_at`,
    )
    .bind(
      projectId,
      row.name,
      row.ciphertext,
      row.iv,
      row.last4,
      row.updated_at,
      MAX_PROJECT_KEYS,
    )
    .run();
  return (written.meta?.changes ?? 0) === 0 ? null : viewOf(row);
}

/**
 * Stores several keys or none: one batch, each row guarded by the same
 * count of the project's other keys, so a full project refuses the lot
 * rather than taking the first and refusing the rest. Null when full.
 */
export async function storeProjectKeys(
  db: D1Database,
  key: CryptoKey,
  projectId: string,
  entries: readonly (readonly [name: string, value: string])[],
  updatedAt: string,
): Promise<ProjectKeyView[] | null> {
  const names = entries.map(([name]) => name);
  const others = names.map((_, i) => `?${i + 8}`).join(', ');
  const rows: KeyRow[] = [];
  const statements = [];
  for (const [name, value] of entries) {
    const sealed = await sealKey(key, labelFor(projectId, name), value);
    const row: KeyRow = {
      name,
      ciphertext: sealed.ciphertext,
      iv: sealed.iv,
      last4: lastFour(value),
      updated_at: updatedAt,
    };
    rows.push(row);
    statements.push(
      db
        .prepare(
          `INSERT INTO project_keys
             (project_id, name, ciphertext, iv, last4, updated_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6
            WHERE (SELECT COUNT(*) FROM project_keys
                    WHERE project_id = ?1 AND name NOT IN (${others})) <= ?7
           ON CONFLICT (project_id, name) DO UPDATE SET
             ciphertext = excluded.ciphertext,
             iv = excluded.iv,
             last4 = excluded.last4,
             updated_at = excluded.updated_at`,
        )
        .bind(
          projectId,
          row.name,
          row.ciphertext,
          row.iv,
          row.last4,
          row.updated_at,
          MAX_PROJECT_KEYS - entries.length,
          ...names,
        ),
    );
  }
  const written = await db.batch(statements);
  if (written.some((result) => (result.meta?.changes ?? 0) === 0)) return null;
  return rows.map(viewOf);
}

/**
 * Replaces a key the project already holds, and never adds one: a value
 * worked out from the old one (a refreshed Supabase grant) must not bring
 * back a key that was removed while it was being worked out. False when
 * the row is gone.
 */
export async function replaceProjectKey(
  db: D1Database,
  key: CryptoKey,
  projectId: string,
  name: string,
  value: string,
  updatedAt: string,
): Promise<boolean> {
  const sealed = await sealKey(key, labelFor(projectId, name), value);
  const written = await db
    .prepare(
      `UPDATE project_keys
          SET ciphertext = ?3, iv = ?4, last4 = ?5, updated_at = ?6
        WHERE project_id = ?1 AND name = ?2`,
    )
    .bind(
      projectId,
      name,
      sealed.ciphertext,
      sealed.iv,
      lastFour(value),
      updatedAt,
    )
    .run();
  return (written.meta?.changes ?? 0) > 0;
}

/**
 * The project's keys with their values, for the sandbox that previews or
 * builds it. Empty where the project is not this account's, where keys are
 * not configured, or where it has none. A row that does not open (the
 * encryption key was replaced) is left out and logged, so a fault here
 * costs that key, never the preview or the publish.
 */
export async function projectKeysFor(
  env: ProjectKeysEnv,
  userId: string,
  projectId: string,
): Promise<ProjectKey[]> {
  if (!env.DB) return [];
  const key = await encryptionKey(env.VIBLD_KEY_ENCRYPTION_KEY);
  if (!key) return [];
  const rows = await ownedRows(env.DB, userId, projectId);
  if (!rows) return [];
  const keys: ProjectKey[] = [];
  for (const row of rows) {
    const value = await openKey(
      key,
      labelFor(projectId, row.name),
      row.ciphertext,
      row.iv,
    );
    if (value === null) {
      console.error('project key did not open', { projectId, name: row.name });
      continue;
    }
    keys.push({ name: row.name, value });
  }
  return keys;
}

/**
 * `files` as the sandbox should have them for this project: with its keys
 * as `.env.local` where it has any (`withKeysFile`), and, given this
 * deployment's `origin`, each of its payments' links (D282,
 * `paymentKeysFor`) and the order link where it has a pickup menu (D302),
 * which take the place of any key of the same name.
 * Unchanged without a project. Where its keys cannot be read, a preview or
 * a publish goes ahead without them rather than failing, and without any
 * keys file the project holds itself, which could bring back a removed
 * key.
 */
export async function filesWithKeys<T extends ProjectFile>(
  env: ProjectKeysEnv,
  userId: string,
  projectId: string | null,
  files: T[],
  origin?: string,
): Promise<(T | ProjectFile)[]> {
  if (!projectId) return files;
  const payments = origin
    ? await paymentKeysFor(env, userId, projectId, origin)
    : [];
  // The link a pickup menu sends its orders to (D302), where the code has
  // one; vibld's own, so no owner's payment can take its name.
  if (origin && files.some((file) => file.path === ORDER_MENU_PATH)) {
    payments.push({
      name: ORDER_KEY_NAME,
      value: `${origin}${ORDER_ROUTE_PREFIX}${encodeURIComponent(projectId)}`,
    });
  }
  try {
    const keys = await projectKeysFor(env, userId, projectId);
    return withKeysFile(files, [
      ...keys.filter((key) => !isPaymentKeyName(key.name)),
      ...payments,
    ]);
  } catch (error) {
    console.error('project keys could not be read', {
      projectId,
      error: error instanceof Error ? error.message : String(error),
    });
    return withKeysFile(files, payments);
  }
}

export async function handleProjectKeys(
  request: Request,
  env: ProjectKeysEnv,
  deps: ProjectKeysDeps,
): Promise<Response> {
  const url = new URL(request.url);
  if (routeKeyFor(url.pathname) !== PROJECT_KEYS_ROUTE) {
    return json({ error: 'Not found.' }, 404);
  }
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'POST' && method !== 'DELETE') {
    return json({ error: 'Use GET, POST or DELETE.' }, 405);
  }
  const projectId = projectIdInPath(url.pathname);
  if (!isProjectId(projectId)) return json({ error: 'Not found.' }, 404);
  if (method === 'POST') {
    const origin = checkRequestOrigin(request.headers, url.origin);
    if (!origin.ok) return json({ error: origin.error }, origin.status);
  } else if (method === 'DELETE') {
    const origin = request.headers.get('origin');
    if (origin !== null && origin !== url.origin) {
      return json({ error: 'Cross-site requests are not allowed.' }, 403);
    }
  }
  if (!env.DB) {
    return json(
      { error: 'Projects are not configured for this deployment.' },
      503,
    );
  }
  const db = env.DB;

  const resolved = await deps.resolvePrincipal(request);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;

  const key = await encryptionKey(env.VIBLD_KEY_ENCRYPTION_KEY);
  const rows = await ownedRows(db, userId, projectId);
  if (!rows) return json({ error: 'Not found.' }, 404);

  if (method === 'GET') {
    return json({
      available: key !== null,
      keys: rows.map(viewOf),
      // Whether this deployment offers Connect Supabase (D193).
      supabaseConnect: key !== null && supabaseOAuthCredentials(env) !== null,
    });
  }

  if (method === 'DELETE') {
    const name = url.searchParams.get('name');
    // Connect Supabase's grant cannot be entered, but it can be removed:
    // that is disconnecting.
    const problem = name === SUPABASE_OAUTH_KEY ? null : keyNameProblem(name);
    if (problem) return json({ error: problem }, 400);
    // A secret also lives in the owner's Supabase project (D232): removing
    // it here removes it there, where the connection allows. If Supabase
    // will not, the key stays here too, so removing it can be tried again.
    if (
      keyKind(name as string) === 'secret' &&
      key &&
      rows.some((row) => row.name === name)
    ) {
      const connection = await withSupabaseConnection(
        env,
        projectId,
        await projectKeysFor(env, userId, projectId),
        deps.fetch ?? fetch,
      );
      const refused = connection.ok
        ? await removeSupabaseSecret(
            connection.keys,
            name as string,
            deps.fetch ?? fetch,
          )
        : connection.error;
      if (refused) {
        return json(
          {
            error: `${refused} The key was not removed from Supabase, so it is kept here. Remove it again once that is fixed.`,
          },
          502,
        );
      }
    }
    await db
      .prepare(`DELETE FROM project_keys WHERE project_id = ?1 AND name = ?2`)
      .bind(projectId, name)
      .run();
    return json({ ok: true });
  }

  if (!key) {
    return json({ error: 'Keys are not set up on this deployment yet.' }, 503);
  }
  const body: unknown = await request.json().catch(() => null);
  const { name, value } = (body ?? {}) as { name?: unknown; value?: unknown };
  const nameProblem = keyNameProblem(name);
  if (nameProblem) return json({ error: nameProblem }, 400);
  const valueProblem = keyValueProblem(value, name as string);
  if (valueProblem) return json({ error: valueProblem }, 400);
  const keyName = name as string;
  const keyValue = value as string;
  if (
    !rows.some((row) => row.name === keyName) &&
    rows.length >= MAX_PROJECT_KEYS
  ) {
    return json(
      {
        error: `A project holds up to ${MAX_PROJECT_KEYS} keys. Remove one first.`,
      },
      409,
    );
  }

  const view = await storeProjectKey(
    db,
    key,
    projectId,
    keyName,
    keyValue,
    (deps.now?.() ?? new Date()).toISOString(),
  );
  if (!view) {
    return json(
      {
        error: `A project holds up to ${MAX_PROJECT_KEYS} keys. Remove one first.`,
      },
      409,
    );
  }
  return json({ key: view });
}
