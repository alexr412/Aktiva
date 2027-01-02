import { randomInt, randomUUID } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { enforceRateLimit } from './rate-limit';
import { sendSupportReceipt } from './support-receipt';

export interface SubmitSupportTicketInput {
  category: 'bug' | 'feedback' | 'account' | 'safety' | 'other';
  subject: string;
  message: string;
  appVersion?: string;
  platform?: 'ios' | 'android' | 'web';
  language?: 'de' | 'en';
}

const ALLOWED_CATEGORIES = ['bug', 'feedback', 'account', 'safety', 'other'];
const ALLOWED_PLATFORMS = ['ios', 'android', 'web'];
const resendApiKey = defineSecret('ACTIVA_REGISTRATION_MAIL_API_KEY');

async function createNumberedTicket(data: DocumentData) {
  const tickets = getFirestore().collection('support_tickets');
  for (let attempt = 0; attempt < 6; attempt++) {
    const ref = tickets.doc(String(randomInt(10_000_000, 100_000_000)));
    try {
      // create is atomic and never replaces an existing ticket with the same number.
      await ref.create(data);
      return ref.id;
    } catch (error) {
      if (error?.code !== 6) throw error; // gRPC ALREADY_EXISTS
    }
  }
  throw new HttpsError('unavailable', 'Eine Ticketnummer konnte gerade nicht vergeben werden.');
}

export const submitSupportTicket = onCall({
  enforceAppCheck: true,
  secrets: [resendApiKey],
  minInstances: 0,
  maxInstances: 1,
  timeoutSeconds: 30,
}, async request => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentifizierung erforderlich.');
  }

  const userId = request.auth.uid;

  // Rate Limiting: Max 5 tickets per user per hour
  await enforceRateLimit(userId, 'submit_support_ticket', 5, 3600);

  const data = (request.data || {}) as Partial<SubmitSupportTicketInput>;
  const { category, subject, message, appVersion, platform } = data;

  if (!category || typeof category !== 'string' || !ALLOWED_CATEGORIES.includes(category)) {
    throw new HttpsError('invalid-argument', 'Ungültige Kategorie.');
  }

  const trimmedSubject = typeof subject === 'string' ? subject.trim() : '';
  if (trimmedSubject.length < 3 || trimmedSubject.length > 100) {
    throw new HttpsError('invalid-argument', 'Der Betreff muss zwischen 3 und 100 Zeichen lang sein.');
  }

  const trimmedMessage = typeof message === 'string' ? message.trim() : '';
  if (trimmedMessage.length < 10 || trimmedMessage.length > 2000) {
    throw new HttpsError('invalid-argument', 'Die Nachricht muss zwischen 10 und 2000 Zeichen lang sein.');
  }

  let cleanPlatform: 'ios' | 'android' | 'web' | undefined;
  if (platform && typeof platform === 'string' && ALLOWED_PLATFORMS.includes(platform)) {
    cleanPlatform = platform as 'ios' | 'android' | 'web';
  }

  let cleanAppVersion: string | undefined;
  if (appVersion && typeof appVersion === 'string') {
    cleanAppVersion = appVersion.trim().slice(0, 20);
  }

  const ticketData = {
    userId,
    category,
    subject: trimmedSubject,
    message: trimmedMessage,
    status: 'open',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    ...(cleanPlatform && { platform: cleanPlatform }),
    ...(cleanAppVersion && { appVersion: cleanAppVersion }),
  };

  const ticketId = await createNumberedTicket(ticketData);
  const ticketNumber = `#${ticketId}`;
  let confirmationEmail: 'sent' | 'unavailable' | 'unverified' = 'unavailable';

  // Report delivery separately from the already saved request.
  try {
    const account = await getAuth().getUser(userId);
    if (account.disabled || !account.emailVerified || !account.email ||
        account.email.toLowerCase() !== request.auth.token.email?.toLowerCase()) {
      confirmationEmail = 'unverified';
    } else {
      const from = process.env.ACTIVA_REGISTRATION_MAIL_FROM?.trim();
      const apiKey = resendApiKey.value();
      if (from && apiKey) {
        const sent = await sendSupportReceipt({ apiKey, from, to: account.email, eventKey: randomUUID() }, {
          ticketNumber,
          subject: trimmedSubject,
          message: trimmedMessage,
          language: data.language,
        });
        if (sent) confirmationEmail = 'sent';
      }
    }
  } catch {
    // Keep ticket content, recipient addresses and provider messages out of logs.
  }
  if (confirmationEmail === 'unavailable') {
    console.warn('Activa support receipt could not be confirmed by the email provider.');
  }

  return {
    success: true,
    message: 'Deine Supportanfrage wurde erfolgreich übermittelt.',
    ticketId,
    ticketNumber,
    confirmationEmail,
  };
});
