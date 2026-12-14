import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  COLLECTION_INDEX_MARK,
  collectionIndexes,
  markdownCollectionEdit,
  plannedCollectionIndexPaths,
  withCollectionIndexes,
} from '../src/content-index.ts';
import {
  formatMarkdownRecord,
  parseMarkdownRecord,
} from '../src/content-markdown.ts';
import {
  contentEditProblem,
  contentProblems,
  listContentFiles,
  settleCollection,
} from '../src/content-schema.ts';

const schema = {
  title: 'Posts',
  type: 'array',
  items: {
    type: 'object',
    required: ['slug', 'title'],
    properties: {
      slug: { type: 'string' },
      redirectFrom: { type: 'array', items: { type: 'string' } },
      title: { type: 'string', minLength: 1 },
      date: { type: 'string' },
      featured: { type: 'boolean' },
      body: { type: 'string', format: 'textarea' },
    },
  },
};

const project = (records: Record<string, string>) => [
  { path: 'src/App.tsx', content: 'export default 1;' },
  { path: 'src/content/posts.schema.json', content: JSON.stringify(schema) },
  ...Object.entries(records).map(([name, content]) => ({
    path: `src/content/posts/${name}.md`,
    content,
  })),
];

const hello =
  '---\ntitle: Hello: world\ndate: "2026-10-01"\nfeatured: true\nredirectFrom: ["hi"]\n---\n\nFirst **post**.\n';

describe('a Markdown record (D241)', () => {
  it('reads front matter as JSON, or as text', () => {
    assert.deepEqual(parseMarkdownRecord(hello), {
      ok: true,
      data: {
        title: 'Hello: world',
        date: '2026-10-01',
        featured: true,
        redirectFrom: ['hi'],
      },
      body: 'First **post**.\n',
    });
    assert.deepEqual(parseMarkdownRecord("---\ntitle: 'It''s'\n---\nX"), {
      ok: true,
      data: { title: "It's" },
      body: 'X',
    });
    assert.deepEqual(parseMarkdownRecord('Just text.'), {
      ok: true,
      data: {},
      body: 'Just text.',
    });
  });

  it('refuses front matter it would have to guess at', () => {
    for (const source of [
      '---\ntitle: A\n',
      '---\ntags:\n  - a\n---\n',
      '---\ntitle: A\ntitle: B\n---\n',
    ]) {
      assert.equal(parseMarkdownRecord(source).ok, false, source);
    }
  });

  it('is written back as JSON front matter that reads the same', () => {
    const record = {
      slug: 'hello',
      title: 'Hello: world',
      featured: false,
      body: 'Text.',
    };
    const written = formatMarkdownRecord(record);
    assert.equal(
      written,
      '---\ntitle: "Hello: world"\nfeatured: false\n---\n\nText.\n',
    );
    const read = parseMarkdownRecord(written);
    assert.ok(read.ok);
    assert.deepEqual(
      { ...read.data, body: read.body.trim() },
      {
        title: 'Hello: world',
        featured: false,
        body: 'Text.',
      },
    );
  });

  it('keeps the indent a body starts with (Codex review of #440)', () => {
    const body = '    const code = 1;\n\nAfter.';
    const written = formatMarkdownRecord({
      slug: 'a',
      body: `\n\n${body}\n\n`,
    });
    assert.equal(written, `---\n---\n\n${body}\n`);
    const read = parseMarkdownRecord(written);
    assert.ok(read.ok);
    assert.equal(read.body, `${body}\n`);
  });
});

