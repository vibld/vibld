import type { StyleColorEdits } from '@vibld/ai/style-gallery';
import type {
  GenerationPlan,
  GenerationRequest,
  ModelProvider,
  ProjectSnapshot,
} from '@vibld/core';
import type { StylePresetId } from '@vibld/ai/style-presets';
import type { StyleDna } from '@vibld/ai/style-dna';
import { getClerkToken } from '../auth/clerk-token.ts';
import { isRunPhase } from './run-phase.ts';
import { isCheckVerdict } from './build-check.ts';
import type { CheckVerdict } from './build-check.ts';
import type { GenerationProgress } from './session.ts';

/**
 * Calls the Worker's /api/plan endpoint.
 *
 * Deliberately plain `fetch` and no model SDK: this module ships in the
 * browser bundle, where a provider credential would be readable by anyone who
 * opens the page (ADR-0006). The key lives only in the Worker.
 *
 * The response is a server-sent event stream. A generation can run for a
 * minute or more, and a buffered response sends no bytes until it finishes --
 * long enough that the browser abandons the request and reports an opaque
 * network error. The stream's keepalives prevent that.
 */

interface PlanEvent {
  event: string;
  data: unknown;
}

/**
 * The endpoint is gated by Clerk now (docs/decisions.md L5): a request with
 * no valid `Authorization: Bearer` token gets a plain 401, not a redirect --
 * there is no login host to bounce to, and no cross-origin hop to be caught
 * by `redirect: 'manual'` the way Access's did.
 */
export class SignInRequiredError extends Error {
  constructor() {
    super(
      'Sign in to generate -- use the "Sign in" button above, then try again.',
    );
    this.name = 'SignInRequiredError';
  }
}

/**
 * The stream stopped before it said how the build ended: the network
 * dropped, the phone slept, the connection closed. Not a failed build.
 * Once the Worker has admitted one it goes on without the page
 * (docs/decisions.md, "Resolved 2026-09-29", keep building), so the
 * builder asks after it instead of reporting it failed.
 */
export class ConnectionLostError extends Error {
  constructor(message = 'The connection closed before generation finished.') {
    super(message);
    this.name = 'ConnectionLostError';
  }
}

/** The service's own words could not be read, which is not the network. */
class MalformedEventError extends Error {}

