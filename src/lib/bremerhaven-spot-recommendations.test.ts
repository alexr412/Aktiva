import test from 'node:test';
import assert from 'node:assert/strict';
import { getBremerhavenSpotRecommendations, mergeSpotRecommendations } from './bremerhaven-spot-recommendations';
import catalog from '../../data/spot-catalogs/bremerhaven-pilot.json';
import { queryCatalog } from './spot-catalog';
import { applyFilters } from './geoapify';
import { getPlaceDisplayName, classifyPlace } from './place-semantics';
import { orchestrateFeedPipeline } from '../features/feed/feed-engine';
import { composeDefaultFeed } from './feed-composition';

const bremerhaven = { lat: 53.5505392, lng: 8.5851945 };

test('local suggestions span the pilot categories and obey the selected radius', () => {
  const recommendations = getBremerhavenSpotRecommendations(bremerhaven, 10);
  assert.equal(recommendations.length, 6);
  assert.deepEqual(recommendations.slice(0, 4).map(place => place.name), [
    'Beyond Bowling (ehemals Fun Bowling)', 'Zoo am Meer', 'Klimahaus Bremerhaven', 'Bürgerpark',
  ]);
  const nearby = getBremerhavenSpotRecommendations(bremerhaven, 1);
  assert.ok(nearby.length > 0 && nearby.length < recommendations.length);
  assert.ok(nearby.every(place => place.distance! <= 1));
  assert.deepEqual(getBremerhavenSpotRecommendations({ lat: 52.03, lng: 8.53 }, 10), []);
});

test('recommendations preserve a live venue and collapse its old name without removing another location', () => {
  const bowling = getBremerhavenSpotRecommendations(bremerhaven, 10)[0];
  const alias = { ...bowling, id: 'alias', name: 'fun Bowling' };
  const live = { ...bowling, name: 'fun Bowling', activityCount: 2 };
  const otherBowling = { ...alias, id: 'other', lat: bowling.lat + 0.025 };
  const unrelated = { ...bowling, id: 'unrelated', name: 'Stadtpark' };
  assert.deepEqual(mergeSpotRecommendations([alias, unrelated, live, otherBowling], [bowling]), [
    { ...live, name: bowling.name, isEditorialHighlight: true }, unrelated, otherBowling,
  ]);
});

test('real Bremerhaven catalog reaches leisure diversity through the actual query, quality gate and feed pipeline', () => {
  // Public neighborhood coordinate, not a user's location; reproduces the northern-city screenshot area.
  const location = { lat: 53.555, lng: 8.58 };
  const page = queryCatalog(catalog.places, { ...location, radiusMeters: 10000, type: 'multi_fetch_discovery' });
  const safe = applyFilters(page.features.map(feature => ({ properties: feature.properties, distance: feature.properties.distance / 1000 })));
  const base = safe.map(item => ({ ...item.properties, name: getPlaceDisplayName(item.properties), distance: item.distance }));
  const merged = mergeSpotRecommendations(base, getBremerhavenSpotRecommendations(location, 10));
  const ranked = orchestrateFeedPipeline({ basePlaces: merged, votesMap: {}, userProfile: null, userLocation: location, sessionEpoch: 0, useDefaultFeedMix: true });
  const feed = composeDefaultFeed(ranked);
  const first = feed.slice(0, 8);
  assert.equal(first.filter(place => classifyPlace(place.categories).group === 'activity').length, 6);
  assert.equal(first.filter(place => classifyPlace(place.categories).group === 'outing').length, 1);
  assert.equal(first.filter(place => classifyPlace(place.categories).group === 'food').length, 1);
  const top = feed.slice(0, 16).map(place => place.name);
  for (const name of ['HAVENGLOW Schwarzlicht-Minigolf', 'EXIT Escape Room', 'JUMPIN Trampolinpark', 'BAD 3', 'Klimahaus Bremerhaven']) {
    assert.ok(top.includes(name), `${name} must be a real candidate before nearby filler places`);
  }
  assert.ok(!top.some(name => /Kino Aladin|Walter-Kolb-Halle|Bezirkssportanlage Mitte/.test(name)));
});
