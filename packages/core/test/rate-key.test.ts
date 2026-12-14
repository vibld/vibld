import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { rateLimitAddress } from '../src/rate-key.ts';

describe('the address a visitor rate limit is keyed on (D320)', () => {
  it('keeps an IPv4 address whole', () => {
    assert.equal(rateLimitAddress('203.0.113.7'), '203.0.113.7');
    assert.equal(rateLimitAddress('::ffff:203.0.113.7'), '203.0.113.7');
  });

  it('cuts an IPv6 address to its /64, however it is written', () => {
    const network = '2001:db8:85a3:42::/64';
    assert.equal(rateLimitAddress('2001:db8:85a3:42::1'), network);
    assert.equal(rateLimitAddress('2001:0DB8:85a3:0042:ffff:1:2:3'), network);
    assert.equal(rateLimitAddress('2001:db8:85a3:42:abcd::'), network);
    assert.equal(rateLimitAddress('2001:db8::1'), '2001:db8:0:0::/64');
    assert.equal(rateLimitAddress('::1'), '0:0:0:0::/64');
  });

  it('leaves anything that is not an address as it is', () => {
    assert.equal(rateLimitAddress('unknown'), 'unknown');
    assert.equal(rateLimitAddress('1::2::3'), '1::2::3');
    assert.equal(rateLimitAddress('1:2:3'), '1:2:3');
    assert.equal(rateLimitAddress('zz::1'), 'zz::1');
  });
});
