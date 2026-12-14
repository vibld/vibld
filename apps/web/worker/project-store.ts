import { isSiteAccessMode, parseTranscript } from '@vibld/core';
import type {
  ProjectSnapshot,
  SiteAccessMode,
  TranscriptTurn,
} from '@vibld/core';
import { sanitizeStyleDna } from '@vibld/ai/style-dna';
import type { StyleDna } from '@vibld/ai/style-dna';
import { isStyleColorEdits, isStyleGalleryId } from '@vibld/ai/style-gallery';
import type { StyleColorEdits } from '@vibld/ai/style-gallery';
import { isStylePresetId } from '@vibld/ai/style-presets';
import type { StylePresetId } from '@vibld/ai/style-presets';

import {
  D1GenerationStore,
  RUN_IN_FLIGHT_MS,
  snapshotKey,
} from './generation-store.ts';
import { isProjectId } from './request-guard.ts';
import { assertPrefixSafe, deletePrefix } from './storage-purge.ts';

/**
 * The projects an account owns (`0033_projects.sql`): their names, whether
 * they are archived, what they remember, and the storage behind them.
 *
 * The one place that reads or writes the `projects` table, so every query
 * that decides whose a project is lives in one file somebody can audit.
 * Every read of a project is asked with its owner's id as well as its own,
 * and answers "not found" for somebody else's. There is no method that
 * looks a project up by id alone except the ones the purge and a run use
 * after ownership has already been established.
 *
 * The code itself stays in the generation store (`generation-store.ts`),
 * which this reads through rather than around: a project's accepted
 * snapshot is whatever that store's compare-and-set last promoted.
 */

/** What a project remembers besides its code and its conversation. */
export interface ProjectSettings {
  /** The style preset, by id; null for none. */
  style: StylePresetId | null;
  /** The reference page the next build will read; null for none. */
  referenceUrl: string | null;
  /** The chosen model, by id; null for "this browser's choice". */
  model: string | null;
  /**
   * Standing instructions: null for "never set, use this browser's", and
   * the empty string for "set to none".
   */
  knowledge: string | null;
  /** Visual preferences: null for "never set", `{}` for "set to none". */
  styleDna: StyleDna | null;
  /** The style gallery style, by its stable id; null for none (D144). */
  galleryStyle: string | null;
  /** Its color edits by token, checked by the theme guard (D147). */
  galleryColors: StyleColorEdits | null;
}

export const EMPTY_SETTINGS: ProjectSettings = {
  style: null,
  referenceUrl: null,
  model: null,
  knowledge: null,
  styleDna: null,
  galleryStyle: null,
  galleryColors: null,
};

export interface ProjectRecord {
  id: string;
  userId: string;
  name: string;
  archivedAt: string | null;
  createdAt: string;
  /** The row's own last change: rename, archive, a save. */
  updatedAt: string;
  /** The later of that and the last accepted build. What "last edited" shows. */
  editedAt: string;
  lastOpenedAt: string;
  /** Null until the first build is accepted. */
  acceptedRevision: string | null;
  settings: ProjectSettings;
  transcriptKey: string | null;
  transcriptTurns: number;
  /**
   * How many times the settings or the conversation have been saved
   * (`0036_project_version.sql`). What a save names as the version it was
   * made from, so one made from an older copy can be refused.
   */
  version: number;
  /** The page that made the last of those saves, or null for none named. */
  versionWriter: string | null;
  share: ProjectShare;
  /** The project's published site, or null for one never published. */
  site: ProjectSite | null;
  /** What search engines and link previews are told about it (D194). */
  seo: ProjectSeo;
  /**
   * Whether its published site shows the "Built with vibld" badge (D237,
   * `0058_project_badge.sql`). On unless the owner switched it off.
   */
  badge: boolean;
  /**
   * Whether its published site's registry links carry vibld's affiliate
   * tags (D292, D263, `0063_project_affiliate.sql`). On unless the owner
   * switched them off.
   */
  affiliate: boolean;
  /** Who may open its published site (D196, D295, `0060_site_access.sql`). */
  access: ProjectAccess;
  /** When its Event pass ends (D297), or null for none in force. */
  eventPassEndsAt: string | null;
}

/**
 * Who may open a project's published site, with the secrets apps/publish
 * checks visitors against. The hash and the key never leave the Worker
 * as they are: the builder is told whether a password is set, and the
 * link the key makes (`projectView`).
 */
export interface ProjectAccess {
  mode: SiteAccessMode;
  /** PBKDF2 (`hashSitePassword`), or null for none set. */
  passwordHash: string | null;
  /** The private link's key, or null for none made yet. */
  linkKey: string | null;
}

/**
 * The owner's own words for search engines and link previews
 * (`0056_project_seo.sql`), read by apps/publish at serve time. Null is
 * "not set", where the site's own `<title>`, description and preview
 * image stand. `indexing` false is the owner's opt-out (D202).
 */
export interface ProjectSeo {
  title: string | null;
  description: string | null;
  /** An https URL, or a path on the site such as `/og.png`. */
  image: string | null;
  indexing: boolean;
}

/**
 * The project's share link (`0034_project_share.sql`).
 *
 * `token` is the secret the link carries, null while the link is off.
 * `heldAt` is an operator's hold, which the owner cannot clear: while it
 * stands the link serves nothing whatever `token` says.
 */
export interface ProjectShare {
  token: string | null;
  sharedAt: string | null;
  heldAt: string | null;
}

/**
 * What the project's published site is doing, read the way the publish
 * service reads it (`apps/publish`'s `stateOf`): an operator's hold
 * outranks everything, a slug with no revision behind it serves nothing,
 * and a takedown is down.
 */
export type SiteState = 'live' | 'down' | 'held';

export interface ProjectSite {
  slug: string;
  state: SiteState;
}

interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  edited_at: string | null;
  last_opened_at: string;
  accepted_revision: string | null;
  style_preset: string | null;
  reference_url: string | null;
  model: string | null;
  knowledge: string | null;
  style_dna: string | null;
  style_gallery: string | null;
  style_gallery_colors: string | null;
  transcript_key: string | null;
  transcript_turns: number;
  version: number;
  version_writer: string | null;
  share_token: string | null;
  shared_at: string | null;
  share_held_at: string | null;
  site_slug: string | null;
  site_unpublished_at: string | null;
  site_held_at: string | null;
  site_generation: string | null;
  seo_title: string | null;
  seo_description: string | null;
  seo_image: string | null;
  seo_noindex: number;
  badge_hidden: number;
  affiliate_off: number;
  site_access: string | null;
  site_password_hash: string | null;
  site_link_key: string | null;
  pass_ends_at: string | null;
}

/**
 * The columns every read selects, with the accepted revision and the later
 * of the two edit times from the generation store's row beside them. A
 * LEFT JOIN, because a project nobody has built in yet has no row there.
 *
 * The published site is joined the same way, by the key the publish
 * service has always used for it (`published_projects.project_id`, UNIQUE,
 * so at most one row). Read here rather than asked of the publish service,
 * because the builder needs it for every project in the list and a round
 * trip per row would be the list's whole cost; the table is in this
 * database already, and `account-deletion-store.ts` reads it the same way.
 */
const SELECT = `SELECT p.id, p.user_id, p.name, p.archived_at, p.created_at,
       p.updated_at, p.last_opened_at, p.style_preset, p.reference_url,
       p.model, p.knowledge, p.style_dna, p.style_gallery,
       p.style_gallery_colors, p.transcript_key,
       p.transcript_turns, p.version, p.version_writer, p.share_token,
       p.shared_at, p.share_held_at, p.seo_title, p.seo_description,
       p.seo_image, p.seo_noindex, p.badge_hidden, p.affiliate_off, p.site_access,
       p.site_password_hash, p.site_link_key,
       (SELECT MAX(pass.ends_at) FROM project_passes AS pass
         WHERE pass.project_id = p.id AND pass.revoked_at IS NULL
           AND pass.ends_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
         AS pass_ends_at,
       g.accepted_revision,
       MAX(p.updated_at, COALESCE(g.updated_at, p.updated_at)) AS edited_at,
       s.slug AS site_slug, s.unpublished_at AS site_unpublished_at,
       s.held_at AS site_held_at, s.generation AS site_generation
  FROM projects AS p
  LEFT JOIN generation_projects AS g ON g.id = p.id
  LEFT JOIN published_projects AS s ON s.project_id = p.id`;

function siteOf(row: ProjectRow): ProjectSite | null {
  if (row.site_slug === null) return null;
  const state: SiteState =
    row.site_held_at !== null
      ? 'held'
      : row.site_generation === null || row.site_unpublished_at !== null
        ? 'down'
        : 'live';
  return { slug: row.site_slug, state };
}

function styleDnaOf(raw: string | null): StyleDna | null {
  if (raw === null) return null;
  try {
    // Sanitised on the way out as well as in: a dimension renamed since
    // this was saved costs that one dimension, the rule `parseStyleDna`
    // already applies to a request.
    return sanitizeStyleDna(JSON.parse(raw));
  } catch {
    return null;
  }
}

function galleryColorsOf(raw: string | null): StyleColorEdits | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isStyleColorEdits(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function recordOf(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    editedAt: row.edited_at ?? row.updated_at,
    lastOpenedAt: row.last_opened_at,
    acceptedRevision: row.accepted_revision,
    settings: {
      style: isStylePresetId(row.style_preset) ? row.style_preset : null,
      referenceUrl: row.reference_url,
      model: row.model,
      knowledge: row.knowledge,
      styleDna: styleDnaOf(row.style_dna),
      galleryStyle: isStyleGalleryId(row.style_gallery)
        ? row.style_gallery
        : null,
      galleryColors: galleryColorsOf(row.style_gallery_colors),
    },
    transcriptKey: row.transcript_key,
    transcriptTurns: row.transcript_turns,
    version: row.version,
    versionWriter: row.version_writer,
    share: {
      token: row.share_token,
      sharedAt: row.shared_at,
      heldAt: row.share_held_at,
    },
    site: siteOf(row),
    seo: {
      title: row.seo_title,
      description: row.seo_description,
      image: row.seo_image,
      indexing: row.seo_noindex === 0,
    },
    badge: row.badge_hidden === 0,
    affiliate: row.affiliate_off === 0,
    access: {
      mode: isSiteAccessMode(row.site_access) ? row.site_access : 'public',
      passwordHash: row.site_password_hash,
      linkKey: row.site_link_key,
    },
    eventPassEndsAt: row.pass_ends_at,
  };
}

/** Everything a project stores in R2: its snapshots and its transcript. */
export function projectPrefix(projectId: string): string {
  assertPrefixSafe(projectId);
  return `projects/${projectId}/`;
}

/**
 * Where one saved copy of a project's conversation is kept, under the same
 * prefix as its code.
 *
 * A new object for every save rather than one object overwritten, so that
 * the row is the only thing a save has to win (`saveContent`): a save
 * refused as made from an older copy has written an object nothing names,
 * which it deletes, and never the one the row points at. Projects saved
 * before this kept theirs at `transcript.json`, which their row still
 * names until their next save.
 */
export function transcriptKeyFor(projectId: string, nonce: string): string {
  return `${projectPrefix(projectId)}transcript-${nonce}.json`;
}

/** What a save of a project's content may carry, each part optional. */
export interface ProjectContent {
  settings?: Partial<ProjectSettings>;
  transcript?: TranscriptTurn[];
}

/**
 * The version a save was made from, and the page that made it
 * (`0036_project_version.sql`). A save with no guard is a builder older
 * than versions, and the last such save wins, as every save used to.
 */
