import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Activity, Chat } from '@/lib/types';
import { getRoomMembers, getRoomInfoActions, getRoomJoinCriteria } from './room-info-model';

const chat = { participantIds: ['guest', 'host'], hostId: 'old-host', participantDetails: { guest: { displayName: 'Guest', photoURL: null }, former: { displayName: 'Former member', photoURL: null } } } as unknown as Chat;
const activity = { id: 'activity', hostId: 'host', hostName: 'Alex', hostPhotoURL: null, status: 'active', participantIds: ['guest', 'host'], participantDetails: {}, activityDate: new Date('2026-10-05T12:00:00Z'), maxParticipants: 4 } as unknown as Activity;
const now = new Date('2026-12-10T12:00:00Z');

test('one membership source drives the list and count, including a host missing from profile snapshots', () => {
  const members = getRoomMembers(chat, activity);
  assert.deepEqual(members.map(([uid]) => uid), ['guest', 'host']);
  assert.equal(members[1][1].displayName, 'Alex');
  assert.equal(getRoomInfoActions(chat, activity, 'host', now).count, members.length);
  assert.equal(getRoomMembers({ ...chat, participantIds: [] }, activity).length, 0);
  assert.equal(getRoomMembers(chat, activity, { uid: 'host', displayName: 'Current profile' })[1][1].displayName, 'Current profile');
});

test('completion remains available for past active meetings, while invitations and terminal-state actions are hidden', () => {
  const host = getRoomInfoActions(chat, activity, 'host', now);
  assert.equal(host.canComplete, true);
  assert.equal(host.canInvite, false);
  assert.equal(host.spotsLeft, 2);
  assert.equal(getRoomInfoActions(chat, activity, 'old-host', now).canComplete, false);
  assert.equal(getRoomInfoActions(chat, activity, 'guest', now).canConfirm, true);
  for (const status of ['completed', 'cancelled', 'blacklisted'] as const) {
    const actions = getRoomInfoActions(chat, { ...activity, status }, 'host', now);
    assert.equal(actions.canComplete, false);
    assert.equal(actions.canInvite, false);
    assert.equal(getRoomInfoActions(chat, { ...activity, status }, 'guest', now).canConfirm, false);
  }
  assert.equal(getRoomInfoActions(chat, { ...activity, activityDate: new Date('2027-01-01') as any }, 'host', now).canComplete, false);
});

test('join method is present without extra requirements and all existing restrictions survive the merged view', () => {
  assert.equal(getRoomJoinCriteria({ ...activity, joinMode: 'request' }, 'de')[0].value, 'Anfrage erforderlich');
  const rows = getRoomJoinCriteria({ ...activity, requirements: { minimumRating: 3, ageRange: { min: 18, max: 30 }, gender: ['female', 'diverse'], requireProfilePicture: true, requireVerification: true } }, 'de');
  assert.deepEqual(rows.map(row => row.key), ['join', 'rating', 'age', 'gender', 'photo', 'verified']);
  assert.equal(rows.find(row => row.key === 'age')?.value, '18–30 Jahre');
});
