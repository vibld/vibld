/**
 * Resolve a Clerk user id from an email address, for the admin credit tool
 * (docs/decisions.md L4) -- the ledger and every ownership row key on the
 * Clerk user id (L3), but an admin looking up a user to help almost always
 * has their email, not their id.
 *
 * Raw `fetch` against Clerk's Backend API rather than `@clerk/backend`: this
 * Worker already hand-rolls Clerk session verification for the same reason
 * (`clerk-auth.ts`'s own comment) -- one GET call does not earn a new
 * dependency in a Worker that otherwise carries none for Clerk at all.
 */

export interface ClerkLookupEnv {
  /**
   * Worker secret, never sent to the browser. Distinct from
   * `CLERK_FRONTEND_API_URL` (a public identifier used only to verify
   * session tokens) -- this one authenticates *to* Clerk's own API.
   */
  CLERK_SECRET_KEY?: string;
}

export function clerkLookupConfigured(env: ClerkLookupEnv): boolean {
  return Boolean(env.CLERK_SECRET_KEY);
}

export type ClerkLookupResult =
  { ok: true; userId: string } | { ok: false; error: string };

interface ClerkUser {
  id?: unknown;
  email_addresses?: unknown;
}

/** Whether one of the user's addresses is `email`, ignoring case and spaces. */
function hasEmailAddress(user: ClerkUser, email: string): boolean {
  const wanted = email.trim().toLowerCase();
  if (!Array.isArray(user.email_addresses)) return false;
  return (user.email_addresses as { email_address?: unknown }[]).some(
    (entry) =>
      typeof entry?.email_address === 'string' &&
      entry.email_address.trim().toLowerCase() === wanted,
  );
}

export async function findClerkUserIdByEmail(
  env: ClerkLookupEnv,
  email: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ClerkLookupResult> {
  if (!clerkLookupConfigured(env)) {
    return {
      ok: false,
      error: 'User lookup is not configured on this deployment.',
    };
  }

  let response: Response;
  try {
    response = await fetchImpl(
      `https://api.clerk.com/v1/users?email_address=${encodeURIComponent(email)}`,
      {
        headers: { authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
        signal: AbortSignal.timeout(8_000),
      },
    );
  } catch {
    return { ok: false, error: 'Could not reach Clerk to look up that user.' };
  }

  if (!response.ok) {
    return { ok: false, error: `Clerk lookup failed (${response.status}).` };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: 'Clerk returned an unreadable response.' };
  }

  if (!Array.isArray(body)) {
    return { ok: false, error: 'Clerk returned an unexpected response shape.' };
  }

  // Only a user that actually holds the address counts. Clerk ignores a
  // query parameter it does not know and then lists every user, newest
  // first, so taking the first entry on trust once credited the newest
  // sign-up instead of the account the admin typed (2026-12-14).
  const matches = (body as ClerkUser[]).filter(
    (user) => typeof user?.id === 'string' && hasEmailAddress(user, email),
  );
  if (matches.length === 0) {
    return { ok: false, error: `No user found for ${email}.` };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      error: `More than one user has ${email}; look them up in Clerk.`,
    };
  }
  return { ok: true, userId: matches[0].id as string };
}

/**
 * When a Clerk account was created, as epoch milliseconds, or null when that
 * cannot be established.
 *
 * Null is deliberately not "assume it is old" or "assume it is new": the
 * caller decides, and `signup-credit.ts` treats it as not-eligible, because
 * an account whose age is unknown is not a new account.
 *
 * `created_at` is documented as epoch milliseconds on Clerk's Backend API.
 * Not verified against a live call from this environment: there is no Clerk
 * secret here.
 */
export async function fetchClerkUserCreatedAt(
  env: ClerkLookupEnv,
  userId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<number | null> {
  if (!clerkLookupConfigured(env)) return null;

  let response: Response;
  try {
    response = await fetchImpl(
      `https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`,
      {
        headers: { authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
        signal: AbortSignal.timeout(8_000),
      },
    );
  } catch {
    return null;
  }
  if (!response.ok) return null;

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return null;
  }
  const createdAt = (body as { created_at?: unknown }).created_at;
  return typeof createdAt === 'number' && Number.isFinite(createdAt)
    ? createdAt
    : null;
}

/** What a ban or an unban at Clerk came to. */
export type ClerkBanResult = { ok: true } | { ok: false; error: string };

/**
 * Ban or unban a user at Clerk (Backend API `POST /v1/users/{id}/ban` and
 * `/unban`), with the same secret the lookup above uses (docs/decisions.md
 * D73).
 *
 * Clerk documents a ban as revoking every session the user has and refusing
 * any new sign-in, which is the half of a ban this Worker cannot do on its
 * own. The other half, refusing a token already issued, is `principal.ts`
 * reading `user_bans`. A 404 is reported rather than taken as success: a
 * user Clerk does not have cannot sign in anyway, but the admin should know
 * the id did not match.
 *
 * Not verified against a live call from this environment: there is no
 * Clerk secret here. The paths are the ones Clerk documents, and the
 * method and bearer header are the ones this file already uses.
 */
export async function setClerkBan(
  env: ClerkLookupEnv,
  userId: string,
  banned: boolean,
  fetchImpl: typeof fetch = fetch,
): Promise<ClerkBanResult> {
  const verb = banned ? 'ban' : 'unban';
  if (!clerkLookupConfigured(env)) {
    return {
      ok: false,
      error: `CLERK_SECRET_KEY is not set, so Clerk was not asked to ${verb} the user.`,
    };
  }
  let response: Response;
  try {
    response = await fetchImpl(
      `https://api.clerk.com/v1/users/${encodeURIComponent(userId)}/${verb}`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
        signal: AbortSignal.timeout(8_000),
      },
    );
  } catch {
    return { ok: false, error: `Could not reach Clerk to ${verb} the user.` };
  }
  if (response.ok) return { ok: true };
  return {
    ok: false,
    error: `Clerk refused to ${verb} the user (${response.status}).`,
  };
}

