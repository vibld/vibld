import type { ProjectFile } from '@vibld/core';

import { importSpecifiers, importTarget, mentions } from './backdrops.ts';

/**
 * Local SEO for a service business's site, and the rule that keeps health
 * sites free of health data (D300, D303).
 *
 * A restaurant, salon, plumber or clinic is found through search and maps,
 * which read the business's name, address, phone, hours and kind from
 * schema.org `LocalBusiness` data, and a visitor on a phone wants to tap to
 * call and to see where it is. The facts live in one content file,
 * src/content/business.json, which the owner edits in the Content tab
 * (D218): the footer, the contact section, the structured data and the map
 * all read it, so a change of hours is one edit and no build.
 *
 * The structured data and the map are the parts a model gets wrong from
 * memory (a property schema.org does not have, an embed URL that needs an
 * API key), so they are a file Vibld writes, `LOCAL_BUSINESS_SOURCE`, on the
 * terms of the Markdown file (D241). The map is Google's keyless embed,
 * `https://www.google.com/maps?q=<address>&output=embed`, which redirects to
 * `/maps/embed` and loads in a framed page (checked 2026-10-27 from
 * Chromium); the directions link is Google's documented Maps URL,
 * `https://www.google.com/maps/search/?api=1&query=`.
 *
 * Health sites (D303): a clinic, dental or therapy site built on a Free or
 * Pro Supabase project would hold health information with no BAA in place
 * (Supabase signs one only on Team with its HIPAA add-on), so the guidance
 * forbids collecting it, whatever the request says.
 */

/** Where the component goes, and what a project imports it as. */
export const LOCAL_BUSINESS_PATH = 'src/components/local-business.tsx';
export const LOCAL_BUSINESS_IMPORT = '@/components/local-business';

/** Words that name a business that serves people at a place or in an area. */
const LOCAL_BUSINESS_WORDS = [
  'local business',
  'restaurant',
  'cafe',
  'café',
  'coffee shop',
  'bakery',
  'bistro',
  'pizzeria',
  'diner',
  'food truck',
  'brewery',
  'wine bar',
  'cocktail bar',
  'salon',
  'hair salon',
  'nail salon',
  'barber',
  'barbershop',
  'spa',
  'day spa',
  'med spa',
  'tattoo',
  'plumber',
  'plumbing',
  'hvac',
  'electrician',
  'roofer',
  'roofing',
  'landscaping',
  'landscaper',
  'lawn care',
  'cleaning service',
  'house cleaning',
  'cleaners',
  'handyman',
  'locksmith',
  'pest control',
  'auto repair',
  'mechanic',
  'car wash',
  'florist',
  'pet grooming',
  'groomer',
  'veterinarian',
  'vet clinic',
  'gym',
  'fitness studio',
  'yoga studio',
  'pilates',
  'martial arts',
  'dojo',
  'dance studio',
  'daycare',
  'law firm',
  'accountant',
] as const;

/** Words that name a practice that would be handed health information. */
const HEALTH_WORDS = [
  'clinic',
  'medical',
  'doctor',
  'physician',
  'dentist',
  'dental',
  'orthodontist',
  'chiropractor',
  'chiropractic',
  'physical therapy',
  'physiotherapy',
  'physiotherapist',
  'therapist',
  'therapy practice',
  'counseling',
  'counselor',
  'psychologist',
  'psychiatrist',
  'mental health',
  'med spa',
  'optometrist',
  'pediatrician',
  'dermatologist',
  'acupuncture',
  'massage therapist',
  'urgent care',
  'telehealth',
  'patient',
  'patients',
] as const;

/** Whether a request is for a local service business's site. */
export function asksForLocalBusiness(promptText: string): boolean {
  return (
    LOCAL_BUSINESS_WORDS.some((phrase) => mentions(promptText, phrase)) ||
    asksForHealthSite(promptText)
  );
}

/** Whether a request is for a health practice's site (D303). */
export function asksForHealthSite(promptText: string): boolean {
  return HEALTH_WORDS.some((phrase) => mentions(promptText, phrase));
}

