import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  CLERK_OAUTH_SETTINGS,
  LEGACY_WEBHOOK_URLS,
  PLAN_KEY_METADATA,
  PORTAL_SETTINGS,
  PRICE_AMOUNTS,
  PRICE_LOOKUP_KEYS,
  PRODUCT_COPY,
  REQUIRED_WEBHOOK_EVENTS,
  RETENTION_COUPON,
  WEBHOOK_URL,
  clerkOAuthChanges,
  widenedClientScopes,
  formPairs,
  missingWebhookEvents,
  newProductBodies,
  plannedPriceMoves,
  plannedProductCopy,
  plannedRetirements,
  unstampedPrices,
} from './configure-accounts.mjs';

const worker = (file) =>
  readFileSync(new URL(`../apps/web/worker/${file}`, import.meta.url), 'utf8');

test('formPairs encodes nested objects and arrays the way Stripe reads them', () => {
  assert.deepEqual(formPairs({ a: { b: 'x', c: ['y', 'z'] }, d: true }), [
    ['a[b]', 'x'],
    ['a[c][]', 'y'],
    ['a[c][]', 'z'],
    ['d', 'true'],
  ]);
});

test('the portal settings cancel at the end of the period, without proration', () => {
  const pairs = new Map(formPairs(PORTAL_SETTINGS));
  assert.equal(
    pairs.get('features[subscription_cancel][mode]'),
    'at_period_end',
  );
  assert.equal(
    pairs.get('features[subscription_cancel][proration_behavior]'),
    'none',
  );
  assert.ok(PORTAL_SETTINGS.business_profile.headline.length <= 60);
});

test('the retention coupon is created for any product', () => {
  // Monthly and annual prices share a product, so a product scope cannot
  // express "monthly only". The Worker's cancel flow does, by offering the
  // coupon only for a monthly price; a scope here would add nothing and
  // would have to be kept in step with every product the plans move to.
  assert.equal('applies_to' in RETENTION_COUPON, false);
  assert.equal(RETENTION_COUPON.percent_off, 50);
  assert.equal(RETENTION_COUPON.duration, 'once');
});

test('the coupon this script creates is the one the Worker offers', () => {
  const declared = worker('stripe-client.ts').match(
    /export const RETENTION_COUPON_ID = '([^']+)'/,
  );
  assert.ok(declared, 'stripe-client.ts no longer declares the coupon id');
  assert.equal(declared[1], RETENTION_COUPON.id);
});

test('the webhook asks for every event the Worker handles', () => {
  // Every `case` in `applyStripeEvent`'s switch. An event the Worker acts on
  // that the endpoint never sends reaches it only through the nightly
  // replay, a day late.
  const source = worker('billing-events.ts');
  const body = source.slice(
    source.indexOf('export async function applyStripeEvent'),
  );
  const handled = [
    ...body.slice(0, body.indexOf('default:')).matchAll(/case '([^']+)':/g),
  ].map((match) => match[1]);
  assert.ok(handled.length >= 10, `only found ${handled.length} event types`);
  assert.deepEqual(
    handled.filter((type) => !REQUIRED_WEBHOOK_EVENTS.includes(type)),
    [],
  );
  for (const type of [
    'setup_intent.succeeded',
    'charge.refunded',
    'charge.dispute.closed',
  ]) {
    assert.ok(
      REQUIRED_WEBHOOK_EVENTS.includes(type),
      `${type} is not asked for`,
    );
  }
  // And nothing the Worker would only log as unhandled.
  assert.deepEqual(
    REQUIRED_WEBHOOK_EVENTS.filter((type) => !handled.includes(type)),
    [],
  );
});

test('the webhook asks for the same events the nightly replay reads', () => {
  const source = worker('billing-replay.ts');
  const list = source.slice(
    source.indexOf('export const REPLAYED_EVENT_TYPES = ['),
  );
  const replayed = [
    ...list.slice(0, list.indexOf('];')).matchAll(/'([^']+)'/g),
  ].map((match) => match[1]);
  assert.deepEqual([...replayed].sort(), [...REQUIRED_WEBHOOK_EVENTS].sort());
});

