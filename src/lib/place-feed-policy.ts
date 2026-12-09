import { calculateDistanceKm } from './geo-utils';
import { classifyPlace } from './place-semantics';

export type PlaceFeedPolicy = {
  placeId: string; name?: string; address?: string; categories?: string[]; lat?: number; lon?: number;
  banned: boolean; highlighted: boolean;
};
type Identity = { id?: string; placeId?: string; name?: string; placeName?: string; categories?: string[]; lat?: number; lon?: number; lng?: number };
const normalizedName = (name = '') => name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/^(spielplatz|playground|basketballplatz|basketball court|tennisplatz|tennis court)\s+/i, '').replace(/[^a-z0-9]/g, '');

export function matchesPlacePolicy(place: Identity, policy: PlaceFeedPolicy): boolean {
  if (place.id === policy.placeId || place.placeId === policy.placeId) return true;
  if (place.categories?.length && policy.categories?.length && classifyPlace(place.categories).subCategory !== classifyPlace(policy.categories).subCategory) return false;
  const name = normalizedName(place.name || place.placeName);
  if (!name || name !== normalizedName(policy.name)) return false;
  const distance = calculateDistanceKm(place.lat, place.lon ?? place.lng, policy.lat, policy.lon);
  return distance !== null && distance <= 0.1;
}

export function isPlaceGloballyVisible(place: Identity, policies: readonly PlaceFeedPolicy[]): boolean {
  return !policies.some(policy => policy.banned && matchesPlacePolicy(place, policy));
}

export function applyPlaceEditorialPolicy<T extends Identity & { isEditorialHighlight?: boolean }>(place: T, policies: readonly PlaceFeedPolicy[]): T {
  const policy = policies.find(policy => matchesPlacePolicy(place, policy));
  return policy ? { ...place, isEditorialHighlight: !policy.banned && policy.highlighted } : place;
}
