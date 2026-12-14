/**
 * The slice of the Workers runtime this Worker uses.
 *
 * Declared here rather than pulled in from `@cloudflare/workers-types` for the
 * same reason `ExecutionContext` is declared in `index.ts`: the app's tsconfig
 * is shared with the browser bundle, where the Workers globals would collide
 * with the DOM ones. Everything below is narrowed to what is actually called,
 * so an unused API cannot drift out of date without anyone noticing.
 */

interface SqlStorageCursor<T> {
  toArray(): T[];
}

interface SqlStorage {
  exec<T = Record<string, unknown>>(
    query: string,
    ...bindings: unknown[]
  ): SqlStorageCursor<T>;
}

interface DurableObjectStorage {
  readonly sql: SqlStorage;
}

interface DurableObjectState {
  readonly storage: DurableObjectStorage;
  /** For one-time setup only. Per-request work here serialises the object. */
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

/**
 * A stub calls the object's methods over RPC, so every result arrives as a
 * promise whether or not the method itself is async.
 */
type DurableObjectStub<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => infer R
    ? (...args: A) => Promise<Awaited<R>>
    : never;
};

interface DurableObjectNamespace<T> {
  /** Derives the object's id from the name. Nothing is provisioned. */
  getByName(name: string): DurableObjectStub<T>;
}

/** The `ratelimits` binding. Every call decrements by one; there is no weight. */
interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * The `d1_databases` binding. `changes` is what makes the compare-and-set
 * promotion in `generation-store.ts` atomic: a conditional `UPDATE`'s `WHERE`
 * either matches and is counted here, or it does not and nothing is written
 * -- no read-then-write race between checking and setting the value.
 */
interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: { changes: number; last_row_id: number };
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  /** Unlike `run()`, populates `results` -- for a SELECT expected to match more than one row. */
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  /**
   * Several statements in one transaction, in order: all of them or none.
   * For a state change and the record of who made it, which must not land
   * apart (`ProjectStore.holdShare`), the same use apps/publish makes of it.
   */
  batch<T = Record<string, unknown>>(
    statements: D1PreparedStatement[],
  ): Promise<D1Result<T>[]>;
}

/** The `r2_buckets` binding, narrowed to plain text get/put. */
interface R2Bucket {
  get(key: string): Promise<{
    size: number;
    body: ReadableStream<Uint8Array>;
    text(): Promise<string>;
    arrayBuffer(): Promise<ArrayBuffer>;
    /** The type a reference screenshot was stored as (D251). */
    httpMetadata?: { contentType?: string };
  } | null>;
  /** An object's size without its bytes, for a HEAD request. */
  head(key: string): Promise<{ size: number } | null>;
  /**
   * Text for project snapshots; bytes, with the type they are served as,
   * for the media library (`media-store.ts`).
   */
  put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  /**
   * One key, or many at once: the account purge (`account-deletion.ts`)
   * deletes a listed page in one call. The runtime takes up to 1000.
   */
  delete(keys: string | string[]): Promise<void>;
  /**
   * Keys under a prefix, a page at a time. Only deletion lists: the account
   * purge, to find an account's snapshots and media without a row naming
   * each one, and deleting one project, to find everything under its
   * prefix (`storage-purge.ts`), and the sweep of reference screenshots
   * no build used, which reads when each was uploaded (D251).
   */
  list(options: { prefix: string; limit?: number; cursor?: string }): Promise<{
    objects: { key: string; uploaded: Date }[];
    truncated: boolean;
    cursor?: string;
  }>;
}

/**
 * The `workflows` binding (docs/decisions.md L26), narrowed the same way as
 * everything else in this file: only what `generation-workflow.ts` and
 * `index.ts` actually call. `step.do`'s real signature also carries a
 * `WorkflowStepContext` argument and a rollback-handler overload; neither is
 * used here, so neither is declared.
 */
interface WorkflowInstanceStatus {
  status:
    | 'queued'
    | 'running'
    | 'paused'
    | 'errored'
    | 'terminated'
    | 'complete'
    | 'waiting'
    | 'waitingForPause'
    | 'unknown';
  error?: { name: string; message: string };
  output?: unknown;
}

interface WorkflowInstance {
  readonly id: string;
  status(): Promise<WorkflowInstanceStatus>;
  /** Best-effort: an instance already errored, terminated or complete throws. */
  terminate(): Promise<void>;
}

interface WorkflowInstanceCreateOptions<Params> {
  /** Chosen by the caller so a run's id can double as its Workflow instance id. */
  id?: string;
  params?: Params;
}

interface Workflow<Params = unknown> {
  get(id: string): Promise<WorkflowInstance>;
  /** Throws if `options.id` already names an existing instance. */
  create(
    options?: WorkflowInstanceCreateOptions<Params>,
  ): Promise<WorkflowInstance>;
}

interface WorkflowEvent<T> {
  readonly payload: Readonly<T>;
}

interface WorkflowStepConfig {
  retries?: {
    limit: number;
    delay: string | number;
    backoff?: 'constant' | 'linear' | 'exponential';
  };
  timeout?: string | number;
}

interface WorkflowStep {
  do<T>(
    name: string,
    config: WorkflowStepConfig,
    callback: () => Promise<T>,
  ): Promise<T>;
}

declare module 'cloudflare:workers' {
  export class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;
    constructor(ctx: DurableObjectState, env: Env);
  }

  export abstract class WorkflowEntrypoint<Env = unknown, T = unknown> {
    protected ctx: unknown;
    protected env: Env;
    constructor(ctx: unknown, env: Env);
    run(event: WorkflowEvent<T>, step: WorkflowStep): Promise<unknown>;
  }
}
