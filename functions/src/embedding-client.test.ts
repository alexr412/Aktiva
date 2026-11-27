import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateEmbeddingVector } from './embedding-client';

test('embedding request preserves the model and existing 768-dimensional vector contract', async () => {
  const values = Array.from({ length: 3072 }, (_, index) => index / 3072);
  const vector = await generateEmbeddingVector('Synthetic activity', { apiKey: 'synthetic-key', fetch: (async (url, options) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent');
    assert.equal(new Headers(options?.headers).get('x-goog-api-key'), 'synthetic-key');
    assert.equal(JSON.parse(String(options?.body)).content.parts[0].text, 'Synthetic activity');
    assert.ok(options?.signal);
    return Response.json({ embedding: { values } });
  }) as typeof fetch });
  assert.deepEqual(vector, values.slice(0, 768));
});

test('embedding provider errors and malformed vectors cannot enter the database', async () => {
  for (const values of [[], [1], Array(768).fill('invalid'), Array(3073).fill(1)]) {
    await assert.rejects(generateEmbeddingVector('Synthetic activity', { apiKey: 'synthetic', fetch: (async () => Response.json({ embedding: { values } })) as typeof fetch }), /invalid vector/);
  }
  await assert.rejects(generateEmbeddingVector('Synthetic activity', { apiKey: 'synthetic', fetch: (async () => new Response('private provider error', { status: 403 })) as typeof fetch }), /^Error: Embedding provider HTTP 403$/);
});
