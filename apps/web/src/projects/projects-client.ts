import { isSubmissionStatus } from '@vibld/core';
import type {
  ProjectFile,
  ProjectSnapshot,
  SubmissionStatus,
  TranscriptTurn,
} from '@vibld/core';
import type { StyleDna } from '@vibld/ai/style-dna';
import type { StyleColorEdits } from '@vibld/ai/style-gallery';
import type { StylePresetId } from '@vibld/ai/style-presets';
import { getClerkToken } from '../auth/clerk-token.ts';
import type { Tier } from '../billing/billing-client.ts';

/**
 * The builder's half of `/api/projects` (docs/decisions.md, 2026-09-28,
 * projects): listing, opening, saving and the rest.
 *
 * JSX-free for the reason `billing-client.ts` gives: this project's test
 * runner strips types only and errors on JSX, so anything a `*.test.ts`
 * file imports has to stay clear of it.
 *
 * Every call answers rather than throws. A failure carries what kind of
 * failure it was, because the builder does different things with them: a
 * limit offers an upgrade, a missing project goes back to the list, and
 * anything else is shown and can be tried again.
 */

export interface ProjectSettings {
  style: StylePresetId | null;
  referenceUrl: string | null;
  model: string | null;
  /** Null for "never set", which the builder fills from this browser. */
  knowledge: string | null;
  styleDna: StyleDna | null;
  /**
   * The style gallery style, by id (D144). Absent from a Worker older than
   * the gallery, which reads as none.
   */
  galleryStyle?: string | null;
  /** Its color edits by token (D147); absent from an older Worker. */
  galleryColors?: StyleColorEdits | null;
}

export interface ProjectSummary {
  id: string;
  name: string;
  archived: boolean;
  archivedAt: string | null;
  createdAt: string;
  /** The later of the last save and the last accepted build. */
  editedAt: string;
  lastOpenedAt: string;
  hasCode: boolean;
  turns: number;
  /**
   * How many times its settings or conversation have been saved, which a
   * save names as the version it was made from (D63). Absent from a Worker
   * older than versions, whose saves are never refused for it.
   */
  version?: number;
  settings: ProjectSettings;
  /**
   * The project's share link. `url` is null while it is off; `held` is an
   * operator's hold, which the owner cannot lift. Absent from a Worker
   * older than sharing, which reads as off.
   */
  share?: ProjectShare;
  /** The project's published site, or null for one never published. */
  site?: ProjectSite | null;
  /**
   * What search engines and link previews are told about its site (D194).
   * Absent from an older Worker, which reads as nothing set.
   */
  seo?: ProjectSeo;
  /**
   * Whether its published site shows the "Built with vibld" badge (D237).
   * Absent from an older Worker, which reads as on.
   */
  badge?: boolean;
  /**
   * Whether its published site's registry links carry vibld's affiliate
   * tags (D292, D263). Absent from an older Worker, which reads as on.
   */
  affiliate?: boolean;
  /**
   * Who may open its published site (D295). Absent from an older Worker,
   * which reads as anyone.
   */
  access?: ProjectAccess;
  /**
   * The Event pass in force (D297), or null. Absent from an older Worker,
   * which reads as none.
   */
  eventPass?: { endsAt: string } | null;
}

/** Who may open a published site (D196, D295). */
export interface ProjectAccess {
  mode: 'public' | 'link' | 'password';
  /** Whether a password is set; the password itself is never sent back. */
  passwordSet: boolean;
  /** The private link's key, or null for none made yet. */
  linkKey: string | null;
  /** The private link, once the site has an address and a key. */
  link: string | null;
  /**
   * Whether a private mode may be turned on: a paid plan or an Event pass
   * (D299). Absent from an older Worker, which reads as yes.
   */
  privateAllowed?: boolean;
}

/** Null is "not set": the site's own title, description and image stand. */
export interface ProjectSeo {
  title: string | null;
  description: string | null;
  /** An https URL, or a path on the site such as `/og.png`. */
  image: string | null;
  /** False is the owner's opt-out from search engines (D202). */
  indexing: boolean;
}

