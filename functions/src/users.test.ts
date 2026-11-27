const assert = require("assert");

// ─── ROBUST WINDOWS CACHE MOCK HELPER ────────────────────────────────────────

function mockModule(moduleName: string, mockExports: any) {
  try {
    const resolvedPath = require.resolve(moduleName);
    const mockEntry = {
      id: resolvedPath,
      filename: resolvedPath,
      loaded: true,
      exports: mockExports,
      parent: module,
      paths: [],
    } as any;

    require.cache[resolvedPath] = mockEntry;
    const lowerDrive = resolvedPath.charAt(0).toLowerCase() + resolvedPath.slice(1);
    require.cache[lowerDrive] = mockEntry;
    const upperDrive = resolvedPath.charAt(0).toUpperCase() + resolvedPath.slice(1);
    require.cache[upperDrive] = mockEntry;
    const forwardSlashes = resolvedPath.replace(/\\/g, "/");
    require.cache[forwardSlashes] = mockEntry;
  } catch (e) {
    console.error(`Failed to mock module ${moduleName}:`, e);
  }
}

// ─── FIRESTORE IN-MEMORY MOCK ────────────────────────────────────────────────

let mockDbState: { [collection: string]: { [docId: string]: any } } = {};
let mockTransactionsRun = 0;

function cloneData(data: any): any {
  if (data === null || typeof data !== 'object') return data;
  if (typeof data.toMillis === 'function') return data;
  if (data instanceof Date) return new Date(data.getTime());
  if (Array.isArray(data)) return data.map(cloneData);
  const copy: any = {};
  for (const key of Object.keys(data)) {
    copy[key] = cloneData(data[key]);
  }
  return copy;
}

function resetMockDb() {
  mockDbState = {};
  mockTransactionsRun = 0;
}

class MockDocumentReference {
  constructor(public collectionPath: string, public docId: string) {}
  get id() { return this.docId; }
  get path() { return `${this.collectionPath}/${this.docId}`; }
  collection(path: string) {
    return new MockCollectionReference(`${this.collectionPath}/${this.docId}/${path}`);
  }
  async set(data: any, options?: any) {
    if (!mockDbState[this.collectionPath]) mockDbState[this.collectionPath] = {};
    if (options?.merge) {
      mockDbState[this.collectionPath][this.docId] = {
        ...(mockDbState[this.collectionPath][this.docId] || {}),
        ...cloneData(data)
      };
    } else {
      mockDbState[this.collectionPath][this.docId] = cloneData(data);
    }
  }
  async update(data: any) {
    if (!mockDbState[this.collectionPath]?.[this.docId]) {
      throw new Error(`Document not found: ${this.collectionPath}/${this.docId}`);
    }
    mockDbState[this.collectionPath][this.docId] = {
      ...mockDbState[this.collectionPath][this.docId],
      ...cloneData(data)
    };
  }
  async get() {
    const data = mockDbState[this.collectionPath]?.[this.docId];
    return {
      id: this.docId,
      ref: this,
      exists: data !== undefined,
      data: () => data ? cloneData(data) : undefined,
    };
  }
}

class MockQuery {
  private limitCount: number = -1;
  constructor(public collectionPath: string, public conditions: [string, string, any][]) {}

  where(field: string, op: string, value: any) {
    this.conditions.push([field, op, value]);
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  async get() {
    const collectionData = mockDbState[this.collectionPath] || {};
    let docs = Object.keys(collectionData).map(docId => {
      const data = collectionData[docId];
      const ref = new MockDocumentReference(this.collectionPath, docId);
      return {
        id: docId,
        ref,
        data: () => cloneData(data),
      };
    });

    // Filter based on conditions
    for (const [field, op, value] of this.conditions) {
      docs = docs.filter(doc => {
        const data = doc.data();
        const fieldValue = data[field];
        if (op === "==") {
          return fieldValue === value;
        }
        if (op === "array-contains") {
          return Array.isArray(fieldValue) && fieldValue.includes(value);
        }
        return true;
      });
    }

    if (this.limitCount >= 0) {
      docs = docs.slice(0, this.limitCount);
    }

    return {
      empty: docs.length === 0,
      size: docs.length,
      docs,
    };
  }
}

class MockCollectionReference {
  constructor(public collectionPath: string) {}
  doc(docId?: string) {
    const id = docId || Math.random().toString(36).substring(7);
    return new MockDocumentReference(this.collectionPath, id);
  }
  async add(data: any) {
    const docId = Math.random().toString(36).substring(7);
    if (!mockDbState[this.collectionPath]) mockDbState[this.collectionPath] = {};
    mockDbState[this.collectionPath][docId] = cloneData(data);
    return new MockDocumentReference(this.collectionPath, docId);
  }
  where(field: string, op: string, value: any) {
    return new MockQuery(this.collectionPath, [[field, op, value]]);
  }
  limit(n: number) {
    return new MockQuery(this.collectionPath, []).limit(n);
  }
  async get() {
    return new MockQuery(this.collectionPath, []).get();
  }
}

const mockFieldValue = {
  serverTimestamp: () => ({ __type: "serverTimestamp" }),
  increment: (n: number) => ({ __type: "increment", value: n }),
  arrayUnion: (...elements: any[]) => ({ __type: "arrayUnion", value: elements }),
  arrayRemove: (...elements: any[]) => ({ __type: "arrayRemove", value: elements }),
  delete: () => ({ __type: "delete" }),
};

class MockBatch {
  private operations: (() => void)[] = [];

  update(ref: MockDocumentReference, data: any) {
    this.operations.push(() => {
      const doc = mockDbState[ref.collectionPath]?.[ref.docId];
      if (!doc) return;
      
      const updatedDoc = { ...doc };
      Object.keys(data).forEach(key => {
        const value = data[key];
        if (key.includes('.')) {
          const parts = key.split('.');
          let current = updatedDoc;
          for (let i = 0; i < parts.length - 1; i++) {
            if (!current[parts[i]]) current[parts[i]] = {};
            current = current[parts[i]];
          }
          const lastPart = parts[parts.length - 1];
          if (value && value.__type === "delete") {
            delete current[lastPart];
          } else {
            current[lastPart] = value;
          }
        } else {
          if (value && value.__type === "arrayRemove") {
            const arr = Array.isArray(updatedDoc[key]) ? updatedDoc[key] : [];
            updatedDoc[key] = arr.filter((x: any) => !value.value.includes(x));
          } else if (value && value.__type === "delete") {
            delete updatedDoc[key];
          } else {
            updatedDoc[key] = value;
          }
        }
      });
      mockDbState[ref.collectionPath][ref.docId] = cloneData(updatedDoc);
    });
  }

