import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  afterSubmitPath,
  chooseSlot,
  formRoute,
  MAX_FORM_FIELDS,
  parseFormsConfig,
  parseSubmissionData,
  readSubmission,
  submissionsCsv,
  isQuoteForm,
  isSubmissionStatus,
  visitorEmail,
} from '../src/site-forms.ts';

describe('form routes on a published site (D281)', () => {
  it('names a form to submit to and its slots', () => {
    assert.deepEqual(formRoute('/__vibld/forms/volunteer'), {
      kind: 'submit',
      form: 'volunteer',
    });
    assert.deepEqual(formRoute('/__vibld/forms/volunteer/'), {
      kind: 'submit',
      form: 'volunteer',
    });
    assert.deepEqual(formRoute('/__vibld/forms/potluck/slots'), {
      kind: 'slots',
      form: 'potluck',
    });
  });

  it('is nothing for other paths and badly named forms', () => {
    assert.equal(formRoute('/contact'), null);
    assert.equal(formRoute('/__vibld/forms/'), null);
    assert.equal(formRoute('/__vibld/forms/Big Form'), null);
    assert.equal(formRoute('/__vibld/forms/a/b'), null);
    assert.equal(formRoute('/__vibld/forms/a/slots/x'), null);
  });
});

describe('the limits file', () => {
  it('reads slots and leaves out what it cannot read', () => {
    const config = parseFormsConfig(
      JSON.stringify({
        forms: {
          potluck: {
            slots: {
              field: 'dish',
              options: { Main: 6, Salad: 4, Bad: -1, Half: 1.5 },
            },
          },
          contact: {},
          'Not A Name': {},
          broken: { slots: { field: 'x', options: [] } },
        },
      }),
    );
    assert.deepEqual(config.forms.potluck, {
      slots: {
        field: 'dish',
        options: [
          { value: 'Main', capacity: 6 },
          { value: 'Salad', capacity: 4 },
        ],
      },
    });
    assert.deepEqual(config.forms.contact, {});
    assert.deepEqual(config.forms.broken, {});
    assert.equal(config.forms['Not A Name'], undefined);
  });

  it('is no limits when missing or unreadable', () => {
    assert.deepEqual(parseFormsConfig(undefined), { forms: {} });
    assert.deepEqual(parseFormsConfig('{not json'), { forms: {} });
    assert.deepEqual(parseFormsConfig('[]'), { forms: {} });
  });
});

describe('reading a response', () => {
  it('keeps named fields, repeats as a list, and drops the controls', () => {
    const read = readSubmission([
      ['name', ' Ada '],
      ['days', 'Sat'],
      ['days', 'Sun'],
      ['empty', ''],
      ['_next', '/thanks'],
      ['_gotcha', ''],
      ['cf-turnstile-response', 'tok'],
      ['_other', 'x'],
    ]);
    assert.deepEqual(read, {
      ok: true,
      data: { name: 'Ada', days: ['Sat', 'Sun'] },
      bot: false,
      token: 'tok',
      next: '/thanks',
    });
  });

  it('takes JSON values: numbers, true and lists', () => {
    const read = readSubmission(
      Object.entries({ guests: 3, vegan: true, no: false, tags: ['a', 'b'] }),
    );
    assert.ok(read.ok);
    assert.deepEqual(read.data, {
      guests: '3',
      vegan: 'yes',
      tags: ['a', 'b'],
    });
  });

  it('marks a filled honeypot as a bot', () => {
    const read = readSubmission([['_gotcha', 'http://spam']]);
    assert.ok(read.ok);
    assert.equal(read.bot, true);
  });

  it('refuses empty forms, files, objects and too many fields', () => {
    assert.equal(readSubmission([['a', '']]).ok, false);
    assert.equal(readSubmission([['f', { size: 10 }]]).ok, false);
    assert.equal(
      readSubmission([
        ['f', { size: 0 }],
        ['a', 'b'],
      ]).ok,
      true,
    );
    assert.equal(readSubmission(Object.entries({ a: { b: 1 } })).ok, false);
    const many = Array.from(
      { length: MAX_FORM_FIELDS + 1 },
      (_, i) => [`f${i}`, 'x'] as [string, string],
    );
    assert.equal(readSubmission(many).ok, false);
    assert.equal(readSubmission([['<script>', 'x']]).ok, false);
  });
});

describe('a sign-up sheet', () => {
  const slots = {
    field: 'dish',
    options: [
      { value: 'Main', capacity: 2 },
      { value: 'Salad', capacity: 1 },
    ],
  };

  it('takes one known option', () => {
    assert.deepEqual(chooseSlot(slots, { dish: 'Salad' }), {
      ok: true,
      slot: { value: 'Salad', capacity: 1 },
    });
    assert.equal(chooseSlot(slots, {}).ok, false);
    assert.equal(chooseSlot(slots, { dish: 'Cake' }).ok, false);
    assert.equal(chooseSlot(slots, { dish: ['Main', 'Salad'] }).ok, false);
  });
});

