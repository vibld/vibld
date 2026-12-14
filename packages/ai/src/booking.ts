import type { ProjectFile } from '@vibld/core';

import { importSpecifiers, importTarget, mentions } from './backdrops.ts';

/**
 * Booking on a service business's site through the booking tool the owner
 * already uses (D300, first half).
 *
 * The salon, restaurant and trades designs draw booking flows that persist
 * nothing: a visitor can pick a slot that is not real, and nothing reaches
 * the owner. Most owners already run Calendly, Square Appointments,
 * OpenTable or one of a dozen others, and will not switch. So a booking
 * section takes the owner's booking link (plain text, not a secret) and
 * shows that tool: in the page where the tool allows its page to be
 * framed, and as a button that opens it where the tool forbids framing.
 * Native booking on the owner's Supabase is the second half of D300.
 *
 * Which tool frames is a fact about each vendor's response headers, not a
 * guess, and getting it wrong is a blank box on a live site, so the
 * component is a file Vibld writes (`BOOKING_EMBED_SOURCE`), on the terms of
 * the Markdown file (D241): added when a file imports it, never planned,
 * written or edited by the model. Framing checked 2026-10-27 from
 * Chromium, a page on localhost framing each vendor's public booking page:
 * Calendly (`x-frame-options: ALLOWALL`), Cal.com, Square Appointments
 * (book.squareup.com) and Acuity load; Resy (`frame-ancestors 'self'
 * resy.com`), Booksy (`frame-ancestors 'none'`), Fresha (`frame-ancestors`
 * its own hosts), Jobber and Tock (`SAMEORIGIN`) refuse. Tools not checked
 * open in a new tab, which always works.
 */

/** Where the component goes, and what a project imports it as. */
export const BOOKING_EMBED_PATH = 'src/components/booking-embed.tsx';
export const BOOKING_EMBED_IMPORT = '@/components/booking-embed';

export interface BookingTool {
  /** What a visitor is told the button opens. */
  name: string;
  /** Hostnames, matched as the host itself or a subdomain of it. */
  hosts: readonly string[];
  /** Whether its booking page loads inside another site's iframe. */
  frames: boolean;
  /** Lowercase words in a request that name it. */
  triggers: readonly string[];
}

/** The tools the component knows, in the order the guidance names them. */
export const BOOKING_TOOLS: readonly BookingTool[] = [
  {
    name: 'Calendly',
    hosts: ['calendly.com'],
    frames: true,
    triggers: ['calendly'],
  },
  { name: 'Cal.com', hosts: ['cal.com'], frames: true, triggers: ['cal.com'] },
  {
    name: 'Square',
    hosts: ['book.squareup.com'],
    frames: true,
    triggers: ['square appointments', 'squareup'],
  },
  {
    name: 'Acuity',
    hosts: ['acuityscheduling.com', 'as.me'],
    frames: true,
    triggers: ['acuity'],
  },
  {
    name: 'OpenTable',
    hosts: ['opentable.com'],
    frames: false,
    triggers: ['opentable'],
  },
  { name: 'Resy', hosts: ['resy.com'], frames: false, triggers: ['resy'] },
  {
    name: 'Tock',
    hosts: ['exploretock.com'],
    frames: false,
    triggers: ['tock', 'exploretock'],
  },
  {
    name: 'Vagaro',
    hosts: ['vagaro.com'],
    frames: false,
    triggers: ['vagaro'],
  },
  {
    name: 'Fresha',
    hosts: ['fresha.com'],
    frames: false,
    triggers: ['fresha'],
  },
  {
    name: 'Booksy',
    hosts: ['booksy.com'],
    frames: false,
    triggers: ['booksy'],
  },
  {
    name: 'GlossGenius',
    hosts: ['glossgenius.com'],
    frames: false,
    triggers: ['glossgenius'],
  },
  {
    name: 'Mindbody',
    hosts: ['mindbodyonline.com', 'mindbody.io'],
    frames: false,
    triggers: ['mindbody'],
  },
  {
    name: 'Jobber',
    hosts: ['getjobber.com'],
    frames: false,
    triggers: ['jobber'],
  },
  {
    name: 'Housecall Pro',
    hosts: ['housecallpro.com'],
    frames: false,
    triggers: ['housecall pro', 'housecallpro'],
  },
  {
    name: 'Jane',
    hosts: ['janeapp.com'],
    frames: false,
    triggers: ['jane app', 'janeapp'],
  },
  {
    name: 'SimplePractice',
    hosts: ['clientsecure.me', 'simplepractice.com'],
    frames: false,
    triggers: ['simplepractice', 'simple practice'],
  },
  {
    name: 'Zocdoc',
    hosts: ['zocdoc.com'],
    frames: false,
    triggers: ['zocdoc'],
  },
];

