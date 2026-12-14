import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { VIBLD_MARK } from '../src/backdrops.ts';
import {
  BOOKING_LIMITS_MIGRATION,
  BOOKING_MIGRATION,
  BOOKING_NOTIFY_PATH,
  BOOKING_NOTIFY_SOURCE,
  BOOKING_PATH,
  BOOKING_SOURCE,
  asksForNativeBooking,
  bookingLimitsPath,
  bookingMigrationPath,
  bookingNativeFiles,
  bookingNativeGuidance,
  importsBooking,
  isBookingNativePath,
  withBookingMigrationOrder,
} from '../src/booking-native.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';
import {
  isTemplatedPath,
  isVibldFile,
  projectFileCount,
  withScaffold,
} from '../src/scaffold.ts';
import { OPTIONAL_PACKAGES } from '../src/stack.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const INPUT = { title: 'Ana Ruiz Barbers', description: 'Cuts and shaves.' };
const PAGE = {
  path: 'src/App.tsx',
  content:
    "import { Booking } from '@/components/booking';\nexport default function App() { return <Booking />; }\n",
};

describe('asksForNativeBooking', () => {
  it('is a booking request that asks for a system of its own', () => {
    assert.ok(
      asksForNativeBooking('Barbershop site with our own booking system'),
    );
    assert.ok(
      asksForNativeBooking(
        'Salon that takes online booking, stored in Supabase',
      ),
    );
    assert.ok(
      asksForNativeBooking('Yoga studio with a booking system for classes'),
    );
  });

  it('is not a request that names a booking tool, or none', () => {
    assert.ok(!asksForNativeBooking('Salon with a Calendly booking system'));
    assert.ok(!asksForNativeBooking('Salon with online booking'));
    assert.ok(!asksForNativeBooking('Portfolio site on Supabase'));
  });

  it('is never a health site (D303)', () => {
    assert.ok(
      !asksForNativeBooking('Dental clinic with our own booking system'),
    );
    assert.ok(!asksForNativeBooking('Therapy practice with a booking system'));
  });
});

describe('bookingNativeGuidance', () => {
  it('takes the place of the embed in the prompt', () => {
    const native = buildUserPrompt({
      prompt: 'Barbershop with our own booking system',
    });
    assert.ok(native.includes("from '@/components/booking'"));
    assert.ok(!native.includes('BookingEmbed'));
    const embed = buildUserPrompt({ prompt: 'Barbershop with online booking' });
    assert.ok(embed.includes('BookingEmbed'));
    assert.ok(!embed.includes('BookingCancel'));
  });

  it('tells the model what it writes and what it leaves alone', () => {
    const text =
      bookingNativeGuidance('Barbershop with our own booking system') ?? '';
    for (const part of [
      '_booking_data.sql',
      '_vibld_booking.sql',
      'verify_jwt',
      'RESEND_API_KEY=',
      'BOOKING_FROM_EMAIL=',
      'BOOKING_OWNER_EMAIL=',
      'BOOKING_SITE_URL=',
      '/booking/cancel',
      'insert into booking_services',
      'insert into booking_hours',
    ]) {
      assert.ok(text.includes(part), part);
    }
    assert.equal(bookingNativeGuidance('Portfolio site'), null);
  });
});

describe('bookingLimitsPath (D320)', () => {
  const migration = (path: string) => ({ path, content: '' });

  it('goes after the booking migration in a new project', () => {
    assert.equal(
      bookingLimitsPath(
        [migration('supabase/migrations/20261101000002_booking_data.sql')],
        'supabase/migrations/20261101000001_vibld_booking.sql',
      ),
      'supabase/migrations/20261101000003_vibld_booking_limits.sql',
    );
  });

  it('goes after every migration in a project that has run the booking one', () => {
    const booking = 'supabase/migrations/20261027000000_vibld_booking.sql';
    assert.equal(
      bookingLimitsPath(
        [
          migration(booking),
          migration('supabase/migrations/20261120000000_menu.sql'),
        ],
        booking,
      ),
      'supabase/migrations/20261120000001_vibld_booking_limits.sql',
    );
  });

  it('stays where it is once written', () => {
    const limits =
      'supabase/migrations/20261027000001_vibld_booking_limits.sql';
    assert.equal(
      bookingLimitsPath(
        [
          migration(limits),
          migration('supabase/migrations/20261201000000_later.sql'),
        ],
        'supabase/migrations/20261027000000_vibld_booking.sql',
      ),
      limits,
    );
  });

  it('caps bookings per email per day, canceled ones included', () => {
    assert.match(BOOKING_LIMITS_MIGRATION, /before insert on public\.bookings/);
    assert.match(BOOKING_LIMITS_MIGRATION, /interval '1 day'\) >= 4 then/);
    assert.match(BOOKING_LIMITS_MIGRATION, /raise exception 'too_often'/);
    assert.ok(!BOOKING_LIMITS_MIGRATION.includes("status = 'confirmed'"));
  });
});

