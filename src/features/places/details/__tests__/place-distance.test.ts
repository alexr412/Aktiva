import assert from 'node:assert/strict';
import test from 'node:test';
import type { Place } from '@/lib/types';
import { getPlaceDetailDistanceKm } from '../place-distance';
import { calculateDistanceKm } from '@/lib/geo-utils';

const place: Place = { id: 'public-venue', name: 'Test spot', address: '', categories: [], lat: 53.544, lon: 8.57 };
const distantGps = { latitude: 52.52, longitude: 13.405 };
const planning = { isPlanning: true, destination: { lat: 53.545, lng: 8.58 } };

test('a manually selected city takes precedence over distant GPS', () => {
  const distance = getPlaceDetailDistanceKm(place, distantGps, planning)!;
  assert.ok(distance < 1);
  assert.equal(distance, calculateDistanceKm(planning.destination.lat, planning.destination.lng, place.lat, place.lon));
  assert.ok(getPlaceDetailDistanceKm(place, distantGps, { ...planning, isPlanning: false })! > 100);
});

test('planning works with location permission off and responds to a different selected city', () => {
  assert.equal(getPlaceDetailDistanceKm(place, null, planning), getPlaceDetailDistanceKm(place, distantGps, planning));
  assert.equal(getPlaceDetailDistanceKm(place, distantGps, { isPlanning: true, destination: { lat: place.lat!, lng: place.lon! } }), 0);
});

test('inactive or invalid manual destinations fall back to valid GPS', () => {
  const expected = getPlaceDetailDistanceKm(place, distantGps, { isPlanning: false });
  for (const destination of [null, { lat: NaN, lng: 8 }, { lat: 91, lng: 8 }]) {
    assert.equal(getPlaceDetailDistanceKm(place, distantGps, { isPlanning: true, destination }), expected);
  }
});

test('zero coordinates are valid and cached kilometre values are never converted again', () => {
  const originPlace = { ...place, lat: 0, lon: 0 };
  assert.equal(getPlaceDetailDistanceKm(originPlace, null, { isPlanning: true, destination: { lat: 0, lng: 0 } }), 0);
  const withoutCoordinates = { ...place, lat: undefined, lon: undefined, distance: 1.2 };
  assert.equal(getPlaceDetailDistanceKm(withoutCoordinates, null, { isPlanning: false }), 1.2);
  for (const distance of [undefined, -1, NaN, Infinity]) {
    assert.equal(getPlaceDetailDistanceKm({ ...withoutCoordinates, distance }, null, { isPlanning: false }), null);
  }
});