describe('a Markdown collection (D241)', () => {
  it('is listed as one list of records, slugs from the file names', () => {
    const [entry] = listContentFiles(
      project({ hello, 'second-post': '---\ntitle: Second\n---\nTwo.' }),
    );
    assert.equal(entry?.path, 'src/content/posts/');
    assert.equal(entry?.records, 'markdown');
    assert.equal(entry?.title, 'Posts');
    assert.deepEqual(
      (entry?.value as Array<{ slug: string; body: string }>).map((r) => [
        r.slug,
        r.body,
      ]),
      [
        ['hello', 'First **post**.\n'],
        ['second-post', 'Two.'],
      ],
    );
  });

  it('gives the form a body when the schema leaves it out', () => {
    const plain = structuredClone(schema) as {
      items: { properties: Record<string, unknown> };
    };
    delete plain.items.properties.body;
    const [entry] = listContentFiles([
      { path: 'src/content/posts.schema.json', content: JSON.stringify(plain) },
      { path: 'src/content/posts/a.md', content: '---\ntitle: A\n---\nA.' },
    ]);
    const field = entry?.schema;
    assert.ok(field?.kind === 'array' && field.items.kind === 'object');
    assert.ok(field.items.properties.some(({ key }) => key === 'body'));
  });

  it('is not read from a schema that is not a collection', () => {
    assert.deepEqual(
      listContentFiles([
        {
          path: 'src/content/site.schema.json',
          content: JSON.stringify({
            type: 'object',
            properties: { title: { type: 'string' } },
          }),
        },
        { path: 'src/content/site/a.md', content: 'x' },
      ]),
      [],
    );
  });

  it('says so when a field has a name front matter cannot hold (Codex review of #440)', () => {
    const spaced = structuredClone(schema) as typeof schema & {
      items: { properties: Record<string, unknown> };
    };
    spaced.items.properties['display name'] = { type: 'string' };
    const [entry] = listContentFiles([
      {
        path: 'src/content/posts.schema.json',
        content: JSON.stringify(spaced),
      },
      { path: 'src/content/posts/hello.md', content: hello },
    ]);
    assert.match(entry?.problem ?? '', /"display name" cannot be/);
  });

  it('stays listed, with its problem, when its schema cannot be read (Codex review of #440)', () => {
    const files = project({ hello }).map((file) =>
      file.path.endsWith('.schema.json') ? { ...file, content: '{' } : file,
    );
    const [entry] = listContentFiles(files);
    assert.equal(entry?.path, 'src/content/posts/');
    assert.match(entry?.problem ?? '', /not valid JSON/);
    assert.match(
      contentEditProblem(files, new Set(['src/content/posts.schema.json'])) ??
        '',
      /not valid JSON/,
    );
  });

  it('refuses an edit that leaves a record unreadable or a slug bad', () => {
    const touched = new Set(['src/content/posts/Bad Name.md']);
    assert.match(
      contentEditProblem(
        project({ 'Bad Name': '---\ntitle: A\n---\n' }),
        touched,
      ) ?? '',
      /lowercase/,
    );
    assert.match(
      contentEditProblem(
        project({ a: '---\ntitle: A\n' }),
        new Set(['src/content/posts/a.md']),
      ) ?? '',
      /no closing ---/,
    );
    assert.equal(
      contentEditProblem(
        project({ a: '---\ntitle: A\n---\n' }),
        new Set(['src/content/posts/a.md']),
      ),
      null,
    );
    // A record whose title is required but missing.
    assert.match(
      contentEditProblem(
        project({ a: 'Only a body.' }),
        new Set(['src/content/posts/a.md']),
      ) ?? '',
      /title is required/,
    );
  });

  it('names every record a build wrote that does not fit (Codex review of #440)', () => {
    assert.deepEqual(contentProblems(project({ hello })), []);
    const [problem, ...rest] = contentProblems(
      project({ hello, 'Bad Name': '---\ntitle: A\n---\n' }),
    );
    assert.match(problem ?? '', /lowercase/);
    assert.deepEqual(rest, []);
    assert.match(
      contentProblems(project({ a: 'Only a body.' }))[0] ?? '',
      /title is required/,
    );
  });

  it('is saved as one file per record, renames deleting the old file', () => {
    const files = project({ hello, other: '---\ntitle: Other\n---\nO.' });
    const [entry] = listContentFiles(files);
    const before = entry!.value as Array<Record<string, unknown>>;
    const after = settleCollection(entry!.schema!, before, [
      { ...before[0], slug: 'hello-world' },
      before[1],
      { slug: '', title: 'Brand New', body: 'New.' },
    ]) as unknown[];
    const edit = markdownCollectionEdit(entry!.path, files, after);
    assert.deepEqual(
      edit.files.map((file) => file.path),
      ['src/content/posts/hello-world.md', 'src/content/posts/brand-new.md'],
    );
    assert.match(edit.files[0]!.content, /redirectFrom: \["hi","hello"\]/);
    assert.deepEqual(edit.delete, ['src/content/posts/hello.md']);
  });
});

