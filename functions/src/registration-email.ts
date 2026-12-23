import { randomUUID } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { renderRegistrationEmail } from './registration-email-content';

const resendApiKey = defineSecret('ACTIVA_REGISTRATION_MAIL_API_KEY');
const cooldownMs = 5 * 60 * 1000;
const appLoginUrl = 'https://www.activa-app.com/login';
const resendEndpoint = 'https://api.resend.com/emails';

async function reserveDelivery(uid: string): Promise<boolean> {
  const db = getFirestore();
  const ref = db.collection('rate_limits').doc(`registration-email-${uid}`);
  const now = Date.now();

  return db.runTransaction(async transaction => {
    const reservation = await transaction.get(ref);
    const until = reservation.get('until');
    if (typeof until === 'number' && until > now) return false;

    transaction.set(ref, { until: now + cooldownMs });
    return true;
  });
}

export const sendActivaRegistrationEmail = onCall({
  enforceAppCheck: true,
  secrets: [resendApiKey],
  minInstances: 0,
  maxInstances: 1,
  timeoutSeconds: 30,
}, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in before requesting email verification.');

  const account = await getAuth().getUser(request.auth.uid);
  const tokenEmail = request.auth.token.email;
  if (account.disabled || !account.email || account.email.toLowerCase() !== tokenEmail?.toLowerCase()) {
    throw new HttpsError('permission-denied', 'This account cannot request email verification.');
  }
  if (account.emailVerified) return { status: 'verified' };

  const from = process.env.ACTIVA_REGISTRATION_MAIL_FROM?.trim();
  const apiKey = resendApiKey.value();
  if (!from || !apiKey) return { status: 'firebase' };

  if (!await reserveDelivery(account.uid)) return { status: 'pending' };

  let content;
  try {
    const actionLink = await getAuth().generateEmailVerificationLink(account.email, { url: appLoginUrl });
    content = renderRegistrationEmail(actionLink, request.data?.language);
  } catch {
    console.warn('Could not prepare Activa registration email.');
    return { status: 'firebase' };
  }

  try {
    const response = await fetch(resendEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': randomUUID(),
      },
      body: JSON.stringify({ from, to: [account.email], ...content }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return { status: 'sent' };

    console.warn('Activa registration email was not acknowledged by its provider.', { status: response.status });
    return { status: response.status >= 400 && response.status < 500 && response.status !== 408 ? 'firebase' : 'pending' };
  } catch {
    // The provider may have accepted the email before the network error.
    console.warn('Activa registration email delivery status is unknown.');
    return { status: 'pending' };
  }
});