export interface SaveGuard {
  version: number;
  writer: string | null;
}

/**
 * What a save came to: written, at the version it made; refused, because
 * the project has been saved from somewhere else since the version it
 * named, with the version it is at now; or no such project.
 */
export type ContentSaved =
  | { outcome: 'saved'; version: number }
  | { outcome: 'changed'; version: number }
  | { outcome: 'missing' };

/**
 * Whether a save made from `guard` may replace what the project holds now.
 *
 * Yes when nothing has been saved since the version it names. Yes as well
 * when the last save was this same page's: that is a retry of a save that
 * landed and whose answer was lost, or the next save of a page that never
 * heard back, and no other page has written in between, because any other
 * page's save, or an older builder's, names a different writer.
 */
export function mayReplace(
  current: { version: number; versionWriter: string | null },
  guard: SaveGuard | null,
): boolean {
  if (!guard) return true;
  if (guard.version === current.version) return true;
  return guard.writer !== null && guard.writer === current.versionWriter;
}

/** How many times a save re-reads a row that moved under it. */
const SAVE_ATTEMPTS = 3;

/**
 * The rows one project has, in the order they are deleted: its run
 * history, its runs' stages, its accepted pointer, its GitHub repository
 * binding (D72), its site's publish history (D219), and last the row that says whose it is, so a failure part
 * way through leaves a project that still has an owner and can be deleted
 * again.
 *
 * The binding goes, and the repository stays: it is on the person's GitHub
 * account, and deleting a project here is not an instruction to delete
 * anything there. Its push history stays too, keyed by the account rather
 * than the project, until the account itself is purged.
 *
 * Shared with the account purge (`account-deletion-store.ts`), so deleting
 * one project and deleting all of them are the same statements.
 */
export const PROJECT_ROW_DELETIONS: readonly string[] = [
  `DELETE FROM generation_run_traces WHERE project_id = ?1`,
  `DELETE FROM generation_stages WHERE project_id = ?1`,
  `DELETE FROM generation_projects WHERE id = ?1`,
  `DELETE FROM github_project_bindings WHERE project_id = ?1`,
  `DELETE FROM site_publishes WHERE project_id = ?1`,
  `DELETE FROM project_keys WHERE project_id = ?1`,
  `DELETE FROM form_submissions WHERE project_id = ?1`,
  `DELETE FROM payment_items WHERE project_id = ?1`,
  `DELETE FROM order_menus WHERE project_id = ?1`,
  `DELETE FROM projects WHERE id = ?1`,
];

/** Defined beside the stage rows it reads; kept here for its callers. */
export { RUN_IN_FLIGHT_MS };

/** One stage row of a run, with the accepted revision of its project. */
export interface RunStageRow {
  run_id: string;
  project_id: string;
  state: string;
  snapshot_revision: string | null;
  created_at: string;
  updated_at: string;
  accepted_revision: string | null;
}

/**
 * The account's projects that count toward its active-project limit, as
 * SQL, for the account bound at `?{n}`: those not archived, except one with
 * an Event pass in force (D297), which is paid for on its own. Read in the
 * statement that writes, so the limit is still checked where it is applied.
 */
function countedActiveSql(userParam: number): string {
  return `(SELECT COUNT(*) FROM projects AS counted
            WHERE counted.user_id = ?${userParam}
              AND counted.archived_at IS NULL
              AND NOT ${passInForceSql('counted.id')})`;
}

