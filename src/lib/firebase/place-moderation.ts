'use client';
import { httpsCallable } from 'firebase/functions';
import { functions } from './client';
import type { Place } from '../types';
import type { PlaceFeedPolicy } from '../place-feed-policy';

export type PlaceModerationAction = 'ban' | 'restore' | 'keep' | 'highlight' | 'unhighlight';
export type PlaceReview = { id: string; placeId: string; name: string; upvotes: number; downvotes: number; status: string };
export type ModerationList = { reviews: PlaceReview[]; policies: (PlaceFeedPolicy & { id: string })[]; nextCursor: string | null; thresholds: { minVotes: number; negativeRatio: number } };
export async function moderatePlace(placeId: string, action: PlaceModerationAction, reason = '', place?: Place) {
  if (!functions) throw new Error('Dienst derzeit nicht verfügbar.');
  const placeData = place ? { name: place.name, address: place.address || '', categories: place.categories,
    lat: place.lat, lon: place.lon } : undefined;
  return httpsCallable(functions, 'adminModeratePlace')({ placeId, action, reason, ...(placeData ? { placeData } : {}) });
}
export async function listPlaceModeration(cursor?: string): Promise<ModerationList> {
  if (!functions) throw new Error('Dienst derzeit nicht verfügbar.');
  const result = await httpsCallable<{ cursor?: string }, ModerationList>(functions, 'adminListPlaceModeration')({ ...(cursor ? { cursor } : {}) });
  return result.data;
}
