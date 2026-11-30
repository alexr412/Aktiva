import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebase/admin-server';
import { IdempotencyConflictError, recordGeoapifyServerTransaction } from './usage-tracker';

const request = {
  uid: 'synthetic-user', service: 'geocoding' as const,
  params: { text: 'Cuxhaven' }, responseData: { features: [{}] }, usageEventId: 'synthetic-event',
};

function mockTransaction(t: any, existing: Record<string, object> = {}) {
  assert.ok(adminDb);
  const reads: string[] = [];
  const writes: { collection: string; method: string; data: Record<string, any> }[] = [];
  t.mock.method(adminDb, 'runTransaction', async (run: any) => run({
    async get(ref: { path: string }) {
      assert.equal(writes.length, 0, 'Firestore rejects reads after any queued write');
      const collection = ref.path.split('/')[0];
      reads.push(collection);
      return { exists: collection in existing, data: () => existing[collection] };
    },
    set(ref: { path: string }, data: Record<string, any>) {
      writes.push({ collection: ref.path.split('/')[0], method: 'set', data });
    },
    update(ref: { path: string }, data: Record<string, any>) {
      writes.push({ collection: ref.path.split('/')[0], method: 'update', data });
    },
  }));
  return { reads, writes };
}

test('usage recording atomically creates or increments all aggregates with reads before writes', async t => {
  for (const dailyExists of [false, true]) {
    for (const monthlyExists of [false, true]) {
      await t.test(`daily=${dailyExists}, monthly=${monthlyExists}`, async sub => {
        const existing = {
          ...(dailyExists ? { usage_daily: { requests: 5 } } : {}),
          ...(monthlyExists ? { user_usage: { requestCount: 2 } } : {}),
        };
        const { reads, writes } = mockTransaction(sub, existing);
        assert.deepEqual(await recordGeoapifyServerTransaction(request), { credits: 1, duplicate: false });
        assert.deepEqual(reads.sort(), ['geoapify_events', 'usage_daily', 'user_usage']);
        assert.equal(writes.length, 3);
        assert.equal(writes[0].data.credits, 1);
        assert.equal(writes[1].method, dailyExists ? 'update' : 'set');
        assert.deepEqual(writes[1].data.requests, dailyExists ? FieldValue.increment(1) : 1);
        assert.equal(writes[2].method, monthlyExists ? 'update' : 'set');
        assert.deepEqual(writes[2].data.geoapifyCredits, monthlyExists ? FieldValue.increment(1) : 1);
      });
    }
  }
});

test('retries do not charge twice and conflicting event IDs cannot overwrite usage', async t => {
  const payloadHash = `${request.uid}_${request.service}_${JSON.stringify(request.params)}`;
  const { reads, writes } = mockTransaction(t, { geoapify_events: { payloadHash, credits: 1 } });
  assert.deepEqual(await recordGeoapifyServerTransaction(request), { credits: 1, duplicate: true });
  await assert.rejects(recordGeoapifyServerTransaction({ ...request, params: { text: 'Berlin' } }), IdempotencyConflictError);
  assert.deepEqual(reads, ['geoapify_events', 'geoapify_events']);
  assert.deepEqual(writes, []);
});

test('provider failures record a request without charging credits', async t => {
  const { writes } = mockTransaction(t);
  assert.deepEqual(await recordGeoapifyServerTransaction({ ...request, isError: true }), { credits: 0, duplicate: false });
  assert.equal(writes[0].data.isError, true);
  assert.equal(writes[1].data.errorCount, 1);
  assert.equal(writes[1].data.credits, 0);
  assert.equal(writes[2].data.successCount, 0);
});
