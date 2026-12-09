import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPlaceGloballyVisible, applyPlaceEditorialPolicy } from './place-feed-policy';
const policy = { placeId: 'provider-id', name: 'Test Venue', lat: 53.55, lon: 8.58, banned: true, highlighted: false };

test('a global ban applies to live IDs, cached/catalog aliases and linked public activities', () => {
  assert.equal(isPlaceGloballyVisible({ id: 'provider-id' }, [policy]), false);
  assert.equal(isPlaceGloballyVisible({ id: 'activity', placeId: 'provider-id' }, [policy]), false);
  assert.equal(isPlaceGloballyVisible({ id: 'catalog-id', name: 'Test Venue', lat: 53.5501, lon: 8.58 }, [policy]), false);
  assert.equal(isPlaceGloballyVisible({ id: 'elsewhere', name: 'Test Venue', lat: 52.5, lon: 8.58 }, [policy]), true);
  assert.equal(isPlaceGloballyVisible({ id: 'provider-id' }, [{ ...policy, banned: false }]), true);
  const playground = { ...policy, name: 'Spielplatz Lindenweg', categories: ['leisure.playground'] };
  assert.equal(isPlaceGloballyVisible({ id: 'cached', name: 'Lindenweg', lat: 53.55, lon: 8.58, categories: ['leisure.playground'] }, [playground]), false);
  assert.equal(isPlaceGloballyVisible({ id: 'other', name: 'Basketballplatz Lindenweg', lat: 53.55, lon: 8.58, categories: ['sport.basketball'] }, [playground]), true);
});

test('an explicit admin decision overrides built-in recommendations and cannot highlight a banned place', () => {
  const place = { id: 'provider-id', isEditorialHighlight: true };
  assert.equal(applyPlaceEditorialPolicy(place, [policy]).isEditorialHighlight, false);
  assert.equal(applyPlaceEditorialPolicy(place, [{ ...policy, banned: false }]).isEditorialHighlight, false);
  assert.equal(applyPlaceEditorialPolicy(place, [{ ...policy, banned: false, highlighted: true }]).isEditorialHighlight, true);
});
