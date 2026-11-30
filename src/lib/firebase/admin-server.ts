import * as admin from 'firebase-admin';
import { Firestore } from 'firebase-admin/firestore';
import { createVercelCredential } from './vercel-credential';

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.GCP_PROJECT || 'activa-444220';
const audience = process.env.FIREBASE_WIF_AUDIENCE;
const serviceAccount = process.env.FIREBASE_WIF_SERVICE_ACCOUNT;
const federation = process.env.VERCEL && audience && serviceAccount
  ? createVercelCredential(audience, serviceAccount)
  : null;

if (!admin.apps.length) {
  try {
    const serviceAccountVar = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    if (serviceAccountVar) {
      const serviceAccount = JSON.parse(serviceAccountVar);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id || 'activa-444220',
      });
    } else if (federation) {
      admin.initializeApp({ projectId, credential: federation.credential });
    } else {
      admin.initializeApp({ projectId });
    }
  } catch (e) {
    console.warn('[Firebase Admin Server] Initialized with default settings:', e);
  }
}

// The Admin Firestore factory only accepts certificate/ADC credentials. The
// gRPC expects a plain header map; auth v10 returns a Headers instance.
export const adminDb = admin.apps.length
  ? federation ? new Firestore({ projectId, authClient: federation.firestoreAuthClient }) : admin.firestore()
  : null;
export const adminAuth = admin.apps.length ? admin.auth() : null;
export const adminAppCheck = admin.apps.length ? admin.appCheck() : null;
