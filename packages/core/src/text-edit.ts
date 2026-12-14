/**
 * Edit text in the preview without a model run (D209).
 *
 * The page reports the text an element showed and the text somebody typed
 * over it, with the element's description from Select (D188). This finds
 * where that text is written in the project, in the files `locatePick`
 * would look in and in the same order, and writes the new text there,
 * escaped for where it is: JSX text, a JSX attribute, a quoted string or a
 * template literal.
 *
 * It refuses rather than guesses. The old text has to be the whole of one
 * piece of text in the source, once, in the file it is found in first; text
 * put together from markup or `{expressions}`, text written in several
 * places, and a file it cannot read are left for the chat, where the model
 * can see what was meant.
 *
 * Only the characters that changed are rewritten: what the old and new
 * text have in common at either end is left as the source wrote it, line
 * breaks and entities included.
 */

import { namedFiles } from './preview-inspect.ts';
import type { PickedElement } from './preview-inspect.ts';
import type { ProjectFile } from './types.ts';

/** The longest text, before or after, an edit takes. */
export const MAX_EDIT_TEXT = 2000;

export interface TextEdit {
  element: PickedElement;
  before: string;
  after: string;
}

export type TextEditRefusal =
  /** The same text, once whitespace is read the way the page shows it. */
  | 'unchanged'
  /** Nothing typed: removing an element's text is a change for the chat. */
  | 'empty'
  | 'too-long'
  /** Not written anywhere as one piece of text. */
  | 'not-found'
  /** Written as one piece of text more than once. */
  | 'ambiguous'
  /** Put together from text, markup and `{expressions}`. */
  | 'spans-markup'
  /** The new text has a `${` that a template literal would read as code. */
  | 'template-expression'
  /** The file it is in could not be read, or written back, safely. */
  | 'unreadable';

export type TextEditResult =
  { ok: true; file: ProjectFile } | { ok: false; reason: TextEditRefusal };

/** Whitespace as the page shows it: runs read as one space, ends trimmed. */
export function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * The project file with `edit.before` replaced by `edit.after`, or why
 * not. Pure: `files` is not changed.
 */
export function applyTextEdit(
  files: ProjectFile[],
  edit: TextEdit,
): TextEditResult {
  const before = normalizeText(edit.before);
  const after = normalizeText(edit.after);
  if (!before) return refuse('not-found');
  if (!after) return refuse('empty');
  if (before === after) return refuse('unchanged');
  if (before.length > MAX_EDIT_TEXT || after.length > MAX_EDIT_TEXT) {
    return refuse('too-long');
  }

  const sources = files.filter((file) => dialectOf(file.path) !== undefined);
  // The file the dev server's stack names, then the files defining the
  // components the element sits in: the first of them the text is in is
  // the one it is edited in, and it has to be there once.
  const named = namedFiles(edit.element, sources);
  for (const file of named) {
    const found = occurrences(file, before);
    if (found === null) {
      if (mentions(file.content, before)) return refuse('unreadable');
      continue;
    }
    if (found.length > 1) return refuse('ambiguous');
    if (found.length === 1) return write(file, found[0]!, after);
  }
  // Then anywhere, once across the whole project.
  const hits: { file: ProjectFile; at: Occurrence }[] = [];
  for (const file of sources) {
    if (named.includes(file)) continue;
    const found = occurrences(file, before);
    if (found === null) {
      if (mentions(file.content, before)) return refuse('unreadable');
      continue;
    }
    for (const at of found) hits.push({ file, at });
  }
  if (hits.length > 1) return refuse('ambiguous');
  if (hits.length === 1) return write(hits[0]!.file, hits[0]!.at, after);
  return refuse(
    sources.some((file) => spansMarkup(file.content, before))
      ? 'spans-markup'
      : 'not-found',
  );
}

function refuse(reason: TextEditRefusal): TextEditResult {
  return { ok: false, reason };
}

type Dialect = 'ts' | 'jsx';

/** Script it can read: JSX in .tsx, .jsx and .js, none in .ts. */
function dialectOf(path: string): Dialect | undefined {
  if (/\.(?:tsx|jsx|js|mjs)$/.test(path)) return 'jsx';
  if (/\.(?:ts|mts)$/.test(path)) return 'ts';
  return undefined;
}

