import assert from 'assert';
import * as fs from 'fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, getDoc, getDocs, deleteDoc, writeBatch, serverTimestamp, arrayUnion, Timestamp } from 'firebase/firestore';
import { ref, uploadBytes, deleteObject, getBytes } from 'firebase/storage';
import { changeSupportStatus, countActiveSupportTickets, supportInboxQuery } from './src/lib/firebase/support-tickets';

const PROJECT_ID = 'demo-aktiva-rules';

export async function runFirestoreRulesTests() {
  const hostEnv = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = hostEnv.split(':');
  const port = parseInt(portStr || '8080', 10);

  console.log(`Initializing rules test environment on ${host}:${port}...`);
  
  let testEnv: any;
  try {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port,
        rules: fs.readFileSync('firestore.rules', 'utf8'),
      },
      storage: {
        host: '127.0.0.1',
        port: 9199,
        rules: fs.readFileSync('storage.rules', 'utf8'),
      }
    });
  } catch (err: any) {
    console.error('Failed to initialize test environment. Is the emulator running?');
    console.error(err);
    throw err;
  }

  // Helper to write documents bypassing rules (to set up fixtures)
  async function seedDoc(path: string, data: any) {
    await testEnv.withSecurityRulesDisabled(async (context: any) => {
      const db = context.firestore();
      const docRef = doc(db, path);
      await setDoc(docRef, data);
    });
  }

  // Clean the database before running tests
  await testEnv.clearFirestore();

  console.log('--- STARTING FIRESTORE SECURITY RULES TESTS ---');

  // ==========================================
  // A. users/{userId} Create Rules
  // ==========================================
  {
    console.log('Running Suite A: users/{userId} create tests...');
    
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    const validSignupPayload = {
      uid: 'alice',
      displayName: 'Alice Test',
      email: 'alice@example.com',
      photoURL: null,
      onboardingCompleted: false,
      friends: [],
      friendRequestsSent: [],
      friendRequestsReceived: [],
      hiddenEntityIds: [],
      activeTabs: ['Sights', 'Nature', 'Restaurants'],
      likedTags: [],
      dislikedTags: [],
      categoryAffinities: {},
      isPremium: false,
      isSupporter: false,
      isCreator: false,
      tokens: 0,
      successfulFreeHosts: 0,
      fiatBalance: 0,
      escrowBalance: 0,
      balancesInCents: true,
      successfulReferrals: 0,
      averageRating: 0,
      ratingCount: 0,
      kycStatus: 'unverified',
      blacklist: { soft: [], hard: [] },
      proximitySettings: { enabled: false, radiusKm: 5 },
      role: 'user',
      isBanned: false
    };

    // 1. Allow: Owner creates current valid signup payload
    await assertSucceeds(setDoc(doc(aliceDb, 'users/alice'), validSignupPayload));

    // Reset database for isolated checks
    await testEnv.clearFirestore();

    // 2. Deny: Non-owner creates user doc
    await assertFails(setDoc(doc(bobDb, 'users/alice'), validSignupPayload));
    await assertFails(setDoc(doc(guestDb, 'users/alice'), validSignupPayload));

    // 3. Deny: fiatBalance > 0
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, fiatBalance: 1 }));

    // 4. Deny: escrowBalance > 0
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, escrowBalance: 1 }));

    // 5. Deny: balancesInCents == false
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, balancesInCents: false }));

    // 6. Deny: role != "user"
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, role: 'admin' }));

    // 7. Deny: isAdmin == true
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, isAdmin: true }));

    // 8. Deny: isBanned == true
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, isBanned: true }));

    // 9. Deny: kycStatus == "verified"
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, kycStatus: 'verified' }));

    // 10. Deny: premium/supporter/creator self-grant
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, isPremium: true }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, isSupporter: true }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, isCreator: true }));

    // 11. Deny: tokens/successfulFreeHosts/rating counters > 0
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, tokens: 1 }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, successfulFreeHosts: 1 }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, averageRating: 1 }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), { ...validSignupPayload, ratingCount: 1 }));
  }

  // ==========================================
  // B. users/{userId} Update Rules
  // ==========================================
  {
    console.log('Running Suite B: users/{userId} update tests...');
    await testEnv.clearFirestore();

    const initialUser = {
      uid: 'alice',
      displayName: 'Alice Test',
      email: 'alice@example.com',
      photoURL: null,
      onboardingCompleted: false,
      friends: [],
      friendRequestsSent: [],
      friendRequestsReceived: [],
      hiddenEntityIds: [],
      activeTabs: ['Sights', 'Nature', 'Restaurants'],
      likedTags: [],
      dislikedTags: [],
      categoryAffinities: {},
      isPremium: false,
      isSupporter: false,
      isCreator: false,
      tokens: 5,
      successfulFreeHosts: 0,
      fiatBalance: 0,
      escrowBalance: 0,
      balancesInCents: true,
      successfulReferrals: 0,
      averageRating: 0,
      ratingCount: 0,
      kycStatus: 'unverified',
      blacklist: { soft: [], hard: [] },
      proximitySettings: { enabled: false, radiusKm: 5 },
      role: 'user',
      isBanned: false
    };

    // Seed document with rules disabled
    await seedDoc('users/alice', initialUser);
    await seedDoc('users/adminUser', { uid: 'adminUser', role: 'admin', isBanned: false });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const adminDb = testEnv.authenticatedContext('adminUser').firestore();

    // 1. Allow: owner updates safe profile fields only
    console.log('Testing B.1: owner updates safe profile fields...');
    await assertSucceeds(updateDoc(doc(aliceDb, 'users/alice'), { displayName: 'Alice Updated' }));
    console.log('Testing B.1b: proximitySettings update fails...');
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { proximitySettings: { enabled: true, radiusKm: 10 } }));

    // 2. Deny: owner mutation of system fields
    console.log('Testing B.2: owner system field mutations...');
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { role: 'admin' }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { isAdmin: true }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { isBanned: true }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { fiatBalance: 100 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { escrowBalance: 100 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { balancesInCents: false }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { kycStatus: 'verified' }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { isPremium: true }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { isSupporter: true }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { isCreator: true }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { pointsBalance: 100 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { pointsLifetime: 100 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { level: 5 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { referralCode: 'BADCODE' }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { referredBy: 'someone' }));

    // 2.1 Tokens: Owner token decrement tests
    console.log('Testing B.2.1: token update by client denied...');
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tokens: 4 })); // direct client token update denied
    console.log('Testing B.2.1b: token increment fails...');
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tokens: 6 })); // increment by 1 (denied)
    console.log('Testing B.2.1c: token decrement by 2 fails...');
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tokens: 2 })); // decrement by 2 (denied)
    console.log('Testing B.2.1d: token negative fails...');
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tokens: -1 })); // negative value (denied)
    console.log('Testing B.2.1e: non-owner token update fails...');
    await assertFails(updateDoc(doc(bobDb, 'users/alice'), { tokens: 3 })); // non-owner update (denied)

    // 3. Deny: non-owner updates
    console.log('Testing B.3: non-owner updates fail...');
    await assertFails(updateDoc(doc(bobDb, 'users/alice'), { displayName: 'Bob Hack' }));

    // 4. Deny: direct admin client update of system fields (must fail in hardened architecture)
    console.log('Testing B.4: direct admin client update of kycStatus fails...');
    await assertFails(updateDoc(doc(adminDb, 'users/alice'), { kycStatus: 'verified' }));
  }

  // ==========================================
  // C. telemetry_events Create Rules
  // ==========================================
  {
    console.log('Running Suite C: telemetry_events create tests...');
    await testEnv.clearFirestore();

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    const validTelemetryEvent = {
      entity_id: 'place123',
      event_type: 'click',
      event_value: 1,
      timestamp: '2026-06-04T12:00:00Z',
      user_id: 'alice',
      
      // legacy compat fields
      placeId: 'place123',
      interactionType: 'click',
      value: 1,
      userId: 'alice'
    };

    // 1. Allow: authenticated user writes valid current dual-schema telemetry payload for own uid
    await assertSucceeds(setDoc(doc(aliceDb, 'telemetry_events/ev1'), validTelemetryEvent));

    // 2. Deny: unauthenticated create
    await assertFails(setDoc(doc(guestDb, 'telemetry_events/ev2'), validTelemetryEvent));

    // 3. Deny: user_id / userId mismatch
    await assertFails(setDoc(doc(aliceDb, 'telemetry_events/ev3'), { ...validTelemetryEvent, user_id: 'bob' }));
    await assertFails(setDoc(doc(aliceDb, 'telemetry_events/ev4'), { ...validTelemetryEvent, userId: 'bob' }));
    await assertFails(setDoc(doc(bobDb, 'telemetry_events/ev5'), validTelemetryEvent));

    // 4. Deny: missing canonical fields
    const missingType = { ...validTelemetryEvent };
    delete (missingType as any).event_type;
    await assertFails(setDoc(doc(aliceDb, 'telemetry_events/ev6'), missingType));

    // 5. Deny: invalid event_type
    await assertFails(setDoc(doc(aliceDb, 'telemetry_events/ev7'), { ...validTelemetryEvent, event_type: 'view' }));

    // 6. Deny: non-numeric event_value
    await assertFails(setDoc(doc(aliceDb, 'telemetry_events/ev8'), { ...validTelemetryEvent, event_value: 'one' }));

    // 7. Deny: extra arbitrary keys outside allowlist
    await assertFails(setDoc(doc(aliceDb, 'telemetry_events/ev9'), { ...validTelemetryEvent, extra_field: 'leak' }));
  }

  // ==========================================
  // D. Paid Activities Write Gating & Free Activities Flow
  // ==========================================
  {
    console.log('Running Suite D: paid activities client write rules...');
    await testEnv.clearFirestore();

    const initialPaidActivity = {
      id: 'actPaid',
      hostId: 'host1',
      isPaid: true,
      price: 1000,
      participantIds: ['host1', 'user1'],
      participantsPreview: [{ uid: 'host1' }, { uid: 'user1' }],
      status: 'active',
      joinMode: 'direct'
    };

    const initialFreeActivity = {
      id: 'actFree',
      hostId: 'host1',
      isPaid: false,
      price: 0,
      participantIds: ['host1', 'user1'],
      participantsPreview: [{ uid: 'host1' }, { uid: 'user1' }],
      status: 'active',
      joinMode: 'direct'
    };

    await seedDoc('activities/actPaid', initialPaidActivity);
    await seedDoc('activities/actFree', initialFreeActivity);
    await seedDoc('chats/actPaid', { activityId: 'actPaid', hostId: 'host1', participantIds: ['host1', 'user1'] });
    await seedDoc('chats/actFree', { activityId: 'actFree', hostId: 'host1', participantIds: ['host1', 'user1'] });
    await seedDoc('users/host1', { uid: 'host1', onboardingCompleted: true, isBanned: false, role: 'user', tokens: 5 });
    await seedDoc('users/user1', { uid: 'user1', onboardingCompleted: true, isBanned: false, role: 'user', tokens: 5 });
    await seedDoc('users/bob', { uid: 'bob', onboardingCompleted: true, isBanned: false, role: 'user', tokens: 5 });

    const hostDb = testEnv.authenticatedContext('host1').firestore();
    const userDb = testEnv.authenticatedContext('user1').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    // 1. Paid Activity Direct Mutation Blocked
    // Host attempts direct updates to forbidden financial/participant keys
    console.log('Testing assertion 1...');
    await assertFails(updateDoc(doc(hostDb, 'activities/actPaid'), { participantIds: ['host1'] }));
    console.log('Testing assertion 2...');
    await assertFails(updateDoc(doc(hostDb, 'activities/actPaid'), { status: 'completed' }));
    
    // Participant attempts direct update to participantIds
    console.log('Testing assertion 3...');
    await assertFails(updateDoc(doc(userDb, 'activities/actPaid'), { participantIds: ['host1'] }));

    // Host updates safe metadata (title/desc)
    console.log('Testing assertion 4...');
    await assertSucceeds(updateDoc(doc(hostDb, 'activities/actPaid'), { title: 'New Paid Title' }));

    // 2. Free Activity Direct Update Permitted
    // Host cancels free activity directly (allowed by host edit check)
    console.log('Testing assertion 5...');
    await assertSucceeds(updateDoc(doc(hostDb, 'activities/actFree'), { status: 'cancelled' }));

    // Leaving is server-owned so membership and chat cleanup stay atomic.
    console.log('Testing assertion 6...');
    await seedDoc('activities/actFree', initialFreeActivity);
    await assertFails(updateDoc(doc(userDb, 'activities/actFree'), {
      participantIds: ['host1'],
      participantsPreview: [{ uid: 'host1' }],
      participantDetails: { user1: null }
    }));

    // Non-participant cannot join directly (must be host or already in participantIds to write)
    console.log('Testing assertion 7...');
    await assertFails(updateDoc(doc(bobDb, 'activities/actFree'), {
      participantIds: ['host1', 'user1', 'bob'],
      participantsPreview: [{ uid: 'host1' }, { uid: 'user1' }, { uid: 'bob' }]
    }));
  }

  // ==========================================
  // E. Subcollection activities/{activityId}/participants/{participantId}
  // ==========================================
  {
    console.log('Running Suite E: activity participant subcollection tests...');
    await testEnv.clearFirestore();

    const freeActivity = {
      id: 'actFree',
      hostId: 'host1',
      isPaid: false,
      participantIds: ['host1', 'user1']
    };

    const paidActivity = {
      id: 'actPaid',
      hostId: 'host1',
      isPaid: true,
      participantIds: ['host1', 'user1']
    };

    await seedDoc('activities/actFree', freeActivity);
    await seedDoc('activities/actPaid', paidActivity);
    await seedDoc('chats/actFree', { activityId: 'actFree', hostId: 'host1', participantIds: ['host1', 'user1'] });
    await seedDoc('chats/actPaid', { activityId: 'actPaid', hostId: 'host1', participantIds: ['host1', 'user1'] });
    await seedDoc('users/host1', { uid: 'host1', onboardingCompleted: true, isBanned: false, role: 'user' });
    await seedDoc('users/user1', { uid: 'user1', onboardingCompleted: true, isBanned: false, role: 'user' });
    await seedDoc('users/bob', { uid: 'bob', onboardingCompleted: true, isBanned: false, role: 'user' });

    const userDb = testEnv.authenticatedContext('user1').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    // 1. Allow: participant owner writes valid participant doc for free activity only if parent participantIds contains participantId
    await assertSucceeds(setDoc(doc(userDb, 'activities/actFree/participants/user1'), { 
      uid: 'user1',
      checkInStatus: 'pending',
      hasReviewed: false,
      joinedAt: '2026-06-04' 
    }));

    // 2. Deny: non-owner write
    await assertFails(setDoc(doc(bobDb, 'activities/actFree/participants/user1'), { 
      uid: 'user1',
      checkInStatus: 'pending',
      hasReviewed: false,
      joinedAt: '2026-06-04' 
    }));

    // 3. Deny: missing parent activity
    await assertFails(setDoc(doc(userDb, 'activities/actMissing/participants/user1'), { 
      uid: 'user1',
      checkInStatus: 'pending',
      hasReviewed: false,
      joinedAt: '2026-06-04' 
    }));

    // 4. Deny: participantId not in parent participantIds
    await assertFails(setDoc(doc(bobDb, 'activities/actFree/participants/bob'), { 
      uid: 'bob',
      checkInStatus: 'pending',
      hasReviewed: false,
      joinedAt: '2026-06-04' 
    }));

    // 5. Deny: paid activity participant subcollection write
    await assertFails(setDoc(doc(userDb, 'activities/actPaid/participants/user1'), { 
      uid: 'user1',
      checkInStatus: 'pending',
      hasReviewed: false,
      joinedAt: '2026-06-04' 
    }));
  }

  // ==========================================
  // F. Backend-owned Collections Gating
  // ==========================================
  {
    console.log('Running Suite F: backend-owned collections gating tests...');
    await testEnv.clearFirestore();

    await seedDoc('users/adminUser', { uid: 'adminUser', role: 'admin', isBanned: false });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const adminDb = testEnv.authenticatedContext('adminUser').firestore();

    // 1. refunds
    // Client creation denied
    await assertFails(setDoc(doc(aliceDb, 'refunds/ref1'), { amount: 100 }));
    // Admin update denied, client update denied (read is allowed for own UID)
    await seedDoc('refunds/ref1', { userId: 'alice', amount: 100 });
    await assertSucceeds(getDoc(doc(aliceDb, 'refunds/ref1')));
    await assertFails(updateDoc(doc(aliceDb, 'refunds/ref1'), { amount: 200 }));
    await assertFails(updateDoc(doc(adminDb, 'refunds/ref1'), { status: 'processed' }));

    // 2. payoutRequests
    // Client creation denied
    await assertFails(setDoc(doc(aliceDb, 'payoutRequests/pay1'), { amount: 50 }));
    // Client read allowed, state update denied. Admin client update denied
    await seedDoc('payoutRequests/pay1', { userId: 'alice', amount: 50, status: 'pending' });
    await assertSucceeds(getDoc(doc(aliceDb, 'payoutRequests/pay1')));
    await assertFails(updateDoc(doc(aliceDb, 'payoutRequests/pay1'), { status: 'approved' }));
    await assertFails(updateDoc(doc(adminDb, 'payoutRequests/pay1'), { status: 'approved' }));

    // 3. financial_ledger
    // All client writes (create/update/delete) denied even for admins
    await assertFails(setDoc(doc(aliceDb, 'financial_ledger/led1'), { amount: 100 }));
    await assertFails(setDoc(doc(adminDb, 'financial_ledger/led1'), { amount: 100 }));

    // 4. processed_operations & failed_operations
    // All client writes denied
    await assertFails(setDoc(doc(aliceDb, 'processed_operations/op1'), { done: true }));
    await assertFails(setDoc(doc(aliceDb, 'failed_operations/fail1'), { error: 'failed' }));
  }

  // ==========================================
  // G. places/{placeId} activityCount Rules
  // ==========================================
  /*
  {
    console.log('Running Suite G: places/{placeId} activityCount tests...');
    await testEnv.clearFirestore();

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    // Seed user profile
    await seedDoc('users/alice', { uid: 'alice', role: 'user', isBanned: false });

    // Seed a place
    await seedDoc('places/place1', { name: 'Musterplatz', activityCount: 2 });

    // 1. Deny: direct client activityCount update on places is Cloud Functions owned
    await assertFails(updateDoc(doc(aliceDb, 'places/place1'), { activityCount: 3 }));

    // 2. Deny: direct client activityCount update on places is Cloud Functions owned
    await assertFails(updateDoc(doc(aliceDb, 'places/place1'), { activityCount: 1 }));

    // 3. Deny: authenticated user increments/decrements by more than 1
    await assertFails(updateDoc(doc(aliceDb, 'places/place1'), { activityCount: 4 }));
    await assertFails(updateDoc(doc(aliceDb, 'places/place1'), { activityCount: 0 }));

    // 4. Deny: negative activityCount
    await seedDoc('places/placeZero', { name: 'ZeroPlace', activityCount: 0 });
    await assertFails(updateDoc(doc(aliceDb, 'places/placeZero'), { activityCount: -1 }));

    // 5. Deny: change other protected place fields (like communityScore)
    await assertFails(updateDoc(doc(aliceDb, 'places/place1'), { communityScore: 100 }));

    // 6. Deny: unauthenticated update
    await assertFails(updateDoc(doc(guestDb, 'places/place1'), { activityCount: 3 }));
  }
  */

  // ==========================================
  // H. Batch Creation of Activity, Chat and Participant
  // ==========================================
  {
    console.log('Running Suite H: Batch Creation tests...');
    await testEnv.clearFirestore();

    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    // Seed Alice user profile
    await seedDoc('users/alice', { uid: 'alice', onboardingCompleted: true, isBanned: false, role: 'user', tokens: 5 });

    // Helper to generate a valid template activity creation payload for Suite H
    function getValidSuiteHActivity(hostId: string) {
      return {
        title: 'Batch Activity',
        placeName: 'Batch Place',
        activityDate: new Date(Date.now() + 3600 * 1000),
        hostId: hostId,
        hostName: 'Alice Host',
        hostPhotoURL: null,
        participantIds: [hostId],
        participantsPreview: [{ uid: hostId, displayName: 'Alice Host', photoURL: null }],
        createdAt: serverTimestamp(),
        lastInteractionAt: serverTimestamp(),
        isCustomActivity: true,
        isTimeFlexible: false,
        category: 'Sport',
        description: 'Batch event',
        status: 'active',
        completionVotes: [],
        isBoosted: false,
        boostedAt: null,
        isPaid: false,
        price: 0,
        upvotes: 0,
        downvotes: 0,
        userVotes: {},
        globalScore: 0,
        reportCount: 0,
        avgRating: 0,
        reviewCount: 0,
        stats: { impressions: 0, pushJoins: 0, referralJoins: 0 },
        participantDetails: {
          [hostId]: {
            displayName: 'Alice Host',
            photoURL: null,
            isPremium: false,
            isSupporter: false,
            checkInStatus: 'pending',
            hasReviewed: false
          }
        },
        categories: ['Sport'],
        isUserEvent: true,
        sourceType: 'activity',
        creationSource: 'community'
      };
    }

    // 1. Allow: Valid batch creation of activity, chat and participant for free activity
    {
      const batch = writeBatch(aliceDb);
      const activityRef = doc(aliceDb, 'activities/batchAct1');
      const chatRef = doc(aliceDb, 'chats/batchAct1');
      const pRef = doc(aliceDb, 'activities/batchAct1/participants/alice');

      batch.set(activityRef, getValidSuiteHActivity('alice'));
      batch.set(chatRef, {
        activityId: 'batchAct1',
        hostId: 'alice',
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: ['alice'],
        lastMessage: null,
        placeName: 'Batch Place',
        categories: ['Sport'],
        participantDetails: {
          alice: { displayName: 'Alice Host', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { alice: 0 }
      });
      batch.set(pRef, {
        uid: 'alice',
        displayName: 'Alice Host',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });

      // Phase 1.2: Direct client creation of activities is blocked; batch commit fails
      await assertFails(batch.commit());
    }

    // 2. Deny: Batch creation where participant is a different user
    {
      const batch = writeBatch(aliceDb);
      const activityRef = doc(aliceDb, 'activities/batchAct2');
      const pRef = doc(aliceDb, 'activities/batchAct2/participants/bob');

      const wrongPayload = getValidSuiteHActivity('alice');
      wrongPayload.participantIds = ['bob']; // Violates participantIds == [request.auth.uid]
      batch.set(activityRef, wrongPayload);
      batch.set(pRef, {
        uid: 'bob',
        displayName: 'Bob User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });

      await assertFails(batch.commit());
    }

    // 3. Deny: Batch creation of chat with wrong hostId/createdBy
    {
      const batch = writeBatch(aliceDb);
      const activityRef = doc(aliceDb, 'activities/batchAct3');
      const chatRef = doc(aliceDb, 'chats/batchAct3');
      const pRef = doc(aliceDb, 'activities/batchAct3/participants/alice');

      batch.set(activityRef, getValidSuiteHActivity('alice'));
      batch.set(chatRef, {
        activityId: 'batchAct3',
        hostId: 'bob', // Violates chat.hostId == request.auth.uid
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: ['alice'],
        lastMessage: null,
        placeName: 'Batch Place',
        categories: ['Sport'],
        participantDetails: {
          alice: { displayName: 'Alice Host', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { alice: 0 }
      });
      batch.set(pRef, {
        uid: 'alice',
        displayName: 'Alice Host',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });

      await assertFails(batch.commit());
    }
  }

  // ==========================================
  // I. Chat & Message Security Rules
  // ==========================================
  {
    console.log('Running Suite I: chats/{chatId}/messages/{messageId} tests...');
    await testEnv.clearFirestore();

    // Setup: seed user profiles
    await seedDoc('users/alice', { uid: 'alice', displayName: 'Alice Participant', role: 'user', isBanned: false });
    await seedDoc('users/bob', { uid: 'bob', displayName: 'Bob Host', role: 'user', isBanned: false });
    await seedDoc('users/charlie', { uid: 'charlie', displayName: 'Charlie Stranger', role: 'user', isBanned: false });
    await seedDoc('users/adminUser', { uid: 'adminUser', role: 'admin', isBanned: false });

    // Setup: seed activities
    await seedDoc('activities/act1', {
      id: 'act1',
      hostId: 'bob',
      isPaid: false,
      participantIds: ['bob', 'alice'],
      status: 'active'
    });
    await seedDoc('activities/actCompleted', {
      id: 'actCompleted',
      hostId: 'bob',
      isPaid: false,
      participantIds: ['bob', 'alice'],
      status: 'completed'
    });
    await seedDoc('activities/actCancelled', {
      id: 'actCancelled',
      hostId: 'bob',
      isPaid: false,
      participantIds: ['bob', 'alice'],
      status: 'cancelled'
    });
    await seedDoc('activities/actBlacklisted', {
      id: 'actBlacklisted',
      hostId: 'bob',
      isPaid: false,
      participantIds: ['bob', 'alice'],
      status: 'blacklisted'
    });

    // Setup: seed chats
    await seedDoc('chats/act1', {
      id: 'act1',
      activityId: 'act1',
      hostId: 'bob',
      participantIds: ['bob', 'alice']
    });
    await seedDoc('chats/actCompleted', {
      id: 'actCompleted',
      activityId: 'actCompleted',
      hostId: 'bob',
      participantIds: ['bob', 'alice']
    });
    await seedDoc('chats/actCancelled', {
      id: 'actCancelled',
      activityId: 'actCancelled',
      hostId: 'bob',
      participantIds: ['bob', 'alice']
    });
    await seedDoc('chats/actBlacklisted', {
      id: 'actBlacklisted',
      activityId: 'actBlacklisted',
      hostId: 'bob',
      participantIds: ['bob', 'alice']
    });
    await seedDoc('chats/dm1', {
      id: 'dm1',
      participantIds: ['bob', 'alice']
    });
    await seedDoc('chats/missingActChat', {
      id: 'missingActChat',
      activityId: 'missingAct',
      hostId: 'bob',
      participantIds: ['bob', 'alice']
    });

    // Setup: seed messages
    await seedDoc('chats/act1/messages/msgAlice1', {
      text: 'Hello, this is Alice!',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: new Date(),
      isPremium: false
    });
    await seedDoc('chats/act1/messages/msgAliceToDelete', {
      text: 'To delete by Alice',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: new Date(),
      isPremium: false
    });
    await seedDoc('chats/act1/messages/msgAliceToHostDelete', {
      text: 'To delete by Host',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: new Date(),
      isPremium: false
    });
    await seedDoc('chats/act1/messages/msgAliceToAdminDelete', {
      text: 'To delete by Admin',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: new Date(),
      isPremium: false
    });
    await seedDoc('chats/act1/messages/msgBob1', {
      text: 'Hello, this is Bob!',
      senderId: 'bob',
      senderName: 'Bob Host',
      sentAt: new Date(),
      isPremium: false
    });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();
    const adminDb = testEnv.authenticatedContext('adminUser').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    // --- POSITIVE TESTS ---

    // 1. Participant reads own chat & messages
    await assertSucceeds(getDoc(doc(aliceDb, 'chats/act1')));
    await assertSucceeds(getDoc(doc(aliceDb, 'chats/act1/messages/msgAlice1')));

    // 2. Participant cannot create normal message directly with serverTimestamp
    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/newMsg1'), {
      text: 'Good morning!',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // 2.b. Participant cannot create system join/leave message directly
    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/systemJoin1'), {
      text: 'Alice has joined',
      senderId: 'alice',
      senderName: 'Alice Participant',
      senderPhotoURL: 'system:join',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/systemLeave1'), {
      text: 'Alice has left',
      senderId: 'alice',
      senderName: 'Alice Participant',
      senderPhotoURL: 'system:leave',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // 3. Participant edits their own message (changing allowed fields only)
    await assertSucceeds(updateDoc(doc(aliceDb, 'chats/act1/messages/msgAlice1'), {
      text: 'Hello, this is Alice (edited)!',
      isEdited: true,
      editedAt: serverTimestamp()
    }));

    // 4. Participant deletes their own message
    await assertSucceeds(deleteDoc(doc(aliceDb, 'chats/act1/messages/msgAliceToDelete')));

    // 5. Host deletes a message in their activity's chat
    await assertSucceeds(deleteDoc(doc(bobDb, 'chats/act1/messages/msgAliceToHostDelete')));

    // 6. Admin deletes a message without being a participant
    await assertSucceeds(deleteDoc(doc(adminDb, 'chats/act1/messages/msgAliceToAdminDelete')));

    // 7. Direct Message without activityId is also blocked for normal client direct write
    await assertFails(setDoc(doc(aliceDb, 'chats/dm1/messages/dmMsg1'), {
      text: 'Direct message text',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // --- NEGATIVE TESTS ---

    // 1. Unauth reads or writes
    await assertFails(getDoc(doc(guestDb, 'chats/act1/messages/msgAlice1')));
    await assertFails(setDoc(doc(guestDb, 'chats/act1/messages/guestMsg'), {
      text: 'Guest text',
      senderId: 'guest',
      sentAt: serverTimestamp()
    }));

    // 2. Non-participant reads
    await assertFails(getDoc(doc(charlieDb, 'chats/act1/messages/msgAlice1')));

    // 3. Non-participant writes
    await assertFails(setDoc(doc(charlieDb, 'chats/act1/messages/charlieMsg'), {
      text: 'Charlie text',
      senderId: 'charlie',
      sentAt: serverTimestamp()
    }));

    // 4. Participant writes with mismatched senderId
    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/fakeSender'), {
      text: 'Spoofed sender',
      senderId: 'bob',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // 5. Participant manipulates sentAt timestamp
    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/fakeTime'), {
      text: 'Spoofed time',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: new Date(1000000),
      isPremium: false
    }));

    // 6. Participant writes text exceeding 2000 characters
    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/tooLong'), {
      text: 'a'.repeat(2001),
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // 7. Participant writes empty / whitespace-only text
    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/empty'), {
      text: '',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));
    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/onlyWhitespace'), {
      text: '   \n  \t ',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // 8. Participant inserts disallowed fields
    await assertFails(setDoc(doc(aliceDb, 'chats/act1/messages/extraField'), {
      text: 'Safe text',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false,
      customAdminFlag: true
    }));

    // 9. Participant edits someone else's message
    await assertFails(updateDoc(doc(aliceDb, 'chats/act1/messages/msgBob1'), {
      text: 'Alice updates Bob\'s text'
    }));

    // 10. Participant edits immutable fields
    await assertFails(updateDoc(doc(aliceDb, 'chats/act1/messages/msgAlice1'), {
      text: 'Valid edit',
      senderId: 'bob'
    }));
    await assertFails(updateDoc(doc(aliceDb, 'chats/act1/messages/msgAlice1'), {
      text: 'Valid edit',
      isPremium: true
    }));
    await assertFails(updateDoc(doc(aliceDb, 'chats/act1/messages/msgAlice1'), {
      text: 'Valid edit',
      sentAt: serverTimestamp()
    }));

    // 11. Non-host participant deletes someone else's message
    await assertFails(deleteDoc(doc(charlieDb, 'chats/act1/messages/msgAlice1')));
    await assertFails(deleteDoc(doc(aliceDb, 'chats/act1/messages/msgBob1')));

    // 12. Removed participant (no longer in participantIds) cannot write
    // Setup: seed a chat with alice removed
    await seedDoc('chats/act1_removedAlice', {
      id: 'act1_removedAlice',
      activityId: 'act1',
      hostId: 'bob',
      participantIds: ['bob']
    });
    await assertFails(setDoc(doc(aliceDb, 'chats/act1_removedAlice/messages/msgAliceRemoved'), {
      text: 'Alice removed text',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // 13. Completed / Cancelled / Blacklisted activity chats are not writable
    await assertFails(setDoc(doc(aliceDb, 'chats/actCompleted/messages/msgCompleted'), {
      text: 'Completed text',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));
    await assertFails(setDoc(doc(aliceDb, 'chats/actCancelled/messages/msgCancelled'), {
      text: 'Cancelled text',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));
    await assertFails(setDoc(doc(aliceDb, 'chats/actBlacklisted/messages/msgBlacklisted'), {
      text: 'Blacklisted text',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // 14. Missing activity on activity-based chat is not writable
    await assertFails(setDoc(doc(aliceDb, 'chats/missingActChat/messages/msgMissingAct'), {
      text: 'Missing act text',
      senderId: 'alice',
      senderName: 'Alice Participant',
      sentAt: serverTimestamp(),
      isPremium: false
    }));

    // 15. unreadCount updates and chat metadata updates validations (Phase 0)
    await seedDoc('chats/testUnread', {
      id: 'testUnread',
      participantIds: ['alice', 'bob'],
      unreadCount: { alice: 3, bob: 2 }
    });

    // A. User can set their own unreadCount to 0 (markChatAsRead)
    await assertSucceeds(updateDoc(doc(aliceDb, 'chats/testUnread'), {
      'unreadCount.alice': 0
    }));

    // B. User cannot set someone else's unreadCount to 0
    await assertFails(updateDoc(doc(aliceDb, 'chats/testUnread'), {
      'unreadCount.bob': 0
    }));

    // C. User cannot arbitrarily set someone else's unreadCount to an arbitrary number
    await assertFails(updateDoc(doc(aliceDb, 'chats/testUnread'), {
      'unreadCount.bob': 100
    }));

    // D. Non-participants cannot edit chat metadata or unreadCount
    await assertFails(updateDoc(doc(charlieDb, 'chats/testUnread'), {
      'unreadCount.alice': 0
    }));
    await assertFails(updateDoc(doc(charlieDb, 'chats/testUnread'), {
      lastActivityAt: serverTimestamp()
    }));

    // E. Message metadata update which increments others' unreadCount is blocked for the client
    // bob is sender (uid = bob), alice is other user. alice unreadCount: old value is 3
    await seedDoc('chats/testUnread', {
      id: 'testUnread',
      participantIds: ['alice', 'bob'],
      unreadCount: { alice: 3, bob: 2 }
    });
    
    await assertFails(updateDoc(doc(bobDb, 'chats/testUnread'), {
      lastMessage: {
        text: 'Hello from Bob',
        senderName: 'Bob Host',
        sentAt: serverTimestamp()
      },
      lastActivityAt: serverTimestamp(),
      'unreadCount.alice': 4
    }));

    // F. Incrementing by other than 1 is also blocked
    await assertFails(updateDoc(doc(bobDb, 'chats/testUnread'), {
      lastMessage: {
        text: 'Hello from Bob again',
        senderName: 'Bob Host',
        sentAt: serverTimestamp()
      },
      lastActivityAt: serverTimestamp(),
      'unreadCount.alice': 10
    }));
  }

  // ==========================================
  // J. Profile & Social Actions Security Rules
  // ==========================================
  {
    console.log('Running Suite J: Profile & Social Actions Security Rules...');
    await testEnv.clearFirestore();

    const alicePayload = {
      uid: 'alice',
      displayName: 'Alice User',
      email: 'alice@example.com',
      friends: [],
      friendRequestsSent: [],
      friendRequestsReceived: [],
      isBanned: false,
      blacklist: { soft: [], hard: [] }
    };

    const bobPayload = {
      uid: 'bob',
      displayName: 'Bob User',
      email: 'bob@example.com',
      friends: [],
      friendRequestsSent: [],
      friendRequestsReceived: [],
      isBanned: false,
      blacklist: { soft: [], hard: [] }
    };

    const charliePayload = {
      uid: 'charlie',
      displayName: 'Charlie Stranger',
      email: 'charlie@example.com',
      friends: [],
      friendRequestsSent: [],
      friendRequestsReceived: [],
      isBanned: false,
      blacklist: { soft: [], hard: [] }
    };

    const davePayload = {
      uid: 'dave',
      displayName: 'Dave Banned',
      email: 'dave@example.com',
      friends: [],
      friendRequestsSent: [],
      friendRequestsReceived: [],
      isBanned: true,
      blacklist: { soft: [], hard: [] }
    };

    await seedDoc('users/alice', alicePayload);
    await seedDoc('users/bob', bobPayload);
    await seedDoc('users/charlie', charliePayload);
    await seedDoc('users/dave', davePayload);

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    // 1. Allow: User reads own profile
    await assertSucceeds(getDoc(doc(aliceDb, 'users/alice')));

    // 2. Deny: User reads another profile directly (blocked by lockdown, must use Cloud Function)
    await assertFails(getDoc(doc(aliceDb, 'users/bob')));

    // 3. Deny: Guest reads profile
    await assertFails(getDoc(doc(guestDb, 'users/alice')));

    // 4. Deny: Read banned user
    await assertFails(getDoc(doc(aliceDb, 'users/dave')));

    // 5. Block: Seed Alice blocking Bob (hard)
    await seedDoc('users/alice', { ...alicePayload, blacklist: { soft: [], hard: ['bob'] } });
    
    // 5.1 Bob reads Alice profile (denied: Bob is blocked by Alice)
    await assertFails(getDoc(doc(bobDb, 'users/alice')));

    // 5.2 Alice reads Bob profile (denied: Alice blocked Bob)
    await assertFails(getDoc(doc(aliceDb, 'users/bob')));

    // Reset block status for social tests
    await seedDoc('users/alice', alicePayload);

    // 6. Deny: Direct social updates blocked (must use Cloud Function)
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { friendRequestsSent: ['bob'] }));
    await assertFails(updateDoc(doc(aliceDb, 'users/bob'), { friendRequestsReceived: ['alice'] }));

    // Setup state for Bob accepting Alice request
    await seedDoc('users/alice', { ...alicePayload, friendRequestsSent: ['bob'] });
    await seedDoc('users/bob', { ...bobPayload, friendRequestsReceived: ['alice'] });

    // 7. Deny: Bob accepts Alice friend request directly (blocked: must use Cloud Function)
    await assertFails(updateDoc(doc(bobDb, 'users/bob'), { friendRequestsReceived: [], friends: ['alice'] }));
    await assertFails(updateDoc(doc(bobDb, 'users/alice'), { friendRequestsSent: [], friends: ['bob'] }));

    // 8. Deny: social write to random field (Alice tries to write to Bob's fiatBalance)
    await assertFails(updateDoc(doc(aliceDb, 'users/bob'), { fiatBalance: 100 }));

    // 9. Deny: Social update inserts foreign UID (Alice adds charlie to Bob's friendRequestsReceived)
    await assertFails(updateDoc(doc(aliceDb, 'users/bob'), { friendRequestsReceived: ['charlie'] }));

    // 10. Deny: Social update inserts multiple UIDs (overwriting array)
    await assertFails(updateDoc(doc(aliceDb, 'users/bob'), { friendRequestsReceived: ['alice', 'charlie'] }));

    // 11. Deny: Blocked user Bob cannot send friend request to Alice
    // Alice blocks Bob:
    await seedDoc('users/alice', { ...alicePayload, blacklist: { soft: [], hard: ['bob'] } });
    await assertFails(updateDoc(doc(bobDb, 'users/alice'), { friendRequestsReceived: ['bob'] }));
  }

  // ==========================================
  // K. Wallet & Balance Security Rules
  // ==========================================
  {
    console.log('Running Suite K: Wallet & Balance Security Rules...');
    await testEnv.clearFirestore();

    const alicePayload = {
      uid: 'alice',
      displayName: 'Alice WalletOwner',
      email: 'alice@example.com',
      tokens: 10,
      fiatBalance: 5000,
      escrowBalance: 2000,
      balancesInCents: true,
      pointsBalance: 150,
      role: 'user',
      isBanned: false
    };

    const bobPayload = {
      uid: 'bob',
      displayName: 'Bob User',
      email: 'bob@example.com',
      tokens: 5,
      fiatBalance: 0,
      escrowBalance: 0,
      balancesInCents: true,
      pointsBalance: 0,
      role: 'user',
      isBanned: false
    };

    // Seed base documents
    await seedDoc('users/alice', alicePayload);
    await seedDoc('users/bob', bobPayload);
    
    // Seed subcollections
    await seedDoc('users/alice/tokenTransactions/tx1', { userId: 'alice', amount: 1, type: 'earn_ad_watch' });
    await seedDoc('users/alice/pointsLedger/pt1', { points: 10, type: 'event_created' });
    
    // Seed payout and refund requests
    await seedDoc('payoutRequests/payAlice', { userId: 'alice', amount: 50, status: 'pending' });
    await seedDoc('refunds/refAlice', { userId: 'alice', amount: 20, status: 'pending' });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    // 1. Owner can read own wallet/transactions data
    await assertSucceeds(getDoc(doc(aliceDb, 'users/alice')));
    await assertSucceeds(getDoc(doc(aliceDb, 'users/alice/tokenTransactions/tx1')));
    await assertSucceeds(getDoc(doc(aliceDb, 'users/alice/pointsLedger/pt1')));
    await assertSucceeds(getDoc(doc(aliceDb, 'payoutRequests/payAlice')));
    await assertSucceeds(getDoc(doc(aliceDb, 'refunds/refAlice')));

    // 2. Foreign user cannot read wallet/transactions data
    await assertFails(getDoc(doc(bobDb, 'users/alice/tokenTransactions/tx1')));
    await assertFails(getDoc(doc(bobDb, 'users/alice/pointsLedger/pt1')));
    await assertFails(getDoc(doc(bobDb, 'payoutRequests/payAlice')));
    await assertFails(getDoc(doc(bobDb, 'refunds/refAlice')));

    // 3. Guest cannot read wallet/transactions data
    await assertFails(getDoc(doc(guestDb, 'users/alice')));
    await assertFails(getDoc(doc(guestDb, 'users/alice/tokenTransactions/tx1')));
    await assertFails(getDoc(doc(guestDb, 'users/alice/pointsLedger/pt1')));
    await assertFails(getDoc(doc(guestDb, 'payoutRequests/payAlice')));
    await assertFails(getDoc(doc(guestDb, 'refunds/refAlice')));

    // 4. Owner cannot directly increment balance fields
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tokens: 11 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { fiatBalance: 5100 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { escrowBalance: 2100 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { pointsBalance: 160 }));

    // 5. Owner cannot change other's balances
    await assertFails(updateDoc(doc(aliceDb, 'users/bob'), { tokens: 6 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/bob'), { fiatBalance: 100 }));

    // 6. Owner cannot manipulate payout/refund status
    await assertFails(updateDoc(doc(aliceDb, 'payoutRequests/payAlice'), { status: 'approved' }));
    await assertFails(updateDoc(doc(aliceDb, 'refunds/refAlice'), { status: 'completed' }));

    // 7. Direct client create of payout/refund/ledger docs is blocked
    await assertFails(setDoc(doc(aliceDb, 'payoutRequests/newPay'), { userId: 'alice', amount: 50, status: 'pending' }));
    await assertFails(setDoc(doc(aliceDb, 'refunds/newRef'), { userId: 'alice', amount: 20, status: 'pending' }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice/tokenTransactions/newTx'), { userId: 'alice', amount: 1, type: 'earn_ad_watch' }));
    await assertFails(setDoc(doc(aliceDb, 'users/alice/pointsLedger/newPt'), { points: 10, type: 'event_created' }));

    // 8. Direct client token updates are locked (Cloud Functions owned)
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tokens: 9 }));
  }

  // ==========================================
  // L. Admin & Moderation Rules
  // ==========================================
  {
    console.log('Running Suite L: Admin & Moderation Rules...');
    await testEnv.clearFirestore();

    await seedDoc('users/alice', { uid: 'alice', role: 'user', isBanned: false });
    await seedDoc('users/bob', { uid: 'bob', role: 'user', isBanned: false });
    await seedDoc('users/adminUser', { uid: 'adminUser', role: 'admin', isBanned: false });

    // Seed a creator application and report
    await seedDoc('creator_applications/appAlice', { userId: 'alice', status: 'pending' });
    await seedDoc('reports/rep1', { reporterId: 'alice', reportedEntityId: 'act1', status: 'pending' });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const adminDb = testEnv.authenticatedContext('adminUser').firestore();

    // Alice can create report with her own UID as reporterId and status 'open'
    await assertSucceeds(setDoc(doc(aliceDb, 'reports/newRep1'), {
      reporterId: 'alice',
      reportedEntityId: 'act123',
      entityType: 'activity',
      reason: 'inappropriate',
      status: 'open',
      createdAt: serverTimestamp()
    }));

    // Alice cannot create report with Bob's UID
    await assertFails(setDoc(doc(aliceDb, 'reports/newRep2'), {
      reporterId: 'bob',
      reportedEntityId: 'act123',
      entityType: 'activity',
      reason: 'inappropriate',
      status: 'pending',
      createdAt: serverTimestamp()
    }));

    // Alice cannot create report with invalid status
    await assertFails(setDoc(doc(aliceDb, 'reports/newRep3'), {
      reporterId: 'alice',
      reportedEntityId: 'act123',
      entityType: 'activity',
      reason: 'inappropriate',
      status: 'resolved',
      createdAt: serverTimestamp()
    }));

    // Alice cannot read reports
    await assertFails(getDoc(doc(aliceDb, 'reports/rep1')));

    // Admin can read reports
    await assertSucceeds(getDoc(doc(adminDb, 'reports/rep1')));

    // 2. Creator applications direct client operations (Callable function is Source of Truth)
    // Normal user attempting direct create with valid values => DENIED
    await assertFails(setDoc(doc(aliceDb, 'creator_applications/newApp1'), {
      userId: 'alice',
      userDisplayName: 'Alice',
      averageRating: 4.5,
      activitiesCount: 20,
      ratingCount: 10,
      status: 'pending',
      createdAt: serverTimestamp()
    }));

    // Normal user attempting direct create with manipulated values => DENIED
    await assertFails(setDoc(doc(aliceDb, 'creator_applications/newApp2'), {
      userId: 'alice',
      userDisplayName: 'Alice',
      averageRating: 5.0,
      activitiesCount: 999,
      ratingCount: 999,
      status: 'pending',
      createdAt: serverTimestamp()
    }));

    // Normal user attempting to modify existing application => DENIED
    await assertFails(updateDoc(doc(aliceDb, 'creator_applications/appAlice'), {
      averageRating: 5.0
    }));

    // Normal user attempting to delete application => DENIED
    await assertFails(deleteDoc(doc(aliceDb, 'creator_applications/appAlice')));

    // Alice can read her own application
    await assertSucceeds(getDoc(doc(aliceDb, 'creator_applications/appAlice')));

    // Bob cannot read Alice's application
    await assertFails(getDoc(doc(bobDb, 'creator_applications/appAlice')));

    // Admin can read, client update denied
    await assertSucceeds(getDoc(doc(adminDb, 'creator_applications/appAlice')));
    await assertFails(updateDoc(doc(adminDb, 'creator_applications/appAlice'), { status: 'approved' }));
  }

  // ==========================================
  // M. Storage Security Rules
  // ==========================================
  {
    console.log('Running Suite M: Storage Security Rules...');
    await testEnv.clearFirestore();

    // Seed profiles for Admin check (using firestore fallback)
    await seedDoc('users/alice', { uid: 'alice', role: 'user' });
    await seedDoc('users/bob', { uid: 'bob', role: 'user' });
    await seedDoc('users/adminUser', { uid: 'adminUser', role: 'admin' });

    const aliceStorage = testEnv.authenticatedContext('alice').storage();
    const bobStorage = testEnv.authenticatedContext('bob').storage();
    const guestStorage = testEnv.unauthenticatedContext().storage();
    const adminStorage = testEnv.authenticatedContext('adminUser', { role: 'admin', isAdmin: true }).storage();

    const validImgBytes = new Uint8Array([1, 2, 3]);
    const invalidLargeBytes = new Uint8Array(6 * 1024 * 1024); // 6 MB

    // 1. Gast kann keinen Avatar hochladen
    await assertFails(uploadBytes(ref(guestStorage, 'users/alice/avatar/avatar.jpg'), validImgBytes, { contentType: 'image/jpeg' }));

    // 2. Owner kann gültigen Avatar mit festem Dateinamen hochladen (avatar.jpg, avatar.png, avatar.webp)
    await assertSucceeds(uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar.jpg'), validImgBytes, { contentType: 'image/jpeg' }));
    await assertSucceeds(uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar.png'), validImgBytes, { contentType: 'image/png' }));
    await assertSucceeds(uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar.webp'), validImgBytes, { contentType: 'image/webp' }));

    // 3. Fremder Nutzer kann nicht in Alice Avatar-Pfad schreiben
    await assertFails(uploadBytes(ref(bobStorage, 'users/alice/avatar/avatar.jpg'), validImgBytes, { contentType: 'image/jpeg' }));

    // 4. Avatar-Upload mit beliebigem Dateinamen (z.B. profile_123.jpg oder avatar_old.jpg) wird blockiert
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/avatar/profile_123.jpg'), validImgBytes, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar_old.jpg'), validImgBytes, { contentType: 'image/jpeg' }));

    // 5. SVG-Upload als Avatar wird blockiert
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar.jpg'), validImgBytes, { contentType: 'image/svg+xml' }));

    // 6. HTML-Upload als Avatar wird blockiert
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar.jpg'), validImgBytes, { contentType: 'text/html' }));

    // 7. PDF-Upload als Avatar wird blockiert
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar.jpg'), validImgBytes, { contentType: 'application/pdf' }));

    // 8. Datei über 5MB wird blockiert
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar.jpg'), invalidLargeBytes, { contentType: 'image/jpeg' }));

    // 9. Owner kann eigenes Avatar-Bild löschen
    await assertSucceeds(deleteObject(ref(aliceStorage, 'users/alice/avatar/avatar.jpg')));

    // 10. Fremder kann Alice Avatar nicht löschen
    // Seed Alice avatar first using aliceStorage
    await uploadBytes(ref(aliceStorage, 'users/alice/avatar/avatar.jpg'), validImgBytes, { contentType: 'image/jpeg' });
    await assertFails(deleteObject(ref(bobStorage, 'users/alice/avatar/avatar.jpg')));

    // 11. Öffentlicher Lesezugriff auf Alice Avatar (avatar.jpg) funktioniert
    await assertSucceeds(getBytes(ref(guestStorage, 'users/alice/avatar/avatar.jpg')));

    // 12. Öffentlicher Lesezugriff auf unzulässigen Avatar-Dateinamen wird blockiert
    await assertFails(getBytes(ref(guestStorage, 'users/alice/avatar/unauthorized_file.txt')));

    // 13. Gast kann KYC-Dokument nicht hochladen
    await assertFails(uploadBytes(ref(guestStorage, 'kyc/alice/identity_document.pdf'), validImgBytes, { contentType: 'application/pdf' }));

    // 14. Neue KYC-Uploads sind auch für den Kontoinhaber gesperrt.
    const identityDocumentPath = 'kyc/alice/identity_document.pdf';
    await assertFails(uploadBytes(ref(aliceStorage, identityDocumentPath), validImgBytes, { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(aliceStorage, 'kyc/alice/identity_document.jpg'), validImgBytes, { contentType: 'image/jpeg' }));
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await uploadBytes(ref(context.storage(), identityDocumentPath), validImgBytes, { contentType: 'application/pdf' });
    });

    // 15. KYC-Upload mit beliebigem Dateinamen wird blockiert
    await assertFails(uploadBytes(ref(aliceStorage, 'kyc/alice/my_passport.pdf'), validImgBytes, { contentType: 'application/pdf' }));

    // 16. Owner kann KYC-Dokument nicht verändern/updaten (unveränderlich)
    await assertFails(uploadBytes(ref(aliceStorage, 'kyc/alice/identity_document.pdf'), validImgBytes, { contentType: 'application/pdf' }));

    // 17. Owner kann eigenes KYC-Dokument nicht löschen
    await assertFails(deleteObject(ref(aliceStorage, 'kyc/alice/identity_document.pdf')));

    // 18. Fremder kann Alice' KYC nicht lesen
    await assertFails(getBytes(ref(bobStorage, 'kyc/alice/identity_document.pdf')));

    // 19. Fremder kann Alice' KYC nicht löschen
    await assertFails(deleteObject(ref(bobStorage, 'kyc/alice/identity_document.pdf')));

    // 20. Admin kann Alice' KYC lesen und löschen
    // Admin read
    await assertSucceeds(getBytes(ref(adminStorage, 'kyc/alice/identity_document.pdf')));
    // Admin delete
    await assertSucceeds(deleteObject(ref(adminStorage, 'kyc/alice/identity_document.pdf')));

    // 21. Unbekannte/andere Pfade in Storage sind komplett gesperrt
    await assertFails(uploadBytes(ref(aliceStorage, 'unregistered_folder/file.jpg'), validImgBytes, { contentType: 'image/jpeg' }));
  }

  // ==========================================
  // N. Notification Security Rules
  // ==========================================
  {
    console.log('Running Suite N: Notification Security Rules...');
    await testEnv.clearFirestore();

    // Seed profiles
    await seedDoc('users/alice', { uid: 'alice', role: 'user', displayName: 'Alice' });
    await seedDoc('users/bob', { uid: 'bob', role: 'user', displayName: 'Bob' });
    await seedDoc('users/adminUser', { uid: 'adminUser', role: 'admin' });
    await seedDoc('activities/actAlice', { hostId: 'alice', placeName: 'Alice Activity', status: 'active', participantIds: ['alice'] });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();
    const adminDb = testEnv.authenticatedContext('adminUser').firestore();

    const notifAlice = {
      recipientId: 'alice',
      senderId: 'bob',
      type: 'friend_request',
      isRead: false,
      createdAt: serverTimestamp(),
      senderProfile: { displayName: 'Bob', photoURL: null }
    };

    // Seed Alice notification
    await seedDoc('notifications/notif1', notifAlice);

    // 1. Gast kann keine Notification lesen/erstellen
    await assertFails(getDoc(doc(guestDb, 'notifications/notif1')));
    await assertFails(setDoc(doc(guestDb, 'notifications/newNotif'), { ...notifAlice, recipientId: 'bob' }));

    // 2. Empfänger kann eigene Notification lesen
    await assertSucceeds(getDoc(doc(aliceDb, 'notifications/notif1')));

    // 3. Fremder Nutzer kann Alice's Notification nicht lesen
    await assertFails(getDoc(doc(bobDb, 'notifications/notif1')));

    // 4. Empfänger kann nur isRead/readAt updaten
    await assertSucceeds(updateDoc(doc(aliceDb, 'notifications/notif1'), { isRead: true, readAt: serverTimestamp() }));
    // 5. Empfänger kann andere Felder (type, link, recipientId, etc.) nicht updaten
    await assertFails(updateDoc(doc(aliceDb, 'notifications/notif1'), { type: 'join_response' }));
    await assertFails(updateDoc(doc(aliceDb, 'notifications/notif1'), { link: '/wallet' }));
    await assertFails(updateDoc(doc(aliceDb, 'notifications/notif1'), { recipientId: 'bob' }));

    // 6. Empfänger kann isRead nicht auf false zurücksetzen
    await assertFails(updateDoc(doc(aliceDb, 'notifications/notif1'), { isRead: false }));

    // 7. Client-Create: friend_request an sich selbst blockiert
    await assertFails(setDoc(doc(aliceDb, 'notifications/newNotif2'), {
      recipientId: 'alice',
      senderId: 'alice',
      type: 'friend_request',
      isRead: false,
      createdAt: serverTimestamp(),
      senderProfile: { displayName: 'Alice', photoURL: null }
    }));

    // 8. Deny: Client-Create: friend_request an Bob blocked (must use Cloud Function)
    await assertFails(setDoc(doc(aliceDb, 'notifications/newNotif3'), {
      recipientId: 'bob',
      senderId: 'alice',
      type: 'friend_request',
      isRead: false,
      createdAt: serverTimestamp(),
      senderProfile: { displayName: 'Alice', photoURL: null }
    }));

    // 9. Client-Create: friend_request mit gefälschter Sender-UID blockiert
    await assertFails(setDoc(doc(aliceDb, 'notifications/newNotif4'), {
      recipientId: 'bob',
      senderId: 'bob',
      type: 'friend_request',
      isRead: false,
      createdAt: serverTimestamp(),
      senderProfile: { displayName: 'Bob', photoURL: null }
    }));

    // 10. Deny: Client-Create: join_request an Host blocked (must use Cloud Function)
    await assertFails(setDoc(doc(bobDb, 'notifications/newNotif5'), {
      recipientId: 'alice',
      senderId: 'bob',
      senderName: 'Bob',
      senderProfile: { displayName: 'Bob', photoURL: null },
      type: 'join_request',
      title: 'Join Request',
      message: 'Bob wants to join',
      isRead: false,
      createdAt: serverTimestamp(),
      activityId: 'actAlice',
      link: '/activities/actAlice'
    }));

    // 11. Client-Create: join_request mit falschem Host blockiert
    await assertFails(setDoc(doc(bobDb, 'notifications/newNotif6'), {
      recipientId: 'bob', // Bob is not the host of actAlice!
      senderId: 'bob',
      senderName: 'Bob',
      senderProfile: { displayName: 'Bob', photoURL: null },
      type: 'join_request',
      title: 'Join Request',
      message: 'Bob wants to join',
      isRead: false,
      createdAt: serverTimestamp(),
      activityId: 'actAlice',
      link: '/activities/actAlice'
    }));

    // 12. Client-Create: join_response blockiert (nur serverseitig via Cloud Function)
    await assertFails(setDoc(doc(aliceDb, 'notifications/newNotif7'), {
      recipientId: 'bob',
      senderId: 'system',
      type: 'join_response',
      title: 'Accepted',
      message: 'You are accepted',
      isRead: false,
      createdAt: serverTimestamp(),
      activityId: 'actAlice',
      responseStatus: 'accepted'
    }));

    // 13. Client-Create: system Notification blockiert
    await assertFails(setDoc(doc(aliceDb, 'notifications/newNotif8'), {
      recipientId: 'bob',
      senderId: 'system',
      type: 'system',
      title: 'Alert',
      message: 'System alert',
      isRead: false,
      createdAt: serverTimestamp()
    }));

    // 14. Client-Create: Extra-/Fake-Systemfelder blockiert
    await assertFails(setDoc(doc(aliceDb, 'notifications/newNotif9'), {
      recipientId: 'bob',
      senderId: 'alice',
      type: 'friend_request',
      isRead: false,
      createdAt: serverTimestamp(),
      senderProfile: { displayName: 'Alice', photoURL: null },
      extraField: 'hack'
    }));

    // 15. Client-Create: Externe Links blockiert
    await assertFails(setDoc(doc(aliceDb, 'notifications/newNotif10'), {
      recipientId: 'bob',
      senderId: 'alice',
      type: 'friend_request',
      isRead: false,
      createdAt: serverTimestamp(),
      senderProfile: { displayName: 'Alice', photoURL: null },
      link: 'https://malicious.com'
    }));

    // 16. FCM Token: Owner kann eigenes Token setzen
    await assertSucceeds(updateDoc(doc(aliceDb, 'users/alice'), { fcmToken: 'valid_token' }));
    // 17. FCM Token: Fremder kann nicht schreiben
    await assertFails(updateDoc(doc(bobDb, 'users/alice'), { fcmToken: 'another_token' }));
    // 18. FCM Token: Zu langes/ungültiges Token blockiert
    const tooLongToken = 'a'.repeat(600);
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { fcmToken: tooLongToken }));

    // 19. Notification Settings: Owner kann valide Settings setzen
    await assertSucceeds(updateDoc(doc(aliceDb, 'users/alice'), {
      notificationSettings: {
        pushEnabled: true,
        soundEnabled: true,
        localHighlights: true,
        nearbyFriendActivityNotifications: false,
        friendRequests: true,
        friendAccepted: true,
        activityInvites: true,
        chatMessages: true,
        activityRequests: true,
        activityParticipants: true,
        activityUpdates: true,
        activityReminders: true,
        nearbySpots: true,
        recommendations: true,
        engagementReminders: true
      }
    }));
    // 19b. Push Tokens: Owner kann eigene Push Tokens verwalten, Fremde nicht
    await assertSucceeds(setDoc(doc(aliceDb, 'users/alice/push_tokens/token1'), {
      token: 'fcm_token_123',
      platform: 'android',
      createdAt: serverTimestamp()
    }));
    await assertFails(setDoc(doc(bobDb, 'users/alice/push_tokens/token1'), {
      token: 'fcm_token_hack',
      platform: 'android',
      createdAt: serverTimestamp()
    }));
    // 20. Notification Settings: Zusatzfelder blockiert
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), {
      notificationSettings: {
        localHighlights: true,
        extraField: 'hack'
      }
    }));
    // 21. Notification Settings: Falscher Typ blockiert
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), {
      notificationSettings: {
        localHighlights: 'not_a_bool'
      }
    }));

    // 22. Language: Owner kann language auf 'de' oder 'en' setzen
    await assertSucceeds(updateDoc(doc(aliceDb, 'users/alice'), { language: 'de' }));
    await assertSucceeds(updateDoc(doc(aliceDb, 'users/alice'), { language: 'en' }));
    // 23. Language: Ungültige Sprache blockiert
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { language: 'fr' }));

    // 24. Proximity Settings: Client-Schreibzugriff blockiert (must use Cloud Function)
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), {
      proximitySettings: {
        enabled: true,
        radiusKm: 10
      }
    }));
    // 25. Proximity Settings: Falscher Typ für radiusKm blockiert
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), {
      proximitySettings: {
        enabled: true,
        radiusKm: '10' as any
      }
    }));
    // 26. Proximity Settings: radiusKm außerhalb 1-50 blockiert
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), {
      proximitySettings: {
        enabled: true,
        radiusKm: 0
      }
    }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), {
      proximitySettings: {
        enabled: true,
        radiusKm: 51
      }
    }));
    // 27. Proximity Settings: Zusatzfelder blockiert
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), {
      proximitySettings: {
        enabled: true,
        radiusKm: 10,
        extraField: 'hack'
      }
    }));

    // 28. Fremder Nutzer kann Settings nicht ändern
    await assertFails(updateDoc(doc(bobDb, 'users/alice'), { language: 'de' }));
    await assertFails(updateDoc(doc(bobDb, 'users/alice'), {
      proximitySettings: {
        enabled: true,
        radiusKm: 10
      }
    }));

    // 29. Systemfelder über Settings-Update ändern blockiert
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { role: 'admin' }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { isAdmin: true }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { isBanned: true }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tokens: 100 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { kycStatus: 'verified' }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { fiatBalance: 100 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { escrowBalance: 100 }));
  }

  // ==========================================
  // O. Activity Creation, Hosting and Editing Rules
  // ==========================================
  {
    console.log('Running Suite O: Activity Creation, Hosting & Editing tests...');
    await testEnv.clearFirestore();

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();
    const bannedDb = testEnv.authenticatedContext('bannedUser').firestore();
    const adminDb = testEnv.authenticatedContext('adminUser').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    // Helper to generate a valid template activity creation payload
    function getValidActivity(hostId: string): any {
      return {
        title: 'Football Match',
        placeName: 'Soccer Field',
        activityDate: new Date(Date.now() + 3600 * 1000), // 1 hour in future
        hostId: hostId,
        hostName: 'Host User',
        hostPhotoURL: null,
        participantIds: [hostId],
        participantsPreview: [{ uid: hostId, displayName: 'Host User', photoURL: null }],
        createdAt: serverTimestamp(),
        lastInteractionAt: serverTimestamp(),
        isCustomActivity: true,
        isTimeFlexible: false,
        category: 'Sport',
        description: 'Friendly match',
        status: 'active',
        completionVotes: [],
        isBoosted: false,
        boostedAt: null,
        isPaid: false,
        price: 0,
        upvotes: 0,
        downvotes: 0,
        userVotes: {},
        globalScore: 0,
        reportCount: 0,
        avgRating: 0,
        reviewCount: 0,
        stats: { impressions: 0, pushJoins: 0, referralJoins: 0 },
        participantDetails: {
          [hostId]: {
            displayName: 'Host User',
            photoURL: null,
            isPremium: false,
            isSupporter: false,
            checkInStatus: 'pending',
            hasReviewed: false
          }
        },
        categories: ['Sport'],
        isUserEvent: true,
        sourceType: 'activity',
        creationSource: 'community'
      };
    }

    // Seed profiles
    await seedDoc('users/alice', { uid: 'alice', onboardingCompleted: true, isBanned: false, role: 'user', tokens: 5 });
    await seedDoc('users/bob', { uid: 'bob', onboardingCompleted: true, isBanned: false, role: 'user', tokens: 0 });
    await seedDoc('users/charlie', { uid: 'charlie', onboardingCompleted: false, isBanned: false, role: 'user', tokens: 1 });
    await seedDoc('users/bannedUser', { uid: 'bannedUser', onboardingCompleted: true, isBanned: true, role: 'user', tokens: 1 });
    await seedDoc('users/adminUser', { uid: 'adminUser', onboardingCompleted: true, isBanned: false, role: 'admin', tokens: 1 });

    // 1. Positive: Valid normal activity creation without boost succeeds
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_normal';
      const activityRef = doc(aliceDb, `activities/${actId}`);
      const chatRef = doc(aliceDb, `chats/${actId}`);
      const participantRef = doc(aliceDb, `activities/${actId}/participants/alice`);

      batch.set(activityRef, getValidActivity('alice'));
      batch.set(chatRef, {
        activityId: actId,
        hostId: 'alice',
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: ['alice'],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          alice: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { alice: 0 }
      });
      batch.set(participantRef, {
        uid: 'alice',
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });

      // Phase 1.2: Direct client activity creation is now blocked (Cloud Functions owned)
      await assertFails(batch.commit());
    }

    // 2. Negative: Guest cannot create activity
    {
      const batch = writeBatch(guestDb);
      const actId = 'act_guest';
      batch.set(doc(guestDb, `activities/${actId}`), getValidActivity('alice'));
      await assertFails(batch.commit());
    }

    // 3. Negative: Onboarding-incomplete user cannot create activity
    {
      const batch = writeBatch(charlieDb);
      const actId = 'act_charlie';
      batch.set(doc(charlieDb, `activities/${actId}`), getValidActivity('charlie'));
      await assertFails(batch.commit());
    }

    // 4. Negative: Banned user cannot create activity
    {
      const batch = writeBatch(bannedDb);
      const actId = 'act_banned';
      batch.set(doc(bannedDb, `activities/${actId}`), getValidActivity('bannedUser'));
      await assertFails(batch.commit());
    }

    // 5. Negative: hostId != request.auth.uid blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_wrong_host';
      const payload = { ...getValidActivity('alice'), hostId: 'bob' };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 6. Negative: Extra fields not in whitelist blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_extra_fields';
      const payload = { ...getValidActivity('alice'), extraField: 'hacker_val' };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 7. Negative: createdAt != request.time blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_wrong_created';
      const payload = { ...getValidActivity('alice'), createdAt: new Date(Date.now() - 10000) };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 8. Negative: Startzeit in past blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_past_start';
      const payload = { ...getValidActivity('alice'), activityDate: new Date(Date.now() - 3600 * 1000) };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 9. Negative: Startzeit / Endzeit duration > 30 days blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_too_long';
      const payload = { 
        ...getValidActivity('alice'), 
        activityEndDate: new Date(Date.now() + 32 * 24 * 3600 * 1000) 
      };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 10. Negative: Invalid coordinates blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_invalid_lat';
      const payload = { ...getValidActivity('alice'), lat: 120.0, lon: 10.0 };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 11. Negative: Invalid capacity blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_invalid_cap';
      const payload = { ...getValidActivity('alice'), maxParticipants: 1 };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 12. Negative: Status completed at creation blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_invalid_status';
      const payload = { ...getValidActivity('alice'), status: 'completed' };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 13. Negative: Paid activity creation (isPaid: true, price > 0) blocked for all (including admin)
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_paid_user';
      const payload = { ...getValidActivity('alice'), isPaid: true, price: 500 };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }
    {
      const batch = writeBatch(adminDb);
      const actId = 'act_paid_admin';
      const payload = { ...getValidActivity('adminUser'), isPaid: true, price: 500 };
      batch.set(doc(adminDb, `activities/${actId}`), payload);
      await assertFails(batch.commit());
    }

    // 14. Place-related Tests
    // ── SECURITY HARDENING PHASE 1.1: ACTIVITY/PLACE ATOMIC CONSISTENCY TESTS ──

    // Seed dedicated, isolated places
    await seedDoc('places/place_pos_exist', { name: 'Existing Place', activityCount: 5, isDeleted: false, isBlacklisted: false });
    await seedDoc('places/place_neg_noupdate', { name: 'No Update Place', activityCount: 2, isDeleted: false, isBlacklisted: false });
    await seedDoc('places/place_neg_plus2', { name: 'Plus2 Place', activityCount: 10, isDeleted: false, isBlacklisted: false });
    await seedDoc('places/place_neg_noinc', { name: 'No Inc Place', activityCount: 5, isDeleted: false, isBlacklisted: false });
    await seedDoc('places/place_neg_wrong_lastact', { name: 'Wrong LastAct Place', activityCount: 3, isDeleted: false, isBlacklisted: false });
    await seedDoc('places/place_neg_nolastact', { name: 'No LastAct Place', activityCount: 3, isDeleted: false, isBlacklisted: false });
    await seedDoc('places/place_neg_deleted', { name: 'Deleted Place', activityCount: 1, isDeleted: true, isBlacklisted: false });
    await seedDoc('places/place_neg_blacklisted', { name: 'Blacklisted Place', activityCount: 1, isDeleted: false, isBlacklisted: true });

    // 1. Positive: bestehender Ort -> activityCount exakt +1 und korrekte lastActivityId
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_pos_exist';
      const payload = { ...getValidActivity('alice'), placeId: 'place_pos_exist', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_pos_exist'), { activityCount: 6, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // 2. Direct client creation of new place blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_pos_new';
      const payload = { ...getValidActivity('alice'), placeId: 'place_pos_new', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_pos_new'), { name: 'Brand New Place', activityCount: 1, lastActivityId: actId, isDeleted: false, isBlacklisted: false });
      await assertFails(batch.commit());
    }

    // 3. Direct client creation of custom activity blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_pos_custom';
      const payload = { ...getValidActivity('alice'), placeId: 'custom', isCustomActivity: true };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      await assertFails(batch.commit());
    }

    // 4. Negative: bestehender Ort wird im Batch gar nicht aktualisiert
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_noupdate';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_noupdate', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      await assertFails(batch.commit());
    }

    // 5. Negative: activityCount wird um +2 verändert
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_plus2';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_plus2', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_plus2'), { activityCount: 12, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // 6. Negative: activityCount wird nicht erhöht
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_noinc';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_noinc', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_noinc'), { activityCount: 5, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // 7. Negative: falsche lastActivityId
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_wrong_lastact';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_wrong_lastact', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_wrong_lastact'), { activityCount: 4, lastActivityId: 'wrong_id' }, { merge: true });
      await assertFails(batch.commit());
    }

    // 8. Negative: fehlende lastActivityId
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_nolastact';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_nolastact', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_nolastact'), { activityCount: 4 }, { merge: true });
      await assertFails(batch.commit());
    }

    // 9. Negative: neuer Ort mit activityCount != 1
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_new_count2';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_new_count2', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_new_count2'), { name: 'Bad New Place', activityCount: 2, lastActivityId: actId });
      await assertFails(batch.commit());
    }

    // 10. Negative: gelöschter Ort
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_deleted';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_deleted', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_deleted'), { activityCount: 2, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // 11. Negative: geblacklisteter Ort
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_blacklisted';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_blacklisted', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_blacklisted'), { activityCount: 2, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // 12. Negative: nicht existierender Ort ohne Anlage im Batch
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_nonexistent';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_nonexistent', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      await assertFails(batch.commit());
    }

    // ── ISCUSTOMACTIVITY BYPASS SAFEGUARD TESTS ──

    // 13. Negative: echte placeId + isCustomActivity:true + kein Place-Update -> assertFails
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_bypass_noupdate';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_noupdate', isCustomActivity: true };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      await assertFails(batch.commit());
    }

    // 14. Negative: gelöschter echter Place + isCustomActivity:true -> assertFails
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_bypass_deleted';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_deleted', isCustomActivity: true };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_deleted'), { activityCount: 2, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // 15. Negative: geblacklisteter echter Place + isCustomActivity:true -> assertFails
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_neg_bypass_blacklisted';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_blacklisted', isCustomActivity: true };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_blacklisted'), { activityCount: 2, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // ── HARDENED PLACE & CUSTOM ACTIVITY ATOMIC CONSISTENCY TESTS ──

    // Seed dedicated places for hardening tests
    await seedDoc('places/place_normal_meta', { name: 'Normal Meta Place', activityCount: 1, isDeleted: false, isBlacklisted: false });
    await seedDoc('places/place_standalone_inc', { name: 'Standalone Inc Place', activityCount: 5, isDeleted: false, isBlacklisted: false });
    await seedDoc('places/place_standalone_lastact', { name: 'Standalone LastAct Place', activityCount: 5, isDeleted: false, isBlacklisted: false });
    await seedDoc('activities/pre_existing_act', getValidActivity('alice'));

    // 16. Direkter Client-Write isDeleted false -> true schlägt fehl
    await assertFails(updateDoc(doc(aliceDb, 'places/place_normal_meta'), { isDeleted: true }));

    // 17. Direkter Client-Write isDeleted true -> false schlägt fehl
    await assertFails(updateDoc(doc(aliceDb, 'places/place_neg_deleted'), { isDeleted: false }));

    // 18. Direkte Veränderung von isBlacklisted schlägt fehl
    await assertFails(updateDoc(doc(aliceDb, 'places/place_normal_meta'), { isBlacklisted: true }));

    // 19. Activity-Batch versucht gelöschten Place auf isDeleted: false zu setzen -> schlägt fehl
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_try_reactivate_deleted';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_deleted', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_deleted'), { isDeleted: false, activityCount: 2, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // 20. Activity-Batch versucht geblacklisteten Place auf isBlacklisted: false zu setzen -> schlägt fehl
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_try_reactivate_blacklisted';
      const payload = { ...getValidActivity('alice'), placeId: 'place_neg_blacklisted', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.set(doc(aliceDb, 'places/place_neg_blacklisted'), { isBlacklisted: false, activityCount: 2, lastActivityId: actId }, { merge: true });
      await assertFails(batch.commit());
    }

    // 21. lastActivityId ohne activityCount-Änderung -> schlägt fehl
    await assertFails(updateDoc(doc(aliceDb, 'places/place_standalone_lastact'), { lastActivityId: 'some_act_id' }));

    // 25. custom placeId mit isCustomActivity:false -> schlägt fehl
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_custom_id_false_flag';
      const payload = { ...getValidActivity('alice'), placeId: 'custom', isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      await assertFails(batch.commit());
    }

    // 26. missing placeId mit isCustomActivity:false -> schlägt fehl
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_missing_placeid_false_flag';
      const payload = { ...getValidActivity('alice'), isCustomActivity: false };
      delete (payload as any).placeId;
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      await assertFails(batch.commit());
    }

    // 27. null placeId mit isCustomActivity:false -> schlägt fehl
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_null_placeid_false_flag';
      const payload = { ...getValidActivity('alice'), placeId: null, isCustomActivity: false };
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      await assertFails(batch.commit());
    }

    // 28. Positive: erlaubtes normales Place-Metadatenupdate ohne System-/Zählerfelder funktioniert
    await assertSucceeds(updateDoc(doc(aliceDb, 'places/place_normal_meta'), { website: 'https://example.com' }));

    // 15. Boost & Tokens Tests
    // Positive: Valid creation with boost and exactly 1 token deduction succeeds
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_boost_ok';
      const payload = { ...getValidActivity('alice'), isBoosted: true, boostedAt: serverTimestamp() };
      
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.update(doc(aliceDb, 'users/alice'), { tokens: 4 }); // Deduct 1 from 5

      await assertFails(batch.commit());
    }

    // Negative: Boost isBoosted: true without token deduction blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_boost_no_deduct';
      const payload = { ...getValidActivity('alice'), isBoosted: true, boostedAt: serverTimestamp() };
      
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });

      await assertFails(batch.commit());
    }

    // Negative: Boost with wrong token deduction (increment instead of decrement) blocked
    {
      const batch = writeBatch(aliceDb);
      const actId = 'act_boost_wrong_deduct';
      const payload = { ...getValidActivity('alice'), isBoosted: true, boostedAt: serverTimestamp() };
      
      batch.set(doc(aliceDb, `activities/${actId}`), payload);
      batch.set(doc(aliceDb, `chats/${actId}`), { activityId: actId, hostId: 'alice', participantIds: ['alice'] });
      batch.set(doc(aliceDb, `activities/${actId}/participants/alice`), { uid: 'alice', checkInStatus: 'pending', hasReviewed: false });
      batch.update(doc(aliceDb, 'users/alice'), { tokens: 6 }); // Increment instead of decrement

      await assertFails(batch.commit());
    }

    // 16. Boost Match Block /boosts/{boostId} Whitelist
    // Positive: Valid boost document succeeds
    {
      await assertFails(setDoc(doc(aliceDb, 'boosts/boost1'), {
        userId: 'alice',
        entityId: 'act_normal',
        entityType: 'activity',
        createdAt: serverTimestamp(),
        expiresAt: new Date(Date.now() + 3600 * 1000 * 24),
        boostLevel: 'standard',
        multiplier: 2.0
      }));
    }
    // Negative: Invalid boost document (extra fields) blocked
    {
      await assertFails(setDoc(doc(aliceDb, 'boosts/boost2'), {
        userId: 'alice',
        entityId: 'act_normal',
        entityType: 'activity',
        createdAt: serverTimestamp(),
        expiresAt: new Date(Date.now() + 3600 * 1000 * 24),
        boostLevel: 'standard',
        multiplier: 2.0,
        extraField: 'hack'
      }));
    }

    // 17. Subsequent boost of already created activity
    // Seed unboosted activity
    const seedAct = getValidActivity('alice');
    seedAct.createdAt = new Date() as any;
    seedAct.lastInteractionAt = new Date() as any;
    seedAct.activityDate = new Date(Date.now() + 3600 * 1000) as any;
    await seedDoc('activities/act_to_boost', seedAct);
    await seedDoc('chats/act_to_boost', { activityId: 'act_to_boost', hostId: 'alice', participantIds: ['alice'] });

    // Positive: Host boosts activity subsequently with token deduction succeeds
    {
      const batch = writeBatch(aliceDb);
      batch.update(doc(aliceDb, 'activities/act_to_boost'), {
        isBoosted: true,
        boostedAt: serverTimestamp()
      });
      batch.update(doc(aliceDb, 'users/alice'), { tokens: 3 }); // From 4 to 3
      await assertFails(batch.commit());
    }

    // 18. Host Update Constraints after participants join
    // Seed activity with 2 participants
    const jointAct = getValidActivity('alice');
    jointAct.participantIds = ['alice', 'bob'];
    jointAct.participantsPreview = [{ uid: 'alice' }, { uid: 'bob' }] as any;
    jointAct.maxParticipants = 4;
    jointAct.placeId = 'place1';
    jointAct.placeName = 'Soccer Field';
    jointAct.lat = 48.0;
    jointAct.lon = 11.0;
    await seedDoc('activities/act_joint', jointAct);
    await seedDoc('chats/act_joint', { activityId: 'act_joint', hostId: 'alice', participantIds: ['alice', 'bob'] });

    // Positive: Host updates title (allowed)
    await assertSucceeds(updateDoc(doc(aliceDb, 'activities/act_joint'), { title: 'New title joint' }));

    // Negative: Host updates Ort (blocked)
    await assertFails(updateDoc(doc(aliceDb, 'activities/act_joint'), { placeName: 'New place joint' }));

    // Negative: Host updates Date (blocked)
    await assertFails(updateDoc(doc(aliceDb, 'activities/act_joint'), { activityDate: new Date(Date.now() + 2 * 3600 * 1000) }));

    // Negative: Host lowers maxParticipants below current participant size (blocked)
    await assertFails(updateDoc(doc(aliceDb, 'activities/act_joint'), { maxParticipants: 1 }));

    // Positive: Host cancels activity (allowed status transition)
    await assertSucceeds(updateDoc(doc(aliceDb, 'activities/act_joint'), { status: 'cancelled' }));

    // Negative: Host sets status to completed (blocked)
    await assertFails(updateDoc(doc(aliceDb, 'activities/act_normal'), { status: 'completed' }));

    // Negative: Foreign user bob tries to edit alice's activity (blocked)
    await assertFails(updateDoc(doc(bobDb, 'activities/act_normal'), { title: 'Bob was here' }));
  }

  // ==========================================
  // P. Specific createActivity and joinActivity Flow Tests
  // ==========================================
  {
    console.log('Running Suite P: Specific createActivity and joinActivity Flow Tests...');
    await testEnv.clearFirestore();

    // Seed profiles
    await seedDoc('users/alice', { uid: 'alice', onboardingCompleted: true, isBanned: false, role: 'user' });
    await seedDoc('users/bob', { uid: 'bob', onboardingCompleted: true, isBanned: false, role: 'user' });
    await seedDoc('users/charlie', { uid: 'charlie', onboardingCompleted: false, isBanned: false, role: 'user' });
    await seedDoc('users/banned_user', { uid: 'banned_user', onboardingCompleted: true, isBanned: true, role: 'user' });
    await seedDoc('users/admin_user', { uid: 'admin_user', onboardingCompleted: true, isBanned: false, role: 'admin' });

    const hostId = 'alice';
    const guestId = 'bob';
    const hostDb = testEnv.authenticatedContext(hostId).firestore();
    const guestDb = testEnv.authenticatedContext(guestId).firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();
    const bannedDb = testEnv.authenticatedContext('banned_user').firestore();
    const adminDb = testEnv.authenticatedContext('admin_user').firestore();

    function getValidActivityPayload(hId: string): any {
      return {
        title: 'Football Match',
        placeName: 'Soccer Field',
        activityDate: new Date(Date.now() + 3600 * 1000), // 1 hour in future
        hostId: hId,
        hostName: 'Host User',
        hostPhotoURL: null,
        participantIds: [hId],
        participantsPreview: [{ uid: hId, displayName: 'Host User', photoURL: null }],
        createdAt: serverTimestamp(),
        lastInteractionAt: serverTimestamp(),
        isCustomActivity: true,
        isTimeFlexible: false,
        category: 'Sport',
        description: 'Friendly match',
        status: 'active',
        completionVotes: [],
        isBoosted: false,
        boostedAt: null,
        isPaid: false,
        price: 0,
        upvotes: 0,
        downvotes: 0,
        userVotes: {},
        globalScore: 0,
        reportCount: 0,
        avgRating: 0,
        reviewCount: 0,
        stats: { impressions: 0, pushJoins: 0, referralJoins: 0 },
        participantDetails: {
          [hId]: {
            displayName: 'Host User',
            photoURL: null,
            isPremium: false,
            isSupporter: false,
            checkInStatus: 'pending',
            hasReviewed: false
          }
        },
        categories: ['Sport'],
        isUserEvent: true,
        sourceType: 'activity',
        creationSource: 'community',
        joinMode: 'direct'
      };
    }

    // 1. createActivity mit neuem Place success
    console.log('Running test 1: createActivity mit neuem Place success');
    {
      const batch = writeBatch(hostDb);
      const actId = 'act_new_place';
      const activityRef = doc(hostDb, `activities/${actId}`);
      const chatRef = doc(hostDb, `chats/${actId}`);
      const participantRef = doc(hostDb, `activities/${actId}/participants/${hostId}`);
      const placeRef = doc(hostDb, `places/place_new`);

      const actPayload = { ...getValidActivityPayload(hostId), placeId: 'place_new', isCustomActivity: false };
      batch.set(activityRef, actPayload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { [hostId]: 0 }
      });
      batch.set(participantRef, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.set(placeRef, {
        name: 'Soccer Field',
        address: 'Bielefeld',
        lat: 52.0,
        lon: 8.5,
        categories: ['Sport'],
        source: 'google',
        sourceType: 'place',
        activityCount: 1,
        lastActivityId: actId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        isDeleted: false,
        isBlacklisted: false
      });

      await assertFails(batch.commit());
    }

    // 2. createActivity mit vorhandenem Place success
    console.log('Running test 2: createActivity mit vorhandenem Place success');
    {
      await seedDoc('places/place_exist', {
        name: 'Soccer Field',
        address: 'Bielefeld',
        lat: 52.0,
        lon: 8.5,
        categories: ['Sport'],
        source: 'google',
        sourceType: 'place',
        activityCount: 0,
        lastActivityId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        isDeleted: false,
        isBlacklisted: false
      });

      const batch = writeBatch(hostDb);
      const actId = 'act_exist_place';
      const activityRef = doc(hostDb, `activities/${actId}`);
      const chatRef = doc(hostDb, `chats/${actId}`);
      const participantRef = doc(hostDb, `activities/${actId}/participants/${hostId}`);
      const placeRef = doc(hostDb, `places/place_exist`);

      const actPayload = { ...getValidActivityPayload(hostId), placeId: 'place_exist', isCustomActivity: false };
      batch.set(activityRef, actPayload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { [hostId]: 0 }
      });
      batch.set(participantRef, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.update(placeRef, {
        activityCount: 1,
        lastActivityId: actId,
        updatedAt: serverTimestamp()
      });

      await assertFails(batch.commit());
    }

    // 3. createActivity blockiert, wenn Place isDeleted true
    console.log('Running test 3: createActivity blockiert, wenn Place isDeleted true');
    {
      await seedDoc('places/place_deleted', {
        name: 'Soccer Field',
        address: 'Bielefeld',
        lat: 52.0,
        lon: 8.5,
        categories: ['Sport'],
        source: 'google',
        sourceType: 'place',
        activityCount: 0,
        lastActivityId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        isDeleted: true,
        isBlacklisted: false
      });

      const batch = writeBatch(hostDb);
      const actId = 'act_deleted_place';
      const activityRef = doc(hostDb, `activities/${actId}`);
      const chatRef = doc(hostDb, `chats/${actId}`);
      const participantRef = doc(hostDb, `activities/${actId}/participants/${hostId}`);
      const placeRef = doc(hostDb, `places/place_deleted`);

      const actPayload = { ...getValidActivityPayload(hostId), placeId: 'place_deleted', isCustomActivity: false };
      batch.set(activityRef, actPayload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { [hostId]: 0 }
      });
      batch.set(participantRef, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.update(placeRef, {
        activityCount: 1,
        lastActivityId: actId,
        updatedAt: serverTimestamp()
      });

      await assertFails(batch.commit());
    }

    // 4. createActivity blockiert, wenn Place isBlacklisted true
    console.log('Running test 4: createActivity blockiert, wenn Place isBlacklisted true');
    {
      await seedDoc('places/place_blacklisted', {
        name: 'Soccer Field',
        address: 'Bielefeld',
        lat: 52.0,
        lon: 8.5,
        categories: ['Sport'],
        source: 'google',
        sourceType: 'place',
        activityCount: 0,
        lastActivityId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        isDeleted: false,
        isBlacklisted: true
      });

      const batch = writeBatch(hostDb);
      const actId = 'act_black_place';
      const activityRef = doc(hostDb, `activities/${actId}`);
      const chatRef = doc(hostDb, `chats/${actId}`);
      const participantRef = doc(hostDb, `activities/${actId}/participants/${hostId}`);
      const placeRef = doc(hostDb, `places/place_blacklisted`);

      const actPayload = { ...getValidActivityPayload(hostId), placeId: 'place_blacklisted', isCustomActivity: false };
      batch.set(activityRef, actPayload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { [hostId]: 0 }
      });
      batch.set(participantRef, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.update(placeRef, {
        activityCount: 1,
        lastActivityId: actId,
        updatedAt: serverTimestamp()
      });

      await assertFails(batch.commit());
    }

    // 3. joinActivity success
    console.log('Running test 5: joinActivity success');
    {
      await seedDoc('activities/act_joinable', getValidActivityPayload(hostId));
      await seedDoc('chats/act_joinable', {
        activityId: 'act_joinable',
        hostId: hostId,
        createdAt: new Date(),
        lastActivityAt: new Date(),
        participantIds: [hostId],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { [hostId]: 0 }
      });
      await seedDoc(`activities/act_joinable/participants/${hostId}`, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: new Date(),
        hasReviewed: false
      });

      const batch = writeBatch(guestDb);
      const activityRef = doc(guestDb, 'activities/act_joinable');
      const chatRef = doc(guestDb, 'chats/act_joinable');
      const participantRef = doc(guestDb, 'activities/act_joinable/participants/bob');

      batch.update(activityRef, {
        participantIds: arrayUnion(guestId),
        lastInteractionAt: serverTimestamp(),
        [`participantDetails.${guestId}`]: {
          displayName: 'Bob User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending',
          hasReviewed: false
        },
        participantsPreview: arrayUnion({
          uid: guestId,
          displayName: 'Bob User',
          photoURL: null
        })
      });
      batch.set(participantRef, {
        uid: guestId,
        displayName: 'Bob User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.update(chatRef, {
        participantIds: arrayUnion(guestId),
        [`participantDetails.${guestId}`]: {
          displayName: 'Bob User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending'
        },
        [`unreadCount.${guestId}`]: 0
      });

      await assertSucceeds(batch.commit());
    }

    // 6. joinActivity blockiert, wenn User nicht onboarded
    console.log('Running test 6: joinActivity blockiert, wenn User nicht onboarded');
    {
      const batch = writeBatch(charlieDb);
      const activityRef = doc(charlieDb, 'activities/act_joinable');
      const chatRef = doc(charlieDb, 'chats/act_joinable');
      const participantRef = doc(charlieDb, 'activities/act_joinable/participants/charlie');

      batch.update(activityRef, {
        participantIds: arrayUnion('charlie'),
        lastInteractionAt: serverTimestamp(),
        [`participantDetails.charlie`]: {
          displayName: 'Charlie User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending',
          hasReviewed: false
        }
      });
      batch.set(participantRef, {
        uid: 'charlie',
        displayName: 'Charlie User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.update(chatRef, {
        participantIds: arrayUnion('charlie'),
        [`participantDetails.charlie`]: {
          displayName: 'Charlie User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending'
        },
        [`unreadCount.charlie`]: 0
      });

      await assertFails(batch.commit());
    }

    // 7. joinActivity blockiert, wenn banned
    console.log('Running test 7: joinActivity blockiert, wenn banned');
    {
      const batch = writeBatch(bannedDb);
      const activityRef = doc(bannedDb, 'activities/act_joinable');
      const chatRef = doc(bannedDb, 'chats/act_joinable');
      const participantRef = doc(bannedDb, 'activities/act_joinable/participants/banned_user');

      batch.update(activityRef, {
        participantIds: arrayUnion('banned_user'),
        lastInteractionAt: serverTimestamp(),
        [`participantDetails.banned_user`]: {
          displayName: 'Banned User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending',
          hasReviewed: false
        }
      });
      batch.set(participantRef, {
        uid: 'banned_user',
        displayName: 'Banned User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.update(chatRef, {
        participantIds: arrayUnion('banned_user'),
        [`participantDetails.banned_user`]: {
          displayName: 'Banned User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending'
        },
        [`unreadCount.banned_user`]: 0
      });

      await assertFails(batch.commit());
    }

    // 8. joinActivity blockiert, wenn joinMode request
    console.log('Running test 8: joinActivity blockiert, wenn joinMode request');
    {
      const reqAct = { ...getValidActivityPayload(hostId), joinMode: 'request' };
      await seedDoc('activities/act_request_only', reqAct);
      await seedDoc('chats/act_request_only', {
        activityId: 'act_request_only',
        hostId: hostId,
        createdAt: new Date(),
        lastActivityAt: new Date(),
        participantIds: [hostId],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { [hostId]: 0 }
      });
      await seedDoc(`activities/act_request_only/participants/${hostId}`, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: new Date(),
        hasReviewed: false
      });

      const batch = writeBatch(guestDb);
      const activityRef = doc(guestDb, 'activities/act_request_only');
      const chatRef = doc(guestDb, 'chats/act_request_only');
      const participantRef = doc(guestDb, 'activities/act_request_only/participants/bob');

      batch.update(activityRef, {
        participantIds: arrayUnion(guestId),
        lastInteractionAt: serverTimestamp(),
        [`participantDetails.${guestId}`]: {
          displayName: 'Bob User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending',
          hasReviewed: false
        }
      });
      batch.set(participantRef, {
        uid: guestId,
        displayName: 'Bob User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.update(chatRef, {
        participantIds: arrayUnion(guestId),
        [`participantDetails.${guestId}`]: {
          displayName: 'Bob User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending'
        },
        [`unreadCount.${guestId}`]: 0
      });

      await assertFails(batch.commit());
    }

    // 9. joinActivity blockiert, wenn full
    console.log('Running test 9: joinActivity blockiert, wenn full');
    {
      const fullAct = { ...getValidActivityPayload(hostId), maxParticipants: 1 };
      await seedDoc('activities/act_full_only', fullAct);
      await seedDoc('chats/act_full_only', {
        activityId: 'act_full_only',
        hostId: hostId,
        createdAt: new Date(),
        lastActivityAt: new Date(),
        participantIds: [hostId],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { [hostId]: 0 }
      });
      await seedDoc(`activities/act_full_only/participants/${hostId}`, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: new Date(),
        hasReviewed: false
      });

      const batch = writeBatch(guestDb);
      const activityRef = doc(guestDb, 'activities/act_full_only');
      const chatRef = doc(guestDb, 'chats/act_full_only');
      const participantRef = doc(guestDb, 'activities/act_full_only/participants/bob');

      batch.update(activityRef, {
        participantIds: arrayUnion(guestId),
        lastInteractionAt: serverTimestamp(),
        [`participantDetails.${guestId}`]: {
          displayName: 'Bob User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending',
          hasReviewed: false
        }
      });
      batch.set(participantRef, {
        uid: guestId,
        displayName: 'Bob User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.update(chatRef, {
        participantIds: arrayUnion(guestId),
        [`participantDetails.${guestId}`]: {
          displayName: 'Bob User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending'
        },
        [`unreadCount.${guestId}`]: 0
      });

      await assertFails(batch.commit());
    }

    // 10. host cancel success
    console.log('Running test 10: host cancel success');
    {
      await seedDoc('activities/act_cancelable', getValidActivityPayload(hostId));

      const activityRef = doc(hostDb, 'activities/act_cancelable');
      await assertSucceeds(updateDoc(activityRef, {
        status: 'cancelled',
        cancelledBy: hostId,
        cancelledAt: serverTimestamp()
      }));
    }

    // 11. host hard delete denied
    console.log('Running test 11: host hard delete denied');
    {
      const activityRef = doc(hostDb, 'activities/act_cancelable');
      await assertFails(deleteDoc(activityRef));
    }

    // 12. admin hard delete success
    console.log('Running test 12: admin hard delete success');
    {
      const activityRef = doc(adminDb, 'activities/act_cancelable');
      await assertSucceeds(deleteDoc(activityRef));
    }

    // 13. Public Identity Revamp: valid activity creation with hostUsername, participantDetails.{uid}.username, participantsPreview[].username
    console.log('Running test 13: valid activity creation with hostUsername and nested usernames');
    {
      await seedDoc('users/alice', { uid: 'alice', onboardingCompleted: true, isBanned: false, role: 'user', username: 'aliceusername', usernameLowercase: 'aliceusername' });
      const batch = writeBatch(hostDb);
      const actId = 'act_revamp_ok';
      const activityRef = doc(hostDb, `activities/${actId}`);
      const chatRef = doc(hostDb, `chats/${actId}`);
      const participantRef = doc(hostDb, `activities/${actId}/participants/${hostId}`);

      const payload = { 
        ...getValidActivityPayload(hostId), 
        hostUsername: 'aliceusername',
        participantsPreview: [{ uid: hostId, displayName: 'Host User', photoURL: null, username: 'aliceusername' }],
        participantDetails: {
          [hostId]: {
            displayName: 'Host User',
            photoURL: null,
            isPremium: false,
            isSupporter: false,
            checkInStatus: 'pending',
            hasReviewed: false,
            username: 'aliceusername'
          }
        }
      };

      batch.set(activityRef, payload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', username: 'aliceusername' }
        },
        unreadCount: { [hostId]: 0 }
      });
      batch.set(participantRef, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });

      await assertFails(batch.commit());
    }

    // 14. Public Identity Revamp: valid legacy creation without optional username
    console.log('Running test 14: valid legacy creation without optional username');
    {
      await seedDoc('users/alice', { uid: 'alice', onboardingCompleted: true, isBanned: false, role: 'user' });
      const batch = writeBatch(hostDb);
      const actId = 'act_revamp_legacy';
      const activityRef = doc(hostDb, `activities/${actId}`);
      const chatRef = doc(hostDb, `chats/${actId}`);
      const participantRef = doc(hostDb, `activities/${actId}/participants/${hostId}`);

      const payload = getValidActivityPayload(hostId); // no usernames

      batch.set(activityRef, payload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending' }
        },
        unreadCount: { [hostId]: 0 }
      });
      batch.set(participantRef, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });

      await assertFails(batch.commit());
    }

    // 15. Public Identity Revamp: malformed username rejected (non-string type)
    console.log('Running test 15: malformed username rejected');
    {
      const batch = writeBatch(hostDb);
      const actId = 'act_revamp_malformed';
      const activityRef = doc(hostDb, `activities/${actId}`);
      
      const payload = { 
        ...getValidActivityPayload(hostId), 
        hostUsername: 12345 // Int instead of string
      };
      batch.set(activityRef, payload);
      await assertFails(batch.commit());
    }

    // 16. Public Identity Revamp: username with leading @ rejected
    console.log('Running test 16: username with leading @ rejected');
    {
      const batch = writeBatch(hostDb);
      const actId = 'act_revamp_at_sign';
      const activityRef = doc(hostDb, `activities/${actId}`);
      
      const payload = { 
        ...getValidActivityPayload(hostId), 
        hostUsername: '@aliceusername' // invalid leading @
      };
      batch.set(activityRef, payload);
      await assertFails(batch.commit());
    }

    // 17. Public Identity Revamp: participant username change for another UID rejected
    console.log('Running test 17: participant username change for another UID rejected');
    {
      // Seed an activity
      const seedPayload = {
        ...getValidActivityPayload(hostId),
        hostUsername: 'aliceusername',
        participantsPreview: [{ uid: hostId, displayName: 'Host User', photoURL: null, username: 'aliceusername' }],
        participantDetails: {
          [hostId]: {
            displayName: 'Host User',
            photoURL: null,
            isPremium: false,
            isSupporter: false,
            checkInStatus: 'pending',
            hasReviewed: false,
            username: 'aliceusername'
          }
        }
      };
      await seedDoc('activities/act_join_username', seedPayload);
      await seedDoc('chats/act_join_username', {
        activityId: 'act_join_username',
        hostId: hostId,
        createdAt: new Date(),
        lastActivityAt: new Date(),
        participantIds: [hostId],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', username: 'aliceusername' }
        },
        unreadCount: { [hostId]: 0 }
      });
      await seedDoc(`activities/act_join_username/participants/${hostId}`, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: new Date(),
        hasReviewed: false
      });

      // Now bob tries to join, but bob attempts to set OR modify Alice's username entry in participantDetails
      const batch = writeBatch(guestDb);
      const activityRef = doc(guestDb, 'activities/act_join_username');
      const chatRef = doc(guestDb, 'chats/act_join_username');
      const participantRef = doc(guestDb, 'activities/act_join_username/participants/bob');

      batch.update(activityRef, {
        participantIds: arrayUnion(guestId),
        lastInteractionAt: serverTimestamp(),
        [`participantDetails.${guestId}`]: {
          displayName: 'Bob User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending',
          hasReviewed: false,
          username: 'bobusername'
        },
        // MALICIOUS ACTION: bob tries to modify alice's username
        [`participantDetails.${hostId}.username`]: 'hacked_alice'
      });

      batch.set(participantRef, {
        uid: guestId,
        displayName: 'Bob User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });

      batch.update(chatRef, {
        participantIds: arrayUnion(guestId),
        [`participantDetails.${guestId}`]: {
          displayName: 'Bob User',
          photoURL: null,
          isPremium: false,
          isSupporter: false,
          checkInStatus: 'pending',
          username: 'bobusername'
        },
        [`unreadCount.${guestId}`]: 0
      });

      await assertFails(batch.commit());
    }

    // 18. Public Identity Revamp: direct client write to publicProfiles rejected
    console.log('Running test 18: direct client write to publicProfiles rejected');
    {
      const profileRef = doc(hostDb, 'publicProfiles/alice');
      await assertFails(setDoc(profileRef, { username: 'aliceusername' }));
    }

    // 19. Public Identity Revamp: API-place activity creation if places are part of the batch
    console.log('Running test 19: API-place activity creation with hostUsername');
    {
      await seedDoc('users/alice', { uid: 'alice', onboardingCompleted: true, isBanned: false, role: 'user', username: 'aliceusername', usernameLowercase: 'aliceusername' });
      const batch = writeBatch(hostDb);
      const actId = 'act_place_with_username';
      const activityRef = doc(hostDb, `activities/${actId}`);
      const chatRef = doc(hostDb, `chats/${actId}`);
      const participantRef = doc(hostDb, `activities/${actId}/participants/${hostId}`);
      const placeRef = doc(hostDb, `places/place_test_user`);

      const actPayload = { 
        ...getValidActivityPayload(hostId), 
        placeId: 'place_test_user', 
        isCustomActivity: false,
        hostUsername: 'aliceusername',
        participantsPreview: [{ uid: hostId, displayName: 'Host User', photoURL: null, username: 'aliceusername' }],
        participantDetails: {
          [hostId]: {
            displayName: 'Host User',
            photoURL: null,
            isPremium: false,
            isSupporter: false,
            checkInStatus: 'pending',
            hasReviewed: false,
            username: 'aliceusername'
          }
        }
      };

      batch.set(activityRef, actPayload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', username: 'aliceusername' }
        },
        unreadCount: { [hostId]: 0 }
      });
      batch.set(participantRef, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      batch.set(placeRef, {
        name: 'Soccer Field',
        address: 'Bielefeld',
        lat: 52.0,
        lon: 8.5,
        categories: ['Sport'],
        source: 'google',
        sourceType: 'place',
        activityCount: 1,
        lastActivityId: actId,
        updatedAt: serverTimestamp()
      });

      await assertFails(batch.commit());
    }

    // 20. Public Identity Revamp: community activity creation if it uses a different payload
    console.log('Running test 20: community activity creation with hostUsername');
    {
      const batch = writeBatch(hostDb);
      const actId = 'act_community_with_username';
      const activityRef = doc(hostDb, `activities/${actId}`);
      const chatRef = doc(hostDb, `chats/${actId}`);
      const participantRef = doc(hostDb, `activities/${actId}/participants/${hostId}`);

      const actPayload = { 
        ...getValidActivityPayload(hostId), 
        hostUsername: 'aliceusername',
        isCustomActivity: true,
        creationSource: 'community',
        categories: ['user_event', 'Sport'],
        normalizedCategory: 'community',
        participantsPreview: [{ uid: hostId, displayName: 'Host User', photoURL: null, username: 'aliceusername' }],
        participantDetails: {
          [hostId]: {
            displayName: 'Host User',
            photoURL: null,
            isPremium: false,
            isSupporter: false,
            checkInStatus: 'pending',
            hasReviewed: false,
            username: 'aliceusername'
          }
        }
      };

      batch.set(activityRef, actPayload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: actPayload.categories,
        participantDetails: {
          [hostId]: { displayName: 'Host User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', username: 'aliceusername' }
        },
        unreadCount: { [hostId]: 0 }
      });
      batch.set(participantRef, {
        uid: hostId,
        displayName: 'Host User',
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });

      await assertFails(batch.commit());
    }

    // ─── NEW PREMIUM & SECURITY SYSTEM TESTS ──────────────────────────────────
    console.log('--- Running Aktiva Premium & System Fields Security Tests ---');

    // Test A: User Document Creation - System Field Protection
    const newUserId = 'test_new_user';
    const newUserDb = testEnv.authenticatedContext(newUserId).firestore();

    // 1. User creation setting isOrganizer or isPremium must FAIL
    await assertFails(setDoc(doc(newUserDb, `users/${newUserId}`), {
      uid: newUserId,
      email: 'hacker@test.de',
      displayName: 'Hacker',
      role: 'user',
      isBanned: false,
      escrowBalance: 0,
      fiatBalance: 0,
      balancesInCents: true,
      kycStatus: 'unverified',
      tokens: 0,
      successfulFreeHosts: 0,
      averageRating: 0,
      ratingCount: 0,
      successfulReferrals: 0,
      isPremium: true, // Should fail
      isSupporter: false,
      isCreator: false,
      onboardingCompleted: true,
    }));

    await assertFails(setDoc(doc(newUserDb, `users/${newUserId}`), {
      uid: newUserId,
      email: 'hacker@test.de',
      displayName: 'Hacker',
      role: 'user',
      isBanned: false,
      escrowBalance: 0,
      fiatBalance: 0,
      balancesInCents: true,
      kycStatus: 'unverified',
      tokens: 0,
      successfulFreeHosts: 0,
      averageRating: 0,
      ratingCount: 0,
      successfulReferrals: 0,
      isPremium: false,
      isOrganizer: true, // Should fail
      isSupporter: false,
      isCreator: false,
      onboardingCompleted: true,
    }));

    // 2. User document update setting protected fields must FAIL
    await seedDoc(`users/${newUserId}`, {
      uid: newUserId,
      role: 'user',
      isBanned: false,
      isPremium: false,
      isOrganizer: false,
      onboardingCompleted: true,
    });

    await assertFails(updateDoc(doc(newUserDb, `users/${newUserId}`), {
      isOrganizer: true,
    }));

    await assertFails(updateDoc(doc(newUserDb, `users/${newUserId}`), {
      isPremium: true,
    }));

    await assertFails(updateDoc(doc(newUserDb, `users/${newUserId}`), {
      premiumExpiresAt: new Date(),
    }));

    // 3. User subcollection direct writes must FAIL, read must SUCCEED
    await seedDoc(`users/${newUserId}/collections/col1`, { name: 'My Faves', places: [] });
    const colDoc = await getDoc(doc(newUserDb, `users/${newUserId}/collections/col1`));
    assert.strictEqual(colDoc.exists(), true, 'Owner read of collection should succeed');

    await assertFails(setDoc(doc(newUserDb, `users/${newUserId}/collections/col2`), {
      name: 'Bypassed Collection',
      places: []
    }));

    // Test B: Participant Limits Enforcements (Free: 4, Premium: 12, Organizer: 50)
    // Seed 3 users: Free, Premium, Organizer
    await seedDoc(`users/free_host`, { uid: 'free_host', onboardingCompleted: true, isPremium: false, isOrganizer: false, username: 'freehost', role: 'user', isBanned: false });
    await seedDoc(`users/prem_host`, { uid: 'prem_host', onboardingCompleted: true, isPremium: true, isOrganizer: false, username: 'premhost', role: 'user', isBanned: false });
    await seedDoc(`users/org_host`, { uid: 'org_host', onboardingCompleted: true, isPremium: false, isOrganizer: true, username: 'orghost', role: 'user', isBanned: false });

    const freeDb = testEnv.authenticatedContext('free_host').firestore();
    const premDb = testEnv.authenticatedContext('prem_host').firestore();
    const orgDb = testEnv.authenticatedContext('org_host').firestore();

    await assertSucceeds(getDoc(doc(freeDb, 'users/free_host')));
    await assertSucceeds(getDoc(doc(premDb, 'users/prem_host')));
    await assertSucceeds(getDoc(doc(orgDb, 'users/org_host')));

    async function createActivityBatch(db: any, hId: string, name: string, username: string, isPrem: boolean, actId: string, maxParts: number) {
      const batch = writeBatch(db);
      const activityRef = doc(db, `activities/${actId}`);
      const chatRef = doc(db, `chats/${actId}`);
      const participantRef = doc(db, `activities/${actId}/participants/${hId}`);

      batch.set(activityRef, {
        ...getValidActivityPayload(hId),
        hostName: name,
        hostUsername: username,
        maxParticipants: maxParts,
        participantsPreview: [{ uid: hId, displayName: name, photoURL: null, username: username }],
        participantDetails: { [hId]: { displayName: name, photoURL: null, isPremium: isPrem, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: username } }
      });
      batch.set(chatRef, {
        activityId: actId,
        hostId: hId,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hId],
        lastMessage: null,
        placeName: 'Soccer Field',
        categories: ['Sport'],
        participantDetails: {
          [hId]: { displayName: name, photoURL: null, isPremium: isPrem, isSupporter: false, checkInStatus: 'pending', username: username }
        },
        unreadCount: { [hId]: 0 }
      });
      batch.set(participantRef, {
        uid: hId,
        displayName: name,
        photoURL: null,
        checkInStatus: 'pending',
        joinedAt: serverTimestamp(),
        hasReviewed: false
      });
      return batch.commit();
    }

    // Free user creating activity with 5 participants must FAIL
    await assertFails(createActivityBatch(freeDb, 'free_host', 'Free Host', 'freehost', false, 'act_free_5', 5));

    // Direct client activity creation must FAIL under Phase 1.2 rules
    await assertFails(createActivityBatch(freeDb, 'free_host', 'Free Host', 'freehost', false, 'act_free_4', 4));

    // Premium user creating activity directly must FAIL under Phase 1.2 rules
    await assertFails(createActivityBatch(premDb, 'prem_host', 'Prem Host', 'premhost', true, 'act_prem_12', 12));

    // Organizer user creating activity directly must FAIL under Phase 1.2 rules
    await assertFails(createActivityBatch(orgDb, 'org_host', 'Org Host', 'orghost', false, 'act_org_50', 50));

    // Test C: Boost level canonical string type
    const bUserDb = testEnv.authenticatedContext('free_host').firestore();

    // Boost with integer boostLevel must FAIL
    await assertFails(setDoc(doc(bUserDb, 'boosts/b_int'), {
      userId: 'free_host',
      entityId: 'act_free_4',
      entityType: 'activity',
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromDate(new Date(Date.now() + 86400000)),
      boostLevel: 1, // Integer must fail
      multiplier: 2
    }));

    // Direct client boost creation must FAIL under Phase 1.2 rules
    await assertFails(setDoc(doc(bUserDb, 'boosts/b_str_unique_99'), {
      userId: 'free_host',
      entityId: 'act_free_4',
      entityType: 'activity',
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromDate(new Date(Date.now() + 86400000)),
      boostLevel: 'standard',
      multiplier: 2
    }));

    // Test D: Capacity updates after plan loss vs historical limit preservation
    // Seed historical activity with maxParticipants = 12 hosted by free_host
    await seedDoc('activities/act_historical_12', {
      ...getValidActivityPayload('free_host'),
      maxParticipants: 12,
      participantIds: ['free_host'],
      participantsPreview: [{ uid: 'free_host' }],
      participantDetails: { free_host: { displayName: 'Free Host', checkInStatus: 'pending' } }
    });

    // Free host updating title while keeping maxParticipants: 12 unchanged must SUCCEED (historical higher limit allowed)
    await assertSucceeds(updateDoc(doc(freeDb, 'activities/act_historical_12'), { title: 'Updated Title' }));

    // Free host trying to INCREASE maxParticipants from 4 to 12 on act_free_4 must FAIL (host limit is 4 for free user)
    await assertFails(updateDoc(doc(freeDb, 'activities/act_free_4'), { maxParticipants: 12 }));

    // Test E: Direct manipulated join exceeding capacity
    // Seed activity with maxParticipants: 1 and host already joined
    await seedDoc('activities/act_full_cap', {
      ...getValidActivityPayload('free_host'),
      maxParticipants: 1,
      joinMode: 'direct',
      participantIds: ['free_host'],
      participantsPreview: [{ uid: 'free_host', displayName: 'Free Host', photoURL: null, username: 'freehost' }],
      participantDetails: { free_host: { displayName: 'Free Host', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'freehost' } }
    });

    // Guest trying to join full activity (capacity 1 reached) must FAIL
    await assertFails(updateDoc(doc(premDb, 'activities/act_full_cap'), {
      participantIds: ['free_host', 'prem_host'],
      participantsPreview: [{ uid: 'free_host' }, { uid: 'prem_host', displayName: 'Prem Host', photoURL: null, username: 'premhost' }],
      participantDetails: {
        free_host: { displayName: 'Free Host', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'freehost' },
        prem_host: { displayName: 'Prem Host', photoURL: null, isPremium: true, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'premhost' }
      }
    }));

    // Phase 2 Radar Security Rules Tests
    await seedDoc('users/user_alice', { uid: 'user_alice', displayName: 'Alice Test', role: 'user', isBanned: false, tokens: 0 });
    await seedDoc('users/user_alice/private/radarSettings', { enabled: true, radiusKm: 10, consentVersion: 'v1.0' });
    await seedDoc('radar_locations/user_alice', { latitude: 53.54, longitude: 8.58, updatedAt: serverTimestamp() });

    const aliceDb = testEnv.authenticatedContext('user_alice').firestore();
    const bobDb = testEnv.authenticatedContext('user_bob').firestore();

    // 1. Owner reading own radarSettings must SUCCEED
    await assertSucceeds(getDoc(doc(aliceDb, 'users/user_alice/private/radarSettings')));

    // 2. Foreign user reading another user's radarSettings must FAIL
    await assertFails(getDoc(doc(bobDb, 'users/user_alice/private/radarSettings')));

    // 3. Owner writing directly to radarSettings must FAIL (Cloud Functions only)
    await assertFails(setDoc(doc(aliceDb, 'users/user_alice/private/radarSettings'), { enabled: false, radiusKm: 5 }));

    // 4. Client reading radar_locations must FAIL for owner and foreign users
    await assertFails(getDoc(doc(aliceDb, 'radar_locations/user_alice')));
    await assertFails(getDoc(doc(bobDb, 'radar_locations/user_alice')));

    // 5. Client writing to radar_locations must FAIL for owner and foreign users
    await assertFails(setDoc(doc(aliceDb, 'radar_locations/user_alice'), { latitude: 53.55, longitude: 8.59 }));
    await assertFails(setDoc(doc(bobDb, 'radar_locations/user_alice'), { latitude: 53.55, longitude: 8.59 }));

    // 6. Client writing lastLocation or proximitySettings to user profile must FAIL
    await assertFails(updateDoc(doc(aliceDb, 'users/user_alice'), { lastLocation: { lat: 53.54, lng: 8.58 } }));
    await assertFails(updateDoc(doc(aliceDb, 'users/user_alice'), { proximitySettings: { enabled: true, radiusKm: 5 } }));

    console.log('✅ Aktiva Phase 2 Radar Security Rules Tests PASSED!');
    console.log('✅ Aktiva Premium & System Fields Security Tests PASSED!');

    // =========================================================================
    // Regression Test: Onboarding Full Flow
    // Account creation -> Email verification -> Onboarding completion -> Save -> Redirect -> Load protected data
    // =========================================================================
    console.log('Running Suite: Onboarding Complete Flow Regression Test...');
    
    // Seed a sample place fixture for post-redirect protected data query
    await seedDoc('places/place_onboarding_test', {
      id: 'place_onboarding_test',
      name: 'Aachen Cathedral',
      activityCount: 1,
      lastActivityId: 'act_1'
    });

    const flowUid = 'flow_user_123';
    // User with email_verified: true context
    const verifiedUserDb = testEnv.authenticatedContext(flowUid, { email_verified: true }).firestore();

    // Step 1: Account creation (Initial user profile document creation)
    const initialUserData = {
      uid: flowUid,
      displayName: 'Flow User',
      email: 'flow@test.com',
      photoURL: null,
      onboardingCompleted: false,
      friends: [],
      friendRequestsSent: [],
      friendRequestsReceived: [],
      hiddenEntityIds: [],
      activeTabs: ['Sights'],
      likedTags: [],
      dislikedTags: [],
      categoryAffinities: {},
      isPremium: false,
      isSupporter: false,
      isCreator: false,
      tokens: 0,
      successfulFreeHosts: 0,
      fiatBalance: 0,
      escrowBalance: 0,
      balancesInCents: true,
      successfulReferrals: 0,
      pointsBalance: 0,
      pointsLifetime: 0,
      level: 1,
      averageRating: 0,
      ratingCount: 0,
      kycStatus: 'unverified',
      blacklist: { soft: [], hard: [] },
      role: 'user',
      isBanned: false,
    };
    await assertSucceeds(setDoc(doc(verifiedUserDb, `users/${flowUid}`), initialUserData));

    // Step 2 & 3: Onboarding completion - Valid client payload without protected/system fields
    const validOnboardingPayload = {
      displayName: 'Flow User Updated',
      birthday: '1998-10-20',
      age: 27,
      bio: 'Enthusiastic explorer',
      location: 'Aachen',
      interests: ['Sports', 'Outdoors'],
      tinderInterests: [],
      onboardingCompleted: true,
      photoURL: 'https://example.com/avatar.jpg',
      categoryAffinities: {}
    };
    await assertSucceeds(updateDoc(doc(verifiedUserDb, `users/${flowUid}`), validOnboardingPayload));

    // Step 4: Verify user document in Firestore has onboardingCompleted == true
    const updatedSnap = await getDoc(doc(verifiedUserDb, `users/${flowUid}`));
    assert.strictEqual(updatedSnap.exists(), true);
    assert.strictEqual(updatedSnap.data()?.onboardingCompleted, true);

    // Step 5: Post-redirect load of protected data (reading /places/{placeId} requiring isUserOnboardedAndActive)
    await assertSucceeds(getDoc(doc(verifiedUserDb, 'places/place_onboarding_test')));

    // Step 6: Negative check - Ensure that sending protected fields during onboarding update (e.g. proximitySettings, premiumStartsAt, role) FAILS
    const forbiddenPayload = {
      ...validOnboardingPayload,
      proximitySettings: { enabled: true, radiusKm: 25 },
    };
    await assertFails(updateDoc(doc(verifiedUserDb, `users/${flowUid}`), forbiddenPayload));

    console.log('✅ Onboarding Complete Flow Regression Test PASSED!');
  }

  // ==========================================
  // J. Direct Message (DM) & 1:1 Chat Security Rules
  // ==========================================
  {
    console.log('Running Suite J: Direct Message (DM) & 1:1 Chat Security Rules tests...');
    await testEnv.clearFirestore();

    // Seed User profiles
    await seedDoc('users/alice', { uid: 'alice', displayName: 'Alice User', username: 'alice', onboardingCompleted: true, isBanned: false, role: 'user' });
    await seedDoc('users/bob', { uid: 'bob', displayName: 'Bob User', username: 'bob', onboardingCompleted: true, isBanned: false, role: 'user' });
    await seedDoc('users/charlie', { uid: 'charlie', displayName: 'Charlie Stranger', username: 'charlie', onboardingCompleted: true, isBanned: false, role: 'user' });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const charlieDb = testEnv.authenticatedContext('charlie').firestore();

    const chatId = ['alice', 'bob'].sort().join('_');

    // 1. Fetching DM before existence succeeds (returns snapshot with exists == false)
    console.log('Testing J.1: Checking non-existent DM chat...');
    const preSnap = await getDoc(doc(aliceDb, `chats/${chatId}`));
    assert.strictEqual(preSnap.exists(), false);

    // 2. Allowed DM Creation
    console.log('Testing J.2: Allowed DM creation between Alice and Bob...');
    const validDmPayload = {
      type: 'direct',
      participantIds: ['alice', 'bob'],
      createdAt: serverTimestamp(),
      lastActivityAt: serverTimestamp(),
      participantDetails: {
        alice: { displayName: 'Alice User', photoURL: null, isPremium: false, isSupporter: false, username: 'alice' },
        bob: { displayName: 'Bob User', photoURL: null, isPremium: false, isSupporter: false, username: 'bob' }
      }
    };
    await assertSucceeds(setDoc(doc(aliceDb, `chats/${chatId}`), validDmPayload));

    // 3. Fetching DM between two participants after creation
    console.log('Testing J.3: Participant reads existing DM chat...');
    await assertSucceeds(getDoc(doc(aliceDb, `chats/${chatId}`)));
    await assertSucceeds(getDoc(doc(bobDb, `chats/${chatId}`)));

    // 4. Non-participant (Charlie) is rejected from reading and updating DM chat
    console.log('Testing J.4: Uninvolved user (Charlie) is rejected...');
    await assertFails(getDoc(doc(charlieDb, `chats/${chatId}`)));
    await assertFails(updateDoc(doc(charlieDb, `chats/${chatId}`), { lastMessage: 'Hacked' }));

    // 5. Self-DM is rejected
    console.log('Testing J.5: Self-DM is rejected...');
    const selfDmId = 'alice_alice';
    const selfDmPayload = {
      type: 'direct',
      participantIds: ['alice', 'alice'],
      createdAt: serverTimestamp(),
      lastActivityAt: serverTimestamp(),
      participantDetails: {
        alice: { displayName: 'Alice User', photoURL: null, isPremium: false, isSupporter: false, username: 'alice' }
      }
    };
    await assertFails(setDoc(doc(aliceDb, `chats/${selfDmId}`), selfDmPayload));

    // 6. Direct Client Activity Chat creation rejected under Phase 1.2 rules
    console.log('Testing J.6: Direct Client Activity Chat creation rejected...');
    await seedDoc('activities/actGroup1', {
      id: 'actGroup1',
      hostId: 'alice',
      isPaid: false,
      participantIds: ['alice'],
      status: 'active'
    });

    await assertFails(setDoc(doc(aliceDb, 'chats/actGroup1'), {
      activityId: 'actGroup1',
      hostId: 'alice',
      createdAt: serverTimestamp(),
      lastActivityAt: serverTimestamp(),
      participantIds: ['alice'],
      participantDetails: {
        alice: { displayName: 'Alice User', photoURL: null, isPremium: false, isSupporter: false }
      }
    }));

    console.log('✅ Suite J: Direct Message (DM) Security Rules Tests PASSED!');
  }

  // ==========================================
  // K. Women-Only & Host Requirement Security Rules Tests
  // ==========================================
  {
    console.log('Running Suite K: Women-Only & Host Requirement Security Rules Tests...');
    await testEnv.clearFirestore();

    // Seed users
    await seedDoc('users/maleHost', {
      uid: 'maleHost',
      displayName: 'Male Host',
      username: 'malehost',
      gender: 'male',
      onboardingCompleted: true,
      isBanned: false,
      kycStatus: 'unverified'
    });

    await seedDoc('users/femaleUser', {
      uid: 'femaleUser',
      displayName: 'Female User',
      username: 'femaleuser',
      gender: 'female',
      onboardingCompleted: true,
      isBanned: false,
      kycStatus: 'verified'
    });

    await seedDoc('users/maleUser', {
      uid: 'maleUser',
      displayName: 'Male User',
      username: 'maleuser',
      gender: 'male',
      onboardingCompleted: true,
      isBanned: false,
      kycStatus: 'unverified'
    });

    const maleDb = testEnv.authenticatedContext('maleHost').firestore();
    const femaleDb = testEnv.authenticatedContext('femaleUser').firestore();
    const maleUserDb = testEnv.authenticatedContext('maleUser').firestore();

    const getBaseActivityPayload = (hostUid: string, hostName: string, hostUsername: string) => ({
      id: 'actTest',
      title: 'Test Event',
      placeName: 'Test Place',
      activityDate: serverTimestamp(),
      hostId: hostUid,
      hostName: hostName,
      hostUsername: hostUsername,
      hostPhotoURL: null,
      participantIds: [hostUid],
      participantsPreview: [{ uid: hostUid, displayName: hostName, photoURL: null, username: hostUsername }],
      createdAt: serverTimestamp(),
      lastInteractionAt: serverTimestamp(),
      isCustomActivity: true,
      isTimeFlexible: false,
      category: 'Sports',
      description: 'Test Description',
      status: 'active',
      completionVotes: [],
      isBoosted: false,
      isPaid: false,
      price: 0,
      upvotes: 0,
      downvotes: 0,
      userVotes: {},
      globalScore: 0,
      reportCount: 0,
      avgRating: 0,
      reviewCount: 0,
      stats: { impressions: 0, pushJoins: 0, referralJoins: 0 },
      participantDetails: {
        [hostUid]: { displayName: hostName, photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: hostUsername }
      },
      joinMode: 'direct',
      sourceType: 'activity'
    });

    const commitActivityCreation = async (db: any, actId: string, payload: any, hostUid: string, hostName: string, hostUsername: string) => {
      const batch = writeBatch(db);
      const activityRef = doc(db, `activities/${actId}`);
      const chatRef = doc(db, `chats/${actId}`);
      const participantRef = doc(db, `activities/${actId}/participants/${hostUid}`);

      batch.set(activityRef, payload);
      batch.set(chatRef, {
        activityId: actId,
        hostId: hostUid,
        createdAt: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        participantIds: [hostUid],
        lastMessage: null,
        placeName: payload.placeName,
        categories: [payload.category || 'Sports'],
        participantDetails: {
          [hostUid]: { displayName: hostName, photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', username: hostUsername }
        }
      });
      batch.set(participantRef, {
        uid: hostUid,
        displayName: hostName,
        photoURL: null,
        joinedAt: serverTimestamp(),
        role: 'host',
        checkInStatus: 'pending',
        hasReviewed: false,
        username: hostUsername
      });
      return batch.commit();
    };

    // 1. Male host tries to create ['female'] event -> DENIED
    const maleWomenOnlyPayload = {
      ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'),
      requirements: { gender: ['female'] }
    };
    await assertFails(commitActivityCreation(maleDb, 'act1_fail', maleWomenOnlyPayload, 'maleHost', 'Male Host', 'malehost'));

    // 2. Female host tries to create ['female'] event -> DENIED via client, so we seed via admin for join tests
    const femaleWomenOnlyPayload = {
      ...getBaseActivityPayload('femaleUser', 'Female User', 'femaleuser'),
      requirements: { gender: ['female'] }
    };
    await assertFails(commitActivityCreation(femaleDb, 'act1', femaleWomenOnlyPayload, 'femaleUser', 'Female User', 'femaleuser'));
    await seedDoc('activities/act1', femaleWomenOnlyPayload);

    // 3. Fake/hacked gender array ['female', 'hacked', 'whatever'] -> DENIED (Strict Whitelist Check)
    const invalidGenderPayload = {
      ...getBaseActivityPayload('femaleUser', 'Female User', 'femaleuser'),
      requirements: { gender: ['female', 'hacked', 'whatever'] }
    };
    await assertFails(commitActivityCreation(femaleDb, 'actInvalid', invalidGenderPayload, 'femaleUser', 'Female User', 'femaleuser'));

    // 3b. Duplicate gender array ['female', 'female', 'female'] created by male host -> DENIED
    const duplicateGenderPayload = {
      ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'),
      requirements: { gender: ['female', 'female', 'female'] }
    };
    await assertFails(commitActivityCreation(maleDb, 'actDupMale', duplicateGenderPayload, 'maleHost', 'Male Host', 'malehost'));

    // 3c. Duplicate gender array ['female', 'female', 'female'] created by female host -> DENIED (Strict Uniqueness Schema)
    await assertFails(commitActivityCreation(femaleDb, 'actDupFem', duplicateGenderPayload, 'femaleUser', 'Female User', 'femaleuser'));

    // 3d. Duplicate gender array ['female', 'female'] created by female host -> DENIED
    const dup2GenderPayload = {
      ...getBaseActivityPayload('femaleUser', 'Female User', 'femaleuser'),
      requirements: { gender: ['female', 'female'] }
    };
    await assertFails(commitActivityCreation(femaleDb, 'actDup2', dup2GenderPayload, 'femaleUser', 'Female User', 'femaleuser'));

    // 3f. Men-Only activity creation ['male']
    const maleOnlyPayload = {
      ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'),
      requirements: { gender: ['male'] }
    };
    await assertFails(commitActivityCreation(maleDb, 'actMaleOnly', maleOnlyPayload, 'maleHost', 'Male Host', 'malehost'));
    // Female host creating Men-Only activity -> DENIED
    await assertFails(commitActivityCreation(femaleDb, 'actMaleOnlyFail', maleOnlyPayload, 'femaleUser', 'Female User', 'femaleuser'));

    // 3g. Diverse-Only activity creation ['diverse']
    await seedDoc('users/diverseHost', {
      uid: 'diverseHost',
      displayName: 'Diverse Host',
      username: 'diversehost',
      gender: 'diverse',
      onboardingCompleted: true,
      isBanned: false
    });
    const diverseDb = testEnv.authenticatedContext('diverseHost').firestore();
    const diverseOnlyPayload = {
      ...getBaseActivityPayload('diverseHost', 'Diverse Host', 'diversehost'),
      requirements: { gender: ['diverse'] }
    };
    await assertFails(commitActivityCreation(diverseDb, 'actDivOnly', diverseOnlyPayload, 'diverseHost', 'Diverse Host', 'diversehost'));
    // Male host creating Diverse-Only activity -> DENIED
    await assertFails(commitActivityCreation(maleDb, 'actDivOnlyFail', diverseOnlyPayload, 'maleHost', 'Male Host', 'malehost'));

    // 3h. Strict requirement data type & range validations
    // requireVerification as String -> DENIED
    await assertFails(commitActivityCreation(maleDb, 'actReqKycStr', { ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'), requirements: { requireVerification: 'true' } }, 'maleHost', 'Male Host', 'malehost'));

    // requireProfilePicture as Number -> DENIED
    await assertFails(commitActivityCreation(maleDb, 'actReqPicNum', { ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'), requirements: { requireProfilePicture: 1 } }, 'maleHost', 'Male Host', 'malehost'));

    // minimumRating out of range (> 5.0) -> DENIED
    await assertFails(commitActivityCreation(maleDb, 'actMinRatingHigh', { ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'), requirements: { minimumRating: 6.0 } }, 'maleHost', 'Male Host', 'malehost'));

    // minimumRating out of range (< 0.0) -> DENIED
    await assertFails(commitActivityCreation(maleDb, 'actMinRatingLow', { ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'), requirements: { minimumRating: -1.0 } }, 'maleHost', 'Male Host', 'malehost'));

    // ageRange.min > ageRange.max -> DENIED
    await assertFails(commitActivityCreation(maleDb, 'actAgeRangeInv', { ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'), requirements: { ageRange: { min: 30, max: 20 } } }, 'maleHost', 'Male Host', 'malehost'));

    // 3i. Fail-closed suspension checking
    // Suspended user without suspendedUntil -> DENIED
    await seedDoc('users/suspendedNoUntil', {
      uid: 'suspendedNoUntil',
      displayName: 'Suspended User',
      username: 'suspendeduser',
      onboardingCompleted: true,
      isBanned: false,
      accountStatus: 'suspended'
    });
    const suspendedNoUntilDb = testEnv.authenticatedContext('suspendedNoUntil').firestore();
    await assertFails(commitActivityCreation(suspendedNoUntilDb, 'actSuspNoUntil', getBaseActivityPayload('suspendedNoUntil', 'Suspended User', 'suspendeduser'), 'suspendedNoUntil', 'Suspended User', 'suspendeduser'));

    // 4. Male host tries to create requireVerification event without being verified -> DENIED
    const unverifiedHostPayload = {
      ...getBaseActivityPayload('maleHost', 'Male Host', 'malehost'),
      requirements: { requireVerification: true }
    };
    await assertFails(commitActivityCreation(maleDb, 'actKyc', unverifiedHostPayload, 'maleHost', 'Male Host', 'malehost'));

    // 5. Direct join: Male user tries to write directly to participantIds of Women-Only event -> DENIED
    await assertFails(
      updateDoc(doc(maleUserDb, 'activities/act1'), {
        participantIds: ['femaleUser', 'maleUser'],
        participantsPreview: [
          { uid: 'femaleUser', displayName: 'Female User', photoURL: null, username: 'femaleuser' },
          { uid: 'maleUser', displayName: 'Male User', photoURL: null, username: 'maleuser' }
        ],
        participantDetails: {
          femaleUser: { displayName: 'Female User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'femaleuser' },
          maleUser: { displayName: 'Male User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'maleuser' }
        }
      })
    );

    // 6. Direct join: Female user writes to Women-Only participantIds -> ALLOWED
    await seedDoc('users/femaleUser2', {
      uid: 'femaleUser2',
      displayName: 'Female User 2',
      username: 'femaleuser2',
      gender: 'female',
      onboardingCompleted: true,
      isBanned: false
    });
    const femaleUser2Db = testEnv.authenticatedContext('femaleUser2').firestore();

    await assertSucceeds(
      updateDoc(doc(femaleUser2Db, 'activities/act1'), {
        participantIds: ['femaleUser', 'femaleUser2'],
        participantsPreview: [
          { uid: 'femaleUser', displayName: 'Female User', photoURL: null, username: 'femaleuser' },
          { uid: 'femaleUser2', displayName: 'Female User 2', photoURL: null, username: 'femaleuser2' }
        ],
        participantDetails: {
          femaleUser: { displayName: 'Female User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'femaleuser' },
          femaleUser2: { displayName: 'Female User 2', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'femaleuser2' }
        }
      })
    );

    // 7. Direct join: User with accountStatus = 'disabled' tries to join -> DENIED
    await seedDoc('users/disabledUser', {
      uid: 'disabledUser',
      displayName: 'Disabled User',
      username: 'disableduser',
      gender: 'female',
      onboardingCompleted: true,
      isBanned: false,
      accountStatus: 'disabled'
    });
    const disabledUserDb = testEnv.authenticatedContext('disabledUser').firestore();

    await assertFails(
      updateDoc(doc(disabledUserDb, 'activities/act1'), {
        participantIds: ['femaleUser', 'disabledUser'],
        participantsPreview: [
          { uid: 'femaleUser', displayName: 'Female User', photoURL: null, username: 'femaleuser' },
          { uid: 'disabledUser', displayName: 'Disabled User', photoURL: null, username: 'disableduser' }
        ],
        participantDetails: {
          femaleUser: { displayName: 'Female User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'femaleuser' },
          disabledUser: { displayName: 'Disabled User', photoURL: null, isPremium: false, isSupporter: false, checkInStatus: 'pending', hasReviewed: false, username: 'disableduser' }
        }
      })
    );

    console.log('✅ Suite K: Women-Only & Host Requirement Security Rules Tests PASSED!');
  }

  // ==========================================
  // L. Tutorial Fields & Support Tickets Security Rules Tests
  // ==========================================
  {
    console.log('\nRunning Suite L: Tutorial Fields & Support Tickets Security Rules tests...');

    // 1. Tutorial Eligibility & Version Rules
    await seedDoc('users/tutUser1', {
      uid: 'tutUser1',
      displayName: 'Tutorial User',
      email: 'tut1@example.com',
      role: 'user',
      isBanned: false,
      onboardingCompleted: false
    });

    const tutUser1Db = testEnv.authenticatedContext('tutUser1').firestore();

    // Onboarding finish transition: onboardingCompleted: false -> true with appTutorialEligible: true -> SUCCEEDS
    await assertSucceeds(
      updateDoc(doc(tutUser1Db, 'users/tutUser1'), {
        onboardingCompleted: true,
        appTutorialEligible: true
      })
    );

    // Subsequent update trying to modify appTutorialEligible -> FAILS
    await assertFails(
      updateDoc(doc(tutUser1Db, 'users/tutUser1'), {
        appTutorialEligible: false
      })
    );

    // appTutorialVersion 0 -> 1 -> SUCCEEDS
    await assertSucceeds(
      updateDoc(doc(tutUser1Db, 'users/tutUser1'), {
        appTutorialVersion: 1
      })
    );

    // appTutorialVersion -> 99 -> FAILS
    await assertFails(
      updateDoc(doc(tutUser1Db, 'users/tutUser1'), {
        appTutorialVersion: 99
      })
    );

    // appTutorialVersion -> -1 -> FAILS
    await assertFails(
      updateDoc(doc(tutUser1Db, 'users/tutUser1'), {
        appTutorialVersion: -1
      })
    );

    // Resetting appTutorialVersion 1 -> 0 -> FAILS
    await assertFails(
      updateDoc(doc(tutUser1Db, 'users/tutUser1'), {
        appTutorialVersion: 0
      })
    );

    // 2. Support Tickets Rules
    await seedDoc('support_tickets/ticket1', {
      ticketId: 'ticket1',
      userId: 'tutUser1',
      category: 'bug',
      subject: 'Map bug',
      message: 'Details about map issue',
      status: 'open',
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await seedDoc('users/adminUser1', {
      uid: 'adminUser1',
      displayName: 'Admin User',
      email: 'admin@example.com',
      role: 'admin',
      isBanned: false,
      onboardingCompleted: true
    });

    const guestDb = testEnv.unauthenticatedContext().firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const adminDb = testEnv.authenticatedContext('adminUser1').firestore();
    await seedDoc('users/supportModerator', { role: 'moderator' });
    const moderatorDb = testEnv.authenticatedContext('supportModerator').firestore();

    // Unauthenticated read -> FAILS
    await assertFails(getDoc(doc(guestDb, 'support_tickets/ticket1')));

    // Owner read -> SUCCEEDS
    await assertSucceeds(getDoc(doc(tutUser1Db, 'support_tickets/ticket1')));

    // Foreign user read -> FAILS
    await assertFails(getDoc(doc(bobDb, 'support_tickets/ticket1')));

    // The full inbox and its aggregate count are restricted to admins.
    await assertFails(getDocs(supportInboxQuery(tutUser1Db)));
    await assertFails(getDocs(supportInboxQuery(moderatorDb)));
    await assertFails(countActiveSupportTickets(moderatorDb));
    const inbox = await assertSucceeds(getDocs(supportInboxQuery(adminDb)));
    assert.ok(inbox.docs.some(ticket => ticket.id === 'ticket1'));
    const activeBefore = await assertSucceeds(countActiveSupportTickets(adminDb));
    assert.ok(activeBefore >= 1);

    // Client direct create -> FAILS
    await assertFails(
      setDoc(doc(tutUser1Db, 'support_tickets/ticket2'), {
        userId: 'tutUser1',
        category: 'bug',
        subject: 'Fake ticket',
        message: 'Direct client create',
        status: 'open'
      })
    );

    // Client direct update -> FAILS
    await assertFails(
      updateDoc(doc(tutUser1Db, 'support_tickets/ticket1'), {
        status: 'resolved'
      })
    );

    // Client direct delete -> FAILS
    await assertFails(deleteDoc(doc(tutUser1Db, 'support_tickets/ticket1')));

    assert.equal(await assertSucceeds(changeSupportStatus(adminDb, 'ticket1', 'open', 'in_progress')), 'saved');
    assert.equal(await assertSucceeds(changeSupportStatus(adminDb, 'ticket1', 'open', 'closed')), 'conflict');
    assert.equal(await assertSucceeds(countActiveSupportTickets(adminDb)), activeBefore);
    assert.equal(await assertSucceeds(changeSupportStatus(adminDb, 'ticket1', 'in_progress', 'resolved')), 'saved');
    assert.equal(await assertSucceeds(countActiveSupportTickets(adminDb)), activeBefore - 1);

    // Admin invalid status update -> FAILS
    await assertFails(
      updateDoc(doc(adminDb, 'support_tickets/ticket1'), {
        status: 'invalid_status_value',
        updatedAt: serverTimestamp()
      })
    );

    // Admin update illegal key -> FAILS
    await assertFails(
      updateDoc(doc(adminDb, 'support_tickets/ticket1'), {
        illegalKey: 'hacked'
      })
    );

    console.log('✅ Suite L: Tutorial Fields & Support Tickets Security Rules Tests PASSED!');
  }

  // ==========================================
  // N. Hardened Security Architecture & Role Isolation Tests
  // ==========================================
  {
    console.log('Running Suite N: Hardened Security Architecture & Role Isolation Tests...');
    await testEnv.clearFirestore();

    // Seed profiles
    await seedDoc('users/user1', { uid: 'user1', role: 'user', isBanned: false });
    await seedDoc('users/supporter1', { uid: 'supporter1', role: 'supporter', isBanned: false });
    await seedDoc('users/mod1', { uid: 'mod1', role: 'moderator', isBanned: false });
    await seedDoc('users/fin1', { uid: 'fin1', role: 'finance', isBanned: false });
    await seedDoc('users/admin1', { uid: 'admin1', role: 'admin', isBanned: false });
    await seedDoc('users/super1', { uid: 'super1', role: 'superadmin', isBanned: false });
    await seedDoc('users/stale_admin', { uid: 'stale_admin', role: 'user', isBanned: false });

    // Seed resources
    await seedDoc('reports/rep_open_1', {
      reporterId: 'user1',
      reportedEntityId: 'act100',
      entityType: 'activity',
      reason: 'spam',
      status: 'open',
      createdAt: serverTimestamp()
    });
    await seedDoc('payoutRequests/pay100', { userId: 'user1', amount: 500, status: 'pending' });
    await seedDoc('refunds/ref100', { userId: 'user1', amount: 300, status: 'pending' });
    await seedDoc('creator_applications/app100', { userId: 'user1', status: 'pending' });

    const userDb = testEnv.authenticatedContext('user1').firestore();
    const suppDb = testEnv.authenticatedContext('supporter1').firestore();
    const modDb = testEnv.authenticatedContext('mod1').firestore();
    const finDb = testEnv.authenticatedContext('fin1').firestore();
    const adminDb = testEnv.authenticatedContext('admin1').firestore();
    const superDb = testEnv.authenticatedContext('super1').firestore();
    const staleAdminDb = testEnv.authenticatedContext('stale_admin', { role: 'admin' }).firestore();
    const noDocDb = testEnv.authenticatedContext('no_doc_uid').firestore();

    // N.1 Supporter without admin rights
    await assertFails(getDoc(doc(suppDb, 'reports/rep_open_1')));
    await assertFails(getDoc(doc(suppDb, 'payoutRequests/pay100')));
    await assertFails(getDoc(doc(suppDb, 'refunds/ref100')));

    // N.2 Moderator: Reports allowed, Financial data forbidden
    await assertSucceeds(getDoc(doc(modDb, 'reports/rep_open_1')));
    await assertFails(getDoc(doc(modDb, 'payoutRequests/pay100')));
    await assertFails(getDoc(doc(modDb, 'refunds/ref100')));
    await assertFails(getDoc(doc(modDb, 'financial_ledger/led100')));

    // ── ISOLATED REPORT STATUS WORKFLOW & CONSTRAINT TESTS ──

    // 1. Positive: open -> moderation_review (no resolvedAt timestamp expected)
    await seedDoc('reports/rep_flow_review', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertSucceeds(updateDoc(doc(modDb, 'reports/rep_flow_review'), {
      status: 'moderation_review',
      resolutionNote: 'Under review',
      reviewerId: 'mod1'
    }));

    // 2. Positive: open -> resolved (requires reviewerId and resolvedAt == request.time)
    await seedDoc('reports/rep_flow_resolve', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertSucceeds(updateDoc(doc(modDb, 'reports/rep_flow_resolve'), {
      status: 'resolved',
      resolutionNote: 'Issue resolved',
      reviewerId: 'mod1',
      resolvedAt: serverTimestamp()
    }));

    // 3. Positive: pending -> dismissed (requires reviewerId and resolvedAt == request.time)
    await seedDoc('reports/rep_flow_dismiss', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'pending', createdAt: serverTimestamp() });
    await assertSucceeds(updateDoc(doc(modDb, 'reports/rep_flow_dismiss'), {
      status: 'dismissed',
      resolutionNote: 'Invalid report',
      reviewerId: 'mod1',
      resolvedAt: serverTimestamp()
    }));

    // 4. Positive: moderation_review -> resolved (requires reviewerId and resolvedAt == request.time)
    await seedDoc('reports/rep_flow_mod_resolve', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'moderation_review', createdAt: serverTimestamp() });
    await assertSucceeds(updateDoc(doc(modDb, 'reports/rep_flow_mod_resolve'), {
      status: 'resolved',
      resolutionNote: 'Resolved after review',
      reviewerId: 'mod1',
      resolvedAt: serverTimestamp()
    }));

    // 5. Terminal status: resolved/dismissed docs CANNOT be updated
    await seedDoc('reports/rep_term_resolved', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'resolved', reviewerId: 'mod1', resolvedAt: serverTimestamp(), createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_term_resolved'), { status: 'open' }));

    await seedDoc('reports/rep_term_dismissed', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'dismissed', reviewerId: 'mod1', resolvedAt: serverTimestamp(), createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_term_dismissed'), { status: 'moderation_review' }));

    // 6. Negative: Wrong reviewerId (reviewerId != auth.uid)
    await seedDoc('reports/rep_neg_reviewer', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_neg_reviewer'), {
      status: 'resolved',
      resolutionNote: 'Reviewed',
      reviewerId: 'other_mod',
      resolvedAt: serverTimestamp()
    }));

    // 7. Negative: Missing reviewerId
    await seedDoc('reports/rep_neg_noreviewer', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_neg_noreviewer'), {
      status: 'resolved',
      resolutionNote: 'Reviewed',
      resolvedAt: serverTimestamp()
    }));

    // 8. Negative: resolutionNote exceeds 1000 characters
    await seedDoc('reports/rep_neg_longnote', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_neg_longnote'), {
      status: 'resolved',
      resolutionNote: 'a'.repeat(1001),
      reviewerId: 'mod1',
      resolvedAt: serverTimestamp()
    }));

    // 9. Negative: Invalid data type for resolutionNote (number)
    await seedDoc('reports/rep_neg_badtype', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_neg_badtype'), {
      status: 'resolved',
      resolutionNote: 12345 as any,
      reviewerId: 'mod1',
      resolvedAt: serverTimestamp()
    }));

    // 10. Negative: Attempting to modify immutable field (reporterId)
    await seedDoc('reports/rep_neg_immutable', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_neg_immutable'), {
      status: 'resolved',
      reporterId: 'hacker_uid',
      reviewerId: 'mod1',
      resolvedAt: serverTimestamp()
    }));

    // 11. Negative: Missing resolvedAt timestamp for resolved status
    await seedDoc('reports/rep_neg_noresolvedat', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_neg_noresolvedat'), {
      status: 'resolved',
      resolutionNote: 'Resolved',
      reviewerId: 'mod1'
    }));

    // 12. Negative: resolvedAt timestamp in the future (not serverTimestamp)
    await seedDoc('reports/rep_neg_futuretime', { reporterId: 'user1', reportedEntityId: 'act100', entityType: 'activity', reason: 'spam', status: 'open', createdAt: serverTimestamp() });
    await assertFails(updateDoc(doc(modDb, 'reports/rep_neg_futuretime'), {
      status: 'resolved',
      resolutionNote: 'Resolved',
      reviewerId: 'mod1',
      resolvedAt: Timestamp.fromMillis(Date.now() + 100000)
    }));

    // N.3 Finance: Financial data allowed, Reports forbidden
    await assertSucceeds(getDoc(doc(finDb, 'payoutRequests/pay100')));
    await assertSucceeds(getDoc(doc(finDb, 'refunds/ref100')));
    await assertSucceeds(getDoc(doc(finDb, 'financial_ledger/led100')));
    await assertFails(getDoc(doc(finDb, 'reports/rep_open_1')));

    // Direct client updates on payoutRequests / refunds DENIED even for Finance
    await assertFails(updateDoc(doc(finDb, 'payoutRequests/pay100'), { status: 'approved' }));
    await assertFails(updateDoc(doc(finDb, 'refunds/ref100'), { status: 'processed' }));

    // N.4 Admin & Superadmin reads allowed, direct client updates DENIED
    await assertSucceeds(getDoc(doc(adminDb, 'reports/rep_open_1')));
    await assertSucceeds(getDoc(doc(superDb, 'reports/rep_open_1')));
    await assertSucceeds(getDoc(doc(adminDb, 'payoutRequests/pay100')));
    await assertSucceeds(getDoc(doc(superDb, 'payoutRequests/pay100')));

    // Direct client updates to users/{uid} privileged fields DENIED for Admin & Superadmin
    await assertFails(updateDoc(doc(adminDb, 'users/user1'), { kycStatus: 'verified' }));
    await assertFails(updateDoc(doc(superDb, 'users/user1'), { role: 'admin' }));

    // Direct client updates to payoutRequests, refunds, creator_applications DENIED for Admin & Superadmin
    await assertFails(updateDoc(doc(adminDb, 'payoutRequests/pay100'), { status: 'approved' }));
    await assertFails(updateDoc(doc(superDb, 'refunds/ref100'), { status: 'processed' }));
    await assertFails(updateDoc(doc(adminDb, 'creator_applications/app100'), { status: 'approved' }));

    // N.5 Stale token admin claim with Firestore role 'user'
    await assertFails(getDoc(doc(staleAdminDb, 'reports/rep_open_1')));
    await assertFails(getDoc(doc(staleAdminDb, 'payoutRequests/pay100')));
    await assertFails(updateDoc(doc(staleAdminDb, 'users/user1'), { kycStatus: 'verified' }));

    // N.6 Missing users/{uid} document
    await assertFails(getDoc(doc(noDocDb, 'reports/rep_open_1')));
    await assertFails(getDoc(doc(noDocDb, 'payoutRequests/pay100')));

    console.log('✅ Suite N: Hardened Security Architecture & Role Isolation Tests PASSED!');
  }

  // ==========================================
  // O. Internal Collections Locking Tests (Phase 1.2)
  // ==========================================
  {
    console.log('Running Suite O: Internal Collections Locking Tests...');
    await testEnv.clearFirestore();

    await seedDoc('users/alice', { uid: 'alice', role: 'user', onboardingCompleted: true });
    await seedDoc('users/adminUser', { uid: 'adminUser', role: 'admin', onboardingCompleted: true });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const adminDb = testEnv.authenticatedContext('adminUser').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    // 1. idempotency_keys blocked for all client contexts (including admin client)
    await assertFails(getDoc(doc(aliceDb, 'idempotency_keys/key1')));
    await assertFails(setDoc(doc(aliceDb, 'idempotency_keys/key1'), { uid: 'alice', status: 'completed' }));
    await assertFails(getDoc(doc(adminDb, 'idempotency_keys/key1')));
    await assertFails(getDoc(doc(guestDb, 'idempotency_keys/key1')));

    // 2. activity_creation_locks blocked for all client contexts
    await assertFails(getDoc(doc(aliceDb, 'activity_creation_locks/alice')));
    await assertFails(setDoc(doc(aliceDb, 'activity_creation_locks/alice'), { version: 1 }));
    await assertFails(getDoc(doc(adminDb, 'activity_creation_locks/alice')));

    // 3. rate_limits blocked for all client contexts
    await assertFails(getDoc(doc(aliceDb, 'rate_limits/alice_create_activity')));
    await assertFails(setDoc(doc(aliceDb, 'rate_limits/alice_create_activity'), { attempts: [Date.now()] }));
    await assertFails(getDoc(doc(adminDb, 'rate_limits/alice_create_activity')));

    console.log('✅ Suite O: Internal Collections Locking Tests PASSED!');
  }

  // ==========================================
  // P. Premium & Boost System Field Lock Tests (Phase 1.2)
  // ==========================================
  {
    console.log('Running Suite P: Premium & Boost System Field Lock Tests...');
    await testEnv.clearFirestore();

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const adminDb = testEnv.authenticatedContext('adminUser', { role: 'admin' }).firestore();
    const superadminDb = testEnv.authenticatedContext('superadminUser', { role: 'superadmin' }).firestore();

    await seedDoc('users/adminUser', { uid: 'adminUser', role: 'admin', onboardingCompleted: true, isBanned: false });
    await seedDoc('users/superadminUser', { uid: 'superadminUser', role: 'superadmin', onboardingCompleted: true, isBanned: false });

    // 1. premiumTier == 'tier3' on user create fails
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), {
      uid: 'alice',
      role: 'user',
      isBanned: false,
      escrowBalance: 0,
      fiatBalance: 0,
      balancesInCents: true,
      kycStatus: 'unverified',
      tokens: 0,
      successfulFreeHosts: 0,
      averageRating: 0,
      ratingCount: 0,
      successfulReferrals: 0,
      isPremium: false,
      isSupporter: false,
      isCreator: false,
      premiumTier: 'tier3'
    }));

    // 2. tempPremiumUntil on user create fails
    await assertFails(setDoc(doc(aliceDb, 'users/alice'), {
      uid: 'alice',
      role: 'user',
      isBanned: false,
      escrowBalance: 0,
      fiatBalance: 0,
      balancesInCents: true,
      kycStatus: 'unverified',
      tokens: 0,
      successfulFreeHosts: 0,
      averageRating: 0,
      ratingCount: 0,
      successfulReferrals: 0,
      isPremium: false,
      isSupporter: false,
      isCreator: false,
      tempPremiumUntil: Date.now() + 86400000
    }));

    // Seed valid user
    await seedDoc('users/alice', { uid: 'alice', role: 'user', onboardingCompleted: true, isBanned: false });

    // 3. tempPremiumUntil / tempPremiumExpiresAt on user update fails
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tempPremiumUntil: Date.now() + 86400000 }));
    await assertFails(updateDoc(doc(aliceDb, 'users/alice'), { tempPremiumExpiresAt: Date.now() + 86400000 }));

    // 4. Admin & Superadmin client cannot modify boost fields directly on activities
    await seedDoc('activities/act1', { hostId: 'alice', title: 'Test', isBoosted: false, status: 'active' });
    await assertFails(updateDoc(doc(adminDb, 'activities/act1'), { isBoosted: true, boostedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(superadminDb, 'activities/act1'), { isBoosted: true, boostedAt: serverTimestamp() }));

    console.log('✅ Suite P: Premium & Boost System Field Lock Tests PASSED!');
  }

  // ==========================================
  // Q. revenuecat_events Client Access Lockdown Tests
  // ==========================================
  {
    console.log('Running Suite Q: revenuecat_events Client Access Lockdown Tests...');
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const adminDb = testEnv.authenticatedContext('admin_user').firestore();
    const guestDb = testEnv.unauthenticatedContext().firestore();

    await seedDoc('users/admin_user', { uid: 'admin_user', role: 'admin', onboardingCompleted: true });

    // Client read/create/update/delete on revenuecat_events must fail for authenticated, admin, and guest
    await assertFails(getDoc(doc(aliceDb, 'revenuecat_events/evt_123')));
    await assertFails(setDoc(doc(aliceDb, 'revenuecat_events/evt_123'), { type: 'INITIAL_PURCHASE' }));
    await assertFails(getDoc(doc(adminDb, 'revenuecat_events/evt_123')));
    await assertFails(setDoc(doc(adminDb, 'revenuecat_events/evt_123'), { type: 'INITIAL_PURCHASE' }));
    await assertFails(getDoc(doc(guestDb, 'revenuecat_events/evt_123')));

    console.log('✅ Suite Q: revenuecat_events Client Access Lockdown Tests PASSED!');
  }

  console.log('🎉 ALL SECURITY RULES TESTS PASSED SUCCESSFULLY! 🎉');
  
  // Cleanup
  await testEnv.clearFirestore();
}

if (process.argv[1]?.endsWith('firestore.rules.test.ts')) {
  runFirestoreRulesTests().catch(err => {
    console.error('Security rules tests failed execution:', err);
    process.exit(1);
  });
}
