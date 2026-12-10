import type { Activity, Chat, ParticipantDetailEntry } from '@/lib/types';
import { toDateObject } from '@/lib/utils';
import { hasRoomActivityEnded } from './room-activity-state';

type SelfProfile = Partial<ParticipantDetailEntry> & { uid?: string };

/** Chat membership is authoritative; sparse profile snapshots must not hide a member. */
export function getRoomMembers(chat: Chat, activity: Activity | null, self?: SelfProfile | null): Array<[string, ParticipantDetailEntry]> {
  const ids = [...new Set(chat.participantIds ?? activity?.participantIds ?? [])];
  const hostId = activity?.hostId || chat.hostId;
  return ids.map(uid => {
    const host = uid === hostId ? { displayName: activity?.hostName || chat.hostName || null,
      username: activity?.hostUsername || chat.hostUsername, photoURL: activity?.hostPhotoURL || null } : {};
    const own = self?.uid === uid ? Object.fromEntries(Object.entries({ displayName: self.displayName,
      username: self.username, photoURL: self.photoURL, isPremium: self.isPremium, isCreator: self.isCreator,
      isSupporter: self.isSupporter, level: self.level, averageRating: self.averageRating, ratingCount: self.ratingCount,
    }).filter(([, value]) => value !== undefined)) : {};
    const stored: Partial<ParticipantDetailEntry> = { ...host, ...activity?.participantDetails?.[uid],
      ...chat.participantDetails?.[uid], ...own };
    return [uid, { ...stored, displayName: stored.displayName ?? null, photoURL: stored.photoURL ?? null }];
  });
}

export function getRoomInfoActions(chat: Chat, activity: Activity | null, userId: string, now = new Date()) {
  const isMember = chat.participantIds?.includes(userId) ?? activity?.participantIds?.includes(userId) ?? false;
  const isHost = (activity?.hostId || chat.hostId) === userId;
  const active = activity?.status === 'active' || activity?.status === 'open';
  const started = toDateObject(activity?.activityDate);
  const count = new Set(chat.participantIds ?? activity?.participantIds ?? []).size;
  const spotsLeft = activity?.maxParticipants ? Math.max(0, activity.maxParticipants - count) : null;
  return {
    isHost, isMember, count, spotsLeft,
    canInvite: !!activity && active && !hasRoomActivityEnded(activity, now) && isMember,
    canComplete: !!activity && active && isHost && isMember && !!started && started <= now,
    canConfirm: !!activity && active && !isHost && isMember,
    hasConfirmed: activity?.completionVotes?.includes(userId) ?? false,
  };
}

export function getRoomJoinCriteria(activity: Activity | null, language: 'de' | 'en'): Array<{ key: string; label: string; value: string }> {
  if (!activity) return [];
  const de = language === 'de', requirements = activity.requirements;
  const rows = [{ key: 'join', label: de ? 'Beitritt' : 'Joining', value: activity.joinMode === 'request'
    ? (de ? 'Anfrage erforderlich' : 'Request required') : (de ? 'Direkter Beitritt' : 'Direct join') }];
  if (typeof requirements?.minimumRating === 'number' && requirements.minimumRating > 0) rows.push({
    key: 'rating', label: de ? 'Mindestbewertung' : 'Minimum rating', value: `${requirements.minimumRating.toFixed(1)} ${de ? 'Sterne' : 'stars'}`,
  });
  const age = requirements?.ageRange;
  if (age?.min !== undefined || age?.max !== undefined) rows.push({ key: 'age', label: de ? 'Alter' : 'Age',
    value: age.min !== undefined && age.max !== undefined ? `${age.min}–${age.max} ${de ? 'Jahre' : 'years'}`
      : age.min !== undefined ? `${de ? 'Ab' : 'From'} ${age.min} ${de ? 'Jahren' : 'years'}`
      : `${de ? 'Bis' : 'Up to'} ${age.max} ${de ? 'Jahre' : 'years'}` });
  if (requirements?.gender?.length) {
    const labels: Record<string, string> = { male: de ? 'Männer' : 'Men', female: de ? 'Frauen' : 'Women', other: de ? 'Divers' : 'Other', diverse: de ? 'Divers' : 'Other' };
    rows.push({ key: 'gender', label: de ? 'Geschlecht' : 'Gender', value: requirements.gender.map(value => labels[value] || value).join(', ') });
  }
  if (requirements?.requireProfilePicture) rows.push({ key: 'photo', label: de ? 'Profilbild' : 'Profile picture', value: de ? 'Erforderlich' : 'Required' });
  if (requirements?.requireVerification) rows.push({ key: 'verified', label: de ? 'Verifizierung' : 'Verification', value: de ? 'Verifiziertes Profil erforderlich' : 'Verified profile required' });
  return rows;
}
