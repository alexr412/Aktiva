import { onDocumentCreated, onDocumentUpdated } from "firebase-functions/v2/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import * as admin from 'firebase-admin';
import { generateEmbeddingVector } from './embedding-client';
import { enforceRateLimit } from './rate-limit';
import { parseTimestampMillis } from './limits-policy';

interface ActivityData {
  placeName?: string;
  category?: string;
  description?: string;
  embeddingVector?: any;
}

async function generateVector(text: string): Promise<number[]> {
  if (process.env.FUNCTIONS_EMULATOR === 'true' || process.env.FIREBASE_EMULATOR_HUB || process.env.NODE_ENV === 'test') {
    return new Array(768).fill(0.01);
  }
  try {
    return await generateEmbeddingVector(text);
  } catch (error) {
    console.error("Error generating vector:", error);
    throw error;
  }
}

export const onActivityCreated = onDocumentCreated("activities/{activityId}", async (event) => {
  const snap = event.data;
  if (!snap) return null;

  const data = snap.data() as ActivityData;
  const content = `${data.placeName || ""} ${data.category || ""} ${data.description || ""}`.trim();
  
  if (!content) return null;

  try {
    const vector = await generateVector(content);
    return snap.ref.update({
      embeddingVector: FieldValue.vector(vector)
    });
  } catch (error) {
    console.error("Failed to update activity with embedding", error);
    return null;
  }
});

export const onActivityUpdated = onDocumentUpdated("activities/{activityId}", async (event) => {
  const currData = event.data?.after.data() as ActivityData;

  if (!currData) return null;

  const prevData = event.data?.before.data() as ActivityData;
  const prevContent = `${prevData.placeName || ""} ${prevData.category || ""} ${prevData.description || ""}`.trim();
  const currContent = `${currData.placeName || ""} ${currData.category || ""} ${currData.description || ""}`.trim();

  if (prevContent === currContent && currData.embeddingVector) {
    return null; // no need to update
  }

  if (!currContent) {
    return event.data?.after.ref.update({
      embeddingVector: FieldValue.delete()
    });
  }

  try {
    const vector = await generateVector(currContent);
    return event.data?.after.ref.update({
      embeddingVector: FieldValue.vector(vector)
    });
  } catch (error) {
    console.error("Failed to update activity with embedding", error);
    return null;
  }
});

export const getSearchVector = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Bitte melde dich an.');
  const uid = request.auth.uid;
  const queryText = request.data?.queryText;
  if (typeof queryText !== 'string' || !queryText.trim() || queryText.length > 200) {
    throw new HttpsError('invalid-argument', 'The function must be called with a valid string "queryText".');
  }

  const db = admin.firestore();
  const profile = (await db.collection('users').doc(uid).get()).data();
  const suspendedUntil = parseTimestampMillis(profile?.suspendedUntil);
  if (!profile || profile.onboardingCompleted === false || profile.isBanned === true || profile.disabled === true ||
      ['banned', 'deleted', 'disabled'].includes(profile.accountStatus) ||
      (profile.accountStatus === 'suspended' && (suspendedUntil === null || !Number.isFinite(suspendedUntil) || suspendedUntil > Date.now())) ||
      (suspendedUntil !== null && suspendedUntil > Date.now())) {
    throw new HttpsError('permission-denied', 'Dein Konto ist für die Suche nicht freigegeben.');
  }
  await enforceRateLimit(uid, 'vector_search', 20, 60);

  try {
    const vector = await generateVector(queryText);
    
    const coll = db.collection('activities');
    const vectorQuery = coll.findNearest('embeddingVector', FieldValue.vector(vector), {
      limit: 10,
      distanceMeasure: 'COSINE'
    });
    
    const snapshot = await vectorQuery.get();
    const results = snapshot.docs.filter(doc => {
      const data = doc.data();
      return data.status === 'active' && (!(data.isPrivate === true || data.visibility === 'private') || data.participantIds?.includes(uid));
    }).map(doc => {
      const data = doc.data();
      delete data.embeddingVector;
      // Convert timestamps to primitive values for JSON transmission or send them as objects
      if (data.createdAt && typeof data.createdAt.toMillis === 'function') {
        data.createdAtMillis = data.createdAt.toMillis();
      }
      return { id: doc.id, ...data };
    });
    
    return { results };
  } catch (error) {
    console.error("Error in getSearchVector:", error);
    throw new HttpsError('internal', 'Unable to generate search vector.');
  }
});
