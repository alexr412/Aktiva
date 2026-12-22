import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderRegistrationEmail } from './registration-email-content';

const actionUrl = 'https://activa-444220.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=synthetic-test&lang=de';

test('places the same Firebase action behind both links and includes a plain-text fallback', () => {
  const mail = renderRegistrationEmail(actionUrl, 'de');
  assert.equal(mail.subject, 'Bestätige deine E-Mail-Adresse für Activa');
  const links = Array.from(mail.html.matchAll(/href="([^"]+)"/g), match => match[1]);
  assert.deepEqual(links, Array(2).fill(actionUrl.replaceAll('&', '&amp;')));
  assert.ok(mail.html.includes('radial-gradient'));
  assert.ok(mail.text.includes(actionUrl));
  assert.doesNotMatch(mail.html, /\{\{\w+\}\}/);
});

test('localizes the complete message and accepts only genuine verification URL shapes', () => {
  const mail = renderRegistrationEmail(actionUrl, 'en');
  assert.equal(mail.subject, 'Verify your email address for Activa');
  assert.match(mail.html, /<html lang="en">/);
  assert.match(mail.html, /Verify email address/);
  assert.throws(() => renderRegistrationEmail('https://example.test/__/auth/action?mode=verifyEmail&oobCode=synthetic-test', 'en'));
  assert.throws(() => renderRegistrationEmail(actionUrl.replace('verifyEmail', 'resetPassword'), 'en'));
});
