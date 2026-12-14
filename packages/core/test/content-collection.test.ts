import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  collectionRecord,
  contentEditProblem,
  parseContentSchema,
  settleCollection,
  slugify,
  validateContent,
} from '../src/content-schema.ts';
import type { ContentField } from '../src/content-schema.ts';

const postsSchema = {
  title: 'Posts',
  type: 'array',
  items: {
    type: 'object',
    required: ['slug', 'title'],
    properties: {
      slug: { type: 'string', minLength: 1 },
      redirectFrom: { type: 'array', items: { type: 'string' } },
      title: { type: 'string', minLength: 1 },
      body: { type: 'string', format: 'textarea' },
    },
  },
};

function parsed(schema: unknown): ContentField {
  const result = parseContentSchema(schema);
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result.schema;
}

const posts = parsed(postsSchema);
const post = (slug: string, title: string, extra = {}) => ({
  slug,
  title,
  body: `About ${title}.`,
  ...extra,
});

describe('a content collection (D211)', () => {
  it('is a list of objects with a required string slug', () => {
    assert.ok(collectionRecord(posts));
    const optional = structuredClone(postsSchema);
    optional.items.required = ['title'];
    assert.equal(collectionRecord(parsed(optional)), null);
    assert.equal(
      collectionRecord(
        parsed({
          type: 'object',
          properties: { slug: { type: 'string' } },
          required: ['slug'],
        }),
      ),
      null,
    );
  });

  it('holds slugs to lowercase words joined by hyphens', () => {
    assert.deepEqual(validateContent(posts, [post('spring-menu', 'A')]), []);
    for (const slug of ['Spring', 'spring menu', '-spring', 'a--b', 'café']) {
      const [problem] = validateContent(posts, [post(slug, 'A')]);
      assert.equal(problem?.path, '[0].slug', slug);
      assert.match(problem.message, /lowercase/, slug);
    }
    const [long] = validateContent(posts, [post('a'.repeat(81), 'A')]);
    assert.match(long?.message ?? '', /at most 80/);
  });

  it('refuses an empty slug when the schema sets no minLength', () => {
    // A title with no letters to slugify leaves it empty (Codex review of
    // internal PR 440).
    const loose = structuredClone(postsSchema);
    delete (loose.items.properties.slug as { minLength?: number }).minLength;
    const [empty] = validateContent(parsed(loose), [post('', '日本')]);
    assert.equal(empty?.path, '[0].slug');
    assert.match(empty.message, /empty/);
  });

  it('refuses two records at one address, or at a former one', () => {
    const [twice] = validateContent(posts, [post('a', 'A'), post('a', 'B')]);
    assert.equal(twice?.path, '[1].slug');
    assert.match(twice.message, /already the address of \[0\]/);
    const [former] = validateContent(posts, [
      post('new', 'A', { redirectFrom: ['old'] }),
      post('old', 'B'),
    ]);
    assert.equal(former?.path, '[1].slug');
    assert.match(former.message, /former address of \[0\]/);
    // One old address, two records (Codex review of internal PR 440).
    const [shared] = validateContent(posts, [
      post('a', 'A', { redirectFrom: ['old'] }),
      post('b', 'B', { redirectFrom: ['old'] }),
    ]);
    assert.equal(shared?.path, '[1].redirectFrom');
    assert.match(shared.message, /already a former address of \[0\]/);
  });

  it('is refused by an edit that breaks a slug', () => {
    const files = [
      {
        path: 'src/content/posts.schema.json',
        content: JSON.stringify(postsSchema),
      },
      {
        path: 'src/content/posts.json',
        content: JSON.stringify([post('a', 'A'), post('a', 'B')]),
      },
    ];
    assert.match(
      contentEditProblem(files, new Set(['src/content/posts.json'])) ?? '',
      /already the address/,
    );
  });
});

describe('slugify', () => {
  it('makes a readable slug from a title', () => {
    assert.equal(slugify('Crème Brûlée!'), 'creme-brulee');
    assert.equal(slugify('  Bread & Butter  '), 'bread-and-butter');
    assert.equal(slugify('2026: The Year'), '2026-the-year');
    assert.equal(slugify('日本'), '');
    assert.ok(slugify('word '.repeat(40)).length <= 80);
    assert.doesNotMatch(slugify('word '.repeat(40)), /-$/);
  });
});

