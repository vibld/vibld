import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act, StrictMode } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

import type { ProjectSnapshot } from '@vibld/core';
import { ContentPanel } from '../src/components/ContentPanel.tsx';
import type { ContentDraftStore } from '../src/components/ContentPanel.tsx';
import {
  CONTENT_BUSY,
  saveContentFile,
} from '../src/generation/content-edit.ts';
import type { ContentSaveContext } from '../src/generation/content-edit.ts';
import type { FileEdit } from '../src/projects/projects-client.ts';

/**
 * Content files with a generated editor (D218), from the builder's side:
 * the form drawn from a schema, what a save writes and against which
 * revision, and what is said when it does not.
 */

const schema = {
  title: 'Menu',
  type: 'object',
  required: ['heading', 'items'],
  properties: {
    heading: { type: 'string', title: 'Heading', minLength: 1 },
    open: { type: 'boolean', title: 'Open today' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        title: 'Dish',
        required: ['name', 'price'],
        properties: {
          name: { type: 'string' },
          price: { type: 'number', minimum: 0 },
        },
      },
    },
  },
};

const menu = {
  heading: 'Lunch',
  open: true,
  items: [{ name: 'Soup', price: 6 }],
};

const snapshot: ProjectSnapshot = {
  revision: 'r1',
  files: [
    { path: 'src/App.tsx', content: 'export default 1;' },
    {
      path: 'content/menu.json',
      content: `${JSON.stringify(menu, null, 2)}\n`,
    },
    { path: 'content/menu.schema.json', content: JSON.stringify(schema) },
  ],
};

function context(overrides: Partial<ContentSaveContext> = {}) {
  const writes: { projectId: string; edit: FileEdit }[] = [];
  const adopted: ProjectSnapshot[] = [];
  let releases = 0;
  const value: ContentSaveContext = {
    projectId: 'p1',
    snapshot,
    busy: false,
    async write(projectId, body) {
      writes.push({ projectId, edit: body });
      return { ok: true, value: { revision: 'r2', files: snapshot.files } };
    },
    adopt(_projectId, code) {
      adopted.push(code);
      return true;
    },
    hold() {
      return () => {
        releases += 1;
      };
    },
    ...overrides,
  };
  return { value, writes, adopted, releases: () => releases };
}

describe('saving a content file (D218)', () => {
  it('writes the one file, formatted, against the accepted revision', async () => {
    const ctx = context();
    const next = { ...menu, heading: 'Dinner' };
    const outcome = await saveContentFile('content/menu.json', next, ctx.value);
    assert.deepEqual(outcome, { saved: true, message: null, problems: [] });
    assert.deepEqual(ctx.writes, [
      {
        projectId: 'p1',
        edit: {
          base: 'r1',
          files: [
            {
              path: 'content/menu.json',
              content: `${JSON.stringify(next, null, 2)}\n`,
            },
          ],
        },
      },
    ]);
    assert.equal(ctx.adopted[0]?.revision, 'r2');
    assert.equal(ctx.releases(), 1);
  });

  it('writes nothing for values that do not fit, and names them', async () => {
    const ctx = context();
    const outcome = await saveContentFile(
      'content/menu.json',
      { heading: '', items: [{ name: 'Soup', price: -1 }] },
      ctx.value,
    );
    assert.equal(outcome.saved, false);
    assert.deepEqual(
      outcome.problems.map((p) => p.path),
      ['heading', 'items[0].price'],
    );
    assert.equal(
      outcome.message,
      '2 values need fixing before this can be saved.',
    );
    assert.equal(ctx.writes.length, 0);
  });

  it('writes nothing when nothing changed, while busy, or for a file gone', async () => {
    const same = context();
    assert.equal(
      (await saveContentFile('content/menu.json', menu, same.value)).saved,
      true,
    );
    const busy = context({ busy: true });
    assert.equal(
      (await saveContentFile('content/menu.json', menu, busy.value)).message,
      CONTENT_BUSY,
    );
    const gone = context();
    assert.match(
      (await saveContentFile('content/other.json', {}, gone.value)).message!,
      /no longer in the project/,
    );
    assert.equal(
      same.writes.length + busy.writes.length + gone.writes.length,
      0,
    );
  });

  it('says to open the project again when it moved on', async () => {
    const ctx = context({
      async write() {
        return { ok: false, failure: { kind: 'changed', message: 'moved' } };
      },
    });
    const outcome = await saveContentFile(
      'content/menu.json',
      { ...menu, heading: 'Dinner' },
      ctx.value,
    );
    assert.equal(outcome.saved, false);
    assert.match(outcome.message!, /Open the project again/);
    assert.equal(ctx.releases(), 1);
  });
});

