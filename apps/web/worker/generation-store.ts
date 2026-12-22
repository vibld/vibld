/**
 * A `GenerationStore` (`@vibld/core`) backed by D1 and R2 -- the control
 * plane persistence docs/decisions.md L24/L25 call for.
 *
 * File content lives in R2, content-addressed by revision at
 * `projects/{projectId}/snapshots/{revision}.json`. D1 holds only metadata:
 * which revision a project has accepted, and one row per generation run.
 * Splitting it this way means promotion never copies file content -- a
 * staged snapshot is already sitting in R2 by the time it is accepted, so
 * accepting it is a metadata update, not a rewrite.
 *
 * The compare-and-set `promote` this module implements is what D12 requires
 * ("stage edits against a known base revision... enforce one writer per
 * project and surface conflicts without overwriting user work") and what
 * ADR-0006 assumes exists. It is a single conditional `UPDATE`, not a
 * read-then-write: the row either matches `expectedBaseRevision` and is
 * counted in `meta.changes`, or nothing is written. Two requests racing to
 * promote the same base revision can both attempt it; at most one succeeds.
 */

import {
  DEFAULT_PROJECT_NAME,
  isRunStop,
  projectNameFromSite,
  stopIsRecordable,
} from '@vibld/core';
import type {
  GenerationStageRecord,
  GenerationStore,
  ProjectSnapshot,
  PromotionResult,
  RunStepTrace,
  RunTrace,
} from '@vibld/core';

/**
 * The stage row a run's check is recorded under (D69): `<runId>:verify`,
 * beside the `:repair` and `:restore` rows its repair turn writes.
 */
export const CHECK_SUFFIX = ':verify';

export function checkRunId(runId: string): string {
  return `${runId}${CHECK_SUFFIX}`;
}

/**
 * How long a run's stage may go unchanged and still be a run in flight.
 *
 * Twice a run's whole wall-clock budget (`RUN_WALL_CLOCK_BUDGET_MS`, fifteen
 * minutes), because a repair turn can follow a build. A stage older than
 * this and still not settled belongs to a run that was stopped between
 * steps and never came back, and must not block a deletion for ever.
 */
export const RUN_IN_FLIGHT_MS = 30 * 60_000;

/**
 * The run id a rollback's stage row is recorded under (D152): its own id,
 * with no `:`, so nothing that reads a run's rows by prefix (`settleRun`,
 * `ProjectStore.runStages`) ever takes it for part of a build.
 */
export const ROLLBACK_PREFIX = 'rollback-';

export function rollbackRunId(id: string): string {
  return `${ROLLBACK_PREFIX}${id}`;
}

/**
 * The run id an edit's stage row is recorded under (D190): files written
 * straight into the accepted code, by an assistant or through the API,
 * with no build. Its own id with no `:`, for the reason a rollback's is.
 */
export const EDIT_PREFIX = 'edit-';

export function editRunId(id: string): string {
  return `${EDIT_PREFIX}${id}`;
}

/** The most checkpoints a project's history lists (D152). */
export const MAX_CHECKPOINTS = 100;

/**
 * What made a checkpoint the accepted one, read from its run id:
 *
 *   build      a build was promoted to it
 *   repair     a build's repair turn was (D69, `runId:repair`)
 *   restore    a repair was given up and the first attempt put back
 *              (`runId:restore`)
 *   rollback   somebody restored it from the history (D152)
 *   edit       files were written into it directly, with no build
 *              (D190, `PUT /api/projects/:id/files`)
 *   copy       it came with the project, from a duplicate or a remix, and
 *              no run in this project ever accepted it
 */
export type CheckpointKind =
  'build' | 'repair' | 'restore' | 'rollback' | 'edit' | 'copy';

