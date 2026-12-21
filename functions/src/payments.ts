import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onDocumentUpdated, onDocumentCreated } from "firebase-functions/v2/firestore";
import * as admin from "firebase-admin";
import { FieldValue } from 'firebase-admin/firestore';
import * as StripeModule from "stripe";
import { validateActivityEligibility } from "./activities";
import { getKycUpload } from './kyc-policy';

// ─── HELPERS ─────────────────────────────────────────────────────────────────

/**
 * Helper to retrieve user balances safely in integer cents (minor units)
 * to prevent floating-point inaccuracy. Supports seamless backwards compatibility
 * by auto-converting Euro values on-the-fly.
 */
// Exported for regression tests. Keep production semantics unchanged.
export function getUserBalancesInCents(userData: any): { fiatBalanceCents: number; escrowBalanceCents: number } {
  if (userData.balancesInCents) {
    return {
      fiatBalanceCents: userData.fiatBalance || 0,
      escrowBalanceCents: userData.escrowBalance || 0,
    };
  } else {
    return {
      fiatBalanceCents: Math.round((userData.fiatBalance || 0) * 100),
      escrowBalanceCents: Math.round((userData.escrowBalance || 0) * 100),
    };
  }
}

interface LedgerEntry {
  operationType: string;
  amountCents: number;
  currency: string;
  fromUser: string;
  toUser: string;
  activityId: string;
  status: string;
  operationId: string;
  initiatedBy: string;
  executionSource: string;
}

/**
 * Appends an entry to the immutable financial ledger.
 * Uses server timestamp — never client-supplied timestamps.
 */
function writeLedgerEntry(
  transaction: admin.firestore.Transaction,
  db: admin.firestore.Firestore,
  entry: LedgerEntry
) {
  const ledgerRef = db.collection("financial_ledger").doc();
  transaction.set(ledgerRef, {
    ...entry,
    timestamp: FieldValue.serverTimestamp(),
  });
}

/**
 * Asserts that balance values are non-negative. Throws immediately if violated.
 * Call before committing any transaction that modifies balances.
 */
// Exported for regression tests. Keep production semantics unchanged.
export function assertBalanceInvariants(label: string, fiatCents: number, escrowCents: number): void {
  if (fiatCents < 0) {
    throw new HttpsError("internal", `[INVARIANT VIOLATION] ${label}: fiatBalance would be negative (${fiatCents} cents).`);
  }
  if (escrowCents < 0) {
    throw new HttpsError("internal", `[INVARIANT VIOLATION] ${label}: escrowBalance would be negative (${escrowCents} cents).`);
  }
}

/**
 * Writes a failed operation record to the dead-letter queue collection.
 * This is a best-effort fire-and-forget — no transaction used intentionally.
 */
async function writeDLQ(db: admin.firestore.Firestore, params: {
  operationId?: string;
  userId?: string;
  activityId?: string;
  source: string;
  errorMessage: string;
  errorStack?: string;
  inputPayload?: any;
}) {
  try {
    await db.collection("failed_operations").add({
      ...params,
      timestamp: FieldValue.serverTimestamp(),
    });
  } catch (e) {
    // DLQ write failures must not suppress the original error
    console.error("[DLQ] Failed to write to dead-letter queue:", e);
  }
}

/**
 * TTL expiry for idempotency documents: 90 days from now.
 * Enables Firestore native TTL to clean up old replay-protection records
 * without opening replay windows before that point.
 */
function idempotencyExpiresAt(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 90);
  return d;
}

// ─── SHARED LOGIC ─────────────────────────────────────────────────────────────

/**
 * Shared server-side logic to release funds from escrow to host's fiat balance.
 * All reads occur inside the provided transaction for consistency BEFORE any writes.
 */
async function releaseEscrow(
  transaction: admin.firestore.Transaction,
  db: admin.firestore.Firestore,
  activityData: any,
  activityId: string,
  hostId: string,
  hostSnap: admin.firestore.DocumentSnapshot | null,
  operationId: string,
  initiatedBy: string,
  executionSource: string
) {
  if (!hostId) {
    throw new HttpsError("failed-precondition", "Host-ID für die Aktivität fehlt.");
  }
  if (!hostSnap || !hostSnap.exists) {
    throw new HttpsError("not-found", "Host-Profil nicht gefunden.");
  }
  const hostData = hostSnap.data() || {};
  const hostBalances = getUserBalancesInCents(hostData);

  // Use price locked at activity creation time — not a mutable field
  const priceCents = Math.round((activityData.price || 0) * 100);
  const participantIds: string[] = Array.isArray(activityData.participantIds) ? activityData.participantIds : [];
  const payingParticipants = participantIds.filter((id: string) => id !== hostId);
  const releaseAmountCents = payingParticipants.length * Math.round(priceCents * 0.9);
  const hostRef = db.collection("users").doc(hostId);

  if (releaseAmountCents > 0) {
    // Escrow deduction is capped at actual escrow balance to prevent negative escrow
    const escrowDeduction = Math.min(hostBalances.escrowBalanceCents, releaseAmountCents);
    const newEscrow = hostBalances.escrowBalanceCents - escrowDeduction;
    const newFiat = hostBalances.fiatBalanceCents + escrowDeduction;

    // ── Invariant check before commit ──────────────────────────────────────
    assertBalanceInvariants("releaseEscrow/host", newFiat, newEscrow);

    transaction.update(hostRef, {
      escrowBalance: newEscrow,
      fiatBalance: newFiat,
      balancesInCents: true,
    });

    writeLedgerEntry(transaction, db, {
      operationType: "complete_activity",
      amountCents: escrowDeduction,
      currency: "EUR",
      fromUser: "escrow",
      toUser: hostId,
      activityId,
      status: "completed",
      operationId: `${operationId}_release`,
      initiatedBy,
      executionSource,
    });
  } else {
    // Free activity: increment successfulFreeHosts counter
    transaction.update(hostRef, {
      successfulFreeHosts: FieldValue.increment(1)
    });
  }
}

