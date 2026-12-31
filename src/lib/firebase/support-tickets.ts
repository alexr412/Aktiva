import {
  collection,
  doc,
  getCountFromServer,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Firestore,
} from 'firebase/firestore';
import { ACTIVE_SUPPORT_STATUSES, type SupportStatus } from '@/lib/support-tickets';

export function supportInboxQuery(db: Firestore) {
  return query(collection(db, 'support_tickets'), orderBy('createdAt', 'desc'));
}

export async function countActiveSupportTickets(db: Firestore) {
  const activeTickets = query(
    collection(db, 'support_tickets'),
    where('status', 'in', ACTIVE_SUPPORT_STATUSES),
  );
  const result = await getCountFromServer(activeTickets);
  return result.data().count;
}

export async function changeSupportStatus(
  db: Firestore,
  ticketId: string,
  previousStatus: SupportStatus,
  nextStatus: SupportStatus,
) {
  const ticketRef = doc(db, 'support_tickets', ticketId);

  return runTransaction(db, async transaction => {
    const ticket = await transaction.get(ticketRef);
    if (!ticket.exists()) return 'missing';
    if (ticket.data().status === nextStatus) return 'saved';
    if (ticket.data().status !== previousStatus) return 'conflict';

    transaction.update(ticketRef, { status: nextStatus, updatedAt: serverTimestamp() });
    return 'saved';
  });
}
