import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { VIBLD_MARK } from '../src/backdrops.ts';
import {
  I18N_PATH,
  I18N_SOURCE,
  asksForLanguages,
  i18nFiles,
  importsI18n,
  isI18nPath,
  languageGuidance,
} from '../src/languages.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';
import {
  isTemplatedPath,
  isVibldFile,
  projectFileCount,
  withScaffold,
} from '../src/scaffold.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const app = (content: string) => ({ path: 'src/App.tsx', content });
const USES =
  "import { I18nProvider, Link, usePath } from '@/lib/i18n';\nexport default function App() { return null; }\n";
const INPUT = { title: 'Crumb', description: 'Fresh bread.' };

describe('the language file (D210)', () => {
  it('is written with the conventions of the other templated files', () => {
    const imports = [...I18N_SOURCE.matchAll(/from '([^']+)'/g)].map(
      (m) => m[1],
    );
    // React only: no routing or translation library.
    assert.deepEqual([...new Set(imports)], ['react']);
    for (const name of [
      'I18nProvider',
      'useI18n',
      'usePath',
      'Link',
      'Redirect',
      'LanguageSwitcher',
      'splitPath',
      'localePath',
    ]) {
      assert.match(I18N_SOURCE, new RegExp(`export function ${name}\\b`), name);
    }
    assert.match(I18N_SOURCE, /export interface Language /);
    // What search engines read, set per page.
    assert.match(I18N_SOURCE, /documentElement\.lang = locale/);
    assert.match(I18N_SOURCE, /'hreflang'/);
    assert.match(I18N_SOURCE, /'x-default'/);
    // Back and forward, and an address the preview cannot change.
    assert.match(I18N_SOURCE, /'popstate'/);
    assert.match(I18N_SOURCE, /pushState[\s\S]*catch/);
    // Each entry keeps its path, for Back where the address cannot change.
    assert.match(I18N_SOURCE, /const state = \{ i18nPath: path \}/);
    assert.match(I18N_SOURCE, /pushState\(state,/);
    // A moved address replaces its entry rather than adding one (D211).
    assert.match(I18N_SOURCE, /replaceState\(state,/);
    assert.match(I18N_SOURCE, /\.i18nPath/);
    // A query string is not part of the route.
    assert.match(I18N_SOURCE, /to\.split\(\/\[\?#\]\/\)/);
    // Right-to-left languages set dir as well as lang.
    assert.match(I18N_SOURCE, /documentElement\.dir = directionOf/);
    assert.match(I18N_SOURCE, /'ar', 'he', 'fa', 'ur'/);
    assert.ok(I18N_SOURCE.includes(VIBLD_MARK));
    assert.ok(!I18N_SOURCE.includes(EM_DASH));
    assert.ok(!I18N_SOURCE.includes('\r'));
    assert.ok(!I18N_SOURCE.includes('\\`'));
  });

  it('is templated, and not counted toward the file limit', () => {
    assert.equal(isI18nPath(I18N_PATH), true);
    assert.equal(isTemplatedPath(I18N_PATH), true);
    assert.equal(isTemplatedPath(I18N_PATH, new Set([I18N_PATH])), false);
    assert.equal(isI18nPath('src/lib/i18n-helpers.ts'), false);
    const file = { path: I18N_PATH, content: I18N_SOURCE };
    assert.equal(isVibldFile(file), true);
    assert.equal(
      isVibldFile({ path: I18N_PATH, content: 'export const x = 1;' }),
      false,
    );
    assert.equal(projectFileCount([file, app(USES)]), 1);
  });
});

describe('a request for more than one language', () => {
  it('is told about the language file', () => {
    for (const prompt of [
      'A bakery site in English and Spanish',
      'A law firm website in English, French and German',
      'A bilingual site for a Montreal cafe',
      'A multilingual landing page for our app',
      'Add a language switcher to my portfolio',
      'English and Japanese versions of the menu site',
      'Add Spanish translations to the site',
    ]) {
      assert.equal(asksForLanguages(prompt), true, prompt);
      assert.match(languageGuidance(prompt) ?? '', /^LANGUAGES\n/, prompt);
    }
  });

  it('is not inferred from a cuisine, a nationality or one language', () => {
    for (const prompt of [
      'A Spanish and Italian restaurant',
      'A French bakery in Portland',
      'A site for a German car repair shop',
      'A portfolio for a Japanese translator',
      'A landing page in Spanish',
    ]) {
      assert.equal(asksForLanguages(prompt), false, prompt);
      assert.equal(languageGuidance(prompt), null, prompt);
    }
  });

  it('reaches the prompt only when asked for', () => {
    assert.ok(
      buildUserPrompt({
        prompt: 'A cafe site in English and Spanish',
      }).includes('\nLANGUAGES\n'),
    );
    assert.ok(
      !buildUserPrompt({ prompt: 'A bakery website' }).includes('LANGUAGES'),
    );
  });

  it('names the file, the text files and the parts the build handles', () => {
    const guidance = languageGuidance('A site in English and Spanish')!;
    assert.ok(guidance.includes(I18N_PATH));
    assert.ok(guidance.includes("'@/lib/i18n'"));
    assert.match(guidance, /src\/locales/);
    assert.match(guidance, /export type Messages = typeof en;/);
    assert.match(guidance, /export const es: Messages/);
    assert.match(guidance, /<I18nProvider/);
    assert.match(guidance, /usePath\(\)/);
    assert.match(guidance, /<Link to="\/about">/);
    assert.match(guidance, /<LanguageSwitcher/);
    assert.match(guidance, /hreflang/);
    assert.ok(!guidance.includes(EM_DASH));
  });
});

describe('writing the language file a project imports', () => {
  it('finds an import by alias or relative path', () => {
    assert.equal(importsI18n([app(USES)]), true);
    assert.equal(
      importsI18n([
        {
          path: 'src/pages/About.tsx',
          content: "import { useI18n } from '../lib/i18n';",
        },
      ]),
      true,
    );
    assert.equal(
      importsI18n([
        { path: 'src/App.tsx', content: "import { x } from '@/lib/utils';" },
      ]),
      false,
    );
    // The file itself does not count as importing it.
    assert.equal(importsI18n([{ path: I18N_PATH, content: USES }]), false);
  });

  it('adds it to a new project and to a follow-up that starts using it', () => {
    assert.deepEqual(i18nFiles([app('export default function App() {}')]), []);
    const created = withScaffold([app(USES)], INPUT, false);
    assert.equal(
      created.find((file) => file.path === I18N_PATH)?.content,
      I18N_SOURCE,
    );

    const before = withScaffold(
      [app('export default function App() { return null; }')],
      INPUT,
      false,
    );
    assert.ok(!before.some((file) => file.path === I18N_PATH));
    const after = withScaffold(
      before.map((file) => (file.path === 'src/App.tsx' ? app(USES) : file)),
      INPUT,
      true,
    );
    assert.equal(after.filter((file) => file.path === I18N_PATH).length, 1);
  });

  it('keeps a follow-up project’s own copy', () => {
    const edited = { path: I18N_PATH, content: I18N_SOURCE + '\n// mine\n' };
    const after = withScaffold(
      [
        ...withScaffold([app(USES)], INPUT, false).filter(
          (file) => file.path !== I18N_PATH,
        ),
        edited,
      ],
      INPUT,
      true,
    );
    assert.equal(
      after.find((file) => file.path === I18N_PATH)?.content,
      edited.content,
    );
  });
});
