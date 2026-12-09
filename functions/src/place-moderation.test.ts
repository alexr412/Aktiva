import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsPlaceReview, syncPlaceReview, handleAdminModeratePlace } from './place-moderation';

const place = { name: 'Synthetic bowling', address: 'Synthetic address', categories: ['entertainment.bowling_alley'], lat: 53.55, lon: 8.58, upvotes: 1, downvotes: 1000 };
function database(role = 'admin') {
  const rows = new Map<string, any>([['users/caller', { role, accountStatus: 'active', onboardingCompleted: true }], ['places/venue', { ...place }]]);
  let auto = 0;
  const ref = (path: string): any => ({ path, id: path.split('/').pop(), get: async () => ({ exists: rows.has(path), data: () => rows.get(path) }) });
  const db: any = {
    collection: (collection: string) => ({ doc: (id?: string) => ref(`${collection}/${id || `auto-${++auto}`}`) }),
    runTransaction: async (run: any) => {
      const writes: any[] = [];
      const result = await run({ get: (target: any) => target.get(), set: (target: any, data: any, options?: any) => writes.push({ target, data, options }) });
      for (const { target, data, options } of writes) rows.set(target.path, options?.merge ? { ...rows.get(target.path), ...data } : data);
      return result;
    },
  };
  return { db, rows };
}

test('review thresholds use actual people counts and capture 1 like / 1000 dislikes', () => {
  assert.equal(needsPlaceReview({ upvotes: 1, downvotes: 1000 }), true);
  assert.equal(needsPlaceReview({ upvotes: 4, downvotes: 16 }), true);
  assert.equal(needsPlaceReview({ upvotes: 4, downvotes: 15 }), false);
  assert.equal(needsPlaceReview({ upvotes: 1, downvotes: 0, weightedDownvotes: 1000 }), false);
  assert.equal(needsPlaceReview({ upvotes: 1000, downvotes: 1 }), false);
  assert.equal(needsPlaceReview({ ...place, isBlacklisted: true }), false);
});

test('repeat vote events update one review, never ban automatically, and respect a previous admin keep decision', async () => {
  const { db, rows } = database();
  await syncPlaceReview(db, 'venue'); await syncPlaceReview(db, 'venue');
  assert.equal(rows.get('place_moderation_reviews/venue').status, 'pending');
  assert.equal(rows.has('place_feed_policies/venue'), false);
  await handleAdminModeratePlace(db, 'caller', { placeId: 'venue', action: 'keep' });
  await syncPlaceReview(db, 'venue');
  assert.equal(rows.get('place_moderation_reviews/venue').status, 'kept');
  rows.set('places/venue', { ...rows.get('places/venue'), downvotes: 1010 });
  await syncPlaceReview(db, 'venue');
  assert.equal(rows.get('place_moderation_reviews/venue').status, 'pending');
});

test('only active admins may ban; user roles, forged fields and unsafe IDs cannot change visibility', async () => {
  for (const role of ['user', 'creator', 'supporter', 'moderator', 'finance']) {
    const { db, rows } = database(role);
    await assert.rejects(handleAdminModeratePlace(db, 'caller', { placeId: 'venue', action: 'ban', reason: 'Synthetic reason' }), (error: any) => error.code === 'permission-denied');
    assert.equal(rows.has('place_feed_policies/venue'), false);
  }
  const { db, rows } = database();
  await assert.rejects(handleAdminModeratePlace(db, undefined, {}), (error: any) => error.code === 'unauthenticated');
  await assert.rejects(handleAdminModeratePlace(db, 'caller', { placeId: '../users', action: 'ban', reason: 'Synthetic reason' }), (error: any) => error.code === 'invalid-argument');
  await assert.rejects(handleAdminModeratePlace(db, 'caller', { placeId: 'venue', action: 'ban' }), (error: any) => error.code === 'invalid-argument');
  rows.set('users/caller', { role: 'admin', isBanned: true, onboardingCompleted: true });
  await assert.rejects(handleAdminModeratePlace(db, 'caller', { placeId: 'venue', action: 'ban', reason: 'Synthetic reason' }), (error: any) => error.code === 'permission-denied');
});

test('ban/restore are transactional, reversible and audited without publishing internal reasons', async () => {
  const { db, rows } = database('superadmin');
  await handleAdminModeratePlace(db, 'caller', { placeId: 'venue', action: 'ban', reason: 'Synthetic private note' });
  assert.equal(rows.get('place_feed_policies/venue').banned, true);
  assert.equal(rows.get('places/venue').isBlacklisted, true);
  assert.equal(rows.get('place_feed_policies/venue').reason, undefined);
  assert.equal(rows.get('place_moderation_reviews/venue').reason, 'Synthetic private note');
  assert.equal([...rows.keys()].filter(key => key.startsWith('admin_audit_logs/')).length, 1);
  await handleAdminModeratePlace(db, 'caller', { placeId: 'venue', action: 'keep' });
  assert.equal(rows.get('place_feed_policies/venue').banned, true, 'Keep is not an implicit unban');
  await handleAdminModeratePlace(db, 'caller', { placeId: 'venue', action: 'restore', reason: 'Synthetic correction' });
  assert.equal(rows.get('place_feed_policies/venue').banned, false);
  assert.equal(rows.get('places/venue').isBlacklisted, false);
});

test('an admin can moderate an unvoted provider spot using a strictly validated snapshot', async () => {
  const { db, rows } = database();
  const { upvotes: _, downvotes: __, ...metadata } = place;
  await handleAdminModeratePlace(db, 'caller', { placeId: 'new-provider-spot', action: 'highlight', placeData: metadata });
  assert.equal(rows.get('place_feed_policies/new-provider-spot').highlighted, true);
  await assert.rejects(handleAdminModeratePlace(db, 'caller', { placeId: 'bad', action: 'highlight', placeData: { ...metadata, upvotes: 9999 } }), (error: any) => error.code === 'invalid-argument');
  assert.equal(rows.has('places/bad'), false);
});

test('reviewing a legacy blacklisted place cannot silently restore it', async () => {
  const { db, rows } = database();
  rows.set('places/venue', { ...place, isBlacklisted: true });
  await handleAdminModeratePlace(db, 'caller', { placeId: 'venue', action: 'keep' });
  assert.equal(rows.get('places/venue').isBlacklisted, true);
  assert.equal(rows.get('place_feed_policies/venue').banned, true);
});
