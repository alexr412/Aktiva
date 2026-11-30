import { getVercelOidcToken } from '@vercel/oidc';
import { ExternalAccountClient } from 'google-auth-library';
import type { Credential } from 'firebase-admin/app';

/** Firestore's gRPC transport expects a plain header map, not auth v10's Headers. */
export function createFirestoreAuthClient(client: { getRequestHeaders: () => Promise<Headers> }) {
  return {
    async getRequestHeaders() {
      return Object.fromEntries((await client.getRequestHeaders()).entries());
    },
  };
}

/** Short-lived GCP credentials; the Vercel assertion is obtained inside each request. */
export function createVercelCredential(audience: string, serviceAccount: string) {
  if (!/^\/\/iam\.googleapis\.com\/projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/.test(audience)) {
    throw new Error('Invalid Firebase federation audience.');
  }
  if (!/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(serviceAccount)) {
    throw new Error('Invalid Firebase federation service account.');
  }
  const client = ExternalAccountClient.fromJSON({
    type: 'external_account',
    audience,
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    token_url: 'https://sts.googleapis.com/v1/token',
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccount}:generateAccessToken`,
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  });
  if (!client) throw new Error('Firebase federation client unavailable.');
  const credential: Credential = {
    async getAccessToken() {
      const result = await client.getAccessToken();
      if (!result.token) throw new Error('Firebase federation returned no access token.');
      return {
        access_token: result.token,
        expires_in: Math.max(1, Math.floor(((client.credentials.expiry_date || Date.now()) - Date.now()) / 1000)),
      };
    },
  };
  return { client, credential, firestoreAuthClient: createFirestoreAuthClient(client) };
}
