import type { ProjectFile } from '@vibld/core';

import { importSpecifiers, importTarget, mentions } from './backdrops.ts';
import { BOOKING_TOOLS, asksForBooking } from './booking.ts';
import { asksForHealthSite } from './local-business.ts';

/**
 * Native booking on the owner's own Supabase project (D300, after the
 * embeds): a visitor picks a service, a person, a day and an open time,
 * and the booking is a row in the owner's database, with a confirmation
 * email to the visitor and the business.
 *
 * What a model cannot be trusted to write is the part that makes a slot
 * real: open times computed from hours, time off, buffers and the bookings
 * already made, in the business's time zone, and no two bookings for one
 * person at once even when two visitors press Book together. So Vibld
 * writes all of it, on the terms of the Markdown file (D241), when a page
 * imports the booking component:
 * - `BOOKING_SOURCE` at `BOOKING_PATH`, the visitor's flow and the cancel
 *   page, through @supabase/supabase-js with the project's browser keys;
 * - `BOOKING_MIGRATION`, the tables and the functions the page calls
 *   (`booking_slots`, `booking_create`, `booking_lookup`,
 *   `booking_cancel`, and `booking_claim_notice` and `booking_notice_sent`
 *   for the email function), every table under row level security and
 *   bookings reachable only through those functions;
 * - `BOOKING_NOTIFY_SOURCE` at `BOOKING_NOTIFY_PATH`, the Edge Function
 *   that emails through Resend with the owner's key, once per booking.
 * The model writes the business's own services, staff and hours as a
 * migration of its own (`bookingNativeGuidance`).
 *
 * Not for a health site: D303 keeps appointments there in the practice's
 * own booking tool, so the guidance is the embed's.
 */

/** Where the booking component goes, and what a project imports it as. */
export const BOOKING_PATH = 'src/components/booking.tsx';
export const BOOKING_IMPORT = '@/components/booking';

/** Where the email function goes. */
export const BOOKING_NOTIFY_PATH = 'supabase/functions/booking-notify/index.ts';

/** The migration Vibld writes: any version, then this name. */
const BOOKING_MIGRATION_FILE =
  /^supabase\/migrations\/(\d{1,20})_vibld_booking\.sql$/;

/**
 * The second migration Vibld writes (D320): a limit on how often one email
 * can book. A new file rather than a change to the first, which projects
 * have already run.
 */
const LIMITS_MIGRATION_FILE =
  /^supabase\/migrations\/(\d{1,20})_vibld_booking_limits\.sql$/;

/** The migration the model writes with the business's data. */
const DATA_MIGRATION_FILE =
  /^supabase\/migrations\/(\d{1,20})_booking_data\.sql$/;

const ANY_MIGRATION_FILE = /^supabase\/migrations\/(\d{1,20})_[^/]+\.sql$/;

/** The version of the migration in a project with no migrations to follow. */
const FIRST_VERSION = 20261027000000n;

/**
 * Phrases that ask for bookings the site takes itself rather than through
 * a booking tool the owner already has.
 */
const NATIVE_PHRASES = [
  'supabase',
  'booking system',
  'reservation system',
  'appointment system',
  'scheduling system',
  'built-in booking',
  'built in booking',
  'native booking',
  'own booking',
  'our own booking',
  'booking database',
  'store bookings',
  'save bookings',
  'saves bookings',
  'manage bookings',
  'real availability',
  'live availability',
  'without calendly',
] as const;

/**
 * Whether a request asks for bookings the site takes itself: a booking
 * request that names no booking tool and asks for a system of its own, on
 * any site but a health one (D303).
 */
export function asksForNativeBooking(promptText: string): boolean {
  return (
    asksForBooking(promptText) &&
    !asksForHealthSite(promptText) &&
    !BOOKING_TOOLS.some((tool) =>
      tool.triggers.some((phrase) => mentions(promptText, phrase)),
    ) &&
    NATIVE_PHRASES.some((phrase) => mentions(promptText, phrase))
  );
}

/**
 * The tables, the open-times logic and the functions the booking page
 * calls, as one migration. Never change this text once it has shipped: a
 * project that has run it keeps its version, and a change is a new
 * migration with a name of its own.
 */