async function authHeaders(
  getToken: () => Promise<string | null>,
): Promise<Record<string, string>> {
  const token = await getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * Read SSE frames from a response body.
 *
 * Comment lines (`:` prefixed, which is what a keepalive is) carry no data and
 * are skipped -- they exist purely to keep bytes flowing.
 */
export async function* readPlanEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<PlanEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');

        let event = 'message';
        const dataLines: string[] = [];
        for (const line of frame.split('\n')) {
          if (line.startsWith(':')) continue;
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:'))
            dataLines.push(line.slice(5).trim());
        }
        if (dataLines.length === 0) continue;

        try {
          yield { event, data: JSON.parse(dataLines.join('\n')) };
        } catch {
          throw new MalformedEventError(
            'The generation service sent a malformed event.',
          );
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export interface RemoteModelProviderOptions {
  id?: string;
  endpoint?: string;
  fetchImpl?: typeof fetch;
  /**
   * Called as the endpoint reports progress, so the shell can show that a
   * long generation is moving rather than stuck.
   */
  onProgress?: (progress: GenerationProgress) => void;
  /**
   * Aborts the request. That stops the waiting and nothing else once the
   * build has been admitted: the Worker goes on building without the page
   * (docs/decisions.md, "Resolved 2026-09-29", keep building), and Stop
   * ends a build through `stopBuild` with the id `onRun` reports. Before
   * that, aborting still keeps a build from starting at all.
   */
  signal?: AbortSignal;
  /**
   * Called with the Worker's id for the build once it has been admitted:
   * the stream's first event. It is what Stop names, and what the builder
   * asks after if this connection drops before the result arrives.
   */
  onRun?: (runId: string) => void;
  /**
   * Called with the code the build has promoted and is now checking (D69,
   * "show early, badge it"), before its result: the builder shows it with
   * a badge. Again if a repair replaces it.
   */
  onEarly?: (snapshot: ProjectSnapshot) => void;
  /**
   * Called, just before the result is returned, with what the build's
   * check found and the revision it ended at, for a build that was checked.
   */
  onCheck?: (verdict: CheckVerdict, revision: string) => void;
  /**
   * The chosen visual direction, by id. The Worker validates it against the
   * closed set -- the browser is not trusted to have sent a real one.
   */
  style?: StylePresetId | null;
  styleDna?: StyleDna | null;
  /** The gallery style, by id (D145): the Worker writes its tokens file. */
  galleryStyle?: string | null;
  /** Its color edits by token (D147), which the Worker checks again. */
  galleryColors?: StyleColorEdits | null;
  /** Standing instructions for the project, sent with every turn. */
  knowledge?: string | null;
  /**
   * A page to fetch and use as inspiration for this one request. The Worker
   * does the actual fetching and text extraction (`reference-fetch.ts`) --
   * the browser only ever sends the URL, never fetches third-party content
   * itself.
   */
  referenceUrl?: string | null;
  /**
   * Reference screenshots for this build (D251), by upload id. The Worker
   * checks they are the caller's and that the model can read them.
   */
  referenceImages?: readonly { id: string; takeFrom?: string }[] | null;
  /**
   * The chosen model, by id. The Worker checks it against the catalogue and
   * against its own credentials -- the browser is not trusted to have picked
   * one this deployment can serve.
   */
  model?: string | null;
  /**
   * The direction the caller picked from a mockup run (internal issue 185), as the
   * document rather than its name. The Worker bounds it
   * (`MAX_CHOSEN_MOCKUP_CHARS`) and the build's reservation covers it.
   */
  mockup?: { label: string; html: string } | null;
  /**
   * The project this build is for (docs/decisions.md, 2026-09-28,
   * projects). The Worker checks that it is the caller's; without one it
   * builds in the caller's most recently opened project, which is what a
   * builder older than projects gets.
   */
  projectId?: string | null;
  /**
   * Returns the caller's current Clerk session token, or `null` when signed
   * out. Injectable so tests do not need a real Clerk instance; defaults to
   * reading the live one via `window.Clerk`.
   */
  getToken?: () => Promise<string | null>;
}

export class RemoteModelProvider implements ModelProvider {
  readonly id: string;
  readonly #endpoint: string;
  readonly #fetch: typeof fetch;
  readonly #signal?: AbortSignal;
  readonly #onProgress?: RemoteModelProviderOptions['onProgress'];
  readonly #onRun?: RemoteModelProviderOptions['onRun'];
  readonly #onEarly?: RemoteModelProviderOptions['onEarly'];
  readonly #onCheck?: RemoteModelProviderOptions['onCheck'];
  readonly #style: StylePresetId | null;
  readonly #styleDna: StyleDna | null;
  readonly #galleryStyle: string | null;
  readonly #galleryColors: StyleColorEdits | null;
  readonly #knowledge: string | null;
  readonly #referenceUrl: string | null;
  readonly #referenceImages: readonly { id: string; takeFrom?: string }[];
  readonly #model: string | null;
  readonly #mockup: { label: string; html: string } | null;
  readonly #projectId: string | null;
  readonly #getToken: () => Promise<string | null>;

  constructor(options: RemoteModelProviderOptions = {}) {
    this.id = options.id ?? 'remote';
    this.#endpoint = options.endpoint ?? '/api/plan';
    this.#fetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.#signal = options.signal;
    this.#onProgress = options.onProgress;
    this.#onRun = options.onRun;
    this.#onEarly = options.onEarly;
    this.#onCheck = options.onCheck;
    this.#style = options.style ?? null;
    this.#styleDna = options.styleDna ?? null;
    this.#galleryStyle = options.galleryStyle ?? null;
    this.#galleryColors = options.galleryColors ?? null;
    this.#knowledge = options.knowledge ?? null;
    this.#referenceUrl = options.referenceUrl ?? null;
    this.#referenceImages = options.referenceImages ?? [];
    this.#model = options.model ?? null;
    this.#mockup = options.mockup ?? null;
    this.#projectId = options.projectId ?? null;
    this.#getToken = options.getToken ?? getClerkToken;
  }

  async generate(request: GenerationRequest): Promise<GenerationPlan> {
    const response = await this.#fetch(this.#endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...(await authHeaders(this.#getToken)),
      },
      body: JSON.stringify({
        prompt: request.prompt,
        // The revision only, never the files (internal issue 181). The Worker reads the
        // project from storage, so a follow-up on a large project is no
        // longer an upload of the whole thing, and is no longer refused for
        // exceeding a budget that describes a model's context window.
        //
        // Still sent, because it is what catches the project having moved:
        // another tab that promoted while this one sat open changes the
        // accepted revision, and a run that ignored that would return an
        // edit of a project this user never saw.
        ...(request.base ? { base: { revision: request.base.revision } } : {}),
        ...(this.#style ? { style: this.#style } : {}),
        ...(this.#styleDna && Object.keys(this.#styleDna).length > 0
          ? { styleDna: this.#styleDna }
          : {}),
        ...(this.#galleryStyle ? { galleryStyle: this.#galleryStyle } : {}),
        ...(this.#galleryStyle && this.#galleryColors
          ? { galleryColors: this.#galleryColors }
          : {}),
        ...(this.#knowledge ? { knowledge: this.#knowledge } : {}),
        ...(this.#referenceUrl ? { referenceUrl: this.#referenceUrl } : {}),
        ...(this.#referenceImages.length > 0
          ? { referenceImages: this.#referenceImages }
          : {}),
        ...(this.#model ? { model: this.#model } : {}),
        ...(this.#mockup ? { mockup: this.#mockup } : {}),
        ...(this.#projectId ? { projectId: this.#projectId } : {}),
      }),
      signal: this.#signal,
    });

    if (response.status === 401) {
      throw new SignInRequiredError();
    }

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(body?.error ?? `Generation failed (${response.status})`);
    }
    if (!response.body) {
      throw new Error('The generation service returned an empty response.');
    }

    const events = readPlanEvents(response.body);
    for (;;) {
      let next: IteratorResult<PlanEvent>;
      try {
        next = await events.next();
      } catch (error) {
        if (error instanceof MalformedEventError || this.#signal?.aborted) {
          throw error;
        }
        // The body stopped arriving part way: the browser's own "Load
        // failed" or "network error", which says nothing about the build.
        throw new ConnectionLostError();
      }
      if (next.done) break;
      const { event, data } = next.value;
      if (event === 'run') {
        const { runId } = data as { runId?: unknown };
        if (typeof runId === 'string' && runId.length > 0) {
          this.#onRun?.(runId);
        }
        continue;
      }
      if (event === 'progress') {
        const { characters, elapsedMs, stage, step, phase, early } = data as {
          characters?: number;
          elapsedMs?: number;
          stage?: unknown;
          step?: unknown;
          phase?: unknown;
          early?: unknown;
        };
        // The code the build has promoted and is checking (D69), before
        // the progress it came with, so the lifecycle bar and the badge
        // move together.
        const snapshot = earlySnapshot(early);
        if (snapshot) this.#onEarly?.(snapshot);
        // Only the clock is required. Requiring a character count too meant
        // that once generation moved into a durable Workflow, which has no
        // live channel to report one (internal issue 183), every progress event was
        // dropped here and the meter never appeared -- the last cut link in
        // a chain that was otherwise still whole.
        if (typeof elapsedMs === 'number') {
          this.#onProgress?.({
            elapsedMs,
            ...(typeof characters === 'number' ? { characters } : {}),
            ...(stage === 'queued' ||
            stage === 'running' ||
            stage === 'thinking'
              ? { stage }
              : {}),
            // Display text, bounded here as well as where it is sent: it
            // is shown as text and nothing else.
            ...(typeof step === 'string' && step.length > 0
              ? { step: step.slice(0, 120) }
              : {}),
            // Where the build has got to, for the lifecycle bar; one of
            // the phases the Worker names, or nothing.
            ...(isRunPhase(phase) ? { phase } : {}),
          });
        }
        continue;
      }
      if (event === 'error') {
        throw new Error(
          (data as { error?: string }).error ?? 'Generation failed.',
        );
      }
      if (event === 'plan') {
        const { plan, revision, check } = data as {
          plan?: GenerationPlan;
          revision?: unknown;
          check?: unknown;
        };
        if (!plan || !Array.isArray(plan.files)) {
          throw new Error(
            'The generation service returned an unexpected response.',
          );
        }
        if (isCheckVerdict(check) && typeof revision === 'string') {
          this.#onCheck?.(check, revision);
        }
        return plan;
      }
    }

    // The connection closed without a result. Naming it beats the browser's
    // bare "Load failed".
    throw new ConnectionLostError();
  }
}

/**
 * A progress event's `early` code (D69), or nothing when it is absent or
 * not the shape the Worker sends. Every file is checked, because it is put
 * on screen and into the code view as it is.
 */
function earlySnapshot(value: unknown): ProjectSnapshot | null {
  if (typeof value !== 'object' || value === null) return null;
  const { revision, files } = value as { revision?: unknown; files?: unknown };
  if (typeof revision !== 'string' || revision.length === 0) return null;
  if (!Array.isArray(files)) return null;
  const valid = files.every(
    (file: unknown) =>
      typeof file === 'object' &&
      file !== null &&
      typeof (file as { path?: unknown }).path === 'string' &&
      typeof (file as { content?: unknown }).content === 'string',
  );
  if (!valid) return null;
  return {
    revision,
    files: (files as { path: string; content: string }[]).map((file) => ({
      path: file.path,
      content: file.content,
    })),
  };
}

export type GenerationMode = 'model' | 'fake';

/** One entry of the deployment's model picker. */
export interface ModelOption {
  id: string;
  label: string;
  note: string;
  provider: string;
  /**
   * What a build on this model is expected to cost, in micro-USD, and what
   * the figure was read from (`apps/web/worker/build-estimate.ts`): recent
   * builds, inflated so it errs high, or, with too few of them, the most a
   * build can cost. Null when the deployment could not say.
   */
  buildEstimate?: BuildEstimate | null;
}

export interface BuildEstimate {
  microUsd: number;
  basis: 'history' | 'ceiling';
  /** The most a first build's draft can add, in micro-USD. */
  draftMicroUsd: number;
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * The estimate as `/api/config` sent it, or null for anything else. Null
 * too when the draft's share is missing: a figure without it would be
 * lower than what a first build can cost.
 */
export function readBuildEstimate(value: unknown): BuildEstimate | null {
  if (typeof value !== 'object' || value === null) return null;
  const { microUsd, basis, draftMicroUsd } = value as Record<string, unknown>;
  if (!isAmount(microUsd) || !isAmount(draftMicroUsd)) return null;
  if (basis !== 'history' && basis !== 'ceiling') return null;
  return { microUsd, basis, draftMicroUsd };
}

export interface DeploymentConfig {
  generation: GenerationMode;
  models: ModelOption[];
  defaultModel: string | null;
  /**
   * What to say where the picker would be, when the caller's plan is what
   * keeps the other models out of it (D66): a Free account sees GPT-6 Luna
   * alone, and the sentence says why. The Worker writes it, so the builder
   * says what the endpoint enforces. Null for everyone else.
   */
  modelsNote: string | null;
  /**
   * Whether the signed-in caller is a platform admin (docs/decisions.md
   * L4). Only decides whether the shell *offers* the admin credit tool --
   * `/api/admin/*` re-checks this itself at the trusted boundary either
   * way (ADR-0006), same as the model grants this same response reports.
   */
  isAdmin: boolean;
  /**
   * Where the Preview pane runs a project: a sandbox container, or the
   * viewer's own browser on a deployment without one (D125).
   */
  preview: PreviewMode;
}

export type PreviewMode = 'sandbox' | 'browser';

/**
 * Ask the deployment what it can serve. Cached, because the answer cannot
 * change within a page load and every run would otherwise pay for it.
 *
 * The empty model list is the honest answer for a deployment that has no
 * credentials, and for `pnpm dev` where there is no endpoint at all. The
 * picker renders nothing rather than offering a choice that cannot be
 * fulfilled.
 */
const UNCONFIGURED: DeploymentConfig = {
  generation: 'fake',
  models: [],
  defaultModel: null,
  modelsNote: null,
  isAdmin: false,
  preview: 'sandbox',
};

let probe: Promise<DeploymentConfig> | undefined;

export function detectDeploymentConfig(
  fetchImpl?: typeof fetch,
  getToken: () => Promise<string | null> = getClerkToken,
): Promise<DeploymentConfig> {
  probe ??= (async () => {
    const doFetch = fetchImpl ?? globalThis.fetch.bind(globalThis);
    let response: Response;
    try {
      response = await doFetch('/api/config', {
        headers: await authHeaders(getToken),
      });
    } catch {
      // No endpoint at all (pnpm dev, or the static-only deploy): the fake is
      // the correct answer, not an error.
      return UNCONFIGURED;
    }

    // A signed-in-but-rejected probe must not quietly answer "fake". That
    // would run the deterministic provider and present its output as a
    // finished result, which is the one thing the shell must never do -- the
    // user asked a model for a project and would be shown a mock of one
    // instead. A simply signed-out probe also lands here (no token to send),
    // and every caller of this function already treats that rejection as
    // "nothing to show yet" rather than an error worth surfacing.
    if (response.status === 401) {
      throw new SignInRequiredError();
    }

    if (!response.ok) return UNCONFIGURED;
    try {
      const body = (await response.json()) as {
        generation?: unknown;
        models?: unknown;
        defaultModel?: unknown;
        modelsNote?: unknown;
        isAdmin?: unknown;
        preview?: unknown;
      };
      // Every field is checked. This is the deployment's own endpoint, but a
      // shape that drifted would otherwise put `undefined` in a <select> and
      // send it as the model id.
      const models = Array.isArray(body.models)
        ? body.models
            .filter(
              (model): model is ModelOption =>
                typeof model === 'object' &&
                model !== null &&
                typeof (model as ModelOption).id === 'string' &&
                typeof (model as ModelOption).label === 'string',
            )
            .map((model) => ({
              ...model,
              buildEstimate: readBuildEstimate(model.buildEstimate),
            }))
        : [];
      return {
        generation: body.generation === 'model' ? 'model' : 'fake',
        models,
        defaultModel:
          typeof body.defaultModel === 'string' ? body.defaultModel : null,
        modelsNote:
          typeof body.modelsNote === 'string' && body.modelsNote.length > 0
            ? body.modelsNote
            : null,
        isAdmin: body.isAdmin === true,
        preview: body.preview === 'browser' ? 'browser' : 'sandbox',
      };
    } catch {
      return UNCONFIGURED;
    }
  })();

  // A rejected probe must not be cached: the session can be renewed by
  // reloading, and a cached rejection would outlive the problem it describes.
  return probe.catch((error: unknown) => {
    probe = undefined;
    throw error;
  });
}

/** The mode alone, for callers that only need to know which provider runs. */
export function detectGenerationMode(
  fetchImpl?: typeof fetch,
): Promise<GenerationMode> {
  return detectDeploymentConfig(fetchImpl).then((config) => config.generation);
}

export function resetGenerationModeProbe(): void {
  probe = undefined;
}
