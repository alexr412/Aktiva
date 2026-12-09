import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGeoapifyServerKey } from './provider-config';

function withKeys(server: string | undefined, legacy: string | undefined, check: () => void) {
  const previousServer = process.env.GEOAPIFY_API_KEY;
  const previousLegacy = process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY;
  try {
    if (server === undefined) delete process.env.GEOAPIFY_API_KEY;
    else process.env.GEOAPIFY_API_KEY = server;
    if (legacy === undefined) delete process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY;
    else process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY = legacy;
    check();
  } finally {
    if (previousServer === undefined) delete process.env.GEOAPIFY_API_KEY;
    else process.env.GEOAPIFY_API_KEY = previousServer;
    if (previousLegacy === undefined) delete process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY;
    else process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY = previousLegacy;
  }
}

test('reads and trims the private server credential', () => {
  withKeys('  synthetic-server-key\n', undefined, () => assert.equal(readGeoapifyServerKey(), 'synthetic-server-key'));
});

test('ignores a legacy public credential when the server credential is missing', () => {
  withKeys(undefined, 'synthetic-legacy-key', () => assert.equal(readGeoapifyServerKey(), ''));
});

test('an empty server credential cannot fall back to the public credential', () => {
  withKeys(' \n ', 'synthetic-legacy-key', () => assert.equal(readGeoapifyServerKey(), ''));
});

test('the legacy credential cannot override the private server credential', () => {
  withKeys('synthetic-server-key', 'synthetic-legacy-key', () => assert.equal(readGeoapifyServerKey(), 'synthetic-server-key'));
});

test('missing credentials remain unconfigured', () => {
  withKeys(undefined, undefined, () => assert.equal(readGeoapifyServerKey(), ''));
});