export interface ProjectShare {
  on: boolean;
  url: string | null;
  held: boolean;
}

export type SiteState = 'live' | 'down' | 'held';

export interface ProjectSite {
  slug: string;
  state: SiteState;
  url: string;
}

export interface ProjectLimits {
  tier: Tier;
  active: number;
  /** Null for no limit. */
  maxActive: number | null;
}

export interface ProjectList {
  projects: ProjectSummary[];
  limits: ProjectLimits;
}

export interface OpenedProject {
  project: ProjectSummary;
  transcript: TranscriptTurn[];
  snapshot: ProjectSnapshot | null;
  /**
   * A build still running in the project, which carried on after the page
   * that started it went away; null for none, and from a Worker older than
   * builds that outlive their page.
   */
  build: { runId: string; startedAt: string } | null;
}

/**
 * The version a save was made from, and the page that made it, so the
 * Worker can refuse a save from a copy another tab has saved over since
 * (docs/decisions.md, "Resolved 2026-09-29 (later)", D63).
 */
export interface SaveGuard {
  version: number;
  writer: string;
}

/** What a save may carry; every field is optional and independent. */
export interface ProjectPatch {
  name?: string;
  archived?: boolean;
  settings?: Partial<ProjectSettings>;
  transcript?: TranscriptTurn[];
  seo?: Partial<ProjectSeo>;
  badge?: boolean;
  affiliate?: boolean;
  access?: {
    mode?: ProjectAccess['mode'];
    password?: string;
    newLink?: true;
  };
}

export type ProjectFailure =
  /** The free tier's limit on active projects (`project-limit`). */
  | { kind: 'limit'; message: string; limit: number }
  /**
   * Saved from another tab since this one read it (`project-changed`), or,
   * for a restore, accepted something else since the history was loaded
   * (`checkpoint-moved`, D152).
   */
  | { kind: 'changed'; message: string }
  /** Gone, or never the caller's: the Worker answers both the same. */
  | { kind: 'not-found'; message: string }
  /** This deployment has no projects (no storage, or no Worker at all). */
  | { kind: 'unavailable'; message: string }
  /** Anything else: the message is the Worker's, or a plain fallback. */
  | { kind: 'failed'; message: string; status: number };

export type ProjectResult<T> =
  { ok: true; value: T } | { ok: false; failure: ProjectFailure };

export interface ClientDeps {
  fetchImpl?: typeof fetch;
  getToken?: () => Promise<string | null>;
}

const GENERIC = 'Could not reach your projects. Try again shortly.';

/** Under the 64 KiB browsers allow a keepalive request, with room to spare. */
const KEEPALIVE_BYTES = 60_000;

async function call(
  path: string,
  init: { method?: string; body?: unknown },
  deps: ClientDeps,
): Promise<ProjectResult<unknown>> {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const token = await (deps.getToken ?? getClerkToken)();
  const body = init.body !== undefined ? JSON.stringify(init.body) : undefined;
  let response: Response;
  try {
    response = await fetchImpl(path, {
      method: init.method ?? 'GET',
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body } : {}),
      // Lets a save sent as the page goes away outlive it. Browsers refuse
      // a keepalive body over 64 KiB outright, so a long conversation is
      // sent without it and takes its chances, like any request would.
      ...(body !== undefined && body.length < KEEPALIVE_BYTES
        ? { keepalive: true }
        : {}),
    });
  } catch {
    return { ok: false, failure: { kind: 'unavailable', message: GENERIC } };
  }

  let answer: unknown = null;
  try {
    answer = await response.json();
  } catch {
    answer = null;
  }
  const record =
    typeof answer === 'object' && answer !== null
      ? (answer as Record<string, unknown>)
      : {};
  // A success that is not JSON is not this Worker answering: the static
  // dev server serves the shell's HTML for any path it does not know.
  if (response.ok && answer === null && response.status !== 204) {
    return { ok: false, failure: { kind: 'unavailable', message: GENERIC } };
  }
  if (response.ok) return { ok: true, value: record };

  const message =
    typeof record.error === 'string' && record.error.length > 0
      ? record.error
      : GENERIC;
  if (record.code === 'project-limit' && typeof record.limit === 'number') {
    return {
      ok: false,
      failure: { kind: 'limit', message, limit: record.limit },
    };
  }
  if (
    response.status === 409 &&
    (record.code === 'project-changed' || record.code === 'checkpoint-moved')
  ) {
    return { ok: false, failure: { kind: 'changed', message } };
  }
  if (response.status === 404) {
    return { ok: false, failure: { kind: 'not-found', message } };
  }
  // A 404 has been taken above. What is left of "this deployment cannot"
  // is a Worker that says it is not configured, or no Worker at all (the
  // static dev server answers an API path with the shell's HTML, which is
  // not JSON).
  if (response.status === 503 || answer === null) {
    return { ok: false, failure: { kind: 'unavailable', message } };
  }
  return {
    ok: false,
    failure: { kind: 'failed', message, status: response.status },
  };
}

