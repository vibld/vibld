import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { TIER_INCLUDED_MICRO_USD } from '../worker/entitlement.ts';
import {
  PRICE_USD_CENTS,
  TOPUP_CREDIT_USD_CENTS,
} from '../worker/stripe-client.ts';

/**
 * What `scripts/check-model-prices.ts` prints, from a real run of it. The
 * exit code is not looked at: a snapshot past its age changes that and says
 * nothing about the table.
 */
function report(): string {
  const run = spawnSync(
    process.execPath,
    [
      '--experimental-strip-types',
      join(import.meta.dirname, '..', 'scripts', 'check-model-prices.ts'),
      '--published-only',
    ],
    {
      // It writes price-report.md where it runs, so not in the repository.
      cwd: mkdtempSync(join(tmpdir(), 'vibld-prices-')),
      encoding: 'utf8',
      // No admin keys and no job summary: this run reads the snapshot only.
      env: { PATH: process.env.PATH },
    },
  );
  return run.stdout;
}

describe('the plan margins in the price check', () => {
  it('are worked out from what Stripe charges and what each plan includes', () => {
    const price = PRICE_USD_CENTS;
    const { build, ship } = TIER_INCLUDED_MICRO_USD;
    const text = report();
    for (const [name, cents, spend] of [
      ['Build, monthly', price.buildMonthly, build / 1_000_000],
      ['Ship, monthly', price.shipMonthly, ship / 1_000_000],
      ['Build, annual', price.buildAnnual, (12 * build) / 1_000_000],
      ['Ship, annual', price.shipAnnual, (12 * ship) / 1_000_000],
      ['Top-up', price.topup, TOPUP_CREDIT_USD_CENTS / 100],
    ] as const) {
      const usd = cents / 100;
      const margin = `${((1 - spend / usd) * 100).toFixed(1)}%`;
      const row = `| ${name} | $${usd} | $${spend} | ${margin} |`;
      assert.ok(text.includes(row), `no row "${row}" in:\n${text}`);
    }
  });
});