// Finding the text ----------------------------------------------------------

type RegionKind =
  | 'jsx-text'
  | 'jsx-attribute'
  | 'string'
  | 'template'
  /** An attribute's value that is never shown as text. */
  | 'markup';

/** JSX attributes whose values are not text on the page. */
const NOT_TEXT =
  /^(?:className|class|id|key|ref|href|src|srcSet|to|type|name|rel|target|role|htmlFor|style|method|action|variant|size|as|loading|decoding|width|height|lang|dir|(?:data|aria)-[\w-]+)$/;

/** One piece of literal text in a script: its raw source, between quotes or tags. */
interface TextRegion {
  kind: RegionKind;
  start: number;
  end: number;
  /** The quote a string or JSX attribute is written between. */
  quote?: string;
}

/**
 * A region's text as the page shows it, with where each of its characters
 * came from in the source: `from[k]` to `to[k]` for character `k`, which
 * is a whole escape or entity, or a whole run of whitespace.
 */
interface Shown {
  text: string;
  from: number[];
  to: number[];
}

interface Occurrence {
  /** Its index among the file's regions. */
  index: number;
  region: TextRegion;
  shown: Shown;
}

/** Where `text` is the whole of one region; null for a file it cannot read. */
function occurrences(file: ProjectFile, text: string): Occurrence[] | null {
  const dialect = dialectOf(file.path);
  // Cheap first: nothing to read in a file that cannot contain it. Every
  // character but whitespace survives in the source as itself or as an
  // escape, so a file without a run of the text's letters is passed by.
  const word = /[A-Za-z0-9]{3,}/.exec(text)?.[0];
  if (word && !file.content.includes(word)) return [];
  const regions = dialect ? textRegions(file.content, dialect) : null;
  if (!regions) return null;
  const found: Occurrence[] = [];
  regions.forEach((region, index) => {
    if (region.kind === 'markup') return;
    const shown = shownText(file.content, region);
    if (shown.text === text) found.push({ index, region, shown });
  });
  return found;
}

/**
 * The text's words in order, with only whitespace, tags and `{...}` between
 * them: a loose look for it, for a file that cannot be read properly and
 * for text put together from markup.
 */
function loosely(content: string, text: string): string[] {
  const words = text.split(' ').map(escapeRegExp);
  const gap = '(?:\\s|&nbsp;|<[^<>]{0,300}>|\\{[^{}]{0,300}\\})+';
  const pattern = new RegExp(words.join(gap), 'g');
  return content.match(pattern) ?? [];
}

function mentions(content: string, text: string): boolean {
  return loosely(content, text).length > 0;
}