function isSummary(value: unknown): value is ProjectSummary {
  const project = value as ProjectSummary;
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof project.id === 'string' &&
    typeof project.name === 'string' &&
    typeof project.archived === 'boolean' &&
    typeof project.editedAt === 'string' &&
    typeof project.settings === 'object' &&
    project.settings !== null
  );
}

const MALFORMED: ProjectResult<never> = {
  ok: false,
  failure: {
    kind: 'failed',
    message: 'The projects service sent something unexpected.',
    status: 200,
  },
};

function project(
  result: ProjectResult<unknown>,
): ProjectResult<ProjectSummary> {
  if (!result.ok) return result;
  const value = (result.value as { project?: unknown }).project;
  return isSummary(value) ? { ok: true, value } : MALFORMED;
}

/** Every project the caller has, most recently opened first. */
export async function listProjects(
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectList>> {
  const result = await call('/api/projects', {}, deps);
  if (!result.ok) return result;
  const { projects, limits } = result.value as {
    projects?: unknown;
    limits?: ProjectLimits;
  };
  if (!Array.isArray(projects) || typeof limits !== 'object' || !limits) {
    return MALFORMED;
  }
  // A malformed row is dropped rather than failing the list: one unreadable
  // project must not hide the rest.
  return { ok: true, value: { projects: projects.filter(isSummary), limits } };
}

export async function createProject(
  body: { name?: string; settings?: Partial<ProjectSettings> } = {},
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectSummary>> {
  return project(await call('/api/projects', { method: 'POST', body }, deps));
}

/** Open a project: its settings, its conversation and its accepted code. */
export async function openProject(
  id: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<OpenedProject>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}`,
    {},
    deps,
  );
  if (!result.ok) return result;
  const {
    project: summary,
    transcript,
    snapshot,
    build,
  } = result.value as {
    project?: unknown;
    transcript?: unknown;
    snapshot?: unknown;
    build?: unknown;
  };
  if (!isSummary(summary) || !Array.isArray(transcript)) return MALFORMED;
  const code = snapshot as ProjectSnapshot | null | undefined;
  const running = build as { runId?: unknown; startedAt?: unknown } | null;
  return {
    ok: true,
    value: {
      project: summary,
      transcript: transcript as TranscriptTurn[],
      snapshot:
        code && typeof code.revision === 'string' && Array.isArray(code.files)
          ? code
          : null,
      build:
        running &&
        typeof running.runId === 'string' &&
        typeof running.startedAt === 'string'
          ? { runId: running.runId, startedAt: running.startedAt }
          : null,
    },
  };
}

/**
 * Save a change. With a guard, a change to the settings or the
 * conversation is refused as `changed` if another tab has saved either
 * since the version it names; without one, it wins, as every save used to.
 */
export async function saveProject(
  id: string,
  patch: ProjectPatch,
  deps: ClientDeps = {},
  guard: SaveGuard | null = null,
): Promise<ProjectResult<ProjectSummary>> {
  return project(
    await call(
      `/api/projects/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: guard ? { ...patch, ...guard } : patch },
      deps,
    ),
  );
}

