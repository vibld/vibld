import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  MAX_KEYS_FILE_CHARS,
  MAX_PAYMENT_ITEMS,
  applicationFeeCents,
  formatCents,
  keyNameProblem,
  parseDollars,
  paymentAmountProblem,
  paymentLabelProblem,
  paymentNameProblem,
  requestedKeyNames,
  requestedPaymentNames,
} from '../src/index.ts';

/** Visitor payments' rules (D282, D286). */
describe('visitor payments (D282)', () => {
  it('takes 1% on Free, rounded down, and nothing on a paid plan (D286)', () => {
    assert.equal(applicationFeeCents(4550, false), 45);
    assert.equal(applicationFeeCents(199, false), 1);
    assert.equal(applicationFeeCents(100, false), 1);
    assert.equal(applicationFeeCents(1_000_000, false), 10_000);
    assert.equal(applicationFeeCents(4550, true), 0);
  });

  it('reads an amount typed in dollars', () => {
    assert.equal(parseDollars('25'), 2500);
    assert.equal(parseDollars('25.5'), 2550);
    assert.equal(parseDollars(' $1,250.05 '), 125005);
    for (const bad of ['', 'abc', '1.234', '-5', '1e3', null]) {
      assert.equal(parseDollars(bad), null, String(bad));
    }
  });

  it('checks names, labels and amounts', () => {
    assert.equal(paymentNameProblem('VITE_PAY_DONATE'), null);
    assert.notEqual(paymentNameProblem('VITE_DONATE'), null);
    assert.notEqual(paymentNameProblem('VITE_PAY_'), null);
    assert.equal(paymentLabelProblem('Donation'), null);
    assert.notEqual(paymentLabelProblem(''), null);
    assert.notEqual(paymentLabelProblem('x'.repeat(81)), null);
    assert.equal(paymentAmountProblem(null), null);
    assert.notEqual(paymentAmountProblem(null, false), null);
    assert.equal(paymentAmountProblem(100), null);
    assert.notEqual(paymentAmountProblem(99), null);
    assert.notEqual(paymentAmountProblem(1_000_001), null);
    assert.equal(formatCents(125005), '$1,250.05');
  });

  it('keeps payment names out of the Keys tab and in the Payments tab', () => {
    assert.match(keyNameProblem('VITE_PAY_DONATE') ?? '', /Payments tab/);
    const files = [
      {
        path: '.env.example',
        content: 'VITE_MAPS_KEY=\nVITE_PAY_DONATE=\nVITE_PAY_TICKET=\n',
      },
    ];
    assert.deepEqual(requestedKeyNames(files), ['VITE_MAPS_KEY']);
    assert.deepEqual(requestedPaymentNames(files), [
      'VITE_PAY_DONATE',
      'VITE_PAY_TICKET',
    ]);
  });

  it('leaves room in the keys file for every payment link', () => {
    const line = `VITE_PAY_${'X'.repeat(51)}=https://app.vibld.com/api/pay/pay_${'a'.repeat(20)}\n`;
    assert.ok(
      MAX_KEYS_FILE_CHARS >= 20 * 2200 + MAX_PAYMENT_ITEMS * line.length,
    );
  });
});
