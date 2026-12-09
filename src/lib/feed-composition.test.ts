import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeDefaultFeed, getCommunityMultiplier, shouldComposeDefaultFeed } from './feed-composition';
import { classifyPlace } from './place-semantics';
import { rankPlacesPipeline } from './ranking';

const activities = ['entertainment.cinema', 'entertainment.zoo', 'entertainment.bowling_alley', 'entertainment.escape_game', 'entertainment.miniature_golf', 'sport.swimming_pool', 'entertainment.activity_park.climbing'];
const fixture = [
  ...activities.flatMap((category, family) => Array.from({ length: 4 }, (_, n) => ({ id: `a-${family}-${n}`, categories: [category], relevanceScore: 90 - family - n }))),
  ...Array.from({ length: 5 }, (_, n) => ({ id: `park-${n}`, categories: ['leisure.park'], relevanceScore: 50 - n })),
  ...Array.from({ length: 5 }, (_, n) => ({ id: `food-${n}`, categories: ['catering.restaurant'], relevanceScore: 10000 - n })),
];

test('every complete eight-place block repeats six activities, one outing and one food venue', () => {
  const ranked = composeDefaultFeed(fixture);
  for (let offset = 0; offset < 32; offset += 8) {
    const groups = ranked.slice(offset, offset + 8).map(place => classifyPlace(place.categories).group);
    assert.equal(groups.filter(group => group === 'activity').length, 6);
    assert.equal(groups.filter(group => group === 'outing').length, 1);
    assert.equal(groups.filter(group => group === 'food').length, 1);
  }
  assert.equal(new Set(ranked.map(place => place.id)).size, fixture.length);
});

test('available activity families rotate and do not repeat within the first six activity slots', () => {
  const activityKinds = composeDefaultFeed(fixture).filter(place => classifyPlace(place.categories).group === 'activity').map(place => classifyPlace(place.categories).subCategory);
  assert.equal(new Set(activityKinds.slice(0, 6)).size, 6);
  assert.equal(new Set(activityKinds.slice(0, 7)).size, 7);
});

test('small pools fill without dropping spots or creating duplicates and leave frozen input unchanged', () => {
  const input = Object.freeze(fixture.filter(place => place.id.startsWith('food')).map(place => Object.freeze(place)));
  const result = composeDefaultFeed(input);
  assert.equal(result.length, input.length);
  assert.deepEqual(input.map(place => place.id), fixture.filter(place => place.id.startsWith('food')).map(place => place.id));
  assert.deepEqual(composeDefaultFeed([]), []);
});

test('ordinary halls, courts and playgrounds do not displace leisure venues or outing destinations', () => {
  const secondary = ['sport.sports_centre', 'sport.stadium', 'sport.basketball', 'sport.tennis', 'sport.soccer', 'leisure.playground']
    .map((category, index) => ({ id: `secondary-${index}`, categories: [category], relevanceScore: 9999 }));
  const mixed = [...secondary, ...fixture];
  const result = composeDefaultFeed(mixed);
  assert.ok(result.slice(0, fixture.length).every(place => !place.id.startsWith('secondary')));
  assert.equal(new Set(result.map(place => place.id)).size, mixed.length);
  // Explicit category views still receive all of these venues; only the automatic mix deprioritizes them.
  assert.equal(shouldComposeDefaultFeed({ sortBy: 'recommended', categories: ['sport'] }), false);
});

test('manual recommendations prefer comparable places but cannot replace the food/outing proportions', () => {
  const input = fixture.map(place => ({ ...place, isEditorialHighlight: place.id === 'a-0-1' || place.id === 'food-0' }));
  const result = composeDefaultFeed(input);
  assert.equal(result[0].id, 'a-0-1');
  assert.equal(result.slice(0, 8).filter(place => place.id.startsWith('food')).length, 1);
  const outing = composeDefaultFeed([
    { id: 'small-green', categories: ['leisure.park'], relevanceScore: 58 },
    { id: 'curated-park', categories: ['leisure.park'], relevanceScore: 48, isEditorialHighlight: true },
  ]);
  assert.equal(outing[0].id, 'curated-park');
});

test('explicit filters, search and distance sorting disable the automatic mix', () => {
  assert.equal(shouldComposeDefaultFeed({ sortBy: 'recommended' }), true);
  for (const changed of [{ sortBy: 'distance' }, { tabId: 'Restaurants' }, { categories: ['catering'] }, { filters: ['only_open_now'] }, { hiddenQueries: ['catering'] }, { search: 'Bowling' }, { submittedSearch: 'Zoo' }]) {
    assert.equal(shouldComposeDefaultFeed({ sortBy: 'recommended', ...changed }), false);
  }
});

test('ordinary feedback matters while extreme rejection is substantial and all values stay bounded', () => {
  assert.equal(getCommunityMultiplier(0, 0), 1);
  assert.ok(getCommunityMultiplier(1, 0) > 1);
  assert.ok(getCommunityMultiplier(0, 1) < 1);
  assert.ok(getCommunityMultiplier(1, 1000) < 0.41);
  assert.ok(getCommunityMultiplier(1, 1000) >= 0.4);
  assert.ok(getCommunityMultiplier(1000, 0) <= 1.2);
  assert.equal(getCommunityMultiplier(NaN, Infinity), 1);
});

test('ranking uses raw vote counts and cannot be dominated by a legacy admin voteBoostScore', () => {
  const base = { name: 'Synthetic cinema', categories: ['entertainment.cinema'], distance: 1, lat: 53.55, lon: 8.58 };
  const result = rankPlacesPipeline([
    { ...base, id: 'plain', upvotes: 0, downvotes: 0 },
    { ...base, id: 'rejected', upvotes: 1, downvotes: 1000, voteBoostScore: 999999 },
  ], { uid: 'synthetic' }, null, 0, { diversify: false });
  assert.equal(result[0].id, 'plain');
  assert.ok(result[1].relevanceScore < result[0].relevanceScore * 0.45);
});
