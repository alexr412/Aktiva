import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExternalAccountClient } from 'google-auth-library';
import { credentials } from '@grpc/grpc-js';
import { createVercelCredential } from './vercel-credential';

const audience = '//iam.googleapis.com/projects/563083929210/locations/global/workloadIdentityPools/activa-vercel/providers/aktiva';
const serviceAccount = 'activa-vercel-api@activa-444220.iam.gserviceaccount.com';

test('Firestore gRPC receives the federated authorization header', async t => {
  const { client, firestoreAuthClient } = createVercelCredential(audience, serviceAccount);
  t.mock.method(client, 'getAccessToken', async () => ({ token: 'synthetic-runtime-token' }));
  const metadata = await credentials.createFromGoogleCredential(firestoreAuthClient).generateMetadata({
    service_url: 'https://firestore.googleapis.com/',
    method_name: '/google.firestore.v1.Firestore/BatchGetDocuments',
  });
  assert.deepEqual(metadata.get('authorization'), ['Bearer synthetic-runtime-token']);
});

test('federation initializes without obtaining a token, with only Google token destinations', async t => {
  let options: any;
  let calls = 0;
  const client = { credentials: { expiry_date: Date.now() + 3600_000 }, getAccessToken: async () => { calls++; return { token: 'synthetic-short-lived-token' }; } };
  t.mock.method(ExternalAccountClient, 'fromJSON', (value: any) => { options = value; return client as any; });
  const result = createVercelCredential(audience, serviceAccount);
  assert.equal(calls, 0);
  assert.equal(options.audience, audience);
  assert.equal(options.token_url, 'https://sts.googleapis.com/v1/token');
  assert.equal(options.service_account_impersonation_url, `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccount}:generateAccessToken`);
  assert.equal(typeof options.subject_token_supplier.getSubjectToken, 'function');
  const token = await result.credential.getAccessToken();
  assert.equal(calls, 1);
  assert.ok(token.expires_in > 3500 && token.expires_in <= 3600);
});

test('federation rejects malformed configuration and missing access tokens', async t => {
  assert.throws(() => createVercelCredential('https://unexpected.example', serviceAccount));
  assert.throws(() => createVercelCredential(audience, 'unexpected@example.com'));
  t.mock.method(ExternalAccountClient, 'fromJSON', () => ({ credentials: {}, getAccessToken: async () => ({}) }) as any);
  await assert.rejects(createVercelCredential(audience, serviceAccount).credential.getAccessToken(), /no access token/);
});
