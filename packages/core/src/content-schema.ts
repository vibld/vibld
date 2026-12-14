/**
 * Content files with a generated editor (D218).
 *
 * A generated site keeps the words, prices, lists and image addresses its
 * owner will want to change in JSON files under a `content/` folder, each
 * with a JSON Schema beside it: `content/menu.json` and
 * `content/menu.schema.json`. The builder draws a form from the schema, and
 * a save checks the values against it and writes the one file as an `edit`
 * checkpoint, with no model run (the D209 write path).
 *
 * Only a small part of JSON Schema is read: the shapes a form can draw.
 * Objects with `properties` and `required`, arrays with one `items` schema,
 * strings (with `enum`, `minLength`, `maxLength` and a `format` the form
 * draws differently), numbers, integers and booleans, each with an
 * optional `title` and `description`. Anything else that changes what a
 * value may be (`$ref`, `oneOf`, a list of types) makes the schema one the
 * form cannot draw, and the file is left for the chat. Keywords that only
 * describe (`$schema`, `examples`, `default`) are ignored.
 *
 * A content collection (D211) is a content file whose root is an array of
 * objects, each with a required string `slug`: the site draws one page per
 * record at an address made from it. Slugs are held to lowercase words
 * joined by hyphens and to being unique, and a record may keep the slugs
 * it had before in `redirectFrom`, so an old address still leads to it.
 * A collection's records can instead be Markdown files in a folder named
 * like the schema (`content/posts/hello.md` beside `content/posts.schema.json`,
 * D241): see `content-markdown.ts`. The builder edits them as the same list.
 */

import { isFrontMatterKey, parseMarkdownRecord } from './content-markdown.ts';
import type { ProjectFile } from './types.ts';

/** How a string field is drawn: one line, several lines, or a picker. */
export type ContentStringFormat = 'textarea' | 'image' | 'uri' | 'color';

interface FieldText {
  title?: string;
  description?: string;
}

export type ContentField =
  | (FieldText & {
      kind: 'object';
      /** No keys but the ones listed (`additionalProperties: false`). */
      closed?: boolean;
      properties: Array<{
        key: string;
        field: ContentField;
        required: boolean;
      }>;
    })
  | (FieldText & {
      kind: 'array';
      items: ContentField;
      minItems?: number;
      maxItems?: number;
    })
  | (FieldText & {
      kind: 'string';
      format?: ContentStringFormat;
      enum?: string[];
      minLength?: number;
      maxLength?: number;
    })
  | (FieldText & {
      kind: 'number' | 'integer';
      minimum?: number;
      maximum?: number;
    })
  | (FieldText & { kind: 'boolean' });

export type ContentSchemaResult =
  { ok: true; schema: ContentField } | { ok: false; error: string };

/** One value that does not fit its schema, at a path like `items[2].price`. */
export interface ContentProblem {
  path: string;
  message: string;
}

/** A content file and its schema, as the builder lists them. */
export interface ContentFile {
  /** `content/menu.json`, or `content/posts/` for Markdown records. */
  path: string;
  /** Records kept as Markdown files in the folder at `path` (D241). */
  records?: 'markdown';
  /** `content/menu.schema.json` */
  schemaPath: string;
  /** `menu`, or `blog/posts` for `content/blog/posts.json`. */
  name: string;
  /** The schema's own title, or the name. */
  title: string;
  /** Present when both files read and the schema can be drawn. */
  schema?: ContentField;
  value?: unknown;
  /** Why the form cannot be drawn, in one sentence. */
  problem?: string;
}

/** How deep a schema may nest; deeper is left for the chat. */
export const MAX_CONTENT_DEPTH = 8;

const STRING_FORMATS: readonly ContentStringFormat[] = [
  'textarea',
  'image',
  'uri',
  'color',
];

/**
 * The keywords a content schema may use: the ones a form draws or checks,
 * and ones that only describe. Anything else (`$ref`, `oneOf`, `pattern`,
 * `uniqueItems` and the rest) would let a value through that the schema
 * refuses, so a schema using one is left for the chat.
 */
