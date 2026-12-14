import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { VIBLD_MARK } from '../src/backdrops.ts';
import {
  BOOKING_EMBED_PATH,
  BOOKING_EMBED_SOURCE,
  BOOKING_TOOLS,
  asksForBooking,
  bookingEmbedFiles,
  bookingGuidance,
  bookingTool,
  importsBookingEmbed,
  isBookingEmbedPath,
} from '../src/booking.ts';
import { buildUserPrompt } from '../src/plan-provider.ts';
import {
  isTemplatedPath,
  isVibldFile,
  projectFileCount,
  withScaffold,
} from '../src/scaffold.ts';

const EM_DASH = String.fromCodePoint(0x2014);
const INPUT = { title: 'Fade', description: 'Barbers.' };
const page = {
  path: 'src/sections/Book.tsx',
  content:
    "import { BookingEmbed } from '@/components/booking-embed';\nimport business from '@/content/business.json';\nexport function Book() { return <BookingEmbed url={business.bookingUrl} />; }\n",
};

describe("booking through the owner's own tool (D300)", () => {
  it('is asked for by booking words and by naming a tool', () => {
    for (const prompt of [
      'A barbershop site with online booking',
      'Restaurant website, take reservations',
      'Dentist site where patients book an appointment',
      'A yoga studio, link our Mindbody schedule',
      'Hair salon, we use Vagaro',
      'Coaching site with my Calendly',
      'Plumber site, request service',
    ]) {
      assert.equal(asksForBooking(prompt), true, prompt);
      assert.match(bookingGuidance(prompt) ?? '', /^BOOKING\n/, prompt);
    }
  });

  it('is not inferred from a site with nothing to book', () => {
    for (const prompt of [
      'A bakery website',
      'Landing page for a bookkeeping app',
      'A portfolio for a photographer',
      'Online bookstore',
    ]) {
      assert.equal(asksForBooking(prompt), false, prompt);
      assert.equal(bookingGuidance(prompt), null, prompt);
    }
  });

  it('reaches the prompt only when asked for', () => {
    assert.ok(
      buildUserPrompt({ prompt: 'Salon site with online booking' }).includes(
        '\nBOOKING\n',
      ),
    );
    assert.ok(
      !buildUserPrompt({ prompt: 'A bakery website' }).includes('BOOKING'),
    );
  });

  it('knows which tools frame, from their headers', () => {
    const frames = (url: string) => bookingTool(url)?.frames;
    assert.equal(frames('https://calendly.com/acme/intro'), true);
    assert.equal(frames('https://cal.com/rick'), true);
    assert.equal(
      frames('https://book.squareup.com/appointments/abc/location/L1/services'),
      true,
    );
    assert.equal(
      frames('https://app.acuityscheduling.com/schedule.php?owner=1'),
      true,
    );
    assert.equal(frames('https://studio.as.me/'), true);
    assert.equal(frames('https://www.opentable.com/r/nopa'), false);
    assert.equal(frames('https://resy.com/cities/ny/venues/x'), false);
    assert.equal(frames('https://booksy.com/en-us/1_fade'), false);
    assert.equal(frames('https://www.fresha.com/a/x'), false);
    assert.equal(frames('https://clienthub.getjobber.com/booking/x'), false);
    // A look-alike host, plain http and junk are no tool at all.
    assert.equal(bookingTool('https://calendly.com.evil.example/x'), null);
    assert.equal(bookingTool('https://notcalendly.com/x'), null);
    assert.equal(bookingTool('http://calendly.com/acme'), null);
    assert.equal(bookingTool('not a url'), null);
  });

  it('writes the same table into the component', () => {
    for (const tool of BOOKING_TOOLS) {
      assert.ok(
        BOOKING_EMBED_SOURCE.includes(
          `{ name: ${JSON.stringify(tool.name)}, hosts: ${JSON.stringify(tool.hosts)}, frames: ${tool.frames} }`,
        ),
        tool.name,
      );
    }
  });

  it('is written with the conventions of the other templated files', () => {
    const imports = [...BOOKING_EMBED_SOURCE.matchAll(/from '([^']+)'/g)].map(
      (m) => m[1],
    );
    assert.deepEqual([...new Set(imports)], ['react']);
    assert.match(BOOKING_EMBED_SOURCE, /export function BookingEmbed\(/);
    assert.match(BOOKING_EMBED_SOURCE, /rel="noopener noreferrer"/);
    assert.match(BOOKING_EMBED_SOURCE, /protocol === 'https:'/);
    assert.doesNotMatch(
      BOOKING_EMBED_SOURCE,
      /dangerouslySetInnerHTML|innerHTML/,
    );
    assert.ok(BOOKING_EMBED_SOURCE.includes(VIBLD_MARK));
    assert.ok(!BOOKING_EMBED_SOURCE.includes(EM_DASH));
    assert.ok(!bookingGuidance('online booking')!.includes(EM_DASH));
  });

  it('is templated, not counted, and written when a file imports it', () => {
    assert.equal(isBookingEmbedPath(BOOKING_EMBED_PATH), true);
    assert.equal(isTemplatedPath(BOOKING_EMBED_PATH), true);
    const file = { path: BOOKING_EMBED_PATH, content: BOOKING_EMBED_SOURCE };
    assert.equal(isVibldFile(file), true);
    assert.equal(projectFileCount([file]), 0);
    assert.equal(importsBookingEmbed([page]), true);
    assert.deepEqual(
      bookingEmbedFiles([{ ...page, content: 'export {};' }]),
      [],
    );
    for (const followUp of [false, true]) {
      const built = withScaffold([page], INPUT, followUp);
      assert.equal(
        built.find((f) => f.path === BOOKING_EMBED_PATH)?.content,
        BOOKING_EMBED_SOURCE,
        `followUp ${followUp}`,
      );
    }
  });

  it('tells the model to keep the link as content and invent none', () => {
    const guidance = bookingGuidance('Salon with online booking')!;
    assert.match(guidance, /"bookingUrl"/);
    assert.match(guidance, /never invent one/);
    assert.match(guidance, /@\/components\/booking-embed/);
    assert.match(guidance, /never written or\n {2}edited by you/);
    assert.match(guidance, /Never draw a booking flow/);
  });
});
