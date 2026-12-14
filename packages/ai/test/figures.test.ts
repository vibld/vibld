import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parse } from '@babel/parser';

import { COLORFIGURES_LICENSE } from '../data/licenses/colorfigures.ts';
import { VIBLD_MARK } from '../src/backdrops.ts';
import { canvasFindings, checkDesign } from '../src/design-checks.ts';
import { FIGURE_ENGINE_SOURCE } from '../src/figure-engine.ts';
import {
  FIGURE_ENGINE_GLOBALS,
  FIGURE_ENGINE_PATH,
  FIGURE_EXAMPLE,
  asksForFigure,
  figureFiles,
  figureGuidance,
  isFigurePath,
  usesFigureEngine,
} from '../src/figures.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';
import {
  MAX_VIBLD_FILES,
  isTemplatedPath,
  isVibldFile,
  ownedTemplatePaths,
  withScaffold,
} from '../src/scaffold.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const app = (content: string) => ({ path: 'src/App.tsx', content });
const KIOSK = { path: 'public/figures/kiosk.html', content: FIGURE_EXAMPLE };
const INPUT = { title: 'Cafe', description: 'A cafe.' };

/** The engine with its leading comment (license and all) cut off. */
const CODE = FIGURE_ENGINE_SOURCE.slice(
  FIGURE_ENGINE_SOURCE.indexOf('/* ====='),
);

