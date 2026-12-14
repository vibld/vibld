import type { ProjectFile } from '@vibld/core';

import { importSpecifiers, importTarget, mentions } from './backdrops.ts';

/**
 * Quote requests for trades (D304).
 *
 * A plumber, roofer or cleaner wins work with a quote, and a visitor wants
 * a number before they call. So the site gives an instant estimate from the
 * owner's own price rules, src/content/quote.json, edited in the Content
 * tab with no build, and a request for a firm quote that is a plain form
 * to `/__vibld/forms/quote` (D281): it lands in the owner's Forms tab and
 * email, where they mark it quoted, won or lost (`isQuoteForm` in
 * @vibld/core).
 *
 * What a model gets wrong from memory is the arithmetic and the form's
 * terms (the honeypot, the field names the inbox shows, sending it with
 * the page's own captcha). Both are one file Vibld writes, on the terms of
 * the Markdown file (D241): `QUOTE_SOURCE` at `QUOTE_PATH`, added when a
 * file imports it.
 */

/** Where the quote component goes, and what a project imports it as. */
export const QUOTE_PATH = 'src/components/quote.tsx';
export const QUOTE_IMPORT = '@/components/quote';

/** The form the requests go to: a quote form to the inbox. */
export const QUOTE_FORM = 'quote';

/** Phrases that ask for quotes or estimates on their own. */
const QUOTE_PHRASES = [
  'quote request',
  'quote requests',
  'request a quote',
  'get a quote',
  'free quote',
  'free quotes',
  'instant quote',
  'online quote',
  'quote form',
  'quote calculator',
  'quote builder',
  'estimate calculator',
  'cost calculator',
  'cost estimator',
  'price calculator',
  'pricing calculator',
  'free estimate',
  'free estimates',
  'instant estimate',
  'online estimate',
  'estimate form',
  'request an estimate',
  'get an estimate',
] as const;

/**
 * Trades that quote before they work, where "quote" or "estimate" means a
 * price and not a testimonial.
 */
const TRADES = [
  'plumber',
  'plumbing',
  'hvac',
  'heating and cooling',
  'air conditioning',
  'electrician',
  'electrical contractor',
  'roofer',
  'roofing',
  'landscaper',
  'landscaping',
  'lawn care',
  'lawn service',
  'cleaning service',
  'cleaning company',
  'house cleaning',
  'maid service',
  'painter',
  'painting company',
  'contractor',
  'handyman',
  'remodeling',
  'renovation',
  'movers',
  'moving company',
  'pest control',
  'pressure washing',
  'power washing',
  'gutter',
  'flooring',
  'fence company',
  'fencing',
  'pool service',
  'window cleaning',
  'carpet cleaning',
  'junk removal',
  'tree service',
  'concrete',
  'paving',
  'solar installer',
  'garage door',
] as const;

/** Whether a request asks for quote requests or an estimate calculator. */
export function asksForQuote(promptText: string): boolean {
  if (QUOTE_PHRASES.some((phrase) => mentions(promptText, phrase))) return true;
  return (
    (mentions(promptText, 'quote') ||
      mentions(promptText, 'estimate') ||
      mentions(promptText, 'estimates')) &&
    TRADES.some((trade) => mentions(promptText, trade))
  );
}