test('only the missing events are added, and nothing is taken away', () => {
  const some = ['checkout.session.completed', 'invoice.paid', 'ping'];
  const missing = missingWebhookEvents(some);
  assert.equal(missing.includes('checkout.session.completed'), false);
  assert.equal(missing.includes('invoice.paid'), false);
  assert.ok(missing.includes('charge.refunded'));
  assert.deepEqual(
    [...some, ...missing].sort(),
    [...new Set([...some, ...REQUIRED_WEBHOOK_EVENTS])].sort(),
  );
  assert.deepEqual(missingWebhookEvents(REQUIRED_WEBHOOK_EVENTS), []);
});

test('an endpoint on every event is left as it is', () => {
  // Writing a list to it would narrow it to that list.
  assert.deepEqual(missingWebhookEvents(['*']), []);
});

test("only the Worker's own old workers.dev address is moved", () => {
  assert.deepEqual(LEGACY_WEBHOOK_URLS, [
    'https://vibld-web-preview.chris-brock-llc.workers.dev/api/stripe/webhook',
  ]);
  assert.ok(!LEGACY_WEBHOOK_URLS.includes(WEBHOOK_URL));
});

test('the prices this script sets are the ones the Worker states', () => {
  const source = worker('stripe-client.ts');
  const block = (name) => {
    const match = new RegExp(`export const ${name} = \\{([^}]*)\\}`).exec(
      source,
    );
    assert.ok(match, `stripe-client.ts no longer declares ${name}`);
    return Object.fromEntries(
      [...match[1].matchAll(/(\w+):\s*'?([\w]+)'?/g)].map((m) => [m[1], m[2]]),
    );
  };
  const keys = block('PRICE_LOOKUP_KEYS');
  const cents = block('PRICE_USD_CENTS');
  assert.deepEqual(Object.values(keys).sort(), [...PRICE_LOOKUP_KEYS].sort());
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(keys).map(([name, key]) => [
        key,
        Number(cents[name].replace(/_/g, '')),
      ]),
    ),
    PRICE_AMOUNTS,
  );
});

test('a price is replaced only when its amount differs', () => {
  const product = { id: 'prod_build', default_price: 'price_old_month' };
  const prices = [
    {
      id: 'price_old_month',
      lookup_key: 'vibld_build_monthly',
      unit_amount: 2900,
      currency: 'usd',
      recurring: { interval: 'month', interval_count: 1 },
      tax_behavior: 'unspecified',
      product,
    },
    {
      id: 'price_year',
      lookup_key: 'vibld_build_annual',
      unit_amount: PRICE_AMOUNTS.vibld_build_annual,
      currency: 'usd',
      recurring: { interval: 'year', interval_count: 1 },
      product,
    },
    {
      id: 'price_topup',
      lookup_key: 'vibld_topup',
      unit_amount: 2000,
      currency: 'usd',
      recurring: null,
      product: 'prod_topup',
    },
  ];
  const { missing, moves } = plannedPriceMoves(prices);
  assert.deepEqual(missing, [
    'vibld_ship_monthly',
    'vibld_ship_annual',
    'vibld_event_pass',
  ]);
  assert.deepEqual(
    moves.map((m) => m.key),
    ['vibld_build_monthly', 'vibld_topup'],
  );
  assert.deepEqual(moves[0].body, {
    product: 'prod_build',
    currency: 'usd',
    unit_amount: PRICE_AMOUNTS.vibld_build_monthly,
    recurring: { interval: 'month', interval_count: 1 },
    metadata: { vibld_lookup_key: 'vibld_build_monthly' },
    lookup_key: 'vibld_build_monthly',
    transfer_lookup_key: true,
  });
  assert.equal(moves[1].body.product, 'prod_topup');
  assert.equal('recurring' in moves[1].body, false);
});