export interface Checkpoint {
  revision: string;
  /** The stage row's run id; null for a `copy`, which has none. */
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

export type RollbackResult =
  | { outcome: 'restored'; snapshot: ProjectSnapshot }
  /** The revision is not in R2: nothing to restore, and nothing written. */
  | { outcome: 'missing' }
  /** The project was deleted: nothing written. */
  | { outcome: 'gone' }
  /** The accepted revision was not `expectedBase`; it is `current`. */
  | { outcome: 'stale'; current: string | null }
  /** A build is running in the project: nothing moved. */
  | { outcome: 'busy' }
  /** The project was archived: nothing moved. */
  | { outcome: 'archived' };

export type EditResult =
  | { outcome: 'committed'; snapshot: ProjectSnapshot }
  /** The project was deleted: nothing written. */
  | { outcome: 'gone' }
  /** The accepted revision was not `expectedBase`; it is `current`. */
  | { outcome: 'stale'; current: string | null }
  /** A build is running in the project: nothing moved. */
  | { outcome: 'busy' }
  /** The project was archived: nothing moved. */
  | { outcome: 'archived' }
  /**
   * Another revision's files are stored under this one's name: nothing
   * written, so the one copy of that revision is not overwritten.
   */
  | { outcome: 'collision' };

function checkpointKind(runId: string): CheckpointKind {
  if (runId.startsWith(ROLLBACK_PREFIX)) return 'rollback';
  if (runId.startsWith(EDIT_PREFIX)) return 'edit';
  if (runId.endsWith(':repair')) return 'repair';
  if (runId.endsWith(':restore')) return 'restore';
  return 'build';
}

/** How a check ends: it builds, it does not, or nothing could say. */
export type CheckStageState = 'accepted' | 'failed' | 'idle';

/**
 * Where one revision of a project is stored. Exported for the one other
 * writer of this layout, duplicating a project (`project-store.ts`), which
 * puts the copy exactly where this store will look for it.
 */
export function snapshotKey(projectId: string, revision: string): string {
  return `projects/${projectId}/snapshots/${revision}.json`;
}

async function readSnapshot(
  bucket: R2Bucket,
  projectId: string,
  revision: string | null | undefined,
): Promise<ProjectSnapshot | undefined> {
  if (!revision) return undefined;
  const object = await bucket.get(snapshotKey(projectId, revision));
  if (!object) return undefined;
  return JSON.parse(await object.text()) as ProjectSnapshot;
}

async function writeSnapshot(
  bucket: R2Bucket,
  projectId: string,
  snapshot: ProjectSnapshot,
): Promise<void> {
  await bucket.put(
    snapshotKey(projectId, snapshot.revision),
    JSON.stringify(snapshot),
  );
}

interface ProjectRow {
  id: string;
  accepted_revision: string | null;
}

interface StageRow {
  run_id: string;
  project_id: string;
  base_revision: string | null;
  state: string;
  snapshot_revision: string | null;
}

interface TraceRow {
  run_id: string;
  project_id: string;
  stop: string;
  model: string;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  context_window: number;
  cost_micro_usd: number;
  elapsed_ms: number;
  ended_at: string;
  /** NULL on a row written before `0037_run_trace_steps.sql`. */
  reasoning_tokens?: number | null;
  steps_json?: string | null;
}

/** A count that is a whole, non-negative number, or nothing. */
function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : undefined;
}

/**
 * A row's steps, read back defensively: a column this build did not write
 * (an older one, or a hand edit) is read as no steps rather than trusted,
 * and a step without the shape is dropped.
 */
export function readSteps(
  json: string | null | undefined,
): RunStepTrace[] | undefined {
  if (!json) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) return undefined;
  const steps: RunStepTrace[] = [];
  for (const item of parsed) {
    if (typeof item !== 'object' || item === null) continue;
    const step = item as Record<string, unknown>;
    const ms = count(step.ms);
    if (typeof step.name !== 'string' || ms === undefined) continue;
    const reasoningTokens = count(step.reasoningTokens);
    steps.push({
      name: step.name.slice(0, 64),
      ms,
      outputTokens: count(step.outputTokens) ?? 0,
      ...(reasoningTokens === undefined ? {} : { reasoningTokens }),
    });
  }
  return steps;
}

/**
 * The steps as the column stores them: compact JSON, in order, each step's
 * name, time and output, and its reasoning only where it was reported.
 * NULL for a run with none.
 */