export const BOOKING_MIGRATION = String.raw`-- Online booking: services, staff, opening hours and bookings, with open
-- slots computed in the database and no two bookings for one person at
-- once. Written by Vibld. Change the services, staff and hours in the
-- Supabase table editor; a change to the tables themselves is a new
-- migration.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- One row: the business's time zone and how far ahead visitors may book.
create table public.booking_settings (
  id boolean primary key default true check (id),
  time_zone text not null default 'America/New_York',
  slot_minutes integer not null default 15 check (slot_minutes between 5 and 240),
  min_notice_minutes integer not null default 120 check (min_notice_minutes >= 0),
  max_days_ahead integer not null default 60 check (max_days_ahead between 1 and 365)
);
alter table public.booking_settings enable row level security;
create policy "Anyone can read the booking settings"
  on public.booking_settings for select using (true);
insert into public.booking_settings default values;

create table public.booking_services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  description text not null default '',
  duration_minutes integer not null check (duration_minutes between 5 and 720),
  buffer_minutes integer not null default 0 check (buffer_minutes between 0 and 240),
  price_cents integer check (price_cents >= 0),
  active boolean not null default true,
  sort integer not null default 0
);
alter table public.booking_services enable row level security;
create policy "Anyone can read active services"
  on public.booking_services for select using (active);

create table public.booking_staff (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  bio text not null default '',
  photo text not null default '',
  active boolean not null default true,
  sort integer not null default 0
);
alter table public.booking_staff enable row level security;
create policy "Anyone can read active staff"
  on public.booking_staff for select using (active);

-- Who offers which service. A service with no rows here is offered by
-- every active staff member.
create table public.booking_staff_services (
  staff_id uuid not null references public.booking_staff (id) on delete cascade,
  service_id uuid not null references public.booking_services (id) on delete cascade,
  primary key (staff_id, service_id)
);
alter table public.booking_staff_services enable row level security;
create policy "Anyone can read who offers what"
  on public.booking_staff_services for select using (true);

-- Weekly hours, weekday 0 (Sunday) to 6 (Saturday), in the business's
-- time zone. A row with no staff_id is everyone's hours; a staff member
-- with rows of their own works those instead.
create table public.booking_hours (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid references public.booking_staff (id) on delete cascade,
  weekday integer not null check (weekday between 0 and 6),
  opens time not null,
  closes time not null,
  check (closes > opens)
);
alter table public.booking_hours enable row level security;
create policy "Anyone can read the hours"
  on public.booking_hours for select using (true);

-- Holidays and time off. No staff_id closes the whole business.
create table public.booking_time_off (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid references public.booking_staff (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text not null default '',
  check (ends_at > starts_at)
);
alter table public.booking_time_off enable row level security;

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.booking_services (id),
  staff_id uuid not null references public.booking_staff (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- The end plus the service's buffer: the staff member is busy until then.
  busy_until timestamptz not null,
  customer_name text not null check (length(customer_name) between 1 and 120),
  customer_email text not null check (customer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(customer_email) <= 254),
  customer_phone text not null default '' check (length(customer_phone) <= 40),
  note text not null default '' check (length(note) <= 1000),
  status text not null default 'confirmed' check (status in ('confirmed', 'canceled')),
  cancel_token uuid not null default gen_random_uuid(),
  -- The emails Resend has taken for it ('created:customer', 'canceled:owner')
  -- and how long a call sending them holds it (booking_claim_notice).
  notices_sent text[] not null default '{}',
  notice_held_until timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and busy_until >= ends_at),
  constraint bookings_no_overlap exclude using gist (
    staff_id with =,
    tstzrange(starts_at, busy_until) with &&
  ) where (status = 'confirmed')
);
alter table public.bookings enable row level security;
-- No policies: visitors reach bookings only through the functions below,
-- and the owner through the dashboard.
create index bookings_starts_at on public.bookings (starts_at);

-- The open start times for a service on a day (in the business's time
-- zone), each with the staff member who would take it: the one asked
-- for, or the first one free.
create function public.booking_slots(
  p_service uuid,
  p_day date,
  p_staff uuid default null
)
returns table (starts_at timestamptz, staff_id uuid, staff_name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with settings as (
    select time_zone, slot_minutes, min_notice_minutes, max_days_ahead
    from booking_settings where id
  ),
  service as (
    select id, duration_minutes, buffer_minutes
    from booking_services where id = p_service and active
  ),
  staff as (
    select s.id, s.name, s.sort
    from booking_staff s, service v
    where s.active
      and (p_staff is null or s.id = p_staff)
      and (
        not exists (select 1 from booking_staff_services x where x.service_id = v.id)
        or exists (
          select 1 from booking_staff_services x
          where x.service_id = v.id and x.staff_id = s.id
        )
      )
  ),
  hours as (
    select st.id as staff_id, h.opens, h.closes
    from staff st
    join booking_hours h
      on h.weekday = extract(dow from p_day)::int
     and (
       h.staff_id = st.id
       or (h.staff_id is null
           and not exists (select 1 from booking_hours o where o.staff_id = st.id))
     )
  ),
  -- Starts on the local clock; the end and the buffer are elapsed minutes
  -- after the start, as booking_create stores them, so a service across a
  -- daylight saving change is checked for the time it really takes.
  starts as (
    select h.staff_id,
      ((p_day + h.opens) + make_interval(mins => n * se.slot_minutes)) at time zone se.time_zone as starts_at,
      (p_day + h.closes) at time zone se.time_zone as closes_at
    from hours h, settings se,
      generate_series(0, (24 * 60) / se.slot_minutes) as n
    where (p_day + h.opens) + make_interval(mins => n * se.slot_minutes) < p_day + h.closes
  ),
  candidates as (
    select x.staff_id, x.starts_at,
      x.starts_at + make_interval(mins => v.duration_minutes) as ends_at,
      x.starts_at + make_interval(mins => v.duration_minutes + v.buffer_minutes) as busy_until,
      x.closes_at
    from starts x, service v
    where x.starts_at + make_interval(mins => v.duration_minutes) <= x.closes_at
  ),
  free as (
    select c.*
    from candidates c, settings se
    where c.starts_at >= now() + make_interval(mins => se.min_notice_minutes)
      and c.starts_at < now() + make_interval(days => se.max_days_ahead)
      and not exists (
        select 1 from bookings b
        where b.staff_id = c.staff_id and b.status = 'confirmed'
          and tstzrange(b.starts_at, b.busy_until) && tstzrange(c.starts_at, c.busy_until)
      )
      and not exists (
        select 1 from booking_time_off t
        where (t.staff_id = c.staff_id or t.staff_id is null)
          and tstzrange(t.starts_at, t.ends_at) && tstzrange(c.starts_at, c.ends_at)
      )
  )
  select distinct on (f.starts_at) f.starts_at, f.staff_id, st.name
  from free f join staff st on st.id = f.staff_id
  order by f.starts_at, st.sort, st.name;
$$;

-- Books a slot booking_slots offered, or raises: 'slot_taken' when it has
-- gone, 'invalid' when the request is not one it would offer, 'too_many'
-- when the email already holds ten upcoming bookings.
create function public.booking_create(
  p_service uuid,
  p_starts_at timestamptz,
  p_name text,
  p_email text,
  p_phone text default '',
  p_note text default '',
  p_staff uuid default null
)
returns table (id uuid, cancel_token uuid, starts_at timestamptz, ends_at timestamptz, staff_name text, service_name text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_zone text;
  v_slot record;
  v_service booking_services%rowtype;
  v_id uuid;
  v_token uuid;
begin
  select time_zone into v_zone from booking_settings where booking_settings.id;
  select * into v_service from booking_services s where s.id = p_service and s.active;
  if not found then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  if (select count(*) from bookings b
      where lower(b.customer_email) = lower(trim(p_email))
        and b.status = 'confirmed' and b.starts_at > now()) >= 10 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  select * into v_slot
  from booking_slots(p_service, (p_starts_at at time zone v_zone)::date, p_staff) s
  where s.starts_at = p_starts_at
  limit 1;
  if not found then
    if exists (
      select 1 from bookings b
      where b.status = 'confirmed' and b.starts_at = p_starts_at
        and (p_staff is null or b.staff_id = p_staff)
    ) then
      raise exception 'slot_taken' using errcode = 'P0001';
    end if;
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  begin
    insert into bookings (
      service_id, staff_id, starts_at, ends_at, busy_until,
      customer_name, customer_email, customer_phone, note
    ) values (
      p_service, v_slot.staff_id, p_starts_at,
      p_starts_at + make_interval(mins => v_service.duration_minutes),
      p_starts_at + make_interval(mins => v_service.duration_minutes + v_service.buffer_minutes),
      trim(p_name), trim(p_email), trim(coalesce(p_phone, '')), trim(coalesce(p_note, ''))
    )
    returning bookings.id, bookings.cancel_token into v_id, v_token;
  exception when exclusion_violation then
    raise exception 'slot_taken' using errcode = 'P0001';
  end;
  return query
    select v_id, v_token, p_starts_at,
      p_starts_at + make_interval(mins => v_service.duration_minutes),
      v_slot.staff_name, v_service.name;
end;
$$;

-- A booking as its cancel link shows it, or no row for a wrong token.
create function public.booking_lookup(p_id uuid, p_token uuid)
returns table (starts_at timestamptz, ends_at timestamptz, status text, service_name text, staff_name text, time_zone text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select b.starts_at, b.ends_at, b.status, s.name, st.name,
    (select time_zone from booking_settings where id)
  from bookings b
  join booking_services s on s.id = b.service_id
  join booking_staff st on st.id = b.staff_id
  where b.id = p_id and b.cancel_token = p_token;
$$;

-- Cancels an upcoming booking from its cancel link. True when it did.
create function public.booking_cancel(p_id uuid, p_token uuid)
returns boolean
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  with done as (
    update bookings set status = 'canceled'
    where id = p_id and cancel_token = p_token
      and status = 'confirmed' and starts_at > now()
    returning 1
  )
  select exists (select 1 from done);
$$;

-- For the email function: a booking's details and the emails already sent
-- for it, held for two minutes so that a second call at the same moment
-- (held = true) sends nothing. booking_notice_sent records each email
-- Resend took and lets the hold go; a hold never let go (the function
-- failed partway) runs out, so a later call sends what is left.
create function public.booking_claim_notice(p_id uuid, p_token uuid, p_event text)
returns table (
  customer_name text, customer_email text, customer_phone text, note text,
  starts_at timestamptz, ends_at timestamptz, status text,
  service_name text, staff_name text, time_zone text,
  sent text[], held boolean
)
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  with claimed as (
    update bookings b set notice_held_until = now() + interval '2 minutes'
    where b.id = p_id and b.cancel_token = p_token
      and (p_event = 'created' or (p_event = 'canceled' and b.status = 'canceled'))
      and (b.notice_held_until is null or b.notice_held_until < now())
    returning b.id
  )
  select c.customer_name, c.customer_email, c.customer_phone, c.note,
    c.starts_at, c.ends_at, c.status, s.name, st.name,
    (select time_zone from booking_settings where id),
    c.notices_sent, not exists (select 1 from claimed)
  from bookings c
  join booking_services s on s.id = c.service_id
  join booking_staff st on st.id = c.staff_id
  where c.id = p_id and c.cancel_token = p_token
    and (p_event = 'created' or (p_event = 'canceled' and c.status = 'canceled'));
$$;

-- For the email function, after sending: the emails Resend took, and the
-- hold let go.
create function public.booking_notice_sent(p_id uuid, p_token uuid, p_sent text[])
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  update bookings b set
    notices_sent = array(
      select distinct k from unnest(b.notices_sent || p_sent) k
      where k in ('created:customer', 'created:owner', 'canceled:customer', 'canceled:owner')
      order by k
    ),
    notice_held_until = null
  where b.id = p_id and b.cancel_token = p_token;
$$;

revoke all on function public.booking_slots(uuid, date, uuid) from public;
revoke all on function public.booking_create(uuid, timestamptz, text, text, text, text, uuid) from public;
revoke all on function public.booking_lookup(uuid, uuid) from public;
revoke all on function public.booking_cancel(uuid, uuid) from public;
revoke all on function public.booking_claim_notice(uuid, uuid, text) from public;
revoke all on function public.booking_notice_sent(uuid, uuid, text[]) from public;
grant execute on function public.booking_slots(uuid, date, uuid) to anon, authenticated;
grant execute on function public.booking_create(uuid, timestamptz, text, text, text, text, uuid) to anon, authenticated;
grant execute on function public.booking_lookup(uuid, uuid) to anon, authenticated;
grant execute on function public.booking_cancel(uuid, uuid) to anon, authenticated;
grant execute on function public.booking_claim_notice(uuid, uuid, text) to anon, authenticated;
grant execute on function public.booking_notice_sent(uuid, uuid, text[]) to anon, authenticated;
`;