// ─── CALLABLE FUNCTIONS ───────────────────────────────────────────────────────

/**
 * MODUL 22: Secure Payment Processing & Escrow Management.
 * Processes payments server-side to prevent balance manipulation.
 * Idempotency check is inside the transaction (race-safe).
 */
let stripeInstance: any = null;
function getStripe(): any {
  if (!stripeInstance) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) {
      throw new HttpsError("failed-precondition", "Stripe Secret Key ist auf dem Server nicht konfiguriert.");
    }
    const StripeConstructor = (StripeModule as any).default || StripeModule;
    stripeInstance = new StripeConstructor(key, {
      apiVersion: "2023-10-30" as any,
    });
  }
  return stripeInstance;
}

export const secureJoinPaidActivity = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Der Nutzer muss eingeloggt sein.");
  }

  const { activityId, transactionToken, referralId } = request.data;
  const uid = request.auth.uid;

  if (!activityId || typeof activityId !== "string" || !activityId.trim() ||
      !transactionToken || typeof transactionToken !== "string" || !transactionToken.trim()) {
    throw new HttpsError("invalid-argument", "Pflichtfelder (activityId, transactionToken) fehlen oder sind ungültig.");
  }

  const isSandbox = transactionToken.startsWith("txn_sandbox_");
  const isDev = process.env.NODE_ENV === "development" || process.env.FUNCTIONS_EMULATOR === "true";

  if (isSandbox && !isDev) {
    throw new HttpsError("permission-denied", "Sandbox-Zahlungen sind in Production nicht erlaubt.");
  }

  let stripeAmount = 0;
  let stripeCurrency = "eur";

  if (!isSandbox) {
    throw new HttpsError("failed-precondition", "Nicht-Sandbox-Zahlungsbeitritte sind in Phase 1.2 vorübergehend deaktiviert.");
  }

  const db = admin.firestore();
  const paymentRef = db.collection("processed_payments").doc(transactionToken);

  try {
    return await db.runTransaction(async (transaction) => {
      // ── Idempotency check INSIDE transaction ─────────────────────────────
      const paymentSnap = await transaction.get(paymentRef);
      if (paymentSnap.exists) {
        return { success: true, duplicated: true };
      }

      // ── Refund check INSIDE transaction ──────────────────────────────────
      const refundRef = db.collection("refund_requests").doc(transactionToken);
      const refundSnap = await transaction.get(refundRef);
      if (refundSnap.exists) {
        return { success: false, duplicated: true, refunded: true, message: "Rückerstattung ist bereits in Bearbeitung." };
      }

      const activityRef = db.collection("activities").doc(activityId);
      const activitySnap = await transaction.get(activityRef);

      if (!activitySnap.exists) {
        throw new Error("validation:activity_not_found");
      }

      const activityData = activitySnap.data();
      if (!activityData) throw new Error("validation:data_error");

      // ── CAS: block join on terminal activity state ────────────────────────
      if (activityData.status === "cancelled" || activityData.status === "completed" || activityData.status === "blacklisted") {
        throw new Error("validation:activity_inactive");
      }

      if (activityData.kickedUserIds && Array.isArray(activityData.kickedUserIds) && activityData.kickedUserIds.includes(uid)) {
        throw new Error("validation:user_kicked");
      }

      if (!activityData.isPaid) {
        throw new Error("validation:activity_free");
      }

      const dateObj = activityData.activityDate && typeof activityData.activityDate.toDate === "function"
        ? activityData.activityDate.toDate()
        : (activityData.activityDate ? new Date(activityData.activityDate) : null);
      if (dateObj && dateObj.getTime() < Date.now()) {
        throw new Error("validation:activity_past");
      }

      const hostId = activityData.hostId;
      if (hostId === uid) {
        throw new Error("validation:host_cannot_join");
      }

      // Already a participant — idempotent success
      if (activityData.participantIds?.includes(uid)) {
        return { success: true, message: "Bereits Teilnehmer." };
      }

      // Capacity check
      if (activityData.maxParticipants && activityData.participantIds && activityData.participantIds.length >= activityData.maxParticipants) {
        throw new Error("validation:activity_full");
      }

      // Amount check
      const expectedCents = Math.round((activityData.price || 0) * 100);
      if (!isSandbox && stripeAmount !== expectedCents) {
        throw new Error("validation:amount_mismatch");
      }

      const userRef = db.collection("users").doc(uid);
      const hostRef = db.collection("users").doc(hostId);

      const [userDoc, hostDoc] = await Promise.all([
        transaction.get(userRef),
        transaction.get(hostRef),
      ]);

      const userData = userDoc.data() || {};
      const hostData = hostDoc.data() || {};
      userData.uid = uid;

      // Full activity eligibility evaluation (requirements, status, blocklists, capacity)
      const eligibility = validateActivityEligibility(activityData, userData, hostData);
      if (!eligibility.eligible) {
        throw new Error(`validation:${(eligibility.errorCode || 'not_eligible').toLowerCase()}`);
      }

      // ── Host blocked / user blocked / hidden checks ────────────────────────
      if (hostData.isBanned) {
        throw new Error("validation:host_banned");
      }
      if (hostData.blacklist?.hard?.includes(uid) || hostData.blacklist?.soft?.includes(uid)) {
        throw new Error("validation:user_blocked_by_host");
      }
      if (userData.blacklist?.hard?.includes(hostId) || userData.blacklist?.soft?.includes(hostId)) {
        throw new Error("validation:host_blocked_by_user");
      }
      if (userData.hiddenEntityIds?.includes(activityId)) {
        throw new Error("validation:activity_hidden");
      }

      const price = activityData.price || 0;
      const priceCents = Math.round(price * 100);
      const netAmountCents = Math.round(priceCents * 0.9); // 10% platform fee

      const hostBalances = getUserBalancesInCents(hostData);
      const userBalances = getUserBalancesInCents(userData);

      const newHostEscrow = hostBalances.escrowBalanceCents + netAmountCents;

      // ── Invariant check ───────────────────────────────────────────────────
      assertBalanceInvariants("secureJoinPaidActivity/host", hostBalances.fiatBalanceCents, newHostEscrow);

      // Add participant to activity
      transaction.update(activityRef, {
        participantIds: FieldValue.arrayUnion(uid),
        [`participantDetails.${uid}`]: {
          displayName: userData.displayName || "Teilnehmer",
          photoURL: userData.photoURL || null,
          isPremium: userData.isPremium || false,
          checkInStatus: "pending",
          hasReviewed: false
        },
        lastInteractionAt: FieldValue.serverTimestamp()
      });

      // Write participant subcollection document
      const pRef = db.collection("activities").doc(activityId).collection("participants").doc(uid);
      transaction.set(pRef, {
        uid,
        displayName: userData.displayName || "Teilnehmer",
        photoURL: userData.photoURL || null,
        checkInStatus: "pending",
        joinedAt: FieldValue.serverTimestamp(),
        hasReviewed: false
      });

      // Credit host escrow
      transaction.update(hostRef, {
        escrowBalance: newHostEscrow,
        balancesInCents: true
      });

      // Migrate user balance schema if needed
      if (!userData.balancesInCents) {
        transaction.update(userRef, {
          fiatBalance: userBalances.fiatBalanceCents,
          escrowBalance: userBalances.escrowBalanceCents,
          balancesInCents: true
        });
      }

      // Create idempotency marker with TTL
      transaction.set(paymentRef, {
        uid,
        activityId,
        amount: price,
        status: "completed",
        processedAt: FieldValue.serverTimestamp(),
        expiresAt: idempotencyExpiresAt(),
      });

      // Add user to chat
      const chatRef = db.collection("chats").doc(activityId);
      transaction.update(chatRef, {
        participantIds: FieldValue.arrayUnion(uid),
        [`participantDetails.${uid}`]: {
          displayName: userData.displayName || "Teilnehmer",
          photoURL: userData.photoURL || null,
          checkInStatus: "pending"
        },
        [`unreadCount.${uid}`]: 0
      });

      // Ledger entry
      writeLedgerEntry(transaction, db, {
        operationType: "join_activity",
        amountCents: priceCents,
        currency: "EUR",
        fromUser: uid,
        toUser: hostId,
        activityId,
        status: "completed",
        operationId: transactionToken,
        initiatedBy: uid,
        executionSource: "secureJoinPaidActivity"
      });

      // Referral: prevent self-referral and host-referral
      if (referralId && referralId !== uid && referralId !== hostId) {
        const referrerRef = db.collection("users").doc(referralId);
        transaction.update(referrerRef, {
          successfulReferrals: FieldValue.increment(1)
        });
      }

      return { success: true };
    });
  } catch (error: any) {
    console.error("secureJoinPaidActivity failed:", error);

    const isValidationError = error instanceof Error && error.message.startsWith("validation:");

    if (isValidationError && !isSandbox) {
      const reason = error.message.replace("validation:", "");
      try {
        await db.collection("refund_requests").doc(transactionToken).set({
          userId: uid,
          activityId,
          stripePaymentId: transactionToken,
          amount: stripeAmount / 100,
          amountCents: stripeAmount,
          currency: stripeCurrency,
          status: "pending",
          reason: reason,
          createdAt: FieldValue.serverTimestamp(),
        });
        console.log(`[REFUND] Created refund request for token ${transactionToken} due to ${reason}`);
      } catch (refundError) {
        console.error("[REFUND] Failed to write refund request:", refundError);
      }
    }

    await writeDLQ(db, {
      operationId: transactionToken,
      userId: uid,
      activityId,
      source: "secureJoinPaidActivity",
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      inputPayload: { activityId, transactionToken, referralId: referralId ?? null },
    });

    if (isValidationError) {
      const reason = error.message.replace("validation:", "");
      let code: any = "failed-precondition";
      let msg = "Beitritt nicht möglich.";

      if (reason === "gender_requirement_not_met") {
        code = "failed-precondition";
        msg = "Beitritt nicht möglich (GENDER_REQUIREMENT_NOT_MET).";
      } else if (reason === "activity_full") {
        code = "resource-exhausted";
        msg = "Die Aktivität ist bereits voll.";
      } else if (reason === "activity_inactive") {
        msg = "Diese Aktivität ist nicht mehr aktiv.";
      } else if (reason === "activity_past") {
        msg = "Diese Aktivität liegt in der Vergangenheit.";
      } else if (reason === "host_cannot_join") {
        msg = "Als Host kannst du deiner eigenen Aktivität nicht beitreten.";
      } else if (reason === "amount_mismatch") {
        msg = "Zahlungsbetrag stimmt nicht mit Aktivitätspreis überein.";
      } else if (reason === "payment_refunded") {
        msg = "Diese Zahlung wurde bereits storniert oder zurückerstattet.";
      } else if (reason === "activity_not_found") {
        code = "not-found";
        msg = "Aktivität nicht gefunden.";
      } else if (reason === "activity_free") {
        msg = "Diese Aktivität erfordert keine Zahlung.";
      } else if (reason === "host_banned" || reason === "user_blocked_by_host" || reason === "host_blocked_by_user" || reason === "activity_hidden") {
        code = "permission-denied";
        msg = "Diese Aktivität ist für dich nicht verfügbar.";
      }

      throw new HttpsError(code, msg, { errorCode: reason.toUpperCase(), reason: `validation:${reason}` });
    }

    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Transaktionsfehler beim Beitritt.");
  }
});

