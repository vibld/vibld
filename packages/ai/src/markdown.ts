import { COLLECTION_INDEX_MARK } from '@vibld/core';
import type { ProjectFile } from '@vibld/core';

import { importSpecifiers, importTarget } from './backdrops.ts';

/**
 * Markdown records for content collections (D211, D241).
 *
 * A collection's records can be Markdown files, `src/content/posts/*.md`,
 * which the owner edits in the Content tab like any other content. Vibld
 * writes the module that reads them (`src/content/posts/index.ts`, from
 * `@vibld/core`'s `collectionIndexes`) and this file, which the module
 * imports: `readRecords` reads front matter the way `@vibld/core` writes
 * it, and `Markdown` draws a record's body as React elements, never as
 * HTML, so a record cannot put a script on the page.
 *
 * It is written on the terms of the language file (D210): added when a
 * file imports it (`markdownFiles`), never planned, written or edited by
 * the model. No Markdown library: the site's records are written by the
 * model and the Content tab, and need the common part of the syntax.
 */

/** Where the file goes, and what a project imports it as. */
export const MARKDOWN_PATH = 'src/lib/markdown.tsx';
export const MARKDOWN_IMPORT = '@/lib/markdown';

// Written without a backtick: the source is a template literal. The code
// span and the fence are made from the character's code instead.
export const MARKDOWN_SOURCE = String.raw`/**
 * Markdown records: reads the files of a content collection and draws a
 * body. Written by Vibld: edit the .md files in src/content, not this file.
 */
import type { ReactNode } from 'react';

const TICK = String.fromCharCode(96);
const FENCE = TICK.repeat(3);

function frontValue(raw: string): unknown {
  const text = raw.trim();
  if (text === '') return '';
  try {
    return JSON.parse(text);
  } catch {
    const single = /^'(.*)'$/.exec(text);
    return single ? single[1]!.replace(/''/g, "'") : text;
  }
}

function readRecord(source: string): Record<string, unknown> {
  const text = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const end = text.startsWith('---\n') ? text.indexOf('\n---', 3) : -1;
  if (end < 0) return { body: text.replace(/^\n+/, '') };
  const data: Record<string, unknown> = {};
  for (const line of text.slice(4, end).split('\n')) {
    const match = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (match) data[match[1]!] = frontValue(match[2]!);
  }
  data.body = text.slice(end + 4).replace(/^\n+/, '');
  return data;
}

/**
 * The records of a collection, from its files' text by slug, in the order
 * given. Each has its slug and its body as well as its front matter.
 */
export function readRecords<T>(files: Record<string, string>): T[] {
  return Object.entries(files).map(
    ([slug, source]) => ({ ...readRecord(source), slug }) as T,
  );
}

/** A link or image address that cannot run script. */
function safeUrl(url: string): string | undefined {
  const value = url.trim();
  if (/^(?:https?:|mailto:|tel:)/i.test(value)) return value;
  return /^[a-z][a-z0-9+.-]*:/i.test(value) ? undefined : value;
}

const CODE_SPAN = new RegExp(TICK + '([^' + TICK + ']+)' + TICK).source;
const REST =
  /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*(.+?)\*\*|__(.+?)__|\*([^*\s](?:[^*]*[^*\s])?)\*|(?<![\w])_([^_\s](?:[^_]*[^_\s])?)_(?![\w])/
    .source;
const INLINE = new RegExp(CODE_SPAN + '|' + REST);

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let index = 0;
  while (rest) {
    const match = INLINE.exec(rest);
    if (!match) {
      out.push(rest);
      break;
    }
    if (match.index > 0) out.push(rest.slice(0, match.index));
    const at = key + '.' + index++;
    const [whole, code, alt, src, label, href, bold, bold2, em, em2] = match;
    if (code !== undefined) {
      out.push(<code key={at}>{code}</code>);
    } else if (src !== undefined) {
      const url = safeUrl(src);
      if (url) out.push(<img key={at} src={url} alt={alt} loading="lazy" />);
    } else if (href !== undefined) {
      const url = safeUrl(href);
      const away = url !== undefined && /^https?:/i.test(url);
      out.push(
        url ? (
          <a
            key={at}
            href={url}
            {...(away ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          >
            {inline(label!, at)}
          </a>
        ) : (
          label
        ),
      );
    } else if (bold !== undefined || bold2 !== undefined) {
      out.push(<strong key={at}>{inline((bold ?? bold2)!, at)}</strong>);
    } else {
      out.push(<em key={at}>{inline((em ?? em2)!, at)}</em>);
    }
    rest = rest.slice(match.index + whole.length);
  }
  return out;
}

function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

function blocks(source: string, key: string): ReactNode[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  const at = () => key + '.' + out.length;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === '') {
      i++;
      continue;
    }
    if (line.trimStart().startsWith(FENCE)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trimStart().startsWith(FENCE)) {
        code.push(lines[i++]!);
      }
      i++;
      out.push(
        <pre key={at()}>
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      const Tag = ('h' + heading[1]!.length) as 'h2';
      out.push(
        <Tag key={at()} id={headingId(heading[2]!)}>
          {inline(heading[2]!, at())}
        </Tag>,
      );
      i++;
      continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push(<hr key={at()} />);
      i++;
      continue;
    }
    if (line.startsWith('>')) {
      const quoted: string[] = [];
      while (i < lines.length && lines[i]!.startsWith('>')) {
        quoted.push(lines[i++]!.replace(/^>\s?/, ''));
      }
      out.push(
        <blockquote key={at()}>{blocks(quoted.join('\n'), at())}</blockquote>,
      );
      continue;
    }
    const kind = BULLET.test(line) ? BULLET : NUMBERED.test(line) ? NUMBERED : null;
    if (kind) {
      const items: string[] = [];
      while (i < lines.length && lines[i]!.trim() !== '') {
        const item = kind.exec(lines[i]!);
        if (item) items.push(item[1]!);
        else if (items.length) items[items.length - 1] += ' ' + lines[i]!.trim();
        i++;
      }
      const List = kind === BULLET ? 'ul' : 'ol';
      const listKey = at();
      out.push(
        <List key={listKey}>
          {items.map((item, n) => (
            <li key={n}>{inline(item, listKey + '.' + n)}</li>
          ))}
        </List>,
      );
      continue;
    }
    const paragraph: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() !== '' &&
      !/^(?:#{1,6}\s|>|\s*[-*+]\s|\s*\d+[.)]\s)/.test(lines[i]!) &&
      !lines[i]!.trimStart().startsWith(FENCE)
    ) {
      paragraph.push(lines[i++]!.trim());
    }
    out.push(<p key={at()}>{inline(paragraph.join(' '), at())}</p>);
  }
  return out;
}

/**
 * A record's body, drawn as headings, paragraphs, lists, quotes, code,
 * links and images. Style what it draws from className, with Tailwind's
 * descendant variants: "[&_h2]:text-2xl [&_p]:mt-4 [&_a]:underline".
 */
export function Markdown({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  return <div className={className}>{blocks(source, 'md')}</div>;
}
`;

