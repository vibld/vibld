import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PreviewTextEdit, ProjectSnapshot } from '@vibld/core';
import {
  saveTextEdit,
  TEXT_EDIT_BUSY,
  TEXT_EDIT_MESSAGES,
} from '../src/generation/text-edit.ts';
import type { TextEditContext } from '../src/generation/text-edit.ts';
import type { FileEdit } from '../src/projects/projects-client.ts';

/**
 * Edit text in the preview (D209), from the builder's side: what is
 * written, against which revision, and what is said when it is not.
 */

const snapshot: ProjectSnapshot = {
  revision: 'r1',
  files: [
    {
      path: 'src/App.tsx',
      content:
        'export default function App() {\n  return <h1>Fresh coffee</h1>;\n}\n',
    },
    { path: 'src/styles.css', content: 'h1 { color: red; }' },
  ],
};

function edit(after: string, before = 'Fresh coffee'): PreviewTextEdit {
  return {
    id: 1,
    before,
    after,
    element: {
      tag: 'h1',
      classes: [],
      text: before,
      attributes: {},
      components: ['App'],
    },
  };
}

function context(overrides: Partial<TextEditContext> = {}) {
  const writes: { projectId: string; edit: FileEdit }[] = [];
  const adopted: ProjectSnapshot[] = [];
  let holds = 0;
  let releases = 0;
  const value: TextEditContext = {
    projectId: 'p1',
    snapshot,
    busy: false,
    async write(projectId, body) {
      writes.push({ projectId, edit: body });
      return {
        ok: true,
        value: { revision: 'r2', files: body.files ?? [] },
      };
    },
    adopt(_projectId, code) {
      adopted.push(code);
      return true;
    },
    hold() {
      holds += 1;
      return () => {
        releases += 1;
      };
    },
    ...overrides,
  };
  return {
    value,
    writes,
    adopted,
    holds: () => holds,
    releases: () => releases,
  };
}

describe('saving a text edit from the preview (D209)', () => {
  it('writes only the changed file against the accepted revision, and holds the result', async () => {
    const ctx = context();
    const outcome = await saveTextEdit(edit('Hot coffee'), ctx.value);
    assert.deepEqual(outcome, { saved: true, message: null });
    assert.equal(ctx.writes.length, 1);
    assert.equal(ctx.writes[0]!.projectId, 'p1');
    assert.equal(ctx.writes[0]!.edit.base, 'r1');
    assert.deepEqual(
      ctx.writes[0]!.edit.files?.map((file) => file.path),
      ['src/App.tsx'],
    );
    assert.match(
      ctx.writes[0]!.edit.files![0]!.content,
      /<h1>Hot coffee<\/h1>/,
    );
    assert.equal(ctx.adopted[0]?.revision, 'r2');
    assert.equal(ctx.holds(), 1);
    assert.equal(ctx.releases(), 1);
  });

  it('writes nothing for text it cannot place, and says so plainly', async () => {
    const ctx = context();
    const outcome = await saveTextEdit(
      edit('Something else', 'Not on the page'),
      ctx.value,
    );
    assert.deepEqual(outcome, {
      saved: false,
      message: TEXT_EDIT_MESSAGES['not-found'],
    });
    assert.match(outcome.message!, /Ask for the change in the chat instead\./);
    assert.equal(ctx.writes.length, 0);
    assert.equal(ctx.holds(), 0);
  });

  it('writes nothing while a build runs, or with no saved code', async () => {
    const busy = context({ busy: true });
    assert.deepEqual(await saveTextEdit(edit('Hot coffee'), busy.value), {
      saved: false,
      message: TEXT_EDIT_BUSY,
    });
    const empty = context({ snapshot: null });
    assert.equal(
      (await saveTextEdit(edit('Hot coffee'), empty.value)).saved,
      false,
    );
    assert.equal(busy.writes.length + empty.writes.length, 0);
  });

  it('passes on a refusal from the Worker, and releases its hold', async () => {
    const stale = context({
      async write() {
        return {
          ok: false,
          failure: { kind: 'changed', message: 'changed since' },
        };
      },
    });
    const outcome = await saveTextEdit(edit('Hot coffee'), stale.value);
    assert.equal(outcome.saved, false);
    assert.match(outcome.message!, /changed since the preview loaded/);
    assert.equal(stale.adopted.length, 0);
    assert.equal(stale.releases(), 1);

    const building = context({
      async write() {
        return {
          ok: false,
          failure: {
            kind: 'failed',
            status: 409,
            message:
              'A build is still running in this project. Wait for it to finish, then edit its files.',
          },
        };
      },
    });
    assert.match(
      (await saveTextEdit(edit('Hot coffee'), building.value)).message!,
      /still running/,
    );
  });

  it('counts the same text as saved, with nothing to write', async () => {
    const ctx = context();
    assert.deepEqual(await saveTextEdit(edit('Fresh   coffee'), ctx.value), {
      saved: true,
      message: null,
    });
    assert.equal(ctx.writes.length, 0);
  });
});