  delete(ref: MockDocumentReference) {
    this.operations.push(() => {
      if (mockDbState[ref.collectionPath]) {
        delete mockDbState[ref.collectionPath][ref.docId];
      }
    });
  }

  async commit() {
    for (const op of this.operations) {
      op();
    }
    this.operations = [];
  }
}

class MockTransaction {
  async get(ref: MockDocumentReference) {
    const data = mockDbState[ref.collectionPath]?.[ref.docId];
    return {
      id: ref.docId,
      ref: ref,
      exists: data !== undefined,
      data: () => data ? cloneData(data) : undefined,
    };
  }
  set(ref: MockDocumentReference, data: any, options?: any) {
    if (!mockDbState[ref.collectionPath]) mockDbState[ref.collectionPath] = {};
    if (options?.merge) {
      mockDbState[ref.collectionPath][ref.docId] = {
        ...(mockDbState[ref.collectionPath][ref.docId] || {}),
        ...cloneData(data)
      };
    } else {
      mockDbState[ref.collectionPath][ref.docId] = cloneData(data);
    }
  }
  update(ref: MockDocumentReference, data: any) {
    const doc = mockDbState[ref.collectionPath]?.[ref.docId];
    if (!doc) {
      throw new Error(`Document not found for update: ${ref.collectionPath}/${ref.docId}`);
    }
    const updatedDoc = { ...doc };
    Object.keys(data).forEach(key => {
      const value = data[key];
      if (key.includes('.')) {
        const parts = key.split('.');
        let current = updatedDoc;
        for (let i = 0; i < parts.length - 1; i++) {
          if (!current[parts[i]]) current[parts[i]] = {};
          current = current[parts[i]];
        }
        const lastPart = parts[parts.length - 1];
        if (value && value.__type === "delete") {
          delete current[lastPart];
        } else if (value && value.__type === "arrayUnion") {
          const arr = Array.isArray(current[lastPart]) ? current[lastPart] : [];
          const newArr = [...arr];
          value.value.forEach((x: any) => {
            if (!newArr.includes(x)) newArr.push(x);
          });
          current[lastPart] = newArr;
        } else if (value && value.__type === "arrayRemove") {
          const arr = Array.isArray(current[lastPart]) ? current[lastPart] : [];
          current[lastPart] = arr.filter((x: any) => !value.value.includes(x));
        } else {
          current[lastPart] = value;
        }
      } else {
        if (value && value.__type === "arrayUnion") {
          const arr = Array.isArray(updatedDoc[key]) ? updatedDoc[key] : [];
          const newArr = [...arr];
          value.value.forEach((x: any) => {
            if (!newArr.includes(x)) newArr.push(x);
          });
          updatedDoc[key] = newArr;
        } else if (value && value.__type === "arrayRemove") {
          const arr = Array.isArray(updatedDoc[key]) ? updatedDoc[key] : [];
          updatedDoc[key] = arr.filter((x: any) => !value.value.includes(x));
        } else if (value && value.__type === "delete") {
          delete updatedDoc[key];
        } else {
          updatedDoc[key] = value;
        }
      }
    });
    mockDbState[ref.collectionPath][ref.docId] = cloneData(updatedDoc);
  }
  delete(ref: MockDocumentReference) {
    if (mockDbState[ref.collectionPath]) {
      delete mockDbState[ref.collectionPath][ref.docId];
    }
  }
}

const mockDb = {
  collection: (path: string) => new MockCollectionReference(path),
  collectionGroup: (path: string) => new MockCollectionReference(path),
  recursiveDelete: async (ref: MockDocumentReference) => {
    delete mockDbState[ref.collectionPath]?.[ref.docId];
    for (const path of Object.keys(mockDbState)) {
      if (path.startsWith(ref.path + '/')) delete mockDbState[path];
    }
  },
  batch: () => new MockBatch(),
  runTransaction: async (callback: any) => {
    mockTransactionsRun++;
    const transaction = new MockTransaction();
    return callback(transaction);
  },
};

const firestoreFunc = () => mockDb;
(firestoreFunc as any).FieldValue = mockFieldValue;

const mockAdmin = {
  firestore: firestoreFunc,
  auth: () => ({
    getUser: async (uid: string) => ({ uid, metadata: {} }),
    getUsers: async (identifiers: Array<{ email?: string; uid?: string }>) => {
      const users: any[] = [];
      const usersCol = mockDbState['users'] || {};
      for (const idObj of identifiers) {
        if (idObj.email) {
          const emailLower = idObj.email.trim().toLowerCase();
          for (const uId of Object.keys(usersCol)) {
            const uData = usersCol[uId];
            if (uData.email && uData.email.trim().toLowerCase() === emailLower) {
              users.push({ uid: uId, email: uData.email });
            }
          }
        }
      }
      return { users, notFound: [] };
    }
  }),
  storage: () => ({
    bucket: () => ({
      deleteFiles: async (options: any) => {
        console.log(`Mock storage: deleteFiles with prefix ${options.prefix}`);
      }
    })
  })
};

const mockTimestamp = {
  fromDate: (d: Date) => ({
    toMillis: () => d.getTime(),
    toDate: () => d,
  })
};

mockModule("firebase-admin", mockAdmin);
mockModule("firebase-admin/firestore", { FieldValue: mockFieldValue, Timestamp: mockTimestamp });

// ─── FIREBASE FUNCTIONS IN-MEMORY MOCK ────────────────────────────────────────

class HttpsError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = "HttpsError";
  }
}

const mockFunctionsHttps = {
  onCall: (optsOrHandler: any, handlerFn?: any) => {
    const actualHandler = typeof optsOrHandler === 'function' ? optsOrHandler : handlerFn;
    return async (reqOrData: any, authOrContext?: any) => {
      let authObj = null;
      let dataObj = reqOrData;
      if (reqOrData && typeof reqOrData === 'object' && ('data' in reqOrData || 'auth' in reqOrData)) {
        dataObj = reqOrData.data;
        authObj = reqOrData.auth || null;
      } else if (authOrContext && typeof authOrContext === 'object') {
        authObj = authOrContext.auth ? authOrContext.auth : authOrContext;
      }
      return actualHandler({ data: dataObj, auth: authObj });
    };
  },
  HttpsError: HttpsError,
};

mockModule("firebase-functions/v2/https", mockFunctionsHttps);

const mockFunctionsFirestore = {
  onDocumentCreated: (path: string, handler: any) => handler,
  onDocumentUpdated: (path: string, handler: any) => handler,
};

mockModule("firebase-functions/v2/firestore", mockFunctionsFirestore);

