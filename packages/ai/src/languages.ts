import type { ProjectFile } from '@vibld/core';

import { importSpecifiers, importTarget, mentions } from './backdrops.ts';

/**
 * Sites in more than one language (D210).
 *
 * Asked for English and Spanish, a build writes per-language routes
 * (/about, /es/about), the copy of each language, the `hreflang` links
 * search engines read, and a switcher, as plain code in the project with
 * no runtime library. The copy is the model's: one file of text per
 * language, written as TypeScript (`src/locales/en.ts`, `src/locales/es.ts`)
 * so a translation that misses a key fails the type check instead of
 * showing an empty heading, and so a project from before this can take a
 * second language without a tsconfig.json that reads JSON.
 *
 * What a model gets wrong from memory is the part around the copy: which
 * language a path is in, links that keep it, a switcher that lands on the
 * same page in the other language, `<html lang>`, and the alternate links
 * for every language and x-default. That part is one file Vibld writes,
 * `I18N_SOURCE`, on the terms of the 3D stage (D205, `scenes.ts`): it is
 * added to the project when a file imports it (`i18nFiles`), and the model
 * never plans, writes or edits it.
 *
 * Routing goes through it too. A generated site routes in its own
 * src/App.tsx, and the browser preview cannot change its address
 * (`apps/web/src/browser-preview/document.ts` drops the URL of a
 * pushState), so the file keeps the current path itself, takes the
 * address once at load and on back and forward, and gives pages the path
 * without its language to route on. A page written alone links with its
 * Link and gets the right language without knowing the others.
 */

/** Where the file goes, and what a project imports it as. */
export const I18N_PATH = 'src/lib/i18n.tsx';
export const I18N_IMPORT = '@/lib/i18n';

