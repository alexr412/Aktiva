import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveAuthDomain } from './auth-domain';

test('legacy build configuration cannot send Google callbacks into the old installed app', () => {
  assert.equal(resolveAuthDomain('aktiva-six.vercel.app'), 'activa-444220.firebaseapp.com');
});

test('callbacks stay outside the new PWA and Android app scopes as well as the preview', () => {
  for (const host of ['www.activa-app.com', 'activa-app.com', 'aktiva-git-codex-bremerhaven-pilot-alexr412s-projects.vercel.app']) {
    assert.equal(resolveAuthDomain(host), 'activa-444220.firebaseapp.com');
  }
});

test('dedicated auth hosts retain their explicit configuration', () => {
  assert.equal(resolveAuthDomain('activa-444220.firebaseapp.com'), 'activa-444220.firebaseapp.com');
  assert.equal(resolveAuthDomain('auth.example.test'), 'auth.example.test');
});

test('server rendering can resolve configuration without a browser', () => {
  assert.equal(resolveAuthDomain(), 'activa-444220.firebaseapp.com');
  assert.equal(resolveAuthDomain(''), 'activa-444220.firebaseapp.com');
});