/**
 * Move one of the caller's site addresses onto this project (D238). The
 * answer is this project's site at that address, down until it is
 * published.
 */
export async function moveSiteAddress(
  id: string,
  slug: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectSite>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/site/move`,
    { method: 'POST', body: { slug } },
    deps,
  );
  if (!result.ok) return result;
  const site = (result.value as { site?: ProjectSite }).site;
  return site && typeof site.slug === 'string' && typeof site.url === 'string'
    ? { ok: true, value: site }
    : MALFORMED;
}

/** One of a project's keys (D193): never its value. */
export interface ProjectKeyView {
  name: string;
  last4: string;
  updatedAt: string;
}

function isKeyView(value: unknown): value is ProjectKeyView {
  const key = value as ProjectKeyView | null;
  return (
    typeof key === 'object' &&
    key !== null &&
    typeof key.name === 'string' &&
    typeof key.last4 === 'string' &&
    typeof key.updatedAt === 'string'
  );
}

/**
 * A project's keys, whether this deployment can store any, and whether it
 * offers Connect Supabase.
 */
export async function fetchProjectKeys(
  id: string,
  deps: ClientDeps = {},
): Promise<
  ProjectResult<{
    available: boolean;
    keys: ProjectKeyView[];
    supabaseConnect: boolean;
  }>
> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/keys`,
    {},
    deps,
  );
  if (!result.ok) return result;
  const body = result.value as {
    available?: unknown;
    keys?: unknown;
    supabaseConnect?: unknown;
  };
  return Array.isArray(body.keys)
    ? {
        ok: true,
        value: {
          available: body.available !== false,
          keys: body.keys.filter(isKeyView),
          supabaseConnect: body.supabaseConnect === true,
        },
      }
    : MALFORMED;
}

/** Set or replace one key. The value goes to vibld and nowhere else. */
export async function saveProjectKey(
  id: string,
  name: string,
  value: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectKeyView>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/keys`,
    { method: 'POST', body: { name, value } },
    deps,
  );
  if (!result.ok) return result;
  const key = (result.value as { key?: unknown }).key;
  return isKeyView(key) ? { ok: true, value: key } : MALFORMED;
}

export async function removeProjectKey(
  id: string,
  name: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<true>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/keys?name=${encodeURIComponent(name)}`,
    { method: 'DELETE' },
    deps,
  );
  return result.ok ? { ok: true, value: true } : result;
}

/** One of a project's visitor payments (D282). */
export interface PaymentItemView {
  /** The browser key the code reads its link as, `VITE_PAY_NAME`. */
  name: string;
  label: string;
  /** Null: the visitor chooses. */
  amountCents: number | null;
  url: string;
}

/** The owner's Stripe account, as last read from Stripe (D287). */
export interface PaymentAccountView {
  connected: boolean;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
}

export interface ProjectPaymentsView {
  /** False where this deployment does not take payments yet. */
  available: boolean;
  account: PaymentAccountView;
  /** vibld's fee on each payment, in percent, for this owner's plan (D286). */
  feePercent: number;
  items: PaymentItemView[];
}

function isPaymentItem(value: unknown): value is PaymentItemView {
  const item = value as PaymentItemView | null;
  return (
    typeof item === 'object' &&
    item !== null &&
    typeof item.name === 'string' &&
    typeof item.label === 'string' &&
    (item.amountCents === null || typeof item.amountCents === 'number') &&
    typeof item.url === 'string'
  );
}