/**
 * Server-authoritative manual activity completion.
 * CAS: only allowed from an active state. Idempotency inside transaction.
 */
export const secureCompleteActivity = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Der Nutzer muss eingeloggt sein.");
  }

  const { activityId, operationId } = request.data;
  const uid = request.auth.uid;

  if (!activityId || !operationId) {
    throw new HttpsError("invalid-argument", "Pflichtfelder (activityId, operationId) fehlen.");
  }

  const db = admin.firestore();
  const opRef = db.collection("processed_operations").doc(operationId);

  try {
    return await db.runTransaction(async (transaction) => {
      // ── Idempotency check INSIDE transaction ─────────────────────────────
      const opSnap = await transaction.get(opRef);
      if (opSnap.exists) {
        return { success: true, duplicated: true };
      }

      const activityRef = db.collection("activities").doc(activityId);
      const activitySnap = await transaction.get(activityRef);

      if (!activitySnap.exists) {
        throw new HttpsError("not-found", "Aktivität nicht gefunden.");
      }

      const activityData = activitySnap.data();
      if (!activityData) throw new HttpsError("internal", "Datenfehler.");

      // Authorization: only host
      if (activityData.hostId !== uid) {
        throw new HttpsError("permission-denied", "Nur der Host kann diese Aktivität manuell abschließen.");
      }

      // ── CAS: terminal state check ─────────────────────────────────────────
      if (activityData.status === "completed") {
        return { success: true, message: "Aktivität bereits abgeschlossen." };
      }
      if (activityData.status === "cancelled") {
        throw new HttpsError("failed-precondition", "Aktivität wurde bereits storniert.");
      }

      // Pre-read host document before ANY writes (Firestore transaction constraint)
      const hostId = activityData.hostId || activityData.creatorId || activityData.userId;
      const hostRef = hostId ? db.collection("users").doc(hostId) : null;
      const hostSnap = hostRef ? await transaction.get(hostRef) : null;

      // ── ALL WRITES BELOW THIS LINE ────────────────────────────────────────

      // Set status
      transaction.update(activityRef, {
        status: "completed",
        updatedAt: FieldValue.serverTimestamp(),
      });

      // Decrement place anchor
      if (activityData.placeId && activityData.placeId !== "custom") {
        const placeRef = db.collection("places").doc(activityData.placeId);
        transaction.set(placeRef, { activityCount: FieldValue.increment(-1) }, { merge: true });
      }

      // Release escrow
      await releaseEscrow(transaction, db, activityData, activityId, hostId, hostSnap, operationId, uid, "secureCompleteActivity");

      // Idempotency marker with TTL
      transaction.set(opRef, {
        operationType: "complete_activity",
        activityId,
        processedAt: FieldValue.serverTimestamp(),
        expiresAt: idempotencyExpiresAt(),
      });

      return { success: true };
    });
  } catch (error) {
    console.error("secureCompleteActivity failed:", error);
    await writeDLQ(db, {
      operationId,
      userId: uid,
      activityId,
      source: "secureCompleteActivity",
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      inputPayload: { activityId, operationId },
    });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Fehler beim Abschließen der Aktivität.");
  }
});

