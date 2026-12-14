import { SUPABASE_TOKEN_KEY, keyKind } from '@vibld/core';
import type { ProjectFile, ProjectKey } from '@vibld/core';

import {
  PROJECT_SUPABASE_SYNC_ROUTE,
  projectIdInPath,
  routeKeyFor,
} from './access-gate.ts';
import type { PrincipalDenied, PrincipalGranted } from './principal.ts';
import { projectKeysFor } from './project-keys.ts';
import { encryptionKey } from './provider-keys.ts';
import type { ProjectKeysEnv } from './project-keys.ts';
import { withSupabaseConnection } from './supabase-connect.ts';
import { checkRequestOrigin, isProjectId } from './request-guard.ts';

/**
 * Bringing the owner's own Supabase project up to date with the project's
 * code (docs/decisions.md D232, D234, D193):
 *
 *     POST /api/projects/:id/supabase/sync
 *
 * vibld holds no app data and runs no database. The generated code keeps
 * its backend in a `supabase/` folder, as the Supabase CLI lays it out,
 * and this does what `supabase secrets set`, `supabase db push` and
 * `supabase functions deploy` would, through Supabase's Management API
 * with the owner's access token:
 *
 * 1. Sets the project's secret keys as Edge Function secrets. They go
 *    nowhere else: not to the browser, not to a preview.
 * 2. Runs each migration in `supabase/migrations` that the database has
 *    not run, in name order, each with its record in
 *    `supabase_migrations.schema_migrations`: the CLI's own table, so a
 *    later `supabase db push` from an export picks up where this left off.
 * 3. Checks authorization: a table in `public` without row level security
 *    is readable and writable by any visitor holding the anon key, which
 *    every page has. Each one is reported.
 * 4. Deploys each function in `supabase/functions/<name>/index.ts`, with
 *    `supabase/functions/_shared` beside it.
 *
 * The project is the one in the anon URL (`VITE_SUPABASE_URL`), and the
 * token is the `SUPABASE_ACCESS_TOKEN` key, or one made from Connect
 * Supabase's grant (`supabase-connect.ts`). The first step that fails
 * stops the sync, and the answer says which and why.
 */

export const SUPABASE_API = 'https://api.supabase.com';

/** The browser key that names the project, as every page reads it. */
export const SUPABASE_URL_KEY = 'VITE_SUPABASE_URL';

const MIGRATIONS_DIR = 'supabase/migrations/';
const FUNCTIONS_DIR = 'supabase/functions/';
const SHARED_DIR = `${FUNCTIONS_DIR}_shared/`;

/**
 * `<version>_<name>.sql`, as `supabase migration new` and pg-delta name
 * them. The name has no quote or space, so it goes into the record unescaped.
 */
const MIGRATION_PATH =
  /^supabase\/migrations\/(\d{1,20})_([A-Za-z0-9_.-]{1,120})\.sql$/;
/** Any SQL file directly in the migrations folder. */
const MIGRATION_SQL = /^supabase\/migrations\/[^/]+\.sql$/;
/** A function's folder: `supabase/functions/<name>/`, its name a slug. */
const FUNCTION_DIR = /^supabase\/functions\/([^/]+)\//;
const FUNCTION_NAME = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const ENTRY_EXTENSION = /\.(?:ts|js|tsx|jsx|mjs)$/;
const PROJECT_URL = /^https:\/\/([a-z]{20})\.supabase\.co\/?$/;

export interface SupabaseSyncDeps {
  resolvePrincipal: (
    request: Request,
  ) => Promise<PrincipalDenied | PrincipalGranted>;
  /** The project's accepted files, if it is this account's. */
  projectFiles: (
    userId: string,
    projectId: string,
  ) => Promise<ProjectFile[] | null | 'none'>;
  fetch?: typeof fetch;
}