export const LOCAL_BUSINESS_SOURCE = `/**
 * A local business's facts as search engines read them, and the map,
 * call and directions links, all from src/content/business.json.
 * Written by Vibld: change the facts in src/content, not this file.
 */

export interface BusinessHours {
  /** "Monday" to "Sunday". */
  days: string[];
  /** 24-hour "HH:MM". */
  opens: string;
  closes: string;
}

export interface Business {
  name: string;
  /** The schema.org type: "Restaurant", "HairSalon", "Plumber", ... */
  type?: string;
  description?: string;
  phone?: string;
  email?: string;
  image?: string;
  priceRange?: string;
  street?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  hours?: BusinessHours[];
  /** Towns or areas served, for a business that goes to its customers. */
  serviceArea?: string[];
  bookingUrl?: string;
  menuUrl?: string;
  reviewUrl?: string;
  /** The business's profiles elsewhere: Instagram, Facebook, Yelp. */
  profiles?: string[];
}

const DAY_ORDER = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const TYPE = /^[A-Z][A-Za-z]+$/;

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function https(value: string | undefined): string | undefined {
  const url = text(value);
  if (!url) return undefined;
  try {
    return new URL(url).protocol === 'https:' ? url : undefined;
  } catch {
    return undefined;
  }
}

/** The address on one line, or "" when none is given. */
export function addressLine(business: Business): string {
  return [
    business.street,
    business.city,
    [business.region, business.postalCode].filter(text).join(' '),
    business.country,
  ]
    .map(text)
    .filter(Boolean)
    .join(', ');
}

/** A tel: link for the phone number, digits and a leading + only. */
export function telHref(phone: string | undefined): string | undefined {
  const digits = (phone ?? '').replace(/[^\\d+]/g, '').replace(/(?!^)\\+/g, '');
  return digits.replace('+', '').length >= 3 ? 'tel:' + digits : undefined;
}

/** Google Maps directions to the business, or undefined with no address. */
export function directionsHref(business: Business): string | undefined {
  const query = [business.name, addressLine(business)].filter(text).join(', ');
  return addressLine(business)
    ? 'https://www.google.com/maps/search/?api=1&query=' +
        encodeURIComponent(query)
    : undefined;
}

function time12(value: string): string {
  const match = /^(\\d{1,2}):(\\d{2})$/.exec(value.trim());
  if (!match) return value;
  const hour = Number(match[1]) % 24;
  const suffix = hour < 12 ? 'AM' : 'PM';
  return String(hour % 12 || 12) + ':' + match[2] + ' ' + suffix;
}

/**
 * Opening hours as rows to draw, a day or a run of days each:
 * { days: "Monday to Friday", hours: "9:00 AM to 5:00 PM" }. Days with no
 * hours are listed as "Closed".
 */
export function openingRows(
  business: Business,
): { days: string; hours: string }[] {
  const byDay = DAY_ORDER.map((day) => {
    // Every interval for the day, in order: split hours (lunch and
    // dinner) show both, as the structured data does.
    const entries = (business.hours ?? [])
      .filter((h) => h.days.includes(day))
      .sort((a, b) => a.opens.localeCompare(b.opens));
    return entries.length
      ? entries
          .map((entry) => time12(entry.opens) + ' to ' + time12(entry.closes))
          .join(', ')
      : 'Closed';
  });
  const rows: { days: string; hours: string }[] = [];
  let start = 0;
  for (let i = 1; i <= DAY_ORDER.length; i++) {
    if (i < DAY_ORDER.length && byDay[i] === byDay[start]) continue;
    const first = DAY_ORDER[start]!;
    const last = DAY_ORDER[i - 1]!;
    rows.push({
      days: first === last ? first : first + ' to ' + last,
      hours: byDay[start]!,
    });
    start = i;
  }
  return business.hours?.length ? rows : [];
}

/** The schema.org data for the business. */
export function businessData(
  business: Business,
  pageUrl?: string,
): Record<string, unknown> {
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type':
      business.type && TYPE.test(business.type) ? business.type : 'LocalBusiness',
    name: business.name,
  };
  const url = pageUrl ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
  if (url) data.url = url;
  if (text(business.description)) data.description = text(business.description);
  if (text(business.phone)) data.telephone = text(business.phone);
  if (text(business.email)) data.email = text(business.email);
  if (text(business.image)) data.image = text(business.image);
  if (text(business.priceRange)) data.priceRange = text(business.priceRange);
  if (addressLine(business)) {
    data.address = {
      '@type': 'PostalAddress',
      streetAddress: text(business.street),
      addressLocality: text(business.city),
      addressRegion: text(business.region),
      postalCode: text(business.postalCode),
      addressCountry: text(business.country),
    };
  }
  if (
    typeof business.latitude === 'number' &&
    typeof business.longitude === 'number'
  ) {
    data.geo = {
      '@type': 'GeoCoordinates',
      latitude: business.latitude,
      longitude: business.longitude,
    };
  }
  if (business.hours?.length) {
    data.openingHoursSpecification = business.hours.map((h) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: h.days.filter((day) => DAY_ORDER.includes(day)),
      opens: h.opens,
      closes: h.closes,
    }));
  }
  if (business.serviceArea?.length) {
    data.areaServed = business.serviceArea.filter(text);
  }
  const menu = https(business.menuUrl);
  if (menu) data.hasMenu = menu;
  const booking = https(business.bookingUrl);
  if (booking) {
    data.potentialAction = {
      '@type': 'ReserveAction',
      target: booking,
    };
  }
  const profiles = (business.profiles ?? []).map(https).filter(Boolean);
  if (profiles.length) data.sameAs = profiles;
  return data;
}

/**
 * The business's structured data, as a JSON-LD script. Draw it once, in
 * the layout every page shares.
 */
export function BusinessJsonLd({
  business,
  pageUrl,
}: {
  business: Business;
  pageUrl?: string;
}) {
  return (
    <script type="application/ld+json">
      {JSON.stringify(businessData(business, pageUrl)).replace(/</g, '\\\\u003c')}
    </script>
  );
}

/**
 * A map of the address, from Google's keyless embed. Draws nothing when
 * the business has no address.
 */
export function BusinessMap({
  business,
  className = 'h-80 w-full rounded-xl',
}: {
  business: Business;
  className?: string;
}) {
  const line = addressLine(business);
  if (!line) return null;
  const query = [business.name, line].filter(text).join(', ');
  return (
    <iframe
      src={
        'https://www.google.com/maps?q=' +
        encodeURIComponent(query) +
        '&output=embed'
      }
      title={'Map: ' + line}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
      className={'border-0 ' + className}
    />
  );
}

/** The link to leave a review, when the owner has given one. */
export function reviewHref(business: Business): string | undefined {
  return https(business.reviewUrl);
}
`;

