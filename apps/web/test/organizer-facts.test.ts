import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { guessFacts, withFacts } from '../src/generation/organizer-facts.ts';

/** The facts asked for before an organizer's first build (D325). */
describe('guessFacts', () => {
  it('reads the date, place, slots and contact a request already gives', () => {
    assert.deepEqual(
      guessFacts(
        'Sign-up for the food drive on Saturday, May 9 at Oak Street Church: 4 tables, questions to pat@example.org',
      ),
      {
        when: 'Saturday, May 9',
        where: 'Oak Street Church',
        slots: '4 tables',
        contact: 'pat@example.org',
      },
    );
  });

  it('reads a season, a weekday and a phone number', () => {
    const facts = guessFacts(
      'A snack sign-up for our soccer team, one family per Saturday from March to May. Call 555-123-4567.',
    );
    assert.equal(facts.when, 'from March to May');
    assert.equal(facts.contact, '555-123-4567');
  });

  it('does not take a month for a place', () => {
    assert.equal(guessFacts('A bake sale in April').where, '');
    assert.equal(
      guessFacts('Meet at the Riverside Pavilion in June').where,
      'the Riverside Pavilion',
    );
  });

  it('leaves blank what the request does not say', () => {
    assert.deepEqual(guessFacts('A potluck sign-up for our block party'), {
      when: '',
      where: '',
      slots: '',
      contact: '',
    });
  });
});

describe('withFacts', () => {
  it('adds the filled facts after the request and leaves out blank ones', () => {
    assert.equal(
      withFacts('A cleanup sign-up', {
        when: 'April 18',
        where: '  ',
        slots: '',
        contact: 'a@b.org ',
      }),
      'A cleanup sign-up\n\nUse these facts exactly as given:\n- When: April 18\n- Contact: a@b.org',
    );
  });

  it('returns the request unchanged when every fact is blank', () => {
    assert.equal(
      withFacts('A cleanup sign-up', {
        when: '',
        where: '',
        slots: '',
        contact: '',
      }),
      'A cleanup sign-up',
    );
  });
});
