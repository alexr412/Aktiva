import type { Place } from '@/lib/types';
import { calculateDistanceKm, extractCoordinates } from '@/lib/geo-utils';

type LivePosition = { latitude: number; longitude: number } | null;
type PlanningOrigin = {
  isPlanning: boolean;
  destination?: { lat: number; lng: number } | null;
};

/** Details use the selected city while planning, and the live position otherwise. */
export function getPlaceDetailDistanceKm(place: Place, position: LivePosition, planning: PlanningOrigin): number | null {
  const destination = planning.isPlanning ? extractCoordinates(planning.destination) : null;
  const origin = destination ?? extractCoordinates(position);
  const target = extractCoordinates(place);
  if (origin && target) {
    return calculateDistanceKm(origin.lat, origin.lng, target.lat, target.lng);
  }
  // Place distances already use kilometres; preserve a valid caller-provided fallback.
  return typeof place.distance === 'number' && Number.isFinite(place.distance) && place.distance >= 0
    ? place.distance : null;
}