/** Whether the project `projectId` names has an Event pass in force now. */
function passInForceSql(projectId: string): string {
  return `EXISTS (
            SELECT 1 FROM project_passes AS pass
             WHERE pass.project_id = ${projectId}
               AND pass.revoked_at IS NULL
               AND pass.starts_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
               AND pass.ends_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;
}

/** A limit, or `null` for none: `ACTIVE_PROJECT_LIMIT` in `entitlement.ts`. */
export type ActiveLimit = number | null;

export type Unarchived = 'unarchived' | 'limit' | 'missing';

export class ProjectStore {
  readonly #db: D1Database;
  readonly #bucket: R2Bucket;

  constructor(db: D1Database, bucket: R2Bucket) {
    this.#db = db;
    this.#bucket = bucket;
  }

  /** Every project this account has, most recently opened first. */
  async list(userId: string): Promise<ProjectRecord[]> {
    const result = await this.#db
      .prepare(
        `${SELECT} WHERE p.user_id = ?1 ORDER BY p.last_opened_at DESC, p.id`,
      )
      .bind(userId)
      .all<ProjectRow>();
    return (result.results ?? []).map(recordOf);
  }

  /** One of this account's projects, or null for none (or somebody else's). */
  async find(userId: string, id: string): Promise<ProjectRecord | null> {
    const row = await this.#db
      .prepare(`${SELECT} WHERE p.id = ?1 AND p.user_id = ?2`)
      .bind(id, userId)
      .first<ProjectRow>();
    return row ? recordOf(row) : null;
  }

  /** The active project this account opened last, or null for none. */
  async mostRecentActive(userId: string): Promise<ProjectRecord | null> {
    const row = await this.#db
      .prepare(
        `${SELECT} WHERE p.user_id = ?1 AND p.archived_at IS NULL
          ORDER BY p.last_opened_at DESC, p.id LIMIT 1`,
      )
      .bind(userId)
      .first<ProjectRow>();
    return row ? recordOf(row) : null;
  }

  /**
   * How many projects this account has that count toward its limit: not
   * archived, and without an Event pass in force (D297).
   */
  async activeCount(userId: string): Promise<number> {
    const row = await this.#db
      .prepare(`SELECT ${countedActiveSql(1)} AS n`)
      .bind(userId)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /**
   * Make a project, unless it would take the account past `limit`.
   *
   * The limit is checked by the INSERT itself rather than before it, the
   * way `MediaStore.add` checks its quota: D1 runs one statement at a time,
   * so two creates racing each other cannot both see the same free slot.
   * False when the limit refused it.
   */
  async create(
    userId: string,
    project: {
      id: string;
      name: string;
      now: string;
      settings?: ProjectSettings;
    },
    limit: ActiveLimit,
  ): Promise<boolean> {
    const settings = project.settings ?? EMPTY_SETTINGS;
    const result = await this.#db
      .prepare(
        `INSERT INTO projects
           (id, user_id, name, created_at, updated_at, last_opened_at,
            style_preset, reference_url, model, knowledge, style_dna,
            style_gallery, style_gallery_colors)
         SELECT ?1, ?2, ?3, ?4, ?4, ?4, ?5, ?6, ?7, ?8, ?9, ?11, ?12
          WHERE ?10 IS NULL OR ${countedActiveSql(2)} < ?10`,
      )
      .bind(
        project.id,
        userId,
        project.name,
        project.now,
        settings.style,
        settings.referenceUrl,
        settings.model,
        settings.knowledge,
        settings.styleDna ? JSON.stringify(settings.styleDna) : null,
        limit,
        settings.galleryStyle,
        settings.galleryColors ? JSON.stringify(settings.galleryColors) : null,
      )
      .run();
    return (result.meta?.changes ?? 0) > 0;
  }

  /** Record that the owner opened this project, which is what orders the list. */
  async touchOpened(userId: string, id: string, now: string): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE projects SET last_opened_at = ?3 WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(id, userId, now)
      .run();
  }

  async rename(
    userId: string,
    id: string,
    name: string,
    now: string,
  ): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE projects SET name = ?3, updated_at = ?4
          WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(id, userId, name, now)
      .run();
  }

  /**
   * Save what the owner tells search engines and link previews (D194).
   * Only the fields given change. Not versioned, as a rename is not: it
   * overwrites nothing another tab saved but the same field.
   */
  async saveSeo(
    userId: string,
    id: string,
    seo: Partial<ProjectSeo>,
    now: string,
  ): Promise<void> {
    const columns: [string, string | number | null][] = [];
    if (seo.title !== undefined) columns.push(['seo_title', seo.title]);
    if (seo.description !== undefined) {
      columns.push(['seo_description', seo.description]);
    }
    if (seo.image !== undefined) columns.push(['seo_image', seo.image]);
    if (seo.indexing !== undefined) {
      columns.push(['seo_noindex', seo.indexing ? 0 : 1]);
    }
    if (columns.length === 0) return;
    const sets = columns.map(([column], index) => `${column} = ?${index + 4}`);
    await this.#db
      .prepare(
        `UPDATE projects SET updated_at = ?3, ${sets.join(', ')}
          WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(id, userId, now, ...columns.map(([, value]) => value))
      .run();
  }

  /** Tag its site's registry links with vibld's affiliate tags, or not (D263). */
  async saveAffiliate(
    userId: string,
    id: string,
    affiliate: boolean,
    now: string,
  ): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE projects SET updated_at = ?3, affiliate_off = ?4
          WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(id, userId, now, affiliate ? 0 : 1)
      .run();
  }

  /** Show or hide the "Built with vibld" badge on its site (D237). */
  async saveBadge(
    userId: string,
    id: string,
    badge: boolean,
    now: string,
  ): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE projects SET updated_at = ?3, badge_hidden = ?4
          WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(id, userId, now, badge ? 0 : 1)
      .run();
  }

  /**
   * Who may open its site (D295). Each field left out is kept, so a new
   * password does not change the mode and switching mode keeps both
   * secrets.
   */
  async saveAccess(
    userId: string,
    id: string,
    access: Partial<ProjectAccess>,
    now: string,
  ): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE projects SET updated_at = ?3,
                site_access = COALESCE(?4, site_access),
                site_password_hash = COALESCE(?5, site_password_hash),
                site_link_key = COALESCE(?6, site_link_key)
          WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(
        id,
        userId,
        now,
        access.mode ?? null,
        access.passwordHash ?? null,
        access.linkKey ?? null,
      )
      .run();
  }

  /** Hide a project without deleting it. Archiving is never limited. */
  async archive(userId: string, id: string, now: string): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE projects SET archived_at = COALESCE(archived_at, ?3),
                             updated_at = ?3
          WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(id, userId, now)
      .run();
  }

  /**
   * Bring an archived project back, unless that would take the account past
   * `limit`. Checked inside the UPDATE, for the reason `create` gives. A
   * project with an Event pass in force is not counted, so it always comes
   * back.
   *
   * An already active project is `unarchived`: the state asked for is the
   * state it is in, and a second click must not read as a refusal.
   */
  async unarchive(
    userId: string,
    id: string,
    now: string,
    limit: ActiveLimit,
  ): Promise<Unarchived> {
    const result = await this.#db
      .prepare(
        `UPDATE projects SET archived_at = NULL, updated_at = ?3
          WHERE id = ?1 AND user_id = ?2 AND archived_at IS NOT NULL
            AND (?4 IS NULL OR ${countedActiveSql(2)} < ?4
                 OR ${passInForceSql('?1')})`,
      )
      .bind(id, userId, now, limit)
      .run();
    if ((result.meta?.changes ?? 0) > 0) return 'unarchived';
    const current = await this.find(userId, id);
    if (!current) return 'missing';
    return current.archivedAt === null ? 'unarchived' : 'limit';
  }

  /**
   * The saved conversation, or an empty one.
   *
   * A transcript that cannot be read back (an object R2 lost, or one a
   * later build of this Worker no longer understands) opens as empty
   * rather than failing the whole project: the code is the part that
   * matters most, and it is not in this object.
   */
  async readTranscript(project: ProjectRecord): Promise<TranscriptTurn[]> {
    if (!project.transcriptKey) return [];
    try {
      const object = await this.#bucket.get(project.transcriptKey);
      if (!object) return [];
      const parsed = parseTranscript(JSON.parse(await object.text()));
      return parsed.ok ? parsed.turns : [];
    } catch (error) {
      console.error('project transcript unreadable', error);
      return [];
    }
  }

  /**
   * Save the settings, the conversation or both, as one new version, unless
   * the project has been saved from somewhere else since the version
   * `guard` names (docs/decisions.md, "Resolved 2026-09-29 (later)", D63).
   *
   * A settings field that is absent is left as it was, so a builder that
   * only knows some of them cannot clear the rest by omission.
   *
   * The conversation goes to a new object first (`transcriptKeyFor`), and
   * then one UPDATE moves the row to it, with the settings, the turn count
   * and the next version, on condition that the row is still at the version
   * this read it at. That UPDATE is the whole decision: two saves racing
   * cannot both pass it, and the loser has touched nothing anybody reads.
   * A row that moved in between is read again and the question asked
   * again, a few times, which only a save racing another page's can need,
   * since one page sends one save at a time (`autosave.ts`). The object the
   * row named before is deleted once it no longer does; a refused save
   * deletes its own.
   */
  async saveContent(
    userId: string,
    id: string,
    content: ProjectContent,
    now: string,
    guard: SaveGuard | null,
  ): Promise<ContentSaved> {
    const columns: [keyof ProjectSettings, string][] = [
      ['style', 'style_preset'],
      ['referenceUrl', 'reference_url'],
      ['model', 'model'],
      ['knowledge', 'knowledge'],
      ['styleDna', 'style_dna'],
      ['galleryStyle', 'style_gallery'],
      ['galleryColors', 'style_gallery_colors'],
    ];
    const settings = content.settings ?? {};
    const present = columns.filter(([field]) => field in settings);
    const values: unknown[] = present.map(([field]) =>
      field === 'styleDna' || field === 'galleryColors'
        ? settings[field]
          ? JSON.stringify(settings[field])
          : null
        : (settings[field] ?? null),
    );
    // Column names come from the list above, never from the request.
    const sets = present.map(([, column]) => column);
    let key: string | null = null;
    if (content.transcript !== undefined) {
      key = transcriptKeyFor(id, crypto.randomUUID());
      await this.#bucket.put(key, JSON.stringify(content.transcript));
      sets.push('transcript_key', 'transcript_turns');
      values.push(key, content.transcript.length);
    }
    const assignments = sets
      .map((column, index) => `${column} = ?${index + 6}, `)
      .join('');

    let outcome: ContentSaved = { outcome: 'missing' };
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
      const current = await this.find(userId, id);
      if (!current) {
        outcome = { outcome: 'missing' };
        break;
      }
      if (!mayReplace(current, guard)) {
        outcome = { outcome: 'changed', version: current.version };
        break;
      }
      const result = await this.#db
        .prepare(
          `UPDATE projects
              SET ${assignments}version = ?3 + 1, version_writer = ?4,
                  updated_at = ?5
            WHERE id = ?1 AND user_id = ?2 AND version = ?3`,
        )
        .bind(
          id,
          userId,
          current.version,
          guard?.writer ?? null,
          now,
          ...values,
        )
        .run();
      if ((result.meta?.changes ?? 0) > 0) {
        if (
          key !== null &&
          current.transcriptKey !== null &&
          current.transcriptKey !== key
        ) {
          // Best effort: an object left behind is removed with the project.
          await this.#bucket
            .delete(current.transcriptKey)
            .catch(() => undefined);
        }
        return { outcome: 'saved', version: current.version + 1 };
      }
      // Moved since it was read: every save moves `version`, so another
      // one landed in between. The next pass reads it again and asks again.
      outcome = { outcome: 'changed', version: current.version + 1 };
    }
    if (key !== null) await this.#bucket.delete(key).catch(() => undefined);
    return outcome;
  }

  /** The project's accepted code, from the generation store. */
  async accepted(projectId: string): Promise<ProjectSnapshot | undefined> {
    return new D1GenerationStore(this.#db, this.#bucket).loadAccepted(
      projectId,
    );
  }

  /**
   * Whether a run is still working on this project.
   *
   * Deleting a project under a run is what this exists to refuse. The run
   * would go on to stage and promote into the project it was started for,
   * which `saveStage` recreates as a row with no owner, and its snapshot
   * lands under a prefix nothing names any more: code that outlives the
   * deletion of its project and, since it has no owner, the deletion of the
   * account as well.
   */
  async runInFlight(projectId: string, now: Date): Promise<boolean> {
    const row = await this.#db
      .prepare(
        `SELECT 1 AS found FROM generation_stages
          WHERE project_id = ?1
            AND state NOT IN ('accepted', 'failed', 'cancelled', 'idle')
            AND updated_at > ?2
          LIMIT 1`,
      )
      .bind(projectId, new Date(now.getTime() - RUN_IN_FLIGHT_MS).toISOString())
      .first();
    return row !== null;
  }

  /**
   * The stage rows of one run, if the run is in one of this account's
   * projects: its own row and its repair turn's (`runId:repair`,
   * `runId:restore`), oldest first. Empty for a run that is somebody
   * else's, or none at all, which the caller answers the same way.
   *
   * Here rather than in the generation store because it is a question of
   * whose the run is, and every such question is asked in this file.
   */
  async runStages(userId: string, runId: string): Promise<RunStageRow[]> {
    const result = await this.#db
      .prepare(
        `SELECT s.run_id, s.project_id, s.state, s.snapshot_revision,
                s.created_at, s.updated_at, g.accepted_revision
           FROM generation_stages s
           JOIN projects p ON p.id = s.project_id
           LEFT JOIN generation_projects g ON g.id = s.project_id
          WHERE (s.run_id = ?1 OR substr(s.run_id, 1, length(?1) + 1) = ?1 || ':')
            AND p.user_id = ?2
          ORDER BY s.created_at, s.run_id`,
      )
      .bind(runId, userId)
      .all<RunStageRow>();
    return result.results ?? [];
  }

  /**
   * The runs in this project whose stages have not ended, whatever their
   * age, by the id their Workflow instance has (the part of a stage's run
   * id before any `:repair`), newest first. Ownership is the caller's to
   * have established already.
   *
   * Every age, not only those inside `RUN_IN_FLIGHT_MS`: a run the engine
   * stopped without writing its end is exactly what the caller is looking
   * for, so that it can be settled rather than left at `planning`.
   */
  async unendedRuns(projectId: string): Promise<string[]> {
    const result = await this.#db
      .prepare(
        `SELECT run_id FROM generation_stages
          WHERE project_id = ?1
            AND state NOT IN ('accepted', 'failed', 'cancelled', 'idle')
          ORDER BY created_at DESC, run_id`,
      )
      .bind(projectId)
      .all<{ run_id: string }>();
    const ids = (result.results ?? []).map((row) => row.run_id.split(':')[0]!);
    return [...new Set(ids)];
  }

  /**
   * Delete a project: everything under its prefix, then its rows.
   *
   * Bytes before rows, the order the account purge keeps, so a failure
   * leaves a project that still has an owner and can be deleted again,
   * rather than bytes nothing names. False when the prefix was too large to
   * finish in one request; what was deleted stays deleted, and asking
   * again carries on from there.
   */
  async remove(projectId: string, pages = 20): Promise<boolean> {
    if (!(await deletePrefix(this.#bucket, projectPrefix(projectId), pages))) {
      return false;
    }
    // One batch, so nothing written for the project in between (a restore
    // from History, D152) lands after its stage rows are gone and before
    // the project is (Codex review of internal PR 360).
    await this.#db.batch(
      PROJECT_ROW_DELETIONS.map((sql) => this.#db.prepare(sql).bind(projectId)),
    );
    return true;
  }

  /**
   * Copy a project into a new one, owned by `ownerId`, unless that would
   * take the owner past `limit`: its accepted code, its settings and, unless
   * `transcript` is false, its conversation, under the name given.
   *
   * Only the accepted revision is copied, not the history of revisions
   * behind it, and not the run history either: a copy is a new project that
   * starts where the original stands, and the runs were the original's.
   *
   * The owner is a parameter rather than the source's own because copying
   * somebody's shared project into your account (a remix,
   * `share-handlers.ts`) is this same operation with a different owner, and
   * the caller is what decides whether that is allowed. A remix leaves the
   * conversation behind and passes `prepare`, which copies the media the
   * code uses into the new owner's library and hands back the code to
   * store, with any reference it had to rename renamed in it.
   *
   * `null` when the limit refused it. A copy that fails part way, `prepare`
   * included, is removed again before the error is thrown, so a refused or
   * broken copy never leaves a half-made project in somebody's list.
   */
  async duplicate(
    source: ProjectRecord,
    ownerId: string,
    copy: { id: string; name: string; now: string },
    limit: ActiveLimit,
    options: {
      transcript?: boolean;
      prepare?: (snapshot: ProjectSnapshot) => Promise<ProjectSnapshot>;
    } = {},
  ): Promise<ProjectRecord | null> {
    const created = await this.create(
      ownerId,
      { ...copy, settings: source.settings },
      limit,
    );
    if (!created) return null;
    try {
      const accepted = await this.accepted(source.id);
      const snapshot =
        accepted && options.prepare
          ? await options.prepare(accepted)
          : accepted;
      if (snapshot) {
        await this.#bucket.put(
          snapshotKey(copy.id, snapshot.revision),
          JSON.stringify(snapshot),
        );
        await this.#db
          .prepare(
            `INSERT INTO generation_projects
               (id, accepted_revision, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?3)`,
          )
          .bind(copy.id, snapshot.revision, copy.now)
          .run();
      }
      if (options.transcript !== false) {
        const turns = await this.readTranscript(source);
        if (turns.length > 0) {
          await this.saveContent(
            ownerId,
            copy.id,
            { transcript: turns },
            copy.now,
            null,
          );
        }
      }
    } catch (error) {
      await this.remove(copy.id).catch(() => undefined);
      throw error;
    }
    return this.find(ownerId, copy.id);
  }

  // -----------------------------------------------------------------------
  // The share link (`0034_project_share.sql`).
  // -----------------------------------------------------------------------

  /**
   * Turn the link on, with `token` if it has none, and say what happened.
   *
   * A link that is already on keeps its token: pressing "Share" twice must
   * not break the link that was sent after the first press. An archived
   * project is refused, because an archived project's link does not serve
   * (`findShared`), and turning on a link that cannot work would tell the
   * owner something untrue. An operator's hold is refused, because the
   * hold is on the project and the owner turning the link on again is
   * exactly what it exists to stop.
   *
   * Decided in the UPDATE, so a hold landing between a read and this write
   * cannot be beaten by timing: the shape `claimSlug` and `unpublish` in
   * apps/publish settled on for the same reason.
   */
  async enableShare(
    userId: string,
    id: string,
    token: string,
    now: string,
  ): Promise<'on' | 'held' | 'archived' | 'missing'> {
    const result = await this.#db
      .prepare(
        `UPDATE projects
            SET share_token = COALESCE(share_token, ?3),
                shared_at = COALESCE(shared_at, ?4)
          WHERE id = ?1 AND user_id = ?2
            AND share_held_at IS NULL AND archived_at IS NULL`,
      )
      .bind(id, userId, token, now)
      .run();
    if ((result.meta?.changes ?? 0) > 0) return 'on';
    const current = await this.find(userId, id);
    if (!current) return 'missing';
    return current.share.heldAt !== null ? 'held' : 'archived';
  }

  /**
   * Turn the link off. The token is forgotten, so the link that was sent is
   * dead for good, and turning it on again makes a different one.
   *
   * Never refused, held or not: taking something off the web is the one
   * thing an owner must always be able to do (`access-gate.ts`).
   */
  async disableShare(userId: string, id: string): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE projects SET share_token = NULL, shared_at = NULL
          WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(id, userId)
      .run();
  }

  /**
   * The project a share link names, if the link may be served.
   *
   * Every reason a link stops working is a condition here, in one
   * statement, so there is no order of reads in which one of them is
   * missed:
   *
   * - the link is off: no project has the token;
   * - an operator holds it (`share_held_at`);
   * - the project is archived: an owner who put a project away has put its
   *   link away with it, and unarchiving brings the link back;
   * - the project is deleted: the row, and the token with it, is gone;
   * - the owner is suspended (`billing_clawbacks`, the reading
   *   `BillingStore.isSuspended` makes): a suspension stops what an account
   *   offers to others as well as what it spends;
   * - the owner has asked for the account to be deleted (`account_deletions`,
   *   the reading `AccountDeletionStore.pending` makes): from the request
   *   on, the account is refused everything, and its work staying viewable
   *   by strangers would be the one exception;
   * - the owner is banned (`user_bans`, docs/decisions.md D73): a ban stops
   *   everything the account offers to others, and lifting it lets the
   *   links serve again, since the link was never held.
   *
   * `null` for every one of them alike, so what a stranger is told does not
   * say which: "held" or "suspended" is a fact about somebody else.
   */
  async findShared(token: string): Promise<ProjectRecord | null> {
    const row = await this.#db
      .prepare(
        `${SELECT}
          WHERE p.share_token = ?1
            AND p.share_held_at IS NULL AND p.archived_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM billing_clawbacks AS c
               WHERE c.user_id = p.user_id AND c.suspends = 1
                 AND c.lifted_at IS NULL)
            AND NOT EXISTS (
              SELECT 1 FROM account_deletions AS d
               WHERE d.user_id = p.user_id AND d.cancelled_at IS NULL
                 AND d.purged_at IS NULL)
            AND NOT EXISTS (
              SELECT 1 FROM user_bans AS b
               WHERE b.user_id = p.user_id AND b.lifted_at IS NULL)`,
      )
      .bind(token)
      .first<ProjectRow>();
    return row ? recordOf(row) : null;
  }

  /**
   * The share links this account has on, for stopping the live previews
   * they may have started when the account is being deleted.
   */
  async shareTokens(userId: string): Promise<string[]> {
    const result = await this.#db
      .prepare(
        `SELECT share_token FROM projects
          WHERE user_id = ?1 AND share_token IS NOT NULL`,
      )
      .bind(userId)
      .all<{ share_token: string }>();
    return (result.results ?? []).map((row) => row.share_token);
  }

  /**
   * The project an operator means by a share link: the one that has it now
   * or, failing that, the last one it was held on.
   *
   * The second reading is for a release. An owner can turn a held link off,
   * which forgets the token, and the operator releasing the hold still only
   * has the link the report carried.
   */
  async #shareTarget(token: string): Promise<string | null> {
    const current = await this.#db
      .prepare(`SELECT id FROM projects WHERE share_token = ?1`)
      .bind(token)
      .first<{ id: string }>();
    if (current) return current.id;
    const held = await this.#db
      .prepare(
        `SELECT h.project_id FROM project_share_holds AS h
           JOIN projects AS p ON p.id = h.project_id
          WHERE h.share_token = ?1 AND h.action = 'held'
          ORDER BY h.id DESC LIMIT 1`,
      )
      .bind(token)
      .first<{ project_id: string }>();
    return held?.project_id ?? null;
  }

  /**
   * An operator stopping a share link, and saying who and why.
   *
   * The flag and its record in one batch, as `PublishStore.hold` writes
   * them, so the one cannot land without the other. Holding a held link
   * again overwrites the reason, for the reason that method gives.
   *
   * The project's id, or null when no project has or had this link.
   */
  async holdShare(
    token: string,
    by: string,
    reason: string,
    now: string,
  ): Promise<string | null> {
    const id = await this.#shareTarget(token);
    if (!id) return null;
    await this.#db.batch([
      this.#db
        .prepare(
          `UPDATE projects
              SET share_held_at = ?2, share_held_by = ?3,
                  share_held_reason = ?4
            WHERE id = ?1`,
        )
        .bind(id, now, by, reason),
      this.#db
        .prepare(
          `INSERT INTO project_share_holds
             (project_id, share_token, action, actor, reason, at)
           VALUES (?1, ?2, 'held', ?3, ?4, ?5)`,
        )
        .bind(id, token, by, reason, now),
    ]);
    return id;
  }

  /**
   * Lift a hold on a share link. The link serves again only if the owner
   * has not turned it off meanwhile, the rule a published site's release
   * keeps: releasing hands the decision back rather than making it.
   *
   * The record is written only when there is a hold to lift, in the same
   * batch as the clear and conditioned on the same row, so a release that
   * found nothing leaves no entry saying it lifted something.
   */
  async releaseShare(
    token: string,
    by: string,
    now: string,
  ): Promise<{ id: string; on: boolean } | 'missing' | 'not-held'> {
    const id = await this.#shareTarget(token);
    if (!id) return 'missing';
    const [recorded] = await this.#db.batch([
      this.#db
        .prepare(
          `INSERT INTO project_share_holds
             (project_id, share_token, action, actor, reason, at)
           SELECT ?1, ?2, 'released', ?3, NULL, ?4
            WHERE EXISTS (SELECT 1 FROM projects
                           WHERE id = ?1 AND share_held_at IS NOT NULL)`,
        )
        .bind(id, token, by, now),
      this.#db
        .prepare(
          `UPDATE projects
              SET share_held_at = NULL, share_held_by = NULL,
                  share_held_reason = NULL
            WHERE id = ?1`,
        )
        .bind(id),
    ]);
    if ((recorded?.meta?.changes ?? 0) === 0) return 'not-held';
    const row = await this.#db
      .prepare(`SELECT share_token FROM projects WHERE id = ?1`)
      .bind(id)
      .first<{ share_token: string | null }>();
    return { id, on: (row?.share_token ?? null) !== null };
  }

  /** What an operator has done to this project's link, oldest first. */
  async shareHoldHistory(
    projectId: string,
  ): Promise<{ action: string; actor: string; reason: string | null }[]> {
    const result = await this.#db
      .prepare(
        `SELECT action, actor, reason FROM project_share_holds
          WHERE project_id = ?1 ORDER BY id`,
      )
      .bind(projectId)
      .all<{ action: string; actor: string; reason: string | null }>();
    return (result.results ?? []).map((row) => ({ ...row }));
  }
}