/**
 * Server-authoritative consensus voting.
 * Idempotency inside transaction. CAS terminal state lock.
 */
export const secureVoteToCompleteActivity = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Der Nutzer muss eingeloggt sein.");
  }

  const { activityId, operationId } = request.data;
  const uid = request.auth.uid;

  if (!activityId || !operationId) {
    throw new HttpsError("invalid-argument", "Pflichtfelder (activityId, operationId) fehlen.");
  }

  const db = admin.firestore();
  const opRef = db.collection("processed_operations").doc(operationId);

  try {
    return await db.runTransaction(async (transaction) => {
      // ── Idempotency check INSIDE transaction ─────────────────────────────
      const opSnap = await transaction.get(opRef);
      if (opSnap.exists) {
        return { success: true, duplicated: true };
      }

      const activityRef = db.collection("activities").doc(activityId);
      const activitySnap = await transaction.get(activityRef);

      if (!activitySnap.exists) {
        throw new HttpsError("not-found", "Aktivität nicht gefunden.");
      }

      const activityData = activitySnap.data();
      if (!activityData) throw new HttpsError("internal", "Datenfehler.");

      // ── CAS: terminal state check ─────────────────────────────────────────
      if (activityData.status === "completed") {
        return { success: true, message: "Aktivität bereits abgeschlossen." };
      }
      if (activityData.status === "cancelled") {
        throw new HttpsError("failed-precondition", "Aktivität wurde bereits storniert.");
      }

      // Authorization: voter must be a participant
      const participantIds: string[] = Array.isArray(activityData.participantIds) ? activityData.participantIds : [];
      if (!participantIds.includes(uid)) {
        throw new HttpsError("permission-denied", "Nur Teilnehmer können für den Abschluss stimmen.");
      }

      // Add vote (deduplicated)
      const currentVotes: string[] = Array.isArray(activityData.completionVotes) ? activityData.completionVotes : [];
      if (currentVotes.includes(uid)) {
        return { success: true, message: "Stimme bereits registriert." };
      }
      const newVotes = [...new Set([...currentVotes, uid])];

      // Pre-read host document before ANY writes (Firestore transaction constraint)
      const hostId = activityData.hostId || activityData.creatorId || activityData.userId;
      const hostRef = hostId ? db.collection("users").doc(hostId) : null;
      const hostSnap = hostRef ? await transaction.get(hostRef) : null;

      // ── ALL WRITES BELOW THIS LINE ────────────────────────────────────────

      transaction.update(activityRef, {
        completionVotes: newVotes,
        lastInteractionAt: FieldValue.serverTimestamp(),
      });

      const allVoted = participantIds.every((id: string) => newVotes.includes(id)) && newVotes.length === participantIds.length;

      if (allVoted) {
        transaction.update(activityRef, {
          status: "completed",
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (activityData.placeId && activityData.placeId !== "custom") {
          const placeRef = db.collection("places").doc(activityData.placeId);
          transaction.set(placeRef, { activityCount: FieldValue.increment(-1) }, { merge: true });
        }

        await releaseEscrow(transaction, db, activityData, activityId, hostId, hostSnap, operationId, uid, "secureVoteToCompleteActivity");
      }

      // Idempotency marker with TTL
      transaction.set(opRef, {
        operationType: "vote_to_complete",
        activityId,
        voterId: uid,
        allVotedCompleted: allVoted,
        processedAt: FieldValue.serverTimestamp(),
        expiresAt: idempotencyExpiresAt(),
      });

      return { success: true, allVoted };
    });
  } catch (error) {
    console.error("secureVoteToCompleteActivity failed:", error);
    await writeDLQ(db, {
      operationId,
      userId: uid,
      activityId,
      source: "secureVoteToCompleteActivity",
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      inputPayload: { activityId, operationId },
    });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", error instanceof Error ? error.message : "Fehler bei der Stimmenabgabe.");
  }
});

