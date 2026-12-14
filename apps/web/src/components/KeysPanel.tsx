import { useEffect, useId, useState } from 'react';
import {
  SUPABASE_OAUTH_KEY,
  SUPABASE_TOKEN_KEY,
  keyKind,
  keyNameProblem,
  keyValueProblem,
  requestedKeyNames,
} from '@vibld/core';
import type { ProjectSnapshot } from '@vibld/core';
import {
  chooseSupabaseProject,
  fetchProjectKeys,
  listSupabaseProjects,
  removeProjectKey,
  saveProjectKey,
  syncSupabase,
} from '../projects/projects-client.ts';
import type {
  ProjectKeyView,
  SupabaseProjectView,
  SupabaseSyncView,
} from '../projects/projects-client.ts';
import {
  beginSupabaseConnect,
  claimSupabaseReturn,
  finishSupabaseReturn,
  forgetSupabaseReturn,
} from '../projects/supabase-return.ts';
import type { SupabaseReturn } from '../projects/supabase-return.ts';

const UNREACHABLE =
  'vibld could not be reached. Check your connection and try again.';

const KIND_LABELS = {
  browser: 'browser',
  secret: 'secret, Supabase only',
  connection: 'Supabase access token',
} as const;

type Load =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      available: boolean;
      keys: ProjectKeyView[];
      supabaseConnect: boolean;
    }
  | { kind: 'failed'; error: string };

/**
 * The project's keys for third-party services (docs/decisions.md D193).
 *
 * The names come from the code: each one its `.env.example` and
 * `supabase/functions/.env.example` list, each one already set, and one
 * asked for by a link (`?key=` in the address, which an assistant's
 * `request_key` hands out). A value typed here goes straight to the Worker,
 * which stores it encrypted and shows only its last four characters back.
 * It never enters the conversation, so the model never sees it, and it is
 * never written into the project's files. Browser keys reach the page;
 * secret keys reach only the owner's Supabase project, when they sync it
 * (D232).
 */
