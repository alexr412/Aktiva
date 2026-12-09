import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyPlace, normalizePlaceCategories, getPlaceDisplayName, isUsableDiscoveryPlace } from './place-semantics';
import { applyFilters } from './geoapify';

test('all relevant tags determine classification independently of input order', () => {
  const tags = ['catering.restaurant.pizza', 'entertainment.bowling_alley', 'entertainment'];
  assert.deepEqual(classifyPlace(tags), classifyPlace([...tags].reverse()));
  assert.equal(classifyPlace(tags).subCategory, 'bowling');
  assert.equal(classifyPlace(['entertainment.activity_park', 'entertainment.activity_park.climbing']).subCategory, 'climbing');
  assert.deepEqual(normalizePlaceCategories([null, ' Leisure.Park ', undefined, 'leisure.park']), ['leisure.park']);
});

test('the quality gate excludes unnamed and locality-only entries without rejecting genuine one-word venues', () => {
  assert.equal(isUsableDiscoveryPlace({ categories: ['leisure.park'] }), false);
  for (const name of ['Unbekannter Ort', 'Unbenannter Ort', 'Mitte', '27568 Bremerhaven']) assert.equal(isUsableDiscoveryPlace({ name, categories: ['leisure.park'] }), false, name);
  assert.equal(isUsableDiscoveryPlace({ name: 'Marlene', categories: ['catering.restaurant'] }), true);
  assert.equal(isUsableDiscoveryPlace({ name: 'Bürgerpark', categories: ['leisure.park'] }), true);
  assert.equal(isUsableDiscoveryPlace({ name: 'Mitte', categories: ['administrative.district_level'] }), false);
  assert.deepEqual(applyFilters([{ properties: { categories: [null, undefined] } }]), []);
});

test('facility titles are derived generically from tags and streets, with no spot-specific lookup', () => {
  assert.equal(getPlaceDisplayName({ name: 'Van-Ronzelen-Straße', categories: ['leisure.playground'] }), 'Spielplatz Van-Ronzelen-Straße');
  assert.equal(getPlaceDisplayName({ name: 'Lindenweg', categories: ['sport.basketball'] }), 'Basketballplatz Lindenweg');
  assert.equal(getPlaceDisplayName({ street: 'Birkenstraße', categories: ['leisure.playground'] }), 'Spielplatz Birkenstraße');
  assert.equal(getPlaceDisplayName({ street: 'Birkenstraße', categories: ['leisure.playground'] }, 'en'), 'Playground Birkenstraße');
  assert.equal(getPlaceDisplayName({ name: 'Spielplatz am Meer', categories: ['leisure.playground'] }), 'Spielplatz am Meer');
  assert.equal(getPlaceDisplayName({ name: 'Abenteuerinsel', categories: ['leisure.playground'] }), 'Spielplatz Abenteuerinsel');
  assert.equal(getPlaceDisplayName({ name: 'Am Fährkanal', street: 'Am Fährkanal', categories: ['leisure.playground'] }), 'Spielplatz Am Fährkanal');
  assert.equal(getPlaceDisplayName({ name: 'Lieblingsplatz', categories: ['catering.cafe'] }), 'Lieblingsplatz');
  assert.equal(getPlaceDisplayName({ categories: ['leisure.park'] }), '');
});