/**
 * Server-authoritative manual activity cancellation.
 * Idempotency inside transaction. CAS terminal state lock.
 * Creates refunds atomically for all paying participants.
 */
export const secureCancelActivity = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Der Nutzer muss eingeloggt sein.");
  }

  const { activityId, operationId } = request.data;
  const uid = request.auth.uid;

  if (!activityId || !operationId) {
    throw new HttpsError("invalid-argument", "Pflichtfelder (activityId, operationId) fehlen.");
  }

  const db = admin.firestore();
  const opRef = db.collection("processed_operations").doc(operationId);

  try {
    return await db.runTransaction(async (transaction) => {
      // ── Idempotency check INSIDE transaction ─────────────────────────────
      const opSnap = await transaction.get(opRef);
      if (opSnap.exists) {
        return { success: true, duplicated: true };
      }

      const activityRef = db.collection("activities").doc(activityId);
      const activitySnap = await transaction.get(activityRef);

      if (!activitySnap.exists) {
        throw new HttpsError("not-found", "Aktivität nicht gefunden.");
      }

      const activityData = activitySnap.data();
      if (!activityData) throw new HttpsError("internal", "Datenfehler.");

      // Authorization: only host
      if (activityData.hostId !== uid) {
        throw new HttpsError("permission-denied", "Nur der Host kann diese Aktivität stornieren.");
      }

      // ── CAS: terminal state check ─────────────────────────────────────────
      if (activityData.status === "cancelled") {
        return { success: true, message: "Aktivität bereits storniert." };
      }
      if (activityData.status === "completed") {
        throw new HttpsError("failed-precondition", "Eine bereits abgeschlossene Aktivität kann nicht storniert werden.");
      }

      const hostRef = db.collection("users").doc(uid);
      const hostSnap = activityData.isPaid && activityData.price > 0 ? await transaction.get(hostRef) : null;

      transaction.update(activityRef, {
        status: "cancelled",
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (activityData.placeId && activityData.placeId !== "custom") {
        const placeRef = db.collection("places").doc(activityData.placeId);
        transaction.set(placeRef, { activityCount: FieldValue.increment(-1) }, { merge: true });
      }

      if (activityData.isPaid && activityData.price > 0) {
        if (!hostSnap?.exists) throw new HttpsError("not-found", "Host-Profil nicht gefunden.");
        const hostData = hostSnap.data() || {};
        const hostBalances = getUserBalancesInCents(hostData);

        const participantIds: string[] = activityData.participantIds || [];
        const payingParticipants = participantIds.filter((id: string) => id !== uid);

        const priceCents = Math.round(activityData.price * 100);
        const netPerParticipant = Math.round(priceCents * 0.9);
        const escrowDeductionCents = payingParticipants.length * netPerParticipant;

        if (escrowDeductionCents > 0) {
          if (hostBalances.escrowBalanceCents < escrowDeductionCents) {
            throw new HttpsError("failed-precondition", "Treuhandguthaben reicht für die Rückerstattung nicht aus.");
          }
          const finalEscrow = hostBalances.escrowBalanceCents - escrowDeductionCents;

          // ── Invariant check ─────────────────────────────────────────────
          assertBalanceInvariants("secureCancelActivity/host", hostBalances.fiatBalanceCents, finalEscrow);

          transaction.update(hostRef, {
            escrowBalance: finalEscrow,
            balancesInCents: true
          });
        }

        for (const pId of payingParticipants) {
          // Anti-self-refund: host cannot create refund for themselves
          if (pId === uid) continue;

          const refundRef = db.collection("refunds").doc();
          transaction.set(refundRef, {
            activityId,
            userId: pId,
            amount: activityData.price, // float Euro for UI display
            amountCents: priceCents,
            status: "pending",
            createdAt: FieldValue.serverTimestamp(),
          });

          writeLedgerEntry(transaction, db, {
            operationType: "refund_created",
            amountCents: priceCents,
            currency: "EUR",
            fromUser: uid,
            toUser: pId,
            activityId,
            status: "pending",
            operationId: `${operationId}_refund_${pId}`,
            initiatedBy: uid,
            executionSource: "secureCancelActivity"
          });
        }
      }

      // Idempotency marker with TTL
      transaction.set(opRef, {
        operationType: "cancel_activity",
        activityId,
        processedAt: FieldValue.serverTimestamp(),
        expiresAt: idempotencyExpiresAt(),
      });

      return { success: true };
    });
  } catch (error) {
    console.error("secureCancelActivity failed:", error);
    await writeDLQ(db, {
      operationId,
      userId: uid,
      activityId,
      source: "secureCancelActivity",
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      inputPayload: { activityId, operationId },
    });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Fehler beim Stornieren der Aktivität.");
  }
});