export const I18N_SOURCE = String.raw`/**
 * The languages of this site: which one a path is in, links that keep it,
 * the switcher, <html lang> and the hreflang links. Written by Vibld: edit
 * the text in src/locales and the pages, not this file.
 *
 * The first language is the default and lives at the root (/about); every
 * other one under its code (/es/about). Wrap the app in <I18nProvider>,
 * route on usePath()'s path, link with <Link to="/about">, and read the
 * current language's text from useI18n<Messages>().messages.
 */
import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';

export interface Language {
  /** The code in the address and in hreflang, such as "en" or "pt-BR". */
  code: string;
  /** The language's name in that language, such as "Español". */
  name: string;
  /** "rtl" for a right-to-left language; read from the code when absent. */
  dir?: 'ltr' | 'rtl';
}

const RIGHT_TO_LEFT = ['ar', 'he', 'fa', 'ur', 'yi', 'ps', 'dv', 'ckb', 'sd', 'ug'];

/** The direction a language is written in. */
export function directionOf(language: Language | undefined): 'ltr' | 'rtl' {
  if (language?.dir) return language.dir;
  const base = (language?.code ?? '').toLowerCase().split('-')[0] ?? '';
  return RIGHT_TO_LEFT.includes(base) ? 'rtl' : 'ltr';
}

export interface I18n<M> {
  /** The code of the language the page is in. */
  locale: string;
  /** Every language, the default first. */
  languages: readonly Language[];
  /** The current language's text. */
  messages: M;
  /** The current path without its language, such as "/about". */
  path: string;
  /** A path in the current language, or in the one named. */
  href: (to: string, locale?: string) => string;
  /** Go to a path in the current language. */
  navigate: (to: string) => void;
}

// The path the page shows. Read from the address at load and on back and
// forward, and set by navigate, which also writes the address where the
// browser lets it.
let current = '/';
const listeners = new Set<() => void>();

function addressPath(): string {
  if (typeof window === 'undefined') return '/';
  const path = window.location.pathname;
  return path.startsWith('/') ? path : '/';
}

if (typeof window !== 'undefined') {
  current = addressPath();
  window.addEventListener('popstate', (event) => {
    // The path each entry was pushed with, which is the one to restore
    // where the address could not change (the browser preview).
    const state: unknown = event.state;
    const pushed =
      state && typeof state === 'object'
        ? (state as { i18nPath?: unknown }).i18nPath
        : undefined;
    current = typeof pushed === 'string' ? pushed : addressPath();
    for (const listener of listeners) listener();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// replace: in place of the current entry, as a server's redirect would,
// so Back does not return to it.
function go(to: string, replace = false): void {
  // The path alone: a query string or a hash is not part of the route.
  const path = to.split(/[?#]/)[0] || '/';
  const hash = to.includes('#') ? to.slice(to.indexOf('#')) : '';
  if (path === current && !to.includes('?')) {
    if (hash) window.location.hash = hash;
    return;
  }
  current = path;
  try {
    const state = { i18nPath: path };
    if (replace) window.history.replaceState(state, '', to);
    else window.history.pushState(state, '', to);
  } catch {
    // An address the page cannot take: the path above still changes.
  }
  window.scrollTo(0, 0);
  for (const listener of listeners) listener();
}

/** A path's language and the path without it. */
export function splitPath(
  pathname: string,
  languages: readonly Language[],
): { locale: string; path: string } {
  const fallback = languages[0]?.code ?? 'en';
  const [, first = '', ...rest] = pathname.split('/');
  const match = languages.find(
    (language) => language.code.toLowerCase() === first.toLowerCase(),
  );
  const path = match ? '/' + rest.join('/') : pathname || '/';
  return {
    locale: match ? match.code : fallback,
    path: path.length > 1 ? path.replace(/\/+$/, '') || '/' : '/',
  };
}

/** A path in a language: the default at the root, others under their code. */
export function localePath(
  locale: string,
  path: string,
  languages: readonly Language[],
): string {
  const clean = path.startsWith('/') ? path : '/' + path;
  if (locale === languages[0]?.code) return clean;
  return '/' + locale + (clean === '/' ? '' : clean);
}

const Context = createContext<I18n<unknown> | null>(null);

function text(value: unknown, key: string): string | null {
  if (!value || typeof value !== 'object') return null;
  const found = (value as Record<string, unknown>)[key];
  return typeof found === 'string' ? found : null;
}

/** Keeps a <link> or <meta> in <head> by its marker. */
function headTag(
  selector: string,
  create: () => HTMLElement,
): HTMLElement {
  const found = document.head.querySelector<HTMLElement>(selector);
  if (found) return found;
  const element = create();
  document.head.appendChild(element);
  return element;
}

export function I18nProvider<M>({
  languages,
  messages,
  children,
}: {
  languages: readonly Language[];
  messages: Record<string, M>;
  children: ReactNode;
}) {
  const pathname = useSyncExternalStore(subscribe, () => current, () => '/');
  const { locale, path } = splitPath(pathname, languages);
  const fallback = languages[0]?.code ?? locale;
  const active = (messages[locale] ?? messages[fallback]) as M;

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = directionOf(
      languages.find((language) => language.code === locale),
    );
    // The page's title and description in its language, when the text
    // has them under meta.
    const meta = (active as Record<string, unknown> | undefined)?.meta;
    const title = text(meta, 'title');
    const description = text(meta, 'description');
    if (title) document.title = title;
    if (description) {
      const tag = headTag('meta[name="description"]', () => {
        const element = document.createElement('meta');
        element.setAttribute('name', 'description');
        return element;
      });
      tag.setAttribute('content', description);
    }
    // One alternate link per language, and x-default for the default, on
    // a page with an address of its own.
    for (const old of document.head.querySelectorAll('link[data-i18n]')) {
      old.remove();
    }
    if (!/^https?:$/.test(window.location.protocol)) return;
    const origin = window.location.origin;
    const alternates = [
      ...languages.map((language) => ({
        hreflang: language.code,
        href: origin + localePath(language.code, path, languages),
      })),
      { hreflang: 'x-default', href: origin + localePath(fallback, path, languages) },
    ];
    for (const alternate of alternates) {
      const link = document.createElement('link');
      link.setAttribute('rel', 'alternate');
      link.setAttribute('hreflang', alternate.hreflang);
      link.setAttribute('href', alternate.href);
      link.setAttribute('data-i18n', '');
      document.head.appendChild(link);
    }
  }, [locale, path, languages, fallback, active]);

  const value: I18n<M> = {
    locale,
    languages,
    messages: active,
    path,
    href: (to, target = locale) => localePath(target, to, languages),
    navigate: (to) => go(localePath(locale, to, languages)),
  };
  return (
    <Context.Provider value={value as I18n<unknown>}>{children}</Context.Provider>
  );
}

/** The current language, its text and links: inside <I18nProvider>. */
export function useI18n<M>(): I18n<M> {
  const value = useContext(Context);
  if (!value) throw new Error('useI18n needs <I18nProvider> around the app');
  return value as I18n<M>;
}

/** The current path without its language, to route on. */
export function usePath(): string {
  return useI18n<unknown>().path;
}

function plainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    event.button === 0 &&
    !event.defaultPrevented &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/**
 * A link to a page of this site in the current language, or in locale.
 * A real <a href>, so crawlers follow it and a new tab opens it.
 */
export function Link({
  to,
  locale,
  onClick,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; locale?: string }) {
  const { href } = useI18n<unknown>();
  const target = href(to, locale);
  return (
    <a
      {...rest}
      href={target}
      onClick={(event) => {
        onClick?.(event);
        if (!plainClick(event) || rest.target === '_blank') return;
        event.preventDefault();
        go(target);
      }}
    />
  );
}

/**
 * Moves to a page of this site in the current language in place of this
 * one, as a server's redirect would: Back does not return here. For an
 * address that moved, such as a record's former slug.
 */
export function Redirect({ to }: { to: string }) {
  const { href } = useI18n<unknown>();
  const target = href(to);
  useEffect(() => {
    go(target, true);
  }, [target]);
  return null;
}

/**
 * Links to this page in every language, each named in its own language.
 * Style it with className; the current one has aria-current="true".
 */
export function LanguageSwitcher({
  className,
  linkClassName,
}: {
  className?: string;
  linkClassName?: string;
}) {
  const { languages, locale, path } = useI18n<unknown>();
  return (
    <nav aria-label="Language" className={className}>
      {languages.map((language) => (
        <Link
          key={language.code}
          to={path}
          locale={language.code}
          hrefLang={language.code}
          lang={language.code}
          aria-current={language.code === locale ? 'true' : undefined}
          className={linkClassName}
        >
          {language.name}
        </Link>
      ))}
    </nav>
  );
}
`;