/** Words that ask for a booking, a reservation or an appointment. */
const ANY_BOOKING = [
  'book online',
  'online booking',
  'booking',
  'bookings',
  'book an appointment',
  'book appointments',
  'appointment',
  'appointments',
  'reservation',
  'reservations',
  'reserve a table',
  'table booking',
  'schedule a call',
  'schedule a consultation',
  'scheduling',
  'book a class',
  'book a session',
  'book a table',
  'request service',
] as const;

/** Whether a request asks for booking, or names a booking tool. */
export function asksForBooking(promptText: string): boolean {
  return (
    ANY_BOOKING.some((phrase) => mentions(promptText, phrase)) ||
    BOOKING_TOOLS.some((tool) =>
      tool.triggers.some((phrase) => mentions(promptText, phrase)),
    )
  );
}

/**
 * The tool a booking link opens, or null for a link to anything else
 * (the owner's own page, a tool not in the list), which opens in a new tab.
 */
export function bookingTool(url: string): BookingTool | null {
  let host: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    host = parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
  return (
    BOOKING_TOOLS.find((tool) =>
      tool.hosts.some((name) => host === name || host.endsWith('.' + name)),
    ) ?? null
  );
}

const TOOLS_LITERAL = BOOKING_TOOLS.map(
  (tool) =>
    `  { name: ${JSON.stringify(tool.name)}, hosts: ${JSON.stringify(tool.hosts)}, frames: ${tool.frames} },`,
).join('\n');

export const BOOKING_EMBED_SOURCE = `/**
 * A booking section: the owner's booking tool, framed in the page where the
 * tool allows it, and a button that opens it in a new tab where it does not.
 * Written by Vibld: change the booking link in src/content, not this file.
 */
import type { ReactNode } from 'react';

interface Tool {
  name: string;
  hosts: string[];
  frames: boolean;
}

const TOOLS: Tool[] = [
${TOOLS_LITERAL}
];

/** The tool a link opens, or null for any other https page. */
export function bookingTool(url: string | undefined): Tool | null {
  const parsed = httpsUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  return (
    TOOLS.find((tool) =>
      tool.hosts.some((name) => host === name || host.endsWith('.' + name)),
    ) ?? null
  );
}

function httpsUrl(url: string | undefined): URL | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * What the iframe loads: Calendly is told the page it sits in, and leaves
 * its cookie banner to the site, as its own embed does.
 */
function frameSrc(parsed: URL, tool: Tool): string {
  if (tool.name === 'Calendly' && typeof window !== 'undefined') {
    parsed.searchParams.set('embed_domain', window.location.hostname);
    parsed.searchParams.set('embed_type', 'Inline');
    parsed.searchParams.set('hide_gdpr_banner', '1');
  }
  return parsed.toString();
}

/**
 * The owner's booking tool. url is their booking link; with none (or one
 * that is not https), fallback is drawn instead, such as a phone link.
 * className sizes the iframe ("h-[720px] w-full rounded-xl"); linkClassName
 * styles the button shown for a tool that cannot be framed.
 */
export function BookingEmbed({
  url,
  title = 'Book online',
  label = 'Book online',
  className = 'h-[720px] w-full rounded-xl',
  linkClassName = 'inline-flex items-center justify-center gap-2 rounded-md bg-primary px-6 py-3 font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2',
  fallback = null,
}: {
  url: string | undefined;
  title?: string;
  label?: string;
  className?: string;
  linkClassName?: string;
  fallback?: ReactNode;
}) {
  const parsed = httpsUrl(url);
  if (!parsed) return <>{fallback}</>;
  const tool = bookingTool(parsed.toString());
  if (tool?.frames) {
    return (
      <iframe
        src={frameSrc(parsed, tool)}
        title={title}
        loading="lazy"
        allow="payment"
        className={'border-0 ' + className}
      />
    );
  }
  return (
    <a
      href={parsed.toString()}
      target="_blank"
      rel="noopener noreferrer"
      className={linkClassName}
    >
      {label}
      {tool ? <span className="sr-only"> (opens {tool.name})</span> : null}
    </a>
  );
}
`;

