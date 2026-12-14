import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  INSPECT_MESSAGE,
  INSPECTOR_SCRIPT,
  readTextEdit,
} from '../src/preview-inspect.ts';
import type { PickedElement } from '../src/preview-inspect.ts';
import { applyTextEdit } from '../src/text-edit.ts';
import type { TextEditResult } from '../src/text-edit.ts';
import type { ProjectFile } from '../src/types.ts';

function element(overrides: Partial<PickedElement> = {}): PickedElement {
  return {
    tag: 'h1',
    classes: [],
    text: '',
    attributes: {},
    components: [],
    ...overrides,
  };
}

function file(path: string, lines: string[]): ProjectFile {
  return { path, content: lines.join('\n') };
}

const hero = file('src/components/Hero.tsx', [
  'export function Hero() {',
  '  return (',
  '    <section className="hero">',
  '      <h1 className="hero__title">',
  '        Fresh roasted coffee,',
  '        delivered',
  '      </h1>',
  '      {/* Fresh roasted coffee, delivered */}',
  '      <p>Tom &amp; Jerry&rsquo;s place</p>',
  '      <img src="/media/beans.jpg" alt="A bag of beans" />',
  '    </section>',
  '  );',
  '}',
]);

function edited(result: TextEditResult): ProjectFile {
  assert.ok(result.ok, result.ok ? '' : `refused: ${result.reason}`);
  return result.file;
}

function refused(result: TextEditResult): string {
  assert.equal(result.ok, false);
  return result.ok ? '' : result.reason;
}