/**
 * The email function: the page calls it with a booking's id and token
 * after booking or canceling, and it sends the confirmation (or the
 * cancellation) to the visitor and the business once, through Resend with
 * the owner's key. `booking_claim_notice` holds the booking while one call
 * sends, and `booking_notice_sent` records each email Resend took, so an
 * email that failed is sent by a later call and one that went out is not
 * sent again (Resend's idempotency key covers a hold that ran out). Plain
 * text only, so a name or note a visitor typed is never markup.
 */
/**
 * How many bookings one email can make in a day, canceled ones included
 * (D320). The first migration caps an email's upcoming bookings at 10, but
 * a cancel frees a place, and each booking and each cancel emails the
 * address given: without this, anyone with the site's public key could
 * book and cancel in a loop to mail any address from the owner's domain.
 */
export const BOOKINGS_PER_EMAIL_PER_DAY = 4;

export const BOOKING_LIMITS_MIGRATION = String.raw`-- A limit on how often one email can book, canceled bookings included, so
-- the booking and cancel emails cannot be sent to an address in a loop.
-- Written by Vibld: do not edit this file; a change is a new migration.

create or replace function public.booking_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtext(lower(trim(new.customer_email))));
  if (select count(*) from bookings b
      where lower(b.customer_email) = lower(trim(new.customer_email))
        and b.created_at > now() - interval '1 day') >= ${BOOKINGS_PER_EMAIL_PER_DAY} then
    raise exception 'too_often' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.booking_rate_limit() from public;

create index if not exists bookings_email_created
  on public.bookings (lower(customer_email), created_at);

drop trigger if exists bookings_rate_limit on public.bookings;
create trigger bookings_rate_limit
  before insert on public.bookings
  for each row execute function public.booking_rate_limit();
`;

