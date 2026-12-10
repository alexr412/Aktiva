import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPlaceSearchScore, sortPlaceSearchMatches, resolvePlaceSearchIntent } from './place-search';

test('venue search tolerates spacing, punctuation, accents, word order and a city suffix', () => {
  const venue = { name: 'Hot Court Padel', address: 'Nordenhamer Straße 6, Bremerhaven' };
  for (const query of ['hot court padel', 'hotcourt', 'Padel Hot Court', 'hot court padel Bremerhaven']) assert.ok(getPlaceSearchScore(venue, query) > 0, query);
  assert.ok(getPlaceSearchScore({ name: 'Bremerhaven Boulder Club' }, 'boulderclub') > 0);
  assert.ok(getPlaceSearchScore({ name: 'Café Stuck' }, 'cafe stuck') > 0);
  assert.ok(getPlaceSearchScore({ name: 'StuCa' }, 'stuca') > 0);
  assert.equal(getPlaceSearchScore(venue, 'bowling'), 0);
});

test('exact venue names come before address-only hits and preserve existing order for equally good hits', () => {
  const exact = { name: 'StuCa' }, longer = { name: 'StuCa Cafe' }, address = { name: 'Other Cafe', address: 'Stuca Straße' };
  assert.deepEqual(sortPlaceSearchMatches([address, longer, exact], 'stuca'), [exact, longer, address]);
});

test('Hot Court Padel and other concrete multiword names do not depend on AI', async () => {
  let interpretations = 0;
  const deps = { catalogHasMatch: async () => false, interpret: async () => { interpretations++; throw new Error('Must not run'); } };
  for (const query of ['stuca', 'hot court padel', 'Zoo am Meer', 'Cafe Somewhere']) {
    const result = await resolvePlaceSearchIntent(query, deps);
    assert.equal(result.filterByName, true);
    assert.equal(result.nameQuery, query);
  }
  assert.equal(interpretations, 0);
  assert.deepEqual((await resolvePlaceSearchIntent('Bowling', deps)).categories, ['entertainment.bowling_alley']);
});

test('explicit constraints still reach interpretation and cancellation cannot apply stale results', async () => {
  let interpretations = 0;
  const deps = { catalogHasMatch: async () => false, interpret: async () => { interpretations++; return { categories: ['entertainment.cinema'], filterByName: false }; } };
  await resolvePlaceSearchIntent('Kino morgen', deps);
  assert.equal(interpretations, 1);
  const controller = new AbortController();
  await assert.rejects(resolvePlaceSearchIntent('Hot Court Padel', { ...deps, signal: controller.signal,
    catalogHasMatch: async () => { controller.abort(); return true; } }), { name: 'AbortError' });
});
