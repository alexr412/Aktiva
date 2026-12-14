import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase/app';
import type { User } from 'firebase/auth';
import { callGeoapifyGateway } from './geoapify';
import { ApiSignInError, requireApiIdToken } from './firebase/api-id-token';

test('Geoapify waits for restored authentication and never sends anonymous fallback requests', async t => {
  // Use only synthetic credentials; every HTTP request is intercepted below.
  const app = initializeApp({ apiKey: 'synthetic-key', authDomain: 'test.invalid', projectId: 'test', appId: 'synthetic-app' });
  const originalFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  const previousEnabled = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_ENABLED;
  process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_ENABLED = 'false';
  const { auth } = await import('./firebase/client');
  assert.ok(auth);
  await auth.authStateReady();
  // Load dynamic dependencies before replacing timers.
  await import('./api-client');
  const userProperty = Object.getOwnPropertyDescriptor(auth, 'currentUser');
  assert.ok(userProperty);
  let currentUser = auth.currentUser;
  Object.defineProperty(auth, 'currentUser', { configurable: true, get: () => currentUser });
  let waitForAuth = async () => {};
  t.mock.method(auth, 'authStateReady', () => waitForAuth());
  globalThis.window = {} as Window & typeof globalThis;
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const syntheticUser = (getIdToken = async () => 'synthetic-id-token') => ({ uid: 'synthetic-user', getIdToken }) as User;
  const authError = (code: ApiSignInError['code']) => (error: unknown) => error instanceof ApiSignInError && error.code === code;
  const settleAsyncWork = () => new Promise<void>(resolve => setImmediate(resolve));

  try {
    await t.test('survives a 17-second response and supports GeoJSON text search', async () => {
      currentUser = syntheticUser();
      let entered!: () => void;
      const requestStarted = new Promise<void>(resolve => { entered = resolve; });
      let respond!: (response: Response) => void;
      const response = new Promise<Response>(resolve => { respond = resolve; });
      let telemetrySent!: () => void;
      const telemetry = new Promise<void>(resolve => { telemetrySent = resolve; });
      let signal: AbortSignal | undefined;
      globalThis.fetch = async (input, init) => {
        if (String(input).endsWith('/telemetry')) { telemetrySent(); return new Response('{}'); }
        assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer synthetic-id-token');
        signal = init?.signal as AbortSignal;
        entered();
        return response;
      };
      const pending = callGeoapifyGateway('geocoding', { text: 'Berlin' });
      await requestStarted;
      t.mock.timers.tick(17000);
      assert.equal(signal?.aborted, false, 'a valid slow response must survive the former 10-second deadline');
      const features = [{ properties: { place_id: 'berlin', lat: 52.52, lon: 13.4 } }];
      respond(new Response(JSON.stringify({ type: 'FeatureCollection', features })));
      const data = await pending;
      assert.deepEqual(data.features, features, 'address lookup retains GeoJSON features');
      assert.deepEqual(data.results, features.map(feature => feature.properties), 'text search receives JSON results');
      await telemetry;
      await settleAsyncWork();
    });

    await t.test('does not fetch until the initial sign-in state has settled', async () => {
      currentUser = null;
      let entered!: () => void;
      const restoring = new Promise<void>(resolve => { entered = resolve; });
      let restored!: () => void;
      const ready = new Promise<void>(resolve => { restored = resolve; });
      let telemetrySent!: () => void;
      const telemetry = new Promise<void>(resolve => { telemetrySent = resolve; });
      waitForAuth = () => { entered(); return ready; };
      let calls = 0;
      globalThis.fetch = async (input, init) => {
        if (String(input).endsWith('/telemetry')) { telemetrySent(); return new Response('{}'); }
        calls++;
        assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer synthetic-id-token');
        return Response.json({ features: [{ properties: { city: 'Bremerhaven' } }] });
      };
      const pending = callGeoapifyGateway('reverse_geocoding', { lat: '53', lon: '8' });
      await restoring;
      assert.equal(calls, 0, 'restoring a session must not send an anonymous request');
      currentUser = syntheticUser();
      restored();
      assert.equal((await pending).features[0].properties.city, 'Bremerhaven');
      assert.equal(calls, 1);
      t.mock.timers.tick(5000);
      await telemetry;
      await settleAsyncWork();
      waitForAuth = async () => {};
    });

    await t.test('signed-out users and token-read failures do not reach HTTP fetch', async () => {
      let calls = 0;
      globalThis.fetch = async () => { calls++; return Response.json({}); };
      currentUser = null;
      await assert.rejects(callGeoapifyGateway('places', {}), authError('auth/sign-in-required'));
      const tokenError = new Error('Synthetic token refresh failure');
      currentUser = syntheticUser(async () => { throw tokenError; });
      await assert.rejects(callGeoapifyGateway('places', {}), error => error === tokenError);
      currentUser = syntheticUser(async () => '');
      await assert.rejects(callGeoapifyGateway('places', {}), authError('auth/token-unavailable'));
      assert.equal(calls, 0);
    });

    await t.test('a stuck sign-in stops after 15 seconds and cannot send a late request', async () => {
      currentUser = null;
      let entered!: () => void;
      const waiting = new Promise<void>(resolve => { entered = resolve; });
      let finish!: () => void;
      const ready = new Promise<void>(resolve => { finish = resolve; });
      waitForAuth = () => { entered(); return ready; };
      let calls = 0, tokenReads = 0;
      globalThis.fetch = async () => { calls++; return Response.json({}); };
      const pending = callGeoapifyGateway('places', {});
      const rejected = assert.rejects(pending, authError('auth/timeout'));
      await waiting;
      t.mock.timers.tick(15000);
      await rejected;
      currentUser = syntheticUser(async () => { tokenReads++; return 'synthetic-id-token'; });
      finish();
      await settleAsyncWork();
      assert.equal(calls, 0);
      assert.equal(tokenReads, 0, 'a timed-out operation must not continue token acquisition');
      waitForAuth = async () => {};
    });

    await t.test('a stuck token refresh also stops after 15 seconds', async () => {
      let entered!: () => void;
      const waiting = new Promise<void>(resolve => { entered = resolve; });
      let finish!: (token: string) => void;
      const token = new Promise<string>(resolve => { finish = resolve; });
      currentUser = syntheticUser(() => { entered(); return token; });
      let calls = 0;
      globalThis.fetch = async () => { calls++; return Response.json({}); };
      const pending = callGeoapifyGateway('places', {});
      const rejected = assert.rejects(pending, authError('auth/timeout'));
      await waiting;
      t.mock.timers.tick(15000);
      await rejected;
      finish('synthetic-late-token');
      await settleAsyncWork();
      assert.equal(calls, 0);
    });

    await t.test('sign-out during token refresh prevents sending the previous user token', async () => {
      let entered!: () => void;
      const waiting = new Promise<void>(resolve => { entered = resolve; });
      let finish!: (token: string) => void;
      const token = new Promise<string>(resolve => { finish = resolve; });
      currentUser = syntheticUser(() => { entered(); return token; });
      let calls = 0;
      globalThis.fetch = async () => { calls++; return Response.json({}); };
      const pending = callGeoapifyGateway('places', {});
      const rejected = assert.rejects(pending, authError('auth/session-changed'));
      await waiting;
      currentUser = null;
      finish('synthetic-previous-user-token');
      await rejected;
      assert.equal(calls, 0);
    });

    await t.test('unavailable Firebase configuration fails immediately', async () => {
      await assert.rejects(requireApiIdToken(null), authError('auth/unavailable'));
    });
  } finally {
    Object.defineProperty(auth, 'currentUser', userProperty);
    t.mock.timers.reset();
    t.mock.restoreAll();
    globalThis.fetch = originalFetch;
    if (previousWindow === undefined) Reflect.deleteProperty(globalThis, 'window');
    else globalThis.window = previousWindow;
    if (previousEnabled === undefined) delete process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_ENABLED;
    else process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_ENABLED = previousEnabled;
    await deleteApp(app);
  }
});