describe('the figure engine (D246)', () => {
  it('carries the mark and the license it shipped with, word for word', () => {
    assert.ok(FIGURE_ENGINE_SOURCE.startsWith('/* ' + VIBLD_MARK));
    for (const line of COLORFIGURES_LICENSE.split('\n')) {
      if (line) assert.ok(FIGURE_ENGINE_SOURCE.includes('   ' + line), line);
    }
    assert.match(COLORFIGURES_LICENSE, /^MIT License\n/);
    assert.match(COLORFIGURES_LICENSE, /Copyright \(c\) 2026 Tolga Cohce/);
  });

  it('is in US English, with no em-dash, outside the license', () => {
    assert.ok(!FIGURE_ENGINE_SOURCE.includes(EM_DASH));
    assert.ok(!FIGURE_EXAMPLE.includes(EM_DASH));
    for (const text of [CODE, FIGURE_EXAMPLE]) {
      assert.doesNotMatch(
        text,
        /colour|centre|centred|modell|behaviour|grey|licence|organis|normalis|favour/i,
      );
    }
    assert.match(CODE, /<label>Color<\/label>/);
    assert.match(CODE, /Fig\. \$\{cfg\.fig\}: \$\{cfg\.title\}/);
  });

  it('parses, and its globals are exactly the names the guidance reserves', () => {
    assert.doesNotThrow(() => new Function(CODE));
    const declared = new Set<string>();
    for (const statement of parse(CODE, { sourceType: 'script' }).program
      .body) {
      if (statement.type === 'FunctionDeclaration' && statement.id) {
        declared.add(statement.id.name);
      } else if (statement.type === 'VariableDeclaration') {
        for (const declaration of statement.declarations) {
          if (declaration.id.type === 'Identifier') {
            declared.add(declaration.id.name);
          }
        }
      }
    }
    assert.deepEqual([...declared].sort(), [...FIGURE_ENGINE_GLOBALS].sort());
  });

  it('jumps an animation to its end under reduced motion', () => {
    assert.match(
      CODE,
      /ui\.animate = step => \{ if \(matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\)/,
    );
  });

  it('is the one templated figure file, which the checks skip', () => {
    assert.equal(isFigurePath(FIGURE_ENGINE_PATH), true);
    assert.equal(isTemplatedPath(FIGURE_ENGINE_PATH), true);
    assert.equal(isTemplatedPath(KIOSK.path), false);
    const engine = { path: FIGURE_ENGINE_PATH, content: FIGURE_ENGINE_SOURCE };
    assert.deepEqual(canvasFindings([engine]), []);
    assert.equal(isVibldFile(engine), true);
    assert.equal(
      isVibldFile({ path: FIGURE_ENGINE_PATH, content: 'const P = 1;' }),
      false,
    );
    assert.deepEqual(
      ownedTemplatePaths([{ path: FIGURE_ENGINE_PATH, content: '// mine' }]),
      [FIGURE_ENGINE_PATH],
    );
  });
});

describe('the kiosk example', () => {
  it('loads the engine from the root and parses with it', () => {
    assert.ok(
      FIGURE_EXAMPLE.includes('<script src="/colorfigures/core.js"></script>'),
    );
    const inline = FIGURE_EXAMPLE.match(/<script>\n([\s\S]*?)<\/script>/)?.[1];
    assert.ok(inline);
    assert.doesNotThrow(() => new Function(CODE + '\n' + inline));
    // It declares none of the engine's names again.
    for (const match of inline.matchAll(
      /^(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/gm,
    )) {
      assert.ok(
        !(FIGURE_ENGINE_GLOBALS as readonly string[]).includes(match[1]!),
        match[1],
      );
    }
    assert.ok(!FIGURE_EXAMPLE.includes('\r'));
  });

  it('passes the design checks as a page of a project', () => {
    const report = checkDesign([
      KIOSK,
      { path: FIGURE_ENGINE_PATH, content: FIGURE_ENGINE_SOURCE },
    ]);
    // The reduced-motion rule in its head answers the engine's own CSS.
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.warnings, []);
  });
});

describe('when a build is told about figures', () => {
  it('asks only for a figure, not for a kiosk business or numbers', () => {
    for (const prompt of [
      'A cafe site with an interactive illustration of our order kiosk',
      'Add a colorfigure of a washing machine to the laundromat page',
      'An isometric, hand-inked vending machine people can play with',
    ]) {
      assert.equal(asksForFigure(prompt), true, prompt);
    }
    for (const prompt of [
      'A site for our kiosk rental company',
      'A vending machine supplier with a catalog',
      'Show our sales figures for 2026',
      'A bakery website',
    ]) {
      assert.equal(asksForFigure(prompt), false, prompt);
      assert.equal(figureGuidance(prompt), null, prompt);
    }
  });

  it('tells the model to design its own figure on the engine', () => {
    const guidance = figureGuidance('An isometric toaster you can click')!;
    assert.match(guidance, /^INTERACTIVE FIGURES\n/);
    assert.ok(guidance.includes('write it yourself'));
    assert.ok(guidance.includes(FIGURE_ENGINE_PATH));
    assert.ok(guidance.includes('never plan, write or edit it'));
    assert.ok(guidance.includes('not to'));
    assert.ok(guidance.includes('April Zhu'));
    assert.ok(guidance.includes('mountFigure'));
    assert.ok(guidance.includes(FIGURE_EXAMPLE.trimEnd()));
    assert.ok(!guidance.includes(EM_DASH));
  });

  it('reaches the build prompt only when the request asks', () => {
    assert.ok(
      buildUserPrompt({
        prompt: 'A cafe with a clickable illustration of the kiosk',
      }).includes('\nINTERACTIVE FIGURES\n'),
    );
    assert.ok(
      !buildUserPrompt({ prompt: 'A bakery website' }).includes(
        'INTERACTIVE FIGURES',
      ),
    );
  });
});

describe('writing the engine a project loads', () => {
  it('finds a page that loads it by root or relative URL', () => {
    assert.equal(usesFigureEngine([KIOSK]), true);
    assert.equal(
      usesFigureEngine([
        {
          path: 'public/figures/kettle.html',
          content: "<script src='../colorfigures/core.js?v=2'></script>",
        },
      ]),
      true,
    );
    assert.equal(
      usesFigureEngine([
        app("const url = '/colorfigures/core.js';"),
        {
          path: 'index.html',
          content: '<script src="/src/main.tsx"></script>',
        },
      ]),
      false,
    );
    assert.deepEqual(
      figureFiles([app('export default function App() {}')]),
      [],
    );
  });

  it('adds it to a new project, over any the model wrote', () => {
    const files = withScaffold(
      [
        app('export const App = () => <iframe src="/figures/kiosk.html" />;'),
        KIOSK,
        { path: FIGURE_ENGINE_PATH, content: 'const P = () => 0;' },
      ],
      INPUT,
      false,
    );
    assert.deepEqual(
      files.filter((file) => isFigurePath(file.path)),
      [{ path: FIGURE_ENGINE_PATH, content: FIGURE_ENGINE_SOURCE }],
    );
    assert.ok(files.some((file) => file.path === KIOSK.path));
  });

  it('adds it to a follow-up that now loads it, and keeps one it has', () => {
    const before = withScaffold(
      [app('export const App = () => null;')],
      INPUT,
      false,
    );
    assert.ok(!before.some((file) => isFigurePath(file.path)));
    const after = withScaffold([...before, KIOSK], INPUT, true);
    assert.equal(after.filter((file) => isFigurePath(file.path)).length, 1);
    const kept = {
      path: FIGURE_ENGINE_PATH,
      content: FIGURE_ENGINE_SOURCE + '//',
    };
    const again = withScaffold(
      [...after.filter((file) => !isFigurePath(file.path)), kept],
      INPUT,
      true,
    );
    assert.deepEqual(
      again.filter((file) => isFigurePath(file.path)),
      [kept],
    );
  });

  it('counts toward the files Vibld may add, not the project', () => {
    assert.equal(MAX_VIBLD_FILES > 0, true);
    const files = withScaffold([app('x'), KIOSK], INPUT, false);
    const vibld = files.filter(isVibldFile);
    assert.ok(vibld.some((file) => isFigurePath(file.path)));
    assert.ok(vibld.length <= MAX_VIBLD_FILES);
  });
});