export const BOOKING_NOTIFY_SOURCE = String.raw`// Emails a booking's confirmation, or its cancellation, to the visitor and
// the business, once per booking, through Resend. Written by Vibld: do not
// edit this file.
//
// Secrets (supabase/functions/.env.example): RESEND_API_KEY,
// BOOKING_FROM_EMAIL (an address on a domain verified in Resend, such as
// "Studio Name <bookings@example.com>"), BOOKING_OWNER_EMAIL (where new
// bookings go) and BOOKING_SITE_URL (the site's address, for the cancel
// link). Without RESEND_API_KEY and BOOKING_FROM_EMAIL it sends nothing.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Notice {
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  note: string;
  starts_at: string;
  ends_at: string;
  status: string;
  service_name: string;
  staff_name: string;
  time_zone: string;
  sent: string[];
  held: boolean;
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

/** The project's browser key, to call the database as a visitor would. */
function publicKey(): string | undefined {
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (anon) return anon;
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}');
    const first = Object.values(keys)[0];
    return typeof first === 'string' ? first : undefined;
  } catch {
    return undefined;
  }
}

/** Calls a database function as a visitor would, or null when it fails. */
async function rpc(name: string, body: unknown): Promise<unknown> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = publicKey();
  if (!url || !key) return null;
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
  };
  // A legacy anon key is a JWT and goes in Authorization too; a
  // publishable key goes in apikey alone.
  if (key.startsWith('ey')) headers.Authorization = 'Bearer ' + key;
  const response = await fetch(url + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    console.error(name + ' failed', response.status);
    return null;
  }
  return response.status === 204 ? true : await response.json();
}

/** The booking's details and the emails already sent, or null. */
async function claim(
  id: string,
  token: string,
  event: string,
): Promise<Notice | null> {
  const rows = (await rpc('booking_claim_notice', {
    p_id: id,
    p_token: token,
    p_event: event,
  })) as Notice[] | null;
  return rows?.[0] ?? null;
}

function when(notice: Notice): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: notice.time_zone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(notice.starts_at));
}

/** One line, for a subject: no line breaks from anything typed. */
function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
}

async function send(
  key: string,
  once: string,
  from: string,
  to: string,
  subject: string,
  text: string,
  replyTo?: string,
): Promise<boolean> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      // The same email asked for twice within a day is sent once.
      'Idempotency-Key': once,
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: oneLine(subject),
      text,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });
  if (!response.ok) {
    console.error('Resend refused an email', response.status, await response.text());
  }
  return response.ok;
}

/** The site's address for the cancel link, or null when it is not known. */
function siteOf(request: Request): string | null {
  const configured = Deno.env.get('BOOKING_SITE_URL') ?? request.headers.get('origin');
  if (!configured) return null;
  try {
    const url = new URL(configured);
    return url.protocol === 'https:' || url.hostname === 'localhost' ? url.origin : null;
  } catch {
    return null;
  }
}

/** A path on the site, as the page gives it: "/booking/cancel". */
function pathOf(value: unknown): string {
  return typeof value === 'string' && /^\/[A-Za-z0-9/_-]{0,100}$/.test(value) && !value.startsWith('//')
    ? value
    : '/booking/cancel';
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (request.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
  let input: Record<string, unknown>;
  try {
    input = await request.json();
  } catch {
    return reply({ error: 'Send JSON.' }, 400);
  }
  const { id, token, event } = input;
  if (
    typeof id !== 'string' ||
    !UUID.test(id) ||
    typeof token !== 'string' ||
    !UUID.test(token) ||
    (event !== 'created' && event !== 'canceled')
  ) {
    return reply({ error: 'Not a booking.' }, 400);
  }
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('BOOKING_FROM_EMAIL');
  const owner = Deno.env.get('BOOKING_OWNER_EMAIL');
  if (!key || !from) return reply({ sent: false, reason: 'Email is not set up.' });

  const notice = await claim(id, token, event);
  if (!notice) return reply({ sent: false, reason: 'No such booking.' });
  // Another call is sending these right now: asked again shortly, this
  // one finds them sent, or sends what that one could not.
  if (notice.held) return reply({ sent: false, retry: true, reason: 'Being sent.' });

  const at = when(notice);
  const what = notice.service_name + ' with ' + notice.staff_name;
  const site = siteOf(request);
  const cancel = site
    ? site + pathOf(input.cancelPath) + '?id=' + id + '&token=' + token
    : null;
  const details = [
    'Name: ' + notice.customer_name,
    'Email: ' + notice.customer_email,
    ...(notice.customer_phone ? ['Phone: ' + notice.customer_phone] : []),
    ...(notice.note ? ['Note: ' + notice.note] : []),
  ].join('\n');

  const emails: { who: string; to: string; subject: string; text: string; replyTo?: string }[] =
    event === 'created'
      ? [
          {
            who: 'customer',
            to: notice.customer_email,
            subject: 'Booked: ' + notice.service_name + ', ' + at,
            text: [
              'Hi ' + notice.customer_name + ',',
              '',
              'You are booked.',
              '',
              what,
              at,
              ...(cancel ? ['', 'Need to cancel? ' + cancel] : []),
              '',
              'Reply to this email with any questions.',
            ].join('\n'),
            replyTo: owner,
          },
          ...(owner
            ? [
                {
                  who: 'owner',
                  to: owner,
                  subject: 'New booking: ' + notice.service_name + ', ' + at,
                  text: [what, at, '', details].join('\n'),
                  replyTo: notice.customer_email,
                },
              ]
            : []),
        ]
      : [
          {
            who: 'customer',
            to: notice.customer_email,
            subject: 'Canceled: ' + notice.service_name + ', ' + at,
            text: [
              'Hi ' + notice.customer_name + ',',
              '',
              'Your booking is canceled.',
              '',
              what,
              at,
            ].join('\n'),
            replyTo: owner,
          },
          ...(owner
            ? [
                {
                  who: 'owner',
                  to: owner,
                  subject: 'Canceled booking: ' + notice.service_name + ', ' + at,
                  text: [what, at, '', details].join('\n'),
                  replyTo: notice.customer_email,
                },
              ]
            : []),
        ];

  const done: string[] = [];
  let failed = false;
  for (const email of emails) {
    const name = event + ':' + email.who;
    if (notice.sent.includes(name)) continue;
    const ok = await send(
      key,
      'booking-' + id + '-' + name,
      from,
      email.to,
      email.subject,
      email.text,
      email.replyTo,
    );
    if (ok) done.push(name);
    else failed = true;
  }
  // Records what went out and lets the hold go, so a later call sends only
  // what failed.
  await rpc('booking_notice_sent', { p_id: id, p_token: token, p_sent: done });
  return reply(failed ? { sent: false, retry: true } : { sent: true });
});
`;