/** Whether `path` is the one local business file Vibld writes. */
export function isLocalBusinessPath(path: string): boolean {
  return path === LOCAL_BUSINESS_PATH;
}

/** Whether the project's own files import the local business component. */
export function importsLocalBusiness(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isLocalBusinessPath(file.path) &&
      /\.(tsx|ts|jsx|js)$/.test(file.path) &&
      importSpecifiers(file.content).some((specifier) =>
        /(?:^|\/)components\/local-business(?:\.tsx?)?$/.test(
          importTarget(file.path, specifier),
        ),
      ),
  );
}

/** The local business component, when a file of the project imports it. */
export function localBusinessFiles(
  files: readonly ProjectFile[],
): ProjectFile[] {
  return importsLocalBusiness(files)
    ? [{ path: LOCAL_BUSINESS_PATH, content: LOCAL_BUSINESS_SOURCE }]
    : [];
}

/** The content file's schema, as the guidance gives it to the model. */
export const BUSINESS_SCHEMA = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', title: 'Business name' },
    type: {
      type: 'string',
      title: 'Kind of business',
      description: 'The schema.org type, such as Restaurant or HairSalon',
    },
    description: { type: 'string', format: 'textarea', title: 'Description' },
    phone: { type: 'string', title: 'Phone' },
    email: { type: 'string', title: 'Email' },
    image: { type: 'string', format: 'image', title: 'Photo' },
    priceRange: { type: 'string', title: 'Price range', maxLength: 10 },
    street: { type: 'string', title: 'Street address' },
    city: { type: 'string', title: 'City' },
    region: { type: 'string', title: 'State' },
    postalCode: { type: 'string', title: 'ZIP code' },
    country: { type: 'string', title: 'Country' },
    hours: {
      type: 'array',
      title: 'Opening hours',
      items: {
        type: 'object',
        required: ['days', 'opens', 'closes'],
        properties: {
          days: {
            type: 'array',
            title: 'Days',
            items: {
              type: 'string',
              enum: [
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
                'Saturday',
                'Sunday',
              ],
            },
          },
          opens: { type: 'string', title: 'Opens (24-hour, 09:00)' },
          closes: { type: 'string', title: 'Closes (24-hour, 17:30)' },
        },
      },
    },
    serviceArea: {
      type: 'array',
      title: 'Areas served',
      items: { type: 'string' },
    },
    bookingUrl: { type: 'string', format: 'uri', title: 'Booking link' },
    reviewUrl: {
      type: 'string',
      format: 'uri',
      title: 'Google review link',
      description: 'From your Google Business Profile: "Ask for reviews"',
    },
    profiles: {
      type: 'array',
      title: 'Profiles (Instagram, Facebook, Yelp)',
      items: { type: 'string', format: 'uri' },
    },
  },
} as const;

