import {
  MAX_PAYMENT_ITEMS,
  MAX_PAYMENT_LINE_CHARS,
  PAY_KEY_NAME_PATTERN,
  isPaymentKeyName,
} from './payments.ts';
import type { ProjectFile } from './types.ts';

/**
 * A project's keys for third-party services (docs/decisions.md D193).
 *
 * The owner enters each value in the builder, where it is sent to the
 * Worker and stored encrypted. The model only ever sees a key's name: the
 * code reads `import.meta.env.VITE_NAME`, and lists every name it reads in
 * `.env.example` with no value. The values reach the code only in the
 * sandbox, as one file written beside the project's own when a preview
 * starts or a site is built (`withKeysFile`). That file is never a project
 * file, so it is not in a checkpoint, an export or a GitHub push.
 *
 * Three kinds, told apart by the name (`keyKind`):
 *
 * - A browser key, `VITE_NAME`: Vite bundles it into the page, where any
 *   visitor can read it. Publishable keys, public map keys and a Supabase
 *   URL with its anon key are made to be seen. Only these go in the keys
 *   file.
 * - A secret key, any other `NAME`: it needs a server to hold it, and a
 *   published site has none, so it goes to the owner's own Supabase
 *   project as an Edge Function secret (D232, D234) and nowhere else. The
 *   code reads it there as `Deno.env.get('NAME')`, and lists it in
 *   `supabase/functions/.env.example`.
 * - The connection, `SUPABASE_ACCESS_TOKEN`: the owner's Supabase access
 *   token, which vibld uses to set those secrets, run the project's
 *   migrations and deploy its functions (`supabase-sync.ts` in the web
 *   Worker). It is never sent anywhere else. `SUPABASE_REFRESH_TOKEN` is
 *   the same connection made with the Connect Supabase button instead of a
 *   pasted token (`supabase-connect.ts`): only that button sets it.
 */

/** Where the sandbox gets the values. Vite reads it in dev and in a build. */
export const KEYS_FILE_PATH = '.env.local';

/** Where the code names the keys it reads, each with no value. */
export const KEYS_EXAMPLE_PATH = '.env.example';

/** Where the code names the secret keys its functions read. */
export const SECRETS_EXAMPLE_PATH = 'supabase/functions/.env.example';

/** A browser key's name: what Vite exposes to the page. */
export const KEY_NAME_PATTERN = /^VITE_[A-Z0-9_]{1,60}$/;

/**
 * A secret key's name. Not a browser key's, and not `SUPABASE_`, which
 * Supabase keeps for the names it sets itself and refuses as a secret.
 */
export const SECRET_KEY_NAME_PATTERN =
  /^(?!VITE_)(?!SUPABASE_)[A-Z][A-Z0-9_]{1,63}$/;

/** The owner's Supabase access token: how vibld reaches their project. */
export const SUPABASE_TOKEN_KEY = 'SUPABASE_ACCESS_TOKEN';

/**
 * The connection Connect Supabase makes (D193): Supabase's OAuth grant,
 * which the Worker turns into an access token when it needs one.
 */
export const SUPABASE_OAUTH_KEY = 'SUPABASE_REFRESH_TOKEN';

/** Any name a key may be entered under, of the three kinds. */
export const ANY_KEY_NAME_PATTERN =
  /^(?:VITE_[A-Z0-9_]{1,60}|SUPABASE_ACCESS_TOKEN|(?!VITE_)(?!SUPABASE_)[A-Z][A-Z0-9_]{1,63})$/;

export type KeyKind = 'browser' | 'secret' | 'connection';

/** Which kind a valid key name is; null for a name no key may have. */
export function keyKind(name: string): KeyKind | null {
  if (KEY_NAME_PATTERN.test(name)) return 'browser';
  if (name === SUPABASE_TOKEN_KEY || name === SUPABASE_OAUTH_KEY) {
    return 'connection';
  }
  if (SECRET_KEY_NAME_PATTERN.test(name)) return 'secret';
  return null;
}

/** How many keys one project holds. */
export const MAX_PROJECT_KEYS = 20;

/** The longest value a browser key may have. */
export const MAX_KEY_VALUE_CHARS = 2048;

/**
 * The longest value a secret key or the connection may have: room for a
 * service account's JSON credentials or a private key.
 */
export const MAX_SECRET_VALUE_CHARS = 8192;

/** Control characters other than tab and line breaks. */
const CONTROL_CHARACTER = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/**
 * The most the keys file can hold: every key at its longest, one line
 * each, every payment's link (D282) and the order link (D302). The
 * preview service lets it in on
 * top of the project's own size limit, as it does the files Vibld writes.
 */
export const MAX_KEYS_FILE_CHARS =
  MAX_PROJECT_KEYS * ('VITE_'.length + 60 + 1 + MAX_KEY_VALUE_CHARS + 1) +
  (MAX_PAYMENT_ITEMS + 1) * MAX_PAYMENT_LINE_CHARS;