const mockFunctionsV1 = {
  runWith: (_options: any): any => mockFunctionsV1,
  config: () => ({}),
  https: {
    onCall: (handler: any) => handler,
    HttpsError: HttpsError,
  },
  auth: {
    user: () => ({
      onCreate: (handler: any) => handler,
      onDelete: (handler: any) => handler,
    }),
  },
};
mockModule("firebase-functions/v1", mockFunctionsV1);

// ─── IMPORTS UNDER TEST ──────────────────────────────────────────────────────

const { applyReferralCode, onUserCreated, getOrganizerAnalytics, submitCreatorApplication, getCanonicalActivitiesCount } = require("./users");

// ─── TEST CASES ──────────────────────────────────────────────────────────────

async function testLaunchCampaign2026() {
  console.log("Running testLaunchCampaign2026...");

  // 1. User created inside launch campaign window (e.g. 2026-08-15)
  resetMockDb();
  const validUser = {
    uid: "camp_user_1",
    email: "camp1@activa.app",
    metadata: {
      creationTime: "2026-08-15T12:00:00.000Z"
    }
  };

  await onUserCreated(validUser);
  const grantedDoc = mockDbState["users"]?.["camp_user_1"];
  assert.strictEqual(grantedDoc?.isPremium, true, "User should receive campaign premium");
  assert.strictEqual(grantedDoc?.premiumCampaignId, "launch_2026");
  assert.strictEqual(grantedDoc?.premiumSource, "launch_campaign_2026");

  // Check idempotency - re-executing must not change or extend dates
  const originalExpiry = grantedDoc.premiumExpiresAt;
  await onUserCreated(validUser);
  assert.strictEqual(mockDbState["users"]["camp_user_1"].premiumExpiresAt, originalExpiry);

  // 2. User created BEFORE campaign window (e.g. 2026-06-01)
  resetMockDb();
  const earlyUser = {
    uid: "early_user",
    email: "early@activa.app",
    metadata: {
      creationTime: "2026-06-01T12:00:00.000Z"
    }
  };
  await onUserCreated(earlyUser);
  assert.strictEqual(mockDbState["users"]?.["early_user"]?.isPremium, undefined, "Early user should NOT receive premium");

  // 3. User created WITHOUT creationTime metadata -> no fallback to new Date()
  resetMockDb();
  const noMetaUser = {
    uid: "no_meta_user",
    email: "nometa@activa.app",
    metadata: {}
  };
  await onUserCreated(noMetaUser);
  assert.strictEqual(mockDbState["users"]?.["no_meta_user"]?.isPremium, undefined, "Missing creationTime user should NOT receive premium");

  console.log("✅ testLaunchCampaign2026 passed successfully!");
}

async function testGetOrganizerAnalytics() {
  console.log("Running testGetOrganizerAnalytics...");
  resetMockDb();

  // Seed user, place, and telemetry events
  mockDbState["users"] = {
    "host_1": { uid: "host_1", role: "creator", isOrganizer: true },
    "other_user": { uid: "other_user", role: "user" },
    "creator_user": { uid: "creator_user", role: "creator" },
    "supporter_user": { uid: "supporter_user", role: "supporter" },
    "mod_user": { uid: "mod_user", role: "moderator" },
    "fin_user": { uid: "fin_user", role: "finance" },
    "admin_user": { uid: "admin_user", role: "admin" },
    "super_user": { uid: "super_user", role: "superadmin" },
  };

  const now = Date.now();
  const ninetyOneDaysOld = now - 91 * 24 * 60 * 60 * 1000;

  mockDbState["places"] = {
    "place_100": { id: "place_100", hostId: "host_1", title: "My Beach Volleyball Court" },
  };

  mockDbState["activities"] = {
    "act_100": { id: "act_100", hostId: "host_1", title: "Beach Volleyball Game" },
  };

  mockDbState["telemetry_events"] = {
    "e1": { entity_id: "place_100", event_type: "card_open", timestamp: now },
    "e2": { entity_id: "place_100", event_type: "card_open", timestamp: now },
    "e3": { entity_id: "place_100", event_type: "favorite", timestamp: now },
    "e4": { entity_id: "place_100", event_type: "share", timestamp: now },
    "e5": { entity_id: "place_100", event_type: "directions", timestamp: now },
    "e6": { entity_id: "place_100", event_type: "card_open", timestamp: ninetyOneDaysOld }, // >90 days old (ignored)
    "e7": { entity_id: "place_100", event_type: "impression", timestamp: now }, // Not in whitelist (ignored)
    "e8": { entity_id: "other_place", event_type: "card_open", timestamp: now },
  };

  // 1. Unauthenticated call
  await assert.rejects(
    async () => { await getOrganizerAnalytics({ data: { entityId: "place_100", entityType: "place" } }); },
    (err: any) => err.code === "unauthenticated"
  );

  // 2. Invalid entityType call
  await assert.rejects(
    async () => { await getOrganizerAnalytics({ data: { entityId: "place_100", entityType: "unknown" }, auth: { uid: "host_1" } }); },
    (err: any) => err.code === "invalid-argument"
  );

  // 3. Unauthorized callers (foreign user, creator, supporter) -> permission-denied
  const deniedUids = ["other_user", "creator_user", "supporter_user"];
  for (const deniedUid of deniedUids) {
    await assert.rejects(
      async () => { await getOrganizerAnalytics({ data: { entityId: "place_100", entityType: "place" }, auth: { uid: deniedUid } }); },
      (err: any) => err.code === "permission-denied"
    );
  }

  // 4. Moderator caller on foreign analytics -> DENIED (permission-denied)
  await assert.rejects(
    async () => { await getOrganizerAnalytics({ data: { entityId: "place_100", entityType: "place" }, auth: { uid: "mod_user" } }); },
    (err: any) => err.code === "permission-denied"
  );

  // 5. Finance caller on foreign analytics -> DENIED (permission-denied)
  await assert.rejects(
    async () => { await getOrganizerAnalytics({ data: { entityId: "place_100", entityType: "place" }, auth: { uid: "fin_user" } }); },
    (err: any) => err.code === "permission-denied"
  );

  // 6. Missing users/{uid} document -> DENIED (permission-denied)
  await assert.rejects(
    async () => { await getOrganizerAnalytics({ data: { entityId: "place_100", entityType: "place" }, auth: { uid: "nonexistent_user_uid" } }); },
    (err: any) => err.code === "permission-denied"
  );

  // 7. Authorized owner place call -> SUCCESS
  const placeStats = await getOrganizerAnalytics({
    data: { entityId: "place_100", entityType: "place" },
    auth: { uid: "host_1" }
  });
  assert.deepStrictEqual(placeStats, { opens: 2, saves: 1, shares: 1, directions: 1 });

  // 8. Authorized host activity call -> SUCCESS
  const activityStats = await getOrganizerAnalytics({
    data: { entityId: "act_100", entityType: "activity" },
    auth: { uid: "host_1" }
  });
  assert.deepStrictEqual(activityStats, { opens: 0, saves: 0, shares: 0, directions: 0 });

  // 9. Admin bypass on foreign place analytics -> SUCCESS
  const adminPlaceStats = await getOrganizerAnalytics({
    data: { entityId: "place_100", entityType: "place" },
    auth: { uid: "admin_user" }
  });
  assert.deepStrictEqual(adminPlaceStats, { opens: 2, saves: 1, shares: 1, directions: 1 });

  // 10. Superadmin bypass on foreign place analytics -> SUCCESS
  const superPlaceStats = await getOrganizerAnalytics({
    data: { entityId: "place_100", entityType: "place" },
    auth: { uid: "super_user" }
  });
  assert.deepStrictEqual(superPlaceStats, { opens: 2, saves: 1, shares: 1, directions: 1 });

  console.log("✅ testGetOrganizerAnalytics passed successfully!");
}

