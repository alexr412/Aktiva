import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deleteOwnedPrivateData } from './deleted-user-private-data';

test('account cleanup removes nested private data, KYC and public projections within exact ownership boundaries', async () => {
  const prefixes: string[] = [];
  const deleted: string[] = [];
  const queries: any[] = [];
  const db = {
    collection: (collection: string) => ({
      doc: (id: string) => `${collection}/${id}`,
      where: (field: string, operator: string, uid: string) => { queries.push([collection, field, operator, uid]); return { get: async () => ({ docs: [{ ref: `${collection}/owned` }] }) }; },
    }),
    recursiveDelete: async (ref: string) => { deleted.push(ref); },
  } as any;
  await deleteOwnedPrivateData(db, { deleteFiles: async ({ prefix }) => { prefixes.push(prefix); } }, 'user-12');
  assert.deepEqual(prefixes, ['users/user-12/', 'kyc/user-12/']);
  assert.deepEqual(queries, [['kycRequests', 'userId', '==', 'user-12'], ['referralCodes', 'uid', '==', 'user-12'], ['usernames', 'uid', '==', 'user-12']]);
  assert.deepEqual(deleted, ['kycRequests/owned', 'referralCodes/owned', 'usernames/owned', 'publicProfiles/user-12', 'users/user-12']);
});

test('cleanup surfaces failures for retry and rejects unsafe owner paths before deleting anything', async () => {
  let calls = 0;
  const bucket = { deleteFiles: async () => { calls++; throw new Error('Synthetic storage outage'); } };
  await assert.rejects(deleteOwnedPrivateData({} as any, bucket, '../other'));
  assert.equal(calls, 0);
  await assert.rejects(deleteOwnedPrivateData({} as any, bucket, 'deleted-user'), /storage outage/);
});