/**
 * The characters a value may hold: what API keys, tokens and URLs are made
 * of. Written unquoted into the keys file, so nothing in it can be read as
 * a quote, a comment, a variable to expand (Vite expands `$NAME`) or the
 * end of the line.
 */
const KEY_VALUE_PATTERN = /^[A-Za-z0-9._~:/?&=+%@,!*-]+$/;

export interface ProjectKey {
  name: string;
  value: string;
}

export function keyNameProblem(name: unknown): string | null {
  if (name === SUPABASE_OAUTH_KEY) {
    return `Connect Supabase sets ${SUPABASE_OAUTH_KEY}. It cannot be entered.`;
  }
  // A payment's link is vibld's to write (D282), set up in the Payments
  // tab rather than typed in as a key.
  if (typeof name === 'string' && isPaymentKeyName(name)) {
    return 'A VITE_PAY_ name is a payment. Set it up in the Payments tab.';
  }
  if (typeof name !== 'string' || keyKind(name) === null) {
    return 'A key name has only capital letters, digits and underscores, such as VITE_MAPS_KEY for a browser key or STRIPE_SECRET_KEY for a secret one. It cannot start with SUPABASE_ other than SUPABASE_ACCESS_TOKEN.';
  }
  return null;
}

/**
 * What is wrong with a value for the key `name`, if anything. A browser
 * key is written unquoted into the keys file, so it keeps to a safe
 * alphabet. A secret or the connection never is: it goes to Supabase as it
 * is, so it may be any text, such as JSON credentials or a private key.
 */
export function keyValueProblem(value: unknown, name?: string): string | null {
  if (typeof value !== 'string' || value.length === 0) {
    return 'Enter the key.';
  }
  if (name !== undefined && keyKind(name) !== 'browser') {
    if (value.length > MAX_SECRET_VALUE_CHARS) {
      return `A secret key must be ${MAX_SECRET_VALUE_CHARS} characters or fewer.`;
    }
    return CONTROL_CHARACTER.test(value)
      ? 'A secret key cannot contain control characters.'
      : null;
  }
  if (value.length > MAX_KEY_VALUE_CHARS) {
    return `A key must be ${MAX_KEY_VALUE_CHARS} characters or fewer.`;
  }
  if (!KEY_VALUE_PATTERN.test(value)) {
    return 'A key may contain letters, digits and . _ ~ : / ? & = + % @ , ! * - with no spaces or quotes.';
  }
  return null;
}

/** The keys file's text: one `NAME=value` line each. */
export function keysFileContent(keys: readonly ProjectKey[]): string {
  return keys.map((key) => `${key.name}=${key.value}\n`).join('');
}

/**
 * The files a sandbox is given for a project with these keys: its own
 * files, without any keys file of its own, and the keys file with its
 * browser keys. A secret key or the connection is never written there: the
 * sandbox's files are what a visitor's page is built from. With no browser
 * keys, no keys file at all: one the project holds (written before the
 * model was told not to) would bring back values its owner removed.
 */
export function withKeysFile<T extends ProjectFile>(
  files: readonly T[],
  keys: readonly ProjectKey[],
): (T | ProjectFile)[] {
  const own = files.filter((file) => file.path !== KEYS_FILE_PATH);
  const browser = keys.filter((key) => keyKind(key.name) === 'browser');
  return browser.length === 0
    ? own
    : [...own, { path: KEYS_FILE_PATH, content: keysFileContent(browser) }];
}

/**
 * The key names the code says it reads, in order, once each: each
 * `VITE_NAME=` line of its `.env.example` other than a payment's
 * (`requestedPaymentNames`), then each secret's `NAME=` line
 * of `supabase/functions/.env.example`. A project with a `supabase/` folder
 * also asks for its connection. Lines naming no key of their file's kind
 * are left out.
 */
export function requestedKeyNames(files: readonly ProjectFile[]): string[] {
  const names: string[] = [];
  const read = (path: string, kind: KeyKind) => {
    const example = files.find((file) => file.path === path);
    if (!example) return;
    for (const line of example.content.split(/\r?\n/)) {
      const match = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/.exec(line);
      const name = match?.[1];
      if (
        name &&
        keyKind(name) === kind &&
        !isPaymentKeyName(name) &&
        !names.includes(name)
      ) {
        names.push(name);
      }
    }
  };
  read(KEYS_EXAMPLE_PATH, 'browser');
  read(SECRETS_EXAMPLE_PATH, 'secret');
  if (files.some((file) => file.path.startsWith('supabase/'))) {
    names.push(SUPABASE_TOKEN_KEY);
  }
  return names;
}

/**
 * The payment names the code says it reads (D282), in order, once each:
 * each `VITE_PAY_NAME=` line of its `.env.example`.
 */
export function requestedPaymentNames(files: readonly ProjectFile[]): string[] {
  const example = files.find((file) => file.path === KEYS_EXAMPLE_PATH);
  if (!example) return [];
  const names: string[] = [];
  for (const line of example.content.split(/\r?\n/)) {
    const name = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/.exec(line)?.[1];
    if (name && PAY_KEY_NAME_PATTERN.test(name) && !names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}
