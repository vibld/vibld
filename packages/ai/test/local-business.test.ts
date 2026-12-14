import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseContentSchema, validateContent } from '@vibld/core';

import { VIBLD_MARK } from '../src/backdrops.ts';
import {
  BUSINESS_SCHEMA,
  LOCAL_BUSINESS_PATH,
  LOCAL_BUSINESS_SOURCE,
  asksForHealthSite,
  asksForLocalBusiness,
  localBusinessFiles,
  localBusinessGuidance,
} from '../src/local-business.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';
import {
  isTemplatedPath,
  isVibldFile,
  projectFileCount,
  withScaffold,
} from '../src/scaffold.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const INPUT = { title: 'Nopa', description: 'Dinner.' };

describe('a local business site (D300)', () => {
  it('is recognized from the kind of business', () => {
    for (const prompt of [
      'A restaurant in Austin',
      'Barbershop website',
      'HVAC company site for Denver',
      'Site for my yoga studio',
      'A dental practice',
      'Food truck with a weekly schedule',
    ]) {
      assert.equal(asksForLocalBusiness(prompt), true, prompt);
      assert.match(localBusinessGuidance(prompt) ?? '', /^LOCAL BUSINESS\n/);
    }
    for (const prompt of [
      'A SaaS landing page',
      'Portfolio for a designer',
      'Docs site for an API',
    ]) {
      assert.equal(asksForLocalBusiness(prompt), false, prompt);
      assert.equal(localBusinessGuidance(prompt), null, prompt);
    }
  });

  it('reaches the prompt only for one', () => {
    assert.ok(
      buildUserPrompt({ prompt: 'A pizzeria in Brooklyn' }).includes(
        '\nLOCAL BUSINESS\n',
      ),
    );
    assert.ok(
      !buildUserPrompt({ prompt: 'A SaaS landing page' }).includes(
        'LOCAL BUSINESS',
      ),
    );
  });

  it('gives a schema the Content tab draws, and empty facts fit it', () => {
    const parsed = parseContentSchema(BUSINESS_SCHEMA);
    assert.ok(parsed.ok, JSON.stringify(parsed));
    if (!parsed.ok) return;
    const business = {
      name: 'Nopa',
      type: 'Restaurant',
      description: '',
      phone: '',
      email: '',
      image: '',
      priceRange: '$$',
      street: '',
      city: 'San Francisco',
      region: 'CA',
      postalCode: '',
      country: 'US',
      hours: [{ days: ['Monday', 'Friday'], opens: '17:30', closes: '22:00' }],
      serviceArea: [],
      bookingUrl: '',
      reviewUrl: '',
      profiles: [],
    };
    assert.deepEqual(validateContent(parsed.schema, business), []);
    assert.notDeepEqual(
      validateContent(parsed.schema, { ...business, bookingUrl: 'not a url' }),
      [],
    );
    assert.ok(
      localBusinessGuidance('A cafe')!.includes(
        JSON.stringify(BUSINESS_SCHEMA),
      ),
    );
  });

  it('forbids inventing contact facts', () => {
    const guidance = localBusinessGuidance('A plumber in Tulsa')!;
    assert.match(guidance, /Invent none of phone, address/);
    assert.match(guidance, /<BusinessJsonLd business=\{business\} \/>/);
    assert.match(guidance, /telHref\(business\.phone\)/);
    assert.ok(!guidance.includes(EM_DASH));
  });

  it('is templated, not counted, and written when a file imports it', () => {
    assert.equal(isTemplatedPath(LOCAL_BUSINESS_PATH), true);
    const file = { path: LOCAL_BUSINESS_PATH, content: LOCAL_BUSINESS_SOURCE };
    assert.equal(isVibldFile(file), true);
    assert.equal(projectFileCount([file]), 0);
    const footer = {
      path: 'src/components/Footer.tsx',
      content:
        "import { openingRows } from '../components/local-business';\nexport const rows = openingRows;\n",
    };
    assert.equal(localBusinessFiles([footer]).length, 1);
    for (const followUp of [false, true]) {
      const built = withScaffold([footer], INPUT, followUp);
      assert.equal(
        built.find((f) => f.path === LOCAL_BUSINESS_PATH)?.content,
        LOCAL_BUSINESS_SOURCE,
      );
    }
    assert.ok(LOCAL_BUSINESS_SOURCE.includes(VIBLD_MARK));
    assert.ok(!LOCAL_BUSINESS_SOURCE.includes(EM_DASH));
    assert.doesNotMatch(LOCAL_BUSINESS_SOURCE, /dangerouslySetInnerHTML/);
    // Split hours (lunch and dinner) show every interval of the day.
    assert.ok(
      LOCAL_BUSINESS_SOURCE.includes('.filter((h) => h.days.includes(day))'),
    );
    assert.ok(
      !LOCAL_BUSINESS_SOURCE.includes('.find((h) => h.days.includes(day))'),
    );
    // A "</script>" in a value cannot end the JSON-LD in prerendered HTML.
    assert.ok(LOCAL_BUSINESS_SOURCE.includes(".replace(/</g, '\\\\u003c')"));
  });
});

describe('health sites stay free of health information (D303)', () => {
  it('applies to clinics, dentists and therapists', () => {
    for (const prompt of [
      'A dental clinic in Ohio',
      'Website for my therapy practice, I am a licensed counselor',
      'Chiropractor site with booking',
      'Med spa with an intake form',
    ]) {
      assert.equal(asksForHealthSite(prompt), true, prompt);
      const guidance = localBusinessGuidance(prompt)!;
      assert.match(guidance, /\nHEALTH INFORMATION\n/, prompt);
      assert.match(guidance, /holds even where the request asks otherwise/);
      assert.match(guidance, /no intake or new-patient forms/);
    }
  });

  it('is not added to other businesses', () => {
    for (const prompt of [
      'A barbershop',
      'Bakery in Portland',
      'HVAC repair',
    ]) {
      assert.equal(asksForHealthSite(prompt), false, prompt);
      assert.doesNotMatch(localBusinessGuidance(prompt)!, /HEALTH INFORMATION/);
    }
  });
});