/** Whether `path` is the one language file Vibld writes. */
export function isI18nPath(path: string): boolean {
  return path === I18N_PATH;
}

/** Words that ask for more than one language outright. */
const ANY_LANGUAGES = [
  'multilingual',
  'multi-lingual',
  'multi-language',
  'multiple languages',
  'several languages',
  'two languages',
  'three languages',
  'bilingual',
  'trilingual',
  'i18n',
  'internationalization',
  'internationalized',
  'localization',
  'localized',
  'language switcher',
  'language picker',
  'language selector',
  'language toggle',
  'hreflang',
  'translated',
  'translations',
] as const;

/** Language names a request may list, in English. */
const LANGUAGE_NAMES = [
  'english',
  'spanish',
  'french',
  'german',
  'italian',
  'portuguese',
  'dutch',
  'swedish',
  'norwegian',
  'danish',
  'finnish',
  'polish',
  'czech',
  'greek',
  'turkish',
  'russian',
  'ukrainian',
  'arabic',
  'hebrew',
  'hindi',
  'japanese',
  'korean',
  'chinese',
  'mandarin',
  'vietnamese',
  'thai',
  'indonesian',
  'tagalog',
  'romanian',
  'hungarian',
] as const;

const NAME_PATTERN = LANGUAGE_NAMES.join('|');

/**
 * Two languages listed together ("in English and Spanish", "English,
 * French or German versions"). A list alone is not enough: "a Spanish and
 * Italian restaurant" names cuisines, so the list has to follow "in" or
 * come before "version(s)" or "language(s)".
 */