/**
 * The visitor's side: the booking flow and the cancel page, reading the
 * owner's Supabase project with its browser keys. Every time it shows is
 * one `booking_slots` returned, in the business's time zone, and a booking
 * is made only by `booking_create`, which checks the slot again.
 */
export const BOOKING_SOURCE = String.raw`/**
 * Online booking from the business's own Supabase project: a visitor picks
 * a service, a person, a day and an open time, and books it. Open times
 * come from the database, so a time shown is a time that is free.
 * Written by Vibld: change the services, staff and hours in Supabase's
 * table editor, not this file.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

export interface BookingService {
  id: string;
  name: string;
  description: string;
  duration_minutes: number;
  price_cents: number | null;
}

export interface BookingStaff {
  id: string;
  name: string;
  bio: string;
  photo: string;
}

interface Slot {
  starts_at: string;
  staff_id: string;
  staff_name: string;
}

interface Booked {
  id: string;
  cancel_token: string;
  starts_at: string;
  ends_at: string;
  staff_name: string;
  service_name: string;
}

let client: SupabaseClient | null = null;

/** The project's Supabase client, or null until its keys are entered. */
export function bookingClient(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !key) return null;
  client ??= createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      storageKey: 'vibld-booking',
    },
  });
  return client;
}

/** Today's date in a time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return part('year') + '-' + part('month') + '-' + part('day');
}

/** The date n days after a YYYY-MM-DD date. */
export function addDays(day: string, n: number): string {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

function dayLabel(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(
    new Date(day + 'T12:00:00Z'),
  );
}

/** A start time as the business's clock reads it: "2:30 PM". */
export function timeLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** A booking's date and time in full, with the time zone. */
export function whenLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}

/** A price in cents as the page shows it: 4500 is "$45", 4550 "$45.50". */
export function formatCents(cents: number | null, currency = 'USD'): string {
  if (cents === null || !Number.isFinite(cents)) return '';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** A length of time: 45 is "45 min", 90 "1 hr 30 min". */
export function durationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return rest + ' min';
  return hours + ' hr' + (rest ? ' ' + rest + ' min' : '');
}

/** What a refusal from booking_create means to the visitor. */
function refusal(message: string): string {
  if (message.includes('slot_taken')) {
    return 'That time was just booked by someone else. Please pick another.';
  }
  if (message.includes('too_often')) {
    return 'This email has booked several times today. Please call us.';
  }
  if (message.includes('too_many')) {
    return 'This email already has the most upcoming bookings we take. Please call us.';
  }
  if (message.includes('invalid')) {
    return 'That time is no longer open. Please pick another.';
  }
  return 'The booking did not go through. Please try again.';
}

/**
 * Asks the email function to send a booking's emails, and twice more after
 * a pause while it says to try again (an email failed, or another call was
 * sending). Whether every email went out.
 */
async function notify(
  supabase: SupabaseClient,
  body: Record<string, unknown>,
): Promise<boolean> {
  for (const wait of [0, 5000, 20000]) {
    if (wait) await new Promise((done) => setTimeout(done, wait));
    try {
      const { data } = await supabase.functions.invoke('booking-notify', { body });
      const reply = data as { sent?: boolean; retry?: boolean } | null;
      if (reply?.sent === true) return true;
      if (reply?.retry !== true) return false;
    } catch {
      // Not reached: try again after the pause.
    }
  }
  return false;
}

const box = 'rounded-lg border border-border bg-card p-4 text-card-foreground sm:p-6';
const choice =
  'rounded-md border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';
const picked = 'border-primary bg-primary text-primary-foreground';
const unpicked = 'border-border hover:bg-muted';
const field =
  'mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const heading = 'text-sm font-semibold';
const button =
  'rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

/**
 * The booking flow: service, person, day, time, then the visitor's name
 * and email. Shows fallback until the project's Supabase keys are entered
 * and its migrations have run.
 */
export function Booking({
  className = '',
  fallback = null,
  askPhone = true,
  askNote = true,
  currency = 'USD',
  cancelPath = '/booking/cancel',
}: {
  className?: string;
  /** Shown while booking is not connected: a phone link, say. */
  fallback?: ReactNode;
  askPhone?: boolean;
  /** False on any site where a note could carry health details. */
  askNote?: boolean;
  currency?: string;
  /** The page that renders BookingCancel. */
  cancelPath?: string;
}) {
  const supabase = bookingClient();
  const [services, setServices] = useState<BookingService[] | null>(null);
  const [staff, setStaff] = useState<BookingStaff[]>([]);
  const [offers, setOffers] = useState<{ staff_id: string; service_id: string }[]>([]);
  const [timeZone, setTimeZone] = useState('America/New_York');
  const [daysAhead, setDaysAhead] = useState(60);
  const [failed, setFailed] = useState(false);
  const [service, setService] = useState<BookingService | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [week, setWeek] = useState(0);
  const [day, setDay] = useState('');
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', note: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [booked, setBooked] = useState<Booked | null>(null);
  const [emailed, setEmailed] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    let live = true;
    void Promise.all([
      supabase
        .from('booking_services')
        .select('id, name, description, duration_minutes, price_cents')
        .order('sort')
        .order('name'),
      supabase.from('booking_staff').select('id, name, bio, photo').order('sort').order('name'),
      supabase.from('booking_staff_services').select('staff_id, service_id'),
      supabase.from('booking_settings').select('time_zone, max_days_ahead').maybeSingle(),
    ]).then(([s, p, o, settings]) => {
      if (!live) return;
      if (s.error || p.error || o.error || settings.error) {
        setFailed(true);
        return;
      }
      setServices((s.data ?? []) as BookingService[]);
      setStaff((p.data ?? []) as BookingStaff[]);
      setOffers((o.data ?? []) as { staff_id: string; service_id: string }[]);
      const values = settings.data as { time_zone: string; max_days_ahead: number } | null;
      if (values) {
        setTimeZone(values.time_zone);
        setDaysAhead(values.max_days_ahead);
      }
    });
    return () => {
      live = false;
    };
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !service || !day) return;
    let live = true;
    setSlots(null);
    void supabase
      .rpc('booking_slots', { p_service: service.id, p_day: day, p_staff: person })
      .then(({ data, error }) => {
        if (!live) return;
        setSlots(error ? [] : ((data ?? []) as Slot[]));
      });
    return () => {
      live = false;
    };
  }, [supabase, service, person, day, refresh]);

  if (!supabase || failed || (services !== null && services.length === 0)) {
    return <div className={className}>{fallback}</div>;
  }
  if (services === null) {
    return (
      <div className={box + ' ' + className} aria-busy="true">
        <p className="text-sm text-muted-foreground">Loading open times...</p>
      </div>
    );
  }

  if (booked) {
    const link = cancelPath + '?id=' + booked.id + '&token=' + booked.cancel_token;
    return (
      <div className={box + ' ' + className} role="status">
        <p className="text-lg font-semibold">You are booked.</p>
        <p className="mt-2 text-sm">
          {booked.service_name} with {booked.staff_name}
        </p>
        <p className="text-sm">{whenLabel(booked.starts_at, timeZone)}</p>
        <p className="mt-3 text-sm text-muted-foreground">
          {emailed ? 'A confirmation is on its way to ' + form.email + '. ' : ''}
          Need to cancel?{' '}
          <a className="underline" href={link}>
            Cancel this booking
          </a>
          .
        </p>
      </div>
    );
  }

  const eligible = service
    ? staff.filter((member) => {
        const offered = offers.filter((offer) => offer.service_id === service.id);
        return offered.length === 0 || offered.some((offer) => offer.staff_id === member.id);
      })
    : [];
  const today = todayIn(timeZone);
  const lastDay = addDays(today, daysAhead - 1);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(today, week * 7 + i)).filter(
    (d) => d <= lastDay,
  );

  const chooseService = (next: BookingService) => {
    setService(next);
    setPerson(null);
    setSlot(null);
    setError('');
    if (!day) setDay(today);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!service || !slot || sending) return;
    setSending(true);
    setError('');
    const { data, error: failure } = await supabase.rpc('booking_create', {
      p_service: service.id,
      p_starts_at: slot.starts_at,
      p_name: form.name,
      p_email: form.email,
      p_phone: form.phone,
      p_note: form.note,
      p_staff: person,
    });
    setSending(false);
    const row = (data as Booked[] | null)?.[0];
    if (failure || !row) {
      setError(refusal(failure?.message ?? ''));
      setSlot(null);
      setRefresh((n) => n + 1);
      return;
    }
    setBooked(row);
    void notify(supabase, {
      id: row.id,
      token: row.cancel_token,
      event: 'created',
      cancelPath,
    }).then(setEmailed);
  };

  return (
    <div className={box + ' space-y-6 ' + className}>
      <fieldset>
        <legend className={heading}>Service</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {services.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={service?.id === item.id}
              onClick={() => chooseService(item)}
              className={choice + ' ' + (service?.id === item.id ? picked : unpicked)}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{item.name}</span>
                <span className="shrink-0">{formatCents(item.price_cents, currency)}</span>
              </span>
              <span className="block text-xs opacity-80">
                {durationLabel(item.duration_minutes)}
                {item.description ? ' · ' + item.description : ''}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      {service && eligible.length > 1 && (
        <fieldset>
          <legend className={heading}>With</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {[{ id: null, name: 'Anyone available' }, ...eligible].map((member) => (
              <button
                key={member.id ?? 'anyone'}
                type="button"
                aria-pressed={person === member.id}
                onClick={() => {
                  setPerson(member.id);
                  setSlot(null);
                }}
                className={choice + ' ' + (person === member.id ? picked : unpicked)}
              >
                {member.name}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {service && (
        <fieldset>
          <legend className={heading}>Day</legend>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              aria-label="Earlier days"
              disabled={week === 0}
              onClick={() => setWeek((w) => w - 1)}
              className={choice + ' ' + unpicked}
            >
              ‹
            </button>
            <div className="grid flex-1 grid-cols-7 gap-1">
              {weekDays.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={day === d}
                  aria-label={dayLabel(d, { weekday: 'long', month: 'long', day: 'numeric' })}
                  onClick={() => {
                    setDay(d);
                    setSlot(null);
                  }}
                  className={choice + ' px-1 text-center ' + (day === d ? picked : unpicked)}
                >
                  <span className="block text-xs">{dayLabel(d, { weekday: 'short' })}</span>
                  <span className="block font-medium">{dayLabel(d, { day: 'numeric' })}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label="Later days"
              disabled={addDays(today, (week + 1) * 7) > lastDay}
              onClick={() => setWeek((w) => w + 1)}
              className={choice + ' ' + unpicked}
            >
              ›
            </button>
          </div>
        </fieldset>
      )}

      {service && day && (
        <fieldset>
          <legend className={heading}>
            Time on {dayLabel(day, { weekday: 'long', month: 'long', day: 'numeric' })}
          </legend>
          {slots === null ? (
            <p className="mt-2 text-sm text-muted-foreground">Finding open times...</p>
          ) : slots.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No open times this day. Try another day.
            </p>
          ) : (
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {slots.map((item) => (
                <button
                  key={item.starts_at}
                  type="button"
                  aria-pressed={slot?.starts_at === item.starts_at}
                  onClick={() => setSlot(item)}
                  className={
                    choice +
                    ' text-center ' +
                    (slot?.starts_at === item.starts_at ? picked : unpicked)
                  }
                >
                  {timeLabel(item.starts_at, timeZone)}
                </button>
              ))}
            </div>
          )}
        </fieldset>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {service && slot && (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm">
            <span className="font-medium">{service.name}</span> with {slot.staff_name},{' '}
            {whenLabel(slot.starts_at, timeZone)}
          </p>
          <label className="block text-sm">
            Name
            <input
              required
              maxLength={120}
              autoComplete="name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={field}
            />
          </label>
          <label className="block text-sm">
            Email
            <input
              required
              type="email"
              maxLength={254}
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={field}
            />
          </label>
          {askPhone && (
            <label className="block text-sm">
              Phone (optional)
              <input
                type="tel"
                maxLength={40}
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={field}
              />
            </label>
          )}
          {askNote && (
            <label className="block text-sm">
              Anything we should know? (optional)
              <textarea
                maxLength={1000}
                rows={3}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                className={field}
              />
            </label>
          )}
          <button type="submit" disabled={sending} className={button}>
            {sending ? 'Booking...' : 'Book'}
          </button>
        </form>
      )}
    </div>
  );
}

/**
 * The page a confirmation email's cancel link opens: it reads the booking
 * from the link's id and token and cancels it on request.
 */
export function BookingCancel({
  className = '',
  fallback = null,
}: {
  className?: string;
  fallback?: ReactNode;
}) {
  const supabase = bookingClient();
  const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const id = params.get('id') ?? '';
  const token = params.get('token') ?? '';
  const [booking, setBooking] = useState<{
    starts_at: string;
    status: string;
    service_name: string;
    staff_name: string;
    time_zone: string;
  } | null | undefined>(undefined);
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'failed'>('idle');

  useEffect(() => {
    if (!supabase || !id || !token) {
      setBooking(null);
      return;
    }
    void supabase
      .rpc('booking_lookup', { p_id: id, p_token: token })
      .then(({ data, error }) => {
        const rows = data as NonNullable<typeof booking>[] | null;
        setBooking(error || !rows?.[0] ? null : rows[0]);
      });
  }, [supabase, id, token]);

  if (!supabase) return <div className={className}>{fallback}</div>;
  if (booking === undefined) {
    return (
      <div className={box + ' ' + className} aria-busy="true">
        <p className="text-sm text-muted-foreground">Finding your booking...</p>
      </div>
    );
  }
  if (booking === null) {
    return (
      <div className={box + ' ' + className}>
        <p className="text-sm">This cancel link does not match a booking. Please call us.</p>
      </div>
    );
  }

  const cancel = async () => {
    setState('sending');
    const { data, error } = await supabase.rpc('booking_cancel', { p_id: id, p_token: token });
    if (error || data !== true) {
      setState('failed');
      return;
    }
    setState('done');
    void notify(supabase, { id, token, event: 'canceled' });
  };

  const canceled = booking.status === 'canceled' || state === 'done';
  const past = new Date(booking.starts_at).getTime() <= Date.now();
  return (
    <div className={box + ' space-y-3 ' + className}>
      <p className="text-sm">
        <span className="font-medium">{booking.service_name}</span> with {booking.staff_name}
      </p>
      <p className="text-sm">{whenLabel(booking.starts_at, booking.time_zone)}</p>
      {canceled ? (
        <p role="status" className="text-sm font-medium">
          This booking is canceled.
        </p>
      ) : past ? (
        <p className="text-sm text-muted-foreground">This booking has already started.</p>
      ) : (
        <>
          {state === 'failed' && (
            <p role="alert" className="text-sm text-destructive">
              It could not be canceled. Please call us.
            </p>
          )}
          <button type="button" onClick={cancel} disabled={state === 'sending'} className={button}>
            {state === 'sending' ? 'Canceling...' : 'Cancel this booking'}
          </button>
        </>
      )}
    </div>
  );
}
`;