export const QUOTE_SOURCE = `/**
 * An instant estimate from the owner's own prices in src/content/quote.json,
 * and a request for a firm quote that goes to the owner's Forms tab, where
 * they mark it quoted, won or lost.
 * Written by Vibld: change the prices in src/content, not this file.
 */
import { useState, type FormEvent } from 'react';

export interface QuoteOption {
  name: string;
  /** Dollars, once, or per unit when perUnit is true. */
  price: number;
  perUnit?: boolean;
}

export interface QuoteService {
  name: string;
  description?: string;
  /** Dollars, whatever the size. */
  base?: number;
  /** Dollars per unit: per square foot, per window, per hour. */
  perUnit?: number;
  /** What a unit is: "sq ft", "windows", "hours". No unit, no size asked. */
  unit?: string;
  minUnits?: number;
  maxUnits?: number;
  defaultUnits?: number;
  /** The least the job costs, whatever the size. */
  minimum?: number;
  options?: QuoteOption[];
}

export interface QuoteRules {
  services: QuoteService[];
  /** How far either side of the price the range goes. Default 15. */
  spreadPercent?: number;
  /** Shown under the estimate: "Final price after a free visit." */
  note?: string;
  currency?: string;
}

export interface Estimate {
  total: number;
  low: number;
  high: number;
}

function money(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** The units a service is priced for, held to its limits. */
export function unitsFor(service: QuoteService, asked: number): number {
  if (!service.unit) return 1;
  const min = Math.max(money(service.minUnits), 0);
  const max = money(service.maxUnits) || Infinity;
  const units = Number.isFinite(asked) ? asked : money(service.defaultUnits) || min || 1;
  return Math.min(Math.max(units, min), max);
}

/**
 * What a job comes to: the base, the units at their price, the extras
 * picked, at least the minimum, as a range of spreadPercent either side,
 * rounded to five dollars.
 */
export function estimateFor(
  service: QuoteService,
  asked: number,
  picked: readonly string[],
  spreadPercent = 15,
): Estimate {
  const units = unitsFor(service, asked);
  let total = money(service.base) + money(service.perUnit) * (service.unit ? units : 0);
  for (const option of service.options ?? []) {
    if (picked.includes(option.name)) {
      total += money(option.price) * (option.perUnit && service.unit ? units : 1);
    }
  }
  total = Math.max(total, money(service.minimum));
  const spread = Math.min(Math.max(money(spreadPercent), 0), 90) / 100;
  const round = (value: number) => Math.max(0, Math.round(value / 5) * 5);
  return { total: round(total), low: round(total * (1 - spread)), high: round(total * (1 + spread)) };
}

/** Whole dollars: "$1,250". */
export function formatMoney(value: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return '$' + Math.round(value).toLocaleString('en-US');
  }
}

const box = 'rounded-lg border border-border bg-card p-4 text-card-foreground sm:p-6';
const choice =
  'rounded-md border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const picked = 'border-primary bg-primary text-primary-foreground';
const unpicked = 'border-border hover:bg-muted';
const field =
  'mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const heading = 'text-sm font-semibold';
const button =
  'inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50';

/**
 * The whole quote flow: the service, its size, the extras, the estimate,
 * then the visitor's details, sent to the Forms tab with the estimate.
 */
export function QuoteEstimator({
  rules,
  form = 'quote',
  className = '',
}: {
  rules: QuoteRules;
  /** The form the requests go to; a name starting "quote" keeps its status in the inbox. */
  form?: string;
  className?: string;
}) {
  const services = Array.isArray(rules.services) ? rules.services : [];
  const [index, setIndex] = useState(0);
  const service = services[index];
  const [units, setUnits] = useState<number>(() =>
    service ? unitsFor(service, money(service.defaultUnits) || NaN) : 1,
  );
  const [extras, setExtras] = useState<string[]>([]);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [error, setError] = useState('');
  const [name, setName] = useState('');

  if (!service) return null;
  const currency = rules.currency || 'USD';
  const estimate = estimateFor(service, units, extras, rules.spreadPercent ?? 15);
  const range =
    estimate.low === estimate.high
      ? formatMoney(estimate.total, currency)
      : formatMoney(estimate.low, currency) + ' to ' + formatMoney(estimate.high, currency);

  const pick = (next: number) => {
    const chosen = services[next];
    if (!chosen) return;
    setIndex(next);
    setUnits(unitsFor(chosen, money(chosen.defaultUnits) || NaN));
    setExtras([]);
  };

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    setState('sending');
    setError('');
    try {
      const response = await fetch(element.action, {
        method: 'POST',
        body: new FormData(element),
        headers: { accept: 'application/json' },
      });
      const reply = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (response.ok && reply?.ok !== false) {
        setState('sent');
        return;
      }
      setError(reply?.error || 'The request did not go through. Please try again.');
    } catch {
      setError('The request did not go through. Check your connection and try again.');
    }
    setState('failed');
  };

  if (state === 'sent') {
    return (
      <div className={box + ' space-y-2 ' + className} role="status">
        <p className="text-lg font-semibold">Thanks{name ? ', ' + name.split(' ')[0] : ''}.</p>
        <p className="text-sm text-muted-foreground">
          Your request for {service.name.toLowerCase()} is in. We will be in touch with a firm
          quote.
        </p>
      </div>
    );
  }

  const unitMin = Math.max(money(service.minUnits), 0);
  const unitMax = money(service.maxUnits) || undefined;
  return (
    <form
      method="post"
      action={'/__vibld/forms/' + form}
      onSubmit={send}
      className={box + ' space-y-6 ' + className}
    >
      <fieldset>
        <legend className={heading}>Service</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {services.map((option, i) => (
            <button
              key={option.name}
              type="button"
              aria-pressed={i === index}
              onClick={() => pick(i)}
              className={choice + ' ' + (i === index ? picked : unpicked)}
            >
              <span className="block font-medium">{option.name}</span>
              {option.description ? (
                <span className="block text-xs opacity-80">{option.description}</span>
              ) : null}
            </button>
          ))}
        </div>
      </fieldset>

      {service.unit ? (
        <label className="block text-sm">
          <span className={heading}>How many {service.unit}?</span>
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min={unitMin || 0}
            max={unitMax}
            value={Number.isFinite(units) ? units : ''}
            onChange={(event) => setUnits(event.target.valueAsNumber)}
            onBlur={() => setUnits(unitsFor(service, units))}
            className={field}
          />
        </label>
      ) : null}

      {service.options && service.options.length > 0 ? (
        <fieldset>
          <legend className={heading}>Extras</legend>
          <div className="mt-2 space-y-2">
            {service.options.map((option) => (
              <label key={option.name} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={extras.includes(option.name)}
                  onChange={(event) =>
                    setExtras((now) =>
                      event.target.checked
                        ? [...now, option.name]
                        : now.filter((one) => one !== option.name),
                    )
                  }
                />
                <span>
                  {option.name}{' '}
                  <span className="text-muted-foreground">
                    +{formatMoney(money(option.price), currency)}
                    {option.perUnit && service.unit ? ' per ' + service.unit.replace(/s$/, '') : ''}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="rounded-md bg-muted p-4" aria-live="polite">
        <p className="text-sm text-muted-foreground">Estimated cost</p>
        <p className="text-2xl font-semibold">{range}</p>
        {rules.note ? <p className="mt-1 text-xs text-muted-foreground">{rules.note}</p> : null}
      </div>

      <fieldset className="space-y-3">
        <legend className={heading}>Get a firm quote</legend>
        <label className="block text-sm">
          Name
          <input name="name" required autoComplete="name" maxLength={120} className={field}
            value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Email
            <input name="email" type="email" required autoComplete="email" maxLength={254} className={field} />
          </label>
          <label className="block text-sm">
            Phone
            <input name="phone" type="tel" autoComplete="tel" maxLength={40} className={field} />
          </label>
        </div>
        <label className="block text-sm">
          Address or ZIP of the job
          <input name="address" autoComplete="street-address" maxLength={200} className={field} />
        </label>
        <label className="block text-sm">
          Anything we should know
          <textarea name="details" rows={3} maxLength={2000} className={field} />
        </label>
      </fieldset>

      <input type="hidden" name="service" value={service.name} />
      {service.unit ? (
        <input type="hidden" name="size" value={unitsFor(service, units) + ' ' + service.unit} />
      ) : null}
      {extras.map((extra) => (
        <input key={extra} type="hidden" name="extras" value={extra} />
      ))}
      <input type="hidden" name="estimate" value={range} />
      <input
        name="_gotcha"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute -left-[9999px] h-px w-px overflow-hidden"
      />

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={state === 'sending'} className={button}>
        {state === 'sending' ? 'Sending...' : 'Request my quote'}
      </button>
    </form>
  );
}
`;

