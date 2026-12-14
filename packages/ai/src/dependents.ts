import { parse } from '@babel/parser';

import {
  aliasRest,
  normalizePath,
  projectAliases,
  resolveModule,
  type Alias,
} from './design-checks.ts';
import { dialectOf } from './script-syntax.ts';

/**
 * What depends on a file, in a generated project (D217).
 *
 * Tessryx's pitch is that generated code cannot answer "what would this
 * change break". For a Vite and React project it mostly can: every import
 * names its module, and React Router names the component behind each
 * route. This reads both, statically, from the project's own files, and
 * says plainly where it cannot follow a reference (an import built from a
 * variable, a glob), rather than implying the list is complete.
 *
 * Text only, like the design checks it borrows its resolver from: no
 * compiler, so it runs anywhere a project's files are, in the Worker for
 * the MCP tool as much as in a build.
 */

export interface ImportEdge {
  /** The importing file. */
  from: string;
  /** The project file imported. */
  to: string;
  /** What `from` takes from it: names, `default`, `*` or nothing. */
  names: string[];
  kind: 'static' | 'dynamic' | 'reexport' | 'side-effect';
  line: number;
}

export interface UnfollowedReference {
  path: string;
  line: number;
  /** The statement, trimmed, as it reads in the file. */
  text: string;
  reason: string;
}

export interface ImportGraph {
  edges: ImportEdge[];
  /** References the graph could not follow to a file. */
  unfollowed: UnfollowedReference[];
  /** Routes, and the file whose component each one renders. */
  routes: { path: string; file: string; definedIn: string }[];
}

// As the design checks read script (script-syntax.ts).
const PLUGINS = {
  ts: ['typescript', 'decorators-legacy'],
  tsx: ['typescript', 'jsx', 'decorators-legacy'],
  js: ['jsx', 'decorators-legacy'],
} as const;