test('the metadata key is the one the Worker reads', () => {
  const declared = worker('stripe-client.ts').match(
    /export const PLAN_KEY_METADATA = '([^']+)'/,
  );
  assert.ok(declared, 'stripe-client.ts no longer declares PLAN_KEY_METADATA');
  assert.equal(declared[1], PLAN_KEY_METADATA);
});

test('every plan price is stamped with its key before one moves', () => {
  const prices = [
    { id: 'a', lookup_key: 'vibld_build_monthly', metadata: {} },
    {
      id: 'b',
      lookup_key: 'vibld_ship_annual',
      metadata: { vibld_lookup_key: 'vibld_ship_annual' },
    },
    { id: 'c', lookup_key: 'someone_elses', metadata: {} },
  ];
  assert.deepEqual(
    unstampedPrices(prices).map((price) => price.id),
    ['a'],
  );
});

test('a superseded price is retired from current state, so a partial run is finished later', () => {
  const stamp = (key) => ({ vibld_lookup_key: key });
  const active = [
    // The key moved to price_new; the old price kept only its stamp.
    {
      id: 'price_old',
      lookup_key: null,
      metadata: stamp('vibld_build_monthly'),
    },
    {
      id: 'price_new',
      lookup_key: 'vibld_build_monthly',
      metadata: stamp('vibld_build_monthly'),
    },
    {
      id: 'price_year',
      lookup_key: 'vibld_build_annual',
      metadata: stamp('vibld_build_annual'),
    },
    // Stamped, but nothing holds its key: never archived.
    {
      id: 'price_orphan',
      lookup_key: null,
      metadata: stamp('vibld_ship_annual'),
    },
    { id: 'price_other', lookup_key: null, metadata: {} },
  ];
  assert.deepEqual(
    plannedRetirements({ id: 'prod', default_price: 'price_old' }, active),
    { retire: ['price_old'], newDefault: 'price_new' },
  );
  assert.deepEqual(
    plannedRetirements({ id: 'prod', default_price: 'price_year' }, active),
    { retire: ['price_old'], newDefault: null },
  );
  assert.deepEqual(plannedRetirements({ id: 'prod' }, active.slice(1)), {
    retire: [],
    newDefault: null,
  });
});

test('product copy states the included spend the Worker grants', () => {
  const entitlement = worker('entitlement.ts');
  const tiers = /TIER_INCLUDED_MICRO_USD[^{]*\{([^}]*)\}/.exec(entitlement);
  assert.ok(tiers, 'entitlement.ts no longer declares TIER_INCLUDED_MICRO_USD');
  for (const tier of ['build', 'ship']) {
    const micro = new RegExp(`${tier}:\\s*([\\d_]+)`).exec(tiers[1]);
    assert.ok(micro, `no ${tier} allowance in entitlement.ts`);
    const usd = String(Number(micro[1].replace(/_/g, '')) / 1_000_000);
    assert.equal(PRODUCT_COPY[tier].included_credit_usd, usd);
    assert.match(PRODUCT_COPY[tier].description, new RegExp(`\\$${usd}/mo`));
  }
  const topup = /TOPUP_CREDIT_USD_CENTS = (\d+)/.exec(
    worker('stripe-client.ts'),
  );
  assert.ok(topup);
  const usd = String(Number(topup[1]) / 100);
  assert.equal(PRODUCT_COPY.topup.included_credit_usd, usd);
  assert.match(PRODUCT_COPY.topup.description, new RegExp(`\\$${usd} `));
});

test('a product is updated only when its copy differs', () => {
  const stale = {
    description: 'All models. $10/mo included model spend.',
    metadata: { vibld_tier: 'build', included_credit_usd: '10' },
  };
  assert.deepEqual(plannedProductCopy(stale), {
    description: PRODUCT_COPY.build.description,
    metadata: { included_credit_usd: '14' },
  });
  assert.equal(
    plannedProductCopy({
      description: PRODUCT_COPY.ship.description,
      metadata: { vibld_tier: 'ship', included_credit_usd: '40' },
    }),
    null,
  );
  assert.equal(plannedProductCopy({ description: 'x', metadata: {} }), null);
});

