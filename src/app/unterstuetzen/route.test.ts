import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GET } from './route';

test('hides the old PayPal recipient and rejects non-provider and test payment URLs', async t => {
  const overrides = {
    ACTIVA_SUPPORT_PAYPAL_URL: 'https://paypal.me/AKTIVA/',
    ACTIVA_SUPPORT_KOFI_URL: 'https://ko-fi.com.example.org/activa',
    ACTIVA_SUPPORT_STRIPE_URL: 'https://buy.stripe.com/test_sample',
    ACTIVA_SUPPORT_PATREON_URL: 'http://www.patreon.com/c/activa-example',
    ACTIVA_SUPPORT_STARTNEXT_URL: 'https://www.startnext.com/activa-example',
  };

  for (const [key, value] of Object.entries(overrides)) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = value;
  }

  const response = GET();
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /<h2>Kampagnen<\/h2>/);
  assert.match(html, /href="https:\/\/www\.startnext\.com\/activa-example"/);
  assert.doesNotMatch(html, /paypal\.me\/aktiva|example\.org|buy\.stripe\.com|patreon\.com/i);
});
