import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { createHash } from 'node:crypto';
import { buildPublicActivityPreview } from './activity-preview-policy';
import { enforceRateLimit } from './rate-limit';

export const getPublicActivityPreview = onCall({ maxInstances: 5 }, async (request) => {
  const activityId = request.data?.activityId;
  if (typeof activityId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(activityId)) {
    throw new HttpsError('invalid-argument', 'Invalid activity ID.');
  }
  const requester = createHash('sha256').update(request.rawRequest.ip || 'unknown').digest('hex');
  await enforceRateLimit(requester, 'public_activity_preview', 120, 60);
  const snapshot = await admin.firestore().collection('activities').doc(activityId).get();
  const preview = snapshot.exists ? buildPublicActivityPreview(activityId, snapshot.data()!) : null;
  if (!preview) throw new HttpsError('not-found', 'Activity unavailable.');
  return preview;
});