const KNOWN = new Set([
  'type',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'title',
  'description',
  'enum',
  'format',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  '$schema',
  '$id',
  '$comment',
  'default',
  'examples',
  'deprecated',
  'readOnly',
  'writeOnly',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : undefined;
}

function text(node: Record<string, unknown>): FieldText {
  return {
    ...(typeof node.title === 'string' && node.title.trim()
      ? { title: node.title.trim() }
      : {}),
    ...(typeof node.description === 'string' && node.description.trim()
      ? { description: node.description.trim() }
      : {}),
  };
}

function label(at: string): string {
  return at === '' ? 'The schema' : at;
}

function parseNode(node: unknown, at: string, depth: number): ContentField {
  if (depth > MAX_CONTENT_DEPTH) {
    throw new Error(
      `${label(at)} nests more than ${MAX_CONTENT_DEPTH} levels deep.`,
    );
  }
  if (!isRecord(node)) throw new Error(`${label(at)} is not a schema object.`);
  const unknown = Object.keys(node).find((keyword) => !KNOWN.has(keyword));
  if (unknown) throw new Error(`${label(at)} uses "${unknown}".`);
  const described = text(node);
  const type = node.type ?? (Array.isArray(node.enum) ? 'string' : undefined);
  // Choices are drawn and checked only for text.
  if (node.enum !== undefined && type !== 'string') {
    throw new Error(`${label(at)} lists choices that are not text.`);
  }
  switch (type) {
    case 'object': {
      const properties = node.properties;
      if (!isRecord(properties)) {
        throw new Error(`${label(at)} is an object with no "properties".`);
      }
      const required = Array.isArray(node.required)
        ? node.required.filter((key): key is string => typeof key === 'string')
        : [];
      const missing = required.find((key) => !Object.hasOwn(properties, key));
      if (missing) {
        throw new Error(
          `${label(at)} requires "${missing}" but does not describe it.`,
        );
      }
      // Only `false` changes anything a form does: it closes the object to
      // keys the schema does not list, which `check` holds it to.
      const extra = node.additionalProperties;
      if (extra !== undefined && typeof extra !== 'boolean') {
        throw new Error(
          `${label(at)} describes "additionalProperties" with a schema.`,
        );
      }
      return {
        kind: 'object',
        ...described,
        ...(extra === false ? { closed: true } : {}),
        properties: Object.entries(properties).map(([key, child]) => ({
          key,
          field: parseNode(child, at === '' ? key : `${at}.${key}`, depth + 1),
          required: required.includes(key),
        })),
      };
    }
    case 'array': {
      if (!isRecord(node.items)) {
        throw new Error(
          `${label(at)} is a list with no single "items" schema.`,
        );
      }
      const minItems = count(node.minItems);
      const maxItems = count(node.maxItems);
      return {
        kind: 'array',
        ...described,
        items: parseNode(node.items, `${at}[]`, depth + 1),
        ...(minItems === undefined ? {} : { minItems }),
        ...(maxItems === undefined ? {} : { maxItems }),
      };
    }
    case 'string': {
      const format = STRING_FORMATS.find((name) => name === node.format);
      const options = Array.isArray(node.enum)
        ? node.enum.filter(
            (entry): entry is string => typeof entry === 'string',
          )
        : undefined;
      if (options && options.length !== (node.enum as unknown[]).length) {
        throw new Error(`${label(at)} lists choices that are not all text.`);
      }
      if (options && options.length === 0) {
        throw new Error(`${label(at)} lists no choices.`);
      }
      const minLength = count(node.minLength);
      const maxLength = count(node.maxLength);
      return {
        kind: 'string',
        ...described,
        ...(format ? { format } : {}),
        ...(options ? { enum: options } : {}),
        ...(minLength === undefined ? {} : { minLength }),
        ...(maxLength === undefined ? {} : { maxLength }),
      };
    }
    case 'number':
    case 'integer': {
      const minimum = finite(node.minimum);
      const maximum = finite(node.maximum);
      return {
        kind: type === 'integer' ? 'integer' : 'number',
        ...described,
        ...(minimum === undefined ? {} : { minimum }),
        ...(maximum === undefined ? {} : { maximum }),
      };
    }
    case 'boolean':
      return { kind: 'boolean', ...described };
    default:
      throw new Error(
        Array.isArray(type)
          ? `${label(at)} allows more than one type.`
          : `${label(at)} has no type a form can draw.`,
      );
  }
}

/**
 * Reads a content schema into the fields a form draws, or says in one
 * sentence why it cannot. The root has to be an object or a list.
 */
export function parseContentSchema(schema: unknown): ContentSchemaResult {
  try {
    const field = parseNode(schema, '', 0);
    if (field.kind !== 'object' && field.kind !== 'array') {
      return {
        ok: false,
        error: 'The schema has to describe an object or a list.',
      };
    }
    return { ok: true, schema: field };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function child(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

function check(
  field: ContentField,
  value: unknown,
  path: string,
  problems: ContentProblem[],
): void {
  const where = path === '' ? 'The content' : path;
  switch (field.kind) {
    case 'object': {
      if (!isRecord(value)) {
        problems.push({ path, message: `${where} has to be an object.` });
        return;
      }
      for (const { key, field: inner, required } of field.properties) {
        // Own keys only: a field named `constructor` is not on `{}`.
        if (!Object.hasOwn(value, key) || value[key] === undefined) {
          if (required) {
            problems.push({
              path: child(path, key),
              message: `${child(path, key)} is required.`,
            });
          }
          continue;
        }
        check(inner, value[key], child(path, key), problems);
      }
      if (field.closed) {
        const listed = new Set(field.properties.map(({ key }) => key));
        for (const key of Object.keys(value)) {
          if (!listed.has(key)) {
            problems.push({
              path: child(path, key),
              message: `${child(path, key)} is not in the schema.`,
            });
          }
        }
      }
      return;
    }
    case 'array': {
      if (!Array.isArray(value)) {
        problems.push({ path, message: `${where} has to be a list.` });
        return;
      }
      if (field.minItems !== undefined && value.length < field.minItems) {
        problems.push({
          path,
          message: `${where} needs at least ${field.minItems}.`,
        });
      }
      if (field.maxItems !== undefined && value.length > field.maxItems) {
        problems.push({
          path,
          message: `${where} takes at most ${field.maxItems}.`,
        });
      }
      value.forEach((entry, index) =>
        check(field.items, entry, `${path}[${index}]`, problems),
      );
      return;
    }
    case 'string': {
      if (typeof value !== 'string') {
        problems.push({ path, message: `${where} has to be text.` });
        return;
      }
      // Characters as JSON Schema counts them: code points, so an emoji
      // is one, not the two UTF-16 units `length` counts.
      const length = [...value].length;
      if (field.enum && !field.enum.includes(value)) {
        problems.push({
          path,
          message: `${where} has to be one of: ${field.enum.join(', ')}.`,
        });
      }
      if (field.minLength !== undefined && length < field.minLength) {
        problems.push({
          path,
          message:
            field.minLength === 1
              ? `${where} cannot be empty.`
              : `${where} needs at least ${field.minLength} characters.`,
        });
      }
      if (field.maxLength !== undefined && length > field.maxLength) {
        problems.push({
          path,
          message: `${where} takes at most ${field.maxLength} characters.`,
        });
      }
      if (field.format === 'color' && value !== '' && !isColor(value)) {
        problems.push({
          path,
          message: `${where} has to be a color like #1a2b3c.`,
        });
      }
      if (
        (field.format === 'uri' || field.format === 'image') &&
        value !== '' &&
        !isAddress(value)
      ) {
        problems.push({
          path,
          message: `${where} has to be a web address or a path in the site.`,
        });
      }
      return;
    }
    case 'number':
    case 'integer': {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        problems.push({ path, message: `${where} has to be a number.` });
        return;
      }
      if (field.kind === 'integer' && !Number.isInteger(value)) {
        problems.push({ path, message: `${where} has to be a whole number.` });
      }
      if (field.minimum !== undefined && value < field.minimum) {
        problems.push({
          path,
          message: `${where} has to be at least ${field.minimum}.`,
        });
      }
      if (field.maximum !== undefined && value > field.maximum) {
        problems.push({
          path,
          message: `${where} has to be at most ${field.maximum}.`,
        });
      }
      return;
    }
    case 'boolean':
      if (typeof value !== 'boolean') {
        problems.push({ path, message: `${where} has to be yes or no.` });
      }
      return;
  }
}

function isColor(value: string): boolean {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);
}

/** An https or http address, or a path in the site such as `/menu.jpg`. */
function isAddress(value: string): boolean {
  if (/^\/(?!\/)/.test(value) || value.startsWith('./')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/** A slug: lowercase letters and digits, words joined by single hyphens. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The longest slug a record may have. */
export const MAX_SLUG_LENGTH = 80;

/** The field of a collection record that keeps its former slugs. */
export const REDIRECT_FIELD = 'redirectFrom';

type ObjectField = Extract<ContentField, { kind: 'object' }>;

/**
 * The record schema when `field` describes a content collection (D211): a
 * list of objects, each with a required string `slug`. Otherwise null.
 */
export function collectionRecord(field: ContentField): ObjectField | null {
  if (field.kind !== 'array' || field.items.kind !== 'object') return null;
  const slug = field.items.properties.find(({ key }) => key === 'slug');
  return slug?.required && slug.field.kind === 'string' ? field.items : null;
}

/** Whether records keep their former slugs: `redirectFrom` is a list of text. */
function keepsRedirects(record: ObjectField): boolean {
  const redirect = record.properties.find(
    ({ key }) => key === REDIRECT_FIELD,
  )?.field;
  return redirect?.kind === 'array' && redirect.items.kind === 'string';
}

function slugOf(record: unknown): string | undefined {
  return isRecord(record) && typeof record.slug === 'string'
    ? record.slug
    : undefined;
}

function formerSlugs(record: unknown): string[] {
  if (!isRecord(record) || !Array.isArray(record[REDIRECT_FIELD])) return [];
  return record[REDIRECT_FIELD].filter(
    (slug): slug is string => typeof slug === 'string',
  );
}

/** Slugs that are malformed, or name two records, or a record and one
 * another record had before. */
function collectionProblems(value: unknown, problems: ContentProblem[]): void {
  if (!Array.isArray(value)) return;
  const owner = new Map<string, number>();
  value.forEach((record, index) => {
    const slug = slugOf(record);
    if (slug === undefined) return;
    const path = `[${index}].slug`;
    if (slug === '') {
      // Left empty where the title gives no letters to make one from.
      problems.push({
        path,
        message: `${path} is empty: give the record an address, like "spring-menu".`,
      });
      return;
    }
    if (slug.length > MAX_SLUG_LENGTH) {
      problems.push({
        path,
        message: `${path} takes at most ${MAX_SLUG_LENGTH} characters.`,
      });
    } else if (!SLUG_PATTERN.test(slug)) {
      problems.push({
        path,
        message: `${path} has to be lowercase letters and digits joined by hyphens, like "spring-menu".`,
      });
    }
    const first = owner.get(slug);
    if (first === undefined) owner.set(slug, index);
    else {
      problems.push({
        path,
        message: `${path} "${slug}" is already the address of [${first}].`,
      });
    }
  });
  // A former slug leads to one record: never a current address of
  // another, nor a former one of two.
  const formerOwner = new Map<string, number>();
  value.forEach((record, index) => {
    for (const former of formerSlugs(record)) {
      const current = owner.get(former);
      if (current !== undefined && current !== index) {
        problems.push({
          path: `[${current}].slug`,
          message: `[${current}].slug "${former}" is a former address of [${index}].`,
        });
      }
      const claimed = formerOwner.get(former);
      if (claimed !== undefined && claimed !== index) {
        problems.push({
          path: `[${index}].${REDIRECT_FIELD}`,
          message: `[${index}].${REDIRECT_FIELD} "${former}" is already a former address of [${claimed}].`,
        });
      } else formerOwner.set(former, index);
    }
  });
}

/** A readable slug made from a title: "Crème Brûlée!" is "creme-brulee". */
export function slugify(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, '');
}

/** Whether two records hold one field with the same value, slugs and
 * former slugs aside, other than an empty one. */
function shareAField(a: unknown, b: unknown): boolean {
  if (!isRecord(a) || !isRecord(b)) return false;
  return Object.keys(a).some(
    (key) =>
      key !== 'slug' &&
      key !== REDIRECT_FIELD &&
      Object.hasOwn(b, key) &&
      a[key] !== '' &&
      a[key] !== undefined &&
      JSON.stringify(a[key]) === JSON.stringify(b[key]),
  );
}

function sameRecordApartFromSlug(a: unknown, b: unknown): boolean {
  if (!isRecord(a) || !isRecord(b)) return false;
  const rest = (record: Record<string, unknown>) =>
    JSON.stringify(
      Object.keys(record)
        .filter((key) => key !== 'slug' && key !== REDIRECT_FIELD)
        .sort()
        .map((key) => [key, record[key]]),
    );
  return rest(a) === rest(b);
}

/**
 * A collection as a save from the builder leaves it (D211): an empty slug
 * is made from the record's `title` or `name`, and when the schema keeps
 * `redirectFrom`, a record whose slug changed keeps its old one there, so
 * the address it had still leads to it. A record is the same one before
 * and after when everything but its slug is unchanged, or, when the list
 * kept its length and it is the one record not found that way, when it is
 * at the same place and still shares a field with what was there. A slug
 * that is a record's address now is no longer anyone's former one.
 * Anything that is not a collection is returned as it is.
 */
export function settleCollection(
  field: ContentField,
  before: unknown,
  after: unknown,
): unknown {
  const record = collectionRecord(field);
  if (!record || !Array.isArray(after)) return after;
  const previous = Array.isArray(before) ? before : [];
  const taken = new Set(
    after.map(slugOf).filter((slug): slug is string => !!slug),
  );
  let next = after.map((entry) => {
    if (!isRecord(entry) || (entry.slug !== undefined && entry.slug !== '')) {
      return entry;
    }
    const title = [entry.title, entry.name].find(
      (candidate): candidate is string =>
        typeof candidate === 'string' && slugify(candidate) !== '',
    );
    if (!title) return entry;
    const base = slugify(title);
    let slug = base;
    // Cut to leave room for the number, so the slug stays within the limit.
    for (let n = 2; taken.has(slug); n += 1) {
      const suffix = `-${n}`;
      slug = `${base.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-+$/, '')}${suffix}`;
    }
    taken.add(slug);
    return { ...entry, slug };
  });
  if (!keepsRedirects(record)) return next;

  const current = new Set(
    next.map(slugOf).filter((slug): slug is string => !!slug),
  );
  const oldSlugs = new Set(
    previous.map(slugOf).filter((slug): slug is string => !!slug),
  );
  const added = new Map<number, string[]>();
  const claimed = new Set<number>();
  const renamed = (index: number) =>
    !claimed.has(index) && !oldSlugs.has(slugOf(next[index]) ?? '');
  const claim = (old: unknown, slug: string, index: number) => {
    claimed.add(index);
    added.set(index, [...formerSlugs(old), slug]);
  };
  const unmatched: number[] = [];
  previous.forEach((old, oldIndex) => {
    const slug = slugOf(old);
    if (!slug || current.has(slug)) return;
    const index = next.findIndex(
      (entry, at) => renamed(at) && sameRecordApartFromSlug(old, entry),
    );
    if (index < 0) unmatched.push(oldIndex);
    else claim(old, slug, index);
  });
  // A record renamed and edited at once is found by its place, only when
  // it is the one such record and still shares a field with what was
  // there: two could have swapped places, or one been removed and another
  // added in its place (Codex review of internal PR 440), and a wrong former address
  // is worse than none.
  const [only] = unmatched;
  if (
    unmatched.length === 1 &&
    only !== undefined &&
    previous.length === next.length &&
    renamed(only) &&
    shareAField(previous[only], next[only])
  ) {
    claim(previous[only], slugOf(previous[only])!, only);
  }
  next = next.map((entry, index) => {
    if (!isRecord(entry)) return entry;
    const had = formerSlugs(entry);
    const kept = [...new Set([...had, ...(added.get(index) ?? [])])].filter(
      (slug) => !current.has(slug),
    );
    if (
      kept.length === had.length &&
      kept.every((slug, at) => slug === had[at])
    ) {
      return entry;
    }
    return { ...entry, [REDIRECT_FIELD]: kept };
  });
  return next;
}

/** Every way `value` does not fit `field`; empty when it fits. */
export function validateContent(
  field: ContentField,
  value: unknown,
): ContentProblem[] {
  const problems: ContentProblem[] = [];
  check(field, value, '', problems);
  if (collectionRecord(field)) collectionProblems(value, problems);
  return problems;
}

/** What a new entry in a list starts as: the emptiest value that is valid
 * where it can be, so a form has something to draw. */
export function emptyContent(field: ContentField): unknown {
  switch (field.kind) {
    case 'object':
      return Object.fromEntries(
        field.properties.map(({ key, field: inner }) => [
          key,
          emptyContent(inner),
        ]),
      );
    case 'array':
      return [];
    case 'string':
      return field.enum?.[0] ?? '';
    case 'number':
    case 'integer':
      return field.minimum !== undefined && field.minimum > 0
        ? field.minimum
        : 0;
    case 'boolean':
      return false;
  }
}

/** A content file as it is written back: two-space JSON and a last newline. */
export function formatContent(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

const SCHEMA_PATH = /^(?:(.*)\/)?content\/(.+)\.schema\.json$/;

/**
 * The project's content files: each `.schema.json` under a `content/`
 * folder with the `.json` file it describes beside it, read and checked.
 * A schema with no file beside it is not listed.
 */
export function listContentFiles(files: readonly ProjectFile[]): ContentFile[] {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const found: ContentFile[] = [];
  for (const file of files) {
    const match = SCHEMA_PATH.exec(file.path);
    if (!match) continue;
    const name = match[2]!;
    const path = file.path.slice(0, -'.schema.json'.length) + '.json';
    const content = byPath.get(path);
    if (!content) {
      const markdown = markdownCollection(file, name, files);
      if (markdown) found.push(markdown);
      continue;
    }
    const entry: ContentFile = {
      path,
      schemaPath: file.path,
      name,
      title: name,
    };
    let rawSchema: unknown;
    try {
      rawSchema = JSON.parse(file.content);
    } catch {
      found.push({ ...entry, problem: `${file.path} is not valid JSON.` });
      continue;
    }
    if (isRecord(rawSchema) && typeof rawSchema.title === 'string') {
      const title = rawSchema.title.trim();
      if (title) entry.title = title;
    }
    const schema = parseContentSchema(rawSchema);
    if (!schema.ok) {
      found.push({ ...entry, problem: schema.error });
      continue;
    }
    try {
      found.push({
        ...entry,
        schema: schema.schema,
        value: JSON.parse(content.content),
      });
    } catch {
      found.push({ ...entry, problem: `${path} is not valid JSON.` });
    }
  }
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

/** The Markdown files directly in `folder`, by name. */
export function markdownRecordFiles(
  folder: string,
  files: readonly ProjectFile[],
): ProjectFile[] {
  return files
    .filter(
      (file) =>
        file.path.startsWith(folder) &&
        file.path.endsWith('.md') &&
        !file.path.slice(folder.length).includes('/'),
    )
    .sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * A schema with no `.json` file beside it, read as a collection of
 * Markdown records (D241) when it describes a collection: the `.md` files
 * in the folder named like it, each a record whose slug is its name and
 * whose `body` is its text. Null when the schema is not a collection's.
 */
function markdownCollection(
  schemaFile: ProjectFile,
  name: string,
  files: readonly ProjectFile[],
): ContentFile | null {
  const folder = schemaFile.path.slice(0, -'.schema.json'.length) + '/';
  // A schema that cannot be read, with records beside it, is still their
  // collection, listed with its problem, so an edit that breaks it is
  // refused rather than the collection dropped (Codex review of internal PR 440).
  const unreadable = (problem: string): ContentFile | null =>
    markdownRecordFiles(folder, files).length > 0
      ? {
          path: folder,
          schemaPath: schemaFile.path,
          name,
          title: name,
          records: 'markdown',
          problem,
        }
      : null;
  let raw: unknown;
  try {
    raw = JSON.parse(schemaFile.content);
  } catch {
    return unreadable(`${schemaFile.path} is not valid JSON.`);
  }
  const schema = parseContentSchema(raw);
  if (!schema.ok) return unreadable(schema.error);
  if (!collectionRecord(schema.schema)) return null;
  const entry: ContentFile = {
    path: folder,
    schemaPath: schemaFile.path,
    name,
    title:
      isRecord(raw) && typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim()
        : name,
    records: 'markdown',
  };
  // Front matter names a field on a line of its own, so it cannot hold
  // one named with a space (Codex review of internal PR 440).
  const unnamed = collectionRecord(schema.schema)!.properties.find(
    ({ key }) => !isFrontMatterKey(key),
  );
  if (unnamed) {
    return {
      ...entry,
      problem: `${schemaFile.path}: "${unnamed.key}" cannot be a Markdown record's field. Name it with letters, digits, _ or -.`,
    };
  }
  const value: Record<string, unknown>[] = [];
  for (const file of markdownRecordFiles(folder, files)) {
    const read = parseMarkdownRecord(file.content);
    if (!read.ok) return { ...entry, problem: `${file.path}: ${read.error}` };
    const slug = file.path.slice(folder.length, -'.md'.length);
    value.push({ ...read.data, slug, body: read.body });
  }
  // The body is every record's text, so the form edits it whether or not
  // the schema describes it.
  const field = schema.schema as Extract<ContentField, { kind: 'array' }>;
  const record = field.items as ObjectField;
  const withBody: ContentField = record.properties.some(
    ({ key }) => key === 'body',
  )
    ? field
    : {
        ...field,
        items: {
          ...record,
          properties: [
            ...record.properties,
            {
              key: 'body',
              field: { kind: 'string', format: 'textarea', title: 'Body' },
              required: false,
            },
          ],
        },
      };
  return { ...entry, schema: withBody, value };
}

/**
 * Why `entry` does not fit its schema, in one sentence, or null. Only
 * against a schema a form can draw: a schema the form cannot read is the
 * chat's to sort out. A content file that is invalid JSON is a problem
 * whatever its schema's state, since the site imports it.
 */
function contentFileProblem(
  entry: ContentFile,
  byPath: ReadonlyMap<string, ProjectFile>,
): string | null {
  if (entry.records === 'markdown') {
    // A record that cannot be read is a problem, as invalid JSON is.
    if (entry.problem) return entry.problem;
  } else {
    try {
      JSON.parse(byPath.get(entry.path)?.content ?? '');
    } catch {
      return `${entry.path} is not valid JSON.`;
    }
    if (entry.schema === undefined) return null;
  }
  const [first] = validateContent(entry.schema!, entry.value);
  return first
    ? `${entry.path} does not fit ${entry.schemaPath}: ${first.message}`
    : null;
}

/**
 * Why each of the project's content files does not fit its schema, one
 * sentence each: for a build, which writes records the form never saw
 * (`checkDesign` in `@vibld/ai` makes each one an error to repair).
 */
export function contentProblems(files: readonly ProjectFile[]): string[] {
  const byPath = new Map(files.map((file) => [file.path, file]));
  return listContentFiles(files)
    .map((entry) => contentFileProblem(entry, byPath))
    .filter((problem): problem is string => problem !== null);
}

/**
 * Why an edit that wrote `written` leaves a content file that does not fit
 * its schema, in one sentence, or null. Only content files the edit wrote,
 * or whose schema it wrote, are checked (for Markdown records, any record
 * file of the collection), as `contentFileProblem` checks them.
 */
export function contentEditProblem(
  files: readonly ProjectFile[],
  written: ReadonlySet<string>,
): string | null {
  const byPath = new Map(files.map((file) => [file.path, file]));
  for (const entry of listContentFiles(files)) {
    const touched =
      written.has(entry.schemaPath) ||
      (entry.records === 'markdown'
        ? [...written].some(
            (path) => path.startsWith(entry.path) && path.endsWith('.md'),
          )
        : written.has(entry.path));
    if (!touched) continue;
    const problem = contentFileProblem(entry, byPath);
    if (problem) return problem;
  }
  return null;
}
