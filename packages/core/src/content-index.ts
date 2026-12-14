/**
 * The module a site imports a Markdown collection through (D241).
 *
 * `src/content/posts/index.ts` imports every `.md` file beside it as text
 * and reads each into a record with `readRecords` from the Markdown file
 * Vibld writes (`src/lib/markdown.tsx`), typed from the schema. Vibld
 * writes it after every build and every edit, so a record added in the
 * Content tab, with no build, has its page. The model never writes it.
 */

import { listContentFiles, markdownRecordFiles } from './content-schema.ts';
import type { ContentField } from './content-schema.ts';
import {
  formatMarkdownRecord,
  parseMarkdownRecord,
} from './content-markdown.ts';
import type { ProjectFile } from './types.ts';

/** The line every collection module starts with. */
export const COLLECTION_INDEX_MARK =
  '// Written by Vibld from the .md files beside it: edit those, not this file.';

/** The module path for a Markdown collection's folder. */
export function collectionIndexPath(folder: string): string {
  return `${folder}index.ts`;
}

function propertyName(key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
}

/** A TypeScript type for the values `field` allows. */
function typeOf(field: ContentField, depth = 0): string {
  switch (field.kind) {
    case 'object': {
      const indent = '  '.repeat(depth + 1);
      const lines = field.properties.map(
        ({ key, field: inner, required }) =>
          `${indent}${propertyName(key)}${required ? '' : '?'}: ${typeOf(inner, depth + 1)};`,
      );
      return `{\n${lines.join('\n')}\n${'  '.repeat(depth)}}`;
    }
    case 'array':
      return `Array<${typeOf(field.items, depth)}>`;
    case 'string':
      return field.enum
        ? field.enum.map((option) => JSON.stringify(option)).join(' | ')
        : 'string';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
  }
}

function recordType(field: ContentField): string {
  if (field.kind !== 'array' || field.items.kind !== 'object') return '{}';
  const record = field.items;
  // The slug comes from the file's name and the body from its text, so
  // both are always there.
  const properties = [
    { key: 'slug', field: { kind: 'string' } as ContentField, required: true },
    { key: 'body', field: { kind: 'string' } as ContentField, required: true },
    ...record.properties.filter(({ key }) => key !== 'slug' && key !== 'body'),
  ];
  return typeOf({ ...record, properties });
}

/** The collection modules `files` should hold, one per Markdown collection. */
export function collectionIndexes(
  files: readonly ProjectFile[],
): ProjectFile[] {
  const modules: ProjectFile[] = [];
  for (const entry of listContentFiles(files)) {
    if (entry.records !== 'markdown' || !entry.schema) continue;
    const records = markdownRecordFiles(entry.path, files);
    const imports = records.map(
      (file, index) =>
        `import record${index} from ${JSON.stringify(`./${file.path.slice(entry.path.length)}?raw`)};`,
    );
    const entries = records.map(
      (file, index) =>
        `  ${JSON.stringify(file.path.slice(entry.path.length, -'.md'.length))}: record${index},`,
    );
    modules.push({
      path: collectionIndexPath(entry.path),
      content: [
        COLLECTION_INDEX_MARK,
        "import { readRecords } from '@/lib/markdown';",
        ...imports,
        '',
        `/** One record of ${entry.title}, as ${entry.schemaPath} describes it. */`,
        `export type Entry = ${recordType(entry.schema)};`,
        '',
        `const records: Entry[] = readRecords<Entry>({${entries.length ? '\n' + entries.join('\n') + '\n' : ''}});`,
        '',
        'export default records;',
        '',
      ].join('\n'),
    });
  }
  return modules;
}

/**
 * The collection modules a project with `paths` may hold, read from the
 * paths alone for a plan whose files are not written yet: one for each
 * `content/<name>.schema.json` with no `.json` beside it, records or not,
 * as `collectionIndexes` writes one for an empty collection too. It can
 * name one the schema will not make (a schema that is not a collection's),
 * never miss one.
 */
export function plannedCollectionIndexPaths(
  paths: readonly string[],
): string[] {
  const present = new Set(paths);
  const modules: string[] = [];
  for (const path of paths) {
    if (!/(?:^|\/)content\/.+\.schema\.json$/.test(path)) continue;
    const base = path.slice(0, -'.schema.json'.length);
    if (present.has(`${base}.json`)) continue;
    modules.push(collectionIndexPath(`${base}/`));
  }
  return modules;
}

/**
 * `files` with each Markdown collection's module written as it should be,
 * and a module whose collection is gone removed. Everything else as it was:
 * an `index.ts` of the project's own, without the mark, is never replaced.
 */
export function withCollectionIndexes(
  files: readonly ProjectFile[],
): ProjectFile[] {
  const modules = new Map(
    collectionIndexes(files).map((file) => [file.path, file]),
  );
  const generated = (file: ProjectFile) =>
    file.path.endsWith('/index.ts') &&
    file.content.startsWith(COLLECTION_INDEX_MARK);
  const kept = files
    .filter((file) => modules.has(file.path) || !generated(file))
    .map((file) => {
      const module = modules.get(file.path);
      if (!module) return file;
      modules.delete(file.path);
      return generated(file) ? module : file;
    });
  return [...kept, ...modules.values()];
}

/**
 * What writing `value`, a Markdown collection's records, to its folder
 * changes: a file for each record that is new or differs, and the record
 * files no record names any more. Empty when nothing changed.
 */
export function markdownCollectionEdit(
  folder: string,
  files: readonly ProjectFile[],
  value: readonly unknown[],
): { files: ProjectFile[]; delete: string[] } {
  const before = new Map(
    markdownRecordFiles(folder, files).map((file) => [file.path, file]),
  );
  const written: ProjectFile[] = [];
  const kept = new Set<string>();
  for (const record of value) {
    if (typeof record !== 'object' || record === null) continue;
    const fields = record as Record<string, unknown>;
    if (typeof fields.slug !== 'string') continue;
    const path = `${folder}${fields.slug}.md`;
    kept.add(path);
    const content = formatMarkdownRecord(fields);
    // A record left as it was keeps its file as written, whatever its
    // spelling of the same values.
    const old = before.get(path);
    const read = old ? parseMarkdownRecord(old.content) : null;
    const same =
      read?.ok &&
      formatMarkdownRecord({ ...read.data, body: read.body }) === content;
    if (!same) written.push({ path, content });
  }
  return {
    files: written,
    delete: [...before.keys()].filter((path) => !kept.has(path)),
  };
}