/** The parts of a Clerk user the admin user page shows. */
export interface ClerkUserSummary {
  email: string | null;
  createdAt: number | null;
  lastSignInAt: number | null;
  /** Clerk's own ban flag, which can disagree with ours if a call failed. */
  banned: boolean | null;
}

/**
 * Read one Clerk user by id, for the admin user page and for checking the
 * address an admin typed to confirm a deletion. Null when that cannot be
 * established, which the caller reports rather than guesses at.
 *
 * The primary address is the one named by `primary_email_address_id`; an
 * account with no primary falls back to its first address.
 */
export async function fetchClerkUser(
  env: ClerkLookupEnv,
  userId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ClerkUserSummary | null> {
  if (!clerkLookupConfigured(env)) return null;
  let response: Response;
  try {
    response = await fetchImpl(
      `https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`,
      {
        headers: { authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
        signal: AbortSignal.timeout(8_000),
      },
    );
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null) return null;
  const user = body as {
    primary_email_address_id?: unknown;
    email_addresses?: unknown;
    created_at?: unknown;
    last_sign_in_at?: unknown;
    banned?: unknown;
  };
  return summarizeClerkUser(user);
}

interface ClerkUserBody {
  id?: unknown;
  primary_email_address_id?: unknown;
  email_addresses?: unknown;
  created_at?: unknown;
  last_sign_in_at?: unknown;
  banned?: unknown;
}

function summarizeClerkUser(user: ClerkUserBody): ClerkUserSummary {
  const addresses = Array.isArray(user.email_addresses)
    ? (user.email_addresses as { id?: unknown; email_address?: unknown }[])
    : [];
  const primary =
    addresses.find((entry) => entry.id === user.primary_email_address_id) ??
    addresses[0];
  const number = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;
  return {
    email:
      typeof primary?.email_address === 'string' ? primary.email_address : null,
    createdAt: number(user.created_at),
    lastSignInAt: number(user.last_sign_in_at),
    banned: typeof user.banned === 'boolean' ? user.banned : null,
  };
}

/**
 * Whether the address `summarizeClerkUser` picks, the primary or else the
 * first, is one Clerk has verified (`verification.status`).
 */
function primaryAddressVerified(user: ClerkUserBody): boolean {
  const addresses = Array.isArray(user.email_addresses)
    ? (user.email_addresses as {
        id?: unknown;
        verification?: { status?: unknown } | null;
      }[])
    : [];
  const primary =
    addresses.find((entry) => entry.id === user.primary_email_address_id) ??
    addresses[0];
  return primary?.verification?.status === 'verified';
}

export interface ClerkListedUser extends ClerkUserSummary {
  userId: string;
}

export type ClerkUserPage =
  | {
      ok: true;
      users: ClerkListedUser[];
      /** How many entries Clerk returned, readable or not: the next offset's step. */
      read: number;
      /** The newest `created_at` on the page (Unix ms): the next cursor. */
      lastCreatedAt: number | null;
    }
  | { ok: false; error: string };

/**
 * One page of Clerk's user directory, oldest first (Backend API
 * `GET /v1/users`), for importing accounts into the admins' list (D128).
 *
 * Paged by creation time, not by offset: `after` asks for the accounts
 * created after that instant, and `before` (when set) for those created
 * before another (`created_at_after` and `created_at_before`, Unix ms). A
 * deletion cannot move that cursor the way it moves an offset, and a
 * sign-up during an import is created after it and read in turn. `offset`
 * pages within one millisecond, where there is nothing else to order by.
 */
export async function listClerkUsers(
  env: ClerkLookupEnv,
  query: {
    after: number | null;
    before?: number;
    limit: number;
    offset?: number;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<ClerkUserPage> {
  const { after, before, limit, offset } = query;
  if (!clerkLookupConfigured(env)) {
    return { ok: false, error: 'CLERK_SECRET_KEY is not set.' };
  }
  let response: Response;
  try {
    response = await fetchImpl(
      `https://api.clerk.com/v1/users?limit=${limit}&order_by=${encodeURIComponent('+created_at')}${
        after === null ? '' : `&created_at_after=${after}`
      }${before === undefined ? '' : `&created_at_before=${before}`}${
        offset ? `&offset=${offset}` : ''
      }`,
      {
        headers: { authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
        signal: AbortSignal.timeout(8_000),
      },
    );
  } catch {
    return { ok: false, error: 'Could not reach Clerk.' };
  }
  if (!response.ok) {
    return {
      ok: false,
      error: `Clerk refused the listing (${response.status}).`,
    };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: 'Clerk answered with something unreadable.' };
  }
  if (!Array.isArray(body)) {
    return { ok: false, error: 'Clerk answered with something unreadable.' };
  }
  const users: ClerkListedUser[] = [];
  let lastCreatedAt: number | null = null;
  for (const entry of body as ClerkUserBody[]) {
    const created = entry?.created_at;
    if (typeof created === 'number' && Number.isFinite(created)) {
      lastCreatedAt = Math.max(lastCreatedAt ?? created, created);
    }
    if (typeof entry?.id !== 'string') continue;
    const summary = summarizeClerkUser(entry);
    // Only a verified address is imported, as only a verified one is
    // recorded at sign-in: the list and the lookups that read it must not
    // name an account by an address it has not proven.
    users.push({
      userId: entry.id,
      ...summary,
      email: primaryAddressVerified(entry) ? summary.email : null,
    });
  }
  return { ok: true, users, read: body.length, lastCreatedAt };
}
