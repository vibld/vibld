import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  contentEditProblem,
  emptyContent,
  formatContent,
  listContentFiles,
  parseContentSchema,
  validateContent,
} from '../src/content-schema.ts';
import type { ContentField } from '../src/content-schema.ts';

const menuSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Menu',
  type: 'object',
  required: ['heading', 'items'],
  properties: {
    heading: { type: 'string', title: 'Heading', minLength: 1 },
    intro: { type: 'string', format: 'textarea' },
    accent: { type: 'string', format: 'color' },
    items: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        required: ['name', 'price'],
        properties: {
          name: { type: 'string' },
          price: { type: 'number', minimum: 0 },
          photo: { type: 'string', format: 'image' },
          size: { enum: ['small', 'large'] },
          spicy: { type: 'boolean' },
          stock: { type: 'integer' },
        },
      },
    },
  },
};

function parsed(schema: unknown): ContentField {
  const result = parseContentSchema(schema);
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result.schema;
}

describe('parseContentSchema (D218)', () => {
  it('reads the fields a form draws', () => {
    const schema = parsed(menuSchema);
    assert.equal(schema.kind, 'object');
    if (schema.kind !== 'object') return;
    assert.deepEqual(
      schema.properties.map((p) => [p.key, p.field.kind, p.required]),
      [
        ['heading', 'string', true],
        ['intro', 'string', false],
        ['accent', 'string', false],
        ['items', 'array', true],
      ],
    );
    const items = schema.properties[3]!.field;
    assert.equal(items.kind === 'array' && items.maxItems, 3);
    const record = items.kind === 'array' ? items.items : null;
    assert.equal(record?.kind, 'object');
    if (record?.kind !== 'object') return;
    const size = record.properties.find((p) => p.key === 'size')!.field;
    assert.deepEqual(size, { kind: 'string', enum: ['small', 'large'] });
  });

  it('refuses what a form cannot draw, saying where', () => {
    const cases: Array<[unknown, RegExp]> = [
      [{ type: 'string' }, /object or a list/],
      [{ type: 'object' }, /no "properties"/],
      [
        { type: 'object', properties: { a: { $ref: '#/x' } } },
        /^a uses "\$ref"/,
      ],
      [
        { type: 'array', items: { type: ['string', 'null'] } },
        /^\[\] allows more than one type/,
      ],
      [
        { type: 'object', properties: { a: { enum: ['x', 2] } } },
        /^a lists choices/,
      ],
      [null, /^The schema is not a schema object/],
      [
        { type: 'object', properties: { n: { type: 'number', enum: [1, 2] } } },
        /^n lists choices that are not text/,
      ],
      [
        { type: 'object', properties: { a: { type: 'string', enum: [] } } },
        /^a lists no choices/,
      ],
      [
        { type: 'object', properties: { a: { type: 'string', pattern: 'x' } } },
        /^a uses "pattern"/,
      ],
      [
        { type: 'array', items: { type: 'string' }, uniqueItems: true },
        /^The schema uses "uniqueItems"/,
      ],
      [
        { type: 'object', required: ['slug'], properties: {} },
        /^The schema requires "slug" but does not describe it/,
      ],
      [
        {
          type: 'object',
          properties: {},
          additionalProperties: { type: 'string' },
        },
        /"additionalProperties" with a schema/,
      ],
    ];
    for (const [schema, error] of cases) {
      const result = parseContentSchema(schema);
      assert.equal(result.ok, false);
      assert.match(result.ok ? '' : result.error, error);
    }
  });

  it('refuses a schema nested deeper than a form goes', () => {
    let node: unknown = { type: 'string' };
    for (let i = 0; i < 10; i++) {
      node = { type: 'object', properties: { a: node } };
    }
    const result = parseContentSchema(node);
    assert.match(result.ok ? '' : result.error, /nests more than 8/);
  });
});

describe('validateContent (D218)', () => {
  const schema = parsed(menuSchema);

  it('passes content that fits', () => {
    assert.deepEqual(
      validateContent(schema, {
        heading: 'Lunch',
        accent: '#c0ffee',
        items: [
          {
            name: 'Soup',
            price: 6.5,
            photo: '/soup.jpg',
            size: 'small',
            spicy: false,
            stock: 3,
          },
          { name: 'Bread', price: 0, photo: 'https://example.com/b.jpg' },
        ],
      }),
      [],
    );
  });

  it('names each value that does not fit', () => {
    const problems = validateContent(schema, {
      heading: '',
      accent: 'red',
      items: [
        { name: 'Soup', price: -1, photo: 'javascript:alert(1)', stock: 1.5 },
        { price: '6' },
        { name: 'A', price: 1 },
        { name: 'B', price: 1 },
      ],
    });
    assert.deepEqual(
      problems.map((p) => p.path),
      [
        'heading',
        'accent',
        'items',
        'items[0].price',
        'items[0].photo',
        'items[0].stock',
        'items[1].name',
        'items[1].price',
      ],
    );
    assert.equal(problems[0]!.message, 'heading cannot be empty.');
    assert.equal(problems[2]!.message, 'items takes at most 3.');
  });

  it('says what the root has to be', () => {
    assert.deepEqual(validateContent(schema, []), [
      { path: '', message: 'The content has to be an object.' },
    ]);
  });
});