export function writeSteps(
  steps: readonly RunStepTrace[] | undefined,
): string | null {
  if (!steps || steps.length === 0) return null;
  return JSON.stringify(
    steps.map((step) => ({
      name: step.name,
      ms: Math.max(0, Math.round(step.ms)),
      outputTokens: step.outputTokens,
      ...(step.reasoningTokens === undefined
        ? {}
        : { reasoningTokens: step.reasoningTokens }),
    })),
  );
}

function toTrace(row: TraceRow): RunTrace {
  const steps = readSteps(row.steps_json);
  const reasoningTokens = count(row.reasoning_tokens);
  return {
    runId: row.run_id,
    projectId: row.project_id,
    // Read back through the guard rather than cast. A row written by an
    // older deployment, or by hand, can hold a value this build does not
    // know, and `provider-error` is the honest answer for a stop that cannot
    // be read: it says the run did not finish cleanly without inventing a
    // reason it did not have.
    stop: isRunStop(row.stop) ? row.stop : 'provider-error',
    model: row.model,
    inputTokens: row.input_tokens,
    cachedInputTokens: row.cached_input_tokens,
    outputTokens: row.output_tokens,
    contextWindow: row.context_window,
    costMicroUsd: row.cost_micro_usd,
    elapsedMs: row.elapsed_ms,
    endedAt: row.ended_at,
    ...(reasoningTokens === undefined ? {} : { reasoningTokens }),
    ...(steps && steps.length > 0 ? { steps } : {}),
  };
}

export class D1GenerationStore implements GenerationStore {
  #db: D1Database;
  #bucket: R2Bucket;

  constructor(db: D1Database, bucket: R2Bucket) {
    this.#db = db;
    this.#bucket = bucket;
  }

  /**
   * Record what became of one run (internal issue 167).
   *
   * Refuses to write a trace for a stop that did not describe a run, which
   * is the rule that keeps a refusal out of somebody's generation history.
   * Asked of the reason rather than remembered here, so the two places that
   * could disagree cannot.
   *
   * `ON CONFLICT DO NOTHING` keeps the first answer. A run ends once; a
   * second write for the same id is a retried step, and the later attempt
   * knows no more than the first did.
   */
  async saveTrace(trace: RunTrace): Promise<void> {
    if (!stopIsRecordable(trace.stop)) return;
    await this.#db
      .prepare(
        `INSERT INTO generation_run_traces
           (run_id, project_id, stop, model, input_tokens, cached_input_tokens,
            output_tokens, context_window, cost_micro_usd, elapsed_ms, ended_at,
            reasoning_tokens, steps_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
         ON CONFLICT(run_id) DO NOTHING`,
      )
      .bind(
        trace.runId,
        trace.projectId,
        trace.stop,
        trace.model,
        trace.inputTokens,
        trace.cachedInputTokens,
        trace.outputTokens,
        trace.contextWindow,
        trace.costMicroUsd,
        trace.elapsedMs,
        trace.endedAt,
        trace.reasoningTokens ?? null,
        writeSteps(trace.steps),
      )
      .run();
  }

  /**
   * This project's runs, newest first, so the builder can rehydrate them
   * after a reload rather than holding them in memory and losing them.
   */
  async tracesForProject(projectId: string, limit = 20): Promise<RunTrace[]> {
    const result = await this.#db
      .prepare(
        `SELECT run_id, project_id, stop, model, input_tokens,
                cached_input_tokens, output_tokens, context_window,
                cost_micro_usd, elapsed_ms, ended_at, reasoning_tokens,
                steps_json
           FROM generation_run_traces
          WHERE project_id = ?1
          ORDER BY ended_at DESC
          LIMIT ?2`,
      )
      .bind(projectId, limit)
      .all<TraceRow>();
    return (result.results ?? []).map(toTrace);
  }

