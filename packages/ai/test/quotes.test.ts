import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { isQuoteForm, parseContentSchema, validateContent } from '@vibld/core';

import { VIBLD_MARK } from '../src/backdrops.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';
import {
  QUOTE_FORM,
  QUOTE_PATH,
  QUOTE_SCHEMA,
  QUOTE_SOURCE,
  asksForQuote,
  isQuotePath,
  quoteFiles,
  quoteGuidance,
} from '../src/quotes.ts';
import {
  isTemplatedPath,
  isVibldFile,
  projectFileCount,
  withScaffold,
} from '../src/scaffold.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const INPUT = { title: 'Wrenchwell', description: 'Plumbing.' };
const PAGE = {
  path: 'src/App.tsx',
  content:
    "import { QuoteEstimator } from '@/components/quote';\nimport rules from '@/content/quote.json';\nexport default function App() { return <QuoteEstimator rules={rules} />; }\n",
};

interface Service {
  name: string;
  base?: number;
  perUnit?: number;
  unit?: string;
  minUnits?: number;
  maxUnits?: number;
  defaultUnits?: number;
  minimum?: number;
  options?: { name: string; price: number; perUnit?: boolean }[];
}

/** The arithmetic, imported from the very text a project gets. */
async function arithmetic(): Promise<{
  unitsFor: (service: Service, asked: number) => number;
  estimateFor: (
    service: Service,
    asked: number,
    picked: readonly string[],
    spreadPercent?: number,
  ) => { total: number; low: number; high: number };
  formatMoney: (value: number, currency?: string) => string;
}> {
  const start = QUOTE_SOURCE.indexOf('export interface QuoteOption');
  const end = QUOTE_SOURCE.indexOf('const box =');
  const dir = mkdtempSync(join(tmpdir(), 'vibld-quote-'));
  const file = join(dir, 'estimate.ts');
  writeFileSync(file, QUOTE_SOURCE.slice(start, end));
  return import(file);
}

describe('asksForQuote', () => {
  it('is a request for quotes or estimates', () => {
    assert.ok(asksForQuote('Roofing company site with a free estimate form'));
    assert.ok(
      asksForQuote('Cleaning service with an instant quote calculator'),
    );
    assert.ok(asksForQuote('Plumber site where people can request a quote'));
    assert.ok(asksForQuote('Landscaping business, visitors get an estimate'));
  });

  it('is not a quote that is a testimonial, or no quote at all', () => {
    assert.ok(!asksForQuote('Portfolio with a quote from my mentor'));
    assert.ok(!asksForQuote('Plumber site with reviews and hours'));
    assert.ok(!asksForQuote('Bakery with an estimate of delivery times'));
  });
});

describe('quoteGuidance', () => {
  it('rides with a quote request into the prompt', () => {
    const prompt = buildUserPrompt({
      prompt: 'HVAC company site with a quote calculator',
    });
    assert.ok(prompt.includes("from '@/components/quote'"));
    assert.ok(prompt.includes('src/content/quote.schema.json'));
    assert.ok(
      !buildUserPrompt({ prompt: 'Portfolio site' }).includes('QuoteEstimator'),
    );
  });

  it('names the form the inbox treats as a quote form', () => {
    const text = quoteGuidance('Free quote for gutter cleaning') ?? '';
    assert.ok(text.includes('/__vibld/forms/' + QUOTE_FORM));
    assert.ok(isQuoteForm(QUOTE_FORM));
    assert.ok(text.includes(JSON.stringify(QUOTE_SCHEMA)));
    assert.ok(!text.includes(EM_DASH));
    assert.equal(quoteGuidance('Portfolio site'), null);
  });

  it('gives a schema the Content tab draws, that a sample passes', () => {
    const parsed = parseContentSchema(QUOTE_SCHEMA);
    assert.ok(parsed.ok, JSON.stringify(parsed));
    if (!parsed.ok) return;
    const sample = {
      services: [
        {
          name: 'Drain cleaning',
          description: 'One drain, cleared',
          base: 189,
        },
        {
          name: 'Water heater',
          base: 900,
          perUnit: 12,
          unit: 'gallons',
          minUnits: 30,
          maxUnits: 80,
          defaultUnits: 50,
          options: [{ name: 'Haul away old unit', price: 75 }],
        },
      ],
      spreadPercent: 15,
      note: 'Final price after a free visit.',
    };
    assert.deepEqual(validateContent(parsed.schema, sample), []);
  });
});

describe('estimateFor', () => {
  it('adds the base, the units and the extras, as a range', async () => {
    const { estimateFor } = await arithmetic();
    const roof: Service = {
      name: 'Roof replacement',
      base: 500,
      perUnit: 4.5,
      unit: 'sq ft',
      minUnits: 500,
      maxUnits: 5000,
      options: [
        { name: 'Gutter guards', price: 300 },
        { name: 'Ice shield', price: 0.5, perUnit: true },
      ],
    };
    assert.deepEqual(estimateFor(roof, 1000, []), {
      total: 5000,
      low: 4250,
      high: 5750,
    });
    assert.deepEqual(
      estimateFor(roof, 1000, ['Gutter guards', 'Ice shield'], 10),
      { total: 5800, low: 5220, high: 6380 },
    );
  });

  it('holds the size to its limits and the price to its minimum', async () => {
    const { estimateFor, unitsFor } = await arithmetic();
    const windows: Service = {
      name: 'Window cleaning',
      perUnit: 8,
      unit: 'windows',
      minUnits: 5,
      maxUnits: 60,
      defaultUnits: 12,
      minimum: 120,
    };
    assert.equal(unitsFor(windows, 1), 5);
    assert.equal(unitsFor(windows, 500), 60);
    assert.equal(unitsFor(windows, Number.NaN), 12);
    assert.equal(estimateFor(windows, 5, [], 0).total, 120);
    assert.equal(estimateFor(windows, 20, [], 0).total, 160);
    // A flat-rate service asks no size and ignores one.
    assert.equal(
      estimateFor({ name: 'Drain', base: 189 }, 40, [], 0).total,
      190,
    );
  });

  it('reads whole dollars', async () => {
    const { formatMoney } = await arithmetic();
    assert.equal(formatMoney(1250), '$1,250');
  });
});

describe('quoteFiles', () => {
  it('writes the component when a page imports it, and it never counts', () => {
    const files = quoteFiles([PAGE]);
    assert.deepEqual(
      files.map((file) => file.path),
      [QUOTE_PATH],
    );
    const [file] = files;
    assert.ok(file!.content.includes(VIBLD_MARK));
    assert.ok(!file!.content.includes(EM_DASH));
    assert.ok(isQuotePath(file!.path));
    assert.ok(isTemplatedPath(file!.path));
    assert.ok(isVibldFile(file!));
    assert.deepEqual(quoteFiles([{ path: 'src/App.tsx', content: '' }]), []);

    const built = withScaffold([PAGE], INPUT, false);
    assert.ok(built.some((one) => one.path === QUOTE_PATH));
    assert.equal(projectFileCount(built), 1);
  });

  it('sends the form the inbox keeps, with its honeypot and the estimate', () => {
    for (const part of [
      "action={'/__vibld/forms/' + form}",
      "form = 'quote'",
      'name="_gotcha"',
      'new FormData(element)',
      "accept: 'application/json'",
      'name="estimate"',
      'name="service"',
      'name="email"',
      'step="any"',
    ]) {
      assert.ok(QUOTE_SOURCE.includes(part), part);
    }
    assert.ok(!/type="file"/.test(QUOTE_SOURCE));
  });
});