describe('emptyContent and formatContent (D218)', () => {
  it('starts a new entry with something a form can draw', () => {
    const schema = parsed(menuSchema);
    const items = schema.kind === 'object' ? schema.properties[3]!.field : null;
    assert.deepEqual(
      emptyContent(items?.kind === 'array' ? items.items : schema),
      {
        name: '',
        price: 0,
        photo: '',
        size: 'small',
        spicy: false,
        stock: 0,
      },
    );
  });

  it('writes two-space JSON with a last newline', () => {
    assert.equal(formatContent({ a: [1] }), '{\n  "a": [\n    1\n  ]\n}\n');
  });
});

describe('listContentFiles (D218)', () => {
  it('pairs each schema with the file beside it', () => {
    const listed = listContentFiles([
      { path: 'src/App.tsx', content: '' },
      { path: 'content/menu.json', content: '{"heading":"Lunch","items":[]}' },
      { path: 'content/menu.schema.json', content: JSON.stringify(menuSchema) },
      { path: 'content/orphan.schema.json', content: '{}' },
      { path: 'src/content/blog/posts.json', content: '[]' },
      {
        path: 'src/content/blog/posts.schema.json',
        content: JSON.stringify({ type: 'array', items: { type: 'string' } }),
      },
      { path: 'content/broken.json', content: '{' },
      {
        path: 'content/broken.schema.json',
        content: JSON.stringify({ type: 'object', properties: {} }),
      },
      { path: 'content/odd.json', content: '{}' },
      { path: 'content/odd.schema.json', content: '{"type":"string"}' },
    ]);
    assert.deepEqual(
      listed.map((f) => [f.path, f.name, f.title, f.problem ?? null]),
      [
        [
          'content/broken.json',
          'broken',
          'broken',
          'content/broken.json is not valid JSON.',
        ],
        ['content/menu.json', 'menu', 'Menu', null],
        [
          'content/odd.json',
          'odd',
          'odd',
          'The schema has to describe an object or a list.',
        ],
        ['src/content/blog/posts.json', 'blog/posts', 'blog/posts', null],
      ],
    );
    assert.deepEqual(listed[1]!.value, { heading: 'Lunch', items: [] });
    assert.equal(listed[1]!.schemaPath, 'content/menu.schema.json');
  });
});

describe('closed objects and edits (D218, Codex review of #436)', () => {
  it('holds additionalProperties: false to the listed keys', () => {
    const schema = parsed({
      type: 'object',
      additionalProperties: false,
      properties: { a: { type: 'string' } },
    });
    assert.deepEqual(validateContent(schema, { a: 'x', b: 1 }), [
      { path: 'b', message: 'b is not in the schema.' },
    ]);
  });

  it('refuses invalid JSON content whichever of the pair was written', () => {
    const files = [
      { path: 'content/odd.json', content: '{' },
      { path: 'content/odd.schema.json', content: '{"type":"string"}' },
    ];
    assert.equal(
      contentEditProblem(files, new Set(['content/odd.json'])),
      'content/odd.json is not valid JSON.',
    );
    assert.equal(
      contentEditProblem(files, new Set(['content/odd.schema.json'])),
      'content/odd.json is not valid JSON.',
    );
    assert.equal(
      contentEditProblem(files, new Set(['src/App.tsx'])),
      null,
      'a pair the edit did not touch is not checked',
    );
  });
});

describe('string lengths (D218, Codex review of #436)', () => {
  it('counts an emoji as one character', () => {
    const schema = parsed({
      type: 'object',
      properties: { a: { type: 'string', maxLength: 1, minLength: 1 } },
    });
    assert.deepEqual(validateContent(schema, { a: '\u{1F600}' }), []);
  });
});

describe('own keys (D218, Codex review of #436)', () => {
  it('does not read a field named like an Object method from the prototype', () => {
    const schema = parsed({
      type: 'object',
      properties: {
        constructor: { type: 'string' },
        toString: { type: 'string' },
      },
    });
    assert.deepEqual(validateContent(schema, {}), []);
  });
});