  async saveStage(record: GenerationStageRecord): Promise<void> {
    const now = new Date().toISOString();

    // A project row must exist before promote()'s compare-and-set UPDATE can
    // match it. saveStage always runs before promote in real usage
    // (durable-runner.ts stages every state transition), so creating the
    // row here -- as a no-op when it already exists -- means promote()
    // never has to decide between inserting and updating.
    await this.#db
      .prepare(
        `INSERT INTO generation_projects (id, accepted_revision, created_at, updated_at)
         VALUES (?1, NULL, ?2, ?2)
         ON CONFLICT(id) DO NOTHING`,
      )
      .bind(record.projectId, now)
      .run();

    if (record.snapshot) {
      await writeSnapshot(this.#bucket, record.projectId, record.snapshot);
    }

    await this.#db
      .prepare(
        `INSERT INTO generation_stages
           (run_id, project_id, base_revision, state, snapshot_revision, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
         ON CONFLICT(run_id) DO UPDATE SET
           project_id = excluded.project_id,
           base_revision = excluded.base_revision,
           state = excluded.state,
           snapshot_revision = excluded.snapshot_revision,
           updated_at = excluded.updated_at`,
      )
      .bind(
        record.runId,
        record.projectId,
        record.baseRevision,
        record.state,
        record.snapshot?.revision ?? null,
        now,
      )
      .run();
  }

  /**
   * Record that a run has been created, before any step of it has run.
   *
   * A bounded build writes its first stage only once its model steps are
   * over, in `assemble`, so without this a run spends most of its life with
   * no row at all: invisible to `ProjectStore.runInFlight` and to a builder
   * reopening the project to ask whether it is still going
   * (docs/decisions.md, "Resolved 2026-09-29", keep building).
   *
   * `DO NOTHING` on a row that exists, so it can never put back a run that
   * has already moved past `planning`.
   */
  async openStage(record: {
    runId: string;
    projectId: string;
    baseRevision: string | null;
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.#db
      .prepare(
        `INSERT INTO generation_stages
           (run_id, project_id, base_revision, state, snapshot_revision, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'planning', NULL, ?4, ?4)
         ON CONFLICT(run_id) DO NOTHING`,
      )
      .bind(record.runId, record.projectId, record.baseRevision, now)
      .run();
  }

  /**
   * Record that run `runId` has promoted `revision` and is now checking it
   * (D69): its own row, `runId:verify`, at `validating`, whose revision is
   * the one the builder is shown while the check runs.
   *
   * A row of its own rather than a new state on the run's row, because
   * that row is already `accepted`, which is true, and everything that asks
   * whether a run has ended (`ProjectStore.runInFlight`, `unendedRuns`,
   * `/api/runs/:id`) reads every row of a run and already counts one that
   * has not ended as the run still going. So a reopened project finds a
   * build that is still being checked, and a project is not deleted from
   * under a repair that is about to promote into it.
   *
   * `DO NOTHING` on a row that exists, so a replayed step never reopens a
   * check that has closed. The snapshot is already in R2, promoted, so
   * nothing is written there.
   */
  async openCheck(record: {
    runId: string;
    projectId: string;
    baseRevision: string | null;
    revision: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.#db
      .prepare(
        `INSERT INTO generation_stages
           (run_id, project_id, base_revision, state, snapshot_revision, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'validating', ?4, ?5, ?5)
         ON CONFLICT(run_id) DO NOTHING`,
      )
      .bind(
        checkRunId(record.runId),
        record.projectId,
        record.baseRevision,
        record.revision,
        now,
      )
      .run();
  }

  /**
   * End run `runId`'s check (D69) at what it found, `revision` being the
   * one the run ended at:
   *
   *   accepted   it was built and it builds
   *   failed     it was built and it does not
   *   idle       nothing could judge whether it builds
   *
   * Only a check still open is closed, so asking twice is asking once and
   * a check a Stop already ended is left as the Stop left it.
   */
  async closeCheck(
    runId: string,
    state: CheckStageState,
    revision: string | null,
  ): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE generation_stages
            SET state = ?2, snapshot_revision = COALESCE(?3, snapshot_revision),
                updated_at = ?4
          WHERE run_id = ?1
            AND state NOT IN ('accepted', 'failed', 'cancelled', 'idle')`,
      )
      .bind(checkRunId(runId), state, revision, new Date().toISOString())
      .run();
  }

  /** One revision of a project, whether or not it is the accepted one. */
  async loadRevision(
    projectId: string,
    revision: string,
  ): Promise<ProjectSnapshot | undefined> {
    return readSnapshot(this.#bucket, projectId, revision);
  }

  /**
   * End every stage of run `runId` that has not ended, as `state`: the
   * run's own row and the ones its repair turn writes under `runId:repair`
   * and `runId:restore`.
   *
   * Its check (`runId:verify`, D69) ends as `idle` whichever `state` says:
   * a check that was stopped or cut off found nothing about the project,
   * and `failed` there would read as "it does not build".
   *
   * For a run that stopped without writing its own end: one somebody
   * stopped (`cancelled`), or one the Workflow engine reports finished,
   * errored or terminated while its row still says `planning`. Left alone,
   * that row reads as a run in flight for `RUN_IN_FLIGHT_MS` and as
   * `planning` for ever after.
   *
   * A row that has ended is never touched, so this cannot overwrite an
   * accepted run, and asking twice is the same as asking once. Matched by
   * prefix without `LIKE`, so an id cannot carry a wildcard into it.
   */
  async settleRun(runId: string, state: 'failed' | 'cancelled'): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE generation_stages
            SET state = CASE WHEN run_id = ?1 || '${CHECK_SUFFIX}'
                             THEN 'idle' ELSE ?2 END,
                updated_at = ?3
          WHERE (run_id = ?1 OR substr(run_id, 1, length(?1) + 1) = ?1 || ':')
            AND state NOT IN ('accepted', 'failed', 'cancelled', 'idle')`,
      )
      .bind(runId, state, new Date().toISOString())
      .run();
  }

  async loadStage(runId: string): Promise<GenerationStageRecord | undefined> {
    const row = await this.#db
      .prepare(
        `SELECT run_id, project_id, base_revision, state, snapshot_revision
         FROM generation_stages WHERE run_id = ?1`,
      )
      .bind(runId)
      .first<StageRow>();
    if (!row) return undefined;

    const snapshot = await readSnapshot(
      this.#bucket,
      row.project_id,
      row.snapshot_revision,
    );

    return {
      runId: row.run_id,
      projectId: row.project_id,
      baseRevision: row.base_revision,
      // GenerationState is a closed union; this table only ever holds
      // values this module itself writes, all of which are valid members.
      state: row.state as GenerationStageRecord['state'],
      snapshot,
    };
  }

  async loadAccepted(projectId: string): Promise<ProjectSnapshot | undefined> {
    const row = await this.#db
      .prepare(
        `SELECT id, accepted_revision FROM generation_projects WHERE id = ?1`,
      )
      .bind(projectId)
      .first<ProjectRow>();
    if (!row) return undefined;
    return readSnapshot(this.#bucket, projectId, row.accepted_revision);
  }

  async promote(
    projectId: string,
    runId: string,
    expectedBaseRevision: string | null,
    snapshot: ProjectSnapshot,
  ): Promise<PromotionResult> {
    const stage = await this.#db
      .prepare(
        `SELECT run_id, project_id FROM generation_stages WHERE run_id = ?1`,
      )
      .bind(runId)
      .first<Pick<StageRow, 'run_id' | 'project_id'>>();

    if (!stage || stage.project_id !== projectId) {
      return { promoted: false, current: await this.loadAccepted(projectId) };
    }

    // Written before the compare-and-set so the accepted pointer, once it
    // moves, always points at content that is already there -- never a
    // pointer to a write that could still fail.
    await writeSnapshot(this.#bucket, projectId, snapshot);

    const now = new Date().toISOString();
    // The `IS` operator is SQLite's NULL-safe equality: it handles
    // `expectedBaseRevision = NULL` (a brand-new project's first promotion)
    // the same single WHERE clause handles every other revision string.
    const update = await this.#db
      .prepare(
        `UPDATE generation_projects
         SET accepted_revision = ?1, updated_at = ?2
         WHERE id = ?3 AND accepted_revision IS ?4`,
      )
      .bind(snapshot.revision, now, projectId, expectedBaseRevision)
      .run();

    if (update.meta.changes !== 1) {
      return { promoted: false, current: await this.loadAccepted(projectId) };
    }

    await this.#db
      .prepare(
        `UPDATE generation_stages
         SET state = 'accepted', snapshot_revision = ?1, updated_at = ?2
         WHERE run_id = ?3`,
      )
      .bind(snapshot.revision, now, runId)
      .run();
    await this.#nameProject(projectId, snapshot);

    return { promoted: true, current: snapshot };
  }

  /**
   * Names a project nobody has named after the site just built in it
   * (D328), so a list of projects is not a list of "Untitled project". A
   * name anybody chose is never replaced, and a failure here is not the
   * build's.
   */
  async #nameProject(
    projectId: string,
    snapshot: ProjectSnapshot,
  ): Promise<void> {
    const name = projectNameFromSite(snapshot.files);
    if (!name) return;
    try {
      await this.#db
        .prepare(`UPDATE projects SET name = ?2 WHERE id = ?1 AND name = ?3`)
        .bind(projectId, name, DEFAULT_PROJECT_NAME)
        .run();
    } catch (error) {
      console.error('project could not be named', projectId, error);
    }
  }

  /**
   * Every revision this project has accepted, newest first, at most
   * `MAX_CHECKPOINTS` (D152): one entry per acceptance, so a checkpoint
   * accepted twice (a rollback to it, or a first attempt restored after a
   * repair) is listed each time it was.
   *
   * A check's own row (`runId:verify`, D69) is left out: it records what a
   * build check found about a revision its run already accepted, not an
   * acceptance of its own. The accepted revision is always in the list,
   * even when no row here accepted it: a copied project starts at its
   * source's revision with none of its source's runs, and a project whose
   * last acceptance is older than the cap is still at that revision.
   */
  async listCheckpoints(
    projectId: string,
    limit = MAX_CHECKPOINTS,
  ): Promise<CheckpointHistory> {
    const [project, rows] = await Promise.all([
      this.#db
        .prepare(
          `SELECT id, accepted_revision, updated_at FROM generation_projects
            WHERE id = ?1`,
        )
        .bind(projectId)
        .first<ProjectRow & { updated_at: string }>(),
      this.#db
        .prepare(
          `SELECT run_id, snapshot_revision, updated_at FROM generation_stages
            WHERE project_id = ?1
              AND state = 'accepted'
              AND snapshot_revision IS NOT NULL
              AND substr(run_id, -length(?2)) <> ?2
            ORDER BY updated_at DESC, run_id DESC
            LIMIT ?3`,
        )
        .bind(projectId, CHECK_SUFFIX, limit)
        .all<{
          run_id: string;
          snapshot_revision: string;
          updated_at: string;
        }>(),
    ]);
    const checkpoints: Checkpoint[] = (rows.results ?? []).map((row) => ({
      revision: row.snapshot_revision,
      runId: row.run_id,
      kind: checkpointKind(row.run_id),
      acceptedAt: row.updated_at,
    }));
    const current = project?.accepted_revision ?? null;
    if (
      current !== null &&
      !checkpoints.some((checkpoint) => checkpoint.revision === current)
    ) {
      // Its own last acceptance, when there is one past the cap, or else
      // when the pointer was set without a run: the copy's creation.
      const older = await this.#db
        .prepare(
          `SELECT run_id, updated_at FROM generation_stages
            WHERE project_id = ?1 AND state = 'accepted'
              AND snapshot_revision = ?2
              AND substr(run_id, -length(?3)) <> ?3
            ORDER BY updated_at DESC, run_id DESC
            LIMIT 1`,
        )
        .bind(projectId, current, CHECK_SUFFIX)
        .first<{ run_id: string; updated_at: string }>();
      const entry: Checkpoint = older
        ? {
            revision: current,
            runId: older.run_id,
            kind: checkpointKind(older.run_id),
            acceptedAt: older.updated_at,
          }
        : {
            revision: current,
            runId: null,
            kind: 'copy',
            acceptedAt: project!.updated_at,
          };
      checkpoints.unshift(entry);
      if (checkpoints.length > limit) checkpoints.pop();
    }
    return { current, checkpoints };
  }

  /**
   * Make `revision`, one this project has accepted before, the accepted
   * one again (D152), if the accepted revision is still `expectedBase`.
   *
   * A promotion like `restoreFirstAttempt`'s: a stage row of its own, under
   * `runId`, and a compare-and-set against the revision the caller was
   * looking at, so a build or another tab that has moved the project since
   * wins and this changes nothing. Unlike a promotion, nothing is written
   * to R2: the snapshot is already there, under its own key, and
   * rewriting it would only risk the one copy of it. No row is deleted
   * either: the history this restores from is kept whole, and the rollback
   * joins it as one more acceptance.
   *
   * One batch, so the row and the pointer move together or not at all: the
   * row is written, `accepted`, only when the pointer moves, and a refused
   * attempt leaves nothing behind (Codex review of internal PR 360: a `failed` row per
   * lost race let a burst of restores grow the table without bound, and no
   * row is ever left at `validating` for `runInFlight` to read as a
   * build).
   *
   * And a restore to a revision restored before replaces that earlier
   * rollback row rather than adding to it (Codex review of internal PR 360). Restores
   * cost nothing, so rows added per restore would let anyone alternating
   * between two checkpoints grow the table without bound; one per revision
   * is bounded by the builds, which do cost. The history shows each
   * restored revision once, at the last time it was restored.
   *
   * No build may be running and the project may not be archived, and both
   * are asked inside the same batch (Codex review of internal PR 360): asked first and
   * separately, a build that started in between would be based on the
   * revision this moves away from, and would spend its budget only to be
   * refused as a conflict, and an archive in between would be overridden.
   *
   * A build is any stage row that has not ended, whatever its age, unlike
   * `ProjectStore.runInFlight`'s thirty minutes: a repair can work longer
   * than that without touching its row. The caller settles the rows of
   * runs whose Workflow has stopped first (`buildInFlight`), so a run the
   * engine abandoned does not hold this off for good.
   */
  async rollback(
    projectId: string,
    revision: string,
    expectedBase: string | null,
    runId: string = rollbackRunId(crypto.randomUUID()),
  ): Promise<RollbackResult> {
    const snapshot = await readSnapshot(this.#bucket, projectId, revision);
    if (!snapshot) return { outcome: 'missing' };

    const now = new Date().toISOString();
    // No build running (the rollback's own row is `accepted`, so the update
    // after it never counts it), and the project still there
    // and not archived, which leaves it read-only. Asked here, in the batch,
    // rather than only by the handler beforehand (Codex review of internal PR 360). A
    // project deleted meanwhile gets no row at all: its rows go in one batch
    // (`ProjectStore.remove`), so this lands wholly before that, and is
    // deleted with it, or wholly after, and finds no project, so the `idle`
    // test fails.
    const idle = `NOT EXISTS (
      SELECT 1 FROM generation_stages
       WHERE project_id = ?2
         AND state NOT IN ('accepted', 'failed', 'cancelled', 'idle')
    ) AND EXISTS (
      SELECT 1 FROM projects WHERE id = ?2 AND archived_at IS NULL
    )`;
    const [, moved] = await this.#db.batch([
      this.#db
        .prepare(
          `INSERT INTO generation_stages
             (run_id, project_id, base_revision, state, snapshot_revision,
              created_at, updated_at)
           SELECT ?1, ?2, ?3, 'accepted', ?4, ?5, ?5
            WHERE EXISTS (
                    SELECT 1 FROM generation_projects
                     WHERE id = ?2 AND accepted_revision IS ?3
                  ) AND ${idle}`,
        )
        .bind(runId, projectId, expectedBase, revision, now),
      this.#db
        .prepare(
          `UPDATE generation_projects
              SET accepted_revision = ?4, updated_at = ?5
            WHERE id = ?2 AND accepted_revision IS ?3 AND ${idle}`,
        )
        // ?1 is the row insert's run id, unused here; bound so the shared
        // `idle` text means the same numbers in both statements.
        .bind(null, projectId, expectedBase, revision, now),
      // The earlier rollback rows for the same revision, only once this
      // one's row has been written.
      this.#db
        .prepare(
          `DELETE FROM generation_stages
            WHERE project_id = ?2
              AND snapshot_revision = ?3
              AND run_id LIKE '${ROLLBACK_PREFIX}%'
              AND run_id != ?1
              AND EXISTS (SELECT 1 FROM generation_stages WHERE run_id = ?1)`,
        )
        .bind(runId, projectId, revision),
    ]);
    if (moved?.meta.changes === 1) return { outcome: 'restored', snapshot };
    const row = await this.#db
      .prepare(
        `SELECT accepted_revision FROM generation_projects WHERE id = ?1`,
      )
      .bind(projectId)
      .first<Pick<ProjectRow, 'accepted_revision'>>();
    const project = await this.#db
      .prepare(`SELECT archived_at FROM projects WHERE id = ?1`)
      .bind(projectId)
      .first<{ archived_at: string | null }>();
    if (!project) return { outcome: 'gone' };
    const current = row?.accepted_revision ?? null;
    if (current !== expectedBase) return { outcome: 'stale', current };
    return { outcome: project.archived_at !== null ? 'archived' : 'busy' };
  }

  /**
   * Make `snapshot`, files written into this project's accepted code with
   * no build (D190), the accepted revision, if the accepted one is still
   * `expectedBase`.
   *
   * `rollback`'s batch, with the same guards asked inside it: a stage row
   * of its own, `accepted`, under `runId`, written only when the pointer
   * moves, and neither while a build runs in the project or once it is
   * archived or deleted. The one difference is that the files are new, so
   * they are put in R2 first, as a promotion puts them, and the pointer
   * never names content that is not there yet. A refused edit leaves that
   * object behind under its own revision, unreferenced, as a refused
   * promotion does.
   *
   * Revisions are named by their content (`revisionFor`), so one already
   * stored under this name is these same files and is not written again,
   * unless it holds something else, which is refused rather than written
   * over.
   */
  async commitEdit(
    projectId: string,
    snapshot: ProjectSnapshot,
    expectedBase: string | null,
    runId: string = editRunId(crypto.randomUUID()),
  ): Promise<EditResult> {
    const stored = await readSnapshot(
      this.#bucket,
      projectId,
      snapshot.revision,
    );
    if (!stored) {
      await writeSnapshot(this.#bucket, projectId, snapshot);
    } else if (
      JSON.stringify(stored.files) !== JSON.stringify(snapshot.files)
    ) {
      return { outcome: 'collision' };
    }

    const now = new Date().toISOString();
    // `rollback`'s test, word for word: no build running, and the project
    // still there and not archived.
    const idle = `NOT EXISTS (
      SELECT 1 FROM generation_stages
       WHERE project_id = ?2
         AND state NOT IN ('accepted', 'failed', 'cancelled', 'idle')
    ) AND EXISTS (
      SELECT 1 FROM projects WHERE id = ?2 AND archived_at IS NULL
    )`;
    const [, moved] = await this.#db.batch([
      this.#db
        .prepare(
          `INSERT INTO generation_stages
             (run_id, project_id, base_revision, state, snapshot_revision,
              created_at, updated_at)
           SELECT ?1, ?2, ?3, 'accepted', ?4, ?5, ?5
            WHERE EXISTS (
                    SELECT 1 FROM generation_projects
                     WHERE id = ?2 AND accepted_revision IS ?3
                  ) AND ${idle}`,
        )
        .bind(runId, projectId, expectedBase, snapshot.revision, now),
      this.#db
        .prepare(
          `UPDATE generation_projects
              SET accepted_revision = ?4, updated_at = ?5
            WHERE id = ?2 AND accepted_revision IS ?3 AND ${idle}`,
        )
        // ?1 is the row insert's run id, unused here, as in `rollback`.
        .bind(null, projectId, expectedBase, snapshot.revision, now),
    ]);
    if (moved?.meta.changes === 1) return { outcome: 'committed', snapshot };
    const row = await this.#db
      .prepare(
        `SELECT accepted_revision FROM generation_projects WHERE id = ?1`,
      )
      .bind(projectId)
      .first<Pick<ProjectRow, 'accepted_revision'>>();
    const project = await this.#db
      .prepare(`SELECT archived_at FROM projects WHERE id = ?1`)
      .bind(projectId)
      .first<{ archived_at: string | null }>();
    if (!project) return { outcome: 'gone' };
    const current = row?.accepted_revision ?? null;
    if (current !== expectedBase) return { outcome: 'stale', current };
    return { outcome: project.archived_at !== null ? 'archived' : 'busy' };
  }
}
