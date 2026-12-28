import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { ProjectSnapshot } from '@vibld/core';

import { PublishButton } from '../src/components/PublishButton.tsx';

/**
 * Publishing, as it is actually wired.
 *
 * Every rule in here was written and never run: the runner errors on JSX, so
 * until the harness on internal PR 124 this component was typechecked and nothing more.
 */

function snapshot(revision: string): ProjectSnapshot {
  return {
    revision,
    // Content that names its own revision, so a test can tell which
    // checkpoint's work actually left the browser.
    files: [{ path: 'index.html', content: `<h1>${revision}</h1>` }],
  } as ProjectSnapshot;
}

function reply(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface Call {
  url: string;
  /** Publishing and taking down differ by verb, so the verb is recorded. */
  method?: string;
  body?: Record<string, unknown>;
}

function serving(answer: () => Response | Promise<Response>): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      ...(init?.method ? { method: init.method } : {}),
      ...(init?.body
        ? { body: JSON.parse(String(init.body)) as Record<string, unknown> }
        : {}),
    });
    return answer();
  }) as typeof fetch;
  return calls;
}

/**
 * A reply held back, so a publish can be caught mid-flight.
 *
 * `land` resolves it and then drains the microtasks behind it: the request
 * settling is three awaits away from the state it sets, and `act` alone
 * returns before the last of them.
 */
function held(response: () => Response) {
  let open: (() => void) | undefined;
  const waiting = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    answer: async () => {
      await waiting;
      return response();
    },
    async land() {
      await act(async () => {
        open?.();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    },
  };
}

/** The confirmation ADR-0013 requires, if it is on screen. */
function panelOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector('[aria-label="Confirm publishing"]');
}

// `window.HTMLButtonElement` rather than the bare global: the harness puts
// jsdom's constructors on `window` only, the same reason `type` below reaches
// through `window.HTMLInputElement`.
async function press(button: Element | null | undefined, what: string) {
  assert.ok(button instanceof window.HTMLButtonElement, `no ${what}`);
  await act(async () => {
    button.click();
  });
}