test('clerkOAuthChanges asks for opaque tokens and the MCP default scopes', () => {
  assert.deepEqual(clerkOAuthChanges({ jwt_access_tokens: true }), {
    oauth_jwt_access_tokens: false,
    aud_claim_enabled: true,
    client_id_metadata_documents_advertised: true,
    dynamic_oauth_client_registration: true,
    default_scopes: CLERK_OAUTH_SETTINGS.default_scopes,
    dynamic_client_allowed_scopes:
      CLERK_OAUTH_SETTINGS.dynamic_client_allowed_scopes,
  });
  const onboarding = {
    client_id_metadata_documents_advertised: true,
    dynamic_oauth_client_registration: true,
    dynamic_client_allowed_scopes:
      'offline_access build edit email openid profile',
  };
  assert.deepEqual(
    clerkOAuthChanges({
      oauth_jwt_access_tokens: false,
      aud_claim_enabled: true,
      ...onboarding,
      default_scopes: 'build edit email openid profile',
    }),
    {},
  );
  assert.deepEqual(
    clerkOAuthChanges({
      jwt_access_tokens: false,
      aud_claim_enabled: true,
      ...onboarding,
      default_scopes: ['openid', 'profile', 'email'],
    }),
    { default_scopes: CLERK_OAUTH_SETTINGS.default_scopes },
  );
  // A copy set up before the `edit` scope (D190) is brought up to it.
  assert.deepEqual(
    clerkOAuthChanges({
      oauth_jwt_access_tokens: false,
      aud_claim_enabled: true,
      client_id_metadata_documents_advertised: true,
      dynamic_oauth_client_registration: true,
      dynamic_client_allowed_scopes:
        'offline_access build email openid profile',
      default_scopes: 'build email openid profile',
    }),
    {
      default_scopes: CLERK_OAUTH_SETTINGS.default_scopes,
      dynamic_client_allowed_scopes:
        CLERK_OAUTH_SETTINGS.dynamic_client_allowed_scopes,
    },
  );
  assert.ok(CLERK_OAUTH_SETTINGS.default_scopes.includes('edit'));
  assert.ok(
    CLERK_OAUTH_SETTINGS.dynamic_client_allowed_scopes.includes('edit'),
  );
});

test('clerkOAuthChanges turns on CIMD and DCR (D185)', () => {
  assert.deepEqual(
    clerkOAuthChanges({
      oauth_jwt_access_tokens: false,
      aud_claim_enabled: true,
      client_id_metadata_documents_advertised: false,
      dynamic_oauth_client_registration: false,
      default_scopes: ['openid', 'profile', 'email', 'build', 'edit'],
      dynamic_client_allowed_scopes: null,
    }),
    {
      client_id_metadata_documents_advertised: true,
      dynamic_oauth_client_registration: true,
      dynamic_client_allowed_scopes:
        CLERK_OAUTH_SETTINGS.dynamic_client_allowed_scopes,
    },
  );
});

test('widenedClientScopes adds edit to a client that has build alone', () => {
  assert.equal(
    widenedClientScopes('openid profile email build offline_access'),
    'openid profile email build offline_access edit',
  );
  assert.equal(widenedClientScopes('openid build edit'), undefined);
  assert.equal(widenedClientScopes('openid profile email'), undefined);
  assert.equal(widenedClientScopes(undefined), undefined);
});

test('apply creates the Event pass with a product of its own (D297)', () => {
  const bodies = newProductBodies('vibld_event_pass');
  assert.equal(bodies.price.unit_amount, 4900);
  assert.equal(bodies.price.lookup_key, 'vibld_event_pass');
  assert.equal(bodies.price.recurring, undefined);
  assert.equal(bodies.product.metadata.vibld_tier, 'event_pass');
  assert.equal(newProductBodies('vibld_ship_monthly'), null);
});