export function KeysPanel({
  projectId,
  snapshot,
  requested = null,
}: {
  projectId: string | null;
  snapshot: ProjectSnapshot | null;
  /** A name a link asked for, to put first. */
  requested?: string | null;
}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [extra, setExtra] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  // Back from signing in to Supabase (D193): read once, as the panel opens.
  const [returning] = useState<SupabaseReturn | null>(() =>
    claimSupabaseReturn(),
  );

  useEffect(() => {
    if (!projectId) return;
    let live = true;
    setLoad({ kind: 'loading' });
    fetchProjectKeys(projectId).then(
      (result) => {
        if (!live) return;
        setLoad(
          result.ok
            ? { kind: 'ready', ...result.value }
            : { kind: 'failed', error: result.failure.message },
        );
      },
      () => {
        if (live) setLoad({ kind: 'failed', error: UNREACHABLE });
      },
    );
    return () => {
      live = false;
    };
  }, [projectId]);

  if (!projectId) {
    return (
      <div className="keys">
        <p className="pane-note">Keys need a saved project.</p>
      </div>
    );
  }

  const stored = load.kind === 'ready' ? load.keys : [];
  // Connect Supabase's grant is shown as the connection, not as a key, and
  // stands in for the access token unless one was pasted too.
  const connected = stored.some((key) => key.name === SUPABASE_OAUTH_KEY);
  const pasted = stored.some((key) => key.name === SUPABASE_TOKEN_KEY);
  const names = [
    ...(requested && !keyNameProblem(requested) ? [requested] : []),
    ...requestedKeyNames(snapshot?.files ?? []),
    ...stored.map((key) => key.name),
    ...extra,
  ]
    .filter((name, index, all) => all.indexOf(name) === index)
    .filter((name) => name !== SUPABASE_OAUTH_KEY)
    .filter((name) => name !== SUPABASE_TOKEN_KEY || pasted || !connected);
  // Sync has something to do with a secret or a backend (D232). A site
  // that only reads Supabase from the browser can still be connected, to
  // fill in its URL and anon key.
  const syncs =
    names.some((name) => keyKind(name) !== 'browser') ||
    requestedKeyNames(snapshot?.files ?? []).includes(SUPABASE_TOKEN_KEY);

  function changed(next: ProjectKeyView | { removed: string }) {
    setLoad((current) => {
      if (current.kind !== 'ready') return current;
      const name = 'removed' in next ? next.removed : next.name;
      const rest = current.keys.filter((key) => key.name !== name);
      return {
        ...current,
        keys:
          'removed' in next
            ? rest
            : [...rest, next].sort((a, b) => a.name.localeCompare(b.name)),
      };
    });
  }

  function add() {
    const name = newName.trim().toUpperCase();
    const problem = keyNameProblem(name);
    if (problem) {
      setNameError(problem);
      return;
    }
    setNameError(null);
    setNewName('');
    setExtra((current) =>
      current.includes(name) ? current : [...current, name],
    );
  }

  return (
    <div className="keys">
      <p className="pane-note">
        Keys for services the site uses. The code reads each one by its name. A
        browser key (VITE_ at the start) is in the page, where visitors can see
        it, so only publishable keys go there. A secret key goes only to your
        own Supabase project, where the site&rsquo;s functions read it. No key
        is in the project&rsquo;s files, its export or GitHub.
      </p>
      {load.kind === 'loading' ? (
        <p className="pane-note">Loading keys…</p>
      ) : null}
      {load.kind === 'failed' ? (
        <p className="pane-note pane-note--error" role="alert">
          {load.error}
        </p>
      ) : null}
      {load.kind === 'ready' && !load.available ? (
        <p className="pane-note">Keys are not set up on this deployment yet.</p>
      ) : null}
      {load.kind === 'ready' && load.available ? (
        <>
          {names.length === 0 ? (
            <p className="pane-note">
              This project reads no keys yet. When a build needs one, its name
              shows here.
            </p>
          ) : (
            <ul className="keys__list">
              {names.map((name) => (
                <KeyRow
                  key={name}
                  projectId={projectId}
                  name={name}
                  stored={stored.find((key) => key.name === name) ?? null}
                  focus={name === requested}
                  onChanged={changed}
                />
              ))}
            </ul>
          )}
          <details className="site-seo">
            <summary>Add a key by name</summary>
            <p className="keys__add">
              <input
                type="text"
                aria-label="Key name"
                placeholder="VITE_MAPS_KEY or STRIPE_SECRET_KEY"
                value={newName}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => setNewName(event.target.value)}
              />
              <button type="button" className="chip" onClick={add}>
                Add
              </button>
            </p>
            {nameError ? (
              <p className="pane-note pane-note--error" role="alert">
                {nameError}
              </p>
            ) : null}
          </details>
          <p className="pane-note">
            A running preview uses a new browser key once it restarts. Publish
            again to put it on the site.
          </p>
          {syncs ||
          connected ||
          returning ||
          (load.supabaseConnect && names.includes('VITE_SUPABASE_URL')) ? (
            <div className="keys__supabase">
              {load.supabaseConnect || connected ? (
                <SupabaseConnect
                  projectId={projectId}
                  connected={connected}
                  returning={returning}
                  onChanged={changed}
                />
              ) : null}
              {syncs ? <SupabaseSync projectId={projectId} /> : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function KeyRow({
  projectId,
  name,
  stored,
  focus,
  onChanged,
}: {
  projectId: string;
  name: string;
  stored: ProjectKeyView | null;
  focus: boolean;
  onChanged: (next: ProjectKeyView | { removed: string }) => void;
}) {
  const id = useId();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const problem = keyValueProblem(value, name);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await saveProjectKey(projectId, name, value).catch(
      () => null,
    );
    setBusy(false);
    if (!result || !result.ok) {
      setError(result ? result.failure.message : UNREACHABLE);
      return;
    }
    setValue('');
    onChanged(result.value);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    const result = await removeProjectKey(projectId, name).catch(() => null);
    setBusy(false);
    if (!result || !result.ok) {
      setError(result ? result.failure.message : UNREACHABLE);
      return;
    }
    onChanged({ removed: name });
  }

  return (
    <li className="keys__row">
      <label htmlFor={`${id}-value`} className="keys__name">
        <code>{name}</code>{' '}
        <span className="keys__kind">
          {KIND_LABELS[keyKind(name) ?? 'browser']}
        </span>{' '}
        <span className="keys__state">
          {stored ? `set, ends in ${stored.last4}` : 'not set'}
        </span>
      </label>
      <form
        className="keys__form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {keyKind(name) === 'browser' ? (
          <input
            id={`${id}-value`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={stored ? 'Enter a new value' : 'Enter the value'}
            value={value}
            disabled={busy}
            autoFocus={focus}
            onChange={(event) => setValue(event.target.value)}
          />
        ) : (
          // A secret can span lines (a PEM key, a JSON credential), which
          // a password field would strip, so it gets a masked text area.
          <textarea
            id={`${id}-value`}
            rows={2}
            autoComplete="off"
            spellCheck={false}
            placeholder={stored ? 'Enter a new value' : 'Enter the value'}
            value={value}
            disabled={busy}
            autoFocus={focus}
            onChange={(event) => setValue(event.target.value)}
          />
        )}
        <button type="submit" className="chip" disabled={busy || value === ''}>
          {busy ? 'Saving…' : stored ? 'Replace' : 'Save'}
        </button>
        {stored ? (
          <button
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => void remove()}
          >
            Remove
          </button>
        ) : null}
      </form>
      {error ? (
        <p className="pane-note pane-note--error" role="alert">
          {error}
        </p>
      ) : null}
    </li>
  );
}

/**
 * Brings the owner's Supabase project up to date with the code: its
 * secrets, its migrations and its functions (`supabase-sync.ts`). Says what
 * it did, and names every table any visitor could read and write.
 */
function SupabaseSync({ projectId }: { projectId: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    { ok: true; sync: SupabaseSyncView } | { ok: false; error: string } | null
  >(null);

  async function sync() {
    setBusy(true);
    setResult(null);
    const answer = await syncSupabase(projectId).catch(() => null);
    setBusy(false);
    setResult(
      !answer
        ? { ok: false, error: UNREACHABLE }
        : answer.ok
          ? { ok: true, sync: answer.value }
          : { ok: false, error: answer.failure.message },
    );
  }

  return (
    <>
      <p className="pane-note">
        Your Supabase project: Connect Supabase, or {SUPABASE_TOKEN_KEY} (from
        supabase.com/dashboard/account/tokens) with VITE_SUPABASE_URL, connects
        it. Sync sets the secret keys there, runs the project&rsquo;s new
        migrations and deploys its functions. Removing a secret here removes it
        there too.
      </p>
      <button
        type="button"
        className="chip"
        disabled={busy}
        onClick={() => void sync()}
      >
        {busy ? 'Syncing…' : 'Sync to Supabase'}
      </button>
      {result && !result.ok ? (
        <p className="pane-note pane-note--error" role="alert">
          {result.error}
        </p>
      ) : null}
      {result && result.ok ? (
        <div role="status">
          <p className="pane-note">
            Synced: {result.sync.secrets}{' '}
            {result.sync.secrets === 1 ? 'secret' : 'secrets'},{' '}
            {result.sync.migrations.length}{' '}
            {result.sync.migrations.length === 1 ? 'migration' : 'migrations'}{' '}
            run, {result.sync.functions.length}{' '}
            {result.sync.functions.length === 1 ? 'function' : 'functions'}{' '}
            deployed.
          </p>
          {result.sync.unprotectedTables.length > 0 ? (
            <p className="pane-note pane-note--error">
              Anyone with the site can read and change these tables, because row
              level security is off: {result.sync.unprotectedTables.join(', ')}.
              Ask for policies on them.
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

const RETURN_PROBLEMS = {
  denied: 'Supabase sign-in was canceled.',
  incomplete:
    'That Supabase sign-in came back incomplete. Use Connect Supabase again.',
} as const;

/**
 * Connect Supabase (D193): signing in to Supabase instead of pasting an
 * access token, then choosing which of the owner's projects the site uses,
 * which sets VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Disconnecting
 * removes the grant; the keys it set stay until removed.
 */
function SupabaseConnect({
  projectId,
  connected,
  returning,
  onChanged,
}: {
  projectId: string;
  connected: boolean;
  returning: SupabaseReturn | null;
  onChanged: (next: ProjectKeyView | { removed: string }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    returning && returning.kind !== 'code'
      ? RETURN_PROBLEMS[returning.kind]
      : null,
  );
  const [projects, setProjects] = useState<SupabaseProjectView[] | null>(null);
  const [chosen, setChosen] = useState('');
  const [using, setUsing] = useState<string | null>(null);

  useEffect(() => {
    if (!returning) return;
    if (returning.kind !== 'code') {
      forgetSupabaseReturn();
      return;
    }
    let live = true;
    setBusy(true);
    finishSupabaseReturn(projectId, returning).then(
      (result) => {
        if (!live) return;
        forgetSupabaseReturn();
        setBusy(false);
        if (!result.ok) {
          setError(result.failure.message);
          return;
        }
        onChanged(result.value.key);
        setProjects(result.value.projects);
        setChosen(result.value.projects[0]?.ref ?? '');
      },
      () => {
        if (!live) return;
        forgetSupabaseReturn();
        setBusy(false);
        setError(UNREACHABLE);
      },
    );
    return () => {
      live = false;
    };
    // Once per return: `onChanged` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, returning]);

  async function connect() {
    setBusy(true);
    setError(null);
    const result = await beginSupabaseConnect(projectId).catch(() => null);
    // On success the browser is on its way to Supabase.
    if (!result || !result.ok) {
      setBusy(false);
      setError(result ? result.failure.message : UNREACHABLE);
    }
  }

  async function list() {
    setBusy(true);
    setError(null);
    const result = await listSupabaseProjects(projectId).catch(() => null);
    setBusy(false);
    if (!result || !result.ok) {
      setError(result ? result.failure.message : UNREACHABLE);
      return;
    }
    setProjects(result.value);
    setChosen(result.value[0]?.ref ?? '');
  }

  async function choose() {
    setBusy(true);
    setError(null);
    const result = await chooseSupabaseProject(projectId, chosen).catch(
      () => null,
    );
    setBusy(false);
    if (!result || !result.ok) {
      setError(result ? result.failure.message : UNREACHABLE);
      return;
    }
    for (const key of result.value) onChanged(key);
    setUsing(
      projects?.find((project) => project.ref === chosen)?.name ?? chosen,
    );
    setProjects(null);
  }

  async function disconnect() {
    setBusy(true);
    setError(null);
    const result = await removeProjectKey(projectId, SUPABASE_OAUTH_KEY).catch(
      () => null,
    );
    setBusy(false);
    if (!result || !result.ok) {
      setError(result ? result.failure.message : UNREACHABLE);
      return;
    }
    setProjects(null);
    setUsing(null);
    onChanged({ removed: SUPABASE_OAUTH_KEY });
  }

  return (
    <div className="keys__connect">
      {connected ? (
        <p className="pane-note">
          Connected to Supabase.
          {using ? ` The site uses ${using}.` : ''}
        </p>
      ) : null}
      {projects ? (
        projects.length === 0 ? (
          <p className="pane-note">
            Your Supabase account has no projects this connection can reach.
            Make one at supabase.com/dashboard, then choose it here.
          </p>
        ) : (
          <p className="keys__add">
            <select
              aria-label="Supabase project"
              value={chosen}
              disabled={busy}
              onChange={(event) => setChosen(event.target.value)}
            >
              {projects.map((project) => (
                <option key={project.ref} value={project.ref}>
                  {project.name || project.ref}
                  {project.region ? ` (${project.region})` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="chip"
              disabled={busy || chosen === ''}
              onClick={() => void choose()}
            >
              Use this project
            </button>
          </p>
        )
      ) : null}
      <p className="keys__add">
        {connected ? (
          <>
            {projects ? null : (
              <button
                type="button"
                className="chip"
                disabled={busy}
                onClick={() => void list()}
              >
                Choose a project
              </button>
            )}
            <button
              type="button"
              className="chip"
              disabled={busy}
              onClick={() => void disconnect()}
            >
              Disconnect
            </button>
          </>
        ) : (
          <button
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => void connect()}
          >
            {busy ? 'Connecting…' : 'Connect Supabase'}
          </button>
        )}
      </p>
      {error ? (
        <p className="pane-note pane-note--error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
