import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { PlaybookView } from '../src/components/PlaybookPage.tsx';
import {
  PLAYBOOK,
  PLAYBOOK_PATH,
} from '../src/playbook/sign-up-sheet-playbook.ts';

/** The volunteer sign-up sheet playbook, read with a free account (D326). */
async function mount(signedIn: boolean | null) {
  const asked: { form: string; returnTo: string; other: string }[] = [];
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <PlaybookView
        signedIn={signedIn}
        signUp={(returnTo, other) => {
          asked.push({ form: 'sign-up', returnTo, other });
          return <p>sign-up form</p>;
        }}
        signIn={(returnTo, other) => {
          asked.push({ form: 'sign-in', returnTo, other });
          return <p>sign-in form</p>;
        }}
      />,
    );
  });
  return {
    text: () => container.textContent ?? '',
    container,
    asked,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('PlaybookPage', () => {
  it('shows what it covers and a sign-up form that comes back here, signed out', async () => {
    const view = await mount(false);
    for (const section of PLAYBOOK.sections) {
      assert.match(view.text(), new RegExp(section.title));
    }
    assert.doesNotMatch(
      view.text(),
      new RegExp(PLAYBOOK.sections[0]!.paragraphs[0]!.slice(0, 30)),
    );
    assert.match(view.text(), /sign-up form/);
    assert.equal(view.asked[0]?.form, 'sign-up');
    assert.equal(view.asked[0]?.returnTo, PLAYBOOK_PATH);
    assert.equal(view.asked[0]?.other, `${PLAYBOOK_PATH}?sign-in=1`);
    view.unmount();
  });

  it('shows the whole guide and a way into the builder, signed in', async () => {
    const view = await mount(true);
    for (const section of PLAYBOOK.sections) {
      for (const paragraph of section.paragraphs) {
        assert.ok(view.text().includes(paragraph), section.id);
      }
    }
    for (const item of PLAYBOOK.checklist) {
      assert.ok(view.text().includes(item));
    }
    assert.equal(view.asked.length, 0);
    const build = [...view.container.querySelectorAll('a')].find((link) =>
      /Build your sign-up sheet/.test(link.textContent ?? ''),
    );
    assert.equal(build?.getAttribute('href'), '/new');
    view.unmount();
  });

  it('gives organizers a line about email that the rest of the guide keeps to', () => {
    const section = (id: string) =>
      PLAYBOOK.sections.find((candidate) => candidate.id === id)!;
    // What the guide goes on to have them send: two reminders, then thanks.
    assert.match(section('remind').title, /twice/);
    assert.match(section('day-of').summary, /thank-you/);
    const promise = section('ask').paragraphs.find((paragraph) =>
      paragraph.includes('We use your email'),
    );
    assert.match(promise ?? '', /two reminders and a thank-you/);
  });

  it('waits while it cannot tell', async () => {
    const view = await mount(null);
    assert.match(view.text(), /Loading/);
    assert.equal(view.asked.length, 0);
    view.unmount();
  });
});
