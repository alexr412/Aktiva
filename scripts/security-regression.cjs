const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { homedir } = require('node:os');
const { createRequire } = require('node:module');

const projectId = 'demo-aktiva-security';
const host = '127.0.0.1';
const port = 9119;
process.env.GCLOUD_PROJECT = projectId;
process.env.GOOGLE_CLOUD_PROJECT = projectId;
process.env.FIRESTORE_EMULATOR_HOST = `${host}:${port}`;
process.env.FUNCTIONS_EMULATOR = 'true';

const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, collection, setDoc, updateDoc, serverTimestamp, setLogLevel } = require('firebase/firestore');
setLogLevel('silent');
const functionsRequire = createRequire(resolve('functions/package.json'));
const admin = functionsRequire('firebase-admin');
const emulatorDirectory = join(homedir(), '.cache/firebase/emulators');
assert.ok(existsSync(emulatorDirectory), 'Install the Firestore emulator before running this test.');
const emulatorJar = readdirSync(emulatorDirectory).find(name => /^cloud-firestore-emulator-v.*\.jar$/.test(name));
assert.ok(emulatorJar, 'Install the Firestore emulator before running this test.');
assert.ok(existsSync('firestore.rules'));
const emulator = spawn('java', ['-Duser.language=en', '-Duser.country=US', '-jar', join(emulatorDirectory, emulatorJar),
  '--host', host, '--port', String(port), '--project_id', projectId, '--rules', resolve('firestore.rules')],
  { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let startup = '';
const ready = new Promise((resolveReady, reject) => {
  const receive = chunk => {
    startup += chunk.toString();
    if (startup.includes('Dev App Server is now running')) resolveReady();
  };
  emulator.stdout.on('data', receive);
  emulator.stderr.on('data', receive);
  emulator.once('error', reject);
  emulator.once('exit', code => reject(new Error(`Emulator exited (${code}). ${startup.slice(-1000)}`)));
});

async function run() {
  await ready;
  const environment = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: readFileSync('firestore.rules', 'utf8') } });
  const app = admin.initializeApp({ projectId, storageBucket: `${projectId}.appspot.com` });
  const database = app.firestore();
  const active = { role: 'user', accountStatus: 'active', onboardingCompleted: true, kycStatus: 'unverified' };
  const hostPreview = { uid: 'host', displayName: 'Synthetic host' };
  const base = { hostId: 'host', title: 'Synthetic meetup', status: 'active', isPaid: false, price: 0, joinMode: 'direct',
    maxParticipants: 8, participantIds: ['host'], participantsPreview: [hostPreview], participantDetails: { host: { displayName: 'Host' } },
    placeAddress: 'Private synthetic address', lat: 53.5, lon: 8.5, placeId: 'custom', stats: { pushJoins: 0, views: 12 }, completionVotes: [] };
  try {
    await database.doc('users/host').set({ ...active, kycStatus: 'verified', escrowBalance: 900, fiatBalance: 0, balancesInCents: true });
    await database.doc('users/other').set(active);
    await database.doc('users/banned').set({ ...active, isBanned: true });
    await database.doc('users/legacy').set({ role: 'user' });
    await database.doc('users/spot-admin').set({ ...active, role: 'admin' });
    await database.doc('places/review-spot').set({ name: 'Synthetic review spot', address: 'Synthetic address', categories: ['entertainment.cinema'], lat: 53.55, lon: 8.58, upvotes: 1, downvotes: 1000 });
    await database.doc('activities/free').set(base);
    await database.doc('spot_catalogs/index').set({ version: 1 });
    const guest = environment.unauthenticatedContext().firestore();
    const other = environment.authenticatedContext('other').firestore();
    const missing = environment.authenticatedContext('missing').firestore();
    const banned = environment.authenticatedContext('banned').firestore();
    await assertFails(getDoc(doc(guest, 'activities/free')));
    await assertFails(getDocs(collection(guest, 'activities')));
    await assertFails(getDoc(doc(missing, 'activities/free')));
    await assertFails(getDoc(doc(missing, 'spot_catalogs/index')));
    await assertFails(getDoc(doc(banned, 'activities/free')));
    await assertSucceeds(getDoc(doc(other, 'activities/free')));
    await assertSucceeds(getDoc(doc(environment.authenticatedContext('legacy').firestore(), 'spot_catalogs/index')));
    console.log('PASS anonymous reads, missing profiles and bans are blocked; existing accounts work.');

    const spotModeration = require('../functions/src/place-moderation.ts');
    await spotModeration.syncPlaceReview(database, 'review-spot');
    assert.equal((await database.doc('place_moderation_reviews/review-spot').get()).data().status, 'pending');
    await assertFails(getDoc(doc(other, 'place_moderation_reviews/review-spot')));
    const spotAdmin = environment.authenticatedContext('spot-admin').firestore();
    await assertSucceeds(getDoc(doc(spotAdmin, 'place_moderation_reviews/review-spot')));
    await assert.rejects(spotModeration.handleAdminModeratePlace(database, 'other', { placeId: 'review-spot', action: 'ban', reason: 'Synthetic reason' }), error => error.code === 'permission-denied');
    await spotModeration.handleAdminModeratePlace(database, 'spot-admin', { placeId: 'review-spot', action: 'ban', reason: 'Synthetic private admin reason' });
    const policyPath = 'place_feed_policies/review-spot';
    await assertSucceeds(getDoc(doc(other, policyPath)));
    await assertFails(getDoc(doc(guest, policyPath)));
    await assertFails(getDoc(doc(banned, policyPath)));
    await assertFails(updateDoc(doc(other, policyPath), { banned: false }));
    await assertFails(updateDoc(doc(spotAdmin, policyPath), { banned: false }));
    await assertFails(updateDoc(doc(other, 'places/review-spot'), { isBlacklisted: false }));
    await assertFails(updateDoc(doc(spotAdmin, 'place_moderation_reviews/review-spot'), { status: 'kept' }));
    await spotModeration.handleAdminModeratePlace(database, 'spot-admin', { placeId: 'review-spot', action: 'restore', reason: 'Synthetic corrected decision' });
    assert.equal((await database.doc(policyPath).get()).data().banned, false);
    console.log('PASS critical feedback queues a review; only active admin callable can ban or restore globally; rules block forged policy/review writes.');

    const joinPayload = { participantIds: ['host', 'other'], participantsPreview: [hostPreview, { uid: 'other', displayName: 'Other' }],
      participantDetails: { host: base.participantDetails.host, other: { displayName: 'Other' } }, lastInteractionAt: serverTimestamp() };
    const target = doc(other, 'activities/free');
    for (const attack of [{ hostId: 'other' }, { isPaid: true, price: 10 }, { placeAddress: 'Changed' },
      { participantsPreview: [{ uid: 'host', displayName: 'Forged' }, joinPayload.participantsPreview[1]] },
      { participantDetails: { host: { displayName: 'Forged' }, other: {} } },
      { stats: { views: 0 } }, { participantDetails: { host: base.participantDetails.host, other: { isPremium: true } } }]) {
      await assertFails(updateDoc(target, { ...joinPayload, ...attack }));
    }
    await assertFails(updateDoc(target, { participantIds: [], participantsPreview: [], participantDetails: {}, status: 'cancelled' }));
    await assertSucceeds(updateDoc(target, joinPayload));
    await assertFails(updateDoc(target, { completionVotes: ['other'], hostId: 'other' }));
    await assertSucceeds(updateDoc(target, { completionVotes: ['other'] }));
    console.log('PASS legitimate join and completion vote; host, payment, preview and membership tampering denied.');

    await database.doc('activities/capped').set({ ...base, participantIds: ['host', 'a', 'b', 'c', 'd'],
      participantsPreview: [hostPreview, ...['a', 'b', 'c', 'd'].map(uid => ({ uid }))] });
    await assertSucceeds(updateDoc(doc(other, 'activities/capped'), {
      participantIds: ['host', 'a', 'b', 'c', 'd', 'other'],
      participantDetails: joinPayload.participantDetails,
    }));
    console.log('PASS joining remains possible after the five-person preview is full.');

    const kycUrl = `https://firebasestorage.googleapis.com/v0/b/${projectId}.appspot.com/o/kyc%2Fother%2Fidentity_document.jpg?alt=media&token=synthetic`;
    const request = { userId: 'other', documentUrl: kycUrl, status: 'pending', submittedAt: serverTimestamp() };
    await assertFails(setDoc(doc(other, 'kycRequests/forged-owner'), { ...request, userId: 'host' }));
    await assertFails(setDoc(doc(other, 'kycRequests/forged-file'), { ...request, documentUrl: kycUrl.replace('%2Fother%2F', '%2Fhost%2F') }));
    await assertFails(setDoc(doc(other, 'kycRequests/forged-status'), { ...request, status: 'approved' }));
    await assertFails(setDoc(doc(other, 'kycRequests/extra-fields'), { ...request, approved: true }));
    await assertFails(setDoc(doc(other, 'kycRequests/valid'), request));
    await database.doc('kycRequests/valid').set({ ...request, submittedAt: admin.firestore.FieldValue.serverTimestamp() });
    const payments = require('../functions/src/payments.ts');
    const storage = app.storage();
    storage.bucket = () => ({ file: () => ({ getMetadata: async () => [{ contentType: 'image/jpeg', size: '100' }] }) });
    await payments.onKycRequestCreated.run({ data: await database.doc('kycRequests/valid').get() });
    assert.equal((await database.doc('users/other').get()).data().kycStatus, 'pending');
    await database.doc('users/other').update({ kycStatus: 'verified' });
    await payments.onKycRequestCreated.run({ data: await database.doc('kycRequests/valid').get() });
    assert.equal((await database.doc('users/other').get()).data().kycStatus, 'verified');
    console.log('PASS new KYC requests are blocked; stale triggers cannot reset verified users.');

    for (const [id, handler, uid] of [['paid-cancel', payments.secureCancelActivity, 'host'], ['paid-leave', payments.secureLeaveActivity, 'other']]) {
      await database.doc('users/host').update({ escrowBalance: 900 });
      await database.doc(`activities/${id}`).set({ ...base, isPaid: true, price: 10, participantIds: ['host', 'other'], participantsPreview: joinPayload.participantsPreview });
      await database.doc(`chats/${id}`).set({ participantIds: ['host', 'other'], participantDetails: { host: {}, other: {} }, unreadCount: {} });
      const call = { auth: { uid }, data: { activityId: id, operationId: `security-${id}` } };
      await handler.run(call);
      await handler.run(call);
      assert.equal((await database.doc('users/host').get()).data().escrowBalance, 0);
      const refunds = await database.collection('refunds').where('activityId', '==', id).get();
      assert.equal(refunds.size, 1);
      assert.equal(refunds.docs[0].data().amountCents, 1000);
    }
    console.log('PASS paid cancellation and leave use real Firestore transactions and issue one refund on retry.');

    const { buildPublicActivityPreview } = require('../functions/src/activity-preview-policy.ts');
    const preview = buildPublicActivityPreview('free', { ...base, activityDate: admin.firestore.Timestamp.now() });
    assert.equal(preview.participantCount, 1);
    for (const field of ['participantIds', 'participantDetails', 'participantsPreview', 'placeAddress', 'lat', 'lon', 'hostId', 'price']) {
      assert.equal(field in preview, false, `${field} leaked into preview`);
    }
    assert.equal(buildPublicActivityPreview('cancelled', { ...base, status: 'cancelled' }), null);
    assert.equal(buildPublicActivityPreview('private', { ...base, isPrivate: true }), null);
    const { getPublicActivityPreview } = require('../functions/src/activity-preview.ts');
    const publicResult = await getPublicActivityPreview.run({ data: { activityId: 'free' }, rawRequest: { ip: '127.0.0.1' } });
    assert.equal(publicResult.title, base.title);
    assert.equal('participantIds' in publicResult, false);
    console.log('PASS public callable returns only the approved preview fields.');

    const { getSearchVector } = require('../functions/src/embeddings.ts');
    await assert.rejects(getSearchVector.run({ data: { queryText: 'Synthetic' } }), error => error.code === 'unauthenticated');
    for (const uid of ['missing', 'banned']) {
      await assert.rejects(getSearchVector.run({ auth: { uid }, data: { queryText: 'Synthetic' } }), error => error.code === 'permission-denied');
    }
    await assert.rejects(getSearchVector.run({ auth: { uid: 'other' }, data: { queryText: 'x'.repeat(201) } }), error => error.code === 'invalid-argument');
    const embeddingVector = admin.firestore.FieldValue.vector(Array(768).fill(0.01));
    for (const [id, extra] of [['search-public', {}], ['search-private', { isPrivate: true }], ['search-cancelled', { status: 'cancelled' }]]) {
      await database.doc(`activities/${id}`).set({ ...base, embeddingVector, ...extra });
    }
    const search = await getSearchVector.run({ auth: { uid: 'other' }, data: { queryText: 'Synthetic' } });
    assert.ok(search.results.some(item => item.id === 'search-public'));
    assert.equal(search.results.some(item => ['search-private', 'search-cancelled'].includes(item.id)), false);
    assert.equal(search.results.some(item => 'embeddingVector' in item), false);
    console.log('PASS vector search requires an eligible user and excludes private or cancelled meetings.');
  } finally {
    await environment.cleanup();
    await app.delete();
  }
}

const deadline = setTimeout(() => { console.error(startup.slice(-1500)); emulator.kill(); process.exit(1); }, 120000);
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { clearTimeout(deadline); emulator.kill(); });