/** A project's payments and the owner's Stripe account. */
export async function fetchProjectPayments(
  id: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectPaymentsView>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/payments`,
    {},
    deps,
  );
  if (!result.ok) return result;
  const body = result.value as Partial<ProjectPaymentsView> | null;
  const account = body?.account;
  return body &&
    Array.isArray(body.items) &&
    typeof account === 'object' &&
    account !== null &&
    typeof body.feePercent === 'number'
    ? {
        ok: true,
        value: {
          available: body.available === true,
          account: {
            connected: account.connected === true,
            chargesEnabled: account.chargesEnabled === true,
            detailsSubmitted: account.detailsSubmitted === true,
          },
          feePercent: body.feePercent,
          items: body.items.filter(isPaymentItem),
        },
      }
    : MALFORMED;
}

/** Set or replace one payment. Its link stays the same through a change. */
export async function saveProjectPayment(
  id: string,
  payment: { name: string; label: string; amountCents: number | null },
  deps: ClientDeps = {},
): Promise<ProjectResult<PaymentItemView>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/payments`,
    { method: 'POST', body: payment },
    deps,
  );
  if (!result.ok) return result;
  const item = (result.value as { item?: unknown }).item;
  return isPaymentItem(item) ? { ok: true, value: item } : MALFORMED;
}

export async function removeProjectPayment(
  id: string,
  name: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<true>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/payments?name=${encodeURIComponent(name)}`,
    { method: 'DELETE' },
    deps,
  );
  return result.ok ? { ok: true, value: true } : result;
}

/** Where to go to connect a Stripe account, or finish connecting it. */
export async function connectPayments(
  projectId: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<string>> {
  const result = await call(
    '/api/payments/connect',
    { method: 'POST', body: { projectId } },
    deps,
  );
  if (!result.ok) return result;
  const url = (result.value as { url?: unknown }).url;
  return typeof url === 'string' && url.startsWith('https://')
    ? { ok: true, value: url }
    : MALFORMED;
}

/** What bringing the owner's Supabase project up to date did (D232). */
export interface SupabaseSyncView {
  ok: boolean;
  secrets: number;
  migrations: string[];
  unprotectedTables: string[];
  functions: string[];
  error?: string;
}

function isSyncView(value: unknown): value is SupabaseSyncView {
  const sync = value as SupabaseSyncView | null;
  return (
    typeof sync === 'object' &&
    sync !== null &&
    typeof sync.ok === 'boolean' &&
    typeof sync.secrets === 'number' &&
    Array.isArray(sync.migrations) &&
    Array.isArray(sync.unprotectedTables) &&
    Array.isArray(sync.functions)
  );
}

/**
 * Sets the project's secrets, runs its migrations and deploys its functions
 * in the owner's Supabase project. A step Supabase refused comes back as a
 * failure with its reason.
 */
export async function syncSupabase(
  id: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<SupabaseSyncView>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/supabase/sync`,
    { method: 'POST', body: {} },
    deps,
  );
  if (!result.ok) return result;
  return isSyncView(result.value)
    ? { ok: true, value: result.value }
    : MALFORMED;
}

/** One of the owner's Supabase projects, for the picker (D193). */
export interface SupabaseProjectView {
  ref: string;
  name: string;
  region: string;
}

function projectsOf(value: unknown): SupabaseProjectView[] | null {
  const projects = (value as { projects?: unknown }).projects;
  if (!Array.isArray(projects)) return null;
  return projects.filter(
    (project): project is SupabaseProjectView =>
      typeof project === 'object' &&
      project !== null &&
      typeof project.ref === 'string' &&
      typeof project.name === 'string' &&
      typeof project.region === 'string',
  );
}

/** Where to send the browser to sign in to Supabase, and its `state`. */
export async function startSupabaseConnect(
  id: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<{ url: string; state: string }>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/supabase/connect`,
    {},
    deps,
  );
  if (!result.ok) return result;
  const { url, state } = result.value as { url?: unknown; state?: unknown };
  return typeof url === 'string' &&
    url.startsWith('https://') &&
    typeof state === 'string'
    ? { ok: true, value: { url, state } }
    : MALFORMED;
}

/** Finishes Connect Supabase, and answers the owner's projects. */
export async function finishSupabaseConnect(
  id: string,
  code: string,
  state: string,
  deps: ClientDeps = {},
): Promise<
  ProjectResult<{ key: ProjectKeyView; projects: SupabaseProjectView[] }>
> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/supabase/connect`,
    { method: 'POST', body: { code, state } },
    deps,
  );
  if (!result.ok) return result;
  const key = (result.value as { key?: unknown }).key;
  const projects = projectsOf(result.value);
  return isKeyView(key) && projects
    ? { ok: true, value: { key, projects } }
    : MALFORMED;
}