async function mount(element: React.ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root;
  await act(async () => {
    root = createRoot(container);
    root.render(element);
  });

  function confirming(): boolean {
    return panelOf(container) !== null;
  }

  /** The first press: raise the decision. */
  async function ask() {
    assert.equal(confirming(), false, 'a confirmation was already open');
    await press(container.querySelector('button'), 'publish button');
  }

  /** The second press: take it. */
  async function confirm() {
    const panel = panelOf(container);
    assert.ok(panel, 'no confirmation to answer');
    await press(panel.querySelector('button'), 'confirm button');
  }

  /** The takedown trigger, when there is something up to take down. */
  function takeDownButton(): HTMLButtonElement | undefined {
    return [...container.querySelectorAll('button')].find((button) =>
      /Take it down|Taking down/.test(button.textContent ?? ''),
    );
  }

  async function askToTakeDown() {
    await press(takeDownButton(), 'take-down button');
  }

  async function cancel() {
    const panel = panelOf(container);
    assert.ok(panel, 'no confirmation to cancel');
    await press([...panel.querySelectorAll('button')].at(-1), 'cancel button');
  }

  return {
    container,
    confirming,
    ask,
    confirm,
    cancel,
    takeDownButton,
    askToTakeDown,
    async render(next: React.ReactNode) {
      await act(async () => root.render(next));
    },
    slug(): HTMLInputElement | null {
      return container.querySelector('input');
    },
    async type(value: string) {
      const input = container.querySelector('input');
      assert.ok(input, 'no slug field');
      await act(async () => {
        // What React listens for: setting `.value` alone does not notify it.
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value',
        )?.set;
        setter?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    },
    /**
     * Publish, the way somebody does it: raise the decision and take it.
     *
     * Two presses rather than one since ADR-0013, and the tests that are
     * about something else say "publish" rather than spelling both out. The
     * tests that are about the decision itself use `ask`, `confirm` and
     * `cancel` directly.
     */
    async click() {
      await ask();
      if (confirming()) await confirm();
    },
    label(): string {
      return container.querySelector('button')?.textContent ?? '';
    },
    busy(): boolean {
      return container.querySelector('button')?.disabled ?? false;
    },
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('publishing an accepted checkpoint', () => {
  it('refuses an empty slug without asking the server', async () => {
    const calls = serving(() => reply({}));
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.click();

    assert.deepEqual(calls, [], 'it published without a slug');
    assert.match(view.container.textContent ?? '', /Choose a web address/);
    view.unmount();
  });

  it('suggests an address from the project name and takes one with spaces (D328)', async () => {
    const calls = serving(() =>
      reply({ ok: true, slug: 'x', url: 'https://x.example', skipped: [] }),
    );
    const view = await mount(
      <PublishButton snapshot={snapshot('r1')} projectName="Creek Cleanup!" />,
    );
    assert.equal(view.slug()?.value, 'creek-cleanup');
    await view.type('Spring Creek ');
    assert.equal(view.slug()?.value, 'spring-creek-');
    await view.click();
    assert.equal(calls[0]?.body?.slug, 'spring-creek');
    view.unmount();
  });

  it('refuses an address the server would, before building (D328)', async () => {
    const calls = serving(() => reply({}));
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r1')}
        projectName="Untitled project"
      />,
    );
    assert.equal(view.slug()?.value, '');
    await view.type('sh-abc');
    await view.click();
    assert.deepEqual(calls, []);
    assert.ok(view.container.querySelector('[role="alert"]'));
    view.unmount();
  });

  it('sends the slug that was typed', async () => {
    const calls = serving(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();

    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.body?.slug, 'my-site');
    assert.match(
      view.container.textContent ?? '',
      /https:\/\/my-site\.example/,
    );
    view.unmount();
  });

  it('reuses the slug it published under, and stops asking for one', async () => {
    const calls = serving(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();

    assert.equal(view.slug(), null, 'it still asks for a slug it already has');
    assert.match(view.label(), /Republish/);

    await view.click();
    assert.equal(calls.length, 2);
    assert.equal(calls[1]?.body?.slug, 'my-site');
    view.unmount();
  });

  it('names the files it could not publish', async () => {
    serving(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: ['app.tsx'],
      }),
    );
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();

    assert.match(view.container.textContent ?? '', /skipped file/);
    assert.match(view.container.textContent ?? '', /app\.tsx/);
    view.unmount();
  });

  it('keeps the slug across a new checkpoint, so nobody retypes it', async () => {
    // The site's name is not a fact about one checkpoint. Forgetting it with
    // the result would ask somebody to retype it after every accepted change.
    const calls = serving(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    await view.render(<PublishButton snapshot={snapshot('r2')} />);

    assert.equal(view.slug(), null, 'it asked again for a slug it already had');
    assert.match(view.label(), /Republish/);

    await view.click();
    assert.equal(calls.length, 2);
    assert.equal(calls[1]?.body?.slug, 'my-site');
    view.unmount();
  });

  it('discards a publish that lands after the checkpoint moved on', async () => {
    // Clearing the result is only half of it. The request that was already
    // in flight still answers, and an unguarded completion then puts the
    // previous checkpoint's address back beside the new one, which is the
    // sentence this component is being fixed for. The same latest-wins gate
    // the push button uses on internal PR 123.
    const reply1 = held(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    serving(reply1.answer);
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();

    await view.render(<PublishButton snapshot={snapshot('r2')} />);
    await reply1.land();

    assert.doesNotMatch(
      view.container.textContent ?? '',
      /my-site\.example/,
      'a superseded publish said the new checkpoint was live',
    );
    assert.equal(view.busy(), false, 'the button was left waiting on it');
    view.unmount();
  });

  it('leaves an abandoned republish knowing the name it published under', async () => {
    // Putting the wait back to idle must not throw away what was already
    // known. It also must not invent it: the slug that comes back is the one
    // an earlier publish went out under, not the one this abandoned request
    // was carrying, whose fate nobody saw.
    const first = held(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    const calls = serving(first.answer);
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    await first.land();

    const second = held(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    serving(second.answer);
    await view.render(<PublishButton snapshot={snapshot('r2')} />);
    await view.click();
    await view.render(<PublishButton snapshot={snapshot('r3')} />);
    await second.land();

    assert.equal(view.slug(), null, 'it asked again for a slug it already had');
    assert.match(view.label(), /Republish/);

    await view.click();
    assert.equal(calls.length, 1, 'the first fake kept being called');
    view.unmount();
  });

  it('stops saying the project is live once a new checkpoint arrives', async () => {
    // The same rule the push button needed on internal PR 123: what is live is the
    // checkpoint that was published, and a later one has not been. Leaving
    // the sentence up reads as though the new work is already on the web.
    serving(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    assert.match(view.container.textContent ?? '', /my-site\.example/);

    await view.render(<PublishButton snapshot={snapshot('r2')} />);
    assert.doesNotMatch(
      view.container.textContent ?? '',
      /Live at/,
      'it said the new checkpoint was live when only the old one was',
    );
    // The address stays, saying which version is on it.
    assert.match(
      view.container.textContent ?? '',
      /my-site\.example\. It shows the last version you published\./,
    );
    view.unmount();
  });
});

/**
 * ADR-0013: publishing is a decision, not a click.
 *
 * The rest of this file is about what happens once somebody has decided.
 * This is about the deciding, which is the half that makes the publish
 * button different from every other button in the builder: it is the only
 * one whose result a stranger can see, and there is no undo behind it yet.
 */
describe('the publish confirmation', () => {
  it('sends nothing on the first press', async () => {
    const calls = serving(() => reply({}));
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.ask();

    assert.equal(view.confirming(), true, 'it did not ask');
    assert.deepEqual(calls, [], 'one press published');
    view.unmount();
  });

  it('names the slug and the checkpoint that would go live', async () => {
    // Not a generic "are you sure". A confirmation that does not say what is
    // about to become public is a click with an extra step in front of it.
    serving(() => reply({}));
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.ask();

    const said = view.container.textContent ?? '';
    assert.match(said, /my-site/, 'it did not name the slug');
    assert.match(said, /r1/, 'it did not name the checkpoint');
    view.unmount();
  });

  it('says a republish replaces what is already live', async () => {
    // The first publish and the fifth are different acts: one puts a name on
    // the web, the other overwrites what that name is already serving.
    serving(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    await view.render(<PublishButton snapshot={snapshot('r2')} />);
    await view.ask();

    const said = view.container.textContent ?? '';
    assert.match(said, /Replace/, 'a republish read like a first publish');
    assert.match(said, /r2/, 'it named the wrong checkpoint');
    view.unmount();
  });

  it('publishes nothing when the decision is declined', async () => {
    const calls = serving(() => reply({}));
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.ask();
    await view.cancel();

    assert.deepEqual(calls, [], 'cancelling published');
    assert.equal(view.confirming(), false, 'the confirmation stayed open');
    assert.match(view.label(), /Publish/, 'the button did not come back');
    view.unmount();
  });

  it('keeps the typed slug after a declined decision', async () => {
    // Declining is not a reason to make somebody retype the name. It is a
    // reason not to publish.
    const calls = serving(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.ask();
    await view.cancel();
    await view.click();

    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.body?.slug, 'my-site');
    view.unmount();
  });

  it('sends the files of the checkpoint the confirmation named', async () => {
    // Only that the right work leaves the browser. The stronger claim --
    // that answering a confirmation cannot publish a *different* checkpoint
    // -- is structural rather than tested: the confirmation carries its own
    // files, so there is no reading of "current" left to go stale. A test
    // cannot tell the two apart from out here, because the effect above
    // withdraws a confirmation before the checkpoint it named can change.
    const calls = serving(() =>
      reply({
        ok: true,
        slug: 'my-site',
        url: 'https://my-site.example',
        skipped: [],
      }),
    );
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0]?.body?.files, [
      { path: 'index.html', content: '<h1>r1</h1>' },
    ]);
    view.unmount();
  });

  it('withdraws a confirmation whose checkpoint moved on', async () => {
    // The sentence on screen names a revision. Once the project has moved
    // past it, answering that sentence would publish work nobody was shown,
    // which is the one outcome two presses exist to prevent.
    const calls = serving(() => reply({}));
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.ask();
    await view.render(<PublishButton snapshot={snapshot('r2')} />);

    assert.equal(view.confirming(), false, 'a stale confirmation stayed up');
    assert.deepEqual(calls, [], 'it published on the way past');
    view.unmount();
  });
});

/**
 * ADR-0013 makes rollback "a first-class, person-taken action". Until this
 * existed there was no way off the web at all: nothing in the product, and
 * nothing an operator could run, removed a published site.
 */
describe('taking a published site down', () => {
  function publishReply() {
    return reply({
      ok: true,
      slug: 'my-site',
      url: 'https://my-site.example',
      skipped: [],
    });
  }

  it('tells the menu around it the address it published to, once', async () => {
    // The Ship menu builds the private link on it (D295).
    serving(publishReply);
    const told: string[] = [];
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r1')}
        onPublished={(url) => told.push(url)}
      />,
    );
    await view.type('my-site');
    await view.click();
    assert.deepEqual(told, ['https://my-site.example']);
    view.unmount();
  });

  it('offers nothing to take down before anything is published', async () => {
    serving(() => reply({}));
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    assert.equal(view.takeDownButton(), undefined);
    view.unmount();
  });

  it('sends nothing on the first press', async () => {
    let answer = publishReply;
    const calls = serving(() => answer());
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    assert.equal(calls.length, 1);

    answer = () => reply({ slug: 'my-site' });
    await view.askToTakeDown();

    assert.equal(view.confirming(), true, 'it did not ask');
    assert.equal(calls.length, 1, 'one press took the site down');
    view.unmount();
  });

  it('names the site, and says the name is kept', async () => {
    // The two halves somebody needs to decide: the address stops working,
    // and nobody else gets to claim it.
    serving(publishReply);
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    await view.askToTakeDown();

    const said = view.container.textContent ?? '';
    assert.match(said, /my-site/);
    assert.match(said, /off the web/);
    assert.match(said, /name stays yours/);
    view.unmount();
  });

  it('takes nothing down when the decision is declined', async () => {
    let answer = publishReply;
    const calls = serving(() => answer());
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    answer = () => reply({ slug: 'my-site' });
    await view.askToTakeDown();
    await view.cancel();

    assert.equal(calls.length, 1, 'cancelling took the site down');
    assert.ok(view.takeDownButton(), 'the take-down button did not come back');
    view.unmount();
  });

  it('deletes, rather than posting, when the decision is taken', async () => {
    // The method is the rule: a link or a form cannot reach DELETE by
    // accident, and the server routes on it.
    let answer = publishReply;
    const calls = serving(() => answer());
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    answer = () => reply({ slug: 'my-site' });
    await view.askToTakeDown();
    await view.confirm();

    assert.equal(calls.length, 2);
    assert.equal(calls[1]?.url, '/api/publish');
    assert.equal(calls[1]?.method, 'DELETE');
    assert.equal(calls[1]?.body, undefined, 'a takedown named a site');
    view.unmount();
  });

  it('stops saying the site is live, and offers to publish again', async () => {
    let answer = publishReply;
    serving(() => answer());
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    assert.match(view.container.textContent ?? '', /my-site\.example/);

    answer = () => reply({ slug: 'my-site' });
    await view.askToTakeDown();
    await view.confirm();

    const said = view.container.textContent ?? '';
    assert.doesNotMatch(said, /Live at/, 'it still said the site was live');
    assert.match(said, /off the web/);
    assert.match(view.label(), /Publish again/);
    assert.equal(view.slug(), null, 'it asked for a name still held');
    assert.equal(
      view.takeDownButton(),
      undefined,
      'it offered to take down a site that is already down',
    );
    view.unmount();
  });

  it('puts it back under the same name', async () => {
    let answer = publishReply;
    const calls = serving(() => answer());
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    answer = () => reply({ slug: 'my-site' });
    await view.askToTakeDown();
    await view.confirm();

    answer = publishReply;
    await view.click();

    assert.equal(calls.length, 3);
    assert.equal(calls[2]?.body?.slug, 'my-site');
    assert.match(view.container.textContent ?? '', /my-site\.example/);
    view.unmount();
  });

  it('keeps saying a site is down across a new checkpoint', async () => {
    // A new checkpoint does not put anything back on the web. Clearing the
    // sentence would leave somebody guessing whether it had.
    let answer = publishReply;
    serving(() => answer());
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();
    answer = () => reply({ slug: 'my-site' });
    await view.askToTakeDown();
    await view.confirm();

    await view.render(<PublishButton snapshot={snapshot('r2')} />);

    assert.match(view.container.textContent ?? '', /off the web/);
    assert.match(view.label(), /Publish again/);
    view.unmount();
  });

  it('stays retryable after a refused takedown', async () => {
    // The failure that made this necessary: dropping the slug hid the only
    // control that takes a live site down, and a revoked owner cannot get it
    // back -- the POST that would re-establish the name is gated, and a
    // fresh page load has no slug lookup. A rate limit was enough to strand
    // somebody's site.
    let answer = publishReply;
    const calls = serving(() => answer());
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();

    answer = () =>
      reply({ error: 'Too many publish requests. Try again shortly.' }, 429);
    await view.askToTakeDown();
    await view.confirm();

    assert.ok(view.takeDownButton(), 'the only way down disappeared');
    assert.equal(view.slug(), null, 'it forgot the name of the live site');

    answer = () => reply({ slug: 'my-site' });
    await view.askToTakeDown();
    await view.confirm();

    assert.equal(calls.length, 3);
    assert.equal(calls[2]?.method, 'DELETE');
    assert.match(view.container.textContent ?? '', /off the web/);
    view.unmount();
  });

  it('reports a refused takedown rather than claiming it worked', async () => {
    let answer = publishReply;
    serving(() => answer());
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('my-site');
    await view.click();

    answer = () => reply({ error: 'This project is not published.' }, 404);
    await view.askToTakeDown();
    await view.confirm();

    assert.match(
      view.container.textContent ?? '',
      /This project is not published/,
    );
    assert.doesNotMatch(view.container.textContent ?? '', /off the web/);
    view.unmount();
  });
});

/**
 * One site per project (docs/decisions.md, "Resolved 2026-09-28"). The
 * button now knows, from the project it was opened with, whether that
 * project has a site and under what name, and it names the project on
 * every request, so publishing one project can only ever touch its own.
 */
describe('the publish button, per project', () => {
  const siteReply = () =>
    reply({
      slug: 'bakery',
      url: 'https://bakery.vibld-preview.dev/',
      skipped: [],
    });

  it('names the project on a publish and on a takedown', async () => {
    let answer = siteReply;
    // A live site also asks after its domain (D189); only publishing counts.
    const all = serving(() => answer());
    const calls = () => all.filter((call) => call.url === '/api/publish');
    const view = await mount(
      <PublishButton snapshot={snapshot('r1')} projectId="project-7" />,
    );
    await view.type('bakery');
    await view.click();
    assert.equal(calls()[0]?.body?.projectId, 'project-7');

    answer = () => reply({ slug: 'bakery' });
    await view.askToTakeDown();
    await view.confirm();
    assert.equal(calls()[1]?.method, 'DELETE');
    assert.deepEqual(calls()[1]?.body, { projectId: 'project-7' });
    view.unmount();
  });

  it("starts from the project's live site: no slug to type, and a way to take it down", async () => {
    const all = serving(siteReply);
    const calls = () => all.filter((call) => call.url === '/api/publish');
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r1')}
        projectId="project-7"
        site={{
          slug: 'bakery',
          state: 'live',
          url: 'https://bakery.vibld-preview.dev/',
        }}
      />,
    );
    assert.equal(view.slug(), null, 'asked for a slug it already has');
    assert.equal(view.label(), 'Republish');
    assert.ok(view.takeDownButton(), 'no way to take the site down');
    assert.ok(
      document.querySelector('a[href="https://bakery.vibld-preview.dev/"]'),
      'the address of a live site is not shown',
    );

    await view.click();
    assert.equal(calls()[0]?.body?.slug, 'bakery');
    view.unmount();
  });

  it('starts from a site its owner took down as one to publish again', async () => {
    serving(siteReply);
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r1')}
        projectId="project-7"
        site={{
          slug: 'bakery',
          state: 'down',
          url: 'https://bakery.vibld-preview.dev/',
        }}
      />,
    );
    assert.equal(view.label(), 'Publish again');
    assert.equal(view.takeDownButton(), undefined);
    view.unmount();
  });

  it('offers nothing for a site an operator took down, and says so', async () => {
    const calls = serving(siteReply);
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r1')}
        projectId="project-7"
        site={{
          slug: 'bakery',
          state: 'held',
          url: 'https://bakery.vibld-preview.dev/',
        }}
      />,
    );
    assert.equal(view.container.querySelector('button'), null);
    assert.match(
      view.container.textContent ?? '',
      /taken down by the operator/,
    );
    assert.equal(calls.length, 0);
    view.unmount();
  });
});

describe('putting an earlier publish back (D219)', () => {
  const site = {
    slug: 'bakery',
    state: 'live' as const,
    url: 'https://bakery.vibld-preview.dev/',
  };
  const history = {
    publishes: [
      {
        revision: 'r3',
        slug: 'bakery',
        publishedAt: '2026-10-11T12:00:00.000Z',
        available: true,
        live: true,
      },
      {
        revision: 'r2',
        slug: 'bakery',
        publishedAt: '2026-10-10T12:00:00.000Z',
        available: true,
        live: false,
      },
      {
        revision: 'r1',
        slug: 'bakery',
        publishedAt: '2026-10-09T12:00:00.000Z',
        available: false,
        live: false,
      },
    ],
  };

  function answering(calls: () => Call[]) {
    return () => {
      const last = calls().at(-1)!;
      if (last.url.endsWith('/publishes')) return reply(history);
      if (last.url === '/api/publish') {
        return reply({ slug: 'bakery', url: site.url, skipped: [] });
      }
      return reply({});
    };
  }

  function buttonNamed(container: HTMLElement, name: RegExp) {
    return [...container.querySelectorAll('button')].find((button) =>
      name.test(button.textContent ?? ''),
    );
  }

  it('asks for the history only when it is opened', async () => {
    let all: Call[] = [];
    all = serving(answering(() => all));
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r4')}
        projectId="project-7"
        site={site}
      />,
    );
    assert.equal(
      all.some((call) => call.url.endsWith('/publishes')),
      false,
      'the history was read before anyone asked for it',
    );
    await press(
      buttonNamed(view.container, /Published versions/),
      'history toggle',
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.ok(
      all.some((call) => call.url === '/api/projects/project-7/publishes'),
    );
    const text = view.container.textContent ?? '';
    assert.match(text, /Live now/);
    assert.match(text, /No longer stored/);
    view.unmount();
  });

  it('raises the decision first, then sends the revision and no files', async () => {
    let all: Call[] = [];
    all = serving(answering(() => all));
    const publishes = () => all.filter((call) => call.url === '/api/publish');
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r4')}
        projectId="project-7"
        site={site}
      />,
    );
    await press(
      buttonNamed(view.container, /Published versions/),
      'history toggle',
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await press(buttonNamed(view.container, /Put this back/), 'put back');
    assert.equal(publishes().length, 0, 'published on the first press');
    assert.match(panelOf(view.container)?.textContent ?? '', /r2/);
    assert.match(
      panelOf(view.container)?.textContent ?? '',
      /replacing what is live now/,
    );

    await view.confirm();
    assert.deepEqual(publishes()[0]?.body, {
      slug: 'bakery',
      projectId: 'project-7',
      revision: 'r2',
    });
    view.unmount();
  });

  it('leaves a site that is down as down when a put-back is declined', async () => {
    let all: Call[] = [];
    all = serving(answering(() => all));
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r4')}
        projectId="project-7"
        site={{ ...site, state: 'down' }}
      />,
    );
    await press(
      buttonNamed(view.container, /Published versions/),
      'history toggle',
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await press(buttonNamed(view.container, /Put this back/), 'put back');
    assert.doesNotMatch(
      panelOf(view.container)?.textContent ?? '',
      /replacing what is live now/,
      'a site that is down was said to be live',
    );
    await view.cancel();

    assert.equal(view.label(), 'Publish again');
    assert.equal(
      view.takeDownButton(),
      undefined,
      'it offered to take down a site that is already down',
    );
    assert.doesNotMatch(view.container.textContent ?? '', /Live now/);
    assert.equal(
      all.some((call) => call.url === '/api/publish'),
      false,
      'declining published',
    );
    view.unmount();
  });

  it('leaves a site that is down as down when a put-back fails', async () => {
    let all: Call[] = [];
    all = serving(() => {
      const last = all.at(-1)!;
      if (last.url.endsWith('/publishes')) return reply(history);
      return reply({ error: 'No.' }, 500);
    });
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r4')}
        projectId="project-7"
        site={{ ...site, state: 'down' }}
      />,
    );
    await press(
      buttonNamed(view.container, /Published versions/),
      'history toggle',
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await press(buttonNamed(view.container, /Put this back/), 'put back');
    await view.confirm();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.match(view.container.textContent ?? '', /No\./, 'never failed');

    assert.equal(
      view.takeDownButton(),
      undefined,
      'a failed put-back offered to take down a site that is down',
    );
    assert.doesNotMatch(view.container.textContent ?? '', /Live now/);
    view.unmount();
  });

  it('calls nothing live that the server does not say is serving', async () => {
    // A publish whose row was not written leaves the newest row naming
    // files that are no longer up.
    const unrecorded = {
      publishes: history.publishes.map((entry) => ({ ...entry, live: false })),
    };
    serving(() => reply(unrecorded));
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r4')}
        projectId="project-7"
        site={site}
      />,
    );
    await press(
      buttonNamed(view.container, /Published versions/),
      'history toggle',
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const text = view.container.textContent ?? '';
    assert.doesNotMatch(text, /Live now/);
    assert.equal(
      [...view.container.querySelectorAll('button')].filter((button) =>
        /Put this back/.test(button.textContent ?? ''),
      ).length,
      2,
    );
    view.unmount();
  });

  it('keeps a way to take the site down when a put-back from down is abandoned in flight', async () => {
    let all: Call[] = [];
    const late = held(() =>
      reply({ slug: 'bakery', url: site.url, skipped: [] }),
    );
    all = serving(() => {
      const last = all.at(-1)!;
      if (last.url.endsWith('/publishes')) return reply(history);
      return late.answer();
    });
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r4')}
        projectId="project-7"
        site={{ ...site, state: 'down' }}
      />,
    );
    await press(
      buttonNamed(view.container, /Published versions/),
      'history toggle',
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await press(buttonNamed(view.container, /Put this back/), 'put back');
    await view.confirm();
    await view.render(
      <PublishButton
        snapshot={snapshot('r5')}
        projectId="project-7"
        site={{ ...site, state: 'down' }}
      />,
    );
    await late.land();

    assert.ok(
      view.takeDownButton(),
      'a publish that may have landed left no way to take the site down',
    );
    view.unmount();
  });

  it('names the checkpoint on an ordinary publish, so it is recorded', async () => {
    let all: Call[] = [];
    all = serving(answering(() => all));
    const view = await mount(
      <PublishButton
        snapshot={snapshot('r4')}
        projectId="project-7"
        site={site}
      />,
    );
    await view.click();
    const sent = all.find((call) => call.url === '/api/publish');
    assert.equal(sent?.body?.revision, 'r4');
    assert.ok(Array.isArray(sent?.body?.files));
    view.unmount();
  });
});

describe('a publish whose answer was lost (D239)', () => {
  /** The history, with this checkpoint's publish landed just now. */
  const landed = (revision: string) =>
    reply({
      publishes: [
        {
          revision,
          slug: 'bakery',
          publishedAt: new Date().toISOString(),
          available: true,
          live: true,
          url: 'https://bakery.vibld-preview.dev/',
        },
      ],
    });

  async function settle() {
    await act(async () => {
      for (let turn = 0; turn < 5; turn += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    });
  }

  it('calls it live when the history shows it landed, not failed', async () => {
    const all: Call[] = [];
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      all.push({ url, ...(init?.method ? { method: init.method } : {}) });
      if (url === '/api/publish') throw new TypeError('Load failed');
      if (url === '/api/projects/project-7/publishes') return landed('r1');
      return reply({});
    }) as typeof fetch;
    const view = await mount(
      <PublishButton snapshot={snapshot('r1')} projectId="project-7" />,
    );
    await view.type('bakery');
    await view.click();
    await settle();
    assert.doesNotMatch(view.container.textContent ?? '', /Load failed/);
    assert.match(
      view.container.textContent ?? '',
      /Live at https:\/\/bakery\.vibld-preview\.dev\//,
    );
    assert.ok(
      all.some((call) => call.url === '/api/projects/project-7/publishes'),
    );
    view.unmount();
  });

  it('waits out a busy build rather than saying the publish failed', async () => {
    const history = held(() => landed('r1'));
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/publish') {
        return reply(
          {
            error:
              'Another build is already running for this project. Try again once it has finished.',
            reason: 'already-running',
          },
          422,
        );
      }
      if (url === '/api/projects/project-7/publishes') return history.answer();
      return reply({});
    }) as typeof fetch;
    const view = await mount(
      <PublishButton snapshot={snapshot('r1')} projectId="project-7" />,
    );
    await view.type('bakery');
    await view.click();
    await settle();
    assert.equal(view.container.querySelector('[role="alert"]'), null);
    assert.match(
      view.container.querySelector('[role="status"]')?.textContent ?? '',
      /already running/,
    );
    assert.equal(view.label(), 'Publishing…');
    assert.equal(view.busy(), true);

    await history.land();
    await settle();
    assert.match(view.container.textContent ?? '', /Live at/);
    view.unmount();
  });

  it('still says failed where there is no history to look in', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('Load failed');
    }) as typeof fetch;
    const view = await mount(<PublishButton snapshot={snapshot('r1')} />);
    await view.type('bakery');
    await view.click();
    await settle();
    assert.match(
      view.container.querySelector('[role="alert"]')?.textContent ?? '',
      /Load failed/,
    );
    view.unmount();
  });
});