function spansMarkup(content: string, text: string): boolean {
  if (!text.includes(' ')) return false;
  return loosely(content, text).some((match) => /[<{]/.test(match));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

class Unreadable extends Error {}

const KEYWORDS = new Set([
  'return',
  'typeof',
  'instanceof',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'throw',
  'case',
  'do',
  'else',
  'yield',
  'await',
  'extends',
]);

/**
 * Every piece of literal text in a script, from a small scanner of its own:
 * comments, strings, template literals, regular expressions and JSX, enough
 * to know which of them a character is in. Null when the script does not
 * scan cleanly (an unclosed string, a tag it cannot follow), which is
 * refused rather than guessed at.
 *
 * A `<` opens JSX, and a `/` a regular expression, where an expression may
 * start: after an operator, an opening bracket or a keyword such as
 * `return`, and not after a name, a number or a closing bracket.
 */
function textRegions(code: string, dialect: Dialect): TextRegion[] | null {
  const regions: TextRegion[] = [];
  let i = 0;
  const fail = (): never => {
    throw new Unreadable();
  };

  // Code up to an unmatched `}` (a template's `${`, a JSX `{`), or to the
  // end of the file when `nested` is false.
  function script(nested: boolean): void {
    let depth = 0;
    // Whether the last token ends an expression.
    let value = false;
    while (i < code.length) {
      const c = code[i]!;
      const next = code[i + 1] ?? '';
      if (/\s/.test(c)) {
        i += 1;
      } else if (c === '/' && next === '/') {
        const end = code.indexOf('\n', i);
        i = end === -1 ? code.length : end;
      } else if (c === '/' && next === '*') {
        const end = code.indexOf('*/', i + 2);
        if (end === -1) fail();
        i = end + 2;
      } else if (c === '"' || c === "'") {
        string(c);
        value = true;
      } else if (c === '`') {
        template();
        value = true;
      } else if (c === '/') {
        if (value) {
          i += 1;
          value = false;
        } else {
          regex();
          value = true;
        }
      } else if (
        c === '<' &&
        dialect === 'jsx' &&
        !value &&
        /[A-Za-z_$>]/.test(next)
      ) {
        element();
        value = true;
      } else if (c === '{' || c === '(' || c === '[') {
        if (c === '{') depth += 1;
        i += 1;
        value = false;
      } else if (c === '}') {
        if (depth === 0) {
          if (nested) return;
          fail();
        }
        depth -= 1;
        i += 1;
        value = false;
      } else if (c === ')' || c === ']') {
        i += 1;
        value = true;
      } else if (/[\w$]/.test(c) || c.charCodeAt(0) > 127) {
        const start = i;
        while (
          i < code.length &&
          (/[\w$]/.test(code[i]!) || code.charCodeAt(i) > 127)
        ) {
          i += 1;
        }
        value = !KEYWORDS.has(code.slice(start, i));
      } else {
        i += 1;
        value = false;
      }
    }
    if (nested) fail();
  }

  function string(quote: string): void {
    const start = (i += 1);
    for (;;) {
      const c = code[i];
      if (c === undefined || c === '\n') fail();
      if (c === '\\') {
        i += code[i + 1] === '\r' && code[i + 2] === '\n' ? 3 : 2;
        continue;
      }
      if (c === quote) break;
      i += 1;
    }
    regions.push({ kind: 'string', start, end: i, quote });
    i += 1;
  }

  function template(): void {
    let start = (i += 1);
    for (;;) {
      const c = code[i];
      if (c === undefined) fail();
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === '`') {
        regions.push({ kind: 'template', start, end: i });
        i += 1;
        return;
      }
      if (c === '$' && code[i + 1] === '{') {
        regions.push({ kind: 'template', start, end: i });
        i += 2;
        script(true);
        i += 1;
        start = i;
        continue;
      }
      i += 1;
    }
  }

  function regex(): void {
    i += 1;
    let inClass = false;
    for (;;) {
      const c = code[i];
      if (c === undefined || c === '\n') fail();
      i += 1;
      if (c === '\\') i += 1;
      else if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) break;
    }
    while (/[a-z]/i.test(code[i] ?? '')) i += 1;
  }

  function skipSpace(): void {
    for (;;) {
      if (/\s/.test(code[i] ?? '')) i += 1;
      else if (code.startsWith('//', i)) {
        const end = code.indexOf('\n', i);
        i = end === -1 ? code.length : end;
      } else if (code.startsWith('/*', i)) {
        const end = code.indexOf('*/', i + 2);
        if (end === -1) fail();
        i = end + 2;
      } else return;
    }
  }

  // A JSX element from its `<`, through its closing tag.
  function element(): void {
    i += 1;
    if (code[i] === '>') {
      i += 1;
      children();
      return;
    }
    const name = /^[A-Za-z_$][\w$.:-]*/.exec(code.slice(i, i + 200));
    if (!name) fail();
    i += name![0].length;
    for (;;) {
      skipSpace();
      const c = code[i];
      if (c === undefined) fail();
      if (c === '/' && code[i + 1] === '>') {
        i += 2;
        return;
      }
      if (c === '>') {
        i += 1;
        children();
        return;
      }
      if (c === '{') {
        i += 1;
        script(true);
        i += 1;
        continue;
      }
      const attribute = /^[A-Za-z_$][\w$:.-]*/.exec(code.slice(i, i + 200));
      if (!attribute) fail();
      i += attribute![0].length;
      // An attribute no page shows as text (a class, a link, an id) is
      // still read past, and never taken for the text.
      const shown = !NOT_TEXT.test(attribute![0]);
      skipSpace();
      if (code[i] !== '=') continue;
      i += 1;
      skipSpace();
      const v = code[i];
      if (v === '"' || v === "'") {
        const start = i + 1;
        const end = code.indexOf(v, start);
        if (end === -1) fail();
        regions.push({
          kind: shown ? 'jsx-attribute' : 'markup',
          start,
          end,
          quote: v,
        });
        i = end + 1;
      } else if (v === '{') {
        i += 1;
        script(true);
        i += 1;
      } else if (v === '<') {
        element();
      } else {
        fail();
      }
    }
  }

  // An element's children, through its closing tag.
  function children(): void {
    let start = i;
    const text = () => {
      if (i > start) regions.push({ kind: 'jsx-text', start, end: i });
    };
    for (;;) {
      const c = code[i];
      if (c === undefined) fail();
      if (c === '{') {
        text();
        i += 1;
        script(true);
        i += 1;
        start = i;
      } else if (c === '<') {
        text();
        if (code[i + 1] === '/') {
          const end = code.indexOf('>', i);
          if (end === -1) fail();
          i = end + 1;
          return;
        }
        element();
        start = i;
      } else {
        i += 1;
      }
    }
  }

  try {
    script(false);
    return regions;
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}

/** The named entities JSX text is usually written with. */
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  ndash: '–',
  mdash: String.fromCharCode(0x2014),
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  bull: '•',
  times: '×',
  rarr: '→',
  larr: '←',
  deg: '°',
  euro: '€',
  pound: '£',
};

const ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  b: '\b',
  f: '\f',
  v: '\v',
  '0': '\0',
};

/** A region's characters, each with the source it was written as. */
function decoded(code: string, region: TextRegion): Shown {
  const out: Shown = { text: '', from: [], to: [] };
  const push = (text: string, from: number, to: number) => {
    for (const unit of text.split('')) {
      out.text += unit;
      out.from.push(from);
      out.to.push(to);
    }
  };
  const jsx = region.kind !== 'string' && region.kind !== 'template';
  let i = region.start;
  while (i < region.end) {
    const c = code[i]!;
    if (jsx && c === '&') {
      const entity =
        /^&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z][a-z0-9]{1,31}));/i.exec(
          code.slice(i, Math.min(region.end, i + 40)),
        );
      const point = entity?.[1]
        ? Number(entity[1])
        : entity?.[2]
          ? parseInt(entity[2], 16)
          : undefined;
      const named = entity?.[3] ? ENTITIES[entity[3]] : undefined;
      if (
        entity &&
        (named !== undefined || (point !== undefined && point <= 0x10ffff))
      ) {
        push(named ?? String.fromCodePoint(point!), i, i + entity[0].length);
        i += entity[0].length;
        continue;
      }
    }
    if (!jsx && c === '\\') {
      const next = code[i + 1] ?? '';
      if (next === '\n' || next === '\r') {
        // A line continuation, which is no character at all.
        i += code[i + 2] === '\n' && next === '\r' ? 3 : 2;
        continue;
      }
      const unicode = /^\\u(?:\{([0-9a-f]{1,6})\}|([0-9a-f]{4}))/i.exec(
        code.slice(i, i + 12),
      );
      const hex = /^\\x([0-9a-f]{2})/i.exec(code.slice(i, i + 4));
      if (unicode) {
        push(
          String.fromCodePoint(parseInt(unicode[1] ?? unicode[2]!, 16)),
          i,
          i + unicode[0].length,
        );
        i += unicode[0].length;
      } else if (hex) {
        push(String.fromCharCode(parseInt(hex[1]!, 16)), i, i + 4);
        i += 4;
      } else {
        push(ESCAPES[next] ?? next, i, i + 2);
        i += 2;
      }
      continue;
    }
    push(c, i, i + 1);
    i += 1;
  }
  return out;
}

