import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { INSPECT_MESSAGE, INSPECTOR_SCRIPT, readTextEdit } from '@vibld/core';

/**
 * Edit text (D209) inside the page: the inspector script itself, run in a
 * DOM as if in the preview's frame, with a stand-in for the builder as its
 * parent. What it posts is read with the builder's own reader.
 */

const posted: Record<string, unknown>[] = [];
const builder = {
  postMessage(message: Record<string, unknown>) {
    posted.push(message);
  },
};

function fromBuilder(data: Record<string, unknown>) {
  const event = new window.MessageEvent('message', {
    data: { source: INSPECT_MESSAGE.toPage, ...data },
  });
  Object.defineProperty(event, 'source', { value: builder });
  window.dispatchEvent(event);
}

function key(target: Element, name: string) {
  const event = new window.KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element) {
  const event = new window.MouseEvent('click', {
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

const edits = () =>
  posted.filter((message) => message.kind === 'edited').map(readTextEdit);

describe('Edit text in the page (D209)', () => {
  let heading: HTMLElement;
  let link: HTMLAnchorElement;
  let appClicks = 0;

  before(() => {
    document.body.innerHTML =
      '<h1 id="title">Fresh coffee</h1><a id="more" href="/more">Read <b>more</b></a>';
    heading = document.getElementById('title')!;
    link = document.getElementById('more') as HTMLAnchorElement;
    link.addEventListener('click', () => {
      appClicks += 1;
    });
    // The page runs only inside a frame: a parent that is not itself.
    Object.defineProperty(window, 'parent', {
      value: builder,
      configurable: true,
    });
    new Function('parent', INSPECTOR_SCRIPT)(builder);
    fromBuilder({ kind: 'mode', mode: 'edit' });
  });

  it('makes the text clicked editable, without the click reaching the app', () => {
    assert.deepEqual(posted.at(-1), {
      kind: 'mode',
      mode: 'edit',
      source: INSPECT_MESSAGE.fromPage,
    });
    const pressed = click(link);
    assert.equal(pressed.defaultPrevented, true);
    assert.equal(appClicks, 0);
    assert.equal(link.isContentEditable, true);
    key(link, 'Escape');
    assert.equal(link.isContentEditable, false);
    assert.equal(link.innerHTML, 'Read <b>more</b>');
  });

  it('reports what was typed on Enter, and shows it at once', () => {
    click(heading);
    assert.equal(heading.isContentEditable, true);
    const original = heading.firstChild;
    heading.textContent = 'Hot  coffee';
    const enter = key(heading, 'Enter');
    assert.equal(enter.defaultPrevented, true);
    assert.equal(heading.isContentEditable, false);
    // The node React rendered, kept, showing the new text.
    assert.equal(heading.firstChild, original);
    assert.equal(heading.textContent, 'Hot coffee');
    const [edit] = edits();
    assert.equal(edit?.before, 'Fresh coffee');
    assert.equal(edit?.after, 'Hot coffee');
    assert.equal(edit?.element.tag, 'h1');
    assert.equal(edit?.element.id, 'title');
  });

  it('puts the old text back when the builder could not save it', () => {
    const [edit] = edits();
    fromBuilder({ kind: 'edit-result', id: edit?.id, ok: false });
    assert.equal(heading.textContent, 'Fresh coffee');
  });

  it('reports nothing for an edit undone with Escape, or left unchanged', () => {
    const count = edits().length;
    click(heading);
    heading.textContent = 'Something else';
    key(heading, 'Escape');
    assert.equal(heading.textContent, 'Fresh coffee');
    click(heading);
    key(heading, 'Enter');
    assert.equal(edits().length, count);
  });

  it('stops when the builder says so, putting back an edit in progress', () => {
    click(heading);
    heading.textContent = 'Half typed';
    fromBuilder({ kind: 'mode', mode: null });
    assert.equal(heading.isContentEditable, false);
    assert.equal(heading.textContent, 'Fresh coffee');
    const pressed = click(link);
    assert.equal(pressed.defaultPrevented, false);
    assert.equal(appClicks, 1);
  });
});