export async function listSupabaseProjects(
  id: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<SupabaseProjectView[]>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/supabase/projects`,
    {},
    deps,
  );
  if (!result.ok) return result;
  const projects = projectsOf(result.value);
  return projects ? { ok: true, value: projects } : MALFORMED;
}

/**
 * Uses one of the owner's Supabase projects: sets VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY, and answers both keys.
 */
export async function chooseSupabaseProject(
  id: string,
  ref: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectKeyView[]>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/supabase/projects`,
    { method: 'POST', body: { ref } },
    deps,
  );
  if (!result.ok) return result;
  const keys = (result.value as { keys?: unknown }).keys;
  return Array.isArray(keys) && keys.every(isKeyView)
    ? { ok: true, value: keys }
    : MALFORMED;
}

export async function deleteProject(
  id: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<true>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    deps,
  );
  return result.ok ? { ok: true, value: true } : result;
}

export async function duplicateProject(
  id: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectSummary>> {
  return project(
    await call(
      `/api/projects/${encodeURIComponent(id)}/duplicate`,
      { method: 'POST', body: {} },
      deps,
    ),
  );
}

/**
 * Turn the project's share link on, or off. Off is for good: the link that
 * was sent stops working, and turning it on again makes a new one.
 */
export async function setProjectShared(
  id: string,
  on: boolean,
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectSummary>> {
  return project(
    await call(
      `/api/projects/${encodeURIComponent(id)}/share`,
      on ? { method: 'POST', body: {} } : { method: 'DELETE' },
      deps,
    ),
  );
}

/**
 * What made a checkpoint the accepted one (D152): a build, its repair, the
 * first attempt put back after a repair, a restore from the history, files
 * written with no build (D190, by an assistant or through the API), or the
 * copy the project was made from.
 */
export type CheckpointKind =
  'build' | 'repair' | 'restore' | 'rollback' | 'edit' | 'copy';

export interface Checkpoint {
  revision: string;
  /** The Worker's id for the run that accepted it; null for a copy. */
  runId: string | null;
  kind: CheckpointKind;
  acceptedAt: string;
}

export interface CheckpointHistory {
  /** The accepted revision now, or null for a project never built in. */
  current: string | null;
  /** Newest first. */
  checkpoints: Checkpoint[];
}

const KINDS: readonly string[] = [
  'build',
  'repair',
  'restore',
  'rollback',
  'edit',
  'copy',
];

function isCheckpoint(value: unknown): value is Checkpoint {
  const entry = value as Checkpoint;
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof entry.revision === 'string' &&
    (entry.runId === null || typeof entry.runId === 'string') &&
    KINDS.includes(entry.kind) &&
    typeof entry.acceptedAt === 'string'
  );
}

/** Every checkpoint the project has accepted, newest first (D152). */
export async function fetchCheckpoints(
  id: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<CheckpointHistory>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/checkpoints`,
    {},
    deps,
  );
  if (!result.ok) return result;
  const { current, checkpoints } = result.value as {
    current?: unknown;
    checkpoints?: unknown;
  };
  if (
    !(current === null || typeof current === 'string') ||
    !Array.isArray(checkpoints)
  ) {
    return MALFORMED;
  }
  // As the project list does: one unreadable row does not hide the rest.
  return {
    ok: true,
    value: { current, checkpoints: checkpoints.filter(isCheckpoint) },
  };
}

/**
 * Make `revision` the project's accepted checkpoint again (D152), if
 * `base` is still the accepted one; `changed` when it is not. Answers with
 * the restored code, which the builder then holds as opening a project
 * does.
 */
export async function restoreCheckpoint(
  id: string,
  revision: string,
  base: string | null,
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectSnapshot>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/checkpoints/restore`,
    { method: 'POST', body: { revision, base } },
    deps,
  );
  if (!result.ok) return result;
  const code = (result.value as { snapshot?: ProjectSnapshot }).snapshot;
  return code && typeof code.revision === 'string' && Array.isArray(code.files)
    ? { ok: true, value: code }
    : MALFORMED;
}