async function settle() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

async function render(element: ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root;
  await act(async () => {
    root = createRoot(container);
    root.render(element);
    await settle();
  });
  const button = (text: RegExp) =>
    [...container.querySelectorAll('button')].find((b) =>
      text.test(b.textContent ?? ''),
    );
  return {
    container,
    text: () => container.textContent ?? '',
    button,
    async press(text: RegExp) {
      const target = button(text);
      assert.ok(target instanceof window.HTMLButtonElement, `no ${text}`);
      await act(async () => {
        target.click();
        await settle();
      });
    },
    async type(label: string, value: string) {
      const field = [...container.querySelectorAll('label')].find(
        (entry) => entry.textContent === label,
      );
      const input = field
        ? container.ownerDocument.getElementById(field.htmlFor)
        : null;
      assert.ok(input instanceof window.HTMLInputElement, `no ${label}`);
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value',
        )?.set?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    },
    async rerender(next: ReactElement) {
      await act(async () => {
        root.render(next);
        await settle();
      });
    },
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('saving a content collection (D211)', () => {
  const postsSchema = {
    type: 'array',
    items: {
      type: 'object',
      required: ['slug', 'title'],
      properties: {
        slug: { type: 'string' },
        redirectFrom: { type: 'array', items: { type: 'string' } },
        title: { type: 'string', minLength: 1 },
      },
    },
  };
  const posts = [{ slug: 'hello', title: 'Hello' }];
  const withPosts: ProjectSnapshot = {
    revision: 'r1',
    files: [
      {
        path: 'src/content/posts.json',
        content: `${JSON.stringify(posts, null, 2)}\n`,
      },
      {
        path: 'src/content/posts.schema.json',
        content: JSON.stringify(postsSchema),
      },
    ],
  };
  const written = (ctx: ReturnType<typeof context>) =>
    JSON.parse(ctx.writes[0]!.edit.files![0]!.content) as unknown;

  it('keeps the old slug of a renamed post, and slugs a new one', async () => {
    const ctx = context({ snapshot: withPosts });
    const outcome = await saveContentFile(
      'src/content/posts.json',
      [
        { slug: 'hello-world', title: 'Hello' },
        { slug: '', title: 'Second Post' },
      ],
      ctx.value,
    );
    assert.equal(outcome.saved, true, outcome.message ?? '');
    assert.deepEqual(written(ctx), [
      { slug: 'hello-world', title: 'Hello', redirectFrom: ['hello'] },
      { slug: 'second-post', title: 'Second Post' },
    ]);
  });

  it('refuses a slug that is not one, and two posts at one address', async () => {
    const ctx = context({ snapshot: withPosts });
    const outcome = await saveContentFile(
      'src/content/posts.json',
      [
        { slug: 'Hello World', title: 'Hello' },
        { slug: 'hello', title: 'Again' },
        { slug: 'hello', title: 'Twice' },
      ],
      ctx.value,
    );
    assert.equal(outcome.saved, false);
    assert.deepEqual(
      outcome.problems.map((p) => p.path),
      ['[0].slug', '[2].slug'],
    );
    assert.equal(ctx.writes.length, 0);
  });
});

describe('saving Markdown records (D241)', () => {
  const schema = {
    type: 'array',
    items: {
      type: 'object',
      required: ['slug', 'title'],
      properties: {
        slug: { type: 'string' },
        redirectFrom: { type: 'array', items: { type: 'string' } },
        title: { type: 'string', minLength: 1 },
        body: { type: 'string', format: 'textarea' },
      },
    },
  };
  const withRecords: ProjectSnapshot = {
    revision: 'r1',
    files: [
      {
        path: 'src/content/posts.schema.json',
        content: JSON.stringify(schema),
      },
      { path: 'src/content/posts/hello.md', content: 'title: x' },
      {
        path: 'src/content/posts/keep.md',
        content: '---\ntitle: Keep\n---\nAs is.',
      },
    ],
  };

  it('writes a file per changed record and deletes a renamed one', async () => {
    const ctx = context({
      snapshot: {
        ...withRecords,
        files: withRecords.files.map((file) =>
          file.path.endsWith('hello.md')
            ? { ...file, content: '---\ntitle: Hello\n---\nHi.' }
            : file,
        ),
      },
    });
    const outcome = await saveContentFile(
      'src/content/posts/',
      [
        { slug: 'hello-world', title: 'Hello', body: 'Hi.' },
        { slug: 'keep', title: 'Keep', body: 'As is.' },
      ],
      ctx.value,
    );
    assert.equal(outcome.saved, true, outcome.message ?? '');
    assert.deepEqual(ctx.writes[0]!.edit, {
      base: 'r1',
      files: [
        {
          path: 'src/content/posts/hello-world.md',
          content: '---\ntitle: "Hello"\nredirectFrom: ["hello"]\n---\n\nHi.\n',
        },
      ],
      delete: ['src/content/posts/hello.md'],
    });
  });
});

describe('the Content tab (D218)', () => {
  it('says how to get content files when there are none', async () => {
    const view = await render(
      <ContentPanel
        projectId="p1"
        snapshot={{ revision: 'r1', files: [snapshot.files[0]!] }}
        busy={false}
      />,
    );
    assert.match(view.text(), /no content files yet/);
    view.unmount();
  });

  it('draws the form, and saves an edit as a checkpoint', async () => {
    const saved: ProjectSnapshot[] = [];
    const calls: { url: string; body: unknown }[] = [];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return new Response(
        JSON.stringify({ snapshot: { revision: 'r2', files: snapshot.files } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;
    const view = await render(
      <ContentPanel
        projectId="p1"
        snapshot={snapshot}
        busy={false}
        onSaved={(_id, code) => {
          saved.push(code);
          return true;
        }}
      />,
    );
    assert.match(view.text(), /Menu/);
    assert.match(view.text(), /content\/menu\.json/);
    assert.ok(view.button(/^Save$/)?.disabled, 'Save is off until a change');
    await view.type('Heading', 'Dinner');
    await view.type('Price', '7.5');
    assert.equal(view.button(/^Save$/)?.disabled, false);
    await view.press(/^Save$/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.url, '/api/projects/p1/files');
    const body = calls[0]!.body as FileEdit;
    assert.equal(body.base, 'r1');
    assert.deepEqual(JSON.parse(body.files![0]!.content), {
      heading: 'Dinner',
      open: true,
      items: [{ name: 'Soup', price: 7.5 }],
    });
    assert.equal(saved[0]?.revision, 'r2');
    assert.match(view.text(), /Saved\./);
    view.unmount();
  });

  it('holds the fields while a save is on its way (Codex review of #436)', async () => {
    let answer: (response: Response) => void = () => {};
    globalThis.fetch = (() =>
      new Promise<Response>((resolve) => {
        answer = resolve;
      })) as typeof fetch;
    const view = await render(
      <ContentPanel
        projectId="p1"
        snapshot={snapshot}
        busy={false}
        onSaved={() => true}
      />,
    );
    const hold = () =>
      view.container.querySelector(
        'fieldset.content__hold',
      ) as HTMLFieldSetElement;
    assert.equal(hold().disabled, false);
    await view.type('Heading', 'Dinner');
    await view.press(/^Save$/);
    assert.equal(hold().disabled, true, 'nothing typed now is lost');
    await act(async () => {
      answer(
        new Response(
          JSON.stringify({
            snapshot: { revision: 'r2', files: snapshot.files },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
      await settle();
    });
    assert.equal(hold().disabled, false);
    view.unmount();
  });

  it('drops a key a closed object does not list, and sets no native maxLength (Codex review of #436)', async () => {
    const closed: ProjectSnapshot = {
      revision: 'r1',
      files: [
        {
          path: 'content/hero.json',
          content: JSON.stringify({ title: 'Hi', stray: 1 }),
        },
        {
          path: 'content/hero.schema.json',
          content: JSON.stringify({
            title: 'Hero',
            type: 'object',
            additionalProperties: false,
            properties: { title: { type: 'string', maxLength: 1 } },
          }),
        },
      ],
    };
    const calls: unknown[] = [];
    globalThis.fetch = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      calls.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({ snapshot: { revision: 'r2', files: closed.files } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;
    const view = await render(
      <ContentPanel
        projectId="p1"
        snapshot={closed}
        busy={false}
        onSaved={() => true}
      />,
    );
    const input = view.container.querySelector('input') as HTMLInputElement;
    assert.equal(input.getAttribute('maxlength'), null);
    await view.type('Title', '\u{1F600}');
    await view.press(/^Save$/);
    assert.equal(calls.length, 1);
    const body = calls[0] as FileEdit;
    assert.deepEqual(JSON.parse(body.files![0]!.content), {
      title: '\u{1F600}',
    });
    view.unmount();
  });

  it('finishes a save under StrictMode (Codex review of #436)', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ snapshot: { revision: 'r2', files: snapshot.files } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;
    const view = await render(
      <StrictMode>
        <ContentPanel
          projectId="p1"
          snapshot={snapshot}
          busy={false}
          onSaved={() => true}
        />
      </StrictMode>,
    );
    await view.type('Heading', 'Dinner');
    await view.press(/^Save$/);
    assert.match(view.text(), /Saved\./);
    assert.equal(view.button(/^Save$/)?.textContent, 'Save');
    view.unmount();
  });

  it('leaves out an optional text field that is emptied (Codex review of #436)', async () => {
    const files = [
      {
        path: 'content/hero.json',
        content: JSON.stringify({ title: 'Hi', note: 'x' }),
      },
      {
        path: 'content/hero.schema.json',
        content: JSON.stringify({
          title: 'Hero',
          type: 'object',
          required: ['title'],
          properties: {
            title: { type: 'string' },
            note: { type: 'string', minLength: 1 },
          },
        }),
      },
    ];
    const calls: FileEdit[] = [];
    globalThis.fetch = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      calls.push(JSON.parse(String(init?.body)) as FileEdit);
      return new Response(
        JSON.stringify({ snapshot: { revision: 'r2', files } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;
    const view = await render(
      <ContentPanel
        projectId="p1"
        snapshot={{ revision: 'r1', files }}
        busy={false}
        onSaved={() => true}
      />,
    );
    await view.type('Note', '');
    await view.press(/^Save$/);
    assert.equal(calls.length, 1);
    assert.deepEqual(JSON.parse(calls[0]!.files![0]!.content), { title: 'Hi' });
    view.unmount();
  });

  it('marks a value that does not fit and sends nothing', async () => {
    let fetched = 0;
    globalThis.fetch = (async () => {
      fetched += 1;
      return new Response('{}');
    }) as typeof fetch;
    const view = await render(
      <ContentPanel projectId="p1" snapshot={snapshot} busy={false} />,
    );
    await view.type('Heading', '');
    await view.press(/^Save$/);
    assert.equal(fetched, 0);
    assert.match(view.text(), /heading cannot be empty\./);
    view.unmount();
  });

  it('takes a path in the site for an image (Codex review of #436)', async () => {
    const withPhoto: ProjectSnapshot = {
      revision: 'r1',
      files: [
        { path: 'content/hero.json', content: '{"photo":"/hero.jpg"}' },
        {
          path: 'content/hero.schema.json',
          content: JSON.stringify({
            type: 'object',
            properties: { photo: { type: 'string', format: 'image' } },
          }),
        },
      ],
    };
    const view = await render(
      <ContentPanel projectId="p1" snapshot={withPhoto} busy={false} />,
    );
    const photo =
      view.container.querySelector<HTMLInputElement>('#content-photo');
    assert.equal(photo?.type, 'text');
    assert.equal(photo?.value, '/hero.jpg');
    view.unmount();
  });

  it('keeps what was typed in one file while another is open (Codex review of #436)', async () => {
    const two: ProjectSnapshot = {
      revision: 'r1',
      files: [
        ...snapshot.files,
        { path: 'content/hours.json', content: '{"note":"Daily"}' },
        {
          path: 'content/hours.schema.json',
          content: JSON.stringify({
            title: 'Hours',
            type: 'object',
            properties: { note: { type: 'string', title: 'Note' } },
          }),
        },
      ],
    };
    const view = await render(
      <ContentPanel projectId="p1" snapshot={two} busy={false} />,
    );
    await view.press(/^Menucontent\/menu\.json$/);
    await view.type('Heading', 'Typed');
    await view.press(/^Hourscontent\/hours\.json$/);
    assert.match(view.text(), /Note/);
    await view.press(/^Menucontent\/menu\.json$/);
    const heading =
      view.container.querySelector<HTMLInputElement>('#content-heading');
    assert.equal(heading?.value, 'Typed');
    assert.equal(view.container.querySelector('form')?.noValidate, true);
    view.unmount();
  });

  it('keeps what was typed in drafts held outside the panel', async () => {
    let held: Record<string, unknown> = {};
    const store: ContentDraftStore = [
      {},
      (next) => {
        held = typeof next === 'function' ? next(held as never) : next;
      },
    ];
    const view = await render(
      <ContentPanel
        projectId="p1"
        snapshot={snapshot}
        busy={false}
        drafts={store}
      />,
    );
    await view.type('Heading', 'Typed');
    assert.equal((held['p1:content/menu.json'] as any)?.value.heading, 'Typed');
    view.unmount();
    const again = await render(
      <ContentPanel
        projectId="p1"
        snapshot={snapshot}
        busy={false}
        drafts={[held as never, store[1]]}
      />,
    );
    assert.equal(
      again.container.querySelector<HTMLInputElement>('#content-heading')
        ?.value,
      'Typed',
    );
    again.unmount();
  });

  it('adds and removes list entries', async () => {
    const view = await render(
      <ContentPanel projectId="p1" snapshot={snapshot} busy={false} />,
    );
    await view.press(/Add dish/);
    assert.match(view.text(), /Dish 2/);
    await view.press(/Remove/);
    assert.doesNotMatch(view.text(), /Dish 2/);
    view.unmount();
  });

  it('puts the form back when a build rewrites the file', async () => {
    const view = await render(
      <ContentPanel projectId="p1" snapshot={snapshot} busy={false} />,
    );
    await view.type('Heading', 'Typed');
    const rebuilt: ProjectSnapshot = {
      revision: 'r3',
      files: snapshot.files.map((file) =>
        file.path === 'content/menu.json'
          ? { ...file, content: JSON.stringify({ ...menu, heading: 'Brunch' }) }
          : file,
      ),
    };
    await view.rerender(
      <ContentPanel projectId="p1" snapshot={rebuilt} busy={false} />,
    );
    const heading =
      view.container.querySelector<HTMLInputElement>('#content-heading');
    assert.equal(heading?.value, 'Brunch');
    view.unmount();
  });

  it('puts Markdown records back when a build rewrites one (D241, Codex review of #440)', async () => {
    const schema = JSON.stringify({
      type: 'array',
      items: {
        type: 'object',
        required: ['slug', 'title'],
        properties: { slug: { type: 'string' }, title: { type: 'string' } },
      },
    });
    const posts = (title: string): ProjectSnapshot => ({
      revision: title,
      files: [
        { path: 'src/content/posts.schema.json', content: schema },
        {
          path: 'src/content/posts/hello.md',
          content: `---\ntitle: "${title}"\n---\nHi.`,
        },
      ],
    });
    const view = await render(
      <ContentPanel projectId="p1" snapshot={posts('Hello')} busy={false} />,
    );
    const title = () =>
      view.container.querySelector<HTMLInputElement>('#content--0-title');
    assert.equal(title()?.value, 'Hello');
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set?.call(title(), 'Typed');
      title()!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(title()?.value, 'Typed');
    await view.rerender(
      <ContentPanel projectId="p1" snapshot={posts('Rebuilt')} busy={false} />,
    );
    assert.equal(title()?.value, 'Rebuilt');
    // One file a record, read in name order: no order to move them in
    // (Codex review of internal PR 440).
    assert.doesNotMatch(view.container.textContent ?? '', /Move up/);
    view.unmount();
  });

  it('says why a schema cannot be drawn', async () => {
    const view = await render(
      <ContentPanel
        projectId="p1"
        snapshot={{
          revision: 'r1',
          files: [
            { path: 'content/odd.json', content: '{}' },
            {
              path: 'content/odd.schema.json',
              content: JSON.stringify({
                type: 'object',
                properties: { a: { oneOf: [] } },
              }),
            },
          ],
        }}
        busy={false}
      />,
    );
    assert.match(view.text(), /a uses "oneOf"\. Ask in the chat to fix it/);
    view.unmount();
  });
});