/**
 * Server-authoritative payout request logic.
 * Deducts user balance and registers a payoutRequest securely.
 * Idempotency inside transaction.
 */
export const secureRequestPayout = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Der Nutzer muss eingeloggt sein.");
  }

  if (process.env.ACTIVA_ENABLE_PAYOUT_REQUESTS !== "true") {
    throw new HttpsError("failed-precondition", "Auszahlungen sind derzeit deaktiviert.");
  }

  const { amount, operationId } = request.data;
  const uid = request.auth.uid;

  if (!operationId) {
    throw new HttpsError("invalid-argument", "Pflichtfeld (operationId) fehlt.");
  }

  const db = admin.firestore();
  const opRef = db.collection("processed_operations").doc(operationId);

  try {
    return await db.runTransaction(async (transaction) => {
      // ── Idempotency check INSIDE transaction ─────────────────────────────
      const opSnap = await transaction.get(opRef);
      if (opSnap.exists) {
        return { success: true, duplicated: true };
      }

      const userRef = db.collection("users").doc(uid);
      const userSnap = await transaction.get(userRef);

      if (!userSnap.exists) {
        throw new HttpsError("not-found", "Benutzerprofil nicht gefunden.");
      }

      const userData = userSnap.data() || {};

      // KYC gate
      if (userData.kycStatus !== "verified") {
        throw new HttpsError("failed-precondition", "Identitätsprüfung (KYC) ist für Auszahlungen erforderlich.");
      }

      const balances = getUserBalancesInCents(userData);

      // Use provided amount or cash out entire balance
      const amountCents = amount !== undefined ? Math.round(amount * 100) : balances.fiatBalanceCents;

      if (amountCents < 5000) {
        throw new HttpsError("failed-precondition", "Das Auszahlungslimit liegt bei mindestens 50,00 €.");
      }

      if (balances.fiatBalanceCents < amountCents) {
        throw new HttpsError("failed-precondition", "Ungenügendes Guthaben für diese Auszahlung.");
      }

      const newFiatBalanceCents = balances.fiatBalanceCents - amountCents;

      // ── Invariant check ───────────────────────────────────────────────────
      assertBalanceInvariants("secureRequestPayout/user", newFiatBalanceCents, balances.escrowBalanceCents);

      transaction.update(userRef, {
        fiatBalance: newFiatBalanceCents,
        balancesInCents: true
      });

      const payoutRef = db.collection("payoutRequests").doc();
      transaction.set(payoutRef, {
        userId: uid,
        amount: amountCents / 100, // Euro for UI display
        amountCents,
        status: "pending",
        createdAt: FieldValue.serverTimestamp(),
      });

      writeLedgerEntry(transaction, db, {
        operationType: "payout_request",
        amountCents,
        currency: "EUR",
        fromUser: uid,
        toUser: "system",
        activityId: "none",
        status: "pending",
        operationId,
        initiatedBy: uid,
        executionSource: "secureRequestPayout"
      });

      // Idempotency marker with TTL
      transaction.set(opRef, {
        operationType: "payout_request",
        amountCents,
        processedAt: FieldValue.serverTimestamp(),
        expiresAt: idempotencyExpiresAt(),
      });

      return { success: true, payoutRequestId: payoutRef.id };
    });
  } catch (error) {
    console.error("secureRequestPayout failed:", error);
    await writeDLQ(db, {
      operationId,
      userId: uid,
      source: "secureRequestPayout",
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      inputPayload: { amount, operationId },
    });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Fehler bei der Auszahlungsanforderung.");
  }
});

/**
 * Server-authoritative leave activity.
 * Handles refunds for paid activities atomically with escrow correction.
/**
 * Helper to delete a collection or subcollection in batches of 100 docs.
 */
async function deleteCollectionInBatches(
  db: admin.firestore.Firestore,
  collectionRef: admin.firestore.CollectionReference,
  batchSize = 100
): Promise<void> {
  let hasMore = true;
  while (hasMore) {
    const snap = await collectionRef.limit(batchSize).get();
    if (snap.empty) {
      hasMore = false;
      break;
    }
    const batch = db.batch();
    snap.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });
    await batch.commit();
    if (snap.size < batchSize) {
      hasMore = false;
    }
  }
}

/**
 * State-machine lock: cannot leave completed or cancelled activities.
 * Anti-self-refund and escrow lower-bound checks included.
 */
