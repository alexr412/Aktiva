import type { Firestore } from 'firebase-admin/firestore';

/** Removes only data owned by an already deleted Firebase Auth account. */
export async function deleteOwnedPrivateData(db: Firestore, bucket: { deleteFiles(options: { prefix: string }): Promise<unknown> }, uid: string) {
  if (!uid || uid.includes('/')) throw new Error('Invalid deleted user ID.');
  // Exact folder boundaries prevent matching another account with a common prefix.
  await bucket.deleteFiles({ prefix: `users/${uid}/` });
  await bucket.deleteFiles({ prefix: `kyc/${uid}/` });
  for (const collection of ['kycRequests', 'referralCodes', 'usernames']) {
    const field = collection === 'kycRequests' ? 'userId' : 'uid';
    const documents = await db.collection(collection).where(field, '==', uid).get();
    for (const document of documents.docs) await db.recursiveDelete(document.ref);
  }
  await db.recursiveDelete(db.collection('publicProfiles').doc(uid));
  // Firestore's document delete alone does not remove nested private data/lists.
  await db.recursiveDelete(db.collection('users').doc(uid));
}