describe('bookingMigrationPath', () => {
  const migration = (name: string) => ({
    path: `supabase/migrations/${name}.sql`,
    content: '',
  });

  it('runs first in a project with no migrations', () => {
    assert.equal(
      bookingMigrationPath([]),
      'supabase/migrations/20261027000000_vibld_booking.sql',
    );
  });

  it("goes just before the model's data migration", () => {
    assert.equal(
      bookingMigrationPath([migration('20261101120000_booking_data')]),
      'supabase/migrations/20261101119999_vibld_booking.sql',
    );
  });

  it('moves a data migration that leaves no room after the others', () => {
    // The booking migration cannot go before profiles, which Supabase may
    // have run already, so the data migration moves after both.
    const moved = withBookingMigrationOrder([
      PAGE,
      migration('20261101119999_profiles'),
      { ...migration('20261101120000_booking_data'), content: 'insert' },
    ]);
    assert.deepEqual(
      moved.map((file) => file.path),
      [
        PAGE.path,
        'supabase/migrations/20261101119999_profiles.sql',
        'supabase/migrations/20261101120001_booking_data.sql',
      ],
    );
    assert.equal(moved[2]!.content, 'insert');
    assert.equal(
      bookingMigrationPath(moved),
      'supabase/migrations/20261101120000_vibld_booking.sql',
    );
    // A data migration older than another moves too.
    assert.equal(
      withBookingMigrationOrder([
        PAGE,
        migration('20261101120000_booking_data'),
        migration('20261205000000_profiles'),
      ])[1]!.path,
      'supabase/migrations/20261205000002_booking_data.sql',
    );
  });

  it('leaves the migrations alone when there is room, or once booking exists', () => {
    const room = [
      PAGE,
      migration('20261030090000_profiles'),
      migration('20261101120000_booking_data'),
    ];
    assert.deepEqual(withBookingMigrationOrder(room), room);
    const existing = [
      PAGE,
      migration('20261101120000_vibld_booking'),
      migration('20261101120001_booking_data'),
      migration('20261205000000_profiles'),
    ];
    assert.deepEqual(withBookingMigrationOrder(existing), existing);
    const unused = [
      { path: 'src/App.tsx', content: '' },
      migration('20261101119999_profiles'),
      migration('20261101120000_booking_data'),
    ];
    assert.deepEqual(withBookingMigrationOrder(unused), unused);
  });

  it('goes after the last migration when there is no data migration', () => {
    assert.equal(
      bookingMigrationPath([migration('20261030090000_profiles')]),
      'supabase/migrations/20261030090001_vibld_booking.sql',
    );
  });

  it('stays where it is', () => {
    assert.equal(
      bookingMigrationPath([
        migration('20261030090000_vibld_booking'),
        migration('20261105000000_booking_data'),
      ]),
      'supabase/migrations/20261030090000_vibld_booking.sql',
    );
  });
});

describe('bookingNativeFiles', () => {
  it('writes the component, the migration and the function when a page imports it', () => {
    assert.ok(importsBooking([PAGE]));
    assert.ok(
      !importsBooking([
        {
          path: 'src/App.tsx',
          content: "import { BookingEmbed } from '@/components/booking-embed';",
        },
      ]),
    );
    const files = bookingNativeFiles([PAGE]);
    assert.deepEqual(
      files.map((file) => file.path),
      [
        BOOKING_PATH,
        'supabase/migrations/20261027000000_vibld_booking.sql',
        'supabase/migrations/20261027000001_vibld_booking_limits.sql',
        BOOKING_NOTIFY_PATH,
      ],
    );
    for (const file of files) {
      assert.ok(file.content.includes(VIBLD_MARK), file.path);
      assert.ok(!file.content.includes(EM_DASH), file.path);
      assert.ok(isBookingNativePath(file.path), file.path);
      assert.ok(isTemplatedPath(file.path), file.path);
      assert.ok(isVibldFile(file), file.path);
    }
    assert.deepEqual(
      bookingNativeFiles([{ path: 'src/App.tsx', content: '' }]),
      [],
    );
  });

  it('comes with the scaffold, with supabase-js declared, and never counts', () => {
    const data = {
      path: 'supabase/migrations/20261101120000_booking_data.sql',
      content: "insert into booking_staff (name) values ('Ana');",
    };
    const files = withScaffold([PAGE, data], INPUT, false);
    const paths = files.map((file) => file.path);
    assert.ok(paths.includes(BOOKING_PATH));
    assert.ok(
      paths.includes('supabase/migrations/20261101119999_vibld_booking.sql'),
    );
    assert.ok(paths.includes(BOOKING_NOTIFY_PATH));
    const pkg = JSON.parse(
      files.find((file) => file.path === 'package.json')!.content,
    );
    assert.equal(
      pkg.dependencies['@supabase/supabase-js'],
      OPTIONAL_PACKAGES['@supabase/supabase-js'],
    );
    assert.equal(projectFileCount(files), 2);

    // A follow-up keeps the migration it has rather than adding another.
    const again = withScaffold(
      [
        ...files,
        { path: 'supabase/migrations/20261201000000_more.sql', content: '' },
      ],
      INPUT,
      true,
    );
    assert.equal(
      again.filter((file) => file.path.endsWith('_vibld_booking.sql')).length,
      1,
    );
  });

  it("replaces a booking file the model wrote with Vibld's", () => {
    const files = withScaffold(
      [
        PAGE,
        {
          path: BOOKING_PATH,
          content: 'export function Booking() { return null; }',
        },
      ],
      INPUT,
      false,
    );
    assert.equal(
      files.find((file) => file.path === BOOKING_PATH)!.content,
      BOOKING_SOURCE,
    );
  });
});