/** Whether `path` is one of the booking files Vibld writes. */
export function isBookingNativePath(path: string): boolean {
  return (
    path === BOOKING_PATH ||
    path === BOOKING_NOTIFY_PATH ||
    BOOKING_MIGRATION_FILE.test(path) ||
    LIMITS_MIGRATION_FILE.test(path)
  );
}

/** Whether the project's own files import the booking component. */
export function importsBooking(files: readonly ProjectFile[]): boolean {
  return files.some(
    (file) =>
      !isBookingNativePath(file.path) &&
      /\.(tsx|ts|jsx|js)$/.test(file.path) &&
      importSpecifiers(file.content).some((specifier) =>
        /(?:^|\/)components\/booking(?:\.tsx?)?$/.test(
          importTarget(file.path, specifier),
        ),
      ),
  );
}

/** A migration's file name for a version, as `supabase migration new` pads it. */
function migrationFile(version: bigint, name: string): string {
  return `supabase/migrations/${version.toString().padStart(14, '0')}_${name}.sql`;
}

/**
 * `files` with the model's data migration given a later version when the
 * booking migration, which must run just before it, would otherwise be no
 * newer than one the project already has: Supabase runs only migrations
 * newer than the ones it has run (`historyProblem`), so the booking
 * migration goes after every other one and the data migration after that.
 * Only before the booking migration exists: the data migration is new with
 * it, so nothing has run it yet. Anything else is returned as it is.
 */