/**
 * Which project a run belongs to, for the routes that start one or read
 * one's history (`/api/plan`, `/api/runs`).
 *
 * A project the caller names has to be theirs: another account's is
 * "not found", never "forbidden", so the answer does not confirm that the
 * id exists. An archived one is refused, because building in it would make
 * the free tier's limit on active projects a limit on nothing.
 *
 * A request that names no project comes from a builder older than
 * projects. It gets the caller's most recently opened active project,
 * which for everybody who built before projects existed is the one the
 * migration made of their old work, so an old tab left open keeps editing
 * what it was editing. An account with no active project at all gets a new
 * one when `create` is set, and not otherwise: a read of run history has no
 * business making anything.
 */
export type RunProject =
  | { ok: true; projectId: string | null }
  | { ok: false; status: number; error: string };

export async function resolveRunProject(
  store: ProjectStore,
  userId: string,
  requested: string | null,
  options: {
    create: boolean;
    /**
     * Whether an archived project may be named. A run may not start in
     * one; its history may still be read.
     */
    allowArchived?: boolean;
    newId: () => string;
    now: () => string;
    name: string;
  },
): Promise<RunProject> {
  if (requested !== null) {
    const project = await store.find(userId, requested);
    if (!project) {
      return { ok: false, status: 404, error: 'That project does not exist.' };
    }
    if (project.archivedAt !== null && !options.allowArchived) {
      return {
        ok: false,
        status: 409,
        error:
          'This project is archived. Unarchive it from your projects to keep building.',
      };
    }
    return { ok: true, projectId: project.id };
  }

  const recent = await store.mostRecentActive(userId);
  if (recent) return { ok: true, projectId: recent.id };
  if (!options.create) return { ok: true, projectId: null };

  // No limit: this branch is only reached with no active project at all,
  // which is inside every tier's limit.
  const id = options.newId();
  await store.create(
    userId,
    { id, name: options.name, now: options.now() },
    null,
  );
  return { ok: true, projectId: id };
}