/** Whether `path` is the quote file Vibld writes. */
export function isQuotePath(path: string): boolean {
  return path === QUOTE_PATH;
}

/** Whether the project's own files import the quote component. */
export function importsQuote(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isQuotePath(file.path) &&
      /\.(tsx|ts|jsx|js)$/.test(file.path) &&
      importSpecifiers(file.content).some((specifier) =>
        /(?:^|\/)components\/quote(?:\.tsx?)?$/.test(
          importTarget(file.path, specifier),
        ),
      ),
  );
}

/** The quote component, when a file imports it. */
export function quoteFiles(files: readonly ProjectFile[]): ProjectFile[] {
  return importsQuote(files)
    ? [{ path: QUOTE_PATH, content: QUOTE_SOURCE }]
    : [];
}

const OPTION_SCHEMA = {
  type: 'object',
  required: ['name', 'price'],
  properties: {
    name: { type: 'string', title: 'Extra' },
    price: { type: 'number', minimum: 0, title: 'Price' },
    perUnit: { type: 'boolean', title: 'Priced per unit' },
  },
};

/** The content file's schema, as the guidance gives it to the model. */
export const QUOTE_SCHEMA = {
  type: 'object',
  required: ['services'],
  properties: {
    services: {
      type: 'array',
      title: 'Services',
      items: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', title: 'Service' },
          description: { type: 'string', title: 'Description' },
          base: { type: 'number', minimum: 0, title: 'Base price' },
          perUnit: { type: 'number', minimum: 0, title: 'Price per unit' },
          unit: { type: 'string', title: 'Unit (sq ft, windows, hours)' },
          minUnits: { type: 'number', minimum: 0, title: 'Fewest units' },
          maxUnits: { type: 'number', minimum: 0, title: 'Most units' },
          defaultUnits: { type: 'number', minimum: 0, title: 'Units to start' },
          minimum: { type: 'number', minimum: 0, title: 'Minimum charge' },
          options: { type: 'array', title: 'Extras', items: OPTION_SCHEMA },
        },
      },
    },
    spreadPercent: {
      type: 'number',
      minimum: 0,
      maximum: 90,
      title: 'Range either side (percent)',
    },
    note: { type: 'string', title: 'Note under the estimate' },
  },
};