/** A region's text as the page shows it: `normalizeText`, with its sources. */
function shownText(code: string, region: TextRegion): Shown {
  const raw = decoded(code, region);
  const out: Shown = { text: '', from: [], to: [] };
  let k = 0;
  while (k < raw.text.length) {
    if (/\s/.test(raw.text[k]!)) {
      const first = k;
      while (k < raw.text.length && /\s/.test(raw.text[k]!)) k += 1;
      out.text += ' ';
      out.from.push(raw.from[first]!);
      out.to.push(raw.to[k - 1]!);
    } else {
      out.text += raw.text[k];
      out.from.push(raw.from[k]!);
      out.to.push(raw.to[k]!);
      k += 1;
    }
  }
  let start = 0;
  let end = out.text.length;
  while (start < end && out.text[start] === ' ') start += 1;
  while (end > start && out.text[end - 1] === ' ') end -= 1;
  return {
    text: out.text.slice(start, end),
    from: out.from.slice(start, end),
    to: out.to.slice(start, end),
  };
}

// Writing it back -----------------------------------------------------------

function write(
  file: ProjectFile,
  at: Occurrence,
  after: string,
): TextEditResult {
  const before = at.shown.text;
  // Only what changed: the longest common start, then the longest common
  // end of what is left.
  let p = 0;
  while (p < before.length && p < after.length && before[p] === after[p]) {
    p += 1;
  }
  let q = 0;
  while (
    q < before.length - p &&
    q < after.length - p &&
    before[before.length - 1 - q] === after[after.length - 1 - q]
  ) {
    q += 1;
  }
  const start = p === 0 ? at.shown.from[0]! : at.shown.to[p - 1]!;
  const end =
    q === 0
      ? at.shown.to[before.length - 1]!
      : at.shown.from[before.length - q]!;
  const middle = after.slice(p, after.length - q);
  const code = file.content;
  const escaped = escapeFor(at.region, middle, code, start, end);
  if (escaped === null) return refuse('template-expression');
  const content = code.slice(0, start) + escaped + code.slice(end);

  // Read back: the file still scans into the same pieces, and the edited
  // one now shows exactly the new text. A slip in the escaping is caught
  // here instead of being written into the project.
  const dialect = dialectOf(file.path)!;
  const was = textRegions(code, dialect);
  const now = textRegions(content, dialect);
  const region = now?.[at.index];
  if (
    !was ||
    !now ||
    !region ||
    now.length !== was.length ||
    region.kind !== at.region.kind ||
    shownText(content, region).text !== after
  ) {
    return refuse('unreadable');
  }
  return { ok: true, file: { path: file.path, content } };
}

// The line and paragraph separators, which end a line in a string literal
// to some readers. Built from their code points so no tool rewrites them
// into the characters themselves.
const SEPARATORS = new RegExp(
  `[${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`,
  'g',
);

/**
 * `text` as it has to be written where it goes. Null for a template
 * literal that would be left holding a `${`.
 */
function escapeFor(
  region: TextRegion,
  text: string,
  code: string,
  start: number,
  end: number,
): string | null {
  const rest = code.slice(end, end + 40);
  // An `&` reads as one only where it would not start an entity.
  const ampersands = (value: string) =>
    value.replace(/&/g, (amp, offset: number) =>
      /^&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i.test(value.slice(offset) + rest)
        ? '&amp;'
        : amp,
    );
  switch (region.kind) {
    case 'jsx-text':
      // Numeric entities rather than `{'{'}`, so the text stays one piece
      // of JSX text.
      return ampersands(text)
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\{/g, '&#123;')
        .replace(/\}/g, '&#125;');
    case 'jsx-attribute':
    case 'markup':
      // No backslash escapes in a JSX attribute: its quote is an entity.
      return ampersands(text).replace(
        new RegExp(region.quote!, 'g'),
        region.quote === '"' ? '&quot;' : '&apos;',
      );
    case 'string':
      return text
        .replace(/\\/g, '\\\\')
        .replace(new RegExp(region.quote!, 'g'), `\\${region.quote}`)
        .replace(/\n/g, '\\n')
        .replace(/\r/g, '\\r')
        .replace(SEPARATORS, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
    case 'template': {
      if (
        text.includes('${') ||
        (text.startsWith('{') && code[start - 1] === '$') ||
        (text.endsWith('$') && code[end] === '{')
      ) {
        return null;
      }
      return text.replace(/\\/g, '\\\\').replace(/`/g, '\\`');
    }
  }
}