export const secureLeaveActivity = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Der Nutzer muss eingeloggt sein.");
  }

  const { activityId, operationId } = request.data;
  const uid = request.auth.uid;

  if (!activityId || !operationId) {
    throw new HttpsError("invalid-argument", "Pflichtfelder (activityId, operationId) fehlen.");
  }

  const db = admin.firestore();
  const opRef = db.collection("processed_operations").doc(operationId);
  let isLastParticipantVal = false;

  try {
    const result = await db.runTransaction(async (transaction) => {
      // ── Idempotency check INSIDE transaction ─────────────────────────────
      const opSnap = await transaction.get(opRef);
      if (opSnap.exists) {
        return { success: true, duplicated: true };
      }

      const activityRef = db.collection("activities").doc(activityId);
      const activitySnap = await transaction.get(activityRef);

      if (!activitySnap.exists) {
        throw new HttpsError("not-found", "Aktivität nicht gefunden.");
      }

      const activityData = activitySnap.data();
      if (!activityData) throw new HttpsError("internal", "Datenfehler.");

      // ── Member revalidation INSIDE transaction ────────────────────────────
      const participantIds: string[] = activityData.participantIds || [];
      if (!participantIds.includes(uid)) {
        throw new HttpsError("not-found", "Du bist kein Teilnehmer dieser Aktivität.");
      }

      const remainingParticipantIds = participantIds.filter((id: string) => id !== uid);
      const isLastParticipant = remainingParticipantIds.length === 0;
      isLastParticipantVal = isLastParticipant;
      const hostTransferFrom = activityData.hostId === uid && !isLastParticipant ? uid : null;
      const hostTransferTo = hostTransferFrom ? remainingParticipantIds[0] : null;

      const refundHostRef = db.collection("users").doc(activityData.hostId);
      const refundHostSnap = activityData.isPaid && activityData.price > 0 && activityData.hostId !== uid
        ? await transaction.get(refundHostRef) : null;

      console.log(`[LEAVE_ROOM_DEBUG] uid: ${uid}`);
      console.log(`[LEAVE_ROOM_DEBUG] chatId/activityId: ${activityId}`);
      console.log(`[LEAVE_ROOM_DEBUG] participantIds before: ${JSON.stringify(participantIds)}`);
      console.log(`[LEAVE_ROOM_DEBUG] remainingParticipantIds after: ${JSON.stringify(remainingParticipantIds)}`);
      console.log(`[LEAVE_ROOM_DEBUG] isLastParticipant: ${isLastParticipant}`);
      console.log(`[LEAVE_ROOM_DEBUG] hostTransferFrom: ${hostTransferFrom} / hostTransferTo: ${hostTransferTo}`);
      console.log(`[LEAVE_ROOM_DEBUG] cleanupMode: "hard-delete"`);
      console.log(`[LEAVE_ROOM_DEBUG] deleteActivity: ${isLastParticipant}`);
      console.log(`[LEAVE_ROOM_DEBUG] deleteChat: ${isLastParticipant}`);
      console.log(`[LEAVE_ROOM_DEBUG] deleteSubcollections: ${isLastParticipant}`);

      const chatRef = db.collection("chats").doc(activityId);

      if (isLastParticipant) {
        // Last participant leaving -> clean up the whole room (hard-delete)
        const shouldDecrementCount = activityData.status !== "completed" && activityData.status !== "cancelled";
        if (shouldDecrementCount && activityData.placeId && activityData.placeId !== "custom") {
          const placeRef = db.collection("places").doc(activityData.placeId);
          transaction.set(placeRef, { activityCount: FieldValue.increment(-1) }, { merge: true });
        }

        // Delete parent documents
        transaction.delete(activityRef);
        transaction.delete(chatRef);

        // Delete participant subcollection document
        const pRef = db.collection("activities").doc(activityId).collection("participants").doc(uid);
        transaction.delete(pRef);
      } else {
        // More participants remain -> remove current user
        const updatedPreview = (activityData.participantsPreview || []).filter((p: any) => p.uid !== uid);

        let newHostName = null;
        let newHostUsername = null;
        let newHostPhotoURL = null;

        if (hostTransferTo) {
          const newHostRef = db.collection("users").doc(hostTransferTo);
          const newHostSnap = await transaction.get(newHostRef);
          if (newHostSnap.exists) {
            const newHostData = newHostSnap.data() || {};
            newHostUsername = newHostData.username || null;
            newHostName = newHostData.username 
              ? `@${newHostData.username.replace(/^@/, '')}`
              : "Teilnehmer";
            newHostPhotoURL = newHostData.photoURL || null;
          }
        }

        const activityUpdate: any = {
          participantIds: remainingParticipantIds,
          participantsPreview: updatedPreview,
          [`participantDetails.${uid}`]: FieldValue.delete(),
          lastInteractionAt: FieldValue.serverTimestamp(),
        };

        if (hostTransferTo) {
          activityUpdate.hostId = hostTransferTo;
          activityUpdate.hostName = newHostName;
          activityUpdate.hostUsername = newHostUsername;
          activityUpdate.hostPhotoURL = newHostPhotoURL;
        }

        transaction.update(activityRef, activityUpdate);

        // Delete participant subcollection document
        const pRef = db.collection("activities").doc(activityId).collection("participants").doc(uid);
        transaction.delete(pRef);

        const chatUpdate: any = {
          participantIds: FieldValue.arrayRemove(uid),
          [`participantDetails.${uid}`]: FieldValue.delete(),
          [`unreadCount.${uid}`]: FieldValue.delete(),
        };

        if (hostTransferTo) {
          chatUpdate.hostId = hostTransferTo;
          chatUpdate.hostName = newHostName;
          chatUpdate.hostUsername = newHostUsername;
          chatUpdate.hostPhotoURL = newHostPhotoURL;
        }

        transaction.update(chatRef, chatUpdate);
      }

      // Handle refund if paid activity and the leaving user is not the host
      if (activityData.isPaid && activityData.price > 0 && activityData.hostId !== uid) {
        const hostId = activityData.hostId;
        const priceCents = Math.round(activityData.price * 100);
        const netAmountCents = Math.round(priceCents * 0.9); // the amount the host received for this slot

        const hostRef = refundHostRef;
        if (!refundHostSnap?.exists) throw new HttpsError("not-found", "Host-Profil nicht gefunden.");
        const hostData = refundHostSnap.data() || {};
        const hostBalances = getUserBalancesInCents(hostData);

        // ── Escrow lower-bound protection ─────────────────────────────────
        if (hostBalances.escrowBalanceCents < netAmountCents) {
          throw new HttpsError("internal", "[INVARIANT VIOLATION] Host escrowBalance is insufficient to refund this participant.");
        }

        const newHostEscrow = hostBalances.escrowBalanceCents - netAmountCents;

        // ── Invariant check ───────────────────────────────────────────────
        assertBalanceInvariants("secureLeaveActivity/host", hostBalances.fiatBalanceCents, newHostEscrow);

        transaction.update(hostRef, {
          escrowBalance: newHostEscrow,
          balancesInCents: true
        });

        // Create refund for participant (refund full price, not net)
        const refundRef = db.collection("refunds").doc();
        transaction.set(refundRef, {
          activityId,
          userId: uid,
          amount: activityData.price,
          amountCents: priceCents,
          status: "pending",
          createdAt: FieldValue.serverTimestamp(),
        });

        writeLedgerEntry(transaction, db, {
          operationType: "refund_created",
          amountCents: priceCents,
          currency: "EUR",
          fromUser: hostId,
          toUser: uid,
          activityId,
          status: "pending",
          operationId: `${operationId}_refund_${uid}`,
          initiatedBy: uid,
          executionSource: "secureLeaveActivity"
        });
      }

      // Idempotency marker with TTL
      transaction.set(opRef, {
        operationType: "leave_activity",
        activityId,
        userId: uid,
        processedAt: FieldValue.serverTimestamp(),
        expiresAt: idempotencyExpiresAt(),
      });

      return { success: true };
    });

    if (result && result.success && isLastParticipantVal) {
      const chatRef = db.collection("chats").doc(activityId);
      const activityRef = db.collection("activities").doc(activityId);
      await deleteCollectionInBatches(db, chatRef.collection("messages"));
      await deleteCollectionInBatches(db, activityRef.collection("participants"));
    }

    return result;
  } catch (error) {
    console.error("secureLeaveActivity failed:", error);
    await writeDLQ(db, {
      operationId,
      userId: uid,
      activityId,
      source: "secureLeaveActivity",
      errorMessage: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      inputPayload: { activityId, operationId },
    });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Fehler beim Verlassen der Aktivität.");
  }
});