describe('BOOKING_MIGRATION', () => {
  it('puts every table under row level security', () => {
    const tables = [
      ...BOOKING_MIGRATION.matchAll(/create table public\.(\w+)/g),
    ].map((m) => m[1]);
    assert.ok(tables.length >= 7);
    for (const table of tables) {
      assert.ok(
        BOOKING_MIGRATION.includes(
          `alter table public.${table} enable row level security;`,
        ),
        table,
      );
    }
  });

  it('gives visitors no policy on bookings or time off', () => {
    assert.ok(!/policy[^;]*on public\.bookings\b/.test(BOOKING_MIGRATION));
    assert.ok(
      !/policy[^;]*on public\.booking_time_off\b/.test(BOOKING_MIGRATION),
    );
  });

  it('runs each function as its owner with a fixed search path, for anon and signed-in visitors', () => {
    const functions = [
      ...BOOKING_MIGRATION.matchAll(/create function public\.(\w+)/g),
    ].map((m) => m[1]);
    assert.deepEqual(functions, [
      'booking_slots',
      'booking_create',
      'booking_lookup',
      'booking_cancel',
      'booking_claim_notice',
      'booking_notice_sent',
    ]);
    assert.equal(
      BOOKING_MIGRATION.match(/security definer/g)?.length,
      functions.length,
    );
    assert.equal(
      BOOKING_MIGRATION.match(/set search_path = public, pg_temp/g)?.length,
      functions.length,
    );
    for (const name of functions) {
      assert.match(
        BOOKING_MIGRATION,
        new RegExp(`revoke all on function public\\.${name}\\(`),
      );
      assert.match(
        BOOKING_MIGRATION,
        new RegExp(
          `grant execute on function public\\.${name}\\([^)]*\\) to anon, authenticated;`,
        ),
      );
    }
  });

  it('keeps two bookings for one person from overlapping', () => {
    assert.match(
      BOOKING_MIGRATION,
      /exclude using gist \(\s*staff_id with =,\s*tstzrange\(starts_at, busy_until\) with &&/,
    );
    assert.match(BOOKING_MIGRATION, /exception when exclusion_violation then/);
  });
});

describe('BOOKING_NOTIFY_SOURCE', () => {
  it('sends plain text through Resend, once per booking, with the owner secrets', () => {
    assert.match(BOOKING_NOTIFY_SOURCE, /Deno\.serve\(/);
    assert.match(BOOKING_NOTIFY_SOURCE, /https:\/\/api\.resend\.com\/emails/);
    assert.match(BOOKING_NOTIFY_SOURCE, /'booking_claim_notice'/);
    assert.match(BOOKING_NOTIFY_SOURCE, /'booking_notice_sent'/);
    assert.match(BOOKING_NOTIFY_SOURCE, /'Idempotency-Key': once/);
    assert.ok(!BOOKING_NOTIFY_SOURCE.includes('html'));
    for (const name of [
      'RESEND_API_KEY',
      'BOOKING_FROM_EMAIL',
      'BOOKING_OWNER_EMAIL',
      'BOOKING_SITE_URL',
    ]) {
      assert.ok(
        BOOKING_NOTIFY_SOURCE.includes(`Deno.env.get('${name}')`),
        name,
      );
    }
  });
});

describe('BOOKING_SOURCE', () => {
  it('books only through the database functions, with the browser keys', () => {
    assert.match(BOOKING_SOURCE, /import\.meta\.env\.VITE_SUPABASE_URL/);
    assert.match(BOOKING_SOURCE, /import\.meta\.env\.VITE_SUPABASE_ANON_KEY/);
    for (const call of [
      'booking_slots',
      'booking_create',
      'booking_lookup',
      'booking_cancel',
    ]) {
      assert.ok(BOOKING_SOURCE.includes(`rpc('${call}'`), call);
    }
    assert.ok(!BOOKING_SOURCE.includes("from('bookings')"));
    assert.match(BOOKING_SOURCE, /export function Booking\(/);
    assert.match(BOOKING_SOURCE, /export function BookingCancel\(/);
  });
});