/** Files to write into a project, and paths to delete, against `base`. */
export interface FileEdit {
  /** The accepted revision the files were edited from. */
  base: string;
  /** Each replaces the file at its path, or is added. */
  files?: ProjectFile[];
  delete?: string[];
}

/**
 * Write files into the project without a model run (`PUT
 * /api/projects/:id/files`, D190): the Worker makes the result an `edit`
 * checkpoint and spends no credit. Refused while a build runs and on an
 * archived project, and `changed` when `base` is no longer the accepted
 * revision. Answers with the code now accepted, which the builder holds
 * as it holds a restored checkpoint.
 *
 * Edit text in the preview (D209) writes through this, and the content
 * editor (D218) is meant to as well.
 */
export async function editProjectFiles(
  id: string,
  edit: FileEdit,
  deps: ClientDeps = {},
): Promise<ProjectResult<ProjectSnapshot>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/files`,
    {
      method: 'PUT',
      body: {
        base: edit.base,
        ...(edit.files ? { files: edit.files } : {}),
        ...(edit.delete ? { delete: edit.delete } : {}),
      },
    },
    deps,
  );
  if (!result.ok) return result;
  const code = (result.value as { snapshot?: ProjectSnapshot }).snapshot;
  return code && typeof code.revision === 'string' && Array.isArray(code.files)
    ? { ok: true, value: code }
    : MALFORMED;
}

/** One response to a form on the project's published site (D281). */
export interface FormSubmissionView {
  id: string;
  form: string;
  createdAt: string;
  slot: string | null;
  /** Where the owner has got with a quote request (D304). */
  status: SubmissionStatus;
  data: Record<string, string | string[]>;
  /** A paid order refunded when it was canceled (D317). */
  refunded?: boolean;
  /** A refund Stripe accepted and then failed; the visitor was charged. */
  refundFailed?: boolean;
  /** When the visitor gave their place back (D328). */
  canceledAt?: string;
}

/** A form, by how many responses it has and when the latest came. */
export interface FormSummaryView {
  name: string;
  count: number;
  lastAt: string;
}

export interface FormsInboxView {
  email: boolean;
  /** Whether visitors who sign up are sent a confirmation (D328). */
  confirmations: boolean;
  /** The published site's limits file; null when no site is up. */
  limits: string | null;
  forms: FormSummaryView[];
  submissions: FormSubmissionView[];
  next: string | null;
}

function isSubmissionView(value: unknown): value is FormSubmissionView {
  const row = value as FormSubmissionView | null;
  return (
    typeof row === 'object' &&
    row !== null &&
    typeof row.id === 'string' &&
    typeof row.form === 'string' &&
    typeof row.createdAt === 'string' &&
    typeof row.data === 'object' &&
    row.data !== null
  );
}

/** One page of the site's form responses, newest first. */
export async function fetchFormsInbox(
  id: string,
  options: {
    form?: string | null;
    status?: SubmissionStatus | null;
    before?: string | null;
  } = {},
  deps: ClientDeps = {},
): Promise<ProjectResult<FormsInboxView>> {
  const query = new URLSearchParams();
  if (options.form) query.set('form', options.form);
  if (options.status) query.set('status', options.status);
  if (options.before) query.set('before', options.before);
  const search = query.size > 0 ? `?${query}` : '';
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/forms${search}`,
    {},
    deps,
  );
  if (!result.ok) return result;
  const body = result.value as Record<string, unknown>;
  if (!Array.isArray(body.submissions) || !Array.isArray(body.forms)) {
    return MALFORMED;
  }
  return {
    ok: true,
    value: {
      email: body.email !== false,
      confirmations: body.confirmations !== false,
      limits: typeof body.limits === 'string' ? body.limits : null,
      forms: (body.forms as FormSummaryView[]).filter(
        (form) => typeof form?.name === 'string',
      ),
      submissions: body.submissions.filter(isSubmissionView).map((row) => ({
        ...row,
        status: isSubmissionStatus(row.status) ? row.status : 'new',
        refunded: row.refunded === true,
        refundFailed: row.refundFailed === true,
      })),
      next: typeof body.next === 'string' ? body.next : null,
    },
  };
}

