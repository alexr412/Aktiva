import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { canManageUsers } from './permissions';

export const PLACE_REVIEW_MIN_VOTES = 20;
export const PLACE_REVIEW_NEGATIVE_RATIO = 0.8;
const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
export function needsPlaceReview(place: any, previous?: any): boolean {
  const up = count(place?.upvotes), down = count(place?.downvotes);
  if (place?.isBlacklisted || up + down < PLACE_REVIEW_MIN_VOTES || down / (up + down) < PLACE_REVIEW_NEGATIVE_RATIO) return false;
  return previous?.status !== 'kept' || down >= count(previous.reviewedDownvotes) + 10;
}

const placeDataSchema = z.object({
  name: z.string().trim().min(1).max(200), address: z.string().max(500),
  categories: z.array(z.string().max(120)).max(40),
  lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180),
}).strict();
const commandSchema = z.object({
  placeId: z.string().min(1).max(500).refine(value => !value.includes('/') && value !== '.' && value !== '..'),
  action: z.enum(['ban', 'restore', 'keep', 'highlight', 'unhighlight']),
  reason: z.string().trim().max(1000).default(''), placeData: placeDataSchema.optional(),
}).strict();

function assertAdminProfile(user: admin.firestore.DocumentData | undefined) {
  if (!user || !canManageUsers(user.role) || user.isBanned === true || user.onboardingCompleted !== true ||
      (user.accountStatus && user.accountStatus !== 'active') || user.suspendedUntil?.toMillis?.() > Date.now()) {
    throw new HttpsError('permission-denied', 'Active administrator account required.');
  }
}
async function assertAdmin(db: admin.firestore.Firestore, uid: string) {
  const snap = await db.collection('users').doc(uid).get();
  const user = snap.data();
  assertAdminProfile(user);
}

export async function syncPlaceReview(db: admin.firestore.Firestore, placeId: string): Promise<void> {
  const placeRef = db.collection('places').doc(placeId), reviewRef = db.collection('place_moderation_reviews').doc(placeId);
  await db.runTransaction(async tx => {
    const [placeSnap, reviewSnap] = await Promise.all([tx.get(placeRef), tx.get(reviewRef)]);
    if (!placeSnap.exists) return;
    const place = placeSnap.data()!, previous = reviewSnap.data();
    if (!needsPlaceReview(place, previous)) return;
    tx.set(reviewRef, {
      placeId, name: typeof place.name === 'string' ? place.name.slice(0, 200) : 'Ort ohne Namen',
      status: 'pending', upvotes: count(place.upvotes), downvotes: count(place.downvotes),
      updatedAt: FieldValue.serverTimestamp(),
      ...(!reviewSnap.exists ? { createdAt: FieldValue.serverTimestamp() } : {}),
    }, { merge: true });
  });
}

export const onPlaceFeedbackWritten = onDocumentWritten({ document: 'places/{placeId}' }, async event => {
  const before = event.data?.before.data(), after = event.data?.after.data();
  if (!after || (before && before.upvotes === after.upvotes && before.downvotes === after.downvotes)) return;
  await syncPlaceReview(admin.firestore(), event.params.placeId);
});