// ─── FIRESTORE TRIGGERS ───────────────────────────────────────────────────────

/**
 * Trigger: When a kycRequest document is created, automatically set the user's
 * kycStatus to 'pending' on the server side.
 * This removes the need for any client-side write to the protected kycStatus field.
 */
export const onKycRequestCreated = onDocumentCreated("kycRequests/{requestId}", async (event) => {
  const data = event.data?.data();
  if (!data?.userId) return null;

  const db = admin.firestore();
  try {
    const projectId = admin.app().options.projectId || process.env.GCLOUD_PROJECT;
    const configuredBucket = admin.app().options.storageBucket;
    const allowedBuckets = [configuredBucket, `${projectId}.appspot.com`, `${projectId}.firebasestorage.app`].filter(Boolean) as string[];
    const upload = getKycUpload(data, allowedBuckets);
    if (!upload) return null;
    // Storage rules make identity uploads immutable and bind their path to the uploader.
    const [metadata] = await admin.storage().bucket(upload.bucket).file(upload.objectPath).getMetadata();
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(metadata.contentType || '') || Number(metadata.size) >= 10 * 1024 * 1024) return null;
    const userRef = db.collection('users').doc(data.userId);
    await db.runTransaction(async (transaction) => {
      const [profile, currentRequest] = await Promise.all([
        transaction.get(userRef), transaction.get(event.data!.ref),
      ]);
      const user = profile.data();
      if (!user || currentRequest.data()?.status !== 'pending' ||
          !['unverified', 'rejected'].includes(user.kycStatus || 'unverified') ||
          user.isBanned === true || ['banned', 'deleted', 'disabled', 'suspended'].includes(user.accountStatus)) return;
      transaction.update(userRef, { kycStatus: 'pending' });
    });
  } catch (e) {
    console.error(`[KYC] Failed to update kycStatus for user ${data.userId}:`, e);
    await writeDLQ(db, {
      userId: data.userId,
      source: "onKycRequestCreated",
      errorMessage: e instanceof Error ? e.message : String(e),
    });
  }
  return null;
});

/**
 * Trigger: Append ledger entry when a payout is marked completed by an admin.
 */
export const onPayoutRequestUpdated = onDocumentUpdated("payoutRequests/{requestId}", async (event) => {
  const currData = event.data?.after.data();
  const prevData = event.data?.before.data();

  if (!currData || !prevData) return null;

  if (prevData.status !== "completed" && currData.status === "completed") {
    const db = admin.firestore();
    const amountCents = currData.amountCents || Math.round((currData.amount || 0) * 100);

    const ledgerRef = db.collection("financial_ledger").doc();
    await ledgerRef.set({
      operationType: "payout_completed",
      amountCents,
      currency: "EUR",
      fromUser: "system",
      toUser: currData.userId,
      activityId: "none",
      status: "completed",
      operationId: `${event.params.requestId}_completed`,
      initiatedBy: "admin",
      executionSource: "onPayoutRequestUpdated",
      timestamp: FieldValue.serverTimestamp()
    });
  }
  return null;
});

/**
 * Trigger: Append ledger entry when a refund is marked completed by an admin.
 */
export const onRefundUpdated = onDocumentUpdated("refunds/{refundId}", async (event) => {
  const currData = event.data?.after.data();
  const prevData = event.data?.before.data();

  if (!currData || !prevData) return null;

  if (prevData.status !== "completed" && currData.status === "completed") {
    const db = admin.firestore();
    const amountCents = currData.amountCents || Math.round((currData.amount || 0) * 100);

    const ledgerRef = db.collection("financial_ledger").doc();
    await ledgerRef.set({
      operationType: "refund_completed",
      amountCents,
      currency: "EUR",
      fromUser: "system",
      toUser: currData.userId,
      activityId: currData.activityId,
      status: "completed",
      operationId: `${event.params.refundId}_completed`,
      initiatedBy: "admin",
      executionSource: "onRefundUpdated",
      timestamp: FieldValue.serverTimestamp()
    });
  }
  return null;
});