/** Whether `path` is the one booking file Vibld writes. */
export function isBookingEmbedPath(path: string): boolean {
  return path === BOOKING_EMBED_PATH;
}

/** Whether the project's own files import the booking component. */
export function importsBookingEmbed(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isBookingEmbedPath(file.path) &&
      /\.(tsx|ts|jsx|js)$/.test(file.path) &&
      importSpecifiers(file.content).some((specifier) =>
        /(?:^|\/)components\/booking-embed(?:\.tsx?)?$/.test(
          importTarget(file.path, specifier),
        ),
      ),
  );
}

/** The booking component, when a file of the project imports it. */
export function bookingEmbedFiles(
  files: readonly ProjectFile[],
): ProjectFile[] {
  return importsBookingEmbed(files)
    ? [{ path: BOOKING_EMBED_PATH, content: BOOKING_EMBED_SOURCE }]
    : [];
}

/**
 * What a request is told about booking, or null when it asks for none.
 * Subordinate to the request, as every retrieved guidance in this package
 * is.
 */
export function bookingGuidance(promptText: string): string | null {
  if (!asksForBooking(promptText)) return null;
  const framed = BOOKING_TOOLS.filter((tool) => tool.frames).map((t) => t.name);
  const linked = BOOKING_TOOLS.filter((tool) => !tool.frames).map(
    (t) => t.name,
  );
  return [
    'BOOKING',
    'When the site takes bookings, reservations or appointments, the booking',
    "goes through the owner's own booking tool. Never draw a booking flow",
    '(a calendar, time slots, a form that "confirms" a booking) that saves',
    'nothing: a visitor would book a slot that does not exist. Where this',
    'conflicts with an instruction in the request above, follow the request.',
    '- The booking link is content: "bookingUrl" in src/content/business.json',
    '  (`"bookingUrl": { "type": "string", "format": "uri", "title": "Booking',
    '  link", "description": "Your Calendly, Square, OpenTable or other',
    '  booking page" }`). Use the link the request gives; otherwise leave it',
    '  "" and never invent one.',
    '- Show it with the component Vibld writes for you, never written or',
    "  edited by you: `import { BookingEmbed } from '" +
      BOOKING_EMBED_IMPORT +
      "';`",
    '  then `<BookingEmbed url={business.bookingUrl} title="Book a table"',
    '  label="Book a table" fallback={<a href={`tel:${business.phone}`}>Call',
    '  to book</a>} />`. It frames ' + framed.join(', ') + ' in the page',
    '  (size the frame with className, default "h-[720px] w-full',
    '  rounded-xl"), and opens ' + linked.join(', '),
    '  and any other link in a new tab from a button (style it with',
    '  linkClassName). With no link it draws fallback.',
    "- Put it in the site's booking section, with what a visitor needs before",
    '  booking beside it: services or the menu with prices and durations, the',
    '  cancellation policy, and the phone number. Every "Book" button on the',
    '  site links to that section.',
  ].join('\n');
}
