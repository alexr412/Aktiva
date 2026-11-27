import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyApiUser } from './verify-api-user';
import { checkDualDistributedRateLimit } from '../rate-limiter';
import { adminDb } from './admin-server';

const request = (authorization = '') => ({ headers: new Headers(authorization ? { authorization } : {}) }) as any;

test('API authorization rejects missing, malformed, expired and revoked sign-ins', async () => {
  let calls = 0;
  const auth = { verifyIdToken: async (_token: string, checkRevoked: boolean) => { calls++; assert.equal(checkRevoked, true); return { uid: 'user-1' }; } } as any;
  for (const header of ['', 'Basic invalid', 'Bearer   ']) assert.equal((await verifyApiUser(request(header), auth)).errorResponse?.status, 401);
  assert.equal(calls, 0);
  assert.equal((await verifyApiUser(request('Bearer valid'), null)).errorResponse?.status, 503);
  assert.equal((await verifyApiUser(request('Bearer expired'), { verifyIdToken: async () => { throw new Error('Expired'); } } as any)).errorResponse?.status, 401);
  assert.equal((await verifyApiUser(request('Bearer valid'), auth)).uid, 'user-1');
  assert.equal(calls, 1);
});

test('database outages close the provider rate limiter', async t => {
  assert.ok(adminDb);
  t.mock.method(adminDb, 'runTransaction', async () => { throw new Error('Synthetic database outage'); });
  const result = await checkDualDistributedRateLimit('synthetic-user', '127.0.0.1');
  assert.equal(result.success, false);
  assert.equal(result.unavailable, true);
});