describe('settleCollection', () => {
  it('makes an empty slug from the title, avoiding taken ones', () => {
    const settled = settleCollection(
      posts,
      [post('first-post', 'First post')],
      [post('first-post', 'First post'), post('', 'First Post')],
    ) as Array<{ slug: string }>;
    assert.equal(settled[1]?.slug, 'first-post-2');
    assert.deepEqual(validateContent(posts, settled), []);
  });

  it('keeps a numbered slug within the limit (Codex review of #440)', () => {
    const title = 'a'.repeat(80);
    const settled = settleCollection(
      posts,
      [post('a'.repeat(80), title)],
      [post('a'.repeat(80), title), post('', title)],
    ) as Array<{ slug: string }>;
    assert.equal(settled[1]?.slug, `${'a'.repeat(78)}-2`);
    assert.deepEqual(validateContent(posts, settled), []);
  });

  it('keeps the old slug of a renamed record', () => {
    const before = [post('a', 'A'), post('b', 'B')];
    const after = [post('a', 'A'), post('bee', 'B')];
    assert.deepEqual(settleCollection(posts, before, after), [
      post('a', 'A'),
      post('bee', 'B', { redirectFrom: ['b'] }),
    ]);
  });

  it('finds the renamed record after a reorder or another removed', () => {
    const before = [post('a', 'A'), post('b', 'B'), post('c', 'C')];
    const after = [post('see', 'C'), post('a', 'A')];
    assert.deepEqual(settleCollection(posts, before, after), [
      post('see', 'C', { redirectFrom: ['c'] }),
      post('a', 'A'),
    ]);
  });

  it('matches by place when the slug and the text both changed', () => {
    const before = [post('a', 'A'), post('b', 'B')];
    const after = [post('a', 'A'), post('bee', 'Bee', { body: 'About B.' })];
    assert.deepEqual(
      (settleCollection(posts, before, after) as unknown[])[1],
      post('bee', 'Bee', { body: 'About B.', redirectFrom: ['b'] }),
    );
    // Nothing in common: one removed and another added in its place
    // (Codex review of internal PR 440).
    const replaced = [post('a', 'A'), post('brand-new', 'New')];
    assert.deepEqual(settleCollection(posts, before, replaced), replaced);
  });

  it('matches no one by place when two records could have swapped (Codex review of #440)', () => {
    const before = [post('a', 'A'), post('b', 'B')];
    const after = [post('bee', 'Bee'), post('ay', 'Ay')];
    assert.deepEqual(settleCollection(posts, before, after), after);
  });

  it('carries earlier former slugs, and drops one taken back', () => {
    const before = [post('b2', 'B', { redirectFrom: ['b1'] })];
    assert.deepEqual(
      settleCollection(posts, before, [
        post('b3', 'B', { redirectFrom: ['b1'] }),
      ]),
      [post('b3', 'B', { redirectFrom: ['b1', 'b2'] })],
    );
    assert.deepEqual(
      settleCollection(posts, before, [
        post('b1', 'B', { redirectFrom: ['b1'] }),
      ]),
      [post('b1', 'B', { redirectFrom: ['b2'] })],
    );
  });

  it('lets a new record take a former slug', () => {
    const before = [post('new', 'A', { redirectFrom: ['old'] })];
    const after = [
      post('new', 'A', { redirectFrom: ['old'] }),
      post('old', 'Other'),
    ];
    const settled = settleCollection(posts, before, after);
    assert.deepEqual(settled, [
      post('new', 'A', { redirectFrom: [] }),
      post('old', 'Other'),
    ]);
    assert.deepEqual(validateContent(posts, settled), []);
  });

  it('records nothing when the schema has no redirectFrom, or for a deletion', () => {
    const plain = structuredClone(postsSchema) as {
      items: { properties: Record<string, unknown> };
    };
    delete plain.items.properties.redirectFrom;
    const field = parsed(plain);
    assert.deepEqual(
      settleCollection(field, [post('b', 'B')], [post('bee', 'B')]),
      [post('bee', 'B')],
    );
    assert.deepEqual(
      settleCollection(
        posts,
        [post('a', 'A'), post('b', 'B')],
        [post('a', 'A')],
      ),
      [post('a', 'A')],
    );
  });

  it('leaves anything that is not a collection as it is', () => {
    const field = parsed({
      type: 'object',
      properties: { slug: { type: 'string' } },
    });
    const value = { slug: '' };
    assert.equal(settleCollection(field, {}, value), value);
  });
});