describe('after a plain post', () => {
  const origin = 'https://acme.vibld-preview.dev';

  it('goes to _next, else the page, on the same origin only', () => {
    assert.equal(
      afterSubmitPath('/thanks', null, origin, 'rsvp'),
      '/thanks?submitted=rsvp',
    );
    assert.equal(
      afterSubmitPath(undefined, `${origin}/events?x=1#form`, origin, 'rsvp'),
      '/events?x=1&submitted=rsvp#form',
    );
    assert.equal(
      afterSubmitPath(
        'https://evil.example/',
        'https://evil.example/',
        origin,
        'rsvp',
      ),
      '/?submitted=rsvp',
    );
    assert.equal(
      afterSubmitPath('//evil.example/x', null, origin, 'rsvp'),
      '/?submitted=rsvp',
    );
    assert.equal(
      afterSubmitPath(`${origin}//evil.example/landing`, null, origin, 'rsvp'),
      '/evil.example/landing?submitted=rsvp',
    );
    assert.equal(
      afterSubmitPath(undefined, `${origin}///evil.example/`, origin, 'rsvp'),
      '/evil.example/?submitted=rsvp',
    );
  });
});

describe('CSV export', () => {
  it('has one column per field and sets formulas off', () => {
    const csv = submissionsCsv([
      {
        id: '1',
        form: 'rsvp',
        createdAt: '2026-10-27T00:00:00.000Z',
        slot: null,
        status: 'new',
        data: { name: 'Ada "A"', days: ['Sat', 'Sun'] },
      },
      {
        id: '2',
        form: 'rsvp',
        createdAt: '2026-10-27T01:00:00.000Z',
        slot: null,
        status: 'new',
        data: { note: '=HYPERLINK("x")' },
      },
    ]);
    assert.equal(
      csv,
      '"submitted_at","form","name","days","note"\r\n' +
        '"2026-10-27T00:00:00.000Z","rsvp","Ada ""A""","Sat; Sun",""\r\n' +
        '"2026-10-27T01:00:00.000Z","rsvp","","","\'=HYPERLINK(""x"")"\r\n',
    );
  });

  it('adds the status where a quote form is among them (D304)', () => {
    const csv = submissionsCsv([
      {
        id: '1',
        form: 'contact',
        createdAt: '2026-10-27T00:00:00.000Z',
        slot: null,
        status: 'new',
        data: { name: 'Ada' },
      },
      {
        id: '2',
        form: 'quote-roofing',
        createdAt: '2026-10-27T01:00:00.000Z',
        slot: null,
        status: 'quoted',
        data: { name: 'Bo' },
      },
    ]);
    assert.equal(
      csv,
      '"submitted_at","form","status","name"\r\n' +
        '"2026-10-27T00:00:00.000Z","contact","new","Ada"\r\n' +
        '"2026-10-27T01:00:00.000Z","quote-roofing","quoted","Bo"\r\n',
    );
  });

  it('knows a quote form by its name', () => {
    for (const name of [
      'quote',
      'quotes',
      'estimate',
      'estimates',
      'quote-roofing',
    ]) {
      assert.ok(isQuoteForm(name), name);
    }
    for (const name of ['contact', 'quoted', 'requote', 'estimator', 'rsvp']) {
      assert.ok(!isQuoteForm(name), name);
    }
    assert.ok(isSubmissionStatus('won'));
    assert.ok(!isSubmissionStatus('maybe'));
  });

  it('reads stored data back, ignoring anything else', () => {
    assert.deepEqual(parseSubmissionData('{"a":"b","c":["d"],"e":1}'), {
      a: 'b',
      c: ['d'],
    });
    assert.deepEqual(parseSubmissionData('nope'), {});
  });
});

describe('a visitor who signed up (D328)', () => {
  it('has a page to cancel on', () => {
    assert.deepEqual(formRoute('/__vibld/forms/volunteer/cancel'), {
      kind: 'cancel',
      form: 'volunteer',
    });
  });

  it('is written to at the address they gave', () => {
    assert.equal(
      visitorEmail({ other_email: 'b@example.org', email: 'a@example.org' }),
      'a@example.org',
    );
    assert.equal(
      visitorEmail({ 'Your E-mail': 'b@example.org' }),
      'b@example.org',
    );
    assert.equal(visitorEmail({ email: 'not one' }), null);
    assert.equal(visitorEmail({ email: 'a@x.org, b@x.org' }), null);
    assert.equal(visitorEmail({ note: 'a@example.org' }), null);
  });
});
