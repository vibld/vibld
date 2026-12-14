/**
 * The part of a visitor's address a per-address rate limit is keyed on
 * (D320). An IPv4 address is used whole. An IPv6 address is cut to its
 * /64 network: one connection is usually handed a whole /64, so keying on
 * the full address would give a single visitor billions of fresh buckets.
 * Anything that is not an address is returned as it is.
 */
export function rateLimitAddress(address: string): string {
  const value = address.trim().toLowerCase();
  if (!value.includes(':')) return value;
  // An IPv4 tail (::ffff:1.2.3.4) is an IPv4 visitor: key on that.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (mapped) return mapped[1]!;
  const halves = value.split('::');
  if (halves.length > 2) return value;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return value;
  const groups = [...head, ...Array<string>(missing).fill('0'), ...tail];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return value;
  const network = groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':');
  return `${network}::/64`;
}