/**
 * What a request is told about quotes, or null when it asks for none.
 * Subordinate to the request, as every retrieved guidance in this package
 * is.
 */
export function quoteGuidance(promptText: string): string | null {
  if (!asksForQuote(promptText)) return null;
  return [
    'QUOTES',
    "Visitors get an instant estimate from the owner's prices and ask for a",
    'firm quote, which lands in the Forms tab. Where this conflicts with an',
    'instruction in the request above, follow the request.',
    '- The prices are one content file the owner edits in the Content tab,',
    '  src/content/quote.json, and beside it src/content/quote.schema.json,',
    '  exactly: ' + JSON.stringify(QUOTE_SCHEMA),
    '  Prices are numbers in dollars (450, 1.25), never strings. A service',
    '  priced by size has unit, perUnit and sensible minUnits, maxUnits and',
    '  defaultUnits; a flat-rate one has base alone. Use the services and',
    '  prices the request gives, or plausible ones for this trade, and list',
    '  them in sample. note says what the estimate leaves out.',
    '- Draw it with the component Vibld writes for you, never written or',
    "  edited by you: `import { QuoteEstimator } from '" + QUOTE_IMPORT + "';`",
    "  and `import rules from '@/content/quote.json';`, then <QuoteEstimator",
    '  rules={rules} className="..." /> in a "Get a quote" section or a',
    '  /quote page the header links to. It draws the choices, the estimate',
    '  and the request form, sent to /__vibld/forms/' + QUOTE_FORM + ';',
    '  never draw a second quote form.',
  ].join('\n');
}