/**
 * Which project's site a publish or a takedown is about (docs/decisions.md,
 * "Resolved 2026-09-28", one site per project).
 *
 * The builder names the project it has open. A project the caller names
 * has to be theirs, and is "not found" otherwise, for the reason
 * `resolveRunProject` gives. An archived project cannot be published,
 * because it cannot be built in either and publishing it would put up work
 * its owner put away; its site can still be taken down, because taking
 * something off the web is never refused (`access-gate.ts`).
 *
 * A request that names no project comes from a builder older than this
 * change, which published the account's one site under the caller's user
 * id. That id is also the id of the project 0033 made from the account's
 * work, so it is read as that project, and an old tab keeps publishing and
 * taking down the site it always did. If the account no longer has that
 * project, an old tab's publish is refused and asked to reload, rather than
 * guessed onto some other project's site; its takedown still goes to the
 * publish service under the old key, which answers for whatever is there.
 *
 * Without a database there are no projects to check, and the id is taken
 * as named.
 */
export type SiteProject =
  | { ok: true; projectId: string }
  | { ok: false; status: number; error: string };

export async function resolveSiteProject(
  store: ProjectStore | null,
  userId: string,
  requested: unknown,
  options: { allowArchived: boolean },
): Promise<SiteProject> {
  if (
    requested !== undefined &&
    requested !== null &&
    !isProjectId(requested)
  ) {
    return {
      ok: false,
      status: 400,
      error: '"projectId" is not a project id.',
    };
  }
  const named = typeof requested === 'string' ? requested : null;
  if (!store) return { ok: true, projectId: named ?? userId };

  const project = await store.find(userId, named ?? userId);
  if (!project) {
    if (named === null && options.allowArchived) {
      return { ok: true, projectId: userId };
    }
    return named === null
      ? {
          ok: false,
          status: 400,
          error: 'This page is out of date. Reload it to publish.',
        }
      : { ok: false, status: 404, error: 'That project does not exist.' };
  }
  if (project.archivedAt !== null && !options.allowArchived) {
    return {
      ok: false,
      status: 409,
      error: 'This project is archived. Unarchive it to publish it.',
    };
  }
  return { ok: true, projectId: project.id };
}

/**
 * Every project of this account's that has a site serving, for taking all
 * of them down when the account is deleted. Read the way `liveSite` in
 * `account-deletion-store.ts` reads it, so "all down" here and "nothing
 * serving" there are the same fact.
 */
export async function liveSiteProjects(
  db: D1Database,
  userId: string,
): Promise<string[]> {
  const result = await db
    .prepare(
      `SELECT project_id FROM published_projects
        WHERE user_id = ?1 AND unpublished_at IS NULL
          AND held_at IS NULL AND generation IS NOT NULL
        ORDER BY slug`,
    )
    .bind(userId)
    .all<{ project_id: string }>();
  return (result.results ?? []).map((row) => row.project_id);
}
