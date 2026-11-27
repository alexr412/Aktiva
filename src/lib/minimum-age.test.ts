import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meetsMinimumAge, normalizeBirthday } from './minimum-age';

test('16th birthday is the boundary across saved date formats', () => {
  const now = new Date(2026, 10, 27, 12);
  assert.equal(meetsMinimumAge('2010-11-27', now), true);
  assert.equal(meetsMinimumAge('28/11/2010', now), false);
  assert.equal(meetsMinimumAge('2000-11-27T00:00:00Z', now), true);
  assert.equal(meetsMinimumAge({ toDate: () => new Date('2000-11-27T00:00:00Z') }, now), true);
  for (const value of ['', null, '2010-02-30', '2027-01-01', '01/13/2000', '2010-02-29']) assert.equal(meetsMinimumAge(value, now), false);
  assert.equal(normalizeBirthday('29/02/2000'), '2000-02-29');
});
