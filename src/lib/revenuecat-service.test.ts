import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RevenueCatService } from './revenuecat-service';

test('unimplemented store billing never reports a successful purchase', async () => {
  for (const tier of ['tier1', 'tier2', 'tier3'] as const) {
    assert.equal(await RevenueCatService.purchaseTier(tier, false), false);
    assert.equal(await RevenueCatService.purchaseTier(tier, true), false);
  }
});