/** Whether `path` is the one Markdown file Vibld writes. */
export function isMarkdownPath(path: string): boolean {
  return path === MARKDOWN_PATH;
}

/** Whether the project's own files import the Markdown file. */
export function importsMarkdown(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isMarkdownPath(file.path) &&
      /\.(tsx|ts|jsx|js)$/.test(file.path) &&
      importSpecifiers(file.content).some((specifier) =>
        /(?:^|\/)lib\/markdown(?:\.tsx?)?$/.test(
          importTarget(file.path, specifier),
        ),
      ),
  );
}

/** The Markdown file, when a file of the project imports it. */
export function markdownFiles(files: readonly ProjectFile[]): ProjectFile[] {
  return importsMarkdown(files)
    ? [{ path: MARKDOWN_PATH, content: MARKDOWN_SOURCE }]
    : [];
}

/**
 * `files` with the Markdown file added when a file imports it and the
 * project lacks it: for an edit (D241), which writes a collection's module
 * that imports it but runs no scaffold. One already there is left as it is.
 */
export function withMarkdownFile(files: readonly ProjectFile[]): ProjectFile[] {
  return files.some((file) => isMarkdownPath(file.path))
    ? [...files]
    : [...files, ...markdownFiles(files)];
}

/**
 * Why the project's own Markdown file cannot serve its collections, or
 * null: a collection's module imports `readRecords` from it, and a file of
 * the project's own at that path, kept by `withMarkdownFile`, may not have
 * it. For an edit, which runs no type check to find the broken import.
 */
export function markdownFileProblem(
  files: readonly ProjectFile[],
): string | null {
  const own = files.find((file) => isMarkdownPath(file.path));
  if (
    !own ||
    /\bexport\s+function\s+readRecords\b/.test(own.content) ||
    !files.some((file) => file.content.startsWith(COLLECTION_INDEX_MARK))
  ) {
    return null;
  }
  return `${MARKDOWN_PATH} has no readRecords, which a Markdown collection's module imports. Rename the project's own ${MARKDOWN_PATH}, or keep the collection's records in a .json file.`;
}