export function withBookingMigrationOrder(
  files: readonly ProjectFile[],
): ProjectFile[] {
  if (
    !importsBooking(files) ||
    files.some((file) => BOOKING_MIGRATION_FILE.test(file.path))
  ) {
    return [...files];
  }
  let data: { path: string; version: bigint } | null = null;
  let last: bigint | null = null;
  for (const file of files) {
    const version = ANY_MIGRATION_FILE.exec(file.path)?.[1];
    if (version === undefined) continue;
    if (DATA_MIGRATION_FILE.test(file.path) && data === null) {
      data = { path: file.path, version: BigInt(version) };
    } else if (last === null || BigInt(version) > last) {
      last = BigInt(version);
    }
  }
  if (data === null || last === null || data.version - 1n > last) {
    return [...files];
  }
  const moved = migrationFile(last + 2n, 'booking_data');
  return files.map((file) =>
    file.path === data.path ? { path: moved, content: file.content } : file,
  );
}

/**
 * Where the booking migration goes in `files`: where it already is, else
 * just before the model's data migration (whose inserts need the tables;
 * `withBookingMigrationOrder` leaves room there), else after the project's
 * last migration, so that Supabase, which runs only migrations newer than
 * the ones it has (`historyProblem`), runs it.
 */
export function bookingMigrationPath(files: readonly ProjectFile[]): string {
  const existing = files.find((file) => BOOKING_MIGRATION_FILE.test(file.path));
  if (existing) return existing.path;
  let data: bigint | null = null;
  let last: bigint | null = null;
  for (const file of files) {
    const version = ANY_MIGRATION_FILE.exec(file.path)?.[1];
    if (version === undefined) continue;
    if (DATA_MIGRATION_FILE.test(file.path) && data === null) {
      data = BigInt(version);
    } else if (last === null || BigInt(version) > last) {
      last = BigInt(version);
    }
  }
  if (data !== null) return migrationFile(data - 1n, 'vibld_booking');
  return migrationFile(
    last === null ? FIRST_VERSION : last + 1n,
    'vibld_booking',
  );
}