describe('the module a Markdown collection is imported through (D241)', () => {
  it('is foreseen from a plan of paths alone', () => {
    assert.deepEqual(
      plannedCollectionIndexPaths([
        'src/content/posts.schema.json',
        'src/content/posts/hello.md',
        'src/content/menu.schema.json',
        'src/content/menu.json',
        'src/content/menu/notes.md',
        'src/content/team.schema.json',
        'src/App.tsx',
      ]),
      // A collection with no records yet has its module too (Codex review
      // of internal PR 440).
      ['src/content/posts/index.ts', 'src/content/team/index.ts'],
    );
    // A collection in a folder of its own (Codex review of internal PR 440).
    assert.deepEqual(
      plannedCollectionIndexPaths([
        'src/content/blog/posts.schema.json',
        'src/content/blog/posts/hello.md',
      ]),
      ['src/content/blog/posts/index.ts'],
    );
  });

  it('imports every record as text, typed from the schema', () => {
    const [module] = collectionIndexes(
      project({ hello, 'second-post': 'Two.' }),
    );
    assert.equal(module?.path, 'src/content/posts/index.ts');
    const code = module!.content;
    assert.ok(code.startsWith(COLLECTION_INDEX_MARK));
    assert.match(code, /import \{ readRecords \} from '@\/lib\/markdown';/);
    assert.match(code, /import record0 from "\.\/hello\.md\?raw";/);
    assert.match(code, /"second-post": record1,/);
    assert.match(code, /slug: string;\n {2}body: string;/);
    assert.match(code, /redirectFrom\?: Array<string>;/);
    assert.match(code, /featured\?: boolean;/);
    assert.match(code, /export default records;/);
  });

  it('is kept in step with the records, and removed with the collection', () => {
    const files = withCollectionIndexes(project({ hello }));
    assert.equal(files.filter((f) => f.path.endsWith('index.ts')).length, 1);
    const stale = files.map((f) =>
      f.path.endsWith('index.ts') ? { ...f, content: f.content + '// old' } : f,
    );
    const again = withCollectionIndexes([
      ...stale,
      { path: 'src/content/posts/two.md', content: 'Two.' },
    ]);
    assert.match(
      again.find((f) => f.path.endsWith('index.ts'))!.content,
      /"two": record1/,
    );
    const gone = withCollectionIndexes(
      files.filter((f) => !f.path.endsWith('.schema.json')),
    );
    assert.ok(!gone.some((f) => f.path.endsWith('index.ts')));
    // A project's own index.ts is not touched.
    const own = { path: 'src/pages/index.ts', content: 'export {};' };
    assert.deepEqual(withCollectionIndexes([own]), [own]);
    // Nor one in a collection's folder without the mark (Codex review of internal PR 440).
    const mine = {
      path: 'src/content/posts/index.ts',
      content: 'export default [];\n',
    };
    const kept = withCollectionIndexes([...project({ hello }), mine]);
    assert.deepEqual(
      kept.filter((f) => f.path.endsWith('index.ts')),
      [mine],
    );
  });
});