/**
 * What a request is told about a local business's site, or null when it
 * is for none. Subordinate to the request, as every retrieved guidance in
 * this package is, except the health rule (D303), which holds over it.
 */
export function localBusinessGuidance(promptText: string): string | null {
  if (!asksForLocalBusiness(promptText)) return null;
  const parts = [
    'LOCAL BUSINESS',
    'This is a business people find through search and maps and reach by',
    'phone. Where this conflicts with an instruction in the request above,',
    'follow the request.',
    '- Its facts are one content file the owner edits in the Content tab,',
    '  src/content/business.json (hours in 24-hour "09:00"; serviceArea for',
    '  a business that goes to its customers), and beside it',
    '  src/content/business.schema.json, exactly:',
    '  ' + JSON.stringify(BUSINESS_SCHEMA),
    '  Use the facts the request gives. Invent none of phone, address,',
    '  bookingUrl, reviewUrl or profiles: leave a string "" and a list []',
    '  when the request has none. Name, description and hours may be',
    '  written for the business, since the owner will correct them.',
    '- "type" is the most specific schema.org type: Restaurant,',
    '  CafeOrCoffeeShop, Bakery, BarOrPub, FoodEstablishment (a food truck),',
    '  HairSalon (salon or barber), NailSalon, BeautySalon, DaySpa,',
    '  TattooParlor, Plumber, HVACBusiness, Electrician, RoofingContractor,',
    '  Locksmith, GeneralContractor, AutoRepair, Florist, VeterinaryCare,',
    '  ExerciseGym (gym, yoga or pilates studio), Dentist, MedicalClinic,',
    '  Physiotherapy, LegalService, AccountingService; otherwise',
    '  LocalBusiness.',
    '- Every page reads the file, never a copy of its values: `import',
    "  business from '@/content/business.json';`. With it, the component",
    '  Vibld writes for you, never written or edited by you: `import {',
    '  BusinessJsonLd, BusinessMap, openingRows, telHref, directionsHref,',
    "  reviewHref, addressLine } from '" + LOCAL_BUSINESS_IMPORT + "';`.",
    '  Draw <BusinessJsonLd business={business} /> once, in the layout every',
    '  page shares.',
    '- The phone number is a tap-to-call link everywhere it appears',
    '  (href={telHref(business.phone)}), in the header on a phone and in the',
    '  footer. The footer and the contact section show the address with a',
    '  "Get directions" link (directionsHref(business)), the hours from',
    '  openingRows(business) ({ days, hours } rows, closed days included),',
    '  and <BusinessMap business={business} className="h-80 w-full',
    '  rounded-xl" />. Show a "Leave us a review" link only when',
    '  reviewHref(business) gives one. Each of these draws nothing when its',
    '  fact is empty, so the page must still read well without them.',
  ];
  if (asksForHealthSite(promptText)) {
    parts.push(
      '',
      'HEALTH INFORMATION',
      'This rule holds even where the request asks otherwise. The site',
      'collects no health information: no intake or new-patient forms, no',
      'symptoms, conditions, medications, insurance details or reason for',
      'the visit, in a form, a table or a function. Appointments go through',
      "the practice's own booking tool (Jane, SimplePractice, Zocdoc or",
      'another it names) as bookingUrl, or a "Request a call back" form that',
      'asks only name, phone, email and preferred time, with the line "Please',
      'do not include health information." Where the request asks for an',
      'intake form, link to the booking tool instead and say there that',
      'intake happens in it.',
    );
  }
  return parts.join('\n');
}