const SCRIPT = /\.(tsx|jsx|ts|js|mjs|cjs|mts|cts)$/i;
const STYLE = /\.(css|scss|sass|less)$/i;
const HTML = /\.html?$/i;
/** A raw-text element, whose body holds no tags: its opening tag and body. */
const RAW_TEXT =
  /(<(script|style|textarea|title)\b(?:[^>"']|"[^"]*"|'[^']*')*>)([\s\S]*?)(<\/\2\s*>)/gi;
// Any element: the preview serves what `src`, `href`, `poster` or `srcset`
// names on any of them (`<iframe src>`, `<use href>`).
// A `>` inside a quoted value (`alt="1 > 0"`) does not end the tag.
const HTML_TAG = /<([a-zA-Z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const HTML_RESOURCE = /^(?:src|href|poster|srcset)$/i;
/** One attribute in a tag: `src="/a.js"`, or unquoted, `src=/a.js`. */
const HTML_ATTRIBUTE = /\s([\w-]+)\s*=\s*(?:(['"])([^'"]*)\2|([^\s'"=<>`]+))/g;

/** `import ... from 'x'`, `import 'x'`, `export ... from 'x'`. */
const STATIC_IMPORT =
  /(?:^|[\n;])\s*import\s+(type\s+)?(?:([\w$*{}\s,]+?)\s+from\s+)?(['"])([^'"\n]+)\3/g;
const RE_EXPORT =
  /(?:^|[\n;])\s*export\s+(?:type\s+)?(\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s+(['"])([^'"\n]+)\2/g;
/** `import('x')`, and `import(` followed by anything else. */
const DYNAMIC_IMPORT = /\bimport\s*\(\s*([^)]*?)\s*\)/g;
const GLOB = /\bimport\.meta\.glob(?:Eager)?\s*\(/g;
const URL_ASSET =
  /\bnew\s+URL\s*\(\s*(['"])([^'"\n]+)\1\s*,\s*import\.meta\.url/g;
const URL_RUN_TIME = /\bnew\s+URL\s*\(\s*([^,()]+?)\s*,\s*import\.meta\.url/g;
/**
 * `@import 'x'`, `@import url('x')` and `@import url(x)`, after any Less
 * options: `@import (reference) 'x'`.
 */
const CSS_IMPORT =
  /@import\s+(?:\([^)]*\)\s*)?(?:url\(\s*(?:(['"])([^'"\n]+)\1|([^'"()\s]+))\s*\)|(['"])([^'"\n]+)\4)/g;
/** `@import @theme;`, after any Less options: a variable holding the path. */
const STYLE_VARIABLE_IMPORT = /@import\s+(?:\([^)]*\)\s*)?@[\w-]+/g;
/** An asset a sheet loads: `url('../fonts/a.woff2')`, `url(/hero.jpg)`. */
const CSS_URL = /\burl\(\s*(?:(['"])([^'"\n]+)\1|([^'"()\s]+))\s*\)/g;
/** Sass modules: `@use './tokens'`, `@forward './mixins'`. */
const SASS_MODULE = /@(?:use|forward)\s+(['"])([^'"\n]+)\1/g;
/** `require('x')`, and `require(` followed by anything else. */
const REQUIRE = /\brequire\s*\(\s*([^)]*?)\s*\)/g;

const LAZY =
  /(?:const|let|var)\s+([\w$]+)\s*=\s*(?:React\.)?lazy\s*\(\s*\(\s*\)\s*=>\s*$/;

/**
 * A `new URL(x, import.meta.url)` argument as a path: it is relative to the
 * module, so `images/a.png` is `./images/a.png`.
 */
function urlRelative(specifier: string): string {
  return /^(?:\.{1,2}\/|\/|[a-z][\w+.-]*:)/i.test(specifier)
    ? specifier
    : `./${specifier}`;
}

/**
 * The line of each index into `content`, from its line starts read once:
 * a file with thousands of references is not rescanned for each.
 */
function lineFinder(content: string): (index: number) => number {
  const starts = [0];
  for (
    let i = content.indexOf('\n');
    i !== -1;
    i = content.indexOf('\n', i + 1)
  )
    starts.push(i + 1);
  return (index) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (starts[mid]! <= index) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  };
}

function statementAt(content: string, index: number): string {
  const end = content.indexOf('\n', index);
  return content
    .slice(index, end === -1 ? undefined : end)
    .trim()
    .slice(0, 200);
}

/** The names an import clause binds: `a, { b, c as d }, * as e`. */
function importedNames(clause: string | undefined): string[] {
  if (!clause) return [];
  const names: string[] = [];
  const braces = /\{([^}]*)\}/.exec(clause);
  const outside = clause.replace(/\{[^}]*\}/, '').trim();
  for (const part of outside.split(',')) {
    const name = part.trim();
    if (name === '') continue;
    names.push(name.startsWith('*') ? '*' : 'default');
  }
  for (const part of braces?.[1]?.split(',') ?? []) {
    const name = part
      .trim()
      .replace(/^type\s+/, '')
      .split(/\s+as\s+/)[0]!
      .trim();
    if (name !== '') names.push(name);
  }
  return names;
}

/** The local names an import clause binds, for matching routes. */
function localBindings(clause: string): string[] {
  const local: string[] = [];
  const braces = /\{([^}]*)\}/.exec(clause);
  const outside = clause.replace(/\{[^}]*\}/, '');
  for (const part of outside.split(',')) {
    const match = /(?:\*\s+as\s+)?([\w$]+)\s*$/.exec(part.trim());
    if (match) local.push(match[1]!);
  }
  for (const part of braces?.[1]?.split(',') ?? []) {
    const pieces = part.trim().split(/\s+as\s+/);
    const name = (pieces[1] ?? pieces[0] ?? '').replace(/^type\s+/, '').trim();
    if (name !== '') local.push(name);
  }
  return local;
}

function withoutQuery(specifier: string): string {
  return specifier.replace(/[?#].*$/, '');
}

/** Whether a specifier names a project file rather than a package. */
function local(specifier: string, aliases: Alias[]): boolean {
  return (
    /^\.{1,2}\//.test(specifier) ||
    // `//fonts.example.com/theme.css` is another host's.
    (specifier.startsWith('/') && !specifier.startsWith('//')) ||
    aliases.some((alias) => aliasRest(alias, specifier) !== undefined)
  );
}

/** One reference a file makes to a module, wherever it was read from. */
interface Reference {
  /** Where the statement starts, in the file as written. */
  at: number;
  /** The module named, or none when it is chosen at run time or a glob. */
  specifier?: string;
  names: string[];
  kind: ImportEdge['kind'];
  /** The names it binds in the importing file, for matching routes. */
  locals: string[];
  /** Why it cannot be followed, when there is no specifier. */
  reason?: string;
  /**
   * A URL that may name a page rather than a file (`<link href="/">`): an
   * edge when it names a file, and nothing otherwise.
   */
  optional?: boolean;
  /** A URL a page names: the file at that path, with no extension guessed. */
  exact?: boolean;
}

/** The files a `srcset` names: `a.png 1x, b.png 2x`. */
function srcSetFiles(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim().split(/\s+/)[0] ?? '')
    .filter((file) => file !== '');
}

/**
 * The files a page loads with `<script src>`, `<link href>`, `<iframe src>`
 * and the like: a path that names a file as written, as the preview reads
 * it.
 */
function htmlReferences(code: string): Reference[] {
  const found: Reference[] = [];
  for (const tag of code.matchAll(HTML_TAG)) {
    for (const attribute of tag[2]!.matchAll(HTML_ATTRIBUTE)) {
      const name = attribute[1]!;
      if (!HTML_RESOURCE.test(name)) continue;
      const value = (attribute[3] ?? attribute[4]!).trim();
      const files = /^srcset$/i.test(name) ? srcSetFiles(value) : [value];
      for (const file of files) {
        if (file === '' || file.startsWith('#')) continue;
        found.push({
          at: tag.index!,
          specifier: urlRelative(file),
          names: [],
          kind: 'side-effect',
          locals: [],
          optional: true,
          exact: true,
        });
      }
    }
  }
  return found;
}

/**
 * `page` with each raw-text body blanked at its own length, but for the
 * bodies `keep` picks; `tags` keeps the markup around them too.
 */
function rawTextBodies(
  page: string,
  keep: (tag: string, open: string) => boolean,
  tags = false,
): string {
  const out = tags ? page.split('') : page.replace(/[^\n]/g, ' ').split('');
  for (const match of page.matchAll(RAW_TEXT)) {
    const [, open, tag, body] = match as unknown as string[];
    const start = match.index! + open!.length;
    const kept = keep(tag!.toLowerCase(), open!);
    for (let at = start; at < start + body!.length; at += 1) {
      if (page[at] === '\n' || page[at] === '\r') continue;
      out[at] = kept ? page[at]! : ' ';
    }
  }
  return out.join('');
}

/**
 * What a page's inline `<script>` and `<style>` bodies load: an inline
 * module's imports (the preview bundles it) and a style block's
 * `@import` and `url(...)`.
 */
function inlineReferences(page: string): Reference[] {
  const scripts = rawTextBodies(
    page,
    (tag, open) =>
      tag === 'script' &&
      !/\ssrc\s*=/i.test(open) &&
      (!/\stype\s*=/i.test(open) ||
        /\stype\s*=\s*['"]?(?:module|text\/javascript)\b/i.test(open)),
  );
  const found: Reference[] = /\S/.test(scripts)
    ? (parsedScript({ path: 'inline.js', content: scripts })?.references ??
      textReferences(scripts))
    : [];
  // Comments blanked, and text in a string (`content: "url(x)"`) no load.
  const bodies = rawTextBodies(page, (tag) => tag === 'style');
  const lexical = lexicalRanges(bodies, false);
  const styles = blanked(bodies, lexical.comments);
  const literal = (at: number) => inside(lexical.strings, at);
  const imports: { start: number; end: number }[] = [];
  for (const match of styles.matchAll(CSS_IMPORT)) {
    if (literal(match.index!)) continue;
    imports.push({ start: match.index!, end: match.index! + match[0].length });
    found.push({
      at: match.index!,
      specifier: urlRelative(match[2] ?? match[3] ?? match[5]!),
      names: [],
      kind: 'side-effect',
      locals: [],
    });
  }
  for (const match of styles.matchAll(CSS_URL)) {
    const at = match.index!;
    const specifier = withoutQuery(match[2] ?? match[3]!).replace(/#.*$/, '');
    if (
      specifier === '' ||
      /^(?:[a-z][\w+.-]*:|\/\/)/i.test(specifier) ||
      literal(at) ||
      imports.some((range) => at >= range.start && at < range.end)
    )
      continue;
    found.push({
      at,
      specifier: urlRelative(specifier),
      names: [],
      kind: 'side-effect',
      locals: [],
      optional: true,
    });
  }
  // `<div style="background-image: url('/hero.png')">`: the preview reads
  // a `style` attribute's `url(...)` as it does a style block's.
  const markup = rawTextBodies(page, () => false, true);
  for (const tag of markup.matchAll(STYLE_ATTRIBUTE)) {
    const value = tag[1] ?? tag[2] ?? '';
    const start = tag.index! + tag[0].length - value.length - 1;
    for (const match of value.matchAll(CSS_URL)) {
      const specifier = withoutQuery(match[2] ?? match[3]!).replace(/#.*$/, '');
      if (specifier === '' || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(specifier))
        continue;
      found.push({
        at: start + match.index!,
        specifier: urlRelative(specifier),
        names: [],
        kind: 'side-effect',
        locals: [],
        optional: true,
      });
    }
  }
  return found;
}

const STYLE_ATTRIBUTE =
  /<[a-zA-Z][\w:-]*(?:\s(?:[^>"']|"[^"]*"|'[^']*')*?)?\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

const PREVIEW_EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'];
/**
 * What a name holds where it is used: the value the nearest declaration
 * of it gives (`const kids = [...]`), or nothing for a parameter or a
 * declaration with no value, which shadows any outer one.
 */
type Arrays = (name: string, at: number) => Node | undefined;
const NO_ARRAYS: Arrays = () => undefined;
// Where a `const` or `let` is visible: the block or function around it.
const SCOPES = new Set([
  'Program',
  'BlockStatement',
  'StaticBlock',
  'SwitchStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'ObjectMethod',
  'ClassMethod',
  'ClassPrivateMethod',
]);
const FUNCTION_SCOPES = new Set([
  'Program',
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'ObjectMethod',
  'ClassMethod',
  'ClassPrivateMethod',
  'StaticBlock',
]);
const RUN_TIME = 'the module is chosen at run time';
const RESOURCE_RUN_TIME =
  'the root-relative file an element loads is built at run time';
const SPREAD_ELSEWHERE =
  'a route spreads in fields made at run time or in another file: they are not read';
const CHILDREN_ELSEWHERE =
  "a route's children are made at run time or in another file: they are not read under it";
const ROUTES_ELSEWHERE =
  'the router is built from routes made at run time or in another file: a route there that renders no page is not read';
const ROUTER_CALL =
  /^(?:\w+\.)?(?:create(?:Browser|Hash|Memory|Static)Router|createStaticHandler|useRoutes)$/;
const RENDERS = [
  'element',
  'Component',
  'lazy',
  'errorElement',
  'ErrorBoundary',
  'hydrateFallbackElement',
  'HydrateFallback',
];
// What a project module re-exports of the router: everything (`export *`
// from it), and names, each the router's own name for it
// (`export { Route as RouterRoute }` maps `RouterRoute` to `Route`).
// A name the module exports itself (`export { Route } from './wizard'`,
// `export const Route`) is hidden from what `export *` brings in.
type RouterExports = {
  all: boolean;
  names: Map<string, string>;
  hidden: Set<string>;
};
const routerExport = (exports: RouterExports, name: string) =>
  exports.names.get(name) ??
  (exports.all && !exports.hidden.has(name) ? name : undefined);
// `export { Route } from 'react-router-dom'`, `export type { RouteObject }
// from ...`, `export * as RR from ...` and `export * from './router'`: the
// namespace, the names re-exported (none for `*`) and from where.
const ROUTER_RE_EXPORT =
  /\bexport\s*(?:type\s+)?(?:\*(?:\s+as\s+([\w$]+))?|\{([^}]*)\})\s*from\s*['"]([^'"]+)['"]/g;
// What a module exports of its own: `export const Route`, `export { Route }`.
const OWN_EXPORT =
  /\bexport\s+(?:declare\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|abstract\s+class|enum|interface|type)\s+([\w$]+)|\bexport\s*(?:type\s+)?\{([^}]*)\}(?!\s*from\b)/g;
// `import { Route, type RouteObject as R } from '...'`: the names and where.
const NAMED_IMPORT =
  /\bimport\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
// `export default Route;`: a name exported as the default.
const DEFAULT_EXPORT = /\bexport\s+default\s+([\w$]+)\s*(?:;|$)/gm;
// `import R from '...'` and `import R, { x } from '...'`: the default's
// local name and where.
const DEFAULT_IMPORT =
  /\bimport\s+([\w$]+)\s*(?:,\s*(?:\{[^}]*\}|\*\s*as\s+[\w$]+)\s*)?from\s*['"]([^'"]+)['"]/g;
// `import * as RR from '...'`: the namespace and where.
const NAMESPACE_IMPORT =
  /\bimport\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\*\s*as\s+([\w$]+)\s+from\s*['"]([^'"]+)['"]/g;
// The names after the first in `const a = x, b = y;`, read from `from`
// (just past `a`) to the end of the statement: each `, name` outside
// brackets and strings.
function laterDeclarators(
  code: string,
  from: number,
  strings: readonly Range[],
): string[] {
  const names: string[] = [];
  let depth = 0;
  for (let at = from; at < code.length; at++) {
    if (inside(strings, at)) continue;
    const char = code[at]!;
    if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth--;
    else if (depth === 0 && char === ';') break;
    else if (depth === 0 && char === '\n') {
      // A line break ends the statement unless a comma joins the lines.
      if (!/,\s*$/.test(code.slice(from, at)) && !/^\s*,/.test(code.slice(at)))
        break;
    } else if (depth === 0 && char === ',') {
      const name = /^\s*([\w$]+)\s*(?:[=:;,\n]|$)/.exec(code.slice(at + 1));
      if (name) names.push(name[1]!);
    }
    if (depth < 0) break;
  }
  return names;
}
// `export const {` and `export let [`: an exported binding pattern.
const EXPORTED_PATTERN = /\bexport\s+(?:const|let|var)\s*[{[]/g;
// The names the binding pattern `text` starts with binds:
// `{ a, b: c, d = 1, ...e }` binds `a`, `c`, `d` and `e`; `[f, [g]]`
// binds `f` and `g`.
function patternNames(text: string): string[] {
  let depth = 0;
  let end = 0;
  for (; end < text.length; end++) {
    if ('{[('.includes(text[end]!)) depth++;
    else if ('}])'.includes(text[end]!) && --depth === 0) break;
  }
  const object = text[0] === '{';
  const parts: string[] = [];
  let start = 1;
  depth = 0;
  for (let at = 1; at <= end; at++) {
    const char = text[at]!;
    if (at < end && '{[('.includes(char)) depth++;
    else if (at < end && '}])'.includes(char)) depth--;
    if (at < end && (char !== ',' || depth > 0)) continue;
    parts.push(text.slice(start, at).trim());
    start = at + 1;
  }
  return parts.flatMap((part) => {
    let target = part.replace(/^\.\.\./, '');
    // `b: c`: the value side; `a` alone binds `a`.
    if (object) {
      const colon = /^[\w$'"]+\s*:/.exec(target);
      if (colon) target = target.slice(colon[0].length).trim();
    }
    if (/^[{[]/.test(target)) return patternNames(target);
    const name = /^([\w$]+)/.exec(target)?.[1];
    return name ? [name] : [];
  });
}
// `{ a, type B, c as d }`: `[imported, exported]` pairs.
const exportPairs = (list: string) =>
  list
    .split(',')
    .map((each) =>
      each
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/),
    )
    .filter(([imported]) => imported)
    .map(([imported, exported]) => [imported!, exported ?? imported!] as const);
const RELATIVE = 'routes from relative() helpers are not followed';
const A_GLOB = 'a glob pattern: every file it matches may be loaded';
const STYLE_VARIABLE =
  'a stylesheet variable: the path it holds is not followed';

/**
 * `text` with each range blanked at the same length, line ends kept, so an
 * index into it is an index into the file and its line is the file's line.
 */
function blanked(
  text: string,
  ranges: readonly { start: number; end: number }[],
): string {
  const out = text.split('');
  for (const { start, end } of ranges) {
    for (let at = start; at < end; at += 1) {
      if (out[at] !== '\n' && out[at] !== '\r') out[at] = ' ';
    }
  }
  return out.join('');
}

type Range = { start: number; end: number };

/**
 * Block and line comments, and the strings around them, for text the
 * parser cannot read: a stylesheet, or a script too broken to parse.
 */
function lexicalRanges(
  text: string,
  lineComments: boolean,
): { comments: Range[]; strings: Range[] } {
  const ranges: Range[] = [];
  const strings: Range[] = [];
  let quote: string | undefined;
  let opened = 0;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at]!;
    if (quote) {
      if (char === '\\') at += 1;
      else if (char === quote || (char === '\n' && quote !== '`')) {
        quote = undefined;
        strings.push({ start: opened, end: at + 1 });
      }
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      opened = at;
    } else if (char === '/' && text[at + 1] === '*') {
      const end = text.indexOf('*/', at + 2);
      const next = end === -1 ? text.length : end + 2;
      ranges.push({ start: at, end: next });
      at = next - 1;
    } else if (
      lineComments &&
      char === '/' &&
      text[at + 1] === '/' &&
      text[at - 1] !== ':'
    ) {
      const end = text.indexOf('\n', at);
      const next = end === -1 ? text.length : end;
      ranges.push({ start: at, end: next });
      at = next - 1;
    }
  }
  if (quote) strings.push({ start: opened, end: text.length });
  return { comments: ranges, strings };
}

/** The paths a preprocessor would try for `@use`/`@import` of `bare`. */
function sheetCandidates(bare: string, from: string): string[] {
  const slash = bare.lastIndexOf('/');
  const dir = bare.slice(0, slash + 1);
  const base = bare.slice(slash + 1);
  if (/\.(css|scss|sass|less)$/i.test(base)) return [bare, `${dir}_${base}`];
  // The importing sheet's own dialect first: Less imports `./tokens` as
  // `tokens.less` even beside a `tokens.scss`.
  const own = /\.(\w+)$/.exec(from)?.[1]?.toLowerCase() ?? '';
  const order = ['scss', 'sass', 'css', 'less'].sort(
    (a, b) => Number(b === own) - Number(a === own),
  );
  return order.flatMap((ext) => [
    `${dir}${base}.${ext}`,
    `${dir}_${base}.${ext}`,
    `${bare}/_index.${ext}`,
    `${bare}/index.${ext}`,
  ]);
}

/** Whether `at` is inside one of `ranges`, past its opening quote. */
function inside(ranges: readonly Range[], at: number): boolean {
  return ranges.some((range) => at > range.start && at < range.end);
}

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

function isNode(value: unknown): value is Node {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string' &&
    typeof (value as { start?: unknown }).start === 'number'
  );
}

/** A string literal's value, or a template literal's with no `${}`. */
function literalValue(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  if (node.type === 'StringLiteral') return node.value as string;
  if (node.type === 'TemplateLiteral') {
    const quasis = node.quasis as Node[];
    if ((node.expressions as unknown[]).length === 0 && quasis.length === 1) {
      return (quasis[0]!.value as { cooked?: string }).cooked ?? undefined;
    }
  }
  return undefined;
}

function nameOf(node: unknown): string {
  if (!isNode(node)) return '';
  return node.type === 'StringLiteral'
    ? (node.value as string)
    : String(node.name ?? '');
}

/** `import.meta`, as `import.meta.glob` and `import.meta.url` start. */
function isImportMeta(node: unknown): boolean {
  return (
    isNode(node) &&
    node.type === 'MetaProperty' &&
    nameOf(node.meta) === 'import' &&
    nameOf(node.property) === 'meta'
  );
}

/** `import(x)`, in either of the shapes the parser gives it. */
function dynamicSource(node: Node): Node | undefined {
  if (node.type === 'ImportExpression') return node.source as Node;
  if (
    node.type === 'CallExpression' &&
    isNode(node.callee) &&
    node.callee.type === 'Import'
  ) {
    return (node.arguments as Node[])[0];
  }
  return undefined;
}

/**
 * A script's references, read by the parser: an import is a statement or
 * an `import()` call, never text that reads like one in a string, a
 * template literal or JSX (a code sample a page shows). `undefined` when
 * the script does not parse.
 */
function parsedScript(
  file: { path: string; content: string },
  // A project module that re-exports the router
  // (`export { Route } from 'react-router-dom'`), by the specifier this
  // file imports it under: what it exports of the router, by name.
  routerBarrel: (specifier: string) => RouterExports | undefined = () =>
    undefined,
):
  | {
      references: Reference[];
      comments: { start: number; end: number }[];
      routes: RouteDeclaration[];
      declared: Set<string>;
      /** A route config (`@react-router/dev/routes`): `root` wraps it all. */
      framework: boolean;
    }
  | undefined {
  let parsed: { program: unknown; comments?: unknown[] };
  try {
    parsed = parse(file.content, {
      sourceType: 'unambiguous',
      errorRecovery: true,
      allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true,
      allowImportExportEverywhere: true,
      allowUndeclaredExports: true,
      plugins: [...PLUGINS[dialectOf(file.path) ?? 'ts']],
    }) as unknown as typeof parsed;
  } catch {
    return undefined;
  }
  const found: Reference[] = [];
  const routes: RouteDeclaration[] = [];
  const nested = new Set<Node>();
  const declared = new Set<string>();
  const lazy = new Map<Node, string>();
  // React Router's route config (`app/routes.ts`): `index('routes/home.tsx')`,
  // `route('pricing', 'routes/pricing.tsx')`, `layout(...)`, `prefix(...)`,
  // by the names this file imports them under.
  const helpers = new Map<string, string>();
  // Its `relative`, whose scoped helpers are not followed.
  const relatives = new Set<string>();
  // `Route`, whatever this file renames it to (`Route as RouterRoute`), and
  // `RR.Route` through a namespace import of the router.
  const routeNames = new Set(['Route']);
  // A bare `Route` this file binds to something else (`import { Route }
  // from './Wizard'`, `function Route()`) is not the router's.
  // `RouteObject` as this file imports it from the router: a type of the
  // project's own by that name is not the router's.
  const routeTypes = new Set<string>();
  const routerCalls = new Set<string>();
  // `RR` in `import * as RR from 'react-router-dom'`: `RR.createBrowserRouter`.
  const routerNamespaces = new Set<string>();
  // `nav` in `import * as nav from './nav'`: the barrel, whose own exports
  // (`export function createBrowserRouter`) hide the router's.
  const namespaceBarrels = new Map<string, RouterExports>();
  // The router's own name for `member` of a namespace in routerNamespaces.
  const namespaceMember = (namespace: string, member: string) => {
    const barrel = namespaceBarrels.get(namespace);
    return barrel ? routerExport(barrel, member) : member;
  };
  // The names a top-level `require('react-router-dom')` binds.
  const routerRequired = new Set<string>();
  let otherRoute = false;
  const routerSource = (source: string) =>
    /^react-router(?:-dom)?$/.test(source) ||
    routerBarrel(source) !== undefined;
  // The router's own name for what a router source exports as `name`.
  const routerName = (source: string, name: string) => {
    const barrel = routerBarrel(source);
    return barrel ? routerExport(barrel, name) : name;
  };
  for (const statement of (parsed.program as Node).body as Node[]) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' &&
      isNode(statement.declaration)
        ? statement.declaration
        : statement;
    if (
      (declaration.type === 'FunctionDeclaration' ||
        declaration.type === 'ClassDeclaration') &&
      nameOf(declaration.id) === 'Route'
    ) {
      otherRoute = true;
    }
    if (declaration.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations as Node[]) {
        // `const { createBrowserRouter } = require('react-router-dom')`,
        // and `const R = require('react-router-dom').Route`: one export.
        const raw = unwrapped(declarator.init);
        const member =
          isNode(raw) && raw.type === 'MemberExpression' && !raw.computed
            ? nameOf(raw.property)
            : undefined;
        const init = member ? unwrapped((raw as Node).object) : raw;
        const routerRequire =
          isNode(init) &&
          init.type === 'CallExpression' &&
          calleeName(init.callee) === 'require' &&
          /^react-router(?:-dom)?$/.test(nameOf((init.arguments as Node[])[0]));
        // `const { Route } = require('./wizard')` binds its own `Route`.
        if (!routerRequire && bindingNames(declarator.id).includes('Route'))
          otherRoute = true;
        if (!routerRequire) continue;
        const id = declarator.id as Node;
        if (member) {
          if (id.type !== 'Identifier') continue;
          const localName = nameOf(id);
          routerRequired.add(localName);
          if (member === 'Route') routeNames.add(localName);
          if (ROUTER_CALL.test(member)) routerCalls.add(localName);
          if (member === 'RouteObject') routeTypes.add(localName);
        } else if (id.type === 'Identifier') {
          routeNames.add(`${nameOf(id)}.Route`);
          routerNamespaces.add(nameOf(id));
          routerRequired.add(nameOf(id));
        } else if (id.type === 'ObjectPattern') {
          for (const property of id.properties as Node[]) {
            if (property.type !== 'ObjectProperty' || property.computed)
              continue;
            const imported = nameOf(property.key);
            const value = property.value as Node;
            const localName = nameOf(
              value.type === 'AssignmentPattern' ? value.left : value,
            );
            if (!localName) continue;
            routerRequired.add(localName);
            if (imported === 'Route') routeNames.add(localName);
            if (ROUTER_CALL.test(imported)) routerCalls.add(localName);
            if (imported === 'RouteObject') routeTypes.add(localName);
          }
        }
      }
    }
    if (statement.type !== 'ImportDeclaration') continue;
    if (!routerSource(nameOf(statement.source))) {
      for (const specifier of statement.specifiers as Node[]) {
        if (nameOf(specifier.local) === 'Route') otherRoute = true;
      }
    }
    if (routerSource(nameOf(statement.source))) {
      const source = nameOf(statement.source);
      const barrel = routerBarrel(source);
      for (const specifier of statement.specifiers as Node[]) {
        const localName = nameOf(specifier.local);
        // `import R from './nav'` with `export { Route as default } from
        // 'react-router-dom'` in the barrel: by its `default` name.
        if (
          specifier.type === 'ImportSpecifier' ||
          (barrel && specifier.type === 'ImportDefaultSpecifier')
        ) {
          const original = routerName(
            source,
            specifier.type === 'ImportSpecifier'
              ? nameOf(specifier.imported)
              : 'default',
          );
          if (original === 'Route') {
            routeNames.add(localName);
          } else if (original === '*') {
            // `export * as RR from 'react-router-dom'`: `RR.Route`.
            routeNames.add(`${localName}.Route`);
            routerNamespaces.add(localName);
          } else if (localName === 'Route') {
            // `import { Step as Route } from './nav'`: the barrel's own.
            otherRoute = true;
          }
          // `createBrowserRouter as makeRouter`: the factory by its local name.
          if (ROUTER_CALL.test(original ?? '')) routerCalls.add(localName);
          if (original === 'RouteObject') routeTypes.add(localName);
          // `import { nav } from './outer'`, a namespace of a barrel that
          // names only some of the router: `nav.Route`, by name.
          if (barrel && specifier.type === 'ImportSpecifier') {
            const imported = nameOf(specifier.imported);
            for (const [name, member] of barrel.names) {
              if (!name.startsWith(`${imported}.`)) continue;
              const local = `${localName}${name.slice(imported.length)}`;
              if (member === 'Route') routeNames.add(local);
              if (ROUTER_CALL.test(member)) routerCalls.add(local);
              if (member === 'RouteObject') routeTypes.add(local);
            }
          }
        } else if (barrel) {
          // `import * as nav from './nav'`: `nav.Route` and the rest, by the
          // names the barrel gives them.
          if (barrel.all) {
            routerNamespaces.add(localName);
            namespaceBarrels.set(localName, barrel);
          }
          for (const [name, original] of barrel.names) {
            const member = `${localName}.${name}`;
            if (original === 'Route') routeNames.add(member);
            if (original === '*') {
              routeNames.add(`${member}.Route`);
              routerNamespaces.add(member);
            }
            if (ROUTER_CALL.test(original)) routerCalls.add(member);
            if (original === 'RouteObject') routeTypes.add(member);
          }
          // A `Route` the barrel declares itself is not the router's.
          if (routerExport(barrel, 'Route') === 'Route')
            routeNames.add(`${localName}.Route`);
        } else {
          routeNames.add(`${localName}.Route`);
          routerNamespaces.add(localName);
        }
      }
    }
    if (nameOf(statement.source) !== '@react-router/dev/routes') continue;
    for (const specifier of statement.specifiers as Node[]) {
      // `import * as routes from ...`: `routes.route(...)` and the rest.
      if (specifier.type === 'ImportNamespaceSpecifier') {
        for (const helper of ['index', 'route', 'layout', 'prefix']) {
          helpers.set(`${nameOf(specifier.local)}.${helper}`, helper);
        }
        relatives.add(`${nameOf(specifier.local)}.relative`);
        continue;
      }
      const imported = nameOf(specifier.imported);
      if (/^(?:index|route|layout|prefix)$/.test(imported)) {
        helpers.set(nameOf(specifier.local), imported);
      } else if (imported === 'relative') {
        relatives.add(nameOf(specifier.local));
      }
    }
  }
  if (otherRoute) routeNames.delete('Route');
  // The names this file declares (`const kids = [...]`, a parameter), each
  // with the scope it is visible in and its value, for `children: kids`,
  // `{kids}` and `...shared`: a use reads the innermost one around it.
  const declaredArrays: {
    name: string;
    start: number;
    end: number;
    init: Node | undefined;
  }[] = [];
  const scan: { value: unknown; scope: Node; fn: Node; isVar?: boolean }[] = [
    {
      value: parsed.program,
      scope: parsed.program as Node,
      fn: parsed.program as Node,
    },
  ];
  while (scan.length > 0) {
    const { value: node, scope, fn, isVar } = scan.pop()!;
    if (Array.isArray(node)) {
      for (const value of node) scan.push({ value, scope, fn, isVar });
      continue;
    }
    if (!isNode(node)) continue;
    const inner = SCOPES.has(node.type) ? node : scope;
    const innerFn = FUNCTION_SCOPES.has(node.type) ? node : fn;
    if (node.type === 'VariableDeclarator') {
      const init = unwrapped(node.init);
      // A `var` belongs to the function around it, not to its block.
      const owner = isVar ? fn : scope;
      const members = destructuredMembers(node.id, init);
      for (const name of bindingNames(node.id)) {
        declaredArrays.push({
          name,
          start: owner.start as number,
          end: owner.end as number,
          init:
            isNode(init) && isNode(node.id) && node.id.type === 'Identifier'
              ? init
              : members.get(name),
        });
      }
    } else if (
      (node.type === 'FunctionDeclaration' ||
        node.type === 'ClassDeclaration') &&
      isNode(node.id)
    ) {
      declaredArrays.push({
        name: nameOf(node.id),
        start: scope.start as number,
        end: scope.end as number,
        // `function loadA() {...}`: what a route naming it runs.
        init: node.type === 'FunctionDeclaration' ? node : undefined,
      });
    }
    // `const Wrapper = function Page() {...}`: the name is bound inside
    // the expression itself. `catch (kids) {...}`: inside the clause.
    if (
      (node.type === 'FunctionExpression' || node.type === 'ClassExpression') &&
      isNode(node.id)
    ) {
      declaredArrays.push({
        name: nameOf(node.id),
        start: node.start as number,
        end: node.end as number,
        init: undefined,
      });
    }
    if (node.type === 'CatchClause' && isNode(node.param)) {
      for (const name of bindingNames(node.param)) {
        declaredArrays.push({
          name,
          start: node.start as number,
          end: node.end as number,
          init: undefined,
        });
      }
    }
    if (Array.isArray(node.params)) {
      for (const name of bindingNames(node.params)) {
        declaredArrays.push({
          name,
          start: inner.start as number,
          end: inner.end as number,
          init: undefined,
        });
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key !== 'loc' && typeof value === 'object' && value !== null) {
        scan.push({
          value,
          scope: inner,
          fn: innerFn,
          isVar:
            node.type === 'VariableDeclaration'
              ? key === 'declarations' && node.kind === 'var'
              : false,
        });
      }
    }
  }
  const nearest = (name: string, at: number) =>
    declaredArrays
      .filter((each) => each.name === name && each.start <= at && at < each.end)
      .sort((a, b) => a.end - a.start - (b.end - b.start))[0];
  const arrays: Arrays = (name, at) => nearest(name, at)?.init;
  // A name a function or block declares again (`const Page = Local`) is not
  // the file's import of that name where the route uses it. A local
  // `const Page = lazy(() => import('./New'))` names its own module, under a
  // key of its own: `Page@<scope>`.
  const local = (name: string, at: number) => {
    const binding = nearest(name, at);
    return binding && binding.start !== (parsed.program as Node).start
      ? binding
      : undefined;
  };
  const lazyKey = (name: string, at: number) => {
    const binding = local(name, at);
    return binding ? `${name}@${binding.start}` : name;
  };
  // `const Page = Local` reads as `Local`, looked up where it is written.
  const visible = (
    name: string,
    at: number,
    seen = new Set<string>(),
  ): string | undefined => {
    const head = name.split('.')[0]!;
    const binding = local(head, at);
    if (!binding) {
      // `const Page = Imported` at the top of the file reads as `Imported`.
      const init = nearest(head, at)?.init;
      if (
        isNode(init) &&
        (init.type === 'Identifier' || init.type === 'MemberExpression') &&
        /^[\w$]/.test(calleeName(init)) &&
        !seen.has(name)
      ) {
        seen.add(name);
        return visible(
          calleeName(init) + name.slice(head.length),
          init.start as number,
          seen,
        );
      }
      return name;
    }
    const init = binding.init;
    if (
      isNode(init) &&
      init.type === 'CallExpression' &&
      /^(?:React\.)?lazy$/.test(calleeName(init.callee))
    )
      return lazyKey(name, at);
    // A local `const Page = require('./Page').default`, keyed the same way.
    let call: unknown = init;
    while (isNode(call) && call.type === 'MemberExpression') call = call.object;
    if (
      isNode(call) &&
      call.type === 'CallExpression' &&
      calleeName(call.callee) === 'require'
    )
      return lazyKey(name, at);
    if (
      isNode(init) &&
      (init.type === 'Identifier' || init.type === 'MemberExpression') &&
      /^[\w$]/.test(calleeName(init)) &&
      !seen.has(name)
    ) {
      seen.add(name);
      return visible(calleeName(init), init.start as number, seen);
    }
    return undefined;
  };
  // `route(...)` a function binds itself (`function plugin(route)`) is not
  // the config's helper.
  // `const makeRoute = route` reads as `route`.
  const configRoute = (node: Node) => {
    if (node.type !== 'CallExpression') return undefined;
    const name = aliased(calleeName(node.callee), node.start as number);
    return name ? helperRoute(node, helpers, arrays, name) : undefined;
  };
  // A handler or component this file declares as a function
  // (`const loadA = () => fetchA()`): the names it uses.
  // Followed as far as the chain goes, each declaration once: a cycle
  // (`const a = () => b(); const b = () => a()`) ends where it repeats.
  const expand = (
    name: string,
    at: number,
    seen = new Set<Node>(),
  ): string[] => {
    // `const loaders = { a: loadA }; loader: loaders.a`: the one entry,
    // through nested maps too (`loaders.admin.users`).
    const [head, ...path] = name.split('.');
    let value: unknown = path.length ? nearest(head!, at)?.init : undefined;
    for (const segment of path) {
      const registry = throughAliases(value, arrays);
      // Methods (`users() { ... }`) and spreads count, as in a route.
      value =
        isNode(registry) && registry.type === 'ObjectExpression'
          ? objectFields(registry, arrays).properties.get(segment)
          : undefined;
    }
    if (isNode(value) && !seen.has(value)) {
      seen.add(value);
      return expandValue(value, value.start as number, seen);
    }
    const init = unwrapped(nearest(name, at)?.init);
    // Already followed in this walk: what it names is collected.
    if (isNode(init) && seen.has(init)) return [];
    const fresh = isNode(init);
    if (fresh) seen.add(init);
    if (
      fresh &&
      isNode(init) &&
      (init.type === 'ArrowFunctionExpression' ||
        init.type === 'FunctionExpression' ||
        init.type === 'FunctionDeclaration')
    )
      return freeNames(init).flatMap((each) =>
        expand(each, init.start as number, seen),
      );
    // `const PageA = withAuth(A)`: the factory and what it wraps, and
    // `const Page = enabled ? A : B`: both. A `lazy()` or `require()` is
    // keyed to its module instead.
    if (
      fresh &&
      isNode(init) &&
      ((init.type === 'CallExpression' &&
        !/^(?:(?:React\.)?lazy|require)$/.test(calleeName(init.callee))) ||
        init.type === 'ConditionalExpression' ||
        init.type === 'LogicalExpression' ||
        init.type === 'ArrayExpression' ||
        init.type === 'ObjectExpression')
    )
      return expandValue(init, init.start as number, seen);
    const key = visible(name, at);
    return key === undefined ? [] : [key];
  };
  // What a stored value names: a function's free names, a call's callee
  // and arguments, both branches of `a ? b : c` and `a || b`.
  const expandValue = (raw: unknown, at: number, seen: Set<Node>): string[] => {
    const value = unwrapped(raw);
    if (!isNode(value)) return [];
    if (
      value.type === 'ArrowFunctionExpression' ||
      value.type === 'FunctionExpression' ||
      value.type === 'ObjectMethod'
    )
      return freeNames(value).flatMap((each) =>
        expand(each, value.start as number, seen),
      );
    // `const crumbs = { crumb: <Crumb /> }`: what the element renders.
    if (value.type === 'JSXElement' || value.type === 'JSXFragment')
      return routeComponents(value, undefined, arrays).flatMap((each) =>
        expand(each, value.start as number, seen),
      );
    // `const handle = { crumb: Crumb }`: each value.
    if (value.type === 'ObjectExpression')
      return (value.properties as Node[]).flatMap((property) =>
        expandValue(
          property.type === 'ObjectProperty'
            ? property.value
            : property.type === 'SpreadElement'
              ? property.argument
              : property,
          at,
          seen,
        ),
      );
    if (value.type === 'CallExpression')
      return [value.callee, ...(value.arguments as unknown[])].flatMap((part) =>
        expandValue(part, at, seen),
      );
    if (value.type === 'ConditionalExpression')
      return [value.consequent, value.alternate].flatMap((part) =>
        expandValue(part, at, seen),
      );
    // `const admin = [auth, log]`: each one.
    if (value.type === 'ArrayExpression')
      return (value.elements as unknown[]).flatMap((part) =>
        expandValue(
          // `[...adminMiddleware]`: what it spreads.
          isNode(part) && part.type === 'SpreadElement' ? part.argument : part,
          at,
          seen,
        ),
      );
    // `enabled && C` renders only `C`.
    if (value.type === 'LogicalExpression')
      return (
        value.operator === '&&' ? [value.right] : [value.left, value.right]
      ).flatMap((part) => expandValue(part, at, seen));
    const named = calleeName(value);
    return named ? expand(named, at, seen) : [];
  };
  const read = (node: Node) => {
    // `function Wrapper({ Route }) { return <Route ... /> }`: a `Route`
    // the function binds itself is not the router's. `const R = Route`
    // is.
    let names: ReadonlySet<string> = routeNames;
    if (node.type === 'JSXElement') {
      const raw = jsxName((node.openingElement as Node).name);
      const resolved = aliased(raw, node.start as number);
      if (!routeNames.has(resolved)) return undefined;
      names = new Set([raw]);
    }
    const route =
      jsxRoute(node, names, arrays) ??
      objectRoute(node, arrays) ??
      configRoute(node);
    if (!route) return route;
    const at = node.start as number;
    return {
      ...route,
      components: route.components.flatMap((name) => expand(name, at)),
    };
  };
  // The route arrays a router is built from: `createBrowserRouter([...])`,
  // `useRoutes(routes)`, and an array typed `RouteObject[]`. A plain object
  // elsewhere is a route only when it renders something.
  const routerInputs = new Set<Node>();
  const typedRoutes = (annotation: unknown) =>
    isNode(annotation) &&
    file.content
      .slice(annotation.start as number, annotation.end as number)
      .split(/[^\w$.]+/)
      .some(
        (word) =>
          routeTypes.has(word) ||
          (routerNamespaces.has(word.slice(0, word.lastIndexOf('.'))) &&
            namespaceMember(
              word.slice(0, word.lastIndexOf('.')),
              word.slice(word.lastIndexOf('.') + 1),
            ) === 'RouteObject'),
      );
  const spreadSources = (node: Node): Node[] =>
    node.type === 'ObjectExpression'
      ? objectFields(node, arrays).spreads
      : node.type === 'JSXElement'
        ? jsxSpreads(node.openingElement as Node, arrays).flatMap((spread) => [
            spread.source,
            ...objectFields(spread.source, arrays).spreads,
          ])
        : [];
  // A factory this file imports from the router, by its local name or
  // through a namespace import. A local `createMemoryRouter` is not one.
  const routerCall = (name: string) => {
    if (routerCalls.has(name)) return true;
    const dot = name.lastIndexOf('.');
    return (
      dot > 0 &&
      routerNamespaces.has(name.slice(0, dot)) &&
      ROUTER_CALL.test(
        namespaceMember(name.slice(0, dot), name.slice(dot + 1)) ?? '',
      )
    );
  };
  // `const makeRouter = createBrowserRouter`: the name it aliases.
  // A name this file binds itself (`function configure(createBrowserRouter)`)
  // is not the router's, unless it aliases it.
  const aliased = (name: string, at: number, depth = 0): string => {
    const head = name.split('.')[0]!;
    const binding = nearest(head, at);
    if (!binding) return name;
    if (
      binding.start === (parsed.program as Node).start &&
      routerRequired.has(head)
    )
      return name;
    const init = unwrapped(binding.init);
    // `const Router = RR`: `Router.createBrowserRouter` is
    // `RR.createBrowserRouter`.
    return depth < 8 &&
      isNode(init) &&
      (init.type === 'Identifier' || init.type === 'MemberExpression') &&
      /^[\w$]/.test(calleeName(init))
      ? aliased(
          calleeName(init) + name.slice(head.length),
          init.start as number,
          depth + 1,
        )
      : '';
  };
  // A child list from another file or made at run time (`makeRoutes()`):
  // its routes are not read under their parent.
  const childrenElsewhere = (raw: unknown, itemType: string) => {
    const list = unwrapped(raw);
    if (
      !isNode(list) ||
      list.type === 'JSXEmptyExpression' ||
      /Literal$/.test(list.type) ||
      (list.type === 'Identifier' && nameOf(list) === 'undefined') ||
      arrayItems(list, arrays, itemType).length > 0
    )
      return;
    const value =
      list.type === 'Identifier'
        ? unwrapped(arrays(nameOf(list), list.start as number))
        : list;
    if (
      isNode(value) &&
      value.type === 'ArrayExpression' &&
      (value.elements as unknown[]).length === 0
    )
      return;
    found.push({
      at: list.start,
      reason: CHILDREN_ELSEWHERE,
      names: [],
      kind: 'side-effect',
      locals: [],
    });
  };
  const objects: unknown[] = [parsed.program];
  while (objects.length > 0) {
    const node = objects.pop();
    if (Array.isArray(node)) {
      objects.push(...node);
      continue;
    }
    if (!isNode(node)) continue;
    let input: unknown;
    if (
      node.type === 'CallExpression' &&
      routerCall(aliased(calleeName(node.callee), node.start as number))
    ) {
      input = (node.arguments as unknown[])[0];
    } else if (
      (node.type === 'TSSatisfiesExpression' ||
        node.type === 'TSAsExpression') &&
      typedRoutes(node.typeAnnotation)
    ) {
      input = node.expression;
    } else if (
      node.type === 'VariableDeclarator' &&
      isNode(node.id) &&
      typedRoutes(node.id.typeAnnotation)
    ) {
      input = node.init;
    }
    if (input !== undefined) {
      const items = arrayItems(input, arrays, 'ObjectExpression');
      for (const item of items) routerInputs.add(item);
      // `createBrowserRouter(routes)` with `routes` from another file, or
      // `createBrowserRouter(makeRoutes())`: its objects are read only
      // where they render a page, so a resource route's `loader` or
      // `action` is not followed. `createRoutesFromElements(<Route />)`
      // is read as JSX.
      const argument = unwrapped(input);
      const value =
        isNode(argument) && argument.type === 'Identifier'
          ? unwrapped(arrays(nameOf(argument), argument.start as number))
          : argument;
      if (
        items.length === 0 &&
        isNode(argument) &&
        !(
          isNode(value) &&
          value.type === 'ArrayExpression' &&
          (value.elements as unknown[]).length === 0
        ) &&
        !(
          isNode(value) &&
          value.type === 'CallExpression' &&
          /(?:^|\.)createRoutesFrom(?:Elements|Children)$/.test(
            calleeName(value.callee),
          )
        )
      ) {
        found.push({
          at: node.start,
          reason: ROUTES_ELSEWHERE,
          names: [],
          kind: 'side-effect',
          locals: [],
        });
      }
    }
    // An object a route spreads in (`{ path: '/admin', ...shared }`,
    // `<Route {...child} />`) is read as part of that route, not alone.
    if (
      (node.type === 'ObjectExpression' || node.type === 'JSXElement') &&
      read(node)
    ) {
      for (const spread of spreadSources(node)) nested.add(spread);
      // `{ path: '/admin', ...shared }` with `shared` from another file or
      // made at run time: its fields are not read into this route.
      const spreadObjects =
        node.type === 'ObjectExpression'
          ? [node, ...objectFields(node, arrays).spreads]
          : spreadSources(node);
      const spreadArguments = [
        ...spreadObjects.flatMap((object) =>
          (object.properties as Node[]).flatMap((property) =>
            property.type === 'SpreadElement' ? [property.argument] : [],
          ),
        ),
        ...(node.type === 'JSXElement'
          ? ((node.openingElement as Node).attributes as Node[]).flatMap(
              (attribute) =>
                attribute.type === 'JSXSpreadAttribute'
                  ? [attribute.argument]
                  : [],
            )
          : []),
      ];
      for (const argument of spreadArguments.map(unwrapped)) {
        if (!isNode(argument)) continue;
        const source =
          argument.type === 'Identifier'
            ? arrays(nameOf(argument), argument.start as number)
            : argument;
        if (isNode(source) && source.type === 'ObjectExpression') continue;
        found.push({
          at: argument.start,
          reason: SPREAD_ELSEWHERE,
          names: [],
          kind: 'side-effect',
          locals: [],
        });
      }
      // `{ path: '/admin', children }` and `<Route>{children}</Route>`
      // with the list from another file or made at run time
      // (`makeRoutes()`): its routes are not read under this one.
      const childrenProp = (
        (node.openingElement as Node | undefined)?.attributes as
          Node[] | undefined
      )?.find(
        (attribute) =>
          attribute.type === 'JSXAttribute' &&
          jsxName(attribute.name) === 'children',
      )?.value;
      const lists =
        node.type === 'ObjectExpression'
          ? [objectFields(node, arrays).properties.get('children')]
          : [childrenProp, ...(node.children as Node[])].map((child) =>
              isNode(child) && child.type === 'JSXExpressionContainer'
                ? child.expression
                : undefined,
            );
      const itemType =
        node.type === 'ObjectExpression' ? 'ObjectExpression' : 'JSXElement';
      for (const list of lists) childrenElsewhere(list, itemType);
    }
    for (const [key, value] of Object.entries(node)) {
      if (key !== 'loc' && typeof value === 'object' && value !== null) {
        objects.push(value);
      }
    }
  }
  // A `require` call's bindings, by the declarator that holds it.
  const required = new Map<Node, string[]>();
  const stack: unknown[] = [parsed.program];
  while (stack.length > 0) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      stack.push(...node);
      continue;
    }
    if (!isNode(node)) continue;
    switch (node.type) {
      case 'ImportDeclaration': {
        const specifiers = node.specifiers as Node[];
        found.push({
          at: node.start,
          specifier: nameOf(node.source),
          names: specifiers.map((specifier) =>
            specifier.type === 'ImportDefaultSpecifier'
              ? 'default'
              : specifier.type === 'ImportNamespaceSpecifier'
                ? '*'
                : nameOf(specifier.imported),
          ),
          kind: specifiers.length > 0 ? 'static' : 'side-effect',
          locals: specifiers.map((specifier) => nameOf(specifier.local)),
        });
        break;
      }
      case 'ExportAllDeclaration':
      case 'ExportNamedDeclaration': {
        if (!isNode(node.source)) break;
        const specifiers = (node.specifiers as Node[] | undefined) ?? [];
        found.push({
          at: node.start,
          specifier: nameOf(node.source),
          names:
            node.type === 'ExportAllDeclaration'
              ? ['*']
              : specifiers.map((specifier) =>
                  specifier.type === 'ExportNamespaceSpecifier'
                    ? '*'
                    : nameOf(specifier.local),
                ),
          kind: 'reexport',
          locals: [],
        });
        break;
      }
      case 'FunctionDeclaration':
      case 'ClassDeclaration':
        if (isNode(node.id)) declared.add(nameOf(node.id));
        break;
      // `type User = import('./types').User`: a type from another module.
      case 'TSImportType': {
        const argument = node.argument as Node | undefined;
        const specifier = literalValue(
          isNode(argument) && argument.type === 'TSLiteralType'
            ? argument.literal
            : argument,
        );
        if (specifier === undefined) break;
        let qualifier = node.qualifier as Node | undefined;
        while (isNode(qualifier) && qualifier.type === 'TSQualifiedName')
          qualifier = qualifier.left as Node;
        found.push({
          at: node.start,
          specifier,
          names: [isNode(qualifier) ? nameOf(qualifier) : '*'],
          kind: 'static',
          locals: [],
        });
        break;
      }
      // `import helper = require('./helper')` in TypeScript.
      case 'TSImportEqualsDeclaration': {
        const reference = node.moduleReference;
        if (
          isNode(reference) &&
          reference.type === 'TSExternalModuleReference'
        ) {
          found.push({
            at: node.start,
            specifier: nameOf(reference.expression),
            names: ['*'],
            kind: 'static',
            locals: [nameOf(node.id)],
          });
        }
        break;
      }
      // `<img src="/logo.svg" />`, `<link href="/favicon.svg" />`: a file
      // the page loads, named by a literal. Only a root-relative one: a
      // relative URL is relative to the page's address, not this module.
      case 'JSXOpeningElement': {
        // Any intrinsic element: the preview serves what `src`, `href`,
        // `poster` or `srcset` names on each.
        const attributes = /^[a-z]/.test(jsxName(node.name))
          ? ['src', 'href', 'poster', 'srcSet']
          : [];
        for (const attribute of node.attributes as Node[]) {
          if (attribute.type !== 'JSXAttribute') continue;
          const name = jsxName(attribute.name);
          if (!attributes.includes(name)) continue;
          const raw = attribute.value;
          const expression = unwrapped(
            isNode(raw) && raw.type === 'JSXExpressionContainer'
              ? raw.expression
              : raw,
          );
          // `const frame = '/frame.html'; <iframe src={frame} />`, and
          // `src={featured ? '/a.png' : '/b.png'}`: each it may be.
          const values: string[] = [];
          const pending: unknown[] = [expression];
          for (let step = 0; pending.length > 0 && step < 32; step++) {
            const each = unwrapped(pending.pop());
            if (!isNode(each)) continue;
            const value = literalValue(each);
            if (value !== undefined) values.push(value);
            else if (each.type === 'ConditionalExpression')
              pending.push(each.consequent, each.alternate);
            else if (each.type === 'LogicalExpression')
              pending.push(
                ...(each.operator === '&&' ? [] : [each.left]),
                each.right,
              );
            else if (each.type === 'Identifier')
              pending.push(arrays(nameOf(each), each.start as number));
            else if (
              // `` `/img/${name}.png` `` or `'/img/' + name`: a root-relative
              // file named at run time. A value from props or an import
              // (already an edge) is not.
              /^\/(?!\/)/.test(textPrefix(each))
            )
              found.push({
                at: attribute.start,
                reason: RESOURCE_RUN_TIME,
                names: [],
                kind: 'side-effect',
                locals: [],
              });
          }
          for (const file of values.flatMap((value) =>
            name === 'srcSet' ? srcSetFiles(value) : [value],
          )) {
            if (!file.startsWith('/') || file.startsWith('//')) continue;
            found.push({
              at: attribute.start,
              specifier: file,
              names: [],
              kind: 'side-effect',
              locals: [],
              optional: true,
              exact: true,
            });
          }
        }
        break;
      }
      case 'JSXElement':
      case 'ObjectExpression':
        // A router's top: its nested routes are read with it, under it.
        // An object counts when a router is built from it, or when it
        // renders something (`element`, `Component`, `lazy`): a menu item's
        // `{ path: '/billing', label: 'Billing' }` is data, not a route.
        if (
          !nested.has(node) &&
          (node.type === 'JSXElement' ||
            routerInputs.has(node) ||
            rendersRoute(node, arrays))
        ) {
          collectRoutes(
            node,
            '',
            { components: [], modules: [] },
            read,
            nested,
            routes,
          );
        }
        break;
      case 'VariableDeclarator': {
        if (isNode(node.id) && node.id.type === 'Identifier') {
          declared.add(nameOf(node.id));
        }
        // `const Page = lazy(() => import('./page'))`: the route names Page.
        const init = node.init;
        // `const Page = require('./Page')`, and `require('./Page').default`:
        // the route names Page too.
        let call: unknown = init;
        while (isNode(call) && call.type === 'MemberExpression')
          call = call.object;
        if (
          isNode(call) &&
          call.type === 'CallExpression' &&
          calleeName(call.callee) === 'require'
        ) {
          required.set(
            call,
            bindingNames(node.id).map((name) =>
              lazyKey(name, node.start as number),
            ),
          );
        }
        if (
          isNode(node.id) &&
          node.id.type === 'Identifier' &&
          isNode(init) &&
          init.type === 'CallExpression' &&
          /^(?:React\.)?lazy$/.test(calleeName(init.callee))
        ) {
          // Every import in the loader, wrapped (`.then(...)`) or in a
          // block body, loads the page.
          // `lazy(loadA)` with `const loadA = () => import('./A')` too.
          const loader = throughAliases((init.arguments as Node[])[0], arrays);
          const loaders: unknown[] = [loader];
          while (loaders.length > 0) {
            const child = loaders.pop();
            if (Array.isArray(child)) {
              loaders.push(...child);
              continue;
            }
            if (!isNode(child)) continue;
            if (dynamicSource(child))
              lazy.set(child, lazyKey(nameOf(node.id), node.start as number));
            for (const [key, value] of Object.entries(child)) {
              if (key === 'loc' || key === 'extra' || key.endsWith('Comments'))
                continue;
              if (typeof value === 'object' && value !== null)
                loaders.push(value);
            }
          }
        }
        break;
      }
      case 'NewExpression': {
        const [asset, base] = node.arguments as Node[];
        if (
          nameOf(node.callee) !== 'URL' ||
          !isNode(asset) ||
          !isNode(base) ||
          base.type !== 'MemberExpression' ||
          !isImportMeta(base.object) ||
          nameOf(base.property) !== 'url'
        ) {
          break;
        }
        const specifier = literalValue(asset);
        // `new URL(`./icons/${name}.svg`, import.meta.url)`: a file chosen
        // at run time, as a computed `import()` is.
        found.push({
          at: node.start,
          ...(specifier !== undefined
            ? { specifier: urlRelative(specifier) }
            : { reason: RUN_TIME }),
          names: [],
          kind: 'side-effect',
          locals: [],
        });
        break;
      }
      case 'CallExpression':
      case 'ImportExpression': {
        const callee = node.callee;
        // `relative(dir)` scopes helpers to a directory named at run time
        // (`import.meta.dirname`): the routes they add are not followed.
        if (
          isNode(callee) &&
          relatives.has(aliased(calleeName(callee), node.start as number))
        ) {
          found.push({
            at: node.start,
            reason: RELATIVE,
            names: ['default'],
            kind: 'dynamic',
            locals: [],
          });
        }
        const helper = configRoute(node);
        if (helper) {
          childrenElsewhere(helper.childList, 'CallExpression');
          // `route('admin', 'routes/admin.tsx', [...makeRoutes()])`: a call
          // that is no route helper adds routes this file does not show.
          for (const child of helper.children) {
            if (child.type === 'CallExpression' && !configRoute(child))
              found.push({
                at: child.start,
                reason: CHILDREN_ELSEWHERE,
                names: [],
                kind: 'side-effect',
                locals: [],
              });
          }
          if (helper.computedModule) {
            found.push({
              at: node.start,
              reason: RUN_TIME,
              names: ['default'],
              kind: 'dynamic',
              locals: [],
            });
          }
          // The framework loads each route module: an import in all but name.
          for (const specifier of helper.modules) {
            found.push({
              at: node.start,
              specifier,
              names: ['default'],
              kind: 'dynamic',
              locals: [],
            });
          }
          if (!nested.has(node)) {
            collectRoutes(
              node,
              '',
              { components: [], modules: [] },
              read,
              nested,
              routes,
            );
          }
          break;
        }
        if (
          isNode(callee) &&
          callee.type === 'MemberExpression' &&
          isImportMeta(callee.object) &&
          /^glob(?:Eager)?$/.test(nameOf(callee.property))
        ) {
          found.push({
            at: node.start,
            names: [],
            kind: 'dynamic',
            locals: [],
            reason: A_GLOB,
          });
          break;
        }
        // `require('./helper')`, in a CommonJS file (`.cjs`, `.cts`).
        if (
          isNode(callee) &&
          callee.type === 'Identifier' &&
          callee.name === 'require' &&
          (node.arguments as unknown[]).length === 1
        ) {
          const specifier = literalValue((node.arguments as Node[])[0]);
          found.push({
            at: node.start,
            ...(specifier !== undefined ? { specifier } : { reason: RUN_TIME }),
            names: ['*'],
            kind: 'static',
            locals: specifier !== undefined ? (required.get(node) ?? []) : [],
          });
          break;
        }
        const source = dynamicSource(node);
        if (!source) break;
        const specifier = literalValue(source);
        const name = lazy.get(node);
        found.push({
          at: node.start,
          ...(specifier !== undefined ? {} : { reason: RUN_TIME }),
          ...(specifier !== undefined ? { specifier } : {}),
          names: ['*'],
          kind: 'dynamic',
          locals: name && specifier !== undefined ? [name] : [],
        });
        break;
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (
        key === 'loc' ||
        key === 'extra' ||
        key === 'leadingComments' ||
        key === 'trailingComments' ||
        key === 'innerComments'
      ) {
        continue;
      }
      if (typeof value === 'object' && value !== null) stack.push(value);
    }
  }
  return {
    references: found.sort((a, b) => a.at - b.at),
    comments: (parsed.comments ?? []).filter(isNode),
    // The walk is depth first from the end; a router reads top down.
    routes: routes.sort((a, b) => a.at - b.at),
    declared,
    framework: helpers.size > 0,
  };
}

/** A route as written, before its component is matched to a file. */
interface RouteDeclaration {
  at: number;
  path: string;
  /**
   * The components it renders: `Dashboard` and its wrapper both, for
   * `element={<RequireAuth><Dashboard /></RequireAuth>}`.
   */
  components: string[];
  /** The modules it renders, by specifier from the declaring file. */
  modules?: string[];
}

/** The text an expression starts with: `` `/img/${x}` `` and `'/img/' + x`. */
function textPrefix(node: unknown): string {
  if (!isNode(node)) return '';
  if (node.type === 'TemplateLiteral')
    return (
      ((node.quasis as Node[])[0]?.value as { cooked?: string } | undefined)
        ?.cooked ?? ''
    );
  if (node.type === 'BinaryExpression' && node.operator === '+')
    return literalValue(node.left) ?? textPrefix(node.left);
  return literalValue(node) ?? '';
}

/** `Home`, or `Pages.Home`, as JSX names a component. */
function jsxName(node: unknown): string {
  if (!isNode(node)) return '';
  if (node.type === 'JSXIdentifier') return node.name as string;
  if (node.type === 'JSXMemberExpression') {
    return `${jsxName(node.object)}.${jsxName(node.property)}`;
  }
  return '';
}

/**
 * `pages.Home`, for `pages.Home` and `pages['Home']`: a member chain whose
 * every step is a name.
 */
function staticMember(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  if (node.type === 'Identifier') return node.name as string;
  if (node.type !== 'MemberExpression') return undefined;
  const object = staticMember(node.object);
  const property = node.computed
    ? literalValue(node.property)
    : nameOf(node.property);
  return object && property && /^[\w$]+$/.test(property)
    ? `${object}.${property}`
    : undefined;
}

/**
 * Every component in `element={<Home />}`/`element: <Home />`, wrappers
 * and what they wrap, or the one in `Component: Home`.
 */
function routeComponents(
  element: unknown,
  component: unknown,
  arrays: Arrays = NO_ARRAYS,
): string[] {
  const names: string[] = [];
  const stack: unknown[] = [element];
  const seen = new Set<Node>();
  // `element={adminElement}`, imported ready-made: the element itself.
  const top = unwrapped(
    isNode(element) && element.type === 'JSXExpressionContainer'
      ? element.expression
      : element,
  );
  // Where an element itself stands: the top, and each branch that can be
  // the result of a `?:`, `||` or `??` there (`loggedIn ? adminElement :
  // guestElement`), not a prop or a condition.
  const positions = new Set<unknown>([top]);
  while (stack.length > 0) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      stack.push(...[...node].reverse());
      continue;
    }
    if (!isNode(node)) continue;
    const at = positions.has(node);
    if (at && node.type === 'ConditionalExpression') {
      positions.add(unwrapped(node.consequent));
      positions.add(unwrapped(node.alternate));
    }
    if (at && node.type === 'LogicalExpression') {
      if (node.operator !== '&&') positions.add(unwrapped(node.left));
      positions.add(unwrapped(node.right));
    }
    // `element={admin.element}`, from an imported module: by its whole
    // name, as `<Pages.Home />` is.
    if (at && node.type === 'MemberExpression') {
      const name = staticMember(node);
      if (name) names.push(name);
    }
    if (node.type === 'Identifier') {
      // `const page = <Page />; <Route element={page} />`: what it holds,
      // and `const page = React.createElement(Page)` too.
      const init = unwrapped(arrays(nameOf(node), node.start as number));
      if (at && init === undefined) names.push(nameOf(node));
      // `const page = admin.element; <Route element={page} />`.
      if (at && isNode(init) && init.type === 'MemberExpression') {
        const name = staticMember(init);
        if (name) names.push(name);
      }
      if (
        isNode(init) &&
        !seen.has(init) &&
        /^(?:JSXElement|JSXFragment|ConditionalExpression|LogicalExpression|CallExpression)$/.test(
          init.type,
        )
      ) {
        seen.add(init);
        if (at) positions.add(init);
        stack.push(init);
      }
    } else if (node.type === 'CallExpression') {
      // `element={React.createElement(Page)}`: the factory and what it
      // makes, and whatever else its arguments hold.
      const name = calleeName(node.callee);
      if (name) names.push(name);
      for (const argument of node.arguments as Node[]) {
        const named = staticMember(argument) ?? calleeName(argument);
        if (named) names.push(named);
      }
      stack.push(...[...(node.arguments as unknown[])].reverse());
    } else if (node.type === 'JSXElement') {
      const name = jsxName((node.openingElement as Node).name);
      if (name) names.push(name);
      // `<Suspense fallback={<Loading />}>`: what its props render too.
      stack.push(
        node.children,
        ((node.openingElement as Node).attributes as Node[]).map(
          (attribute) => attribute.value ?? attribute.argument,
        ),
      );
    } else {
      // A fragment, `{...}`, or any expression around the elements:
      // `loggedIn ? <Dashboard /> : <Login />` renders either.
      const children = Object.entries(node)
        .filter(
          ([key, value]) =>
            // `{ page: x }` and `a.page`: a key, not the variable `page`.
            !(
              key === 'key' &&
              node.type === 'ObjectProperty' &&
              !node.computed
            ) &&
            !(
              key === 'property' &&
              node.type === 'MemberExpression' &&
              !node.computed
            ) &&
            key !== 'loc' &&
            key !== 'extra' &&
            !key.endsWith('Comments') &&
            typeof value === 'object' &&
            value !== null,
        )
        .map(([, value]) => value);
      // Last first, so the walk reads them in source order.
      stack.push(...children.reverse());
    }
  }
  if (names.length > 0) return names;
  // `Component={Home}`, or `Component={ready ? Checkout : Login}`: either.
  const pending: unknown[] = [component];
  while (pending.length > 0) {
    const named = unwrapped(pending.shift());
    if (!isNode(named)) continue;
    if (named.type === 'JSXExpressionContainer') {
      pending.unshift(named.expression);
    } else if (named.type === 'ConditionalExpression') {
      pending.unshift(named.consequent, named.alternate);
    } else if (named.type === 'LogicalExpression') {
      pending.unshift(named.left, named.right);
    } else if (
      named.type === 'ArrowFunctionExpression' ||
      named.type === 'FunctionExpression' ||
      named.type === 'ObjectMethod'
    ) {
      // `Component={() => <Page />}` and `Component() { return <Page />; }`:
      // what the function renders and uses.
      names.push(...freeNames(named));
    } else if (named.type === 'CallExpression') {
      // `Component={withAuth(Page)}`: the factory and what it wraps.
      const name = calleeName(named.callee);
      if (name) names.push(name);
      pending.push(...(named.arguments as unknown[]));
    } else {
      // `Component={Pages.Home}` and `Component={pages['Home']}`.
      const name = staticMember(named) ?? calleeName(named);
      if (name) names.push(name);
    }
  }
  return names;
}

/**
 * The functions a route runs for its data, by name: `loader={loader}`,
 * `{ action: saveUser }`, and in an inline one, every name it uses
 * (`loader={() => fetchUsers()}`).
 */
function routeHandlers(...values: unknown[]): string[] {
  return values.flatMap((value) => {
    const handler = unwrapped(
      isNode(value) && value.type === 'JSXExpressionContainer'
        ? value.expression
        : value,
    );
    if (!isNode(handler)) return [];
    // `loader={useNew ? newLoader : oldLoader}`: either branch may run.
    if (handler.type === 'ConditionalExpression')
      return routeHandlers(handler.consequent, handler.alternate);
    if (handler.type === 'LogicalExpression')
      return routeHandlers(handler.left, handler.right);
    // `middleware: [auth, log]`: each one.
    if (handler.type === 'ArrayExpression')
      return routeHandlers(
        // `[...adminMiddleware]`: what it spreads.
        ...(handler.elements as unknown[]).map((element) =>
          isNode(element) && element.type === 'SpreadElement'
            ? element.argument
            : element,
        ),
      );
    // `handle: { crumb: Crumb, title() { ... } }`: each value.
    if (handler.type === 'ObjectExpression')
      return routeHandlers(
        ...(handler.properties as Node[]).map((property) =>
          property.type === 'ObjectProperty'
            ? property.value
            : property.type === 'SpreadElement'
              ? property.argument
              : property,
        ),
      );
    // `action: withAuth(save)`: the factory and what it wraps.
    if (handler.type === 'CallExpression')
      return routeHandlers(handler.callee, ...(handler.arguments as unknown[]));
    // `handle: { crumb: <Crumb /> }`: what the element renders.
    if (handler.type === 'JSXElement' || handler.type === 'JSXFragment')
      return routeComponents(handler, undefined);
    if (
      handler.type !== 'ArrowFunctionExpression' &&
      handler.type !== 'FunctionExpression' &&
      handler.type !== 'ObjectMethod'
    ) {
      const name = staticMember(handler) ?? calleeName(handler);
      return name ? [name] : [];
    }
    // Names the handler binds itself (`(load) => load()`) are no import.
    return freeNames(handler);
  });
}

const FUNCTIONS = new Set([
  'ArrowFunctionExpression',
  'FunctionExpression',
  'FunctionDeclaration',
  'ObjectMethod',
  'ClassMethod',
]);
const LOOPS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement']);

/**
 * The names a function uses that it does not bind itself, each looked up
 * in the scope it is used in: a callback's `(fetchUsers) => ...` shadows
 * only inside that callback.
 */
function freeNames(fn: Node): string[] {
  const names = new Set<string>();
  const visit = (node: unknown, bound: ReadonlySet<string>): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item, bound);
      return;
    }
    if (!isNode(node)) return;
    if (node.type === 'Identifier') {
      const name = nameOf(node);
      if (!bound.has(name)) names.add(name);
      return;
    }
    // `<Page />` and `<UI.Page />` use `Page` and `UI`; `<div>` and an
    // attribute's name use nothing.
    if (node.type === 'JSXOpeningElement') {
      const name = jsxName(node.name);
      if (/^[A-Z_$]|\./.test(name) && !bound.has(name.split('.')[0]!))
        names.add(name);
      visit(node.attributes, bound);
      return;
    }
    if (node.type === 'JSXClosingElement') return;
    if (node.type === 'JSXAttribute') {
      visit(node.value, bound);
      return;
    }
    let inner = bound;
    const scope = (declared: string[]) => {
      if (declared.length > 0) inner = new Set([...inner, ...declared]);
    };
    if (FUNCTIONS.has(node.type)) {
      scope([
        ...bindingNames(node.params),
        // Its own name, inside it: `function loadA() { ... loadA() }`.
        ...(node.type === 'FunctionExpression' ||
        node.type === 'FunctionDeclaration'
          ? bindingNames(node.id)
          : []),
        ...varNames(node.body),
      ]);
      // A method's key is its name, not a reference.
      visit(node.params, inner);
      visit(node.body, inner);
      return;
    }
    if (node.type === 'BlockStatement' || node.type === 'Program')
      scope(blockNames(node.body));
    else if (node.type === 'CatchClause') scope(bindingNames(node.param));
    else if (node.type === 'SwitchStatement')
      scope(blockNames((node.cases as Node[]).flatMap((c) => c.consequent)));
    else if (LOOPS.has(node.type)) scope(blockNames([node.init ?? node.left]));
    for (const [key, child] of Object.entries(node)) {
      // `m.load`, `{ load: x }`: a property name is no binding.
      if (
        key === 'loc' ||
        (key === 'property' && !node.computed) ||
        (key === 'key' && !node.computed)
      )
        continue;
      if (typeof child === 'object' && child !== null) visit(child, inner);
    }
  };
  visit(fn, new Set());
  return [...names];
}

/** The names a block's own statements declare. */
function blockNames(statements: unknown): string[] {
  if (!Array.isArray(statements)) return [];
  return statements.flatMap((statement): string[] => {
    if (!isNode(statement)) return [];
    if (statement.type === 'VariableDeclaration')
      return bindingNames(
        (statement.declarations as unknown[]).map((d) =>
          isNode(d) ? d.id : undefined,
        ),
      );
    if (
      (statement.type === 'FunctionDeclaration' ||
        statement.type === 'ClassDeclaration') &&
      isNode(statement.id)
    )
      return [nameOf(statement.id)];
    return [];
  });
}

/** The `var` names a function body declares, outside nested functions. */
function varNames(body: unknown): string[] {
  const names: string[] = [];
  const stack: unknown[] = [body];
  while (stack.length > 0) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      stack.push(...node);
      continue;
    }
    if (!isNode(node) || FUNCTIONS.has(node.type)) continue;
    if (node.type === 'VariableDeclaration' && node.kind === 'var')
      for (const d of node.declarations as unknown[])
        if (isNode(d)) names.push(...bindingNames(d.id));
    for (const [key, child] of Object.entries(node))
      if (key !== 'loc' && typeof child === 'object' && child !== null)
        stack.push(child);
  }
  return names;
}

// `const { createBrowserRouter: makeRouter } = RR`: `makeRouter` holds
// `RR.createBrowserRouter`, as a member expression placed at `RR`.
function destructuredMembers(pattern: unknown, init: unknown) {
  const members = new Map<string, Node>();
  if (
    !isNode(pattern) ||
    pattern.type !== 'ObjectPattern' ||
    !isNode(init) ||
    (init.type !== 'Identifier' && init.type !== 'MemberExpression')
  )
    return members;
  for (const property of pattern.properties as Node[]) {
    if (property.type !== 'ObjectProperty' || property.computed) continue;
    const key = property.key as Node;
    const value = unwrapped(
      isNode(property.value) && property.value.type === 'AssignmentPattern'
        ? property.value.left
        : property.value,
    );
    if (key.type !== 'Identifier' || !isNode(value)) continue;
    if (value.type !== 'Identifier') continue;
    members.set(nameOf(value), {
      type: 'MemberExpression',
      object: init,
      property: {
        type: 'Identifier',
        name: nameOf(key),
        start: init.start,
        end: init.end,
      },
      computed: false,
      start: init.start,
      end: init.end,
    } as Node);
  }
  return members;
}

/** The names a parameter list or binding pattern declares. */
function bindingNames(pattern: unknown): string[] {
  if (Array.isArray(pattern)) return pattern.flatMap(bindingNames);
  if (!isNode(pattern)) return [];
  switch (pattern.type) {
    case 'Identifier':
      return [nameOf(pattern)];
    case 'AssignmentPattern':
      return bindingNames(pattern.left);
    case 'RestElement':
      return bindingNames(pattern.argument);
    case 'ArrayPattern':
      return bindingNames(pattern.elements);
    case 'ObjectPattern':
      return bindingNames(pattern.properties);
    case 'ObjectProperty':
      return bindingNames(pattern.value);
    case 'TSParameterProperty':
      return bindingNames(pattern.parameter);
    default:
      return [];
  }
}

/**
 * The `{...child}` attributes of a JSX element that spread an object
 * written there or declared in the file, with that object's fields.
 */
function jsxSpreads(
  opening: Node,
  arrays: Arrays,
): {
  attribute: Node;
  source: Node;
  properties: Map<string, unknown>;
}[] {
  return (opening.attributes as Node[]).flatMap((attribute) => {
    if (attribute.type !== 'JSXSpreadAttribute') return [];
    let source = unwrapped(attribute.argument);
    if (isNode(source) && source.type === 'Identifier') {
      source = arrays(nameOf(source), source.start as number);
    }
    if (!isNode(source) || source.type !== 'ObjectExpression') return [];
    const fields = objectFields(source, arrays);
    return [
      {
        attribute,
        source,
        properties: fields.properties,
      },
    ];
  });
}

/** Whether a JSX attribute is set true: bare, `={true}`, or a spread `true`. */
function jsxTrue(value: unknown): boolean {
  if (value === true) return true;
  const expression =
    isNode(value) && value.type === 'JSXExpressionContainer'
      ? value.expression
      : value;
  return (
    isNode(expression) &&
    expression.type === 'BooleanLiteral' &&
    expression.value === true
  );
}

/**
 * A route's path as written, or a stand-in when it is computed
 * (`path={HOME_PATH}`): the route still exists and its page still counts.
 */
function routePath(value: unknown): string | undefined {
  if (!isNode(value)) return undefined;
  return literalValue(value) ?? '(computed path)';
}

/** One route as declared, before its place among the others is known. */
interface RouteNode {
  path?: string;
  index: boolean;
  components: string[];
  /** Modules it renders, named by path: a route module, a `lazy` import. */
  modules: string[];
  /** The routes nested under it, which render inside its element. */
  children: Node[];
  /** A route module named by an expression: `route('/home', page)`. */
  computedModule?: boolean;
  /** A config helper's child list, as written. */
  childList?: unknown;
  /** Only a path its children share (`prefix`): no page of its own. */
  group?: boolean;
}

/** `<Route path="/x" element={<Page />}>...</Route>`, and `<Route index ... />`. */
function jsxRoute(
  node: Node,
  names: ReadonlySet<string> = new Set(['Route']),
  arrays: Arrays = NO_ARRAYS,
): RouteNode | undefined {
  if (node.type !== 'JSXElement') return undefined;
  const opening = node.openingElement as Node;
  const name = jsxName(opening.name);
  if (!names.has(name)) return undefined;
  const attributes = new Map<string, unknown>();
  const spreads = new Map(
    jsxSpreads(opening, arrays).map((spread) => [spread.attribute, spread]),
  );
  for (const attribute of opening.attributes as Node[]) {
    if (attribute.type === 'JSXAttribute') {
      attributes.set(jsxName(attribute.name), attribute.value ?? true);
    } else {
      // `<Route {...child} />`: the fields of a known object, in order.
      for (const [key, value] of spreads.get(attribute)?.properties ?? [])
        attributes.set(key, value);
    }
  }
  const raw = attributes.get('path');
  const children: Node[] = [];
  // `<Route path="/admin" children={kids} />` as well as nested children.
  const stack: unknown[] = [attributes.get('children'), node.children];
  const seen = new Set<Node>();
  while (stack.length > 0) {
    const child = stack.pop();
    if (Array.isArray(child)) {
      stack.push(...[...child].reverse());
    } else if (
      isNode(child) &&
      (child.type === 'JSXFragment' ||
        (child.type === 'JSXElement' &&
          /^(?:\w+\.)?Fragment$/.test(
            jsxName((child.openingElement as Node).name),
          )))
    ) {
      // `<>...</>`, `<Fragment>` and `<React.Fragment>` group routes.
      stack.push(child.children);
    } else if (isNode(child) && child.type === 'JSXExpressionContainer') {
      // `{enabled && <Route ... />}`, `{admin ? <Route ... /> : null}`.
      stack.push(child.expression);
    } else if (isNode(child) && child.type === 'ArrayExpression') {
      // `{[<Route key="a" ... />, ...more]}`, and `{childRoutes}`.
      stack.push(child.elements);
    } else if (isNode(child) && child.type === 'Identifier') {
      // `const user = <Route ... />` too.
      const array = arrays(nameOf(child), child.start as number);
      if (
        (array?.type === 'ArrayExpression' || array?.type === 'JSXElement') &&
        !seen.has(array)
      ) {
        seen.add(array);
        stack.push(array);
      }
    } else if (
      isNode(child) &&
      (child.type === 'SpreadElement' || child.type === 'JSXSpreadChild')
    ) {
      stack.push(child.expression ?? child.argument);
    } else if (isNode(child) && child.type === 'LogicalExpression') {
      stack.push(child.right, child.left);
    } else if (isNode(child) && child.type === 'ConditionalExpression') {
      stack.push(child.alternate, child.consequent);
    } else if (isNode(child) && child.type === 'JSXElement') {
      children.push(child);
    }
  }
  return {
    path: routePath(
      isNode(raw) && raw.type === 'JSXExpressionContainer'
        ? raw.expression
        : raw,
    ),
    // `index={false}` is a layout route, not an index one.
    index: jsxTrue(attributes.get('index')),
    components: [
      ...routeComponents(
        attributes.get('element'),
        attributes.get('Component'),
        arrays,
      ),
      ...routeComponents(
        attributes.get('errorElement'),
        attributes.get('ErrorBoundary'),
        arrays,
      ),
      // What shows while the route's data loads on hydration.
      ...routeComponents(
        attributes.get('hydrateFallbackElement'),
        attributes.get('HydrateFallback'),
        arrays,
      ),
      // `lazy={loadRoute}`: a named loader is the route's code too.
      ...routeHandlers(
        attributes.get('loader'),
        attributes.get('action'),
        attributes.get('lazy'),
        // `shouldRevalidate` decides when its data reloads.
        attributes.get('shouldRevalidate'),
        // `middleware: [auth]` runs before it.
        attributes.get('middleware'),
        attributes.get('unstable_middleware'),
        // `handle: { crumb: Crumb }`: what the app reads from it.
        attributes.get('handle'),
      ),
    ],
    // `<Route path="/reports" lazy={() => import('./Reports')} />`.
    modules: [
      ...lazyModules(
        arrays,
        attributes.get('lazy'),
        attributes.get('loader'),
        attributes.get('action'),
        attributes.get('shouldRevalidate'),
        attributes.get('middleware'),
        attributes.get('unstable_middleware'),
        // `handle: { crumb: Crumb }`: what the app reads from it.
        attributes.get('handle'),
      ),
      // `Component={lazy(() => import('./A'))}`: the page it loads.
      ...componentModules(
        arrays,
        attributes.get('element'),
        attributes.get('Component'),
        attributes.get('errorElement'),
        attributes.get('ErrorBoundary'),
        attributes.get('hydrateFallbackElement'),
        attributes.get('HydrateFallback'),
      ),
    ],
    children,
  };
}

/**
 * What `value` holds through any chain of local names (`const a = b;
 * const b = () => import('./B')`), each followed once, so a cycle ends.
 */
function throughAliases(value: unknown, arrays: Arrays): unknown {
  const seen = new Set<Node>();
  let current = unwrapped(value);
  while (
    isNode(current) &&
    current.type === 'Identifier' &&
    !seen.has(current)
  ) {
    seen.add(current);
    current = unwrapped(arrays(nameOf(current), current.start as number));
  }
  return current;
}

/**
 * The modules a route's `lazy` loader imports: `() => import('./Reports')`,
 * or an import anywhere in a loader with a body. Each is the route's page.
 */
function lazyModules(arrays: Arrays, ...loaders: unknown[]): string[] {
  // `lazy: loadA` with `const loadA = () => import('./A')`: the function.
  const resolved = (loader: unknown): unknown[] => {
    let value = unwrapped(
      isNode(loader) && loader.type === 'JSXExpressionContainer'
        ? loader.expression
        : loader,
    );
    value = throughAliases(value, arrays);
    // `middleware: [loadAuth]`: each function in the list.
    return isNode(value) && value.type === 'ArrayExpression'
      ? (value.elements as unknown[]).flatMap(resolved)
      : [value];
  };
  return importsIn(arrays, loaders.flatMap(resolved));
}

/**
 * The modules a rendered route field loads inline:
 * `Component={lazy(() => import('./A'))}`, and `lazy(loadA)` with a
 * `loadA` this file declares.
 */
function componentModules(arrays: Arrays, ...values: unknown[]): string[] {
  return importsIn(arrays, values);
}

/** Every `import('./x')` in `values`, through `lazy(loadA)` loaders. */
function importsIn(arrays: Arrays, values: unknown[]): string[] {
  const modules: string[] = [];
  const stack: unknown[] = [...values];
  const followed = new Set<unknown>();
  while (stack.length > 0) {
    const child = stack.pop();
    if (Array.isArray(child)) {
      stack.push(...child);
      continue;
    }
    if (!isNode(child)) continue;
    if (
      child.type === 'CallExpression' &&
      /^(?:React\.)?lazy$/.test(calleeName(child.callee))
    ) {
      const loader = throughAliases((child.arguments as Node[])[0], arrays);
      if (!followed.has(loader)) {
        followed.add(loader);
        stack.push(loader);
      }
    }
    const source = dynamicSource(child);
    const specifier = source ? literalValue(source) : undefined;
    if (specifier !== undefined) modules.push(specifier);
    for (const [key, value] of Object.entries(child)) {
      if (key === 'loc' || key === 'extra' || key.endsWith('Comments'))
        continue;
      if (typeof value === 'object' && value !== null) stack.push(value);
    }
  }
  return modules;
}

/** `x satisfies T`, `x as const`, `x!`, `(x)`: the `x` beneath. */
function unwrapped(value: unknown): unknown {
  let node = value;
  while (
    isNode(node) &&
    /^(?:TSSatisfiesExpression|TSAsExpression|TSNonNullExpression|TSTypeAssertion|ParenthesizedExpression)$/.test(
      node.type,
    )
  ) {
    node = node.expression;
  }
  return node;
}

/**
 * The `type` nodes a children list holds: `[...]`, `kids` and
 * `[...kids, x]`, with `kids` an array this file declares, through both
 * branches of `a ? [...] : [...]` and `a && [...]`.
 */
function arrayItems(value: unknown, arrays: Arrays, type: string): Node[] {
  const items: Node[] = [];
  const pending: unknown[] = [value];
  const seen = new Set<Node>();
  while (pending.length > 0) {
    const item = unwrapped(pending.shift());
    if (!isNode(item) || seen.has(item)) continue;
    seen.add(item);
    if (item.type === type) items.push(item);
    else if (item.type === 'ArrayExpression') {
      pending.unshift(...(item.elements as unknown[]));
    } else if (item.type === 'SpreadElement') pending.unshift(item.argument);
    else if (item.type === 'ConditionalExpression') {
      pending.unshift(item.consequent, item.alternate);
    } else if (item.type === 'LogicalExpression') {
      pending.unshift(item.left, item.right);
    } else if (item.type === 'Identifier') {
      // `[user]` with `const user = { path: 'users', ... }` too.
      const array = arrays(nameOf(item), item.start as number);
      if (array?.type === 'ArrayExpression' || array?.type === type)
        pending.unshift(array);
    }
  }
  return items;
}

/**
 * An object's fields by name, a later one winning, with those it spreads
 * in from an object written there or declared in the file
 * (`{ path: '/admin', ...shared }`), and the objects it spread.
 */
function objectFields(
  node: Node,
  arrays: Arrays,
  seen = new Set<Node>([node]),
): { properties: Map<string, unknown>; spreads: Node[] } {
  const properties = new Map<string, unknown>();
  const spreads: Node[] = [];
  for (const property of node.properties as Node[]) {
    // `['path']: '/x'`: a computed key whose value is plain.
    const key = property.computed
      ? literalValue(property.key)
      : nameOf(property.key);
    if (property.type === 'ObjectProperty' && key !== undefined) {
      properties.set(key, property.value);
    } else if (property.type === 'ObjectMethod' && key !== undefined) {
      // `loader() { return fetchUsers(); }`: the method is the value.
      properties.set(key, property);
    } else if (property.type === 'SpreadElement') {
      let source = unwrapped(property.argument);
      if (isNode(source) && source.type === 'Identifier') {
        source = arrays(nameOf(source), source.start as number);
      }
      if (
        !isNode(source) ||
        source.type !== 'ObjectExpression' ||
        seen.has(source)
      )
        continue;
      seen.add(source);
      const inner = objectFields(source, arrays, seen);
      spreads.push(source, ...inner.spreads);
      for (const [key, value] of inner.properties) properties.set(key, value);
    }
  }
  return { properties, spreads };
}

/** Whether a route object, or one under it, renders a component. */
function rendersRoute(node: Node, arrays: Arrays): boolean {
  const { properties } = objectFields(node, arrays);
  return (
    RENDERS.some((key) => properties.has(key)) ||
    arrayItems(properties.get('children'), arrays, 'ObjectExpression').some(
      (child) => rendersRoute(child, arrays),
    )
  );
}

/** `{ path: '/x', element: <Page />, children: [...] }`, in any order. */
function objectRoute(
  node: Node,
  arrays: Arrays = NO_ARRAYS,
): RouteNode | undefined {
  if (node.type !== 'ObjectExpression') return undefined;
  const { properties } = objectFields(node, arrays);
  const path = routePath(properties.get('path'));
  const index = properties.get('index');
  const isIndex =
    isNode(index) && index.type === 'BooleanLiteral' && index.value === true;
  const children = arrayItems(
    properties.get('children'),
    arrays,
    'ObjectExpression',
  );
  const components = [
    ...routeComponents(
      properties.get('element'),
      properties.get('Component'),
      arrays,
    ),
    ...routeComponents(
      properties.get('errorElement'),
      properties.get('ErrorBoundary'),
      arrays,
    ),
    ...routeComponents(
      properties.get('hydrateFallbackElement'),
      properties.get('HydrateFallback'),
      arrays,
    ),
    ...routeHandlers(
      properties.get('loader'),
      properties.get('action'),
      properties.get('lazy'),
      // `shouldRevalidate` decides when its data reloads.
      properties.get('shouldRevalidate'),
      // `middleware: [auth]` runs before it.
      properties.get('middleware'),
      properties.get('unstable_middleware'),
      // `handle: { crumb: Crumb }`: what the app reads from it.
      properties.get('handle'),
    ),
  ];
  // A layout object has no path of its own, but renders its children.
  const modules = [
    ...lazyModules(
      arrays,
      properties.get('lazy'),
      properties.get('loader'),
      properties.get('action'),
      properties.get('shouldRevalidate'),
      properties.get('middleware'),
      properties.get('unstable_middleware'),
      // `handle: { crumb: Crumb }`: what the app reads from it.
      properties.get('handle'),
    ),
    // `Component: lazy(() => import('./A'))`: the page it loads.
    ...componentModules(
      arrays,
      properties.get('element'),
      properties.get('Component'),
      properties.get('errorElement'),
      properties.get('ErrorBoundary'),
      properties.get('hydrateFallbackElement'),
      properties.get('HydrateFallback'),
    ),
  ];
  // A pathless group with only children (`{ children: [...] }`) counts
  // when one of them is a route.
  if (
    path === undefined &&
    !isIndex &&
    !(
      children.length &&
      (components.length ||
        modules.length ||
        children.some((child) => objectRoute(child, arrays)))
    )
  )
    return undefined;
  return { path, index: isIndex, components, modules, children };
}

/**
 * The routes under `node`, each with its full path (`/docs` and `intro`
 * make `/docs/intro`) and every component it renders through: its own and
 * those of the layouts it is nested in, so a change to a layout reaches
 * every route under it.
 */
function collectRoutes(
  node: Node,
  base: string,
  layouts: { components: string[]; modules: string[] },
  read: (node: Node) => RouteNode | undefined,
  nested: Set<Node>,
  out: RouteDeclaration[],
): void {
  const route = read(node);
  if (!route) return;
  const full =
    route.path === undefined
      ? base
      : route.path.startsWith('/') || base === ''
        ? route.path
        : `${base.replace(/\/$/, '')}/${route.path}`;
  const through = {
    components: [...layouts.components, ...route.components],
    modules: [...layouts.modules, ...route.modules],
  };
  // A leaf with no component (`<Route path="/health" />`, an action only)
  // still answers its URL: it is kept, with its router as its file. A
  // componentless parent only groups its children.
  if (
    (route.path !== undefined || route.index) &&
    !route.group &&
    (through.components.length + through.modules.length > 0 ||
      route.children.length === 0)
  ) {
    out.push({ at: node.start, path: full || '(index)', ...through });
  }
  for (const child of route.children) {
    nested.add(child);
    collectRoutes(child, full, through, read, nested, out);
  }
}

/**
 * A route-config helper call: `index(file)`, `route(path, file, options?,
 * children?)`, `layout(file, options?, children)`, `prefix(path, children)`. A file is named from
 * the app directory, the config's own.
 */
function helperRoute(
  node: Node,
  helpers: Map<string, string>,
  arrays: Arrays = NO_ARRAYS,
  callee = isNode(node.callee) ? calleeName(node.callee) : '',
): RouteNode | undefined {
  if (node.type !== 'CallExpression' || !isNode(node.callee)) return undefined;
  const helper = helpers.get(callee);
  if (!helper) return undefined;
  const args = node.arguments as Node[];
  // `route(path, file, children)`, `layout(file, children)` and
  // `prefix(path, children)`; `[...prefix(...)]` and a declared array too.
  // `route(path, file, options, children)` and `layout(file, options,
  // children)` too: options are an object, children a list.
  const childrenAt = (at: number) =>
    args.length > at + 1 || args[at]?.type === 'ObjectExpression'
      ? args[at + 1]
      : args[at];
  const childList =
    helper === 'route'
      ? childrenAt(2)
      : helper === 'layout'
        ? childrenAt(1)
        : helper === 'prefix'
          ? args[1]
          : undefined;
  const children = arrayItems(childList, arrays, 'CallExpression');
  const module = (value: unknown): string[] => {
    const file = literalValue(value);
    if (file === undefined) return [];
    return [/^\.{0,2}\//.test(file) ? file : `./${file}`];
  };
  const moduleArgument =
    helper === 'route' ? args[1] : helper === 'prefix' ? undefined : args[0];
  const computedModule =
    isNode(moduleArgument) && literalValue(moduleArgument) === undefined;
  const route = { ...helperRouteOf(helper, args, module, children), childList };
  return computedModule ? { ...route, computedModule } : route;
}

function helperRouteOf(
  helper: string,
  args: Node[],
  module: (value: unknown) => string[],
  children: Node[],
): RouteNode {
  switch (helper) {
    case 'index':
      return {
        index: true,
        components: [],
        modules: module(args[0]),
        children: [],
      };
    case 'route':
      return {
        path: routePath(args[0]),
        index: false,
        components: [],
        modules: module(args[1]),
        children,
      };
    case 'layout':
      return {
        index: false,
        components: [],
        modules: module(args[0]),
        children,
      };
    default:
      return {
        path: routePath(args[0]),
        index: false,
        components: [],
        modules: [],
        children,
        group: true,
      };
  }
}

function calleeName(node: unknown): string {
  if (!isNode(node)) return '';
  if (node.type === 'Identifier') return node.name as string;
  if (node.type === 'MemberExpression' && !node.computed) {
    return `${calleeName(node.object)}.${nameOf(node.property)}`;
  }
  return '';
}

/**
 * The same references read from the text, for a script the parser cannot
 * read. `code` is the script with its comments blanked.
 */
function textReferences(code: string): Reference[] {
  const found: Reference[] = [];
  const lazy = new Map<number, string>();
  for (const match of code.matchAll(DYNAMIC_IMPORT)) {
    const before = code.slice(Math.max(0, match.index! - 120), match.index!);
    const name = LAZY.exec(before)?.[1];
    if (name) lazy.set(match.index!, name);
  }
  for (const match of code.matchAll(STATIC_IMPORT)) {
    const clause = match[2];
    found.push({
      at: match.index! + match[0].indexOf('import'),
      specifier: match[4]!,
      names: importedNames(clause),
      kind: clause ? 'static' : 'side-effect',
      locals: clause ? localBindings(clause) : [],
    });
  }
  for (const match of code.matchAll(RE_EXPORT)) {
    found.push({
      at: match.index! + match[0].indexOf('export'),
      specifier: match[3]!,
      names: importedNames(match[1]),
      kind: 'reexport',
      locals: [],
    });
  }
  for (const match of code.matchAll(DYNAMIC_IMPORT)) {
    const argument = match[1]!;
    if (argument === '') continue;
    const literal = /^(['"`])([^'"`$]+)\1$/.exec(argument);
    const name = lazy.get(match.index!);
    found.push({
      at: match.index!,
      ...(literal ? { specifier: literal[2]! } : { reason: RUN_TIME }),
      names: ['*'],
      kind: 'dynamic',
      locals: literal && name ? [name] : [],
    });
  }
  for (const match of code.matchAll(REQUIRE)) {
    const argument = match[1]!;
    if (argument === '') continue;
    const literal = /^(['"`])([^'"`$]+)\1$/.exec(argument);
    found.push({
      at: match.index!,
      ...(literal ? { specifier: literal[2]! } : { reason: RUN_TIME }),
      names: ['*'],
      kind: 'static',
      locals: [],
    });
  }
  for (const match of code.matchAll(GLOB)) {
    found.push({
      at: match.index!,
      names: [],
      kind: 'dynamic',
      locals: [],
      reason: A_GLOB,
    });
  }
  for (const match of code.matchAll(URL_RUN_TIME)) {
    if (/^(['"])[^'"\n]+\1$/.test(match[1]!)) continue;
    found.push({
      at: match.index!,
      names: [],
      kind: 'side-effect',
      locals: [],
      reason: RUN_TIME,
    });
  }
  for (const match of code.matchAll(URL_ASSET)) {
    found.push({
      at: match.index!,
      specifier: urlRelative(match[2]!),
      names: [],
      kind: 'side-effect',
      locals: [],
    });
  }
  return found.sort((a, b) => a.at - b.at);
}

/**
 * Every import between a project's files, the routes its router declares,
 * and every reference it could not follow.
 */
export function importGraph(
  files: readonly { path: string; content: string }[],
): ImportGraph {
  const sources = files.filter(
    (file) =>
      SCRIPT.test(file.path) || STYLE.test(file.path) || HTML.test(file.path),
  );
  const all = files.map((file) => ({ path: file.path, content: '' }));
  const aliases = projectAliases([...files]);
  const edges: ImportEdge[] = [];
  const unfollowed: UnfollowedReference[] = [];
  const routes: ImportGraph['routes'] = [];

  // A path as the preview's bundler finds it: the file named, then with
  // each extension in its order, then a directory's index, then the bare
  // name (apps/web/src/browser-preview/bundle.ts, `find`).
  const paths = new Set(all.map((file) => file.path));
  const previewFind = (path: string): string | undefined => {
    const base = normalizePath(path);
    if (paths.has(base) && /\.\w+$/.test(base)) return base;
    for (const tail of ['', '/index']) {
      for (const extension of PREVIEW_EXTENSIONS) {
        if (paths.has(`${base}${tail}${extension}`)) {
          return `${base}${tail}${extension}`;
        }
      }
    }
    return paths.has(base) ? base : undefined;
  };
  // A page's URL: the file at that path, or under `public/` from the root.
  const exactFile = (from: string, specifier: string): string | undefined => {
    const bare = specifier.replace(/[?#].*$/, '');
    if (bare.startsWith('/')) {
      const path = normalizePath(bare);
      return paths.has(path)
        ? path
        : paths.has(`public/${path}`)
          ? `public/${path}`
          : undefined;
    }
    const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
    const path = normalizePath(`${dir}/${bare}`);
    return paths.has(path) ? path : undefined;
  };
  // `/src/x` in a script is the project root in Vite (as is `./x` from
  // index.html), and a file only under `public/` is served there too. An
  // alias, and `./x.js` naming `x.ts`, go to the shared resolver.
  const resolveOne = (from: string, bare: string): string | undefined => {
    if (bare.startsWith('/')) {
      return (
        previewFind(bare) ??
        resolveModule(all, '', `.${bare}`, aliases)?.path ??
        previewFind(`public${bare}`)
      );
    }
    const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
    if (/^\.{1,2}\//.test(bare)) {
      return (
        previewFind(`${dir}/${bare}`) ??
        resolveModule(all, from, bare, aliases)?.path
      );
    }
    // An alias (`@/Widget`): each place it may point, in the project's
    // order, each in the preview's extension order.
    for (const alias of aliases) {
      const rest = aliasRest(alias, bare);
      if (rest === undefined) continue;
      for (const target of alias[1]) {
        const found = previewFind(`${target}/${rest}`);
        if (found) return found;
      }
    }
    return resolveModule(all, from, bare, aliases)?.path;
  };
  // A root-relative URL in a sheet: the preview's stylesheet loader reads
  // `/x` from the project root first, then `public/x`.
  const fromRoot = (bare: string): string | undefined =>
    resolveModule(all, '', `.${bare}`, aliases)?.path ??
    resolveModule(all, '', `./public${bare}`, aliases)?.path;
  const resolve = (from: string, specifier: string): string | undefined => {
    const bare = withoutQuery(specifier);
    if (!STYLE.test(from)) return resolveOne(from, bare);
    if (bare.startsWith('/')) {
      for (const candidate of sheetCandidates(bare, from)) {
        const found = fromRoot(candidate);
        if (found) return found;
      }
      return undefined;
    }
    // A stylesheet names a sheet as Sass does: with or without its
    // extension, as a `_partial`, or a directory's `_index`.
    for (const candidate of sheetCandidates(bare, from)) {
      const found = resolveOne(from, candidate);
      if (found) return found;
    }
    return undefined;
  };

  // The project's modules that re-export the router
  // (`export { Route } from 'react-router-dom'`, `export * from ...`),
  // directly or through another such module: what each exports of it.
  const barrels = new Map<string, RouterExports>();
  const own = new Map<string, Set<string>>();
  const reExports = files
    .filter((file) => SCRIPT.test(file.path))
    .flatMap((file) => {
      // `// export * from 'react-router-dom'` re-exports nothing.
      const { comments, strings } = lexicalRanges(file.content, true);
      const code = blanked(file.content, comments);
      const named = new Set<string>();
      // `export const { Route } = widgets`: each name it binds.
      for (const pattern of code.matchAll(EXPORTED_PATTERN)) {
        if (inside(strings, pattern.index!)) continue;
        for (const name of patternNames(
          code.slice(pattern.index! + pattern[0].length - 1),
        ))
          named.add(name);
      }
      // `export type Route = ...` names a type, beside the router's
      // runtime `Route`: it hides only the type the router exports.
      const typeOnly = (name: string, type: boolean) =>
        type && name !== 'RouteObject';
      for (const match of code.matchAll(OWN_EXPORT)) {
        if (inside(strings, match.index!)) continue;
        if (
          match[1] &&
          !typeOnly(match[1], /\b(?:interface|type)\s+[\w$]+$/.test(match[0]))
        )
          named.add(match[1]);
        // `export const Wizard = makeWizard(), Route = Wizard`: each one.
        if (match[1] && /\b(?:const|let|var)\s+[\w$]+$/.test(match[0]))
          for (const name of laterDeclarators(
            code,
            match.index! + match[0].length,
            strings,
          ))
            named.add(name);
        const listType = /^export\s*type\b/.test(match[0]);
        for (const entry of (match[2] ?? '').split(','))
          for (const [, exported] of exportPairs(entry))
            if (!typeOnly(exported, listType || /^\s*type\s/.test(entry)))
              named.add(exported);
      }
      const found = [...code.matchAll(ROUTER_RE_EXPORT)]
        .filter((match) => !inside(strings, match.index!))
        .map((match) => ({
          path: file.path,
          source: match[3]!,
          // `[imported, exported]` pairs (`*` for the whole namespace);
          // none for `export *`.
          names: match[1]
            ? [['*', match[1]] as const]
            : match[2] === undefined
              ? undefined
              : // `export type { Route } from './types'`: as above.
                match[2]
                  .split(',')
                  .flatMap((entry) =>
                    exportPairs(entry).filter(
                      ([imported]) =>
                        !typeOnly(
                          imported,
                          /^export\s*type\b/.test(match[0]) ||
                            /^\s*type\s/.test(entry),
                        ),
                    ),
                  ),
        }));
      // `import { Route } from 'react-router-dom'; export { Route };`: a
      // re-export in two statements.
      const imported = new Map<string, { source: string; name: string }>();
      for (const match of code.matchAll(NAMED_IMPORT)) {
        if (inside(strings, match.index!)) continue;
        for (const [name, local] of exportPairs(match[1]!))
          imported.set(local, { source: match[2]!, name });
      }
      for (const match of code.matchAll(NAMESPACE_IMPORT)) {
        if (inside(strings, match.index!)) continue;
        imported.set(match[1]!, { source: match[2]!, name: '*' });
      }
      // `import R from './nav'`: the barrel's default.
      for (const match of code.matchAll(DEFAULT_IMPORT)) {
        if (inside(strings, match.index!)) continue;
        imported.set(match[1]!, { source: match[2]!, name: 'default' });
      }
      // `import { Route } from 'react-router-dom'; export default Route;`.
      for (const match of code.matchAll(DEFAULT_EXPORT)) {
        if (inside(strings, match.index!)) continue;
        const from = imported.get(match[1]!);
        if (from)
          found.push({
            path: file.path,
            source: from.source,
            names: [[from.name, 'default'] as const],
          });
      }
      for (const match of code.matchAll(OWN_EXPORT)) {
        if (inside(strings, match.index!)) continue;
        for (const [local, exported] of exportPairs(match[2] ?? '')) {
          const from = imported.get(local);
          if (from)
            found.push({
              path: file.path,
              source: from.source,
              names: [[from.name, exported] as const],
            });
        }
      }
      for (const each of found)
        for (const [, exported] of each.names ?? []) named.add(exported);
      own.set(file.path, named);
      return found;
    });
  const router: RouterExports = {
    all: true,
    names: new Map(),
    hidden: new Set(),
  };
  // Names two `export *` give different origins: neither, as in ES
  // modules, and settled so the loop below ends.
  const ambiguous = new Map<string, Set<string>>();
  for (let changed = true; changed;) {
    changed = false;
    for (const each of reExports) {
      const from = /^react-router(?:-dom)?$/.test(each.source)
        ? router
        : barrels.get(resolve(each.path, each.source) ?? '');
      if (!from) continue;
      const into = barrels.get(each.path) ?? {
        all: false,
        names: new Map(),
        hidden: new Set(own.get(each.path)),
      };
      if (!each.names && from.all && !into.all) {
        into.all = true;
        changed = true;
      }
      if (!each.names) {
        // What `export *` brings in, the source's own names hide too.
        for (const name of from.hidden) {
          if (into.hidden.has(name) || into.names.has(name)) continue;
          into.hidden.add(name);
          changed = true;
        }
      }
      const pairs = each.names
        ? each.names.flatMap(([imported, exported]) => [
            [exported, routerExport(from, imported)] as const,
            // `export * as nav from './inner'` of a barrel that names only
            // some of the router (`export { Route }`): `nav.Route`, each by
            // name. And `export { nav }` of such a namespace passes them on.
            ...[...from.names]
              .filter(
                ([name]) =>
                  (imported === '*' && !from.all) ||
                  name.startsWith(`${imported}.`),
              )
              .map(
                ([name, original]) =>
                  [
                    imported === '*'
                      ? `${exported}.${name}`
                      : `${exported}${name.slice(imported.length)}`,
                    original,
                  ] as const,
              ),
          ])
        : [...from.names].filter(([name]) => !own.get(each.path)!.has(name));
      const unsure = ambiguous.get(each.path) ?? new Set<string>();
      for (const [name, original] of pairs) {
        if (original === undefined || into.names.get(name) === original)
          continue;
        if (!each.names && unsure.has(name)) continue;
        if (!each.names && into.names.has(name)) {
          into.names.delete(name);
          into.hidden.add(name);
          unsure.add(name);
          ambiguous.set(each.path, unsure);
          changed = true;
          continue;
        }
        into.names.set(name, original);
        changed = true;
      }
      if (into.all || into.names.size > 0) barrels.set(each.path, into);
    }
  }

  for (const file of sources) {
    const lineAt = lineFinder(file.content);
    const style = STYLE.test(file.path);
    const html = HTML.test(file.path);
    const parsed =
      style || html
        ? undefined
        : parsedScript(file, (specifier) =>
            barrels.get(resolve(file.path, specifier) ?? ''),
          );
    // Comments blanked at their own length: indexes, and so lines, stay
    // the file's own.
    const lexical =
      parsed || html
        ? undefined
        : lexicalRanges(file.content, !/\.css$/i.test(file.path));
    const page = html
      ? file.content.replace(/<!--[\s\S]*?-->/g, (comment) =>
          comment.replace(/[^\n]/g, ' '),
        )
      : '';
    // A script or style body is raw text: markup in it is no tag.
    const code = html
      ? rawTextBodies(page, () => false, true)
      : blanked(file.content, parsed?.comments ?? lexical!.comments);
    // Without the parser, text in a string or template literal (a code
    // sample a page shows) is no statement.
    const literal = (at: number) => inside(lexical?.strings ?? [], at);
    const references: Reference[] = html
      ? [...htmlReferences(code), ...inlineReferences(page)].sort(
          (a, b) => a.at - b.at,
        )
      : style
        ? [
            ...[...code.matchAll(CSS_IMPORT)].map((match) => {
              const specifier = match[2] ?? match[3] ?? match[5]!;
              // `@import "@{dir}/theme.less"`: a path built from a variable.
              return /[@#]\{/.test(specifier)
                ? {
                    at: match.index!,
                    specifier: undefined,
                    reason: STYLE_VARIABLE,
                  }
                : { at: match.index!, specifier };
            }),
            // `@import @theme;`: a Less variable holding the path.
            ...[...code.matchAll(STYLE_VARIABLE_IMPORT)].map((match) => ({
              at: match.index!,
              specifier: undefined,
              reason: STYLE_VARIABLE,
            })),
            ...(/\.(scss|sass)$/i.test(file.path)
              ? [...code.matchAll(SASS_MODULE)].map((match) => ({
                  at: match.index!,
                  specifier: match[2]!,
                }))
              : []),
          ]
            // `content: "@import './x.css'"` shows the text; it imports nothing.
            .filter((match) => !literal(match.at))
            // `@use 'tokens'` is a sheet beside this one before it is a
            // package; `sass:math` is a built-in.
            .map((match) =>
              match.specifier !== undefined &&
              !local(match.specifier, aliases) &&
              !/^[\w-]+:/.test(match.specifier) &&
              resolve(file.path, `./${match.specifier}`)
                ? { ...match, specifier: `./${match.specifier}` }
                : match,
            )
            .sort((a, b) => a.at - b.at)
            .map((match) => ({
              ...match,
              names: [],
              kind: 'side-effect' as const,
              locals: [],
            }))
        : (parsed?.references ??
          textReferences(code).filter((reference) => !literal(reference.at)));
    // Every file a local name may load: a conditional `lazy` loads either.
    const bindings = new Map<string, string[]>();
    for (const reference of references) {
      const line = lineAt(reference.at);
      const text = statementAt(code, reference.at);
      const { specifier } = reference;
      if (specifier === undefined) {
        unfollowed.push({
          path: file.path,
          line,
          text,
          reason: reference.reason ?? RUN_TIME,
        });
        continue;
      }
      if (!local(withoutQuery(specifier), aliases)) continue;
      const to = reference.exact
        ? exactFile(file.path, specifier)
        : resolve(file.path, specifier);
      if (!to && reference.optional) continue;
      if (!to) {
        unfollowed.push({
          path: file.path,
          line,
          text,
          reason: `"${specifier}" names no file in the project`,
        });
        continue;
      }
      edges.push({
        from: file.path,
        to,
        names: reference.names,
        kind: reference.kind,
        line,
      });
      for (const name of reference.locals) {
        bindings.set(name, [...(bindings.get(name) ?? []), to]);
      }
    }
    if (html) continue;
    if (style) {
      // `url(...)` outside an `@import`: the fonts and images the sheet
      // loads. Bare is beside the sheet, and `/x` is the root, then `public/x`.
      const imports = [...code.matchAll(CSS_IMPORT)].map((match) => ({
        start: match.index!,
        end: match.index! + match[0].length,
      }));
      for (const match of code.matchAll(CSS_URL)) {
        const at = match.index!;
        const specifier = withoutQuery(match[2] ?? match[3]!).replace(
          /#.*$/,
          '',
        );
        // `url($hero)`, `url(@hero)`, `url("#{$base}/x.png")`: a Sass or
        // Less value, set elsewhere.
        if (/^[$@]|#\{/.test(match[2] ?? match[3]!) && !literal(at)) {
          unfollowed.push({
            path: file.path,
            line: lineAt(at),
            text: match[0],
            reason: STYLE_VARIABLE,
          });
          continue;
        }
        if (
          specifier === '' ||
          /^(?:[a-z][\w+.-]*:|\/\/)/i.test(specifier) ||
          literal(at) ||
          imports.some((range) => at >= range.start && at < range.end)
        )
          continue;
        const bare = local(specifier, aliases) ? specifier : `./${specifier}`;
        const to = bare.startsWith('/')
          ? fromRoot(bare)
          : resolveOne(file.path, bare);
        if (!to) continue;
        edges.push({
          from: file.path,
          to,
          names: [],
          kind: 'side-effect',
          line: lineAt(at),
        });
      }
      continue;
    }
    const declarations =
      parsed?.routes ?? textRoutes(code).filter((route) => !literal(route.at));
    const declared = (name: string) =>
      parsed
        ? parsed.declared.has(name)
        : new RegExp(
            `\\b(?:function|const|let|class)\\s+${name.replace(/\$/g, '\\$')}\\b`,
          ).test(code);
    // A framework app's `root` module renders around every configured route,
    // though no config names it.
    const root = parsed?.framework ? resolve(file.path, './root') : undefined;
    for (const { path, components, modules = [] } of declarations) {
      const targets = new Set<string>(root ? [root] : []);
      for (const specifier of modules) {
        const target = resolve(file.path, specifier);
        if (target) targets.add(target);
      }
      for (const component of components) {
        const found =
          bindings.get(component) ??
          bindings.get(component.split('.')[0]!) ??
          // A component declared in the router's own file.
          (declared(component) ? [file.path] : []);
        for (const target of found) targets.add(target);
      }
      // `<Route path="/old" element={<Navigate to="/new" />} />`: a package
      // component, rendered from the router's own file.
      if (targets.size === 0) targets.add(file.path);
      for (const target of targets) {
        routes.push({ path, file: target, definedIn: file.path });
      }
    }
  }
  return { edges, unfollowed, routes };
}

/**
 * React Router's routes read from the text, for a script the parser cannot
 * read: as JSX (`<Route path="/x" element={<Page />}`) or as objects
 * (`{ path: '/x', element: <Page /> }`, `Component: Page`).
 */
function textRoutes(code: string): RouteDeclaration[] {
  const found: RouteDeclaration[] = [];
  const add = (at: number, path: string, component: string | undefined) => {
    if (component) found.push({ at, path, components: [component] });
  };
  for (const match of code.matchAll(/<Route\b([^>]*?)\/?>/g)) {
    const attributes = match[1]!;
    const path = /\bpath\s*=\s*(?:\{\s*)?(['"`])([^'"`]*)\1/.exec(attributes);
    const index = /\bindex\b(?!\s*=\s*\{\s*false\b)/.test(attributes);
    const element =
      /\belement\s*=\s*\{\s*<([\w$.]+)/.exec(attributes) ??
      /\bComponent\s*=\s*\{\s*([\w$.]+)/.exec(attributes);
    if (path || index) add(match.index!, path?.[2] ?? '(index)', element?.[1]);
  }
  // An object with `path` or `index: true`, in any order.
  for (const match of code.matchAll(
    /\b(?:path\s*:\s*(['"`])([^'"`]*)\1|index\s*:\s*true\b)/g,
  )) {
    const open = code.lastIndexOf('{', match.index!);
    if (open === -1 || code.slice(open, match.index!).includes('}')) continue;
    const close = code.slice(match.index!).search(/[{}]/);
    const object = code.slice(
      open,
      close === -1 ? undefined : match.index! + close,
    );
    const path = /\bpath\s*:\s*(['"`])([^'"`]*)\1/.exec(object);
    // An object with both is read once, at its path.
    if (match[2] === undefined && path) continue;
    const element =
      /\belement\s*:\s*<([\w$.]+)/.exec(object) ??
      /\bComponent\s*:\s*([\w$.]+)/.exec(object);
    add(open, path?.[2] ?? '(index)', element?.[1]);
  }
  return found.sort((a, b) => a.at - b.at);
}

export interface Dependents {
  /** The files asked about that the project has. */
  files: string[];
  /** Files asked about that the project does not have. */
  missing: string[];
  /** Files that import one of them directly, and what each takes. */
  direct: { path: string; imports: string; names: string[]; line: number }[];
  /** Files that reach one of them only through other files, and the first step. */
  indirect: { path: string; via: string }[];
  /** Routes whose page is one of these files or depends on one. */
  routes: { path: string; file: string; definedIn: string }[];
  /**
   * References nothing here could follow. Any of them may load one of these
   * files, so the lists above are complete only when this is empty.
   */
  unfollowed: UnfollowedReference[];
}

/** What depends on `paths` in this project, directly and through other files. */
export function dependentsOf(
  files: readonly { path: string; content: string }[],
  paths: readonly string[],
  graph: ImportGraph = importGraph(files),
): Dependents {
  const present = new Set(files.map((file) => file.path));
  const asked = [...new Set(paths)];
  const targets = asked.filter((path) => present.has(path));
  const changed = new Set(targets);

  const direct = graph.edges
    .filter((edge) => changed.has(edge.to) && !changed.has(edge.from))
    .map((edge) => ({
      path: edge.from,
      imports: edge.to,
      names: edge.names,
      line: edge.line,
    }))
    .sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);

  // Breadth first, so each file's `via` is its shortest way in.
  const reached = new Map<string, string>();
  const queue = [...new Set(direct.map((entry) => entry.path))];
  for (const path of queue) reached.set(path, path);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of graph.edges) {
      if (edge.to !== current) continue;
      if (changed.has(edge.from) || reached.has(edge.from)) continue;
      reached.set(edge.from, current);
      queue.push(edge.from);
    }
  }
  const directPaths = new Set(direct.map((entry) => entry.path));
  const indirect = [...reached]
    .filter(([path]) => !directPaths.has(path))
    .map(([path, via]) => ({ path, via }))
    .sort((a, b) => a.path.localeCompare(b.path));

  const affected = new Set([...changed, ...reached.keys()]);
  return {
    files: targets,
    missing: asked.filter((path) => !present.has(path)),
    direct,
    indirect,
    // A route renders an affected file, or is declared in a changed one.
    // A router that only imports a changed page declares nothing new.
    routes: graph.routes.filter(
      (route) => affected.has(route.file) || changed.has(route.definedIn),
    ),
    unfollowed: graph.unfollowed,
  };
}