export async function handleAdminModeratePlace(db: admin.firestore.Firestore, uid: string | undefined, input: unknown) {
  if (!uid) throw new HttpsError('unauthenticated', 'Please sign in.');
  await assertAdmin(db, uid);
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError('invalid-argument', 'Invalid place moderation request.');
  const { placeId, action, reason, placeData } = parsed.data;
  if (['ban', 'restore'].includes(action) && reason.length < 3) throw new HttpsError('invalid-argument', 'Please provide a reason.');
  const placeRef = db.collection('places').doc(placeId);
  const policyRef = db.collection('place_feed_policies').doc(placeId);
  const reviewRef = db.collection('place_moderation_reviews').doc(placeId);
  await db.runTransaction(async tx => {
    const [placeSnap, policySnap, callerSnap] = await Promise.all([tx.get(placeRef), tx.get(policyRef), tx.get(db.collection('users').doc(uid))]);
    assertAdminProfile(callerSnap.data());
    const place: admin.firestore.DocumentData | undefined = placeSnap.data() || placeData;
    if (!place) throw new HttpsError('not-found', 'Place metadata required.');
    const previous = policySnap.data() || {};
    const priorBanned = previous.banned === true || (!policySnap.exists && place.isBlacklisted === true);
    const priorHighlighted = previous.highlighted === true || (!policySnap.exists && place.isEditorialHighlight === true);
    const banned = action === 'ban' ? true : action === 'restore' ? false : priorBanned;
    const highlighted = action === 'highlight' ? true : action === 'unhighlight' ? false : priorHighlighted;
    const metadata = placeData || {
      name: typeof place.name === 'string' ? place.name.slice(0, 200) : 'Ort ohne Namen',
      address: typeof place.address === 'string' ? place.address.slice(0, 500) : '',
      categories: Array.isArray(place.categories) ? place.categories.filter((cat: any) => typeof cat === 'string').slice(0, 40) : [],
      ...(Number.isFinite(place.lat) && Number.isFinite(place.lon) ? { lat: place.lat, lon: place.lon } : {}),
    };
    tx.set(policyRef, { placeId, ...metadata, banned, highlighted, updatedAt: FieldValue.serverTimestamp() });
    tx.set(placeRef, { ...(!placeSnap.exists ? metadata : {}), isBlacklisted: banned, isEditorialHighlight: highlighted }, { merge: true });
    if (['ban', 'keep', 'restore'].includes(action)) tx.set(reviewRef, {
      placeId, name: metadata.name, status: banned ? 'banned' : 'kept',
      reviewedDownvotes: count(place.downvotes), upvotes: count(place.upvotes), downvotes: count(place.downvotes),
      reviewedBy: uid, reviewedAt: FieldValue.serverTimestamp(), reason,
    }, { merge: true });
    tx.set(db.collection('admin_audit_logs').doc(), {
      actorUid: uid, action: `place_${action}`, placeId, reason,
      before: { banned: priorBanned, highlighted: priorHighlighted },
      after: { banned, highlighted }, createdAt: FieldValue.serverTimestamp(),
    });
  });
  return { success: true };
}

export const adminModeratePlace = onCall({ region: 'us-central1' }, request => handleAdminModeratePlace(admin.firestore(), request.auth?.uid, request.data));

export const adminListPlaceModeration = onCall({ region: 'us-central1' }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Please sign in.');
  const db = admin.firestore();
  await assertAdmin(db, request.auth.uid);
  // Scan existing high-dislike records too, so pre-deployment votes can enter the queue.
  let candidates = db.collection('places').where('downvotes', '>=', Math.ceil(PLACE_REVIEW_MIN_VOTES * PLACE_REVIEW_NEGATIVE_RATIO)).orderBy('downvotes', 'desc').limit(100);
  const cursorId = request.data?.cursor;
  if (cursorId !== undefined && (typeof cursorId !== 'string' || !cursorId || cursorId.includes('/') || cursorId.length > 500)) throw new HttpsError('invalid-argument', 'Invalid cursor.');
  if (cursorId) { const cursor = await db.collection('places').doc(cursorId).get(); if (cursor.exists) candidates = candidates.startAfter(cursor); }
  const existing = await candidates.get();
  await Promise.all(existing.docs.map(doc => syncPlaceReview(db, doc.id)));
  const [reviews, policies] = await Promise.all([
    db.collection('place_moderation_reviews').where('status', '==', 'pending').limit(200).get(),
    db.collection('place_feed_policies').get(),
  ]);
  return {
    reviews: reviews.docs.map(doc => ({ id: doc.id, ...doc.data() })),
    policies: policies.docs.map(doc => ({ id: doc.id, ...doc.data() })),
    nextCursor: existing.size === 100 ? existing.docs[existing.docs.length - 1].id : null,
    thresholds: { minVotes: PLACE_REVIEW_MIN_VOTES, negativeRatio: PLACE_REVIEW_NEGATIVE_RATIO },
  };
});