async function testApplyReferralCode() {
  console.log("Running testApplyReferralCode...");

  const seedFixtures = () => {
    resetMockDb();
    mockDbState["users"] = {
      alice: { uid: "alice", displayName: "Alice", role: "user" },
      bob: { uid: "bob", displayName: "Bob", role: "user" },
    };
    mockDbState["referralCodes"] = {
      BOBCODE: { uid: "bob" },
      ALICECODE: { uid: "alice" },
    };
  };

  // 1. Unauthenticated Call
  seedFixtures();
  await assert.rejects(
    applyReferralCode({ code: "BOBCODE" }, null),
    (err: any) => err.name === "HttpsError" && err.code === "unauthenticated"
  );

  // 2. Missing/Invalid code parameter
  seedFixtures();
  await assert.rejects(
    applyReferralCode({}, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "invalid-argument"
  );

  // 3. Invalid Referral Code
  seedFixtures();
  await assert.rejects(
    applyReferralCode({ code: "INVALID_CODE" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "not-found"
  );

  // 4. Self-referral block
  seedFixtures();
  await assert.rejects(
    applyReferralCode({ code: "ALICECODE" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "failed-precondition"
  );

  // 5. Caller Profile not found
  seedFixtures();
  await assert.rejects(
    applyReferralCode({ code: "BOBCODE" }, { uid: "non_existent" }),
    (err: any) => err.name === "HttpsError" && err.code === "not-found"
  );

  // 6. Successful application (with whitespace/case sanitization)
  seedFixtures();
  const res = await applyReferralCode({ code: "  bobcode  " }, { uid: "alice" });
  assert.deepStrictEqual(res, { success: true });
  assert.strictEqual(mockDbState["users"]["alice"].referredBy, "bob");

  // 7. Idempotency (already referred)
  await assert.rejects(
    applyReferralCode({ code: "BOBCODE" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "already-exists"
  );

  console.log("✅ testApplyReferralCode passed successfully!");
}

async function testResolveLoginIdentifier() {
  console.log("Running testResolveLoginIdentifier...");

  const { resolveLoginIdentifier } = require("./users");

  const seedFixtures = () => {
    resetMockDb();
    mockDbState["users"] = {
      alice: { uid: "alice", displayName: "Alice", email: "alice@example.com", username: "Alice_Un", usernameLowercase: "alice_un" },
      bob: { uid: "bob", displayName: "Bob", email: "bob@example.com", username: "bob_un" }, // Fallback test (no lowercase field)
    };
  };

  // 1. Missing/Invalid username parameter
  seedFixtures();
  await assert.rejects(
    resolveLoginIdentifier({}, null),
    (err: any) => err.name === "HttpsError" && err.code === "invalid-argument"
  );

  // 2. Illegal username format/length returns null email
  seedFixtures();
  let res = await resolveLoginIdentifier({ username: "a" }, null);
  assert.deepStrictEqual(res, { email: null });

  res = await resolveLoginIdentifier({ username: "invalid_char!" }, null);
  assert.deepStrictEqual(res, { email: null });

  // 3. Non-existent username
  seedFixtures();
  res = await resolveLoginIdentifier({ username: "nonexistent" }, null);
  assert.deepStrictEqual(res, { email: null });

  // 4. Existing username via usernameLowercase
  seedFixtures();
  res = await resolveLoginIdentifier({ username: "  ALICE_UN  " }, null);
  assert.deepStrictEqual(res, { email: "alice@example.com" });

  // 5. Existing username via fallback to username field
  seedFixtures();
  res = await resolveLoginIdentifier({ username: "  BOB_UN  " }, null);
  assert.deepStrictEqual(res, { email: "bob@example.com" });

  console.log("✅ testResolveLoginIdentifier passed successfully!");
}

async function testOnUserDeleted() {
  console.log("Running testOnUserDeleted...");

  // Seed user, activities, friendships, notifications
  resetMockDb();
  mockDbState["users"] = {
    alice: { uid: "alice", displayName: "Alice", email: "alice@example.com", username: "alice_un", friends: ["bob"], friendRequestsSent: ["charlie"] },
    bob: { uid: "bob", displayName: "Bob", email: "bob@example.com", username: "bob_un", friends: ["alice"] },
    charlie: { uid: "charlie", displayName: "Charlie", email: "charlie@example.com", friendRequestsReceived: ["alice"] },
  };
  mockDbState["activities"] = {
    act1: { id: "act1", title: "Activity 1", hostId: "alice", status: "active", participantIds: ["alice", "bob"], participantsPreview: [{ uid: "alice" }, { uid: "bob" }] },
    act2: { id: "act2", title: "Activity 2", hostId: "bob", status: "active", participantIds: ["bob", "alice"], participantsPreview: [{ uid: "bob" }, { uid: "alice" }] },
  };
  mockDbState["activities/act1/participants"] = {
    alice: { uid: "alice" },
    bob: { uid: "bob" },
  };
  mockDbState["activities/act2/participants"] = {
    bob: { uid: "bob" },
    alice: { uid: "alice" },
  };
  mockDbState["notifications"] = {
    n1: { recipientId: "alice", senderId: "bob" },
    n2: { recipientId: "bob", senderId: "alice" },
  };

  // Mock admin.storage().bucket().deleteFiles
  const mockBucket = {
    deleteFiles: async (options: any) => {
      console.log(`Mock storage: deleteFiles with prefix ${options.prefix}`);
    }
  };
  (mockAdmin as any).storage = () => ({
    bucket: () => mockBucket
  });

  const { onUserDeleted } = require("./users");

  await onUserDeleted({ uid: "alice" });

  // Assertions:
  // 1. Alice's user doc is deleted
  assert.strictEqual(mockDbState["users"]["alice"], undefined);

  // 2. Bob's friends list is updated (alice removed)
  assert.deepStrictEqual(mockDbState["users"]["bob"].friends, []);

  // 3. Charlie's friendRequestsReceived is updated (alice removed)
  assert.deepStrictEqual(mockDbState["users"]["charlie"].friendRequestsReceived, []);

  // 4. hosted activity act1 status is cancelled
  assert.strictEqual(mockDbState["activities"]["act1"].status, "cancelled");

  // 5. participant activity act2 participant list is updated (alice removed)
  assert.deepStrictEqual(mockDbState["activities"]["act2"].participantIds, ["bob"]);

  // 6. notifications n1 and n2 are deleted
  assert.strictEqual(mockDbState["notifications"]["n1"], undefined);
  assert.strictEqual(mockDbState["notifications"]["n2"], undefined);

  // 7. participants subcollection documents for alice are deleted
  assert.strictEqual(mockDbState["activities/act1/participants"]["alice"], undefined);
  assert.strictEqual(mockDbState["activities/act2/participants"]["alice"], undefined);

  console.log("✅ testOnUserDeleted passed successfully!");
}

async function testSecureSendFriendRequest() {
  console.log("Running testSecureSendFriendRequest...");
  const { secureSendFriendRequest } = require("./users");

  const seedFixtures = () => {
    resetMockDb();
    mockDbState["users"] = {
      alice: { uid: "alice", displayName: "Alice", username: "alice_un", role: "user", friends: [], friendRequestsSent: [], friendRequestsReceived: [] },
      bob: { uid: "bob", displayName: "Bob", username: "bob_un", role: "user", friends: [], friendRequestsSent: [], friendRequestsReceived: [] },
      charlie: { uid: "charlie", displayName: "Charlie", username: "charlie_un", role: "user", friends: ["alice"], friendRequestsSent: [], friendRequestsReceived: [] },
      dave: { uid: "dave", displayName: "Dave", username: "dave_un", role: "user", friends: [], friendRequestsSent: [], friendRequestsReceived: [], blacklist: { hard: ["alice"] } },
    };
    mockDbState["notifications"] = {};
  };

  // 1. Unauthenticated
  seedFixtures();
  await assert.rejects(
    secureSendFriendRequest({ toUserId: "bob" }, null),
    (err: any) => err.name === "HttpsError" && err.code === "unauthenticated"
  );

  // 2. Missing toUserId
  seedFixtures();
  await assert.rejects(
    secureSendFriendRequest({}, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "invalid-argument"
  );

  // 3. Self request
  seedFixtures();
  await assert.rejects(
    secureSendFriendRequest({ toUserId: "alice" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "failed-precondition"
  );

  // 4. Sender or recipient not found
  seedFixtures();
  await assert.rejects(
    secureSendFriendRequest({ toUserId: "nonexistent" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "not-found"
  );

  // 5. Already friends
  seedFixtures();
  mockDbState["users"]["alice"].friends = ["charlie"];
  await assert.rejects(
    secureSendFriendRequest({ toUserId: "charlie" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "already-exists"
  );

  // 6. Blocked user
  seedFixtures();
  await assert.rejects(
    secureSendFriendRequest({ toUserId: "dave" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "permission-denied"
  );

  // 7. Successful request
  seedFixtures();
  const res = await secureSendFriendRequest({ toUserId: "bob" }, { uid: "alice" });
  assert.deepStrictEqual(res, { success: true });
  assert.deepStrictEqual(mockDbState["users"]["alice"].friendRequestsSent, ["bob"]);
  assert.deepStrictEqual(mockDbState["users"]["bob"].friendRequestsReceived, ["alice"]);
  
  // Verify notification
  const notifKeys = Object.keys(mockDbState["notifications"] || {});
  assert.strictEqual(notifKeys.length, 1);
  const notif = mockDbState["notifications"][notifKeys[0]];
  assert.strictEqual(notif.recipientId, "bob");
  assert.strictEqual(notif.senderId, "alice");
  assert.strictEqual(notif.type, "friend_request");
  assert.strictEqual(notif.isRead, false);
  assert.strictEqual(notif.senderProfile.displayName, "@alice_un");

  // 8. Duplicate request
  await assert.rejects(
    secureSendFriendRequest({ toUserId: "bob" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "already-exists"
  );

  console.log("✅ testSecureSendFriendRequest passed successfully!");
}

async function testSecureAcceptFriendRequest() {
  console.log("Running testSecureAcceptFriendRequest...");
  const { secureAcceptFriendRequest } = require("./users");

  const seedFixtures = () => {
    resetMockDb();
    mockDbState["users"] = {
      alice: { uid: "alice", displayName: "Alice", role: "user", friends: [], friendRequestsSent: [], friendRequestsReceived: ["bob"] },
      bob: { uid: "bob", displayName: "Bob", role: "user", friends: [], friendRequestsSent: ["alice"], friendRequestsReceived: [] },
      charlie: { uid: "charlie", displayName: "Charlie", role: "user", friends: [], friendRequestsSent: [], friendRequestsReceived: [] },
    };
    mockDbState["notifications"] = {
      "friend_request_friend_req_bob_alice_alice": {
        id: "friend_request_friend_req_bob_alice_alice",
        recipientId: "alice",
        actorId: "bob",
        type: "friend_request",
        title: "Neue Freundschaftsanfrage",
        isRead: false
      }
    };
  };

  // 1. Unauthenticated
  seedFixtures();
  await assert.rejects(
    secureAcceptFriendRequest({ fromUserId: "bob" }, null),
    (err: any) => err.name === "HttpsError" && err.code === "unauthenticated"
  );

  // 2. Missing fromUserId
  seedFixtures();
  await assert.rejects(
    secureAcceptFriendRequest({}, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "invalid-argument"
  );

  // 3. Self accept
  seedFixtures();
  await assert.rejects(
    secureAcceptFriendRequest({ fromUserId: "alice" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "failed-precondition"
  );

  // 4. No pending request
  seedFixtures();
  await assert.rejects(
    secureAcceptFriendRequest({ fromUserId: "charlie" }, { uid: "alice" }),
    (err: any) => err.name === "HttpsError" && err.code === "failed-precondition"
  );

  // 5. Successful accept -> atomic user + notification update
  seedFixtures();
  const res = await secureAcceptFriendRequest({ fromUserId: "bob" }, { uid: "alice" });
  assert.deepStrictEqual(res, { success: true });
  assert.deepStrictEqual(mockDbState["users"]["alice"].friends, ["bob"]);
  assert.deepStrictEqual(mockDbState["users"]["bob"].friends, ["alice"]);
  assert.deepStrictEqual(mockDbState["users"]["alice"].friendRequestsReceived, []);
  assert.deepStrictEqual(mockDbState["users"]["bob"].friendRequestsSent, []);
  assert.strictEqual(mockDbState["notifications"]["friend_request_friend_req_bob_alice_alice"].responseStatus, "accepted");
  assert.strictEqual(mockDbState["notifications"]["friend_request_friend_req_bob_alice_alice"].isRead, true);

  // 6. Idempotent accept / Race Condition (Already friends)
  const res2 = await secureAcceptFriendRequest({ fromUserId: "bob" }, { uid: "alice" });
  assert.deepStrictEqual(res2, { success: true });
  assert.deepStrictEqual(mockDbState["users"]["alice"].friends, ["bob"]);
  assert.strictEqual(mockDbState["notifications"]["friend_request_friend_req_bob_alice_alice"].responseStatus, "accepted");

  console.log("✅ testSecureAcceptFriendRequest passed successfully!");
}

async function testSecureDeclineFriendRequest() {
  console.log("Running testSecureDeclineFriendRequest...");
  const { secureDeclineFriendRequest } = require("./users");

  resetMockDb();
  mockDbState["users"] = {
    alice: { uid: "alice", displayName: "Alice", role: "user", friends: [], friendRequestsSent: [], friendRequestsReceived: ["bob"] },
    bob: { uid: "bob", displayName: "Bob", role: "user", friends: [], friendRequestsSent: ["alice"], friendRequestsReceived: [] },
  };
  mockDbState["notifications"] = {
    "friend_request_friend_req_bob_alice_alice": {
      id: "friend_request_friend_req_bob_alice_alice",
      recipientId: "alice",
      actorId: "bob",
      type: "friend_request",
      title: "Neue Freundschaftsanfrage",
      isRead: false
    }
  };

  const res = await secureDeclineFriendRequest({ fromUserId: "bob" }, { uid: "alice" });
  assert.deepStrictEqual(res, { success: true });
  assert.deepStrictEqual(mockDbState["users"]["alice"].friendRequestsReceived, []);
  assert.deepStrictEqual(mockDbState["users"]["bob"].friendRequestsSent, []);
  assert.strictEqual(mockDbState["notifications"]["friend_request_friend_req_bob_alice_alice"].responseStatus, "declined");
  assert.strictEqual(mockDbState["notifications"]["friend_request_friend_req_bob_alice_alice"].isRead, true);

  // Idempotent decline
  const res2 = await secureDeclineFriendRequest({ fromUserId: "bob" }, { uid: "alice" });
  assert.deepStrictEqual(res2, { success: true });

  console.log("✅ testSecureDeclineFriendRequest passed successfully!");
}

async function testSecureCancelFriendRequest() {
  console.log("Running testSecureCancelFriendRequest...");
  const { secureCancelFriendRequest } = require("./users");

  resetMockDb();
  mockDbState["users"] = {
    alice: { uid: "alice", displayName: "Alice", role: "user", friends: [], friendRequestsSent: ["bob"], friendRequestsReceived: [] },
    bob: { uid: "bob", displayName: "Bob", role: "user", friends: [], friendRequestsSent: [], friendRequestsReceived: ["alice"] },
  };
  mockDbState["notifications"] = {
    "friend_request_friend_req_alice_bob_bob": {
      id: "friend_request_friend_req_alice_bob_bob",
      recipientId: "bob",
      actorId: "alice",
      type: "friend_request",
      title: "Neue Freundschaftsanfrage",
      isRead: false
    }
  };

  const res = await secureCancelFriendRequest({ toUserId: "bob" }, { uid: "alice" });
  assert.deepStrictEqual(res, { success: true });
  assert.deepStrictEqual(mockDbState["users"]["alice"].friendRequestsSent, []);
  assert.deepStrictEqual(mockDbState["users"]["bob"].friendRequestsReceived, []);
  assert.strictEqual(mockDbState["notifications"]["friend_request_friend_req_alice_bob_bob"].responseStatus, "cancelled");
  assert.notStrictEqual(mockDbState["notifications"]["friend_request_friend_req_alice_bob_bob"].responseStatus, "declined");
  assert.strictEqual(mockDbState["notifications"]["friend_request_friend_req_alice_bob_bob"].isRead, true);

  // Idempotent cancel
  const res2 = await secureCancelFriendRequest({ toUserId: "bob" }, { uid: "alice" });
  assert.deepStrictEqual(res2, { success: true });

  console.log("✅ testSecureCancelFriendRequest passed successfully!");
}

async function testSubmitCreatorApplication() {
  console.log("Running testSubmitCreatorApplication...");

  // 1. Unauthenticated call
  resetMockDb();
  await assert.rejects(
    submitCreatorApplication({}, null),
    (err: any) => err.name === "HttpsError" && err.code === "unauthenticated"
  );

  const db = mockAdmin.firestore() as any;

  const setupUser = (uid: string, profile: any) => {
    mockDbState["users"] = mockDbState["users"] || {};
    mockDbState["users"][uid] = profile;
  };

  const setupActivities = (activities: Array<{ id: string; hostId: string; status: string }>) => {
    mockDbState["activities"] = mockDbState["activities"] || {};
    activities.forEach(act => {
      mockDbState["activities"][act.id] = { hostId: act.hostId, status: act.status };
    });
  };

  // 2. Direct unit tests for getCanonicalActivitiesCount
  resetMockDb();
  // 2a. 20 completed hosted activities => 20
  const act20Completed = Array.from({ length: 20 }, (_, i) => ({ id: `act_c_${i}`, hostId: "u_test", status: "completed" }));
  setupActivities(act20Completed);
  const count1 = await getCanonicalActivitiesCount(db, "u_test");
  assert.strictEqual(count1, 20, "20 completed hosted activities must return 20");

  // 2b. 19 completed + 1 active hosted activity => 19
  resetMockDb();
  const act19Completed1Active = [
    ...Array.from({ length: 19 }, (_, i) => ({ id: `act_c_${i}`, hostId: "u_test", status: "completed" })),
    { id: "act_active_1", hostId: "u_test", status: "active" }
  ];
  setupActivities(act19Completed1Active);
  const count2 = await getCanonicalActivitiesCount(db, "u_test");
  assert.strictEqual(count2, 19, "19 completed + 1 active hosted activity must return 19");

  // 2c. 19 completed + 1 cancelled hosted activity => 19
  resetMockDb();
  const act19Completed1Cancelled = [
    ...Array.from({ length: 19 }, (_, i) => ({ id: `act_c_${i}`, hostId: "u_test", status: "completed" })),
    { id: "act_canc_1", hostId: "u_test", status: "cancelled" }
  ];
  setupActivities(act19Completed1Cancelled);
  const count3 = await getCanonicalActivitiesCount(db, "u_test");
  assert.strictEqual(count3, 19, "19 completed + 1 cancelled hosted activity must return 19");

  // 2d. 0 completed + 20 active hosted activities => 0
  resetMockDb();
  const act20Active = Array.from({ length: 20 }, (_, i) => ({ id: `act_a_${i}`, hostId: "u_test", status: "active" }));
  setupActivities(act20Active);
  const count4 = await getCanonicalActivitiesCount(db, "u_test");
  assert.strictEqual(count4, 0, "0 completed + 20 active hosted activities must return 0");

  // 2e. 20 completed activities of another host => 0
  resetMockDb();
  const act20OtherHost = Array.from({ length: 20 }, (_, i) => ({ id: `act_o_${i}`, hostId: "other_host", status: "completed" }));
  setupActivities(act20OtherHost);
  const count5 = await getCanonicalActivitiesCount(db, "u_test");
  assert.strictEqual(count5, 0, "20 completed activities of another host must return 0");

  // 2f. userData.activitiesCount = 20, but actual completed hosted activities = 19 => 19
  resetMockDb();
  setupUser("u_test", { activitiesCount: 20 });
  setupActivities(act19Completed1Active);
  const count6 = await getCanonicalActivitiesCount(db, "u_test");
  assert.strictEqual(count6, 19, "userData.activitiesCount = 20 must be ignored when actual completed count is 19");

  // 3. Callable Function tests (submitCreatorApplication)
  // 3a. 20 completed hosted activities / 4.4 rating / 10 reviews => ALLOWED
  resetMockDb();
  setupUser("user1", { displayName: "User One", isCreator: false, averageRating: 4.4, ratingCount: 10 });
  setupActivities(act20Completed.map(a => ({ ...a, hostId: "user1" })));
  const res1 = await submitCreatorApplication({}, { uid: "user1" });
  assert.strictEqual(res1.success, true);
  assert.ok(res1.applicationId);
  const createdApp = Object.values(mockDbState["creator_applications"] || {})[0] as any;
  assert.strictEqual(createdApp.userId, "user1");
  assert.strictEqual(createdApp.activitiesCount, 20);
  assert.strictEqual(createdApp.averageRating, 4.4);
  assert.strictEqual(createdApp.ratingCount, 10);
  assert.strictEqual(createdApp.status, "pending");

  // 3b. 19 completed + 1 active / 4.4 rating / 10 reviews => REJECTED
  resetMockDb();
  setupUser("user2", { displayName: "User Two", isCreator: false, averageRating: 4.4, ratingCount: 10 });
  setupActivities(act19Completed1Active.map(a => ({ ...a, hostId: "user2" })));
  await assert.rejects(
    submitCreatorApplication({}, { uid: "user2" }),
    (err: any) => err.name === "HttpsError" && err.code === "failed-precondition"
  );

  // 3c. 20 completed / 4.39 rating / 10 reviews => REJECTED
  resetMockDb();
  setupUser("user3", { displayName: "User Three", isCreator: false, averageRating: 4.39, ratingCount: 10 });
  setupActivities(act20Completed.map(a => ({ ...a, hostId: "user3" })));
  await assert.rejects(
    submitCreatorApplication({}, { uid: "user3" }),
    (err: any) => err.name === "HttpsError" && err.code === "failed-precondition"
  );

  // 3d. 20 completed / 4.4 rating / 9 reviews => REJECTED
  resetMockDb();
  setupUser("user4", { displayName: "User Four", isCreator: false, averageRating: 4.4, ratingCount: 9 });
  setupActivities(act20Completed.map(a => ({ ...a, hostId: "user4" })));
  await assert.rejects(
    submitCreatorApplication({}, { uid: "user4" }),
    (err: any) => err.name === "HttpsError" && err.code === "failed-precondition"
  );

  // 3e. Manipulated payload (client sends activitiesCount: 99), actual completed count = 19 => REJECTED
  resetMockDb();
  setupUser("user5", { displayName: "User Five", isCreator: false, averageRating: 5.0, ratingCount: 20 });
  setupActivities(act19Completed1Active.map(a => ({ ...a, hostId: "user5" })));
  await assert.rejects(
    submitCreatorApplication({ activitiesCount: 99 }, { uid: "user5" }),
    (err: any) => err.name === "HttpsError" && err.code === "failed-precondition"
  );

  console.log("✅ testSubmitCreatorApplication passed successfully!");
}

async function testMatchContacts() {
  console.log("Running testMatchContacts...");
  const { matchContacts } = require("./users");

  resetMockDb();
  mockDbState["users"] = {
    user_caller: { uid: "user_caller", email: "caller@example.com", displayName: "Caller", friends: ["user_friend"], friendRequestsSent: ["user_sent"], friendRequestsReceived: ["user_received"] },
    user_friend: { uid: "user_friend", email: "friend@example.com", displayName: "Friend", username: "friend_un" },
    user_sent: { uid: "user_sent", email: "sent@example.com", displayName: "Sent", username: "sent_un" },
    user_received: { uid: "user_received", email: "received@example.com", displayName: "Received", username: "received_un" },
    user_none: { uid: "user_none", email: "none@example.com", displayName: "None", username: "none_un" },
    user_blocked_by_caller: { uid: "user_blocked_by_caller", email: "blocked1@example.com", displayName: "Blocked1" },
    user_blocked_caller: { uid: "user_blocked_caller", email: "blocked2@example.com", displayName: "Blocked2", blacklist: { hard: ["user_caller"] } },
    user_banned: { uid: "user_banned", email: "banned@example.com", displayName: "Banned", isBanned: true },
  };

  mockDbState["users"]["user_caller"].blacklist = { hard: ["user_blocked_by_caller"] };

  // 1. Unauthenticated -> Reject
  await assert.rejects(
    matchContacts({ contacts: [{ contactKey: "c1", email: "friend@example.com" }] }, null),
    (err: any) => err.name === "HttpsError" && err.code === "unauthenticated"
  );

  // 2. Empty payload -> Empty matches
  const emptyRes = await matchContacts({ contacts: [] }, { auth: { uid: "user_caller" } });
  assert.deepStrictEqual(emptyRes, { matches: [] });

  // 3. Batch limit > 100 -> Reject
  const tooManyContacts = Array.from({ length: 101 }, (_, i) => ({ contactKey: `c_${i}`, email: `user${i}@example.com` }));
  await assert.rejects(
    matchContacts({ contacts: tooManyContacts }, { auth: { uid: "user_caller" } }),
    (err: any) => err.name === "HttpsError" && err.code === "invalid-argument"
  );

  // 4. Valid Matching & friendState calculation (including suspension checks)
  resetMockDb();
  const futureDate = mockTimestamp.fromDate(new Date(Date.now() + 86400000));
  const pastDate = mockTimestamp.fromDate(new Date(Date.now() - 86400000));

  mockDbState["users"] = {
    user_caller: { uid: "user_caller", email: "caller@example.com", displayName: "Caller", friends: ["user_friend"], friendRequestsSent: ["user_sent"], friendRequestsReceived: ["user_received"] },
    user_friend: { uid: "user_friend", email: "friend@example.com", displayName: "Friend", username: "friend_un" },
    user_sent: { uid: "user_sent", email: "sent@example.com", displayName: "Sent", username: "sent_un" },
    user_received: { uid: "user_received", email: "received@example.com", displayName: "Received", username: "received_un" },
    user_none: { uid: "user_none", email: "none@example.com", displayName: "None", username: "none_un" },
    user_blocked_by_caller: { uid: "user_blocked_by_caller", email: "blocked1@example.com", displayName: "Blocked1" },
    user_blocked_caller: { uid: "user_blocked_caller", email: "blocked2@example.com", displayName: "Blocked2", blacklist: { hard: ["user_caller"] } },
    user_banned: { uid: "user_banned", email: "banned@example.com", displayName: "Banned", isBanned: true },
    user_suspended_active: { uid: "user_suspended_active", email: "susp_act@example.com", displayName: "SuspActive", accountStatus: "suspended", suspendedUntil: futureDate },
    user_suspended_expired: { uid: "user_suspended_expired", email: "susp_exp@example.com", displayName: "SuspExpired", accountStatus: "suspended", suspendedUntil: pastDate },
  };
  mockDbState["users"]["user_caller"].blacklist = { hard: ["user_blocked_by_caller"] };

  const validPayload = {
    contacts: [
      { contactKey: "k_self", email: "caller@example.com" },
      { contactKey: "k_friend", email: "friend@example.com" },
      { contactKey: "k_sent", email: "sent@example.com" },
      { contactKey: "k_received", email: "received@example.com" },
      { contactKey: "k_none", email: "none@example.com" },
      { contactKey: "k_b1", email: "blocked1@example.com" },
      { contactKey: "k_b2", email: "blocked2@example.com" },
      { contactKey: "k_banned", email: "banned@example.com" },
      { contactKey: "k_susp_act", email: "susp_act@example.com" },
      { contactKey: "k_susp_exp", email: "susp_exp@example.com" },
      { contactKey: "k_unknown", email: "unknown@example.com" },
    ]
  };

  const res = await matchContacts(validPayload, { auth: { uid: "user_caller" } });
  assert(Array.isArray(res.matches));

  const matchedKeys = res.matches.map((m: any) => m.contactKey);
  // Self, Blocked, Banned, Active Suspension & Unknown must NOT be present
  assert(!matchedKeys.includes("k_self"));
  assert(!matchedKeys.includes("k_b1"));
  assert(!matchedKeys.includes("k_b2"));
  assert(!matchedKeys.includes("k_banned"));
  assert(!matchedKeys.includes("k_susp_act"));
  assert(!matchedKeys.includes("k_unknown"));

  // Expired suspension MUST be present
  assert(matchedKeys.includes("k_susp_exp"));

  // Friend states must match expectations
  const friendMatch = res.matches.find((m: any) => m.contactKey === "k_friend");
  assert.strictEqual(friendMatch.user.friendState, "friend");

  const sentMatch = res.matches.find((m: any) => m.contactKey === "k_sent");
  assert.strictEqual(sentMatch.user.friendState, "sent");

  const receivedMatch = res.matches.find((m: any) => m.contactKey === "k_received");
  assert.strictEqual(receivedMatch.user.friendState, "received");

  const noneMatch = res.matches.find((m: any) => m.contactKey === "k_none");
  assert.strictEqual(noneMatch.user.friendState, "none");

  // 5. Minute Rate Limit (4th request in 1 minute -> Reject)
  // Call 1 (validPayload) = 1, Call 2 & Call 3 = 2 & 3, Call 4 = Reject
  await matchContacts({ contacts: [{ contactKey: "c_test2", email: "friend@example.com" }] }, { auth: { uid: "user_caller" } });
  await matchContacts({ contacts: [{ contactKey: "c_test3", email: "friend@example.com" }] }, { auth: { uid: "user_caller" } });
  await assert.rejects(
    matchContacts({ contacts: [{ contactKey: "c_test4", email: "friend@example.com" }] }, { auth: { uid: "user_caller" } }),
    (err: any) => err.name === "HttpsError" && err.code === "resource-exhausted"
  );

  // 6. Daily Rate Limit (> 500 email identifiers -> Reject)
  resetMockDb();
  mockDbState["users"] = {
    user_heavy: { uid: "user_heavy", email: "heavy@example.com" }
  };
  mockDbState["rate_limits"] = {
    contacts_user_heavy: {
      minuteWindowStart: Date.now(),
      minuteRequestCount: 1,
      day: new Date().toISOString().split('T')[0],
      dailyIdentifierCount: 490
    }
  };

  // 15 new emails -> 490 + 15 = 505 > 500 -> Reject
  const bulkContacts = Array.from({ length: 15 }, (_, i) => ({ contactKey: `ck_${i}`, email: `bulk${i}@example.com` }));
  await assert.rejects(
    matchContacts({ contacts: bulkContacts }, { auth: { uid: "user_heavy" } }),
    (err: any) => err.name === "HttpsError" && err.code === "resource-exhausted"
  );

  console.log("✅ testMatchContacts (full security & rate limit suite) passed successfully!");
}

async function runAllTests() {
  try {
    await testLaunchCampaign2026();
    await testGetOrganizerAnalytics();
    await testApplyReferralCode();
    await testResolveLoginIdentifier();
    await testOnUserDeleted();
    await testSecureSendFriendRequest();
    await testSecureAcceptFriendRequest();
    await testSecureDeclineFriendRequest();
    await testSecureCancelFriendRequest();
    await testSubmitCreatorApplication();
    await testMatchContacts();
    console.log("🎉 ALL USERS MODULE TESTS PASSED SUCCESSFULLY! 🎉");
    process.exit(0);
  } catch (error) {
    console.error("❌ TEST RUNNER FAILED:", error);
    process.exit(1);
  }
}

runAllTests();