export interface SyncReport {
  ok: boolean;
  ref?: string;
  /** How many secrets were set. */
  secrets: number;
  /** The migrations run now, by file name. */
  migrations: string[];
  /** Tables in `public` that any visitor can read and write. */
  unprotectedTables: string[];
  /** The functions deployed, by name. */
  functions: string[];
  /** What stopped the sync, when something did. */
  error?: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/** The project ref in a Supabase project's URL, or null. */
export function projectRefOf(url: string | undefined): string | null {
  if (!url) return null;
  return PROJECT_URL.exec(url)?.[1] ?? null;
}

/** The project's migrations, in the order they run. */
export function migrationsOf(
  files: readonly ProjectFile[],
): { version: string; name: string; file: string; sql: string }[] {
  return files
    .flatMap((file) => {
      const match = MIGRATION_PATH.exec(file.path);
      return match
        ? [
            {
              version: match[1]!,
              name: match[2]!,
              file: file.path.slice(MIGRATIONS_DIR.length),
              sql: file.content,
            },
          ]
        : [];
    })
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

/**
 * The project's functions: one per folder in `supabase/functions/` (as the
 * CLI deploys them, `_shared` and other `_` or `.` folders aside), each
 * with its own folder's files and the shared folder's, under paths relative
 * to `supabase/functions/`, so an import of `../_shared/cors.ts` resolves as
 * it does with the CLI. The entry point is `index.ts`, or the `entrypoint`
 * `supabase/config.toml` sets; a folder whose entry point is missing, or a
 * name Supabase cannot take, is a `problem`, so the sync stops rather than
 * leave it undeployed.
 */
export function functionsOf(files: readonly ProjectFile[]): {
  name: string;
  verifyJwt: boolean;
  entrypoint: string;
  files: ProjectFile[];
  problem?: string;
}[] {
  const shared = files.filter((file) => file.path.startsWith(SHARED_DIR));
  const config =
    files.find((file) => file.path === 'supabase/config.toml')?.content ?? '';
  const names = files
    .map((file) => FUNCTION_DIR.exec(file.path)?.[1])
    .filter((name): name is string => !!name && !/^[_.]/.test(name))
    .filter((name, index, all) => all.indexOf(name) === index)
    .sort();
  return names.map((name) => {
    const own = files.filter((file) =>
      file.path.startsWith(`${FUNCTIONS_DIR}${name}/`),
    );
    const entry = entrypointFor(config, name);
    const fn = {
      name,
      verifyJwt: verifyJwtFor(config, name),
      entrypoint: entry.slice(FUNCTIONS_DIR.length),
      files: [...own, ...shared].map((other) => ({
        path: other.path.slice(FUNCTIONS_DIR.length),
        content: other.content,
      })),
    };
    if (!FUNCTION_NAME.test(name)) {
      return {
        ...fn,
        problem: `The function folder ${name} needs a name of lowercase letters, digits, _ or -.`,
      };
    }
    if (
      !entry.startsWith(`${FUNCTIONS_DIR}${name}/`) ||
      !ENTRY_EXTENSION.test(entry) ||
      !own.some((file) => file.path === entry)
    ) {
      return {
        ...fn,
        problem: `The function ${name} has no ${entry}. Add it, or set its entrypoint under [functions.${name}] in supabase/config.toml.`,
      };
    }
    return fn;
  });
}

/** A setting's raw value under `[functions.<name>]` in config.toml. */
function functionSetting(
  config: string,
  name: string,
  key: string,
): string | null {
  let inSection = false;
  for (const raw of config.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const section = /^\[(.+)\]$/.exec(line);
    if (section) {
      const header = section[1]!.trim();
      inSection =
        header === `functions.${name}` || header === `functions."${name}"`;
      continue;
    }
    const setting = inSection
      ? new RegExp(`^${key}\\s*=\\s*(.+)$`).exec(line)
      : null;
    if (setting) return setting[1]!.trim();
  }
  return null;
}

/**
 * Whether a function checks the caller's JWT: yes, as Supabase's default,
 * unless `supabase/config.toml` says `verify_jwt = false` under
 * `[functions.<name>]` (a webhook a third party calls has no JWT).
 */
export function verifyJwtFor(config: string, name: string): boolean {
  return functionSetting(config, name, 'verify_jwt') !== 'false';
}

/**
 * A function's entry file, from the project root: its `entrypoint` in
 * config.toml (a path relative to `supabase/`), or its folder's index.ts.
 */
export function entrypointFor(config: string, name: string): string {
  const value = functionSetting(config, name, 'entrypoint');
  const path = value ? /^["'](.+)["']$/.exec(value)?.[1] : undefined;
  if (!path) return `${FUNCTIONS_DIR}${name}/index.ts`;
  const parts: string[] = ['supabase'];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

/** A tag for dollar-quoting `text` that does not occur in it. */
function dollarTag(text: string): string {
  let tag = 'vibld';
  for (let i = 0; text.includes(`$${tag}$`); i += 1) tag = `vibld${i}`;
  return `$${tag}$`;
}

/**
 * The top-level statements of a script, each without its closing
 * semicolon, skipping any that hold only comments. Semicolons inside
 * quotes ('', E'', ""), dollar-quoted bodies and comments do not split.
 */
export function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let start = 0;
  let code = false;
  let i = 0;
  const end = (at: number) => {
    if (code) statements.push(sql.slice(start, at).trim());
    start = at + 1;
    code = false;
  };
  while (i < sql.length) {
    const ch = sql[i]!;
    const next = sql[i + 1];
    if (ch === '-' && next === '-') {
      const eol = sql.indexOf('\n', i);
      i = eol === -1 ? sql.length : eol + 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth += 1;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      continue;
    }
    if (ch === ';') {
      end(i);
      i += 1;
      continue;
    }
    if (!/\s/.test(ch)) code = true;
    if (ch === "'" || ch === '"') {
      const escapes =
        ch === "'" &&
        /[eE]/.test(sql[i - 1] ?? '') &&
        !/\w/.test(sql[i - 2] ?? '');
      i += 1;
      while (i < sql.length) {
        if (escapes && sql[i] === '\\') {
          i += 2;
        } else if (sql[i] === ch) {
          if (sql[i + 1] === ch) {
            i += 2;
          } else {
            i += 1;
            break;
          }
        } else {
          i += 1;
        }
      }
      continue;
    }
    if (ch === '$') {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (tag && !/\w/.test(sql[i - 1] ?? '')) {
        const close = sql.indexOf(tag[0], i + tag[0].length);
        i = close === -1 ? sql.length : close + tag[0].length;
        continue;
      }
    }
    i += 1;
  }
  end(sql.length);
  return statements;
}

/**
 * A statement's leading comments, and the rest of it. Block comments
 * nest, as Postgres reads them.
 */
function leadingComments(text: string): [string, string] {
  let i = 0;
  for (;;) {
    while (i < text.length && /\s/.test(text[i]!)) i += 1;
    if (text.startsWith('--', i)) {
      const eol = text.indexOf('\n', i);
      i = eol === -1 ? text.length : eol + 1;
    } else if (text.startsWith('/*', i)) {
      let depth = 0;
      do {
        if (text.startsWith('/*', i)) {
          depth += 1;
          i += 2;
        } else if (text.startsWith('*/', i)) {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      } while (depth > 0 && i < text.length);
    } else {
      return [text.slice(0, i), text.slice(i)];
    }
  }
}

const NO_TRANSACTION_DIRECTIVE =
  /^\s*--\s*(?:no-transaction\b|pg-delta:\s*transaction\s*=\s*false\b)/im;
const CONCURRENT_INDEX = /^create\s+(?:unique\s+)?index\s+concurrently\b/i;

/**
 * Whether Postgres cannot run a migration inside a transaction: it says so
 * as the Supabase CLI reads it (`-- pg-delta: transaction=false`, or the
 * older `-- no-transaction`, in the comments before its first statement),
 * or one of its statements creates an index concurrently. Read from the
 * statements, so the words in a comment or a string do not count.
 */
export function needsNoTransaction(sql: string): boolean {
  if (NO_TRANSACTION_DIRECTIVE.test(leadingComments(sql)[0])) return true;
  return splitStatements(sql).some((statement) =>
    CONCURRENT_INDEX.test(leadingComments(statement)[1].trimStart()),
  );
}

/**
 * What to run for one migration, in order. Normally one batch: the
 * migration and its record together, so the database runs both or
 * neither. A migration that cannot run in a transaction runs without one,
 * then its record, one statement at a time: Postgres runs the statements of
 * one query in a single implicit transaction, which `create index
 * concurrently` refuses. Version and name are digits and `[A-Za-z0-9_.-]`
 * (`MIGRATION_PATH`), so they need no escaping; the SQL is dollar-quoted.
 */
export function migrationBatch(migration: {
  version: string;
  name: string;
  sql: string;
}): string[] {
  const tag = dollarTag(migration.sql);
  const record = `insert into supabase_migrations.schema_migrations (version, name, statements) values ('${migration.version}', '${migration.name}', array[${tag}${migration.sql}${tag}]);`;
  if (needsNoTransaction(migration.sql)) {
    return [...splitStatements(migration.sql), record];
  }
  // The semicolon on a line of its own: a last statement without one
  // still ends here, and one ending in a comment cannot swallow it.
  return [['begin;', migration.sql, ';', record, 'commit;'].join('\n')];
}

/**
 * Why the database's migrations and the project's do not line up, or
 * null when every migration the database has run is in the project and
 * each one to run is newer than all of them. As `supabase db push` does
 * without `--include-all`, a history that differs is refused rather than
 * guessed at: running an older migration over a newer schema, or new ones
 * over tables the code no longer knows (after restoring a checkpoint),
 * can break the data.
 */
export function historyProblem(
  local: readonly { version: string }[],
  done: ReadonlySet<string>,
): string | null {
  const ours = new Set(local.map((m) => m.version));
  const unknown = [...done].filter((version) => !ours.has(version)).sort();
  if (unknown.length > 0) {
    return `Supabase has run migrations this project does not have (${unknown.slice(0, 5).join(', ')}). Restore the code that has them, or remove them from supabase_migrations.schema_migrations in Supabase.`;
  }
  const latest = [...done].reduce(
    (max, version) => (BigInt(version) > max ? BigInt(version) : max),
    -1n,
  );
  const late = local
    .filter((m) => !done.has(m.version) && BigInt(m.version) < latest)
    .map((m) => m.version);
  if (late.length > 0) {
    return `Migrations ${late.slice(0, 5).join(', ')} are older than ones Supabase has already run, so running them now could break it. Give each a new, later timestamp in its file name.`;
  }
  return null;
}

const MIGRATIONS_TABLE = `create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);
alter table supabase_migrations.schema_migrations add column if not exists statements text[];
alter table supabase_migrations.schema_migrations add column if not exists name text;
select version from supabase_migrations.schema_migrations;`;

const UNPROTECTED_TABLES = `select tablename from pg_tables where schemaname = 'public' and not rowsecurity order by tablename;`;

class SupabaseError extends Error {}

/** What Supabase said went wrong, without anything it echoed back. */
async function failure(response: Response, what: string): Promise<string> {
  if (response.status === 401) {
    return `Supabase did not accept the access token. Use Connect Supabase again, or replace ${SUPABASE_TOKEN_KEY} in the Keys tab.`;
  }
  if (response.status === 403) {
    return `The access token cannot reach this Supabase project. Check that ${SUPABASE_URL_KEY} is a project on the token's account.`;
  }
  if (response.status === 404) {
    return `Supabase has no project at ${SUPABASE_URL_KEY}.`;
  }
  if (response.status === 429) {
    return 'Supabase is limiting requests from this account. Try again in a minute.';
  }
  const body = (await response.json().catch(() => null)) as {
    message?: unknown;
  } | null;
  const message =
    typeof body?.message === 'string' ? body.message.slice(0, 500) : '';
  return `${what} failed${message ? `: ${message}` : ` (${response.status})`}.`;
}

/** Supabase's Management API, for one project, with the owner's token. */
export function supabaseApi(
  ref: string,
  token: string,
  fetcher: typeof fetch = fetch,
) {
  const base = `${SUPABASE_API}/v1/projects/${ref}`;
  const headers = { authorization: `Bearer ${token}` };
  const call = async (
    what: string,
    path: string,
    init: RequestInit,
  ): Promise<Response> => {
    const response = await fetcher(`${base}${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers ?? {}) },
    });
    if (!response.ok) throw new SupabaseError(await failure(response, what));
    return response;
  };
  return {
    async query(what: string, sql: string): Promise<unknown> {
      const response = await call(what, '/database/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: sql }),
      });
      return response.json().catch(() => null);
    },
    async setSecrets(secrets: readonly ProjectKey[]): Promise<void> {
      await call('Setting the secrets', '/secrets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          secrets.map((secret) => ({ name: secret.name, value: secret.value })),
        ),
      });
    },
    async removeSecrets(names: readonly string[]): Promise<void> {
      await call('Removing the secret', '/secrets', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(names),
      });
    },
    async deploy(fn: {
      name: string;
      verifyJwt: boolean;
      entrypoint: string;
      files: ProjectFile[];
    }): Promise<void> {
      const form = new FormData();
      form.append(
        'metadata',
        JSON.stringify({
          name: fn.name,
          entrypoint_path: fn.entrypoint,
          verify_jwt: fn.verifyJwt,
        }),
      );
      for (const file of fn.files) {
        form.append(
          'file',
          new Blob([file.content], { type: 'application/typescript' }),
          file.path,
        );
      }
      await call(
        `Deploying the function ${fn.name}`,
        `/functions/deploy?slug=${encodeURIComponent(fn.name)}`,
        { method: 'POST', body: form },
      );
    },
  };
}

/** Rows a query answered, whichever shape it came back in. */
function rowsOf(answer: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(answer)
    ? answer
    : Array.isArray((answer as { result?: unknown } | null)?.result)
      ? (answer as { result: unknown[] }).result
      : [];
  return rows.filter(
    (row): row is Record<string, unknown> =>
      typeof row === 'object' && row !== null,
  );
}

/**
 * The sync itself, given the project's files and keys. Exported apart from
 * the route so the report can be tested against a fake Supabase.
 */
export async function syncSupabase(
  files: readonly ProjectFile[],
  keys: readonly ProjectKey[],
  fetcher: typeof fetch = fetch,
): Promise<SyncReport> {
  const report: SyncReport = {
    ok: false,
    secrets: 0,
    migrations: [],
    unprotectedTables: [],
    functions: [],
  };
  const value = (name: string) => keys.find((key) => key.name === name)?.value;
  const token = value(SUPABASE_TOKEN_KEY);
  const url = value(SUPABASE_URL_KEY);
  const ref = projectRefOf(url);
  if (!url || !token) {
    report.error = `Enter ${!url ? SUPABASE_URL_KEY : SUPABASE_TOKEN_KEY} in the Keys tab first.`;
    return report;
  }
  if (!ref) {
    report.error = `${SUPABASE_URL_KEY} must be a project's address, such as https://abcdefghijklmnopqrst.supabase.co.`;
    return report;
  }
  report.ref = ref;
  const api = supabaseApi(ref, token, fetcher);
  try {
    // Checked before anything in Supabase changes. A migration whose name
    // this cannot read would be skipped while the sync reported success,
    // and of two with one version only the first would ever run (the
    // history is kept by version), so either stops the sync instead.
    const unreadable = files
      .filter((file) => MIGRATION_SQL.test(file.path))
      .filter((file) => !MIGRATION_PATH.test(file.path))
      .map((file) => file.path.slice(MIGRATIONS_DIR.length));
    if (unreadable.length > 0) {
      throw new SupabaseError(
        `These migrations are not named <timestamp>_<name>.sql with letters, digits, _ . or - in the name: ${unreadable.slice(0, 5).join(', ')}. Rename them.`,
      );
    }
    const migrations = migrationsOf(files);
    const shared = migrations
      .map((m) => m.version)
      .filter((version, index, all) => all.indexOf(version) !== index)
      .filter((version, index, all) => all.indexOf(version) === index);
    if (shared.length > 0) {
      throw new SupabaseError(
        `More than one migration has the timestamp ${shared.slice(0, 5).join(', ')}. Give each its own timestamp in its file name.`,
      );
    }

    const functions = functionsOf(files);
    const broken = functions.find((fn) => fn.problem);
    if (broken) throw new SupabaseError(broken.problem!);

    const secrets = keys.filter((key) => keyKind(key.name) === 'secret');
    if (secrets.length > 0) {
      await api.setSecrets(secrets);
      report.secrets = secrets.length;
    }

    if (migrations.length > 0) {
      const done = new Set(
        rowsOf(
          await api.query(
            'Reading which migrations have run',
            MIGRATIONS_TABLE,
          ),
        ).map((row) => String(row.version)),
      );
      const problem = historyProblem(migrations, done);
      if (problem) throw new SupabaseError(problem);
      for (const migration of migrations) {
        if (done.has(migration.version)) continue;
        for (const query of migrationBatch(migration)) {
          await api.query(`The migration ${migration.file}`, query);
        }
        report.migrations.push(migration.file);
      }
    }

    report.unprotectedTables = rowsOf(
      await api.query('Checking row level security', UNPROTECTED_TABLES),
    ).map((row) => String(row.tablename));

    for (const fn of functions) {
      await api.deploy(fn);
      report.functions.push(fn.name);
    }
    report.ok = true;
  } catch (error) {
    if (!(error instanceof SupabaseError)) {
      console.error('supabase sync failed', {
        ref,
        error: error instanceof Error ? error.message : String(error),
      });
      report.error = 'Supabase could not be reached. Try again shortly.';
    } else {
      report.error = error.message;
    }
  }
  return report;
}

/**
 * Takes a removed secret out of the owner's Supabase project as well, so
 * removing it in vibld removes it. Without a connection there is nothing
 * to reach, and null; when Supabase refuses or cannot be reached, what
 * went wrong, so the key is kept and the owner can try again.
 */
export async function removeSupabaseSecret(
  keys: readonly ProjectKey[],
  name: string,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const token = keys.find((key) => key.name === SUPABASE_TOKEN_KEY)?.value;
  const ref = projectRefOf(
    keys.find((key) => key.name === SUPABASE_URL_KEY)?.value,
  );
  if (!token || !ref) return null;
  try {
    await supabaseApi(ref, token, fetcher).removeSecrets([name]);
    return null;
  } catch (error) {
    if (error instanceof SupabaseError) return error.message;
    console.error('supabase secret not removed', {
      ref,
      error: error instanceof Error ? error.message : String(error),
    });
    return 'Supabase could not be reached.';
  }
}

export async function handleSupabaseSync(
  request: Request,
  env: ProjectKeysEnv,
  deps: SupabaseSyncDeps,
): Promise<Response> {
  const url = new URL(request.url);
  if (routeKeyFor(url.pathname) !== PROJECT_SUPABASE_SYNC_ROUTE) {
    return json({ error: 'Not found.' }, 404);
  }
  if (request.method.toUpperCase() !== 'POST') {
    return json({ error: 'Use POST.' }, 405);
  }
  const projectId = projectIdInPath(url.pathname);
  if (!isProjectId(projectId)) return json({ error: 'Not found.' }, 404);
  const origin = checkRequestOrigin(request.headers, url.origin);
  if (!origin.ok) return json({ error: origin.error }, origin.status);

  const resolved = await deps.resolvePrincipal(request);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;

  const files = await deps.projectFiles(userId, projectId);
  if (files === null) return json({ error: 'Not found.' }, 404);
  if (files === 'none') {
    return json({ error: 'The project has no code to sync yet.' }, 409);
  }
  if (!env.DB || !(await encryptionKey(env.VIBLD_KEY_ENCRYPTION_KEY))) {
    return json({ error: 'Keys are not set up on this deployment yet.' }, 503);
  }
  const connection = await withSupabaseConnection(
    env,
    projectId,
    await projectKeysFor(env, userId, projectId),
    deps.fetch ?? fetch,
  );
  if (!connection.ok) {
    const report: SyncReport = {
      ok: false,
      secrets: 0,
      migrations: [],
      unprotectedTables: [],
      functions: [],
      error: connection.error,
    };
    return json(report, 502);
  }
  const report = await syncSupabase(
    files,
    connection.keys,
    deps.fetch ?? fetch,
  );
  // Not connected yet is the owner's to fix (409); a step Supabase refused
  // is Supabase's answer, passed on (502).
  return json(report, report.ok ? 200 : report.ref ? 502 : 409);
}
