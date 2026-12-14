import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { withCollectionIndexes } from '@vibld/core';

import { VIBLD_MARK } from '../src/backdrops.ts';
import { collectionGuidance } from '../src/collections.ts';
import {
  MARKDOWN_PATH,
  MARKDOWN_SOURCE,
  importsMarkdown,
  isMarkdownPath,
  markdownFileProblem,
  markdownFiles,
} from '../src/markdown.ts';
import {
  isTemplatedPath,
  isVibldFile,
  projectFileCount,
  withScaffold,
} from '../src/scaffold.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const INPUT = { title: 'Crumb', description: 'Fresh bread.' };
const schema = JSON.stringify({
  type: 'array',
  items: {
    type: 'object',
    required: ['slug', 'title'],
    properties: {
      slug: { type: 'string' },
      title: { type: 'string' },
      body: { type: 'string', format: 'textarea' },
    },
  },
});
const blog = [
  {
    path: 'src/App.tsx',
    content:
      "import posts from '@/content/posts';\nexport default function App() { return posts.length; }\n",
  },
  { path: 'src/content/posts.schema.json', content: schema },
  {
    path: 'src/content/posts/first.md',
    content: '---\ntitle: "First"\n---\n\nHello.\n',
  },
];

describe('the Markdown file (D241)', () => {
  it('is written with the conventions of the other templated files', () => {
    const imports = [...MARKDOWN_SOURCE.matchAll(/from '([^']+)'/g)].map(
      (m) => m[1],
    );
    assert.deepEqual([...new Set(imports)], ['react']);
    assert.match(MARKDOWN_SOURCE, /export function readRecords<T>/);
    assert.match(MARKDOWN_SOURCE, /export function Markdown\(/);
    // Drawn as elements, never as HTML.
    assert.doesNotMatch(MARKDOWN_SOURCE, /dangerouslySetInnerHTML|innerHTML/);
    // A javascript: address is dropped.
    assert.match(MARKDOWN_SOURCE, /function safeUrl/);
    assert.ok(MARKDOWN_SOURCE.includes(VIBLD_MARK));
    assert.ok(!MARKDOWN_SOURCE.includes('`'));
    assert.ok(!MARKDOWN_SOURCE.includes(EM_DASH));
  });

  it('is templated, and not counted toward the file limit', () => {
    assert.equal(isMarkdownPath(MARKDOWN_PATH), true);
    assert.equal(isTemplatedPath(MARKDOWN_PATH), true);
    const file = { path: MARKDOWN_PATH, content: MARKDOWN_SOURCE };
    assert.equal(isVibldFile(file), true);
    assert.equal(projectFileCount([file]), 0);
  });

  it('is written with the module for a Markdown collection', () => {
    assert.equal(importsMarkdown(blog), false);
    assert.deepEqual(markdownFiles(blog), []);
    for (const followUp of [false, true]) {
      const built = withScaffold(blog, INPUT, followUp);
      const module = built.find((f) => f.path === 'src/content/posts/index.ts');
      assert.ok(module, `module, followUp ${followUp}`);
      assert.match(module.content, /"first": record0/);
      assert.equal(
        built.find((f) => f.path === MARKDOWN_PATH)?.content,
        MARKDOWN_SOURCE,
        `markdown file, followUp ${followUp}`,
      );
    }
  });

  it('is described to a request for a blog', () => {
    const guidance = collectionGuidance('A bakery with a blog')!;
    assert.match(guidance, /src\/content\/<name>\/<slug>\.md/);
    assert.match(guidance, /never write it/);
    assert.match(guidance, /<Markdown source=\{post\.body\}/);
  });
});

describe("a project's own Markdown file (Codex review of #440)", () => {
  it('is refused when a collection needs readRecords from it', () => {
    const own = { path: MARKDOWN_PATH, content: 'export const md = 1;\n' };
    assert.match(
      markdownFileProblem(withCollectionIndexes([...blog, own])) ?? '',
      /has no readRecords/,
    );
    // Vibld's own serves, and one no collection imports is the project's.
    assert.equal(
      markdownFileProblem(
        withCollectionIndexes([
          ...blog,
          { path: MARKDOWN_PATH, content: MARKDOWN_SOURCE },
        ]),
      ),
      null,
    );
    assert.equal(markdownFileProblem([blog[0]!, own]), null);
  });
});