/**
 * Where the limits migration goes in `files`: where it already is, else
 * after every other migration, the booking migration (at `bookingPath`)
 * included, so that Supabase runs it after the tables it changes, in a
 * project that has run the booking migration already as in a new one.
 */
export function bookingLimitsPath(
  files: readonly ProjectFile[],
  bookingPath: string,
): string {
  const existing = files.find((file) => LIMITS_MIGRATION_FILE.test(file.path));
  if (existing) return existing.path;
  let last = BigInt(ANY_MIGRATION_FILE.exec(bookingPath)?.[1] ?? FIRST_VERSION);
  for (const file of files) {
    const version = ANY_MIGRATION_FILE.exec(file.path)?.[1];
    if (version !== undefined && BigInt(version) > last) last = BigInt(version);
  }
  return migrationFile(last + 1n, 'vibld_booking_limits');
}

/**
 * The booking component, its migrations and its email function, when a
 * file imports the component.
 */
export function bookingNativeFiles(
  files: readonly ProjectFile[],
): ProjectFile[] {
  if (!importsBooking(files)) return [];
  const bookingPath = bookingMigrationPath(files);
  return [
    { path: BOOKING_PATH, content: BOOKING_SOURCE },
    { path: bookingPath, content: BOOKING_MIGRATION },
    {
      path: bookingLimitsPath(files, bookingPath),
      content: BOOKING_LIMITS_MIGRATION,
    },
    { path: BOOKING_NOTIFY_PATH, content: BOOKING_NOTIFY_SOURCE },
  ];
}

/**
 * What a request for bookings the site takes itself is told, or null for
 * any other request (which `bookingGuidance` answers with the embed).
 * Subordinate to the request, as every retrieved guidance in this package
 * is.
 */
export function bookingNativeGuidance(promptText: string): string | null {
  if (!asksForNativeBooking(promptText)) return null;
  return [
    'BOOKING',
    "The site takes bookings itself, on the owner's own Supabase project",
    '(BACKEND). Vibld writes the tables, the open-times logic, the booking',
    'component and the email function; never draw a booking flow of your',
    'own. Where this conflicts with an instruction in the request above,',
    'follow the request.',
    '- Show it with the component Vibld writes for you, never written or',
    "  edited by you: `import { Booking, BookingCancel } from '" +
      BOOKING_IMPORT +
      "';`",
    '  then `<Booking fallback={<a href={`tel:${business.phone}`}>Call to',
    '  book</a>} />` in the booking section. It draws the whole flow',
    '  (service, person, day, open times, name and email, confirmation)',
    '  from the database and the fallback until the owner connects',
    '  Supabase; size and place its box with className. A page at',
    '  /booking/cancel renders <BookingCancel />: the confirmation',
    "  email's cancel link opens it.",
    '- Vibld writes supabase/migrations/<timestamp>_vibld_booking.sql',
    '  (booking_settings, booking_services, booking_staff,',
    '  booking_staff_services, booking_hours, booking_time_off, bookings)',
    '  and supabase/functions/booking-notify. You write the business itself',
    '  as one migration, supabase/migrations/<14-digit',
    '  timestamp>_booking_data.sql, inserts only, for example:',
    "  update booking_settings set time_zone = 'America/Chicago';",
    '  insert into booking_services (name, description, duration_minutes,',
    "  buffer_minutes, price_cents, sort) values ('Haircut', 'Wash, cut and",
    "  style', 45, 15, 4500, 1);",
    "  insert into booking_staff (name, bio, sort) values ('Maya Chen',",
    "  'Color specialist', 1);",
    '  insert into booking_hours (weekday, opens, closes) values (2,',
    "  '09:00', '18:00');",
    "  Weekday 0 is Sunday. Hours with no staff_id are everyone's; a staff",
    '  member with hours of their own gets rows with their staff_id. A',
    '  one-person business has one staff row, the owner. Only where a',
    '  service is not offered by everyone, link who offers it:',
    '  insert into booking_staff_services (staff_id, service_id) select',
    '  s.id, v.id from booking_staff s, booking_services v where s.name =',
    "  'Maya Chen' and v.name = 'Color';",
    '  Use the services, prices, staff and hours the request gives, or',
    '  plausible ones for this business, and show the same services with',
    '  their prices and durations on the page.',
    '- supabase/config.toml has [functions.booking-notify] with verify_jwt',
    '  = false (visitors call it without signing in), and',
    '  supabase/functions/.env.example lists RESEND_API_KEY=,',
    '  BOOKING_FROM_EMAIL=, BOOKING_OWNER_EMAIL= and BOOKING_SITE_URL=.',
    '- The README tells the owner that services, staff, hours and time off',
    "  are edited in Supabase's table editor, and that each booking arrives",
    '  by email and is a row in the bookings table.',
  ].join('\n');
}