/** Switch the email about new responses on or off. */
export async function saveFormEmail(
  id: string,
  email: boolean,
  deps: ClientDeps = {},
): Promise<ProjectResult<boolean>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/forms`,
    { method: 'PATCH', body: { email } },
    deps,
  );
  if (!result.ok) return result;
  const saved = (result.value as { email?: unknown }).email;
  return typeof saved === 'boolean' ? { ok: true, value: saved } : MALFORMED;
}

/** Switch the confirmation to visitors who sign up on or off (D328). */
export async function saveConfirmations(
  id: string,
  confirmations: boolean,
  deps: ClientDeps = {},
): Promise<ProjectResult<boolean>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/forms`,
    { method: 'PATCH', body: { confirmations } },
    deps,
  );
  if (!result.ok) return result;
  const saved = (result.value as { confirmations?: unknown }).confirmations;
  return typeof saved === 'boolean' ? { ok: true, value: saved } : MALFORMED;
}

/** Every response to one form, oldest first, for its roster (D328). */
export async function fetchRoster(
  id: string,
  form: string,
  deps: ClientDeps = {},
): Promise<ProjectResult<FormSubmissionView[]>> {
  const result = await exportFormResponses(id, 'json', form, deps);
  if (!result.ok) return result;
  try {
    const body = JSON.parse(await result.value.blob.text()) as {
      responses?: unknown;
    };
    return Array.isArray(body.responses)
      ? { ok: true, value: body.responses.filter(isSubmissionView) }
      : MALFORMED;
  } catch {
    return MALFORMED;
  }
}

/** Mark a quote request new, quoted, won or lost (D304). */
export async function saveFormStatus(
  id: string,
  responseId: string,
  status: SubmissionStatus,
  deps: ClientDeps = {},
): Promise<ProjectResult<{ status: SubmissionStatus; refunded: boolean }>> {
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/forms`,
    { method: 'PATCH', body: { id: responseId, status } },
    deps,
  );
  if (!result.ok) return result;
  const saved = result.value as { status?: unknown; refunded?: unknown };
  return isSubmissionStatus(saved.status)
    ? {
        ok: true,
        value: { status: saved.status, refunded: saved.refunded === true },
      }
    : MALFORMED;
}

/** Remove one response, or every response to one form. */
export async function removeFormResponses(
  id: string,
  target: { id: string } | { form: string },
  deps: ClientDeps = {},
): Promise<ProjectResult<true>> {
  const query =
    'id' in target
      ? `id=${encodeURIComponent(target.id)}`
      : `form=${encodeURIComponent(target.form)}`;
  const result = await call(
    `/api/projects/${encodeURIComponent(id)}/forms?${query}`,
    { method: 'DELETE' },
    deps,
  );
  return result.ok ? { ok: true, value: true } : result;
}

/** Every response as a file to save: CSV, or JSON. */
export async function exportFormResponses(
  id: string,
  format: 'csv' | 'json',
  form: string | null,
  deps: ClientDeps = {},
): Promise<ProjectResult<{ blob: Blob; filename: string }>> {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const token = await (deps.getToken ?? getClerkToken)();
  const query = new URLSearchParams({ format });
  if (form) query.set('form', form);
  let response: Response;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(id)}/forms/export?${query}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    );
  } catch {
    return { ok: false, failure: { kind: 'unavailable', message: GENERIC } };
  }
  if (!response.ok) {
    return {
      ok: false,
      failure: {
        kind: 'unavailable',
        message: 'The export could not be made.',
      },
    };
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const filename =
    /filename="([^"]+)"/.exec(disposition)?.[1] ?? `responses.${format}`;
  return { ok: true, value: { blob: await response.blob(), filename } };
}
