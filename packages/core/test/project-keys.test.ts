import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ANY_KEY_NAME_PATTERN,
  KEYS_FILE_PATH,
  MAX_KEY_VALUE_CHARS,
  MAX_KEYS_FILE_CHARS,
  MAX_PROJECT_KEYS,
  MAX_SECRET_VALUE_CHARS,
  SECRETS_EXAMPLE_PATH,
  keyKind,
  keyNameProblem,
  keysFileContent,
  keyValueProblem,
  requestedKeyNames,
  withKeysFile,
} from '../src/index.ts';

describe('project keys (D193)', () => {
  it('tells the three kinds apart by name', () => {
    for (const name of ['VITE_MAPS_KEY', 'VITE_X', 'VITE_SUPABASE_URL_2']) {
      assert.equal(keyNameProblem(name), null, name);
      assert.equal(keyKind(name), 'browser', name);
    }
    for (const name of ['STRIPE_SECRET_KEY', 'OPENAI_API_KEY', 'AB']) {
      assert.equal(keyNameProblem(name), null, name);
      assert.equal(keyKind(name), 'secret', name);
    }
    assert.equal(keyKind('SUPABASE_ACCESS_TOKEN'), 'connection');
    // Connect Supabase's grant is a connection too, but only that button
    // sets it, so it is not a name a key can be entered under.
    assert.equal(keyKind('SUPABASE_REFRESH_TOKEN'), 'connection');
    assert.match(
      String(keyNameProblem('SUPABASE_REFRESH_TOKEN')),
      /Connect Supabase/,
    );
    assert.equal(ANY_KEY_NAME_PATTERN.test('SUPABASE_REFRESH_TOKEN'), false);
    for (const name of [
      'SUPABASE_SERVICE_ROLE_KEY',
      'SUPABASE_URL',
      'A',
      '1ABC',
      'stripe_key',
      `A${'B'.repeat(64)}`,
      'VITE_',
      'vite_maps',
      'VITE_maps',
      'VITE_A-B',
      `VITE_${'A'.repeat(61)}`,
      7,
    ]) {
      assert.notEqual(keyNameProblem(name), null, String(name));
      assert.equal(keyKind(String(name)), null, String(name));
    }
  });

  it('takes values that are safe unquoted in a dotenv file', () => {
    for (const value of [
      'pk_live_51Habc',
      'https://abc.supabase.co',
      'eyJhbGciOi.J9.x-y_z',
      'a=b&c=d?e',
    ]) {
      assert.equal(keyValueProblem(value), null, value);
    }
    for (const value of [
      '',
      'has space',
      'a"b',
      "a'b",
      'a#b',
      '$OTHER',
      'a\\b',
      'line\nVITE_X=1',
      'x'.repeat(MAX_KEY_VALUE_CHARS + 1),
    ]) {
      assert.notEqual(keyValueProblem(value), null, JSON.stringify(value));
    }
  });

  it('takes any text for a secret key or the connection', () => {
    const credentials = JSON.stringify({
      type: 'service_account',
      private_key:
        '-----BEGIN PRIVATE KEY-----\nMII#$"\n-----END PRIVATE KEY-----\n',
    });
    for (const name of ['GOOGLE_CREDENTIALS', 'SUPABASE_ACCESS_TOKEN']) {
      assert.equal(keyValueProblem(credentials, name), null, name);
      assert.equal(keyValueProblem('has space and $HOME', name), null, name);
      assert.notEqual(keyValueProblem('', name), null, name);
      assert.notEqual(keyValueProblem('a\u0000b', name), null, name);
      assert.notEqual(
        keyValueProblem('x'.repeat(MAX_SECRET_VALUE_CHARS + 1), name),
        null,
        name,
      );
    }
    // A browser key keeps to the alphabet the keys file can hold.
    assert.notEqual(keyValueProblem('has space', 'VITE_MAPS_KEY'), null);
  });

  it('writes one line a key, and room for every key at its longest', () => {
    assert.equal(
      keysFileContent([
        { name: 'VITE_A', value: '1' },
        { name: 'VITE_B', value: '2' },
      ]),
      'VITE_A=1\nVITE_B=2\n',
    );
    const longest = Array.from({ length: MAX_PROJECT_KEYS }, (_, i) => ({
      name: `VITE_${String(i).padStart(60, 'A')}`,
      value: 'v'.repeat(MAX_KEY_VALUE_CHARS),
    }));
    assert.ok(keysFileContent(longest).length <= MAX_KEYS_FILE_CHARS);
  });

  it("replaces a project's own keys file, and drops it with no keys", () => {
    const files = [
      { path: 'src/App.tsx', content: 'x' },
      { path: KEYS_FILE_PATH, content: 'VITE_A=written-by-the-model\n' },
    ];
    assert.deepEqual(withKeysFile(files, []), [
      { path: 'src/App.tsx', content: 'x' },
    ]);
    assert.deepEqual(withKeysFile(files, [{ name: 'VITE_A', value: 'real' }]), [
      { path: 'src/App.tsx', content: 'x' },
      { path: KEYS_FILE_PATH, content: 'VITE_A=real\n' },
    ]);
  });

  it('never writes a secret key or the connection into the keys file', () => {
    const files = [{ path: 'src/App.tsx', content: 'x' }];
    assert.deepEqual(
      withKeysFile(files, [
        { name: 'STRIPE_SECRET_KEY', value: 'sk_live_1' },
        { name: 'SUPABASE_ACCESS_TOKEN', value: 'sbp_1' },
      ]),
      files,
    );
    assert.deepEqual(
      withKeysFile(files, [
        { name: 'STRIPE_SECRET_KEY', value: 'sk_live_1' },
        { name: 'VITE_A', value: 'pub' },
      ]),
      [...files, { path: KEYS_FILE_PATH, content: 'VITE_A=pub\n' }],
    );
  });

  it('reads the names the code asks for from .env.example', () => {
    assert.deepEqual(
      requestedKeyNames([
        {
          path: '.env.example',
          content:
            '# Maps\nVITE_MAPS_KEY=\nexport VITE_STRIPE_KEY=\nSECRET=\nVITE_MAPS_KEY=\nnot a line\n',
        },
      ]),
      ['VITE_MAPS_KEY', 'VITE_STRIPE_KEY'],
    );
    assert.deepEqual(
      requestedKeyNames([{ path: 'src/a.ts', content: '' }]),
      [],
    );
  });

  it('reads secret names and asks for the connection with a supabase folder', () => {
    assert.deepEqual(
      requestedKeyNames([
        { path: '.env.example', content: 'VITE_SUPABASE_URL=\nSTRIPE=\n' },
        {
          path: SECRETS_EXAMPLE_PATH,
          content:
            'STRIPE_SECRET_KEY=\nVITE_NOT_HERE=\nSUPABASE_URL=\nSTRIPE_SECRET_KEY=\n',
        },
      ]),
      ['VITE_SUPABASE_URL', 'STRIPE_SECRET_KEY', 'SUPABASE_ACCESS_TOKEN'],
    );
  });
});
