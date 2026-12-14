/**
 * Markdown records for a content collection (D211, D241).
 *
 * A collection's records can be Markdown files instead of one JSON list:
 * `src/content/posts/spring-menu.md`, one file per record, its slug the
 * file's name. The fields sit in front matter between two `---` lines, one
 * `key: value` a line, and the rest of the file is the record's `body`.
 *
 * A value is read as JSON when it is JSON (`"text"`, `3`, `true`,
 * `["a", "b"]`) and as plain text otherwise (`title: Spring menu`), which
 * is the part of YAML a person writes by hand. A value is always written
 * back as JSON, which YAML reads the same way. Anything else in front
 * matter (a nested block, a `- item` list) is refused rather than guessed
 * at.
 */

/** The fields of a Markdown record and its body, or why it cannot be read. */
export type MarkdownRecordResult =
  | { ok: true; data: Record<string, unknown>; body: string }
  | { ok: false; error: string };

const KEY_LINE = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/;

/** Whether `key` can name a field in front matter: a letter or _, then
 * letters, digits, _ or -. */
export function isFrontMatterKey(key: string): boolean {
  return /^[A-Za-z_][\w-]*$/.test(key);
}

function frontValue(raw: string): unknown {
  const text = raw.trim();
  if (text === '') return '';
  try {
    return JSON.parse(text);
  } catch {
    // `'quoted'`, as YAML writes a string with a colon in it.
    const single = /^'(.*)'$/.exec(text);
    return single ? single[1]!.replace(/''/g, "'") : text;
  }
}

/** Reads a Markdown record: its front matter and its body. */
export function parseMarkdownRecord(source: string): MarkdownRecordResult {
  const text = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (!text.startsWith('---\n')) {
    return { ok: true, data: {}, body: text.replace(/^\n+/, '') };
  }
  const end = text.indexOf('\n---', 3);
  if (end < 0 || !/^\n---(?:\n|$)/.test(text.slice(end))) {
    return { ok: false, error: 'its front matter has no closing --- line.' };
  }
  const data: Record<string, unknown> = {};
  const lines = text.slice(4, end).split('\n');
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const match = KEY_LINE.exec(line);
    if (!match) {
      return {
        ok: false,
        error: `front matter line ${index + 2} is not "key: value".`,
      };
    }
    const key = match[1]!;
    if (Object.hasOwn(data, key)) {
      return { ok: false, error: `front matter names "${key}" twice.` };
    }
    data[key] = frontValue(match[2]!);
  }
  const body = text.slice(end + 4).replace(/^\n+/, '');
  return { ok: true, data, body };
}

/**
 * A record as its Markdown file: every field but `slug` (the file's name)
 * and `body` in front matter, as JSON, then the body.
 */
export function formatMarkdownRecord(record: Record<string, unknown>): string {
  const lines = Object.entries(record)
    .filter(
      ([key, value]) => key !== 'slug' && key !== 'body' && value !== undefined,
    )
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  // Only the blank lines around the body go: an indented code block at its
  // start keeps its indent.
  const body =
    typeof record.body === 'string'
      ? record.body.replace(/^(?:[ \t]*\n)+/, '').trimEnd()
      : '';
  return `---\n${lines.join('\n')}${lines.length ? '\n' : ''}---\n\n${body}\n`;
}