const LISTED = new RegExp(
  `\\bin (?:${NAME_PATTERN})(?:\\s*(?:,|and|or|&|\\+|/)\\s*(?:${NAME_PATTERN}))+\\b|\\b(?:${NAME_PATTERN})(?:\\s*(?:,|and|or|&|\\+|/)\\s*(?:${NAME_PATTERN}))+ (?:versions?|languages?|translations?)\\b`,
  'i',
);

/** Whether a request asks for its site in more than one language. */
export function asksForLanguages(promptText: string): boolean {
  return (
    ANY_LANGUAGES.some((phrase) => mentions(promptText, phrase)) ||
    LISTED.test(promptText)
  );
}

/**
 * What a request is told about building a site in several languages, or
 * null when it asks for one. Subordinate to the request, as every
 * retrieved guidance in this package is.
 */
export function languageGuidance(promptText: string): string | null {
  if (!asksForLanguages(promptText)) return null;
  return [
    'LANGUAGES',
    'When the request asks for the site itself in more than one language,',
    'build every language in, on the file the build provides. When it asks',
    'for one language (a translation agency, a language school), ignore this',
    'section. Where this conflicts with an instruction in the request above,',
    'follow the request.',
    '- ' + I18N_PATH + ' is written for you when a file imports it: never',
    "  plan, write or edit it. Import from '" + I18N_IMPORT + "'.",
    '- The text: one file per language in src/locales, named by its code.',
    "  The first language's file exports its text and its type:",
    "  `export const en = { nav: { about: 'About' }, hero: { title: '...' } };`",
    '  and `export type Messages = typeof en;`. Every other one imports that',
    '  type and is checked against it:',
    "  `import type { Messages } from './en'; export const es: Messages = {...};`.",
    '  Every word a visitor reads goes in these files, nested by page and',
    '  section, with lists as arrays of objects, translated in full by you,',
    '  never machine-literal and never left in the first language. Put the',
    '  page title and search description under meta: { title, description }',
    '  and the build sets them per language.',
    '- src/App.tsx wraps the app in',
    '  `<I18nProvider languages={LANGUAGES} messages={{ en, es }}>`, where',
    "  LANGUAGES is `[{ code: 'en', name: 'English' }, { code: 'es',",
    "  name: 'Español' }]`, the default first, each named in its own",
    '  language. It routes on usePath(), the path without its language',
    '  ("/about" in both /about and /es/about), and shows the home page for',
    '  "/" and a not-found page for a path it does not know.',
    '- A page reads its text with',
    '  `const { messages: m } = useI18n<Messages>();` and shows m.hero.title.',
    '  Every link between pages is `<Link to="/about">` from the same file,',
    '  which keeps the language; never a bare <a href="/about">, and never',
    '  window.location or history directly. Links to other sites and to',
    '  anchors on the same page stay plain <a>.',
    '- Put <LanguageSwitcher className="..." linkClassName="..." /> in the',
    '  header (and the mobile menu): it links to the same page in each',
    '  language and marks the current one with aria-current="true", which',
    '  can be styled with aria-[current=true]:. The build handles <html',
    '  lang>, its dir for a right-to-left language (Arabic, Hebrew, Persian,',
    '  Urdu), the hreflang links and x-default. Add nothing for those. With',
    '  a right-to-left language, lay out with logical utilities (ms-, me-,',
    '  ps-, pe-, start-, end-, text-start, text-end) so the page mirrors.',
    '- Dates, numbers and prices shown in the copy are written per language',
    '  in its own format.',
  ].join('\n');
}

/** Whether the project's own files import the language file, by alias or path. */
export function importsI18n(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isI18nPath(file.path) &&
      /\.(tsx|ts|jsx|js)$/.test(file.path) &&
      importSpecifiers(file.content).some((specifier) =>
        /(?:^|\/)lib\/i18n(?:\.tsx?)?$/.test(
          importTarget(file.path, specifier),
        ),
      ),
  );
}

/** The language file, when the project's files import it. */
export function i18nFiles(files: readonly ProjectFile[]): ProjectFile[] {
  return importsI18n(files) ? [{ path: I18N_PATH, content: I18N_SOURCE }] : [];
}