describe('Edit text in the preview (D209)', () => {
  it('rewrites only what changed in JSX text, keeping its line breaks', () => {
    const result = applyTextEdit([hero], {
      element: element({ file: 'src/components/Hero.tsx', line: 5 }),
      before: 'Fresh roasted coffee, delivered',
      after: 'Fresh roasted coffee, shipped daily',
    });
    const written = edited(result);
    assert.equal(written.path, 'src/components/Hero.tsx');
    assert.match(
      written.content,
      /<h1 className="hero__title">\n {8}Fresh roasted coffee,\n {8}shipped daily\n/,
    );
    // The comment saying the same thing is not text on the page.
    assert.match(written.content, /\{\/\* Fresh roasted coffee, delivered/);
  });

  it('reads entities, and leaves the ones it did not touch alone', () => {
    const written = edited(
      applyTextEdit([hero], {
        element: element({ tag: 'p', components: ['Hero'] }),
        before: 'Tom & Jerry’s place',
        after: 'Tom & Jerry’s new place',
      }),
    );
    assert.match(written.content, /<p>Tom &amp; Jerry&rsquo;s new place<\/p>/);
  });

  it('escapes what JSX text cannot hold as it is', () => {
    const written = edited(
      applyTextEdit([hero], {
        element: element({ components: ['Hero'] }),
        before: 'Fresh roasted coffee, delivered',
        after: 'Use {braces} & <tags> &copy;',
      }),
    );
    assert.match(
      written.content,
      /Use &#123;braces&#125; & &lt;tags&gt; &amp;copy;\n/,
    );
  });

  it('writes into a quoted string, escaping its quote and backslashes', () => {
    const content = file('src/content.ts', [
      'export const copy = { title: \'Fresh coffee\', note: "Say \\"hi\\"" };',
    ]);
    const single = edited(
      applyTextEdit([content], {
        element: element(),
        before: 'Fresh coffee',
        after: "Joe's coffee \\ tea",
      }),
    );
    assert.match(single.content, /title: 'Joe\\'s coffee \\\\ tea'/);
    const double = edited(
      applyTextEdit([content], {
        element: element({ tag: 'p' }),
        before: 'Say "hi"',
        after: 'Say "hello"',
      }),
    );
    assert.match(double.content, /note: "Say \\"hello\\""/);
  });

  it('writes into a JSX attribute with entities, not backslashes', () => {
    const app = file('src/App.tsx', [
      "import { Hero } from './components/Hero';",
      'export default function App() {',
      '  return <Banner title="Open daily" />;',
      '}',
    ]);
    const written = edited(
      applyTextEdit([app], {
        element: element({ components: ['Banner', 'App'] }),
        before: 'Open daily',
        after: 'Open "every" day',
      }),
    );
    assert.match(written.content, /title="Open &quot;every&quot; day"/);
  });

  it('writes into a template literal, and refuses a ${ there', () => {
    const content = file('src/content.js', [
      'export const title = `Fresh ${kind} coffee`;',
      'export const tagline = `Roasted today`;',
    ]);
    const written = edited(
      applyTextEdit([content], {
        element: element(),
        before: 'Roasted today',
        after: 'Roasted `today`',
      }),
    );
    assert.match(written.content, /tagline = `Roasted \\`today\\``/);
    assert.equal(
      refused(
        applyTextEdit([content], {
          element: element(),
          before: 'Roasted today',
          after: 'Roasted ${when}',
        }),
      ),
      'template-expression',
    );
  });

  it('refuses text written more than once in the file it is found in', () => {
    const nav = file('src/Nav.tsx', [
      'export function Nav() {',
      '  return <nav><a href="/">Home</a><a href="/#top">Home</a></nav>;',
      '}',
    ]);
    assert.equal(
      refused(
        applyTextEdit([nav], {
          element: element({ tag: 'a', components: ['Nav'] }),
          before: 'Home',
          after: 'Start',
        }),
      ),
      'ambiguous',
    );
  });

  it('takes the file the stack names over another that says the same', () => {
    const other = file('src/Other.tsx', [
      'export const Other = () => <h1>Fresh roasted coffee, delivered</h1>;',
    ]);
    const written = edited(
      applyTextEdit([other, hero], {
        element: element({ file: 'src/components/Hero.tsx' }),
        before: 'Fresh roasted coffee, delivered',
        after: 'Fresh roasted coffee, to your door',
      }),
    );
    assert.equal(written.path, 'src/components/Hero.tsx');
    // With nothing to say which, the same text in two files is refused.
    assert.equal(
      refused(
        applyTextEdit([other, hero], {
          element: element(),
          before: 'Fresh roasted coffee, delivered',
          after: 'Fresh roasted coffee, to your door',
        }),
      ),
      'ambiguous',
    );
  });

  it('matches whole pieces of text, not names or paths that contain it', () => {
    const app = file('src/App.tsx', [
      "import Home from './pages/Home';",
      'export default function App() {',
      '  return <a className="Home" href="/home">Home</a>;',
      '}',
    ]);
    const written = edited(
      applyTextEdit([app], {
        element: element({ tag: 'a' }),
        before: 'Home',
        after: 'Start',
      }),
    );
    assert.equal(
      written.content,
      app.content.replace('>Home</a>', '>Start</a>'),
    );
  });

  it('refuses text put together from markup or expressions', () => {
    const page = file('src/Page.tsx', [
      'export function Page() {',
      '  return (',
      '    <div>',
      '      <p>Hello <strong>world</strong></p>',
      "      <p>Welcome{' '}back</p>",
      '    </div>',
      '  );',
      '}',
    ]);
    for (const before of ['Hello world', 'Welcome back']) {
      assert.equal(
        refused(
          applyTextEdit([page], {
            element: element({ tag: 'p', components: ['Page'] }),
            before,
            after: `${before}!`,
          }),
        ),
        'spans-markup',
      );
    }
    assert.equal(
      refused(
        applyTextEdit([page], {
          element: element({ tag: 'p' }),
          before: 'Nowhere to be seen',
          after: 'Somewhere',
        }),
      ),
      'not-found',
    );
  });

  it('refuses nothing to do, and an emptied element', () => {
    const edit = {
      element: element(),
      before: 'Fresh roasted coffee, delivered',
    };
    assert.equal(
      refused(
        applyTextEdit([hero], {
          ...edit,
          after: '  Fresh roasted   coffee, delivered ',
        }),
      ),
      'unchanged',
    );
    assert.equal(
      refused(applyTextEdit([hero], { ...edit, after: '   ' })),
      'empty',
    );
  });

  it('refuses a file it cannot read rather than guessing past it', () => {
    const broken = file('src/Broken.tsx', [
      'export function Broken() {',
      "  const label = 'unclosed;",
      '  return <h1>Fresh coffee</h1>;',
      '}',
    ]);
    assert.equal(
      refused(
        applyTextEdit([broken], {
          element: element({ file: 'src/Broken.tsx' }),
          before: 'Fresh coffee',
          after: 'Hot coffee',
        }),
      ),
      'unreadable',
    );
  });

  it('reads regular expressions and comparisons apart from JSX', () => {
    const code = file('src/List.tsx', [
      'const pattern = /<h1>"x"/g;',
      'export function List({ n }: { n: number }) {',
      '  const few = n < 3 && n / 2 > 0;',
      "  return few ? <ul><li>Only a few</li></ul> : <p>{'Plenty left'}</p>;",
      '}',
    ]);
    const jsx = edited(
      applyTextEdit([code], {
        element: element({ tag: 'li', components: ['List'] }),
        before: 'Only a few',
        after: 'Just a few',
      }),
    );
    assert.match(jsx.content, /<li>Just a few<\/li>/);
    const string = edited(
      applyTextEdit([code], {
        element: element({ tag: 'p', components: ['List'] }),
        before: 'Plenty left',
        after: "Plenty o' them",
      }),
    );
    assert.match(string.content, /\{'Plenty o\\' them'\}/);
  });

  it('reads only its own edit messages, every field checked', () => {
    const good = {
      source: INSPECT_MESSAGE.fromPage,
      kind: 'edited',
      id: 3,
      before: '  Fresh\n coffee ',
      after: 'Hot coffee',
      element: { tag: 'H1', components: ['Hero'], file: '/src/Hero.tsx' },
    };
    const edit = readTextEdit(good);
    assert.ok(edit);
    assert.equal(edit.id, 3);
    assert.equal(edit.before, 'Fresh coffee');
    assert.equal(edit.element.tag, 'h1');
    assert.equal(edit.element.file, 'src/Hero.tsx');
    assert.equal(readTextEdit({ ...good, source: 'other' }), null);
    assert.equal(readTextEdit({ ...good, kind: 'selected' }), null);
    assert.equal(readTextEdit({ ...good, id: '3' }), null);
    assert.equal(readTextEdit({ ...good, id: 0 }), null);
    assert.equal(readTextEdit({ ...good, after: 42 }), null);
    assert.equal(readTextEdit({ ...good, element: { tag: '<b>' } }), null);
  });

  it('is part of the page script, which still parses', () => {
    assert.doesNotThrow(() => new Function(INSPECTOR_SCRIPT));
    assert.match(INSPECTOR_SCRIPT, /kind: 'edited'/);
    assert.match(INSPECTOR_SCRIPT, /'plaintext-only'/);
  });
});
